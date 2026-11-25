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

Everything above is typed to v18 (`Game`, `GameEvent`, `GameCommand`,
`GameOptions`); `Table.options` has no game type.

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

## Phase 2 — Meridian aggregate and commands (models)

1. **Event classes.** `MeridianGameEvent<T>` extending `AppEvent` with the same
   `type` / `payload` as `MeridianEvent`, plus a `toAppEvent` / `fromAppEvent`
   pair. Keep the type strings; isolate them by channel (below) rather than
   renaming. `'Game Started'` / `'Game Ended'` collide with v18 names, and
   v18's `'Game Ended' → RecordGame` trigger must never see Meridian events.
2. **Commands.** `StartMeridian { table, seed, options }` → Game Started …
   Turn Started (from `createGame`), and `MeridianAct { player, action }` →
   checks `player === state.turn`, then `validateAction`, then
   `applyAction(state).lastEvents`. Both return `Result`s and never throw.
   Register them in their own `ConstructorFactory`.
3. **Aggregate.** `new Aggregate(roomId, emptyState(), (e, s) => evolve(s, e))`.
4. **Dealer.** Make `Dealer` generic over `{ State, Event, Command, reducer,
   triggers }`, or add a parallel `MeridianDealer`. Generic is less code
   overall, but touches v18; a parallel dealer is safer while v18 is live.
   Start parallel, merge later.
5. **Done when:** a spec drives a full game through the aggregate with
   commands and gets the same state as calling `applyAction` directly, and an
   illegal or out-of-turn action fails without adding events.

## Phase 3 — Server

1. **Game type on tables.** Add `game: 'axis-v18' | 'meridian'` to the table
   (or one Dealer per room created with a game type), and let rooms be created
   on demand instead of only `blackhole`.
2. **Socket messages.** `meridianAction { roomID, action }` (an engine
   `Action`, not a serialized class) → `MeridianAct`. Broadcast
   `MeridianUpdate { events, state, eventNumber }`. Answer `SyncRequested` with
   the snapshot plus the last event number.
3. **Server bots.** A `MeridianBotRunner` using `chooseBotAction`, driven by
   `Turn Started` events for seated `bot-*` users.
4. **REST.** `/meridian/:roomId` and `/meridian/:roomId/events` for debugging
   and replays.
5. **Done when:** two browser tabs can play a game through the server, and a
   bot can fill either seat.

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

- Parallel `MeridianDealer` first, or make `Dealer` generic now?
- Persist event streams (for replays and balance data), or keep them in memory
  as v18 does?
- Should Meridian events carry a `timestamp`? `AppEvent` stamps one; the
  engine's plain events don't.
