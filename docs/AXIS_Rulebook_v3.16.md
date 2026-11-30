# AXIS — Rules Draft v3.16: Seed receives, Grow radiates

> **Build note.** This is the rules source for the engine's `v3.16` preset,
> the default for every new game. It is
> [v3.15, Grow + and Hack ×](./AXIS_Rulebook_v3.15.md) with a fifth action:
>
> - **Seed** an empty square: a new piece whose tier comes from your pieces
>   on its element's other squares, wherever they are. It draws energy in:
>   no rays go out, the Force doesn't move, and the pieces it draws on stay
>   as they are. An element has four squares, so a Seed is at most a Core.
> - **Grow** takes only your own pieces now: a tier up, and its + rays go
>   out as before. An empty square is Seeded, never Grown.
> - Everything else is v3.15's: Hack ×, Pull, Nuke, rays to the eight
>   squares around, Forcebreak at 8, quadrant regions.
> - **Seed is the only word** for putting a new piece on the board, in every
>   rule set: v3.14's one-die move is its Seed (a Rune, which waves).
> - A new variant, **F · Around**, draws instead on your pieces on the
>   eight squares around a Seed, any element, so four or more make an Atom.
>
> v3.15 and v3.14 stay in the engine as rule sets to compare.

> Seed receives: energy is drawn in. Grow radiates: energy goes out in a +.
> Hack strikes: energy goes out in a ×.

![SEED: your pieces on the other three squares of its element send their energy in to the new piece](./images/seed-element.svg)

## The words

| Word | Meaning |
| --- | --- |
| **PICK** | take a die from the pool |
| **SEED** | a new piece on an empty square, drawn from your pieces on its element |
| **GROW** | + energy: your piece a tier up |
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
plays only on its own element's squares; a Wild plays anywhere. The square
decides the move.

| Move | Dice | On | What it does |
| --- | --- | --- | --- |
| **Seed** | one die | an empty square | a new piece, its tier by your pieces on its element's other squares: none or one, a Rune; two, a Spar; three, a Core. No rays, no Force |
| **Grow +** | one die | your piece | it rises a tier (an Atom stays one); then + rays lift your pieces beside it |
| **Hack ×** | one die | their piece | it drops a tier (a Rune is Void); then × rays drop theirs on the diagonals |
| **Pull** | one die | the Force | the Force moves by your pieces on the die's element, 4 at most (a Wild: 1) |
| **Nuke** | both dice, a pair of the piece's element | any piece of yours | it is gone, for Force by its tier: a Rune 1, a Spar 2, a Core 3, an Atom 4; its × rays blast theirs |

A die with nothing left to do passes (its turn goes by), and stays in hand
until the cycle's end.

## Seed

A die on an empty square of its element (a Wild on any) Seeds a new piece
there. Count **your pieces on its element's other squares**, wherever they
stand on the board, any tier:

| Your pieces on its element | The new piece |
| ---: | --- |
| 0 or 1 | a Rune |
| 2 | a Spar |
| 3 | a Core |

An element has four squares, so a Seed draws on three at most and is at
most a Core: Atoms come by Growing. On the quadrant board an element's
squares are its quadrant, so a Seed draws on the rest of its quadrant. Their
pieces give nothing, and nor do yours on other elements, even beside it.
The pieces that feed a Seed stay exactly as they were: the Seed draws their
energy in and sends nothing out, so no rays fire and the Force doesn't move.

With variant **F · Around**, a Seed draws instead on your pieces on the
eight squares around it, any element, round the board's edges as rays go
(with variant B, off the edges); four or more make an Atom, and a Seeded
Atom can complete an Atommate.

![SEED, around (variant F): your pieces on the eight squares around send their energy in](./images/seed-around.svg)

**Before you confirm**, the board shows what the Seed would make: each
contributing piece's light runs in to the square with an arrow, the new
piece stands ghosted there, and its chip names it and its allies
("✦ Core · 3 allies"). The action button says the same ("Seed Core").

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
(Forcebreak at 9) and **F · Around** (a Seed draws on the eight squares
around it, any element). The setup's **An empty square is Seeded** option
switches between v3.16's Seed and v3.15's Grow on an empty square (`seed`),
and **A Seed's allies** between its element and around it (`seedAllies`).

## The study

The bots play a one-move-deep greedy game, so these numbers say how the
rules move a game, not whether it is fun or balanced at the table.

300 bot games a row, against v3.15 and with the variants that touch the
Seed (`node models/scripts/simulate.cjs 300 --rows v316`). "Comebacks": the
winner was 3 or more behind on the Force at some point.

| Rules | Light–Dark | Draws | Forcebreak / Atommate / Most Atoms | Cycles | Over by cycle 8 / 12 | Comebacks |
| --- | --- | ---: | --- | ---: | --- | ---: |
| v3.15 | 155–137 | 8 | 81% / 7% / 12% | 11.0 | 24% / 69% | 71% |
| **v3.16 (this default)** | 112–109 | 79 | 55% / 0% / 45% | 13.9 | 3% / 30% | 49% |
| random regions | 150–104 | 46 | 68% / 0% / 32% | 13.2 | 5% / 38% | 64% |
| F · Around | 155–127 | 18 | 68% / 4% / 28% | 13.2 | 5% / 39% | 66% |
| B · Readable (rays stay on the board) | 86–97 | 117 | 39% / 0% / 61% | 14.6 | 3% / 18% | 33% |
| C · Controlled | 127–116 | 57 | 58% / 0% / 42% | 13.9 | 4% / 29% | 54% |

What the Seeds made, and the pieces they left:

| Rules | Seeds a game | Rune / Spar / Core / Atom | Allies a Seed | Cores / Atoms made | Atoms at the end |
| --- | ---: | --- | ---: | --- | ---: |
| v3.15 | 7.9 (Grows on empty) | 100% / – / – / – | – | 5.5 / 15.2 | 1.5 |
| **v3.16** | 9.2 | 100% / 0% / 0% / 0% | 0.01 | 2.5 / 7.9 | 0.5 |
| random regions | 8.3 | 100% / 0% / 0% / 0% | 0.01 | 3.2 / 9.7 | 0.7 |
| F · Around | 7.9 | 49% / 27% / 19% / 4% | 1.47 | 7.4 / 16.8 | 1.3 |

What the numbers say:

- **The bots' Seeds are all Runes.** A Spar needs two of your pieces on an
  element with its fourth square empty, and the bots almost never hold that
  (0.01 allies a Seed), even with the elements scattered. They look one
  move ahead, so they never fill an element on purpose; players at the
  table may, and that is the thing to watch.
- **Fewer pieces climb.** A new piece sends no + rays, so fewer Cores (2.5
  a game, 5.5 under v3.15) and half the Atoms are made, and half an Atom
  stands at the end. The Force comes mostly from Pulls (17 steps a game).
- **Slower, with many draws.** Few games are over by cycle 8 (3%), and with
  so few Atoms a quarter of games end level on Atoms (often none each) at
  cycle 16: 26% draws, against 3% under v3.15. Variants B and C make it
  worse; random regions help a little (15%).
- **Around (F)** is the Seed that climbs: half its Seeds make more than a
  Rune (a Spar one time in four, a Core one in five, an Atom one in
  twenty-five), and it keeps v3.15's pace and its few draws (6%).
