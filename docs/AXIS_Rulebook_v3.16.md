# AXIS — Rules Draft v3.16: Seed receives, Grow radiates

> **Superseded.** [v3.17, The ring turns](./AXIS_Rulebook_v3.17.md) is now
> the default: the outer ring turns at each cycle's end (Orbit), there is
> no drift, and a game runs to 24 cycles at most. v3.16 stays in the engine
> to compare.

> **Build note.** This is the rules source for the engine's `v3.16` preset,
> the default for every new game until v3.17. It is
> [v3.15, Grow + and Hack ×](./AXIS_Rulebook_v3.15.md) with a fifth action:
>
> - **Seed** an empty square: a new piece whose tier comes from your pieces
>   on the eight squares around it. It draws energy in: no rays go out, the
>   Force doesn't move, and the pieces around it stay as they are.
> - **Grow** takes only your own pieces now: a tier up, and its + rays go
>   out as before. An empty square is Seeded, never Grown.
> - Everything else is v3.15's: Hack ×, Pull, Nuke, rays to the eight
>   squares around, Forcebreak at 8.
> - **The board is random by default:** each element's four squares are
>   scattered over it, a new board each game. v3.15's quadrants, an element
>   to each, stay a setup choice.
> - **Seed is the only word** for putting a new piece on the board, in every
>   rule set: v3.14's one-die move is its Seed (a Rune, which waves).
> - A new variant, **F · Contested**, counts their pieces around a Seed
>   against yours.
> - Two more, **G · Warp** and **H · Warp, not theirs**, try a sixth move:
>   one elemental die turns a square of another element to its own.
>
> v3.15 and v3.14 stay in the engine as rule sets to compare.

> Seed receives: energy is drawn in. Grow radiates: energy goes out in a +.
> Hack strikes: energy goes out in a ×.

![SEED: an arrow in each of the eight squares around points in to the new piece](./images/seed.svg)

## The words

| Word | Meaning |
| --- | --- |
| **PICK** | take a die from the pool |
| **SEED** | a new piece on an empty square, drawn from your pieces around it |
| **GROW** | + energy: your piece a tier up |
| **HACK** | − energy: their piece a tier down |
| **VOID** | a Rune hacked is gone, out of the game |
| **PULL** | draw the Force toward you |
| **NUKE** | sacrifice a piece of yours for Force |
| **WARP** | (variants G, H) a square turned to your die's element |
| **PASS** | no move with your dice |

The tiers are **Rune → Spar → Core → Atom**.

## The game in brief

A 4×4 board of four elements, four squares each, scattered at random each
game (the setup can give each element a quadrant instead). Each side starts
with an **Atom and a Rune**, Dark's opposite Light's through the board's
centre.
Each cycle the lead and the other side PICK the four dice (lead, other,
other, lead), then act one die at a time (lead, other, lead, other). A die
plays only on its own element's squares; a Wild plays anywhere. The square
decides the move.

| Move | Dice | On | What it does |
| --- | --- | --- | --- |
| **Seed** | one die | an empty square | a new piece, its tier by your pieces on the eight squares around it: none or one, a Rune; two, a Spar; three, a Core; four or more, an Atom. No rays, no Force |
| **Grow +** | one die | your piece | it rises a tier (an Atom stays one); then + rays lift your pieces beside it |
| **Hack ×** | one die | their piece | it drops a tier (a Rune is Void); then × rays drop theirs on the diagonals |
| **Pull** | one die | the Force | the Force moves by your pieces on the die's element, 4 at most (a Wild: 1) |
| **Nuke** | both dice, a pair of the piece's element | any piece of yours | it is gone, for Force by its tier: a Rune 1, a Spar 2, a Core 3, an Atom 4; its × rays blast theirs |

A die with nothing left to do passes (its turn goes by), and stays in hand
until the cycle's end.

## Seed

A die on an empty square of its element (a Wild on any) Seeds a new piece
there. Count **your pieces on the eight squares around it**, any tier, any
element:

