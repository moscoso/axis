# AXIS — Rules Draft v3.18: Power by tier

> **Superseded.** [v3.19, The tier ladder](./AXIS_Rulebook_v3.19.md) is now
> the only rule set the engine plays: every Grow sends rays (a Rune + rays,
> a Spar or a Core + and ×, an Atom rays that warp), your Cores and Atoms
> conduct rays, only Atoms warp, and a Wild strikes like any die. v3.18 is
> kept to read; to play it, check out the git tag `v3.18-final`.

> **Build note.** This is the rules source for the engine's `v3.18` preset,
> the default for every new game and the only rule set the engine plays. It
> is v3.17, The ring turns (its rulebook is at the git tag `v3.18-final`) with Grow by tier:
>
> - **A piece's tier decides what Growing it does:** a Rune just rises; a
>   Spar sends + rays; a Core + and × rays; an Atom goes **nova** on all
>   eight squares around it.
> - **No die targets their pieces.** There is no Hack move: you strike
>   only with your pieces' rays.
> - **Atoms pull:** a ray that would lift your piece but reaches your Atom
>   pulls the Force instead.
> - **A Nuke of any piece goes nova,** for Force by its tier (an Atom's
>   also breaks a step).
>
> Everything else is v3.17's: Seed, the Pull, Orbit, the broken step,
> Forcebreak at 8, Atommate, 24 cycles, a random board. The engine plays
> v3.18 alone: the earlier drafts, their options and the saved games that
> used them are kept at the git tag `v3.17-final` (commit `a63d350`).

> Seed draws energy in. A Grow sends it out, more as a piece rises. A nova
> sends it everywhere.

## The words

| Word | Meaning |
| --- | --- |
| **PICK** | take a die from the pool |
| **SEED** | a new piece on an empty square, drawn from your pieces around it |
| **GROW** | a die on your piece: it rises a tier, and sends rays by its tier |
| **NOVA** | an Atom's Grow, or a Nuke: energy out to all eight squares around |
| **HACK** | a × ray (or a nova) on their piece: it drops a tier |
| **VOID** | a Rune that drops is gone, out of the game |
| **PULL** | draw the Force toward you |
| **NUKE** | sacrifice a piece of yours for Force |
| **ORBIT** | the ring turning at each cycle's end |
| **PASS** | no move with your dice |

The tiers are **Rune → Spar → Core → Atom**.

## The game in brief

A 4×4 board of four elements, four squares each, scattered at random each
game (the setup can give each element a quadrant instead). Each side starts
with an **Atom and a Rune**, Dark's opposite Light's through the board's
centre. Each cycle the lead and the other side PICK the four dice (lead,
other, other, lead), then act one die at a time (lead, other, lead, other).
A die plays only on its own element's squares; a Wild plays anywhere. The
square decides the move. When the cycle ends, the ring turns, and the lead
passes to the other side.

| Move | Dice | On | What it does |
| --- | --- | --- | --- |
| **Seed** | one die | an empty square | a new piece, its tier by your pieces on the eight squares around it: none or one, a Rune; two, a Spar; three, a Core; four or more, an Atom |
| **Grow** | one die | your piece | it rises a tier, and sends rays by the tier it was: see below |
| **Pull** | one die | the Force | the Force moves by your pieces on the die's element, 4 at most (a Wild: 1) |
| **Nuke** | both dice, a pair of the piece's element | any piece of yours | it goes nova, then it is gone, for Force by its tier |

No die can be used on their pieces. A die with nothing left to do passes,
and stays in hand until the cycle's end.

## Grow by tier

What a Grow does depends on the tier of the piece **before** it rises:

| You Grow a… | It becomes | Then |
| --- | --- | --- |
| **Rune** | a Spar | nothing else |
| **Spar** | a Core | **+ rays:** your pieces on the four squares beside it rise a tier |
| **Core** | an Atom | **+ rays**, and **× rays:** their pieces on the four diagonal squares drop a tier (a Rune is Void) |
| **Atom** | stays an Atom | **nova:** on all **eight** squares around it, your pieces rise a tier and theirs drop one |

So a Rune's Grow is setup, a Core is a threat, and an Atom is a weapon you
can fire every cycle. A Wild's Grow drops none of theirs: a Core it Grows
sends + rays only, and its nova only lifts yours.

## Rays

A ray reaches the one square next to its source, in its direction, round
the board's edges (off one side, in at the other), so every square has
eight around it. A + ray (and a nova) lifts your pieces, up to an Atom; a ×
ray (and a nova) drops theirs, whatever their tier. A piece a ray changes
doesn't send rays in turn, and each piece changes at most once a move.

**Atoms pull.** A ray that would lift your piece but reaches your own Atom
(which can't rise) pulls the Force **1** toward you instead, once for each
Atom it reaches. A Spar's Grow beside two of your Atoms pulls 2; a nova
pulls once for each of your Atoms around it. Their Atoms don't pull: a ray
only drops them.

## Nuke

Both dice, as a pair of the piece's element (two of it, it and a Wild, or
two Wilds), sacrifice any piece of yours. It goes **nova** (all eight
squares around: yours rise, theirs drop, your Atoms there pull), then it is
gone, and the Force moves toward you by its tier:

| You Nuke a… | Force |
| --- | --- |
| Rune | 1 |
| Spar | 2 |
| Core | 3 |
| Atom | 3, and a **broken step** |

**The broken step.** Nuking an Atom also breaks the last step off your side
of the Force track, for good: you now win by Forcebreak at 7 instead of 8,
then 6, and never below 4. Your opponent's side stays as it was, and a
Nuke that wins at once breaks nothing.

## Orbit

When the cycle's last die is played, the board's **outer ring of twelve
squares turns one square clockwise** (as either side sees it): each square
moves on to the next place in the ring, carrying its element and its piece.
The four squares in the centre stay where they are. The turn can complete a
line of four Atoms, or break one; if it completes a line for both sides at
once, the game is a draw.

## The Force

The Force moves only by Pulls, Atoms pulling and Nukes. Reaching **8** on
your side wins at once (Forcebreak), less the steps your Atom Nukes have
broken.

## Winning

- **Forcebreak:** the Force reaching 8 on your side (less your broken steps).
- **Atommate:** four of your Atoms in a row, a column or a long diagonal,
  made by a move or by the ring turning.
- Otherwise, the most Atoms when cycle 24 ends; equal Atoms is a draw.

## Options

The setup keeps six choices for playtests; everything else above is fixed.

| Option | Choices |
| --- | --- |
| Rays wrap round the edges | **all waves** (as above), **only an Atom's** (an Atom's nova or Nuke; other waves stop at the edges, and Seeds still count round them), or **none** (rays and Seeds stop at the edges: a corner has three squares around it, an edge five) |
| The board | **random**, or **quadrants** (an element to each) |
| Orbit | **the ring turns**, or **still** |
| Who leads | **alternate** each cycle, or **the Force** (the side it favours leads; an even Force alternates) |
| Forcebreak | 8 (any number) |
| The cycle limit | 24 |

The draft's variants are one change each: **A · As drafted**, **B · Atoms
wrap**, **C · No wrap**, **D · Still**, **E · Quadrants**, **F · Force
leads** and **G · Long** (Forcebreak at 9).

Bot studies informed this draft. Their numbers stay outside the rulebook, so
the rules can keep changing with playtests.
