# AXIS — Rules Draft v3.12: Nuke, Pulse and Shift

> **Build note.** This is the rules source for the engine's `v3.12` preset,
> the default for new games on `/play`. It is
> [v3.11, Formation & Dominion](./AXIS_Rulebook_v3.11.md) with these changes:
>
> - **Nuke replaces Warp.** A pair of the Atom's element (a Wild may stand
>   in for either die) sacrifices your healthy Atom for 1 to 5 Force, drawn
>   from the formation around it, and blasts the enemy along its diagonals.
> - **Pulse:** one die of its element (or a Wild) fires your healthy Atom's
>   pulse; the Atom stays.
> - **Shift:** an element and a Wild (or two Wilds) move your healthy piece
>   one square, onto an empty square.
> - **Forcebreak is at 9** (8 in v3.11), a prime.
> - **No supply:** Casts never run out.
> - **A Wild Pulls a flat 1**; an elemental die Pulls by your territory.
> - **The draft skips picks with no choice:** dice left all alike are handed
>   out in draft order.
>
> Everything else is v3.11's. v3.11 and v3.10 are still presets, so Warp can
> be compared with Nuke.

> Pulse channels energy. Nuke consumes it. Shift repositions it.

## Pulse

**Cost:** one die of the Atom's square's element, or a Wild.

**Target:** your own **healthy** Atom (a cracked piece never pulses).

**Effect:** the Atom fires its pulse, as a Cast or an Evolve would: its +
rays evolve and heal your pieces, its × rays hit theirs, and what they break
moves Force as any pulse's does. The Atom stays, whole. It is what one die
does on your Atom; the Nuke takes two.

## Nuke

**Cost:** a pair of the Atom's square's element: two of it, one of it with a
Wild, or two Wilds.

**Target:** your own **healthy** Atom. A cracked Atom can't be Nuked (only a
+ ray heals it).

**Sacrifice:** the Atom leaves the board for good.

**Force:** `1 + your healthy pieces beside it` (orthogonally, any tier), so
1 to 5.

### Energy Drain (+)

- The Atom gives 1 Force; each **healthy** piece of yours on the four squares
  beside it gives 1 more, and is left whole.
- A cracked piece of yours gives nothing. Empty squares and enemy pieces give
  nothing.
- The drain reaches round the board's edges (with wrapping) but never through
  conduction: only the four squares next to the Atom count.

### Offensive Blast (×)

At the same time the Atom fires its four × rays, as an Atom's pulse:

| Enemy piece | Result |
| --- | --- |
| healthy Rune | Break (gone) |
| healthy Gem | Break (to a healthy Rune) |
| healthy Atom | crack |
| any cracked piece | Break (and it stays cracked) |

The blast wraps and passes through your healthy Atoms, like any pulse. What
it breaks moves **no** Force: the Nuke's own Force is all it gives. It never
heals or evolves anything (no + rays). Everything resolves against the board
as it stood before the Nuke. A Nuke can win by Forcebreak.

| Formation | Nuke |
| --- | --- |
| a lone Atom | +1 |
| two healthy pieces beside it | +3 |
| four healthy pieces beside it (a reactor) | +5 |

## Shift

**Cost:** both your dice, as one action: an element and a Wild, or two Wilds.

**Target:** your own **healthy** piece of any tier, Atoms included. With an
element and a Wild, the piece must stand on that element's square; with two
Wilds, any of your healthy pieces.

**Move:** one square up, down, left or right (never round the board's
edges), onto an **empty** square of any element. The piece keeps its tier.

A Shift fires no pulse and moves no Force. Territory (what a Pull counts)
follows the piece at once, and a Shift that completes a line of four Atoms
wins by Atommate.

## The draft, the supply and the Pull

- **The draft skips picks with no choice.** Once every die left in the pool
  shows the same face, they are handed out in draft order: four of a kind at
  the roll skips the draft, and three alike after the first pick are dealt
  out. The log says "takes Fire: no choice left".
