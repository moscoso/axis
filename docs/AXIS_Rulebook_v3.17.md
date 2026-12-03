# AXIS — Rules Draft v3.17: The ring turns

> **Superseded.** [v3.18, Power by tier](./AXIS_Rulebook_v3.18.md) came
> next (a Grow does more as the piece's tier rises, Atoms pull, no die
> targets their pieces, and a Nuke goes nova), then
> [v3.19, The tier ladder](./AXIS_Rulebook_v3.19.md), now the only rule set
> the engine plays.
> v3.17 is kept to read; to play it, or its variants below, check out the
> git tag `v3.17-final`.

> **Build note.** This is the rules source for the engine's `v3.17` preset,
> the default for every new game. It is
> v3.16, Seed receives, Grow radiates with five
> changes:
>
> - **Orbit:** at the end of every cycle the board's outer ring of squares
>   turns one square clockwise, carrying its pieces.
> - **No drift:** the Force moves only by Pulls and Nukes.
> - **A Wild's Hack sends no × rays:** it strikes its target alone.
> - **The broken step:** Nuking one of your Atoms breaks a step off your
>   side of the Force track for good, so you win a step sooner.
> - **24 cycles** at most (16 before).
>
> Everything else is v3.16's: Seed, Grow +, Hack ×, Pull, Nuke, rays to the
> eight squares around, Forcebreak at 8, Atommate, and a random board.
> v3.16, v3.15 and v3.14 stay in the engine as rule sets to compare.

> Seed receives: energy is drawn in. Grow radiates: energy goes out in a +.
> Hack strikes: energy goes out in a ×. And the ring turns.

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
square decides the move. When the cycle ends, the ring turns.

| Move | Dice | On | What it does |
| --- | --- | --- | --- |
| **Seed** | one die | an empty square | a new piece, its tier by your pieces on the eight squares around it: none or one, a Rune; two, a Spar; three, a Core; four or more, an Atom. No rays, no Force |
| **Grow +** | one die | your piece | it rises a tier (an Atom stays one); then + rays lift your pieces beside it |
| **Hack ×** | one die | their piece | it drops a tier (a Rune is Void); then × rays drop theirs on the diagonals (a Wild's Hack sends none) |
| **Pull** | one die | the Force | the Force moves by your pieces on the die's element, 4 at most (a Wild: 1) |
| **Nuke** | both dice, a pair of the piece's element | any piece of yours | it is gone, for Force by its tier: a Rune 1, a Spar 2, a Core 3, an Atom 4; its × rays blast theirs |

A die with nothing left to do passes (its turn goes by), and stays in hand
until the cycle's end.

## Seed

A die on an empty square of its element (a Wild on any) Seeds a new piece
there. Count **your pieces on the eight squares around it**, any tier, any
element: none or one make a Rune, two a Spar, three a Core, four or more an
Atom. The eight squares are the ones a ray from that square would reach,
round the board's edges, so a corner square has eight neighbours too. Their
pieces give nothing, and the pieces that feed a Seed stay exactly as they
were: no rays fire and the Force doesn't move. A Seeded Atom counts at once:
it can complete an Atommate.

## Rays

A Grow sends **+ rays** to the four squares beside it: each of your pieces
there rises a tier, up to an Atom. A Hack sends **× rays** to the four
diagonal squares: each of their pieces there drops a tier, and a Rune there
is Void. **A Wild's Hack sends no × rays:** a Wild reaches any square, but
strikes its target alone. A ray reaches one square, round the board's edges, and acts only on
the side it is for. A piece a ray changes doesn't send rays in turn.

## Your two dice

Each die does what you like with it: Seed, Grow, Hack or Pull, the same
twice if you want, or both together for a Nuke. With variant
**C · Controlled**, each of them is once a cycle.

## Nuke

Both dice, as a pair of the piece's element (two of it, it and a Wild, or
two Wilds), sacrifice any piece of yours. The Force moves toward you by its
tier: a Rune 1, a Spar 2, a Core 3, an Atom 4. Its × rays blast their
pieces on the diagonals, each a tier down; what they Hack gives no Force.

**The broken step.** Nuking an Atom also breaks the last step off your side
of the Force track, for good: you now win by Forcebreak at 7 instead of 8,
then 6, and never below 4. Your opponent's side stays as it was, and a
Nuke that wins at once breaks nothing. On the
board the step tears away, its shards left floating beside the track, and
your emblem moves in to the new end.

## Orbit

When the cycle's last die is played, the board's **outer ring of twelve
squares turns one square clockwise** (as either side sees it), like an
orrery: each square moves on to the next place in the ring, carrying its
element and its piece. The four squares in the centre and their pieces stay
where they are.

So a piece keeps its element (the dice that reach it, what it counts for a
Pull), but where it stands changes, and so does the board's pattern of
elements round the centre. Lines move: the turn can complete a line of four
Atoms, or break one. If it completes a line for one side, that side wins by
Atommate; for both at once, the game is a draw.

On the board the ring visibly turns, its tiles sliding round with their
pieces on them.

With variant **K · Pieces orbit**, only the pieces move: each steps onto
the next square of the ring and takes that square's element, and the
squares stay where they are.

## The Force

The Force moves only by **Pulls and Nukes**: no drift, and a Hack or a Seed
moves no Force. Reaching **8** on your side wins at once (Forcebreak), or
less by the steps your Atom Nukes have broken.

## Winning

- **Forcebreak:** the Force reaching 8 on your side (less your broken steps).
- **Atommate:** four of your Atoms in a row, a column or a long diagonal,
  made by a move or by the ring turning.
- Otherwise, the most Atoms when cycle 24 ends; equal Atoms is a draw.

## Options

The draft's playtest variants, each with one change: **A · Race** (as it
is), **B · Readable** (rays stay on the board), **C · Controlled** (each
move once a cycle), **D · Advantage** (a Pull counts your pieces less
theirs), **E · Long** (Forcebreak at 9), **F · Contested** (a Seed counts
your pieces around it less theirs), **G · Warp** and **H · Warp, not
theirs** (a die turns a square of another element to its own), **I ·
Drift** (v3.16's drift: at each cycle's end the Force moves 1 toward the
side with more Atoms), **J · Still** (the ring doesn't turn), **K ·
Pieces orbit** (only the ring's pieces move, onto the next squares'
elements), **L · Wild rays** (a Wild's Hack sends its × rays, as in
v3.16) and **M · Whole track** (an Atom Nuke breaks no step).

Options for bot play only, for now (the board has no way for a person to
play them yet): **Swap** a piece, **Fusion Seed** and **Storms**.

The setup's board can be random (the default) or quadrants, an element to
each.

Bot studies informed this draft. Their numbers stay outside the rulebook, so
the rules can keep changing with playtests.
