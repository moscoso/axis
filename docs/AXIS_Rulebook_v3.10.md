# AXIS — Rules Draft v3.10

> **Superseded by [v3.11](./AXIS_Rulebook_v3.11.md), Formation & Dominion.**
> v3.10 is still a preset in the setup, so its games replay.
>
> **Build note.** This is the rules source for the engine's `v3.10` preset, the
> default for new games on `/play` (`/meridian` redirects there) until v3.11. It is
> [v3.9](./AXIS_Rulebook_v3.9.md) with one change:
>
> - **A Pull counts dice, not faces.** Every die pulls the Force 1, a Wild
>   included (it pulled 2 in v3.9). You Pull with one die, or with both your
>   dice at once for 2. Pulling with both is one action, like a Gem: it uses
>   your whole hand.
>
> Wilds are common (two faces of every die), so they no longer pull further
> than any other die. The engine plays only v3.10; v3.9, v3.8 and earlier
> drafts are in git history. Every rule below that is in question is a setup
> option. See section 10 for the options and the bot results.

**Light vs. Dark • Runes, Gems and Atoms • The Force**
**2 players | Rune-based match length | Experimental ruleset (bot-tested only)**

> Core principle: every die is a choice between the board and the Force.

## 1. Overview

Light and Dark draft shared dice to place and grow pieces on a 4×4 board. Every piece stands on a three-step ladder: a **Rune** (tier 1, the lowest), a **Gem** (tier 2) or an **Atom** (tier 3, the highest).

- **Evolve** lifts a piece one tier: a Rune becomes a Gem, and a Gem becomes an Atom.
- **Attack** knocks an enemy piece down one tier: an Atom becomes a Gem, and a Gem becomes a Rune. A Rune knocked down **breaks** and is lost for good.

Every piece pulses the same way, into the squares next to it, and the board's edges meet: a ray leaving one side comes back in at the other. Its **+ rays** (the four orthogonal directions) Evolve your pieces. Its **× rays** (the four diagonals) Attack enemy pieces, but **only pieces of a lower tier**:
- Runes can't attack each other.
- A Gem's × knocks Runes, but not Gems.
- An Atom's × knocks Gems and Runes, but not Atoms.

To knock down an Atom, you have to Attack it directly with a die.

The **Force** is a tug-of-war track. Three things pull it toward a player: every knock-down (1 step toward the attacker, by a die or a ray), a **Warp** (your Atom sacrificed for 3), and a **Pull** (1 for each die: one die, or both at once). Reach 8 on your side and you win at once (**Forcebreak**). Four of your Atoms in a row, column or long diagonal also win at once (**Atommate**). Otherwise the most Atoms wins when the match ends.

### Terms

The engine uses the same words as this rulebook (`models/src/Axis`).

| v3.10 | v3.9 | Engine |
| --- | --- | --- |
| Rune, Gem, Atom (tiers 1 to 3) | the same | a `piece` of tier `rune`, `gem` or `atom` |
| Cast a Rune (one die, on its element) | the same | `cast-rune`; `Piece Cast` |
| Cast a Gem (a pair, on its element) | the same | `cast-gem`; `Piece Cast` |
| Evolve (one tier up, by a die or a + ray) | the same | `evolve`; `Piece Evolved` |
| Attack (one tier down, by a die or a × ray) | the same | `attack`; `Piece Attacked` |
| Warp (one die sacrifices your Atom for Force) | the same | `warp`, `warpForce`; `Atom Warped` |
| Pull (one die or both: 1 Force each) | Pull (one die; a Wild pulled 2) | `pull` with `dieIds`, `pullForce`; `Dice Pulled` |
| Wrapping pulses | the same | `wrapPulses` |
| Force (the tug-of-war track; one step is "1 Force") | the same | `force`; `Force Moved` |
| Forcebreak, Atommate | the same | `forcebreak`, `atommate` |
| Cycle | the same | `cycle`; `Cycle Started`, `Cycle Ended` |

## 2. Components and setup

