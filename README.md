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

AXIS is a 4×4 game of Runes, Spars, Cores and Atoms; the current rules draft is [v3.21, A Rune each, in turn](./docs/AXIS_Rulebook_v3.21.md). Each side starts with one Rune. Four dice (Fire, Water, Earth, Air, Wild and Spin) are played straight off the roll in turn, lead, other, lead, other. A die Seeds an empty square (a new piece, its tier by your pieces around it), Grows a piece of yours (it sends rays by its tier: a Rune + rays, a Spar or a Core + and × rays, an Atom rays that warp through the board's edges), Spins one (its quadrant turns, and it acts from where it lands) or Pulls the Force; a pair Nukes any piece of yours. Your Cores and Atoms conduct your rays on, and your Atoms pull the Force when your rays reach them. [v3.20](./docs/AXIS_Rulebook_v3.20.md) and [v3.19](./docs/AXIS_Rulebook_v3.19.md) stay to read. Its rules engine and bot live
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
tag `v18-final`; check that tag out to see or run it. The engine plays only
the current draft: the earlier 4×4 drafts (v19, then v2.0 to v3.17), their rulebooks,
their options and saved games are at the tag `v3.17-final` (v3.18, v3.19 and v3.20 at
`v3.18-final`, `v3.19-final` and `v3.20-final`), and only the last three rulebooks stay in `docs/`. The 4×4 game was
code-named Meridian while it was designed, so older rulebook drafts, changelog
entries and commits call it that.

This repo was assembled from three formerly-separate repos via `git subtree add`,
preserving each one's commit history under its current path.
