# AXIS — Rules Draft v3.15: Grow + and Hack ×

> **Superseded.** [v3.16, Seed receives, Grow radiates](./AXIS_Rulebook_v3.16.md)
> is now the default: an empty square is Seeded, a piece whose tier comes
> from your pieces around it. v3.15 stays in the engine to compare.

> **Build note.** This is the rules source for the engine's `v3.15` preset,
> the default for every new game. It is
> [v3.14, Warp and Nuke](./AXIS_Rulebook_v3.14.md) cut to four actions:
>
> - **The square decides.** A die on an empty square or your own piece
>   **Grows**, and sends **+** rays; a die on their piece **Hacks**, and
>   sends **×** rays. Cast is gone: a Grow on an empty square makes the Rune.
> - **Any die, any move:** Grow, Hack or Pull with each die, the same twice
>   if you like.
> - **Pull** by your pieces on the die's element, 4 at most.
> - **Nuke** takes any piece of yours, for Force by its tier.
> - **Rays reach only the eight squares around**, round the board's edges,
>   and lift or drop any tier.
> - **8** on your side wins (Forcebreak), and each element holds one of the
>   board's quadrants.
> - **Gone:** Cast, Warp, the Atom-only Nuke and its drain, and rays that run
>   along their lines through your Atoms.
>
> This default is the playtest setup that was most fun at the table. v3.15
> was first drafted with Grow, Hack and Pull once a cycle each (now variant
> **C · Controlled**); both studies are below. v3.14 stays in the engine as a
> second rule set, to compare.

> Positive energy lands and spreads in a +. Negative energy lands and
> spreads in a ×.

## The words

| Word | Meaning |
| --- | --- |
| **PICK** | take a die from the pool |
| **GROW** | + energy: a Rune on an empty square, or your piece a tier up |
| **HACK** | − energy: their piece a tier down |
| **VOID** | a Rune hacked is gone, out of the game |
| **PULL** | draw the Force toward you |
| **NUKE** | sacrifice a piece of yours for Force |
| **PASS** | no move with your dice |

The tiers are **Rune → Spar → Core → Atom**.

## The game in brief

A 4×4 board of four elements, four squares each. Each side starts with an
**Atom and a Rune**, Dark's opposite Light's through the board's centre.
Each cycle the lead and the other side PICK the four dice (lead, other,
other, lead), then act one die at a time (lead, other, lead, other). A die
plays only on its own element's squares; a Wild plays anywhere.

| Move | Dice | On | What it does |
| --- | --- | --- | --- |
| **Grow +** | one die | an empty square, or your piece | a Rune there, or your piece a tier up (an Atom stays one); then + rays lift your pieces beside it |
| **Hack ×** | one die | their piece | it drops a tier (a Rune is Void); then × rays drop theirs on the diagonals |
| **Pull** | one die | the Force | the Force moves by your pieces on the die's element, 4 at most (a Wild: 1) |
| **Nuke** | both dice, a pair of the piece's element | any piece of yours | it is gone, for Force by its tier: a Rune 1, a Spar 2, a Core 3, an Atom 4; its × rays blast theirs |

A die with nothing left to do passes (its turn goes by), and stays in hand
until the cycle's end.

## Rays

A Grow sends **+ rays** to the four squares beside it: each of your pieces
there rises a tier, up to an Atom. A Hack sends **× rays** to the four
diagonal squares: each of their pieces there drops a tier, whatever its
tier, and a Rune there is Void. A ray reaches one square, round the board's
edges (off one side, in at the other), so every square reaches eight. A ray
acts only on the side it is for: + rays leave their pieces alone, × rays
leave yours. A piece a ray changes doesn't send rays in turn. With variant
**B · Readable** rays stay on the board: a corner reaches three squares, an
edge five, a centre eight.

## Your two dice

Each die does what you like with it: Grow, Hack or Pull, the same twice if
you want, or both together for a Nuke. A Grow's + rays never hit the side
that Hacked, so Growing a Hacked piece back is a repair, not a reply. With
variant **C · Controlled**, Grow, Hack and Pull are each once a cycle, so
the repair also spends your one Grow.

On the board, a spent die leaves its ghost in your rack, and the ghost shows
what it did: a green **+** for a Grow, a red **×** for a Hack, a Nuke's burst.
A Pulled die rests in the Pull dock at your end of the Force track. With
variant C, the player cards show the same marks, lit once made this cycle.

## Nuke

Both dice, as a pair of the piece's element (two of it, it and a Wild, or
two Wilds), sacrifice any piece of yours. The Force moves toward you by its
tier: a Rune 1, a Spar 2, a Core 3, an Atom 4. Its × rays blast their
pieces on the diagonals, each a tier down; what they Hack gives no Force.

## The Force

The Force moves by Pulls, Nukes and the board's **drift**: at the end of
each cycle, 1 toward the side with more Atoms. A Hack moves no Force.
Reaching **8** on your side wins at once (Forcebreak).

## Winning

- **Forcebreak:** the Force reaching 8 on your side.
- **Atommate:** four of your Atoms in a row, a column or a long diagonal.
- Otherwise, the most Atoms when cycle 16 ends; equal Atoms is a draw.

## Options