As in v3.8 and v3.9:
- **Board:** a 4×4 board named like a chessboard, with A1 at Light's bottom left. Each element owns four randomly shuffled squares.
- **Supply:** 9 Runes per player.
- **Starting Atoms:** one each, on two random squares.
- **Dice:** four shared dice, each with Fire, Water, Earth, Air and two Wilds.
- **Force track:** runs from −8 (Dark) to +8 (Light) and starts at 0.
- **Length:** a 12-cycle limit.
- **Lead:** Light leads the first cycle.

## 3. Dice

- **An elemental die plays only on its own element's squares.** A Water die Casts on an empty Water square, and Evolves, Attacks or Warps a piece standing on a Water square.
- **A Wild** counts as any element: it plays on any square.
- **A pair** is two dice of one element, an element and a Wild, or two Wilds. A pair is only for a Gem, on an empty square of the pair's element (two Wilds: anywhere).
- **Any die can Pull**, wherever the board stands, and so can both your dice together, whatever their faces.

## 4. Cycle structure and initiative

Each cycle, roll the four dice. Draft in the order lead, other, other, lead. Then act in the order lead, other, lead, other: each action uses one die, except a Gem or a Pull with both, which use both of your dice at once (your second action that cycle is then skipped).

Since any die can always Pull, a player holding a die always has a move: nobody passes by themselves.

The side the Force favors leads the next cycle. While the Force is even, the lead alternates.

## 5. Actions

On your action, do one of the following. With one die, the square (or the Force track) says what it does:

| One die on | Does |
| --- | --- |
| an empty square | Cast a Rune |
| your Rune or Gem | Evolve it |
| your Atom | Warp it |
| an enemy piece | Attack it |
| the Force track | Pull (choose both dice to Pull with both) |

### Cast a Rune (one die)

Place a Rune from your supply on an empty square of the die's element (a Wild: any empty square). It pulses as a Rune: its + rays Evolve your pieces, and its × rays do nothing, since nothing is below a Rune.

### Cast a Gem (both dice, as a pair)

Place a Gem from your supply on an empty square of the pair's element (two Wilds: any empty square), using one Rune of supply. It pulses as a Gem: + Evolves your pieces, and × attacks enemy **Runes**.

You can't Cast an Atom. Atoms only come by evolving.

### Evolve (one die, on your Rune or Gem)

Use a die on your own **Rune or Gem** standing on its element's square (a Wild anywhere). It rises one tier, then pulses **as its new tier**:
- A Rune Evolved into a Gem attacks Runes, but not Gems.
- A Gem Evolved into an Atom attacks Gems and Runes, but not Atoms.

### Warp (one die, on your Atom)

Use a die on one of your own **Atoms** standing on its element's square (a Wild: any of your Atoms). The Atom is sacrificed and leaves the board, and the Force is pulled **3** toward you. Use it to close out a Forcebreak, at the cost of a point.

### Attack (one die, on their piece)

Use a die on **any** enemy piece standing on its element's square (a Wild anywhere): it drops one tier, and the Force is pulled 1 toward you.
- An Atom becomes a Gem.
- A Gem becomes a Rune.
- A Rune breaks.

This is the only way to knock down an Atom. A direct Attack does not pulse.

### Pull (one die, or both)

Spend one die to pull the Force **1** toward you, or both your dice at once to pull it **2**. Every die counts the same: a Wild pulls no further than any other die, and the two dice don't have to match. The dice do nothing on the board. A Pull can win by Forcebreak.

Two single Pulls also make 2, but they take both your actions, one each turn. A Pull with both takes one: it gets the 2 Force in now, before the other side acts again, and leaves you nothing for the rest of the cycle.

## 6. Pulses

A pulse sends eight rays from the piece that fires it. Each ray reaches **one square**: the next square in its direction. It acts on a piece standing there:

| Ray | Your piece | Their piece |
| --- | --- | --- |
| + (orthogonal) | **Evolves** it one tier (an Atom stays an Atom). | nothing |
| × (diagonal) | nothing | **Attacks** it one tier down, **only if it is a lower tier than the pulser**. |

