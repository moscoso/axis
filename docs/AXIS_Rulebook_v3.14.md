# AXIS — Rules Draft v3.14: Warp and Nuke

> **Build note.** This is the rules source for the engine's `v3.14` preset,
> the only rule set the engine plays. It is
> [v3.13, Four Tiers](./AXIS_Rulebook_v3.13.md) with the Atom's moves made
> simple:
>
> - **Warp:** one die of its element (or a Wild) moves your Atom to an empty
>   square beside it, round the edges, and it waves where it lands.
> - **Nuke:** a pair of its element (two of it, it and a Wild, or two Wilds)
>   sacrifices your Atom for Force.
> - **Gone:** Shift (and its swap), the Atom Pulse, the old Warp that
>   sacrificed an Atom for Force, and every option for these moves.
>
> The presets before it (v3.10 to v3.13) are gone from the engine: their code
> is at the git tag `axis-presets-v3.10-v3.13`, and their rulebooks stay in
> this folder.

> An Atom has two moves: go, or go out with a bang.

## The words

Every core action is one syllable and four letters.

| Word | Meaning | Before |
| --- | --- | --- |
| **PICK** | take a die from the pool | Draft |
| **SEED** | place a Rune on an empty square | Seed |
| **GROW** | lift a piece a tier | Evolve |
| **HACK** | knock an enemy piece down a tier | Attack, Break |
| **VOID** | a Rune hacked is gone, out of the game | (a Rune breaks) |
| **CHIP** | minor damage, with the chips option only | Crack |
| **HEAL** | a + ray restores a chipped piece (chips only) | Heal |
| **WAVE** | the eight rays a piece sends out | Pulse |
| **WARP** | move your Atom a square | Shift, Swap |
| **NUKE** | sacrifice an Atom for Force | Nuke |
| **PULL** | draw the Force toward you | Pull |
| **PASS** | no move with your dice | Discard |

The tiers are **Rune, Spar, Core, Atom** (the Spar was the Gem).

## The game in brief

Four tiers, **Rune → Spar → Core → Atom**, on a 4×4 board of four elements.
Each side starts with an **Atom and a Rune**, Dark's opposite Light's through
the board's centre.
Each cycle the lead and the other side PICK the four dice (lead, other,
other, lead), then act one die at a time (lead, other, lead, other).

| Move | Dice | What it does |
| --- | --- | --- |
| Seed | one die, on an empty square of its element | a Rune there; it waves |
| Grow | one die, on your piece below an Atom, on its element | up a tier; it waves |
| Hack | one die, on their piece on its element | down a tier (a Rune is Void) |
| **Warp** | one die, on your Atom on its element | to an empty square beside it; it waves |
| **Nuke** | a pair of the Atom's element | your Atom is gone, for Force; its diagonals blast |
| Pull | one die, once a cycle | the Force moves by your pieces on its element, less theirs (a Wild: 1) |

A **wave** goes out from the piece in eight rays, one square each (passing
through your own Atoms, round the edges): its + rays Grow each of your
pieces a tier, its × rays Hack each enemy piece of its tier or lower down a
tier. A Hack moves no Force: the Force moves only by Pulls, Nukes and the
board's **drift**: at the end of each cycle, 1 toward the side with more
Atoms.

Win by **Forcebreak** (the Force at 9 on your side), **Atommate** (four of
your Atoms in a row, a column or a long diagonal), or the **most Atoms** when
cycle 16 ends.

## Warp

**Cost:** one die of the element of the square your Atom stands on, or a Wild.

**Move:** your Atom goes one square up, down, left or right, onto an **empty**
square of any element. Off an edge, it comes in on the far edge (as rays
do; without wrapping, it stays on the board).

**Wave:** where it lands, it waves as an Atom: + rays Grow your pieces beside
it, × rays Hack theirs down a tier (every tier: an Atom's reach is all of
them).

A Warp can complete an Atommate, carry an Atom away from a threat, or bring
its wave to the enemy. An Atom boxed in on all four sides can't Warp.

## Nuke

**Cost:** both your dice, a pair of the Atom's square's element: two of it,
one of it and a Wild, or two Wilds (two Wilds Nuke any of your Atoms).

**Force:** 1, and 1 more for each of your pieces on the four squares beside it
(round the edges), any tier: 1 to 5. They stay as they are.

**Blast:** the Atom's × rays, as its wave, Hack every enemy piece they reach,
for **no** Force. Everything reads the board as it stood before. A
Nuke can win by Forcebreak.

## Pull

**Cost:** one die, once a cycle (the die rests in your Pull dock).

**Force:** count your pieces on the squares of the die's element, whatever
their tiers, take away your opponent's there, and move the Force that far
toward you. Nothing when it is 0 or less. An element has four squares, so a
Pull is at most 4: there is no other cap. A Wild Pulls a flat 1, wherever
the board stands.

## The drift

At the end of every cycle, the board draws the Force **1 toward the side
with more Atoms** (nothing when they are level). No one moves it and it
costs nothing: it rewards holding Atoms cycle after cycle, and it can win by
Forcebreak. On the board, each of that side's Atoms sends a spark into the
Force.