| Your pieces around | The new piece |
| ---: | --- |
| 0 or 1 | a Rune |
| 2 | a Spar |
| 3 | a Core |
| 4 or more | an Atom |

The eight squares are the ones a ray from that square would reach: round
the board's edges, so a corner square has eight neighbours too (with
variant **B · Readable**, off the edges, a corner has three, an edge five).
Their pieces give nothing. The pieces that feed a Seed stay exactly as they
were: the Seed draws their energy in and sends nothing out, so no rays fire
and the Force doesn't move. A Seeded Atom counts at once: it can complete an
Atommate, and it counts for the drift at the cycle's end.

With variant **F · Contested**, each of their pieces on the eight squares
takes one away: three of yours and one of theirs make a Spar, and more of
theirs than yours still make a Rune.

**Before you confirm**, the board shows what the Seed would make: each
contributing piece's light runs in to the square with an arrow (contested,
a crimson ray runs out to each of theirs), the new piece stands ghosted
there (an Atom too), and its chip names it and its count ("✦ Core · 3
allies", contested "✦ Spar · 3 allies − 1"). The action button says the
same ("Seed Core").

## Rays

A Grow sends **+ rays** to the four squares beside it: each of your pieces
there rises a tier, up to an Atom. A Hack sends **× rays** to the four
diagonal squares: each of their pieces there drops a tier, whatever its
tier, and a Rune there is Void. A ray reaches one square, round the board's
edges (off one side, in at the other), so every square reaches eight. A ray
acts only on the side it is for: + rays leave their pieces alone, × rays
leave yours. A piece a ray changes doesn't send rays in turn. A Seed sends
no rays. With variant **B · Readable** rays stay on the board: a corner
reaches three squares, an edge five, a centre eight.

## Your two dice

Each die does what you like with it: Seed, Grow, Hack or Pull, the same
twice if you want, or both together for a Nuke. With variant
**C · Controlled**, Seed, Grow, Hack and Pull are each once a cycle.

On the board, a spent die leaves its ghost in your rack, and the ghost shows
what it did: a pearl **◇** for a Seed, a green **+** for a Grow, a red **×**
for a Hack, a Nuke's burst. A Pulled die rests in the Pull dock at your end
of the Force track. With variant C, the player cards show the same marks,
lit once made this cycle.

## Nuke

Both dice, as a pair of the piece's element (two of it, it and a Wild, or
two Wilds), sacrifice any piece of yours. The Force moves toward you by its
tier: a Rune 1, a Spar 2, a Core 3, an Atom 4. Its × rays blast their
pieces on the diagonals, each a tier down; what they Hack gives no Force.

## Warp (variants G and H)

With **G · Warp**, one elemental die on a square of another element Warps
it: the square takes the die's element, whatever stands on it (a piece
keeps its tier and its side). A Wild matches every square, so it never
Warps. With **H · Warp, not theirs**, a square their piece stands on can't
be Warped; empty squares and yours can. A Warp sends no rays and moves no
Force, and with variant C it is once a cycle like the rest.

An element can then hold more than four squares, and fewer: a Pull counts
your pieces on the die's element as the board now stands, and a die Seeds,
Grows and Hacks on its element's squares wherever they are now. Pull
exploits the balance; Warp reshapes it.

On the board the squares a die can Warp are lit, and pointing at one names
the change ("↻ Water → Fire"); when it is made, the die flies to the
square, which twists into its new element, and that territory flares.

## The Force

The Force moves by Pulls, Nukes and the board's **drift**: at the end of
each cycle, 1 toward the side with more Atoms. A Hack or a Seed moves no
Force. Reaching **8** on your side wins at once (Forcebreak).

## Winning

- **Forcebreak:** the Force reaching 8 on your side.
- **Atommate:** four of your Atoms in a row, a column or a long diagonal.
- Otherwise, the most Atoms when cycle 16 ends; equal Atoms is a draw.

## Options