- **Wrapping:** the board's edges meet, as on a torus. A ray leaving one side comes back in at the opposite side, and a × ray leaving through a corner comes back in at the opposite corner (from A1, down and left is D4). So every square has eight neighbours. The setup option **Pulses wrap round the edges** turns this off, and then a ray leaving the board stops.
- **Conduction:** a ray passes through your own Atoms, across an edge too. It runs through up to two of them in a row and reaches the first square after them instead.
- **Three steps at most:** a ray goes at most three squares (a fourth would bring a wrapping ray back to the piece that fired it). A ray that meets three of your Atoms in a row is spent.
- **Stopping:** every other square stops a ray, and it goes no further: an empty square, or any other piece, whether the ray acts on it or not.
- **Atoms as walls:** an enemy Atom always stops a ray untouched, since no pulse can reach it.
- **Once per pulse:** on a 4×4 board that wraps, two rays can meet on one square. From A1, both side rays reach C1 past your Atoms on B1 and D1, and all four diagonals can reach C3. A piece is changed **at most once** per pulse, however many rays reach it.
- **No combos:** all rays are read from the board as it stood before the pulse, and pieces a pulse changes never pulse in turn. There are no chains and no overflows.

| Pulser | + rays | × rays reach |
| --- | --- | --- |
| Rune | Evolve | nothing |
| Gem | Evolve | Runes |
| Atom | Evolve | Gems and Runes |

When pulses fire:
- **A Cast:** the new Rune or Gem pulses.
- **An Evolve by a die:** the piece pulses as its new tier. This is how an Atom gets to pulse.
- **Never:** a direct Attack, a Warp, a Pull, or a piece a pulse changed.

## 7. The Force

Three things pull the Force toward a player, and nothing else moves it:
- **An Attack** pulls it 1 toward the attacker, for every knock-down, whether a die or a ray did it.
- **A Warp** pulls it 3.
- **A Pull** pulls it 1 for each die: 1 with one die, 2 with both.

The Force stops at its ends, ±8. The side it favors leads the next cycle.

## 8. Victory