## Options

Every rule the Atom's moves had is fixed now. The options that remain change
the rest of the game, for experiments: the tiers (3 or 4), chips, the rays'
reach, the Pull, wrapping, conduction, the lead, the Force target and the
cycle limit. The setup's variants are the draft with one change:
**A · Dominion** (as it is), **B · Aggressive** (a Force for each Hack),
**C · Controlled** (Pulls capped at 2), **D · Readable** (no wrapping),
**E · Tiers** (a Pull counts tiers, at most 3, and no drift).

## On the board

- **Warp:** name it (or tap your Atom), and the board lights where it can
  go; tap one. The button says "Warp B3 → C3" and what its wave does. The
  die flies into the Atom, it glides one square (out past an edge and in
  from the other when it wraps), and waves.
- **Every piece lights its cell**, as the Spar did: a pool of its light
  ringed by a broken circle, softer under a Rune, brighter under a Core. The
  Atom's metal ring is gone.
- **The Core is bigger**, second only to the Atom: a larger heart in a wider
  cage.

## The Force study

With no Force per Hack, the Force needs another engine. A Pull of pieces
alone almost never reaches Forcebreak; counting tiers works but needs an
arbitrary cap (3) or a far target (16). The board's drift does it with
neither: a Pull of pieces (at most 4, the board's own limit) and 1 toward
more Atoms at each cycle's end, Forcebreak at 9. 300 bot games a row
(`node models/scripts/simulate.cjs 300 --rows drift`, `--rows fours`):

| Force | Light–Dark | Draws | Forcebreak / Atommate / Most Atoms | Cycles |
| --- | --- | ---: | --- | ---: |
| **pieces + drift 1 to more Atoms (v3.14)** | 166–127 | 7 | 51% / 30% / 19% | 12.1 |
| pieces, no drift | 165–121 | 14 | 7% / 52% / 41% | 13.6 |
| pieces + drift by the Atom difference | 164–133 | 3 | 75% / 18% / 8% | 10.6 |
| pieces + drift by the piece difference | 124–174 | 2 | 85% / 10% / 6% | 8.7 |
| pieces + drift 1, Forcebreak 8 | 165–127 | 8 | 61% / 23% / 16% | 11.7 |
| tiers, at most 3, no drift | 150–139 | 11 | 63% / 19% / 18% | 11.7 |
| tiers, no cap, Forcebreak 9 / 12 / 16 | 150–149 / 147–148 / 155–132 | 1 / 5 / 13 | 89% / 74% / 58% Forcebreak | 9.2 / 11.1 / 12.5 |
| tiers, no cap + drift 1 | 142–155 | 3 | 91% / 6% / 3% | 8.5 |

What the numbers say:

- **The drift keeps all three wins in play** at Forcebreak 9, with no cap
  but the board's own, and it is about 8 of the Force's steps a game: holding
  Atoms matters every cycle, not only at the end.
- **The first lead has an edge** with a Pull of pieces (about 55%; Light
  leads cycle 1 in these games): playing with a random first lead
  (`firstLead: random`) shares it out.
- **Stronger drifts end the game on the Force** (by the Atom difference,
  75%; by pieces, 85% and Dark's way), and so does a tier Pull with the
  drift (91%).

## The study

Before the Pull counted tiers (a Force per Hack, a Pull of pieces), 300
seeded bot games a row (`node models/scripts/simulate.cjs 300 --rows rules`):

| Rules | Light–Dark | Draws | Forcebreak / Atommate / Most Atoms | Cycles | Warps a game | Nukes a game |
| --- | --- | ---: | --- | ---: | ---: | ---: |
| **v3.14** | 144–146 | 10 | 48% / 24% / 28% | 13.3 | 3.1 | 0.01 |
| + rays lift lower tiers only | 88–71 | 141 | 31% / 1% / 68% | 15.0 | 0.9 | 0 |
| × rays reach any tier | 157–115 | 28 | 41% / 23% / 36% | 13.6 | 1.3 | 0.03 |
| three tiers | 149–148 | 3 | 40% / 39% / 21% | 12.0 | 3.4 | 0.02 |
| cycle limit 20 | 143–155 | 2 | 55% / 30% / 15% | 14.1 | 3.4 | 0.01 |
| no wrapping | 149–144 | 7 | 55% / 12% / 32% | 13.4 | 1.8 | 0.01 |

What the numbers say:

- **The most even draft yet:** Light and Dark level (144–146), the first
  lead winning 48%, draws 3%, and all three ways to win in play.
- **Warp is a real move:** about 13 chances and 3 Warps a game, most of them
  onto another element's square (territory for Pulls); 6 games in 300 ended
  in an Atommate made by a Warp.
- **The bots still almost never Nuke** (four chances a game, one of them +3,
  taken once in a hundred games): they would rather Grow, Warp or Hack.
  One-move bots undervalue it; watch it in playtests.
- **Wrapping matters:** without it Warps halve and Atommates fall to 12%.
