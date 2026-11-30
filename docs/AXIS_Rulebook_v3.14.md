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
| **CAST** | place a Rune on an empty square | Cast |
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
Each cycle the lead and the other side PICK the four dice (lead, other,
other, lead), then act one die at a time (lead, other, lead, other).

| Move | Dice | What it does |
| --- | --- | --- |
| Cast | one die, on an empty square of its element | a Rune there; it waves |
| Grow | one die, on your piece below an Atom, on its element | up a tier; it waves |
| Hack | one die, on their piece on its element | down a tier (a Rune is Void), 1 Force |
| **Warp** | one die, on your Atom on its element | to an empty square beside it; it waves |
| **Nuke** | a pair of the Atom's element | your Atom is gone, for Force; its diagonals blast |
| Pull | one die, once a cycle | the Force moves by your pieces on its element, less theirs (a Wild: 1) |

A **wave** goes out from the piece in eight rays, one square each (passing
through your own Atoms, round the edges): its + rays Grow each of your
pieces a tier, its × rays Hack each enemy piece of its tier or lower down a
tier, for 1 Force each.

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
them), for 1 Force each.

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

## Options

Every rule the Atom's moves had is fixed now. The options that remain change
the rest of the game, for experiments: the tiers (3 or 4), chips, the rays'
reach, the Pull, wrapping, conduction, the lead, the Force target and the
cycle limit. The setup's variants are the draft with one change:
**A · Dominion** (as it is), **B · Aggressive** (one Force a wave that
Hacks), **C · Controlled** (Pulls capped at 2), **D · Readable** (no
wrapping), **E · Peaceful** (no Force for Hacks).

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

## The study

300 seeded bot games a row (`node models/scripts/simulate.cjs 300 --rows rules`):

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
