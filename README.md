# AXIS

**AXIS: Light & Dark Elemental Dominion** — monorepo for the game's three packages:

| Package | Path | Description |
|---|---|---|
| `axis-models` | [`models/`](./models) | Pure TypeScript game logic: the AXIS rules engine, its bot, and the table and dealer that host it online |
| `axis-server` | [`server/`](./server) | Node + Socket.IO authoritative game server |
| `axis-pwa` | [`pwa/`](./pwa) | Angular PWA client |

## Quick start

```bash
npm install            # links workspaces, installs all deps in one pass
npm run build          # build every package
npm test               # run tests in every package
npm run develop:server # dev-mode server with auto-reload
npm run develop:pwa    # ng serve, then open http://localhost:4200
```

`models` is a workspace dependency of `server` and `pwa`. Edits in `models/`
take effect in the consumers without a publish/install cycle. It builds twice:
CommonJS in `models/dist` for Node (the server, the tests) and ES modules in
`models/dist/esm` for the PWA's bundler, which then keeps only the engine
(`npm run develop -w axis-models` watches both).

## AXIS

AXIS is a 4×4 game of Runes, Spars, Cores and Atoms; the current rules draft is [v3.17, The ring turns](./docs/AXIS_Rulebook_v3.17.md): four tiers and five actions, the square deciding whether a die Seeds (a new piece, its tier by your pieces around it), Grows (+ rays) or Hacks (× rays), with the Pull and a Nuke on any piece, on a random board whose outer ring turns at every cycle's end ([v3.16](./docs/AXIS_Rulebook_v3.16.md), a still board with the drift, [v3.15](./docs/AXIS_Rulebook_v3.15.md), a Grow on an empty square, and [v3.14](./docs/AXIS_Rulebook_v3.14.md), Seed and Warp, stay to compare). Its rules engine and bot live
in `models/src/Axis/`. To play it locally against the bot or
pass-and-play, with no server or login needed:

```bash
npm run build:models   # rebuild after changing models/
npm run develop:pwa    # then open http://localhost:4200
```

The home page is the 3D board (`/play`: three.js, with cannon-es physics dice); its
**Top** button switches to a straight-down view. The game flow lives in one
controller (`pwa/src/app/game/game.controller.ts`). The 3D scene
animates the engine's domain events (`State.lastEvents`, see
`models/src/Axis/events.ts`), and the engine stays the only authority.
There is no 2D fallback: without WebGL the page says so.

To play online, run the game server too (`npm run develop:server`): **Online** in the New game screen opens a table and gives you a link for the other player. How it works is in [docs/online.md](./docs/online.md).

What changed, and when, is in [CHANGELOG.md](./CHANGELOG.md).

To review the board's UI, `npm run shots` screenshots it in every state worth
checking, at desktop and phone sizes, and `npm run shots:view` opens a gallery
of them with notes for review. See
[pwa/tools/screenshots/README.md](./pwa/tools/screenshots/README.md).

The PWA dev server has dependency pre-bundling turned off (`prebundle: false`
in `pwa/angular.json`), so it rebuilds whenever `models/dist` changes. With
pre-bundling on, it kept serving a stale `axis-models`, which broke the
AXIS pages in confusing ways. A dev server started before that change still
needs one restart; if a page ever runs old rules, stop the server, delete
`pwa/.angular/cache`, and start it again.

## History

The earlier AXIS game (v18, dice & chains on a 6×6 board) was removed after the
tag `v18-final`; check that tag out to see or run it. The 4×4 game was
code-named Meridian while it was designed, so older rulebook drafts, changelog
entries and commits call it that.

This repo was assembled from three formerly-separate repos via `git subtree add`,
preserving each one's commit history under its current path.
