# AXIS online

How a game is played on the server: who is who, how players find a table,
what travels over the wire, and how both screens stay in step. Local play
(against the bot, or pass and play) needs none of this.

## Running it

```bash
npm run develop:server   # the game server, on :3000
npm run develop:pwa      # the PWA on :4200, which forwards /socket.io to :3000
```

The PWA connects to its own origin, and the dev server forwards `/socket.io`
to the game server (`pwa/proxy.conf.json`). So one address serves both, and a
tunnel to :4200 (ngrok, say) lets a phone play online too; the dev server
accepts ngrok's domains (`allowedHosts` in `pwa/angular.json`). A production
host has to forward `/socket.io` the same way.

## The event stream is the source of truth

The engine (`models/src/Axis/`) separates deciding from changing state:
`applyAction` validates an action and emits events, and every change to a
`State` goes through `applyEvent` (`evolve.ts`). `replay(events)` rebuilds a
game exactly, and the specs check that over whole bot games.

Online, the same engine runs on the server, inside the shared `Dealer`
from `@moscoso/models`, which hosts it through `AXIS_ARBITER` (the game) and
`AXIS_TABLE` (the table, `models/src/Table/AxisTable.ts`):

- The Dealer holds two event-sourced aggregates (from `@moscoso/models`): the
  table (seats, side preferences, the table's rules, recorded results) and the
  game. The Dealer knows no rules: it consults the game's Arbiter. AXIS's
  is `AXIS_ARBITER` (`models/src/Game/AxisArbiter.ts`), whose reducer is
  the engine's `applyEvent`.
- Commands: `StartGame` deals a game from the seats (the Dealer runs it
  when both seats fill), and each kind of move has a command of its own:
  `Draft`, `CastRune`, `CastGem`, `Evolve`, `Attack`, `Strike`, `Warp` and
  `Pull`. Their params are the move's own fields (its dice, and its square
  for most) and the player making it. Each one checks the turn, has the
  engine validate the action and returns its events, so the rules stay in
  the engine. `commands.ts` names them and converts them to and from the
  engine's actions; it imports nothing else, so clients use it too.
- Every update goes out as `GameUpdate { events, game }`. Each event carries
  its `eventNumber` (0, 1, 2… within a game).

The PWA's `GameController` folds those events with `Axis.evolve` into
the same history of states that local play builds with `applyAction`, and
passes them to the 3D world as a change. So an online move animates exactly as
a local one; nothing in the scene knows the difference.

## Who is who

No account is needed. Each browser keeps a random secret (localStorage
`axis.player`, with the player's name). The client sends it once, in
`hello { secret, name }`; the server's player id is a hash of it
(`server/src/Server/identity.ts`), answered in `Welcome { player }`. Only the
holder of a secret can act as its player, and the id other players see gives
nothing away.

Everything a client asks is done as that player: `JoinTable` seats the asking
player, `SelectSide`, `LeaveTable` and `SetOptions` act for them, and a move
is made for the side they sit on (the command's own `player` is ignored).
Only seated players may clear the table or start a new game; clients may
never record a result.

## Finding a table

- `createRoom { options, side }` opens a room under a fresh four-character
  code (no look-alike characters), seats its creator, records their side
  preference and the table's rules (`tableOptions` keeps only real options
  with values of the right type), and answers `RoomJoined`.
- The lobby shows the code and an invite link, `/play?room=CODE`.
  Opening the link joins the table and takes the free seat, preferring the
  side the first player didn't ask for.
- `addBot` seats a server bot (`BotRunner` moves for any `bot-*` user)
  on the other side.
- When both seats are taken, the Dealer deals: sides follow the preferences
  (`resolveSides`: opposite choices are honoured, and so is a single choice),
  and the game uses the table's rules.

## What clients see

The server keeps the seed, which every roll is drawn from. Clients get the
state and events without it (the Arbiter's `forClients` and `eventForClients`):
the state's `rngSeed` and Game Started's `seed` are 0.

## Catching up

- `joinRoom { roomID }` (codes in any case) answers `RoomJoined` with the
  table, the state and every event of the current game, as clients may see
  them. The client replays them to stand where the game stands.
- A client checks each update's first `eventNumber` follows the last one it
  has (a new game starts again at Game Started). After a gap, a dropped
  connection say, it joins the room again to catch up. It also rejoins by
  itself on reconnecting.
- While its move is on its way, a client takes no more input; undo is for
  local games only.

## Messages

| Client → server | |
| --- | --- |
| `hello { secret, name }` | Who the client is. Answered `Welcome { player }`. |
| `createRoom { options, side }` | A new table; answered `RoomJoined`. |
| `joinRoom { roomID }` | Watch (and catch up with) a table; answered `RoomJoined`. |
| `tableAction { roomID, command }` | `JoinTable`, `SelectSide`, `LeaveTable`, `SetOptions`, `VacateTable`, `CleanTable`. |
| `gameAction { roomID, command }` | A move as its own command, e.g. `{ name: 'CastRune', params: { dieId, target } }` or `{ name: 'Pull', params: { dieIds } }`. |
| `addBot { roomID }` | A server bot takes the empty seat. |
| `restartGame { roomID }` | A new game with the same players. |

| Server → client | |
| --- | --- |
| `RoomJoined { roomID, game, table, state, events }` | |
| `GameUpdate { events, game }` | Every change to the game. |
| `TableUpdate { events, table }` | Every change to the table. |
| `DeltaUpdate { game, table, kind }` | The game was reset (the table was cleared). |
| `ServerError (message)` | Something asked was refused. |

## Tests

- `models/src/Game/AxisArbiter.spec.ts`: a whole game through commands matches
  `applyAction` at every step, the stored events replay to the aggregate's
  state, clients don't see the seed, and tables keep to real options.
- `server/src/Server/Axis.spec.ts` runs a real server with real Socket.IO
  clients: two players finish a game at a new table (and a latecomer catches
  up), nobody acts for another seat, the table stays with its players, a
  server bot plays.

## Not done yet

- **Persistence.** Rooms live in memory: a server restart ends every game.
- **Accounts.** Guests only. Firebase sign-in exists in the PWA and could vouch
  for a player id later.
- **The seed's strength.** It is 32 bits, and the board's layout is drawn from
  it, so a determined client could search for it. A server-side source for
  each roll would close that.
