# AXIS — Rules Draft v3.11: Formation & Dominion

> **Superseded by [v3.12](./AXIS_Rulebook_v3.12.md)**, which replaces Warp with
> the Nuke and puts Forcebreak at 9. v3.11 is still a preset.

> **Build note.** This is the rules source for the engine's `v3.11` preset,
> the default for new games on `/play`. It is [v3.10](./AXIS_Rulebook_v3.10.md)
> with these changes:
>
> - **One crack system.** Every piece is healthy or cracked. A hit cracks a
>   healthy piece; any hit on a cracked piece breaks it a tier down, and it
>   stays cracked. A higher tier's pulse breaks a healthy lower piece at once.
> - **Pulses reach every tier.** A Rune's × rays crack enemy pieces, Atoms too.
> - **Only + rays heal.** A die can't be used on your own cracked Rune or Gem,
>   and a cracked piece never pulses. Healing never pulses either.
> - **Every piece starts as a Rune.** No Gem Seed with a pair (an option).
> - **Pull counts territory.** One die Pulls by your pieces on its element
>   less theirs, once a cycle; a Wild uses your best element. No Pull with
>   both dice.
> - **The lead alternates**, whatever the Force.
> - **Only the cycle limit ends a game early**, and it is now 16 (12 to 99).
>   A full board, an empty supply or a deadlock no longer end it.
> - **No Discard.** A player whose dice have no move is passed over.
> - **Strike and Toughness are gone.**
>
> v3.10 is still a preset, so its games replay and it can be compared. Every
> rule below that is in question is a setup option (section 11), and v3.11's
> playtest variants are named presets of their own (section 12).

**Light vs. Dark • Runes, Gems and Atoms • The Force**
**2 players | 16 cycles at most | Experimental ruleset (bot-tested only)**

> Dice constrain possibilities. Formations create opportunities. Pulses
> deliver payoff. Territory generates Force.

## 1. Overview

Light and Dark draft shared dice to place, grow and break pieces on a 4×4
board. Every piece stands on a three-step ladder, a **Rune** (tier 1), a
**Gem** (tier 2) or an **Atom** (tier 3), and is **healthy** or **cracked**.

- **Evolve** lifts a healthy piece one tier: a Rune becomes a Gem, a Gem an Atom.
- **A hit** cracks a healthy piece. **A Break** knocks a piece down a tier: an
  Atom becomes a Gem, a Gem a Rune, and a Rune is gone for good. Any hit on a
  cracked piece breaks it, and the piece stays cracked on its new tier.
- **Strength bypasses cracks:** a pulse from a higher tier breaks a healthy
  lower piece at once.
- **Heal before you grow:** a + ray on your cracked piece heals it instead of
  evolving it.

Every piece pulses the same way, into the squares next to it, and the board's
edges meet. Its **+ rays** evolve and heal your pieces; its **× rays** hit
enemy pieces of any tier.

Two ways to win at once: **Atommate** (four of your Atoms in a line) and
**Forcebreak** (the Force at 8 on your side). The Force is a tug-of-war track
moved by **Pulls** (your territory on an element), **Warps** (an Atom
sacrificed) and **Breaks**. Otherwise the most Atoms wins when cycle 16 ends.

### Terms

| v3.11 | v3.10 | Engine |
| --- | --- | --- |
| Healthy, cracked | Toughness's hit counts (an option) | `piece.cracked`; `Piece Cracked` |
| Break (a tier down) | Attack, knock-down | `Piece Attacked` (`cracked`: it stays cracked) |
| Heal (a + ray on a cracked piece) | none | `Piece Healed` |
| Pull (territory, once a cycle) | Pull (one die or both, 1 each) | `pull`, `pullLimit`; `Dice Pulled` (`element`) |
| Warp (an Atom, cracked or not) | Warp (an Atom) | `warp`; `Piece Warped` |
| Passed (no move) | none (a Pull was always open) | `Turn Passed` |

## 2. Components and setup

As in v3.10: a 4×4 board with each element on four randomly shuffled squares;
9 Runes each; one starting Atom each, on two random squares; four shared dice
(Fire, Water, Earth, Air and two Wilds); a Force track from −8 to +8 starting
at 0; Light leads the first cycle. The game lasts **16 cycles** at most.

## 3. Dice