The draft's playtest variants, each with one change: **A · Race** (as it
is), **B · Readable** (rays stay on the board), **C · Controlled** (Grow,
Hack and Pull once a cycle each: v3.15's first form, with the regions and
Forcebreak of this default), **D · Advantage** (a Pull counts your pieces
less theirs), **E · Long** (Forcebreak at 9). The setup's **Actions** option switches between v3.15's Grow +
and Hack × and v3.14's Cast and Warp; **Rays reach** between beside and
along lines.

## The study

The bots play a one-move-deep greedy game, so these numbers say how the
rules move a game, not whether it is fun or balanced at the table.

### The default (the playtest setup)

300 bot games a row, against v3.15's first form and with each of its changes
undone at a time (`node models/scripts/simulate.cjs 300 --rows playtest`).
"Comebacks": the winner was 3 or more behind on the Force at some point.

| Rules | Light–Dark | Draws | Forcebreak / Atommate / Most Atoms | Cycles | Comebacks | Nukes a game |
| --- | --- | ---: | --- | ---: | ---: | ---: |
| v3.15 first form | 147–112 | 41 | 46% / 10% / 43% | 13.8 | 54% | 3.11 |
| **v3.15 (this default)** | 155–137 | 8 | 81% / 7% / 12% | 11.0 | 71% | 3.46 |
| random regions | 165–132 | 3 | 78% / 14% / 8% | 10.4 | 68% | 3.32 |
| Grow, Hack, Pull once a cycle each | 160–125 | 15 | 77% / 3% / 20% | 11.5 | 65% | 4.05 |
| Pull once a cycle | 154–139 | 7 | 81% / 7% / 13% | 11.0 | 69% | 3.53 |
| Pull less theirs (advantage) | 162–130 | 8 | 76% / 9% / 15% | 11.1 | 70% | 3.44 |
| rays stay on the board | 147–141 | 12 | 76% / 7% / 18% | 11.9 | 50% | 2.53 |
| Forcebreak 9 | 156–133 | 11 | 75% / 8% / 18% | 11.7 | 70% | 3.57 |
| random first lead | 140–154 | 6 | 82% / 6% / 12% | 10.9 | 72% | 3.40 |

- **A race to the Force.** Four games in five end by Forcebreak, about a
  quarter of them by cycle 8, and the Force comes in three even parts: Pulls,
  Nukes and the drift (7 to 9 steps a game each).
- **Atoms are fuel, not a hoard.** About 15 are made and 15 knocked down a
  game; 1.5 stand at the end. Atommate is rare (7%).
- **Comebacks are common** (71%), and draws rare (3%).
- **Quadrants** make it fairer and halve the Atommates; a Pull with every
  die barely matters (the bots seldom Pull twice a cycle).

### The first form

300 bot games a row, v3.15 as first drafted (Grow, Hack and Pull once a cycle
each, a Pull less theirs, rays kept off the edges, Forcebreak 9, random
regions) against v3.14 and with one rule changed at a time
(`node models/scripts/simulate.cjs 300 --rows v315`). "Grown straight back"
is the share of die Hacks whose piece its owner Grows back on their next
turn; in brackets, how often that reply also Hacks the hacker.

| Rules | Light–Dark | Draws | Forcebreak / Atommate / Most Atoms | Cycles | Grown straight back (hitting the hacker) | Nukes a game |
| --- | --- | ---: | --- | ---: | --- | ---: |
| v3.14 | 142–148 | 10 | 52% / 32% / 16% | 11.5 | 73% (59%) | 0.38 |
| **v3.15 first form** | 147–112 | 41 | 46% / 10% / 43% | 13.8 | 35% (0%) | 3.11 |
| v3.15, rays wrap | 161–113 | 26 | 62% / 8% / 30% | 12.7 | 33% (0%) | 4.20 |
| v3.15, rays along their lines | 162–123 | 15 | 57% / 19% / 24% | 12.1 | 33% (0%) | 3.97 |
| v3.15, no once-a-cycle limit | 160–123 | 17 | 57% / 17% / 26% | 12.4 | 55% (0%) | 2.51 |
| v3.15, × reaches the struck tier or lower | 139–121 | 40 | 44% / 11% / 45% | 13.8 | 38% (0%) | 2.34 |
| v3.15, Forcebreak 8 | 148–120 | 32 | 59% / 8% / 32% | 12.8 | 35% (0%) | 3.15 |
| v3.15, random first lead | 139–125 | 36 | 48% / 11% / 41% | 13.4 | 35% (0%) | 2.96 |

What the numbers say:

- **The back-and-forth is gone.** A reply to a Hack never hits the hacker
  any more (59% under v3.14), and only a third of Hacks are Grown straight
  back (73%). The once-a-cycle limit is what holds them: without it, 55%.
- **Nukes are no longer rare:** about 3 a game (0.4 under v3.14), most of
  them midgame Spars and Cores, and they are now as big a source of Force as
  Pulls (about 8 steps a game each).
- **Atoms are harder to keep.** With × rays dropping any tier, Atommate falls
  to 10% and games go longer, so more end on the most Atoms, and **14% are
  draws** (equal Atoms at cycle 16). Forcebreak at 8 or rays that wrap bring
  draws down: the default does both.
- **The first lead has an edge** (Light leads cycle 1: 147–112). A random
  first lead shares it out (139–125).
