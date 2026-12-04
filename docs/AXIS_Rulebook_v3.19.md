# AXIS — Rules Draft v3.19: The tier ladder

> **Superseded.** [v3.20, Spin, off the roll](./AXIS_Rulebook_v3.20.md) is
> now the only rule set the engine plays: a Spin face replaces one Wild (it
> turns your piece's quadrant, and the piece acts from where it lands), the
> dice are played straight off the roll with no pick, a Wild Pulls by your
> best element and a Spin Pulls 1, and the ring stands still. v3.19 is kept
> to read; to play it, check out the git tag `v3.19-final`.

> **Build note.** This is the rules source for the engine's `v3.19` preset,
> the default for every new game and the only rule set the engine plays. It
> is v3.18, Power by tier (its rulebook is at the git tag `v3.18-final`) with a new ladder:
>
> - **Every Grow sends rays, more as the tier rises:** a Rune + rays; a
>   Spar or a Core + and × rays; an Atom + and × rays that warp. The Atom's
>   nova is gone (a Nuke still goes nova).
> - **Your Cores and Atoms conduct:** a ray that reaches one passes through
>   to the next square.
> - **Only Atoms warp:** only an Atom's rays pass through the board's
>   edges, and only your Atoms count across an edge for a Seed.
> - **A Wild strikes like any die.** Its Grow drops their pieces again.
>
> Two new playtest options: Cores rising as rays pass (variant B), and the
> dice rolled to each side instead of drafted (variant G). The option for
> wrapping is gone: warping is now an Atom's. Everything else is v3.18's.
> The earlier drafts are kept at the git tags `v3.17-final` and
> `v3.18-final`.

> Seed draws energy in. A Grow sends it out, further as a piece rises.

## The words

| Word | Meaning |
| --- | --- |
| **PICK** | take a die from the pool |
| **SEED** | a new piece on an empty square, drawn from your pieces around it |
| **GROW** | a die on your piece: it rises a tier, and sends rays by its tier |
| **CONDUCT** | your Core or Atom passing a ray on to the next square |
| **WARP** | passing through the board's edge, out at one side and in at the other: an Atom's alone |
| **NOVA** | a Nuke's energy, out to all eight squares around |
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
| **Seed** | one die | an empty square | a new piece, its tier by your pieces around it: none or one, a Rune; two, a Spar; three, a Core; four or more, an Atom |
| **Grow** | one die | your piece | it rises a tier, and sends rays by the tier it was: see below |
| **Pull** | one die | the Force | the Force moves by your pieces on the die's element (a Wild: 1) |
| **Nuke** | both dice, a pair of the piece's element | any piece of yours | it goes nova, then it is gone, for Force by its tier |

No die can be used on their pieces. A die with nothing left to do passes,
and stays in hand until the cycle's end.

A Seed counts your pieces on the eight squares around it, any tier and any
element. Across the board's edge only your Atoms count: an Atom warps, so it
stands beside a square on the far edge too.

## The tier ladder

What a Grow sends depends on the tier of the piece **before** it rises:

| You Grow a… | It becomes | It sends |
| --- | --- | --- |
| **Rune** | a Spar | **+ rays:** your pieces on the four squares beside it rise a tier |
| **Spar** | a Core | **+ rays**, and **× rays:** their pieces on the four diagonal squares drop a tier (a Rune is Void) |
| **Core** | an Atom | + and × rays |
| **Atom** | stays an Atom | + and × rays that **warp** |

A Core sends what a Spar does, but a Core on the board **conducts**, and an
Atom conducts too, and is the only piece whose rays warp. A Wild's Grow
sends the same rays as any die's.

## Rays

A ray reaches the square beside its source, in its direction. A + ray lifts
your piece there, up to an Atom; a × ray drops their piece there, whatever
its tier. A piece a ray changes doesn't send rays in turn, and each piece
changes at most once a move.

**Conduct.** When a ray reaches your own Core or Atom, it passes through to
the next square in its line, and on through as many of your Cores and Atoms
as stand there, until it meets anything else. The pieces it passes stay as
they are. Their pieces never conduct your rays. A ray that comes all the way
round the board stops at its source.

**Warp.** A ray stops at the board's edge, unless it is an Atom's: an
Atom's rays warp, off one edge and in at the other, so an Atom on the edge
still reaches all eight squares around it.

**Atoms pull.** A + ray that reaches your own Atom (which can't rise) pulls
the Force **1** toward you as it passes through, once for each of your
Atoms. Their Atoms don't pull: a × ray only drops them.

## Nuke

Both dice, as a pair of the piece's element (two of it, it and a Wild, or
two Wilds), sacrifice any piece of yours. It goes **nova** (all eight
squares around: yours rise, theirs drop, your Atoms there pull; the nova is
not conducted, and warps only from an Atom), then it is gone, and the Force
moves toward you by its tier:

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

The setup keeps seven choices for playtests; everything else above is
fixed.

| Option | Choices |
| --- | --- |
| A ray through your Core | **passes on** (as above), or **lifts it**: a + ray lifts your Core to an Atom as it passes |
| The dice | **drafted** (as above), or **rolled**: no pick; each side plays the two dice rolled for it |
| The board | **random**, or **quadrants** (an element to each) |
| Orbit | **the ring turns**, or **still** |
| Who leads | **alternate** each cycle, or **the Force** (the side it favours leads; an even Force alternates) |
| Forcebreak | 8 (any number) |
| The cycle limit | 24 |

The draft's variants are one change each: **A · As drafted**, **B · Cores
rise**, **C · Still**, **D · Quadrants**, **E · Force leads**, **F · Long**
(Forcebreak at 9) and **G · Rolled**.

Bot studies informed this draft. Their numbers stay outside the rulebook, so
the rules can keep changing with playtests.