- **An elemental die plays only on its own element's squares.** A Wild plays anywhere.
- **Doubles** (two dice of one element) have no special effect. Their value is
  two actions on the same element in one cycle: Seed then Evolve, Evolve
  twice, crack then break, Evolve then Warp.
- **A die can Pull** when you have territory on its element (section 8).

## 4. Cycle structure and initiative

Each cycle, roll the four dice. Draft in the order lead, other, other, lead.
Then act in the order lead, other, lead, other, one die each action.

**The lead alternates** every cycle (options: the side the Force favors, as in
v3.10, or the side it is against).

**Passing.** There is no Discard. A player holding dice but with no move for
any of them (nothing to Seed on, Evolve, hit or Warp, and no Pull) is passed
over for that action and keeps the dice: a move may open later in the cycle.
Dice left unused at the end of the cycle are lost.

## 5. Actions

On your action, use one die:

| One die on | Does |
| --- | --- |
| an empty square | Seed a Rune (it pulses) |
| your healthy Rune or Gem | Evolve it (it pulses as its new tier) |
| your cracked Rune or Gem | nothing: only a + ray heals it |
| your Atom, healthy or cracked | Warp it for 3 Force |
| an enemy piece | hit it: crack it, or break it if it is cracked |
| the Force track | Pull (section 8) |

A direct hit never pulses. It is a tier-zero hit: it cracks any healthy piece
and breaks a cracked one.

## 6. Cracks and combat

| Hit by | Healthy Rune | Healthy Gem | Healthy Atom | Any cracked piece |
| --- | --- | --- | --- | --- |
| a die | crack | crack | crack | Break |
| a Rune's × ray | crack | crack | crack | Break |
| a Gem's × ray | Break | crack | crack | Break |
| an Atom's × ray | Break | Break | crack | Break |

- A Break knocks the piece down one tier. A cracked Rune that breaks is gone
  for good; a healthy Rune broken by a stronger pulse is gone too.
- A cracked piece that breaks **stays cracked** on its new tier (cracked Atom →
  cracked Gem → cracked Rune → gone). A healthy piece a stronger pulse breaks
  is **healthy** on its new tier: only an existing crack carries over.
- A crack alone never moves the Force. Every Break moves it 1 toward the
  attacker, by a die or a ray.

## 7. Pulses

A pulse sends eight rays from the piece that fires it, each to the next square:

| Ray | Your piece | Their piece |
| --- | --- | --- |
| + (orthogonal) | heals it if cracked; otherwise evolves it a tier (an Atom stays) | nothing |
| × (diagonal) | nothing | hits it (section 6) |

- **When pulses fire:** a Rune is Seeded, or a die Evolves a healthy piece (it
  pulses as its new tier). **Never:** a heal, a direct hit, a Pull, a Warp, or
  a piece a pulse changed. A cracked piece never pulses (no die can Evolve it).
- **Conduction:** a ray passes through your own **healthy** Atoms, up to two in
  a row, and acts on the square after them. **A cracked Atom stops the ray**,
  and a + ray heals it.
- **Wrapping:** the edges meet, as on a torus; a ray goes three steps at most.
- **Stopping:** any other square stops a ray: empty, or any other piece. An
  enemy Atom stops it, but a × ray hits it.
- **Once per pulse:** a piece is changed at most once by one pulse, however
  many rays reach it (two rays from one Rune only crack it).
- **No combos:** every ray reads the board as it stood before the pulse.

## 8. The Force

The track runs to 8 on each side. Three things move it toward a player:

- **A Break:** 1 for each piece knocked down, by a die or a ray.
- **A Warp:** 3. A die on your Atom's element (a Wild: any of your Atoms)
  sacrifices it, cracked or not.
- **A Pull:** one die instead of a board move. The Force moves by your
  **advantage** on the die's element: your pieces on its four squares, less
  theirs, whatever their tiers (cracked pieces count). Nothing when that is 0
  or less. A **Wild** Pulls on your best element (Fire, Water, Earth, Air
  break a tie). **Once a cycle**; a Pull never pulses or changes the board.

| Your pieces | Theirs | Pull |
| ---: | ---: | --- |
| 4 | 0 | +4 |
| 3 | 1 | +2 |
| 2 | 1 | +1 |
| 2 | 2 | none |
| 0 | 0 | none |

