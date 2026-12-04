# AXIS — Onboarding Plan (rules codex, tutorial, levels)

Status: plan only, nothing built. Written 2026-11-27 against rules draft
v3.8 (its rulebook is at the git tag `v3.17-final`); updated 2026-11-28 after
the engine was cut down to v3.8 only, the 2D page was removed, Warp returned
and Pass was allowed on any turn. The rules have since moved on to
[v3.21](./AXIS_Rulebook_v3.21.md): the plan's order of work still holds, but
its rule details are v3.8's.

Goal: teach a new player the game inside the app. Three pieces were
considered: a rules **codex** (a browsable reference with playable demos), a
guided **tutorial** with voice, and **levels** (Beginner and Expert rule
sets).

## The constraint: the rules are still moving

v3.5, v3.6, v3.7 and v3.8 are four drafts in a row. v3.8 alone removed Warp,
Build, resonance and the Wild push, changed what a pair does, and renamed the
Rift to the Force. Teaching content written against v3.7 would have been
mostly rewritten.

So the order of work follows one question: **when a rule changes, what does
this piece cost?**

| Piece | When a rule changes | Decision |
| --- | --- | --- |
| Sandbox (set up any position and dice, then play) | Nothing: it is the engine | Build first |
| Rule examples shared by the tests and the codex | A test fails and names the stale entry; one fix repairs both | Built |
| Codex, plain | Reads the examples; one sentence per rule | Built, replacing the Rules dialog |
| First-time tips (one line per engine event type) | One line per changed event | Optional, small |
| Codex, polished (page design, glossary links) | Design survives, but polish on moving content is wasted | After the rules hold |
| Levels | The fairness data must be rerun, and a level is a promise to players | After the rules hold |
| Tutorial and voice | Lesson order, wording and voice lines all rework | After the rules hold |

"After the rules hold" means a draft or two with no change to the actions.

## Stage 1: what iterates with the rules

### Rule examples (built)

`models/src/Axis/examples.ts` holds the rules by example: 17 entries in
seven topics (Seed, Evolve, Attack, Pulses, Warp, Pass, Winning). Each is one
rule sentence, a small position, Light's dice, one move, and what must be true
afterwards (every piece on the board, the Force, and the win if it ends the
game). Squares are named as players read them.

```ts
{
    id: 'pulse-cross',
    topic: 'pulse',
    rule: "A piece you Evolve pulses as its new tier. A Gem's × rays break enemy Runes, but can't touch a Gem.",
    pieces: [['B3', 'light', 'rune'], ['C2', 'dark', 'rune'], ['A4', 'dark', 'gem']],
    dice: ['fire'],
    move: { type: 'evolve', on: 'B3' },
    after: { pieces: [['B3', 'light', 'gem'], ['A4', 'dark', 'gem']], force: 1 },
}
```

- `examples.spec.ts` plays every example through the engine and names each
  test by its rule, so a rule that changes fails by name.
- `playExample(example, options)` also plays one under another setup. The
  codex uses it to mark the rules a game's setup changes.
- Numbers in a sentence (`{forceTarget}`, `{attackForce}`, `{warpForce}`,
  `{passForce}`) are filled from the options.
- The older tests in `Axis.spec.ts` stay. They check things an example
  can't say (error messages, the log, the lists of legal moves), so a changed
  rule can fail in both files. Folding their positions into the examples is
  still open.

### Codex, plain (built)

`pwa/src/app/game/rules-codex/` replaces the text of the Rules dialog.

- The rules are listed by topic. "Show" plays a rule's example through the
  real engine on a small drawn board: the position, then the result, with a
  badge on each square the move changed and the same summary chips the HUD
  uses. Before and After step between the two.
- The board is a flat drawing (`mini-board.ts`), not the 3D board, so it needs
  no three.js and several could sit on one page later.
- The examples show the standard rules. When a game's setup differs, the codex
  lists the changed options and marks each rule that plays differently.
- The cycle, the tiers and the Atoms ending stay as short text, since they are
  not one move on one position.

### Sandbox

The same plumbing as a demo (load a position into the controller) with an
editor on top: click a square to cycle its piece, set each die's face and
owner, set the Force and whose action it is, then play on with the normal
board, previews and undo. It needs no content, so it never goes stale, and it
answers design questions ("what does an Atom's pulse do here?") without
dealing games until the position comes up.

### What the controller needs

`GameController.start()` only deals a random game. The sandbox needs one
addition: start from a given `State`. `Axis.exampleState()` builds one
from an example, and `openPlaytest()` shows the pattern for loading history.

