# Meridian screenshots: a guide

This tool shows you the Meridian 3D board in every state a player can reach
without playing it yourself. It shoots real game positions at desktop and
phone sizes and puts the shots in a gallery. There you can compare a run with
the one before, leave notes, and keep before-and-after evidence of a change.

It answers questions like these:

- What does each move look like when it's chosen, previewed and locked in?
- Did my change break the phone layout?
- Show me that this fix worked.

## Quick start

From the repo root (or from `pwa/`):

```powershell
npm run shots
```
```powershell
npm run shots:view
```

The first takes 88 shots in about 6 minutes, building the app first. The
second serves the gallery at http://localhost:4420. Open it in any browser,
and leave the command running while you look.

## Everyday workflows

### 1. Review the UI after a change

1. Make the change.
2. Run `npm run shots`. The run before is kept for comparison.
3. Run `npm run shots:view` and open http://localhost:4420.
4. Set **Compare** to **Side by side** to see the previous run next to the
   new one for every shot.

### 2. Critique the shots and send feedback

1. In the gallery, click a shot to open it full size. Use ← and → to step
   through the shots.
2. Press **N** and type a note, such as "the Confirm button covers the log
   on phones". Notes save as you type.
3. When you're done, click **Copy notes**. It copies every note as a
   Markdown list, each naming its shot, for example
   `act-rich / staged:gem · phone tilt`.
4. Paste that list into a chat with Claude, or into an issue. Whoever reads it
   can find each shot by its name.

Notes stay in your browser between runs, attached to the position, state,
size and view, so they carry over to the next run of the same shot.

### 3. Prove a fix with before-and-after evidence

Pick a name for the change. Use filters to shoot only the states it affects,
and use the **same filters** for both halves:

```powershell
npm run shots -- --evidence gem-ghost --before --suite full --positions act-rich,act-pair --states staged:gem --viewports desktop,phone --title "A locked-in Gem Cast shows its ghost Gem" --note "Gem Casts had no preview ghost."
```

Make the fix, then run the same command with `--after` (the title and note
are remembered):

```powershell
npm run shots -- --evidence gem-ghost --after --suite full --positions act-rich,act-pair --states staged:gem --viewports desktop,phone
```

Each shot taken both times becomes one image: before and after side by side,
labelled with their commits. When the shot has a move on a square, a close-up
of that square is added below each.

Find them in the gallery under **Before-and-after evidence →**, or at
http://localhost:4420/evidence/. Shots of states the change added, which have
no "before" to compare with, are listed after the pairs under **New in
after**. Evidence sets are kept until you delete their folders. A normal run
never touches them.

If the code has already changed, set the change aside to shoot the "before"
half: `git stash push -- <file>`, run with `--before`, then `git stash pop`
and run with `--after`.

### 4. Iterate fast on one thing

You don't need all 88 shots while you work on one state:

```powershell
npm run shots -- --viewports phone --positions act-rich --states staged
```

That gives every locked-in move on the phone in a couple of minutes, most of
it the build. To skip the build, add `--no-build` to reuse the last one when
the app hasn't changed. Or add `--url http://localhost:4200` and the tool
shoots your running `ng serve` instead; restart `ng serve` first if it might
be stale.

A filtered run replaces the gallery's latest run, and the full set moves to
**Previous**. Run plain `npm run shots` again for a complete gallery, or use
an evidence set when you want to keep a targeted comparison.

## Reading the gallery

- **Sections** are game positions. The heading gives the seed, cycle, Force,
  the dice in hand and the moves open.
- **Rows** are states. Each row has the state's name, its id (such as
  `act-rich / kind:evolve`), and the prompt and button text the player saw.
- **Cells** are the sizes and views of that state, side by side: desktop
  first, then phone.
- **The top bar** filters by size, view, position or text, sets the
  comparison mode, sizes the thumbnails, and copies or clears notes.
- **In the full-size view:** ← and → step through shots, **C** toggles the
  comparison with the previous run, **N** writes a note, and **Esc** closes it.

## What gets shot

**Positions** come from real games. The tool plays seeded bot games with the
current rules and takes the first moment that fits each description. The same
seeds always give the same positions, until the rules change.

| Position | What it shows |
| --- | --- |
| `draft` | Cycle 1, the pool on offer |
| `act-split` | Two dice in hand that don't pair |
| `act-pair` | Two dice that pair, so a Gem is open |
| `act-rich` | Mid-game with every move open (Evolve, Attack, Rune, Gem, Warp, Pull) |
| `last-die` | One die left in hand |
| `bot-turn` | The bot to move, with your last move in the side panel |
| `win-forcebreak`, `win-atommate`, `win-atoms` | Each way a game ends |

**States** are what the player has done in a position:

| State | What it shows |
| --- | --- |
| `idle` | Nothing chosen |
| `peek:<move>` | Pointing at a move chip (its targets light up), or at Pull (its Force preview) |
| `kind:<move>` | A move chosen: its targets on the board and in the side panel |
| `hover:<move>` | Hovering one target: the preview, not locked in |
| `staged:<move>` | A move locked in, waiting for Confirm (`staged:pull` too) |
| `die`, `pair` | One die chosen, or both as a pair |
| `alternatives` | Locked in on a square that has other moves |
| `drag` | A die dragged: from the rack over a target square, or in the draft off the tray |
| `peek:die`, `pick` | In the draft: pointing at a pool die (its squares lit), and a die picked, waiting for Confirm |
| `log`, `setup`, `rules`, `playtests` | The log, and each dialog |
| `victory`, `victory-dismissed` | The result dialog, and the board behind it |

The moves are `evolve`, `attack`, `rune`, `gem`, `warp` and `pull`.

**Sizes:**

| Name | Screen |
| --- | --- |
| `desktop` | 1920×1080 |
| `laptop` | 1366×768 |
| `tablet` | 820×1180, touch |
| `phone` | 390×844, touch |

On the touch sizes the HUD uses its touch wording, as on a real device.

**Views:** `tilt` is the tabletop camera, and `top` is the straight-down
camera of the Top button.

**Suites:**
- **`core` (the default):** every state of `act-rich`, plus a few telling
  states of each other position, on desktop and phone. It adds the top view
  and the laptop and tablet sizes for a few states.
- **`full`:** every state of every position, at every size, in both views.
  That's a few hundred shots, so filter it.

## Options

| Option | What it does |
| --- | --- |
| `--suite core\|full` | Which set of shots (default `core`) |
| `--viewports desktop,phone` | Only these sizes |
| `--views tilt,top` | Only these views |
| `--positions act-rich,win` | Only positions whose name contains one of these |
| `--states staged,die` | Only states whose name contains one of these |
| `--theme abyss` | Shoot the table in another theme (`celestial`, `abyss`) |
| `--url http://localhost:4200` | Shoot a running dev server instead of building |
| `--no-build` | Reuse the last build in `pwa/dist/screenshots` |
| `--evidence <name> --before` or `--after` | Shoot one half of an evidence set |
| `--title "…"`, `--note "…"` | An evidence set's title and description |
| `--png` | PNG instead of JPEG (not for evidence) |
| `--headed` | Show the browser while it shoots |

Gallery server: `npm run shots:view -- --port 4500` uses another port. To
rewrite the gallery page without shooting again, run
`node tools/screenshots/shots.mjs gallery` from `pwa/`.

## Where things go

```
pwa/screenshots/                (git-ignored)
├── index.html                  the gallery
├── latest/                     the last run, with manifest.json
├── previous/                   the run before it
└── evidence/
    ├── index.html              every evidence set, newest first
    └── <name>/
        ├── index.html          the set's page
        ├── before/  after/     the two halves, each with manifest.json
        └── compare/            one stitched image per pair
pwa/dist/screenshots/           the development build the shots use
```

Everything under `pwa/screenshots/` stays on this machine. To share evidence,
send the images in `compare/` (each one is self-contained) or copy the set
somewhere tracked.

## Troubleshooting

- **The positions play by old rules.** The tool reads the built engine, so run
  `npm run build:models` after changing rules.
- **The shots show old UI with `--url`.** Your `ng serve` is stale. Restart
  it, or drop `--url` so the tool builds.
- **"Neither Chrome nor Edge could be started."** The tool drives an
  installed Chrome or Edge, so install one.
- **Port 4420 is in use.** Pass `--port` to `shots:view`, or stop whatever is
  using 4420.
- **Two runs differ slightly with no code change.** The scene has idle motion
  (turning sigils, a slow camera drift, pulsing dice), so compare for real
  differences, not pixels.
- **A filtered run replaced the whole gallery.** That's expected: the full
  set is under **Previous**. Run `npm run shots` again for a complete gallery.

## How it works

- `shots.mjs` builds a development bundle and serves it. It needs Angular's
  dev-mode `ng` hooks to reach the page's components, and production builds
  drop them.
- It opens the app in your Chrome or Edge through `playwright-core`.
  Headless Chrome uses the real GPU, so the renders match what you see.
- For each position it replays the game with the controller's
  `openPlaytest`. It waits until the animations end and the camera stops
  easing (apart from its slow idle drift). Then it sets each state through the
  controller, waits again, and takes the shot.
- The bot is held still and sound is off. Nothing is recorded outside the
  throwaway browser profile.
- `positions.mjs` finds the positions, `gallery.mjs` writes the gallery, and
  `evidence.mjs` writes the evidence sets and stitches their images.

**To add a state:** add a case in `inPage` (the code that runs in the page),
a label in `STATE_LABEL`, and a place in `statesFor`.

**To add a position:** add an entry to `WANTED` in `positions.mjs`. Running
`node tools/screenshots/positions.mjs` lists the positions it finds.