- **Forcebreak (immediate).** The Force reaches 8 on your side.
- **Atommate (immediate).** Four of your Atoms fill a row, a column or a long diagonal. These are the board's ten straight lines: Atommate **does not wrap**. This is checked after every action.
- **Most Atoms.** If neither instant win happens, the game ends at the end of a cycle when:
  - a supply runs out,
  - the board is full,
  - cycle 12 ends, or
  - neither player could ever use a die on the board again (a Pull doesn't count).

  The most Atoms wins; equal Atoms is a draw.

## 9. Quick reference

| You use | On | It does |
| --- | --- | --- |
| One die (its element, or a Wild) | an empty square | Cast a Rune. It pulses: + Evolves. |
| A pair (its element, or two Wilds) | an empty square | Cast a Gem. It pulses: + Evolves, × attacks Runes. |
| One die (its element, or a Wild) | your Rune or Gem | Evolve it one tier, then it pulses as that tier. |
| One die (its element, or a Wild) | your Atom | Warp: the Atom is sacrificed; the Force is pulled 3. |
| One die (its element, or a Wild) | any enemy piece | Attack it one tier down; the Force is pulled 1. |
| One die (any) | the Force track | Pull: the Force is pulled 1. |
| Both dice (any two) | the Force track | Pull with both: the Force is pulled 2, in one action. |

Pulses wrap round the edges, reach one square (past your own Atoms, three steps at most), and change each piece at most once.

## 10. Build notes: options and bot results

### Options

The engine plays only v3.10 (`PRESETS['v3.10']`, also `DEFAULT_OPTIONS`). The setup dialog lists every option:

| Option | Engine | Default |
| --- | --- | --- |
| Force to win | `forceTarget` | 8 |
| Force per knock-down | `attackForce` | 1 |
| Four Atoms in a line win (Atommate) | `atommate` | on |
| Dice play only on their element's squares | `castOnElement` | on |
| Force per Pull, for each die | `pullForce` | 1 |
| Force per Warp (0: no Warp) | `warpForce` | 3 |
| Pulses pass your Atoms | `conduction` | on |
| Pulses wrap round the edges | `wrapPulses` | on |
| Starting Atoms | `startAtoms` | random squares |
| Each cycle, lead goes to | `leadRule` | the side the Force favors |
| First lead | `firstLead` | Light |
| Cycle limit (0: none) | `cycleCap` | 12 |
| A full board ends the game | `fullBoardEnds` | on |
| Runes each | `supply` | 9 |
| Region layout, draft order | `layout`, `draftOrder` | random, snake |

v3.9's `wildPullForce` is gone: a setup saved under v3.9 loads without it, and a saved game's Pulls (which named one die) are read as one-die Pulls. A setup saved under v3.8 loads without its Pass options, with v3.9's Warp of 3.

### Bot playtest data

These are one-move bots playing themselves, 300 games per row (seeded, so the runs repeat). The v3.9 row is from its own rulebook, for comparison.

| Rules | Light | Dark | Draw | Forcebreak | Atommate | Most Atoms | Cycles | Atoms at end |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **v3.10 defaults** | 140 | 139 | 21 | 67% | 9% | 25% | 8.9 | 2.9 |
| v3.10, pulses don't wrap | 135 | 151 | 14 | 65% | 3% | 31% | 9.3 | 2.6 |
| v3.10, no Force per knock-down | 0 | 0 | 300 | 0% | 0% | 100% | 12.0 | 2.0 |
| v3.9 defaults (a Wild pulled 2) | 141 | 150 | 9 | 77% | 10% | 13% | 8.3 | 2.9 |

Per game:

| Rules | Rune Casts | Gem Casts | Evolves (die) | Attacks (die) | Attacks (pulse) | Warps | Dice pulled (Pulls with both) | Force steps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **v3.10 defaults** | 3.2 | 1.6 | 4.9 | 11.5 | 2.1 | 0.3 | 10.9 (3.9) | 25.4 |
| v3.10, pulses don't wrap | 2.8 | 1.4 | 5.1 | 11.7 | 1.4 | 0.3 | 13.0 (4.8) | 27.0 |
| v3.10, no Force per knock-down | 0.0 | 0.5 | 0.0 | 0.0 | 0.0 | 0.0 | 46.9 (23.5) | 46.9 |
| v3.9 defaults | 3.7 | 1.6 | 5.0 | 12.3 | 2.1 | 0.4 | 6.5 | 23.7 |

What the numbers say:
- **Fewer games end by Forcebreak.** 67% now, down from 77% in v3.9. The most Atoms decides 25% (up from 13%), and games run longer (8.9 cycles, up from 8.3). Without the Wild's extra pull, the Force race is slower.
- **The bots Pull more dice, not fewer.** 10.9 dice a game go to Pulls (6.5 in v3.9), 7.8 of them in Pulls with both (3.9 a game). For a one-move bot, 2 Force in one action often beats any single board move.
- **The game is more even.** Light and Dark win 140 to 139 at the defaults, but more games are drawn (21 of 300, up from 9).
- **Pulls with both can stall the game.** With no Force per knock-down, both bots Pull with both dice every turn. The Force rocks between them, nobody builds, and every game is a draw at the cycle limit. Knock-downs moving the Force is what keeps the board worth playing.
- **Wrapping still helps the board game.** Without it, Atommate falls from 9% to 3%, and pulses attack 1.4 times a game instead of 2.1.

### What to watch in human playtests

- **Board or Force.** Watch whether a Pull with both feels like a real choice or the default. If it dominates, try Pulls of one die only (a setup option to add), or a Force target of 10.
- **Tempo.** A Pull with both lands 2 Force before the other side's next action. Watch whether it is used to snatch a Forcebreak or the lead at the end of a cycle.
- **The Wild's value.** A Wild is now a die like any other for a Pull, but still plays anywhere on the board. Watch whether players now keep Wilds for the board.
- **Wrapping and readability.** Wrapped rays are drawn leaving one edge and coming back in at the other. Watch whether players see a wrapped threat coming: a corner square has five of its eight neighbours across an edge.
- **Warp at 3** is still a strong finisher. Watch whether players keep an Atom on a Wild-friendly square just to Warp it.
- **Gem Casts are rare** for the bot (under 2 a game). A pair is a whole turn, while a Rune plus an Evolve gives the same Gem with two pulses.
