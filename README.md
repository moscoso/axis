# AXIS

**AXIS: Light & Dark Elemental Dominion** — monorepo for the game's three packages:

| Package | Path | Description |
|---|---|---|
| `axis-models` | [`models/`](./models) | Pure TypeScript game logic — board, rules, dealer, AI bots |
| `axis-server` | [`server/`](./server) | Node + Socket.IO authoritative game server |
| `axis-pwa` | [`pwa/`](./pwa) | Angular PWA client |

## Quick start

```bash
npm install            # links workspaces, installs all deps in one pass
npm run build          # build every package
npm test               # run tests in every package
npm run develop:server # dev-mode server with auto-reload
npm run start:pwa      # ng serve
```

`models` is a workspace dependency of `server` and `pwa`. Edits in `models/`
take effect in the consumers without a publish/install cycle.

## Meridian (v19 playtest)

[AXIS v19 "Meridian"](./docs/AXIS_Rulebook_v19.md) is a 4×4 redesign being
playtested alongside the v18 online game. Its rules engine and bot live in
`models/src/Meridian/`. To play it locally against the bot or pass-and-play,
with no server or login needed:

```bash
npm run build:models   # rebuild after changing models/
npm run develop:pwa    # then open http://localhost:4200/meridian
```

`/meridian` opens the 3D board (three.js, with cannon-es physics dice); its
**Top** button switches to a straight-down view. The game flow lives in one
controller (`pwa/src/app/meridian/meridian.controller.ts`). The 3D scene
animates the engine's domain events (`State.lastEvents`, see
`models/src/Meridian/events.ts`), and the engine stays the only authority.
There is no 2D fallback: without WebGL the page says so.

What changed, and when, is in [CHANGELOG.md](./CHANGELOG.md).

To review the board's UI, `npm run shots` screenshots it in every state worth
checking, at desktop and phone sizes, and `npm run shots:view` opens a gallery
of them with notes for review. See
[pwa/tools/screenshots/README.md](./pwa/tools/screenshots/README.md).

The PWA dev server has dependency pre-bundling turned off (`prebundle: false`
in `pwa/angular.json`), so it rebuilds whenever `models/dist` changes. With
pre-bundling on, it kept serving a stale `axis-models`, which broke the
Meridian pages in confusing ways. A dev server started before that change still
needs one restart; if a page ever runs old rules, stop the server, delete
`pwa/.angular/cache`, and start it again.

## History

This repo was assembled from three formerly-separate repos via `git subtree add`,
preserving each one's commit history under its current path.
