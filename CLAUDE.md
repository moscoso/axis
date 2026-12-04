# AXIS: notes for Claude

A 4×4 board game: an event-sourced rules engine (`models/`), an Angular PWA
with a Three.js board (`pwa/`), and an online server (`server/`), as npm
workspaces. The rules are drafted in [`docs/`](./docs) (one rulebook per
draft, the last three kept; older ones live at git tags) and logged in
[`CHANGELOG.md`](./CHANGELOG.md).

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

Keep checks quick: the tests, lint and build above are enough for most
changes. Don't run browser tests that play whole games: the container renders
without a GPU, so they take half an hour or more. To check how something
looks, screenshot the one screen that changed. Keep bot runs to a few minutes,
and run them in the background.

## The engine (`models/src/Axis/`)

- `applyAction` (in `rules.ts`) validates an action and emits events;
  `evolve.ts` folds them into state (the reducer keeps the name `evolve`).
  Every state change goes through an event, and replaying the events must
  rebuild the same state (a test checks it).
- The engine plays one draft, `CURRENT_DRAFT` (`PRESETS` in `types.ts`),
  with a few options for playtests; `VARIANTS` are its one-change playtest
  variants. Every option needs a field in `pwa/src/app/game/rule-options.ts`
  (the compiler checks). Keep the options few: when a draft settles, fold or
  cut the options it no longer needs, and tag the commit before cutting old
  rules (`v3.17-final` holds every draft before v3.18, `v3.18-final` v3.18,
  `v3.19-final` v3.19, `v3.20-final` v3.20).
- `examples.ts` is the rules by example, checked by `examples.spec.ts` and
  shown in the app's Rules screen; update them with the rules.
- The words: PICK, SEED, GROW, SPIN (a Spin die turning your piece's
  quadrant; the piece then acts where it lands), CONDUCT (your Core or Atom
  passing a ray on), WARP (passing through the board's edge: an Atom's
  alone), NOVA (a Nuke: all eight squares around), HACK (a × ray or a nova
  dropping their piece), VOID, PULL, NUKE, ORBIT, PASS; the tiers Rune →
  Spar → Core → Atom. SEED is the only word for a new piece on an empty square, in code
  and docs.

## Bot simulations

After `npm run build:models`:

```sh
node models/scripts/simulate.cjs 300 --rows variants   # or rules, all
```

The bots are one-move-deep and greedy. The row sets (the draft's variants,
and a few rule changes to compare) are defined at the top of
`models/scripts/simulate.cjs`.

The bot ladder plays bots that look further ahead against each other (random,
greedy, and `chooseSearchAction` at depth 1–4, which sees to the cycle's end
and never past it), each seed twice with the sides swapped:

```sh
node models/scripts/ladder.cjs 200            # or --rules C, --set dice=draft, --pairs greedy:s4, --stats
```

When you report bot numbers, say what each column means unless it is
obvious: Most Atoms (games that reached the cycle limit, won by whoever held
more Atoms; equal Atoms is a draw), First lead wins (of decided games, the
share won by the side that led cycle 1), Comebacks (of decided games, the
share whose winner had been 3 or more behind on the Force), and which bots
played (s4 looks ahead to the cycle's end; greedy looks one move ahead).
