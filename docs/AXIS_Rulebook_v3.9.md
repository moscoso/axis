# AXIS — Rules Draft v3.9

> **Superseded.** [v3.10](./AXIS_Rulebook_v3.10.md) supersedes this draft and is now the engine's default: a Pull counts dice, not faces (every die pulls 1, a Wild included), and you can Pull with both dice at once for 2. The engine no longer plays v3.9: it is in git history.

> **Build note.** This is the rules source for the engine's `v3.9` preset, the
> default for new games on `/meridian-3d` (`/meridian` redirects there). It keeps
> [v3.8](./AXIS_Rulebook_v3.8.md)'s tiers, pulses and element rule, and changes
> three things:
>
> - **Pull replaces Pass.** Instead of using a die on the board, one die pulls
>   the Force toward you: +1, or +2 with a Wild. It is a one-die action like
>   any other, so the order of play stays lead, other, lead, other.
> - **Warp takes one die and pulls 3.** A die on your own Atom (its square's
>   element, or a Wild) sacrifices it for 3 Force. Only a Gem still takes a pair.
> - **Pulses wrap round the edges.** A ray leaving one side of the board comes
>   back in at the other. Atommate lines do not wrap.
>
> So you can spend your dice pulling the Force, or play for the board. The
> engine plays only v3.9; v3.8 (Pass, a pair's Warp, pulses stopped at the edge)
> and earlier drafts are in git history. Every rule below that is in question
> is a setup option. See section 10 for the options and the bot results.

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

The **Force** is a tug-of-war track. Three things pull it toward a player: every knock-down (1 step toward the attacker, by a die or a ray), a **Warp** (your Atom sacrificed for 3), and a **Pull** (one die for 1, a Wild for 2). Reach 8 on your side and you win at once (**Forcebreak**). Four of your Atoms in a row, column or long diagonal also win at once (**Atommate**). Otherwise the most Atoms wins when the match ends.

### Terms

The engine uses the same words as this rulebook (`models/src/Meridian`).

| v3.9 | v3.8 | Engine |
| --- | --- | --- |
| Rune, Gem, Atom (tiers 1 to 3) | the same | a `piece` of tier `rune`, `gem` or `atom` |
| Cast a Rune (one die, on its element) | the same | `cast-rune`; `Piece Cast` |
| Cast a Gem (a pair, on its element) | the same | `cast-gem`; `Piece Cast` |
| Evolve (one tier up, by a die or a + ray) | the same | `evolve`; `Piece Evolved` |
| Attack (one tier down, by a die or a × ray) | the same | `attack`; `Piece Attacked` |
| Warp (one die sacrifices your Atom for Force) | Warp, with a pair | `warp`, `warpForce`; `Atom Warped` |
| Pull (one die pulls the Force) | Pass (every die held) | `pull`, `pullForce`, `wildPullForce`; `Die Pulled` |
| Wrapping pulses | new | `wrapPulses` |
| Force (the tug-of-war track; one step is "1 Force") | the same | `force`; `Force Moved` |
| Forcebreak, Atommate | the same | `forcebreak`, `atommate` |
| Cycle | the same | `cycle`; `Cycle Started`, `Cycle Ended` |

## 2. Components and setup

As in v3.8:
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
- **Any die can Pull**, wherever the board stands.

## 4. Cycle structure and initiative

Each cycle, roll the four dice. Draft in the order lead, other, other, lead. Then act in the order lead, other, lead, other: each action uses one die, except a Gem, which uses both of your dice at once.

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
| the Force track | Pull |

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

### Pull (one die)

Spend a die to pull the Force toward you: **1** with an element's die, **2** with a Wild. The die does nothing on the board. A Pull can win by Forcebreak.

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
- **A Pull** pulls it 1, or 2 with a Wild.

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
| One die (any) | the Force track | Pull: the Force is pulled 1, or 2 with a Wild. |

Pulses wrap round the edges, reach one square (past your own Atoms, three steps at most), and change each piece at most once.

## 10. Build notes: options and bot results

### Options

The engine plays only v3.9 (`PRESETS['v3.9']`, also `DEFAULT_OPTIONS`). The setup dialog lists every option:

| Option | Engine | Default |
| --- | --- | --- |
| Force to win | `forceTarget` | 8 |
| Force per knock-down | `attackForce` | 1 |
| Four Atoms in a line win (Atommate) | `atommate` | on |
| Dice play only on their element's squares | `castOnElement` | on |
| Force per Pull | `pullForce` | 1 |
| Force per Pull with a Wild | `wildPullForce` | 2 |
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

v3.8's `passForce` and `passAnytime` are gone. A setup saved under v3.8 with its Warp of 2 takes v3.9's Warp of 3 when it loads.

### Bot playtest data

These are one-move bots playing themselves, 300 games per row (seeded, so the runs repeat). The v3.8 row is from its own rulebook, for comparison.

| Rules | Light | Dark | Draw | Forcebreak | Atommate | Most Atoms | Cycles | Atoms at end |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **v3.9 defaults** | 141 | 150 | 9 | 77% | 10% | 13% | 8.3 | 2.9 |
| v3.9, pulses don't wrap | 141 | 138 | 21 | 79% | 3% | 18% | 8.4 | 2.5 |
| v3.9, no Force per knock-down | 163 | 134 | 3 | 41% | 34% | 26% | 8.9 | 4.3 |
| v3.8 defaults (Pass on any turn) | 138 | 147 | 15 | 63% | 4% | 33% | 9.3 | 2.9 |

Per game:

| Rules | Rune Casts | Gem Casts | Evolves (die) | Attacks (die) | Attacks (pulse) | Warps | Pulls (with a Wild) | Force steps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **v3.9 defaults** | 3.7 | 1.6 | 5.0 | 12.3 | 2.1 | 0.4 | 6.5 (1.5) | 23.7 |
| v3.9, pulses don't wrap | 3.1 | 1.1 | 5.2 | 12.3 | 1.3 | 0.3 | 8.4 (2.2) | 25.0 |
| v3.9, no Force per knock-down | 3.3 | 1.6 | 3.9 | 7.9 | 0.8 | 0.4 | 15.3 (6.5) | 23.0 |

What the numbers say:
- **The Force decides more games than ever.** Forcebreak ends 77% of games, up from 63% in v3.8, and games are a cycle shorter (8.3). A Pull spends one die, where v3.8's Pass spent your whole hand: the bots spend 6.5 dice a game on Pulls, half the 13.7 they Passed in v3.8, and play a little more of the rest on the board (3.7 Rune Casts a game, up from 2.8).
- **Wrapping helps the board game.** With wrapping, Atommate wins 10% of games instead of 3%, and pulses attack 2.1 times a game instead of 1.3. With no edges, pulses from the side squares reach more of your pieces and theirs.
- **Direct Attacks still carry the Force.** With no Force per knock-down, Forcebreak drops to 41%, and Atommate (34%) and the most Atoms (26%) take the rest. The bots then Pull 15 times a game, so the Force race comes from Pulls alone, and Light wins more (163 to 134), since Light leads the first cycle.
- **The bots still Warp rarely** (once in 2 or 3 games, up from under once in 12): an Atom is worth more to them than 3 Force, except at the edge of a Forcebreak.

### What to watch in human playtests

- **Board or Force.** The design goal is that every die is a choice between the board and the Force. Watch whether players feel that choice, or whether Pulling (+2 with a Wild) is simply the strongest use of a Wild.
- **The Force race may be too strong.** If games feel like a Pull race, try a Wild Pull of 1, a Force target of 10, or less Force per knock-down.
- **Wrapping and readability.** Wrapped rays are drawn leaving one edge and coming back in at the other. Watch whether players see a wrapped threat coming: a corner square has five of its eight neighbours across an edge.
- **Warp at 3.** One die for 3 Force is a strong finisher. Watch whether players keep an Atom on a Wild-friendly square just to Warp it.
- **Gem Casts are rare** for the bot (under 2 a game). A pair is a whole turn, while a Rune plus an Evolve gives the same Gem with two pulses.
- **Light wins slightly less** at the defaults (141 to 150 decided games), as in v3.8.