## Stage 2: after the rules hold

### First-time tips

One short tip per engine event type, shown the first time that event happens
in a real game (first Pass, first lead change, the cycle limit nearing).
Typed as a record over the event types, so a new event type without a tip is
a compile error.

### Levels

Proposed: **Beginner** = alternate draft and alternating lead; **Expert** =
snake draft and the Force lead (today's default).

- Alternate draft: draft lead, other, lead, other; act other, lead, other, lead.
- Snake draft: draft lead, other, other, lead; act lead, other, lead, other.

Bot results under v3.8 as of 2026-11-28 (commit `07a72f7`: Warp back, Pass on
any turn), 300 seeded bot-versus-bot games per row (one-move bots, a one-off
script that is not in the repo):

| Draft | Lead | Light | Dark | Draw | Longest run of one side leading (avg) | Cycles |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Alternate | Alternates (Beginner) | 120 | 116 | 64 | 1.0 | 10.8 |
| Snake | Alternates | 125 | 140 | 35 | 1.0 | 10.4 |
| Snake | Force (Expert) | 134 | 134 | 32 | 6.9 | 9.8 |
| Alternate | Force | 148 | 98 | 54 | 6.2 | 10.2 |

- The Beginner set is fair between bots, with twice the draws of Expert.
- The lead rule is what changes the feel; draft order alone changes little.
- Alternate draft with the Force lead favors Light, so the two switches must
  be offered as one Level choice, never separately.
- Gaps of about 15 games are noise. Rerun for every draft: a day earlier,
  before Warp returned and Pass opened up, the same rows read 140–144–16,
  148–142–10, 132–154–14 and 184–110–6.

Until then, a Beginner set can be tried with no code: set the two options in
the setup dialog and save them under a name. Finished games are recorded
under that name and compared in the Playtests table.

Beginner should also turn on help that costs no rules: tips, move previews
and an easier bot (the bot has one strength today).

Open: whether Beginner changes the draft too, or only the lead (one rule to
relearn at Expert instead of two).

### Tutorial

One idea per lesson, on small scripted positions with scripted dice; the
player makes every move. Aim: under 10 minutes. Outline against v3.8, to be
redone against the rules that hold:

| # | Lesson | The player does | Teaches |
| --- | --- | --- | --- |
| 1 | Seed | Taps a glowing Fire square with a Fire die | Dice play on their element |
| 2 | Evolve | Uses dice on their Rune, twice | Rune → Gem → Atom; Atoms are points |
| 3 | + rays | Seeds beside their own Rune | What you Seed pulses and lifts your pieces |
| 4 | × rays | Evolves a piece diagonal to an enemy Rune | Attacks, and the Force |
| 5 | Tiers | Evolves a Gem to an Atom to reach an enemy Gem | Attacks only reach a lower tier |
| 6 | Attack | Uses a die on an enemy Atom | The only way to hit an Atom |
| 7 | Wilds and pairs | Seeds a Gem with a pair | Wilds go anywhere |
| 8 | A full cycle | Drafts and plays four dice | Draft and lead, worded per level |
| 9 | Win now | Finds a Forcebreak, then an Atommate | The two instant wins |
| 10 | First game | Plays Beginner rules against an easy bot | Everything, with tips |

A lesson step is a rule example plus coaching: the lines to say, what to
spotlight, which moves the player may make, and the event that completes it.
Beyond Stage 1 the controller needs a scripted opponent (the bot loop always
calls `chooseBotAction`) and a way to limit the legal moves to a lesson's.

### Voice

- The browser's speech synthesis: free and nothing added to the bundle, but
  voice quality varies by device. There is no speech code in the app today.
- Captions are always shown and the voice reads them. Each line has display
  text and an optional spoken form ("×" is said as "diagonal").
- One short sentence per utterance. Steps advance on the player's move, never
  on the speech ending.
- A Voice toggle separate from Sound: on in the tutorial, off in normal play.
  The action bar's prompt is already an `aria-live` region, so the tutorial's
  caption is live only while the voice is off.
- Recorded lines can replace the synthesized voice file by file once the
  rules lock, as with the placeholder sounds.

### Codex, polished

The reference point is an in-game encyclopedia where each entry pairs tight
text with a looping demo: its own route (so it works outside a game), a topic
list, fact chips per entry ("Uses 1 die", "Pulses: yes"), demos that loop,
terms in the HUD that link to their entry, and a "Try it" link to the matching
lesson. Several demos looping on one page need the small 2D drawing; the 3D
board can show only one.