- **No supply.** Each side Casts as many Runes as its dice allow. (v3.11's 9
  Runes each is the `supply` option; 0 is none.)
- **A Wild Pulls a flat 1**, wherever the board stands, so an elemental die
  is the strong Pull where you hold territory and a Wild a modest one
  anywhere (`wildPull`; v3.11's Wild Pulls its best element).

## On the board

- An Atom a Nuke could take glows magenta whenever its dice are in play, the
  draft included. Only while you aim a Nuke (named, pointed at or staged)
  does each say its Force ("☢ +4"). Pointing at one previews the Atom ("☢
  Nuke +4"), the pieces it drains ("− Drained"), what the blast cracks or
  breaks, and where the Force marker lands. The button says "Nuke +4", or
  "Claim victory".
- **Pulse** is violet: your Atoms a die can Pulse light up, the preview shows
  the rays, and the button says what they lift and hit ("B2 · 1 up · 1 hit").
- **The turn order** sits in the top bar: the draft's picks (lead, other,
  other, lead), then the act's turns, the one now lit in its side's color and
  the ones done dimmed.
- **The Pull docks:** with one Pull a cycle, each side has a one-die socket
  at its own end of the Force track (Light's past the Sun, Dark's past the
  Moon), in line with the racks. A Pulled die arcs into it and stays there
  for the rest of the cycle; the dock glows gold while that side can still
  Pull. The track is a little shorter to make room.
- **Dice sit square in their sockets**, and a spent die's ghost holds its
  place. **The helix's steps widen toward each Forcebreak**, the strands
  closing in a small loop round each crown, and the numbers sit on soft glow
  pads instead of rings. **A cracked piece looks corrupted**: a broken,
  glitching wire lattice in two split channels, static and pixel shards
  (instead of a badge).
- The Nuke is the biggest animation in the game, scaled by its Force: energy
  torn from the drained pieces, the Atom imploding, a beat of stillness, a
  magenta shockwave down the diagonals, a restrained camera shake (never with
  reduced motion), and the surge into the Force.
- **Shift:** with a Shift's dice chosen (or Shift named), the pieces that can
  move are lit; tap one and its destinations light; point at one to preview
  the piece there (a ghost for a Rune or Gem) and the territory it changes
  ("⇢ Fire → Water"). The side panel lists each Shift as "B4 → C4". The
  piece glides one square with a cyan trail.

## Options

| Option | Engine | v3.12 |
| --- | --- | --- |
| Pulse: one die fires your healthy Atom | `atomPulse` | on |
| Nuke (instead of Warp) | `nuke` | on |
| Nuke dice: a pair, one die, any two, or one (a pair to blast) | `nukeDice` | a pair (`doubles`) |
| Nuke strength: formation, or flat | `nukeStrength`, `nukeForce` | formation (flat: 3) |
| Drained pieces crack | `nukeCracks` | off |
| Blast along the diagonals | `nukeBlast` | on |
| The blast passes your Atoms | `nukeBlastConduction` | on |
| A Wild can stand in for a pair's die | `nukeWild` | on |
| Shift | `shift` | on |
| Dice that Shift: element + Wild, two Wilds, or any pair | `shiftDice` | element + Wild |
| Swap with your piece beside it | `shiftSwap` | off |
| Force to win | `forceTarget` | 9 |
| Force per Atom Warp (v3.11's Warp) | `warpForce` | off |
| Rune supply each | `supply` | none (v3.11: 9) |
| A Wild Pulls: +1, or its best element | `wildPull` | +1 |

The Nuke study's variants are these options: **A** is `nukeDice: doubles`
with `nukeCracks` on (the first v3.12); **B** `flexible`; **C** `single`;
**D** `enhanced`; **E** is A without cracks. v3.12 played **C + E** until
the playtest rebalance; it now plays a pair with Wilds standing in, nothing
cracked, and Atom Pulse (see "The rebalance" below).

Variants (one tap in the setup, on top of v3.12): A to H as in v3.11, with
**D · Pure** "no Nuke and no Warp", and **I · Flat Nuke** (a Nuke worth 3).

## Decisions this draft made

- **Playtest rebalance (2026-11-29).** A one-die Nuke came up too often for
  something meant to be special, and one die on your own Atom had nothing
  natural to do. Now the Nuke takes a pair of its element (a Wild standing
  in for either die, two Wilds on any Atom), and one die on your Atom Pulses
  it. The single-die Nuke and the rest of the study are a setup choice away.
- **Why a Wild Pulls 1:** elementals are the strong Pull where you hold
  territory; a Wild is mildly good anywhere.
- **Why no supply:** with cycles capped and Casts limited by the dice, the
  supply only ever ended games early in v3.10; it was clutter on the table.
- **The Nuke's cost and collateral are the study's recommendation**, C + E:
  one die, and drained pieces left whole (see below). The plan's first Nuke
  (A: identical doubles, drained pieces crack) is one setup choice away.
- **Enhanced Nuke's "matching pair"** is the doubles A uses: two identical
  dice of the Atom's element (a Wild standing in with `nukeWild`).
- **A flat Nuke drains nothing:** it gives `nukeForce` and cracks nobody.
- **A Shift's swap** (an option) trades places with any piece of yours
  beside it, cracked or not; it keeps its crack.
- **Event order:** the Nuke itself first (the log names it), then each piece
  drained, then the blast and what it hits, then the Force. A Shift is one
  event (Piece Shifted).

## The Nuke study

One-move bots playing themselves, 300 seeded games a row
(`node models/scripts/simulate.cjs 300 --rows nuke`), each Nuke variant on
v3.12. The bot weighs every Atom's formation as stored Force (scaled by how
often the dice for a Nuke come under each variant), the opponent's as a
danger, and in the draft a die that completes its own two-dice Nuke (or the
opponent's) is worth that Nuke. A "strong" chance is a Nuke worth +3 or more.

| Variant | Chances a game (strong) | Nukes a game (strong) | Strong chances taken | Average Nuke | Finishers / midgame | Light–Dark |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| A · doubles | 0.47 (0.08) | 0.02 (0.01) | 17% | 2.8 | 3 / 2 | 138–130 |
| B · flexible | 11.3 (3.1) | 0.16 (0.09) | 3% | 2.9 | 38 / 10 | 144–128 |
| C · single | 16.8 (4.2) | 0.34 (0.14) | 3% | 2.3 | 47 / 54 | 119–153 |
| D · enhanced | 16.9 (4.2) | 0.27 (0.12) | 3% | 2.4 | 51 / 30 | 119–153 |
| E · doubles, no cracks | 0.46 (0.08) | 0.03 (0.02) | 30% | 3.4 | 3 / 5 | 138–129 |
| **C + E · single, no cracks** | 16.5 (4.0) | **0.50** (0.22) | 6% | 2.5 | **50 / 99** | 121–150 |
| D + E · enhanced, no cracks | 16.8 (4.2) | 0.28 (0.14) | 3% | 2.5 | 50 / 34 | 119–153 |
| v3.12 I · Flat Nuke (3) | 13.8 (13.8) | 1.20 | 9% | 3.0 | 79 / 281 | 129–143 |

| Variant | Forcebreak | Atommate | Most Atoms | Draws | Cycles |
| --- | ---: | ---: | ---: | ---: | ---: |
| A · doubles | 23% | 46% | 30% | 32 | 11.4 |
| B · flexible | 31% | 44% | 26% | 28 | 11.0 |
| C · single | 29% | 45% | 26% | 28 | 10.8 |
| **C + E** | 31% | 43% | 26% | 29 | 10.8 |
| v3.11 (Warp) | 63% | 26% | 12% | 16 | 9.2 |

**Why the bots pass Nukes up.** When a Nuke is legal and the bot does
something else, it chose an Evolve about 40% of the time, a Cast 30% and an
Attack 20% (with A, rarer: a Pull, an Attack or a Cast). Most of those
chances are a lone Atom's +1 or +2, which no one should take: an Atom is worth
more than 2 Force to the bot, as a point at the cycle limit and a step to
Atommate. A +3 Nuke is close to even with keeping the Atom, and a +4 or +5
one is a good trade. That is the decision the Nuke is meant to be: common,
and never automatic (6% of strong chances taken in C + E).

**Draft denial** only means something with two-dice Nukes: with A, about
0.06 picks a game keep a +3 Nuke from the opponent; with flexible dice (B)
almost every die completes some Nuke, so denial is everywhere (5 a game).

What the numbers say:

- **Only C + E reaches the target** of about 0.5 Nukes a game, and two thirds
  of its Nukes are midgame, not finishers. The others stay under 0.35; A is
  about once in fifty games.
- **The cracks are what hold C back:** a one-die Nuke that also cracks its
  own reactor is taken two thirds as often (0.34) as one that doesn't (0.50).
- **The win mix barely moves** between C, C + E and B (Forcebreak about 30%,
  Atommate 44%, the most Atoms 26%). Warp made Forcebreak 63% in v3.11.
- **One-die Nukes tilt toward Dark** (about 120–150), the side that leads the
  second cycle; with doubles (A) the sides are even (138–130). Watch who led
  cycle 1 in playtests.
- **A flat Nuke of 3** (variant I) is taken over twice as often (1.2 a game):
  a sure +3 is easier to love than a formation. It no longer rewards building
  a reactor, though.

### Shift

Shift is legal about 5 times a game, but these one-move bots almost never
take it (about once in fifty games). Its payoff is positional (a square of
territory, a line that opens next turn, a piece out of a blast's way), which
a bot that looks one move ahead can't see; it is for people, and for the
strategy bots to come. Turning it off changes almost nothing for the bots.

### Recommendation

The study recommended **C + E** (one die, nothing cracked), and playtests
found it too common for a special move. v3.12 now plays the rebalance below;
if Nukes feel too rare, try any two dice (B) or the flat Nuke (I). Watch
Dark's edge.

### The rebalance

300 seeded bot games a row (`node models/scripts/simulate.cjs 300 --rows pulse`),
on v3.12 as it stands (no supply, a Wild Pulls 1):

| Rules | Light–Dark | Forcebreak / Atommate / Most Atoms | Nukes a game (+3) | Nuke chances (+3) | Pulses a game | Cycles |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| **v3.12: a pair, Atom Pulse** | 137–157 | 24% / 62% / 14% | 0.03 (0.01) | 4.0 (1.0) | 5.1 | 10.5 |
| a pair, no Atom Pulse | 125–164 | 17% / 67% / 16% | 0.05 (0.03) | 4.3 (1.2) | – | 10.8 |
| one die, no Atom Pulse (before) | 137–151 | 25% / 61% / 14% | 0.37 (0.22) | 16.2 (4.8) | – | 10.3 |
| one die, and Atom Pulse | 130–165 | 29% / 64% / 8% | 0.20 (0.17) | 15.1 (4.8) | 4.6 | 9.5 |

What the numbers say:

- **A pair makes the Nuke special again:** about four chances a game, one of
  them worth +3, and these one-move bots take one in thirty games (they pass
  it for an Evolve, a Pulse or a Cast). People who build a reactor and draft
  for it will Nuke more; draft denial is back (about 3 picks a game keep a
  Nuke from the opponent).
- **Pulse is a real move:** about 5 a game, and a third of the passed-up
  Nukes became a Pulse instead.
- **Atommate is the main way to win** (about 62%) now that Casts never run
  out; Forcebreak about a quarter.
- **Dark still has the edge** (about 45–55%), as in every v3.12 row.

Next: the strategy bots (Architect, Dominion, Adaptive) that look across the
cycle, plan formations and Shifts, and draft for them.