## 9. Victory

- **Forcebreak (immediate).** The Force reaches 8 on your side.
- **Atommate (immediate).** Four of your Atoms, cracked or not, fill one of
  the ten straight lines (rows, columns, long diagonals; they don't wrap).
- **Most Atoms.** When cycle 16 ends, the most Atoms wins (cracked ones
  count); equal Atoms is a draw. Nothing else ends the game early.

## 10. Quick reference

| You use | On | It does |
| --- | --- | --- |
| One die (its element, or a Wild) | an empty square | Seed a Rune. It pulses: + evolves and heals, × hits. |
| One die | your healthy Rune or Gem | Evolve it a tier; it pulses as that tier. |
| One die | your Atom (cracked or not) | Warp: sacrificed for 3 Force. |
| One die | an enemy piece | Crack it, or break a cracked one (1 Force). |
| One die (once a cycle) | the Force track | Pull by your pieces on its element less theirs. |

## 11. Decisions this draft made

The plan left these open; each is what the engine does, and most are options.

- **A healthy piece broken by a stronger pulse is healthy** on its new tier;
  only an existing crack carries over (`cracksPersist`).
- **Only + rays heal.** A die can't Evolve your cracked Rune or Gem, so the
  plan's "Grow" action doesn't exist; the move keeps the name Evolve. A die on
  your cracked Atom Warps it ("cash it in before it breaks").
- **Force from combat stays at 1 per Break** (v3.10's rule). The plan's
  default of none is variant H.
- **No Discard,** to see whether players get stuck: a player with no move is
  passed over (`Turn Passed`) and keeps the dice for a later slot.
- **The cycle limit is 16** (the board's squares), between 12 and 99; "no
  limit" is gone, since nothing else ends a game.
- **Gem Seed with a pair** stays as an option (off): it makes a Gem in one
  action, safe from a crack between the Seed and the Evolve, for one pulse
  instead of two.
- **Pulls with both dice** exist only in v3.10 (`pullBoth`).
- **Wild Pulls** count your best element; with "elemental dice only" a Wild
  can't Pull. The plan's separate "Wild Pull: disabled" option is that choice.
- **Pull modes:** advantage (yours less theirs), population (yours), flat
  (`pullForce` per die, always open, as in v3.10). "Majority grants 1" and
  "disabled" were cut.
- **"Growth heals first: off"** makes a + ray evolve a cracked piece, whole
  again (a cracked Atom is still healed).
- **"Cracked Atoms conduct: on"** lets a ray through a cracked Atom without
  healing it.
- **"Pulses reach lower tiers only"** is v3.10's reach: the ray breaks a lower
  tier, and an enemy Atom is a wall again.
- **Atoms count at the cycle limit cracked or not**, even when Atommate needs
  healthy Atoms.
- **Strike and Toughness** are removed: Strike was a special die ability, and
  one crack replaces Toughness's hit counts.
- **× rays don't hit your own pieces.** Friendly fire is left for a later draft,
  so this one's results stay readable.

## 12. Options and variants

Every rule in question is a setup option, grouped as in the setup dialog
(`pwa/src/app/game/rule-options.ts`):

| Group | Option | Engine | v3.11 |
| --- | --- | --- | --- |
| Winning | Force to win; Atommate; Atommate needs healthy Atoms; cycle limit | `forceTarget`, `atommate`, `atommateHealthy`, `cycleCap` | 8, on, off, 16 |
| Combat | A die on their piece | `dieAttack` | cracks, then breaks |
| Combat | × rays reach | `pulseReach` | any tier |
| Combat | A broken piece stays cracked | `cracksPersist` | on |
| Combat | + rays heal before they evolve | `healFirst` | on |
| Combat | Rays pass cracked Atoms | `crackedConduct` | off |
| Combat | Force per knock-down; which count | `attackForce`, `knockForce` | 1, every one |
| Pull | A Pull counts; strongest; healthy only | `pull`, `pullCap`, `pullHealthyOnly` | advantage, 4, off |
| Pull | Dice that Pull; how often | `pullDice`, `pullLimit` | any, once a cycle |
| Warp | Force per Atom Warp; any piece | `warpForce`, `warpAnyTier` | 3, off |
| Pieces | Element squares; Gem Seed; conduction; wrapping; starting Atoms | `seedOnElement`, `gemSeed`, `conduction`, `wrapPulses`, `startAtoms` | on, off, on, on, random |
| Lead | Each cycle; first lead | `leadRule`, `firstLead` | alternate, Light |
| v3.10 | Pull with both; early endings | `pullBoth`, `earlyEndings` | off, off |

**Variants** (`Axis.VARIANTS`, one tap in the setup): **A · Dominion** (v3.11
itself), **B · Aggressive** (one Force per pulse that breaks anything, none for
a die), **C · Healthy** (only healthy pieces count for a Pull), **D · Pure**
(no Warp), **E · Controlled** (a Pull of 2 at most), **F · Fragile** (a broken
piece is whole), **G · Readable** (no wrapping), **H · Peaceful** (no Force
from combat: the plan's first default).

## 13. Bot playtest data

One-move bots playing themselves, 300 seeded games a row
(`node models/scripts/simulate.cjs 300`). These bots weigh only the next
move, so they say more about the rules' incentives than about good play.

| Rules | Light | Dark | Draw | Forcebreak | Atommate | Most Atoms | Cycles | First lead wins | Comebacks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| v3.10 | 126 | 145 | 29 | 58% | 9% | 33% | 9.3 | 42% | 35% |
| **v3.11 A · Dominion** | 134 | 150 | 16 | 63% | 26% | 12% | 9.2 | 45% | 33% |
| v3.11 B · Aggressive | 136 | 144 | 20 | 52% | 36% | 12% | 10.0 | 45% | 31% |
| v3.11 C · Healthy | 97 | 180 | 23 | 56% | 33% | 11% | 8.4 | 32% | 31% |
| v3.11 D · Pure | 130 | 143 | 27 | 32% | 37% | 31% | 11.3 | 43% | 40% |
| v3.11 E · Controlled | 136 | 149 | 15 | 61% | 25% | 14% | 9.3 | 45% | 35% |
| v3.11 F · Fragile | 142 | 157 | 1 | 45% | 48% | 7% | 8.3 | 47% | 39% |
| v3.11 G · Readable | 120 | 175 | 5 | 68% | 20% | 12% | 9.9 | 40% | 37% |
| v3.11 H · Peaceful | 145 | 142 | 13 | 39% | 50% | 11% | 9.9 | 48% | 41% |
| v3.11, population Pull | 127 | 166 | 7 | 57% | 31% | 12% | 9.5 | 42% | 39% |
| v3.11, Gem Seed on | 134 | 150 | 16 | 62% | 26% | 12% | 9.5 | 45% | 35% |

The Force, per game:

| Rules | Pulls | Average Pull | Largest | Dice that couldn't Pull | Force from Pulls / Warps / Breaks | Warps | Passes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| v3.10 | 8.2 | 1.62 | 2 | 0.0 | 13.3 / 0.9 / 13.3 | 0.3 | 0.0 |
| **v3.11 A** | 3.1 | 1.53 | 4 | 27.7 | 4.7 / 5.2 / 20.9 | 1.8 | 1.0 |
| v3.11 B | 3.8 | 1.54 | 3 | 29.6 | 5.8 / 5.9 / 14.6 | 2.0 | 1.1 |
| v3.11 C | 1.0 | 1.36 | 3 | 29.9 | 1.3 / 5.0 / 19.1 | 1.7 | 1.2 |
| v3.11 D | 4.5 | 1.56 | 4 | 33.4 | 7.0 / 0.0 / 29.1 | 0.0 | 1.4 |
| v3.11 E | 3.1 | 1.43 | 2 | 28.1 | 4.4 / 5.1 / 21.2 | 1.8 | 1.0 |
| v3.11 F | 2.0 | 1.56 | 4 | 25.5 | 3.1 / 4.4 / 17.3 | 1.5 | 0.1 |
| v3.11 G | 4.1 | 1.53 | 4 | 29.2 | 6.3 / 6.6 / 17.6 | 2.3 | 0.2 |
| v3.11 H | 4.5 | 1.67 | 4 | 28.8 | 7.4 / 6.1 / 0.0 | 2.1 | 0.4 |
| population | 5.3 | 1.63 | 4 | 14.6 | 8.7 / 4.1 / 21.5 | 1.4 | 0.6 |

Combat, per game:

| Rules | Die hits | Cracks (die / pulse) | Breaks (die / pulse) | Heals | Evolves (die / ray) | Atoms made | Atoms broken | Runes lost | Pulses hitting 2+ | Largest pulse | Rays conducted |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| v3.10 | 11.2 | – | 11.2 / 2.1 | – | 4.8 / 8.3 | 10.8 | 9.8 | 1.7 | 0.1 | 2 | 2.5 |
| **v3.11 A** | 4.6 | 1.8 / 18.8 | 2.7 / 18.1 | 10.9 | 10.4 / 11.1 | 10.1 | 6.8 | 7.5 | 11.7 | 4 | 11.5 |
| v3.11 F | 2.5 | 1.3 / 22.2 | 1.1 / 16.2 | 9.3 | 12.1 / 12.8 | 13.3 | 8.0 | 4.7 | 12.3 | 4 | 16.5 |
| v3.11 G | 5.3 | 2.4 / 14.6 | 2.9 / 14.6 | 8.6 | 12.1 / 10.3 | 10.6 | 6.4 | 5.5 | 6.8 | 4 | 10.3 |
| v3.11 H | 4.4 | 2.4 / 22.5 | 2.0 / 18.3 | 15.2 | 11.4 / 14.1 | 12.3 | 7.5 | 6.1 | 13.3 | 4 | 13.3 |

What the numbers say:

- **Pulses are the game now.** Hits moved from the dice to the rays: 2.1
  pulse knock-downs a game in v3.10, about 37 pulse cracks and Breaks in v3.11.
  A dozen pulses a game hit two or more pieces, and up to four.
- **Atommate is a real path.** 26% of games (9% in v3.10); the most Atoms
  decides only 12% (33%). Draws fell from 29 to 16 of 300.
- **The Force still comes mostly from combat.** With 1 Force a Break, Breaks
  give about 21 steps a game, Pulls 5 and Warps 5. Territory isn't yet the
  Force engine the plan meant: H (no combat Force) is the variant where Pulls
  and Warps carry the Force race, and its sides are the most even (145 to 142).
- **Pulls are rare and often closed.** The bot Pulls 3 times a game, and a die
  in hand couldn't Pull about 28 times a game. Population Pulls open far more
  (14.6 closed) and are used more (5.3 a game).
- **Warp is back.** 1.8 Warps a game (0.3 in v3.10): cashing in an Atom,
  cracked ones included, is how the bot closes a Forcebreak.
- **Players do get stuck, rarely.** About one passed action a game (0.1 with F).
- **Dark wins more,** a little at the defaults (150 to 134) and a lot with C
  (180 to 97) and G (175 to 120). The side that leads cycle 1 wins 32 to 48%.
  Worth checking with people before tuning: it may be the bot.

## 14. Metrics, defined

- **Comeback:** the winner was 3 or more behind on the Force at some point.
- **First lead wins:** the side that led cycle 1 won (initiative advantage).
- **Dice that couldn't Pull:** at each action, a die in the mover's hand
  that had no territory to Pull with (not counting "already Pulled").
- **Pulses hitting 2+:** pulses that cracked or broke two or more enemy pieces.
- **Rays conducted:** rays that passed through at least one of the pulser's Atoms.
- Cut for now: "immediate reversals", "consecutive cycles of dominance",
  "strategy switching" and "uncontested Forcebreak threats" need the strategy
  bots (Architect, Dominion, Adaptive) to mean anything.

## 15. What to watch in human playtests

- **Play A, then H.** They bracket the main question: does Force from Breaks
  drown out territory? If A feels like a brawl, H is the territory game.
- **Pull feel.** Do players understand why a Pull is closed, and do they draft
  for their strongest element? If Pulls feel out of reach, try population.
- **Cheap Runes.** A Seed is now an attack that cracks up to four pieces and
  counts as much territory as an Atom.
- **Healing.** Is positioning a Seed or an Evolve to heal worth it, or do
  players just Warp cracked Atoms?
- **Stuck turns.** Note every pass: if they feel bad, Discard comes back.
- **Dark's edge.** Track who led cycle 1 and who won.

Next in the build: strategy bots (Architect, Dominion, Adaptive) that look
across the cycle, the territory display beside the Force track, and Pull
previews that light the element's squares.
