# AXIS: notes for Claude

A 4×4 board game: an event-sourced rules engine (`models/`), an Angular PWA
with a Three.js board (`pwa/`), and an online server (`server/`), as npm
workspaces. The rules are drafted in [`docs/`](./docs) (one rulebook per
draft) and logged in [`CHANGELOG.md`](./CHANGELOG.md).

## Working agreements

- **Commit only when asked. Push only when asked.** Never commit
  `.claude/launch.json` (a local dev-server config).
- Commits are Conventional Commits with plain-English subjects and bodies
  (`feat!: rules draft v3.16, …`, `feat(pwa): …`, `fix(pwa): …`,
  `docs: …`); a rules change that changes play is `feat!`.
- Rule changes are decided by playtests; bot simulations inform them but
  are not the verdict on balance.
- Don't stop processes you didn't start (the user often has a dev server on
  port 4200).

## Build and check

The PWA and the server read the engine from `models/dist`, so rebuild it
after any engine change:

```sh
npm install
npm run build:models
npm test          # engine (mocha), server (mocha), PWA (vitest)
npm run lint
npm run build:pwa
```

`npm run develop:pwa` serves the app on port 4200.

## The engine (`models/src/Axis/`)

- `applyAction` (in `rules.ts`) validates an action and emits events;
  `evolve.ts` folds them into state (the reducer keeps the name `evolve`).
  Every state change goes through an event, and replaying the events must
  rebuild the same state (a test checks it).
- The rules are options; `PRESETS` in `types.ts` names the drafts and
  `CURRENT_DRAFT` the default. `VARIANTS` are the current draft's one-change
  playtest variants. Every option needs a field in
  `pwa/src/app/game/rule-options.ts` (the compiler checks).
- `examples.ts` is the rules by example, checked by `examples.spec.ts` and
  shown in the app's Rules screen; update them with the rules.
- The words: PICK, SEED, GROW (+), HACK (×), VOID, PULL, NUKE, PASS, and
  WARP (a square to another element, an option); the
  tiers Rune → Spar → Core → Atom. SEED is the only word for a new piece
  on an empty square, in code and docs; the earlier drafts' word for it is
  gone (old saved names survive only in `playtests.ts`, to load them).

## Bot simulations

After `npm run build:models`:

```sh
node models/scripts/simulate.cjs 300 --rows v316   # or playtest, v315, rules, …
```

The bots are one-move-deep and greedy. The row sets are defined at the top
of `models/scripts/simulate.cjs`.

The bot ladder plays bots that look further ahead against each other (random,
greedy, and `chooseSearchAction` at depth 1–4, which sees to the cycle's end
and never past it), each seed twice with the sides swapped:

```sh
node models/scripts/ladder.cjs 200            # or --rules v3.15, --rules B, --pairs greedy:s4
```
