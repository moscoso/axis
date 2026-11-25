# Meridian (v19) — Event-Sourcing Plan

Goal: run Meridian on the same server-authoritative, event-sourced pipeline as
the v18 game, so it can be played online (and by server bots) with the event
stream as the source of truth. The local `/meridian` and `/meridian-3d` pages
keep working throughout.

## How the v18 pipeline works today

- **Server state** is an `Aggregate` from `@moscoso/models`
  (`models/node_modules/@moscoso/models/dist/Aggregate`): `executeCommand` runs
  a `Command` whose `execute()` returns `ok({ events, commands })` or `fail(…)`;
  each event gets `aggregateID` and a 0-based `eventNumber`, is stored, and is
  folded into state by a reducer. There is no persistence and no rehydrate.
- **`Dealer`** (`models/src/Dealer/Dealer.ts`) holds two aggregates, `_table`
  and `_game`, typed to v18's `Table` and `Game`. It runs follow-up commands,
  then emits `GameUpdate { events, game }` / `TableUpdate` through
  `DealerEmitter` to a Socket.IO room, and fires `DealerTrigger`s
  (e.g. table ready → `StartGame`).
- **Server** (`server/src/GameServer.ts`): one hard-coded room, `blackhole`.
  Clients send `gameAction` / `tableAction` with a JSON command; the server
  rebuilds it with v18's `gameCommand` factory. **No identity check**: any
  socket can act as any player. Bots: `BotRunner` drives seated `bot-*` users.
- **PWA** (`pwa/src/app/core/state/dealer`): sends commands through
  `DealerFacade`, and on each update **replaces** its state with the attached
  snapshot. It never replays events.

All of this was typed to v18 (`Game`, `GameEvent`, `GameCommand`,
`GameOptions`). The Dealer is now generic (Phase 2); the server, PWA state and
`Table.options` still are typed to v18.

## Phase 1 — Engine as decide/evolve ✅ (done)

`models/src/Meridian/` now separates deciding from changing state:

- `applyAction` (decide) validates and emits events. **Every** state change
  goes through `emit` → `applyEvent` (`evolve.ts`); the decide code never
  mutates state directly.
- `evolve(state, event)` is the pure reducer and `replay(events)` rebuilds a
  game from Game Started. Specs fold every action of 30 whole games (v1.3, v1.2
  and random layouts; random and bot play) and require identical states.
- `Turn Started { player, phase, step }` makes each decision point explicit.
  `Game Started` carries the RNG cursor.
- The log is no longer stored state: `logOf(events)` projects it, and the
  controller derives it from the history's events.

This is the reducer the server aggregate will use, unchanged.

## Phase 2 — Meridian on a generic Dealer ✅ (done)

- **`Dealer<S, E, C>` is generic over a `GameModule`** (`models/src/Dealer/GameModule.ts`).
  The module supplies the game's initial state and reducer, how commands get
  the state (`prepare`), when the table is idle, how to deal a game (`start`),
  which events end it, and its `GameResult`. v18 is `AXIS_GAME` and stays the
  default, so `new Dealer(room, io)` and the server are unchanged.
- **The triggers are game-agnostic**: start when the table is ready and the
  game is idle, reset on Table Cleaned, and record on the module's end events.
  `RecordGame` now takes a `GameResult`; `Game Recorded` allows `'draw'` and any
  reason name. Seat-to-side resolution moved to `Table/resolveSides.ts`.
- **Meridian** (`models/src/Meridian/online.ts`):
  - `MeridianAppEvent` (same `type` / `payload`)
  - `StartMeridian`, which deals from the seats
  - `MeridianAct { player, action }`, which checks the turn and then
    `validateAction`, and never throws
  - `meridianCommand(name, params)`, which rebuilds a command from the wire
  - `MERIDIAN_GAME`, whose reducer is the engine's own `applyEvent`

  The engine gained a `setup` phase and `players` (who plays each side, from
  Game Started).
- **Specs** (`online.spec.ts`):
  - seating deals the game
  - a whole bot game through commands matches `applyAction` at every step
  - the stored events replay to the aggregate's state
  - out-of-turn and illegal actions add no events
  - the result is recorded at the table
  - restart deals again
  - the default Dealer still deals v18

  The v18 server bot smoke test still passes.

## Phase 3 — Server ✅ (done)

- **Rooms per game kind.** `GameServer.openRoom(roomId, kind)` creates a room
  hosting `axis` or `meridian` (`server/src/Server/rooms.ts`), with the matching
  bot runner. `blackhole` (v18) and `meridian` exist from startup. Sockets
  still join `blackhole` automatically, so the v18 client is unchanged.
- **Socket messages.**
  - `joinRoom { roomID, game }` opens or joins a room and answers `RoomJoined`
    with the game kind, table, state and the current game's events. A room
    keeps its game: joining it for another game is a `ServerError`.
  - `gameAction` builds the command for the room's kind. Meridian clients may
    only send `MeridianAct { player, action }`, so dealing (and its seed) stays
    on the server.
  - `GameUpdate { events, game }` is unchanged; each event carries its
    `eventNumber`, so clients can spot gaps.
  - `DeltaUpdate` (the sync reply) now includes `kind`.
- **Server bot.** `MeridianBotRunner` moves for any seated `bot-*` user after
  `botDelayMs` (600 ms by default).
- **REST.** `/rooms` lists rooms, games and seat counts. The existing
  `/game/:roomId[/events]` and `/table/:roomId[/events]` work for any game.
- **Specs** (`server/src/Server/Meridian.spec.ts`, `npm run test:server`) run
  against a real server and real Socket.IO clients:
  - two players finish a game, and the streamed events (numbered 0…n) replay
    to the final state
  - out-of-turn moves and client-sent `StartMeridian` are rejected
  - a server bot plays a seat
  - rooms keep their game
  - `/rooms` lists them

  The v18 bot smoke test still passes.
- **Still to do here:** Meridian options per table. `Table.options` is v18's
  `GameOptions`, so hosted Meridian games use the default (v1.3) rules for now.

## Phase 4 — Online clients

1. **A source abstraction in `MeridianController`**: today it calls
   `applyAction` locally. Add an online source that sends `meridianAction` and
   appends server updates to `history` (state plus `lastEvents`). Views
   already consume `MeridianChange { events }`, so the 3D scene animates
   server events without changes.
2. **Optimistic UI is not needed at first.** Lock input until the server's
   update for the action arrives.
3. **Reconnects.** On `MeridianUpdate` with a gap in `eventNumber`, request a
   sync and snap.
4. Undo only in local games.
5. **Done when:** `/meridian` and `/meridian-3d` play online with lobby seats,
   and local mode is unchanged.

## Phase 5 — Identity (required before real online play)

The server never checks that a socket is the player it claims to be. Bind
sockets to Firebase-authenticated user IDs at handshake, and reject
`meridianAction` (and v18 `gameAction`) when `params.player` isn't the
caller's seat. This also fixes the v18 game.

## Open decisions

- ~~Parallel `MeridianDealer` first, or make `Dealer` generic now?~~ Generic (done).
- Persist event streams (for replays and balance data), or keep them in memory
  as v18 does?
- Should Meridian events carry a `timestamp`? `AppEvent` stamps one; the
  engine's plain events don't.
