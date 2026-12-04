# AXIS — Rules Draft v3.20: Spin, off the roll

> **Superseded.** [v3.21, A Rune each, in turn](./AXIS_Rulebook_v3.21.md) is
> now the only rule set the engine plays: each side starts with one Rune and
> no Atom, and the dice off the roll go lead, other, lead, other. v3.20 is
> kept to read; to play it, check out the git tag `v3.20-final`.

> **Build note.** This is the rules source for the engine's `v3.20` preset,
> the default for every new game and the only rule set the engine plays. It
> is [v3.19, The tier ladder](./AXIS_Rulebook_v3.19.md) with a new face on
> the dice and no draft:
>
> - **The Spin face** replaces one of the two Wilds: the faces are Fire,
>   Water, Earth, Air, Wild and Spin. A Spin die turns your piece's
>   quadrant, and the piece acts from where it lands without rising.
> - **Played straight off the roll:** no pick. The lead plays a die, the
>   other side plays two in a row, the lead plays the last. Your first die
>   of the cycle may go with a second at once.
> - **Pulls:** a Wild Pulls by your best element (1 at the least), and a
>   Spin Pulls 1.
> - **A Nuke gives less:** a Rune 0, a Spar 1, a Core 2, an Atom 2 (and
>   its broken step). Every Nuke still goes nova.
> - **Cores rise:** a + ray that passes through your Core lifts it to an
>   Atom, always (it was v3.19's variant B).
> - **The ring stands still.** Orbit is now a playtest option (variant C).
>
> The draft (pick first, then act) stays as variant G. The v3.19 option for
> rolling each side its own dice is gone. Everything else is v3.19's. The
> earlier drafts are kept at the git tags `v3.17-final`, `v3.18-final` and
> `v3.19-final`.

> Seed draws energy in. A Grow sends it out, further as a piece rises. A
> Spin moves the board under it.

## The words

| Word | Meaning |
| --- | --- |
| **SEED** | a new piece on an empty square, drawn from your pieces around it |
| **GROW** | a die on your piece: it rises a tier, and sends rays by its tier |
| **SPIN** | a Spin die on your piece: its quadrant turns, and the piece acts from where it lands |
| **CONDUCT** | your Core or Atom passing a ray on to the next square |
| **WARP** | passing through the board's edge, out at one side and in at the other: an Atom's alone |
| **NOVA** | a Nuke's energy, out to all eight squares around |
| **HACK** | a × ray (or a nova) on their piece: it drops a tier |
| **VOID** | a Rune that drops is gone, out of the game |
| **PULL** | draw the Force toward you |
| **NUKE** | sacrifice a piece of yours for Force |
| **PICK** | take a die from the pool (only when the dice are drafted, variant G) |
| **ORBIT** | the ring turning at each cycle's end (variant C) |
| **PASS** | no move with your dice |

The tiers are **Rune → Spar → Core → Atom**.

## The game in brief

A 4×4 board of four elements, four squares each, scattered at random each
game (the setup can give each element a quadrant instead). Each side starts
with an **Atom and a Rune**, Dark's opposite Light's through the board's
centre. Each cycle four dice are rolled, each with the faces **Fire, Water,
Earth, Air, Wild and Spin**, and the lead passes to the other side when the
cycle ends.

An element's die plays only on its own element's squares; a Wild plays
anywhere; a Spin plays on any piece of yours. The square decides the move.

| Move | Dice | On | What it does |
| --- | --- | --- | --- |
| **Seed** | one die | an empty square | a new piece, its tier by your pieces around it: none or one, a Rune; two, a Spar; three, a Core; four or more, an Atom |
| **Grow** | one die | your piece | it rises a tier, and sends rays by the tier it was: see below |
| **Spin** | a Spin die | your piece, any square | its quadrant turns a quarter turn clockwise; the piece acts from where it lands, without rising |
| **Pull** | one die | the Force | the Force moves by your pieces on the die's element: see The Force |
| **Nuke** | two dice, a pair of the piece's element | any piece of yours | it goes nova, then it is gone, for Force by its tier |

No die can be used on their pieces. A side with no move for any die it may
play passes.

A Seed counts your pieces on the eight squares around it, any tier and any
element. Across the board's edge only your Atoms count: an Atom warps, so it
stands beside a square on the far edge too.

## The cycle: straight off the roll

There is no pick. The four dice lie in the pool, and each side takes a die
as it plays it, in the order **lead, other, other, lead**:

1. The lead plays one die.
2. The other side plays one die, then another, back to back.
3. The lead plays the last die.

**Two at once.** Your first die of the cycle may go with a second, both in
one move: a Nuke, or a double Spin. A lead who opens with two at once is
done for the cycle, and the other side plays the last two; the other side
opening with two leaves the last die to the lead. After your first die,
every die goes alone. The dice already played sit beside their side,
spent, as a reminder of who played what.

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

## Spin

The board has four **quadrants**, the 2×2 corners. A Spin die on any piece
of yours, whatever its square, **turns that piece's quadrant a quarter turn
clockwise** (as either side sees it): each of the four squares moves on to
the next place, carrying its element and its piece, whoever's it is.

Then **your piece acts from where it lands**, by its tier, as a Grow would,
but it **does not rise**: a Rune sends + rays; a Spar or a Core + and ×
rays; an Atom + and × rays that warp. The rays conduct, and reach your
Atoms to pull, as a Grow's do.

- **A half turn:** a Spin with a second Spin, or with a Wild, both at once
  (your first die of the cycle with a second), turns the quadrant a half
  turn instead. The piece still acts once, from where it lands.
- A Spin never Nukes, and it never Seeds or Grows. A Spin and an element's
  die don't go together.
- A Spin can carry Atoms into a line of four, theirs as well as yours:
  Atommate. A Spin that makes a line for both sides wins for the side that
  made it.

## Rays

A ray reaches the square beside its source, in its direction. A + ray lifts
your piece there, up to an Atom; a × ray drops their piece there, whatever
its tier. A piece a ray changes doesn't send rays in turn, and each piece
changes at most once a move.

**Conduct.** When a ray reaches your own Core or Atom, it passes through to
the next square in its line, and on through as many of your Cores and Atoms
as stand there, until it meets anything else. A + ray **lifts each Core it
passes to an Atom** as it goes; your Atoms it passes stay Atoms (and pull:
see below), and a × ray leaves the pieces it passes as they are. Their
pieces never conduct your rays. A ray that comes all the way
round the board stops at its source.

**Warp.** A ray stops at the board's edge, unless it is an Atom's: an
Atom's rays warp, off one edge and in at the other, so an Atom on the edge
still reaches all eight squares around it.

**Atoms pull.** A + ray that reaches your own Atom (which can't rise) pulls
the Force **1** toward you as it passes through, once for each of your
Atoms. Their Atoms don't pull: a × ray only drops them.

## Nuke

Two dice, as a pair of the piece's element (two of it, it and a Wild, or
two Wilds), sacrifice any piece of yours. It goes **nova** (all eight
squares around: yours rise, theirs drop, your Atoms there pull; the nova is
not conducted, and warps only from an Atom), then it is gone, and the Force
moves toward you by its tier:

| You Nuke a… | Force |
| --- | --- |
| Rune | 0 (only its nova) |
| Spar | 1 |
| Core | 2 |
| Atom | 2, and a **broken step** |

**The broken step.** Nuking an Atom also breaks the last step off your side
of the Force track, for good: you now win by Forcebreak at 7 instead of 8,
then 6, and never below 4. Your opponent's side stays as it was, and a
Nuke that wins at once breaks nothing.

## The Force

The Force moves only by Pulls, Atoms pulling and Nukes. Reaching **8** on
your side wins at once (Forcebreak), less the steps your Atom Nukes have
broken.

A Pull with one die moves the Force toward you, 4 at the most:

| The die | Pulls |
| --- | --- |
| an element | your pieces on its element's squares; none there, no Pull |
| **Wild** | your pieces on your best element's squares, **1 at the least** |
| **Spin** | **1** |

## Winning

- **Forcebreak:** the Force reaching 8 on your side (less your broken steps).
- **Atommate:** four of your Atoms in a row, a column or a long diagonal,
  made by a move (a Spin included).
- Otherwise, the most Atoms when cycle 24 ends; equal Atoms is a draw.

## Options

The setup keeps nine choices for playtests; everything else above is
fixed. A Core a + ray passes always rises: that is not a choice.

| Option | Choices |
| --- | --- |
| The dice | **off the roll** (as above), or **drafted**: pick lead, other, other, lead, then act lead, other, lead, other; your two dice may go together when you hold both |
| A Nuke takes | **any piece** of yours (as above), or **Atoms only** |
| A Pull | **counts your pieces** on the die's element (as above; or, milder, your lead there, or half), or **spends a piece**: one die on your Rune, Spar or Core (on the die's element; a Wild or a Spin, any square) takes it off the board for 1, 2 or 3. An Atom can't be Pulled. Then only Pulls move the Force: no Nukes, and Atoms don't pull |
| A ray at your Atom | **pulls the Force 1** (as above), or **pulls nothing** |
| The board | **random**, or **quadrants** (an element to each) |
| Orbit | **still** (as above), or **the ring turns**: at each cycle's end the outer twelve squares turn one place clockwise with their elements and pieces (a line it makes for both sides at once is a draw) |
| Who leads | **alternate** each cycle, or **the Force** (the side it favours leads; an even Force alternates) |
| Forcebreak | 8 (any number) |
| The cycle limit | 24 |

The draft's variants are one change each: **A · As drafted**, **C · Orbit**,
**D · Quadrants**, **E · Force leads**, **F · Long** (Forcebreak at 9),
**G · Draft first**, **H · Atom Nukes** and **I · Pull pieces** (a Pull
spends a piece, as above). There is no B: it let a Core pass a ray on
unchanged, and that is gone.

Bot studies informed this draft. Their numbers stay outside the rulebook, so
the rules can keep changing with playtests.
