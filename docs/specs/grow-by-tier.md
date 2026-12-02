# Spec: Grow by tier

> **Status: a playtest option.** Off in v3.17. Four engine options make it
> up: `growByTier`, `directHack` (off: no die targets their pieces),
> `atomsPull` and `wrapAtomsOnly`. Variant **N · Tiered Grow** turns on the
> first three, with `directHack` off; **O · Atoms wrap** is N with
> `wrapAtomsOnly` too. Bot studies informed it; their numbers stay out of
> this file, so the rules can keep changing with playtests.

## The idea

A piece's tier decides what Growing it does, so building a piece up is
building a weapon. In v3.17 a tier is mostly hit points: an Atom's Grow
sends the same + rays as a Rune's. Here each tier up is a stronger move,
and an Atom formation pulls the Force, so building Atoms feeds both ways to
win.

## The rule

A Grow is one die (of the square's element, or a Wild) on **your** piece.
What happens depends on the piece's tier **before** the Grow:

| You Grow a… | It becomes | Then |
| --- | --- | --- |
| **Rune** | a Spar | nothing else |
| **Spar** | a Core | **+ rays:** your pieces on the four squares beside it rise a tier |
| **Core** | an Atom | **+ rays**, and **× rays:** their pieces on the four diagonals drop a tier (a Rune is Void) |
| **Atom** | stays an Atom | **nova:** all **eight** squares around it, your pieces rising a tier and theirs dropping one |

**Atoms pull.** A ray that would lift your piece but reaches your own Atom
(which can't rise) pulls the Force **1** toward you instead, once for each
Atom the wave reaches. A Spar's Grow beside two of your Atoms pulls 2; a
nova pulls once for each of your Atoms around it. Their Atoms don't pull:
a ray only drops them.

**The Nuke.** Any of your pieces can be Nuked, with both dice as a pair of
its element. It goes nova (all eight squares around: yours rise, theirs
drop), pulling as a nova does, then the piece is gone, for Force by its
tier: a **Rune 1**, a **Spar 2**, a **Core 3**, an **Atom 3** and a
**broken step** off your side of the track. Its diagram is the Seed's
turned outward: an arrow in each square around, pointing away.

**No die targets their pieces.** A die Seeds an empty square, Grows your
piece, Pulls, or (with its pair) Nukes your Atom. You strike only with
your pieces' rays.

**Only Atoms wrap** (variant O). Only an Atom's waves (a nova, a Nuke's)
wrap round the board's edges. A Spar's or a Core's Grow stops at them, so
a piece reaches round the edges only once it is an Atom.

Rays otherwise work as in v3.17: one square; a piece a ray changes sends
nothing in turn; each piece changes at most once a move.

A Wild's Grow drops none of theirs: a Core sends no × rays, and a nova only
lifts yours (unless variant **L · Wild rays**). Its pulls are the same.

Seed, Pull and Orbit are unchanged.

## Example

B2 is Fire. Light has Runes on A2 and C2 (beside B2) and on A3 (a
diagonal); Dark has a Rune on A1 and a Spar on C3 (diagonals) and a Rune
on B1 (beside). Light Grows B2 with a Fire die:

| B2 was | B2 | A2, C2 | A3 | A1 | C3 | B1 |
| --- | --- | --- | --- | --- | --- | --- |
| Rune | Spar | Runes | Rune | Rune | Spar | Rune |
| Spar | Core | Spars | Rune | Rune | Spar | Rune |
| Core | Atom | Spars | Rune | Void | Rune | Rune |
| Atom | Atom | Spars | Spar | Void | Rune | Void |

Had A2 and C2 been Light's Atoms, the Spar's Grow would have pulled the
Force 2 toward Light instead of raising them.

## Decisions

- **Only your own Atoms pull.** Rays that reach their Atoms only drop them.
- **A Nuke sacrifices the Atom.** Otherwise one Atom could be Nuked every
  cycle, breaking a step each time.
- **Any piece can be Nuked,** each going nova, for its tier's Force (an
  Atom 3 and a broken step). A Nuke sacrifices its piece; an Atom's Grow
  sends it nova and keeps it.
- **A Rune's Grow only raises it.** It is cheap setup, and the move to
  fall back on when nothing better is open. If playtests find it dead, the
  fix is something new, not the + rays back.
- **The pace is shorter than v3.17's,** and that is fine for a 15–25
  minute game.

## What to watch in playtests

1. Does a Core or an Atom of theirs force you to answer it?
2. Do you build toward a nova, or toward pulls?
3. Can you see the combos coming? The bots found that looking ahead pays
   off much more under these rules than in v3.17. That is depth if people
   can follow it with the move preview, and frustration if they can't.
4. Do waves that stop at the edges (variant O) read more clearly?

## In the app

Each option is a setup choice. A nova's rays are drawn in gold, every way,
in the move preview and its animation. An Atom that will pull shows a
"↗ Pull" mark, and the preview gives the Force the move pulls; when the ray
reaches the Atom, its energy runs to the Force. The action button, the move
card, the log and the rules panel name the nova and the pulls.