The draft's playtest variants, each with one change: **A · Race** (as it
is), **B · Readable** (rays stay on the board),
**C · Controlled** (Seed, Grow, Hack and Pull once a cycle each),
**D · Advantage** (a Pull counts your pieces less theirs), **E · Long**
(Forcebreak at 9), **F · Contested** (a Seed counts your pieces around it
less theirs), **G · Warp** (a die turns a square of another element to its
own) and **H · Warp, not theirs** (the same, never a square their piece
stands on). The setup's **An empty square is Seeded** option switches
between v3.16's Seed and v3.15's Grow on an empty square (`seed`), **A Seed
counts** between your pieces and yours less theirs (`seedCount`), and
**Warp a square** between off, any square and not theirs (`warpSquares`).

## The study

The bots play a one-move-deep greedy game, so these numbers say how the
rules move a game, not whether it is fun or balanced at the table.

300 bot games a row, on the quadrant board (the default when it was run),
against v3.15 and with the variants that touch the Seed (`node models/scripts/simulate.cjs 300 --rows v316`). "Comebacks": the
winner was 3 or more behind on the Force at some point.

| Rules | Light–Dark | Draws | Forcebreak / Atommate / Most Atoms | Cycles | Over by cycle 8 / 12 | Comebacks |
| --- | --- | ---: | --- | ---: | --- | ---: |
| v3.15 | 155–137 | 8 | 81% / 7% / 12% | 11.0 | 24% / 69% | 71% |
| **v3.16 (this default)** | 155–127 | 18 | 68% / 4% / 28% | 13.2 | 5% / 39% | 66% |
| F · Contested | 140–115 | 45 | 62% / 2% / 36% | 13.6 | 3% / 33% | 59% |
| G · Warp | 165–116 | 19 | 68% / 5% / 27% | 13.2 | 3% / 42% | 67% |
| H · Warp, not theirs | 147–120 | 33 | 70% / 3% / 27% | 13.2 | 2% / 42% | 62% |
| B · Readable (rays and Seeds off the edges) | 107–121 | 72 | 43% / 0% / 57% | 14.4 | 3% / 20% | 43% |
| C · Controlled | 158–135 | 7 | 66% / 20% / 13% | 11.8 | 13% / 60% | 71% |

What the Seeds made:

| Rules | Seeds a game | Rune / Spar / Core / Atom | Allies a Seed | Cores made a game |
| --- | ---: | --- | ---: | ---: |
| v3.15 | 7.9 (Grows on empty) | 100% / – / – / – | – | 5.5 |
| **v3.16** | 7.9 | 49% / 27% / 19% / 4% | 1.47 | 7.4 |
| F · Contested | 8.5 | 74% / 15% / 9% / 1% | 1.08 | 5.3 |
| G · Warp | 7.1 | 45% / 33% / 18% / 3% | 1.51 | – |
| H · Warp, not theirs | 7.1 | 43% / 32% / 21% / 4% | 1.59 | – |
| B · Readable | 8.0 | 71% / 15% / 12% / 2% | 0.89 | 4.3 |
| C · Controlled | 10.1 | 45% / 28% / 21% / 6% | 1.62 | 6.8 |

What the numbers say:

- **Seeds draw on their neighbours.** Half of them make more than a Rune: a
  Spar one time in four, a Core one in five, an Atom one in twenty-five.
  More Cores are made (7.4 a game, against 5.5).
- **Games run longer.** The Seed's piece sends no + rays, so the early lift
  v3.15's Grow on an empty square gave is gone: few games are over by cycle
  8 (5%, against 24%), Forcebreak falls to two in three, and more games end
  on the most Atoms (28%), with twice the draws (6%).
- **Contested (F)** makes Seeds smaller (three in four are Runes) and the
  game drawier (15%): a Seed next to their pieces is worth little.
- **Off the edges (B)** a Seed has fewer squares around it to draw on, and
  a quarter of games are draws.
- **Once a cycle (C)** keeps the pace of v3.15 and raises Atommate to 20%.
- **Warp (G, H)** comes about twice a game (2.0, 1.7) and leaves the game's
  shape as it was. G widens Light's edge (59% of decided games, against
  55%); H, which can't touch their squares, draws more (11%). The bots see
  a Warp only for what it does to their next Pull, so it is one to judge at
  the table.
