# AXIS — Rules Draft v3.13: Four Tiers

> **Build note.** This is the rules source for the engine's `v3.13` preset,
> the default for new games on `/play`. It is
> [v3.12, Nuke, Pulse and Shift](./AXIS_Rulebook_v3.12.md) with these
> changes:
>
> - **Four tiers:** Rune, Spar, Core, Atom (the Gem is now the Spar, and the
>   Core is new between it and the Atom).
> - **No cracks:** every hit knocks a piece down one tier, and a Rune knocked
>   down is gone. Nothing heals, because nothing is damaged but its tier.
> - **A pulse's × rays reach enemy pieces of its own tier or lower.** A
>   higher tier stands.
>
> Everything else is v3.12's. v3.12, v3.11 and v3.10 are still presets.

> Four tiers on a four-by-four board: up and down, nothing in between.

## The tiers

| Tier | Piece | On the board |
| --- | --- | --- |
| 1 | **Rune** | an engraved disc, flat on its tile |
| 2 | **Spar** | a floating, turning octahedron |
| 3 | **Core** | a glowing heart inside a turning wire icosahedron |
| 4 | **Atom** | a luminous nucleus with three orbits |

Every piece starts as a Rune (a Seed). Each climb is one tier; each hit is
one tier down. Atoms are your points.

## Up: Evolve and the + rays

- **Evolve:** one die on your own piece below an Atom, on its element (or a
  Wild), lifts it one tier: Rune → Spar → Core → Atom. Then it pulses as its
  new tier.
- **A pulse's + rays** lift each of your pieces they reach one tier, up to an
  Atom, whatever the pulser's tier (a Seed's Rune lifts a Core beside it into
  an Atom). Rays pass through your own Atoms and wrap round the edges, as in
  v3.12.

## Down: Attack and the × rays

- **Attack:** one die on an enemy piece on its element knocks it down one
  tier: Atom → Core → Spar → Rune, and a Rune is gone (out of the game). Each
  knock-down moves the Force 1 toward you.
- **A pulse's × rays** knock each enemy piece of the pulser's tier or lower
  down one tier, for 1 Force each. A higher tier stands: a Rune's × reaches
  only Runes; an Atom's reaches everything.
- **The Nuke's blast** is an Atom's × rays: every enemy piece on its
  diagonals drops a tier, for no Force.

There are no cracks and no heals: a piece is only ever its tier.

## Everything else

Unchanged from v3.12, without the word "healthy" (every piece is whole):

- **Pulse:** one die of its element (or a Wild) fires your Atom's pulse; the
  Atom stays.
- **Nuke:** a pair of its element (a Wild may stand in) sacrifices your Atom
  for 1 Force and 1 more for each piece of yours beside it, and blasts its
  diagonals.
- **Shift:** an element and a Wild (or two Wilds) move your piece one square.
- **Pull** once a cycle; a Wild Pulls 1. Forcebreak at 9,
  Atommate (four Atoms in a line), or the most Atoms when cycle 16 ends.

**There is no supply** in any preset now (v3.11 and v3.10 had 9 Runes
each): Seeds are limited only by the dice and the empty squares.

## Options

| Option | Engine | v3.13 |
| --- | --- | --- |
| Tiers (3 or 4) | `tiers` | 4 |
| Hits crack before they break | `cracks` | off |
| × rays reach: its tier or lower, any tier, or lower tiers | `pulseReach` | its tier or lower (`equal`) |
| + rays lift: any piece, or lower tiers only | `plusReach` | any piece |
| A die on their piece (with cracks) | `dieAttack` | breaks at once |

With three tiers there is no Core: a Spar climbs straight to an Atom, and an
Atom knocked down is a Spar. The crack options (`cracksPersist`,
`healFirst`, `crackedConduct`) only matter with cracks on.

## Decisions this draft made

- **The Gem is the Spar.** In the code its tier is still `gem` (the
  terminology pass renames it); players read "Spar" in every preset.
- **+ rays lift any piece, not only lower tiers.** The first proposal had a
  pulse lift only tiers below its own, so a Seed lifted nothing. The bots
  drew half their games with it: pieces were knocked down faster than they
  climbed, no one made four Atoms in a line, and games ran to the limit (see
  below). It stays an option (`plusReach: lower`).
- **Equal tiers fight:** a Spar's × knocks a Spar down, an Atom's an Atom, so
  the board never locks into untouchable pieces.
- **A Rune that is hit is gone**, as a cracked Rune that broke was.

## The study

300 seeded bot games a row (`node models/scripts/simulate.cjs 300 --rows tiers`):

| Rules | Light–Dark | Draws | Forcebreak / Atommate / Most Atoms | Cycles | Atoms at end | Nukes a game |
| --- | --- | ---: | --- | ---: | ---: | ---: |
| **v3.13** | 148–140 | 12 | 42% / 27% / 31% | 13.2 | 3.7 | 0.01 |
| + rays lift lower tiers only | 84–72 | 144 | 39% / 0% / 61% | 14.8 | 0.7 | 0 |
| a one-die Nuke | 143–147 | 10 | 50% / 20% / 30% | 12.9 | 3.6 | 0.07 |
| cycle limit 20 | 144–149 | 7 | 51% / 32% / 17% | 14.1 | 3.9 | 0.01 |
| × rays reach any tier | 160–109 | 31 | 31% / 29% / 40% | 13.4 | 4.0 | 0.01 |
| three tiers, no cracks | 153–139 | 8 | 38% / 39% / 23% | 12.1 | 4.5 | 0.01 |
| v3.12 | 137–157 | 6 | 24% / 62% / 14% | 10.5 | 6.4 | 0.03 |

What the numbers say:

- **v3.13 is the most even draft yet:** Light and Dark about level, the first
  lead winning 49%, and all three ways to win in play (v3.12 leaned on
  Atommate, 62%).
- **It is a fight over tiers:** about 21 Atoms made and 20 knocked down a
  game, 21 die Attacks a game (each worth a Force), and Forcebreak the most
  common win.
- **Nukes almost vanish** with four tiers (Atoms rarely keep a formation
  round them), even with one die. Worth watching in playtests: if the Nuke
  should matter, try a one-die Nuke or a flat one.
- **× rays reaching any tier** tilt the game to Light and draw more; **lower
  tiers only for + rays** stalls it.
