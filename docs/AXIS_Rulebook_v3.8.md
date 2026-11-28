# AXIS — Rules Draft v3.8

> **Superseded.** [v3.9](./AXIS_Rulebook_v3.9.md) supersedes this draft and is now the engine's default: one die Pulls the Force (+1, or +2 with a Wild) in place of Pass, Warp takes one die and pulls 3, and pulses wrap round the board's edges. The engine no longer plays v3.8: it is in git history.

> **Build note.** This is the rules source for the engine's `v3.8` preset, the
> engine's default for new games on `/meridian` and `/meridian-3d`. It keeps
> [v3.7](./AXIS_Rulebook_v3.7.md)'s three tiers (Rune → Gem → Atom) and
> rebuilds the actions around them:
>
> - Every piece pulses the same way: **+ evolves, × attacks**.
> - An attack only reaches a **lower tier**.
> - One die Casts a Rune and a **pair Casts a Gem**. Atoms only come by evolving.
> - **Every die plays on its own element's squares**: a Water die Casts, Evolves and Attacks only on Water. A Wild goes anywhere.
> - A die can **Attack** any enemy piece, Atoms included.
> - **Only attacks move the Force**, the tug-of-war track (formerly the Rift).
> - Instead of a move, a player may **Pass**: every die they hold is spent for 1 Force each, toward them. A player with no move at all Passes by themselves.
> - **Warp** stays: a pair sacrifices your Atom for 2 Force. Build and the Wild push are gone.
>
> The two instant wins are now called **Forcebreak** and **Atommate**. v3.8 is
> the only rule set the engine plays: earlier drafts are in git history (tag
> `meridian-all-presets`). Every rule below that is in question is a setup
> option. See section 10 for the options and the bot results.

**Light vs. Dark • Runes, Gems and Atoms • The Force**
**2 players | Rune-based match length | Experimental ruleset (bot-tested only)**

> Core principle: Evolve your pieces, then attack downward. Every knock-down is Force.

## 1. Overview

Light and Dark draft shared dice to place and grow pieces on a 4×4 board. Every piece stands on a three-step ladder: a **Rune** (tier 1, the lowest), a **Gem** (tier 2) or an **Atom** (tier 3, the highest).

- **Evolve** lifts a piece one tier: a Rune becomes a Gem, and a Gem becomes an Atom.
- **Attack** knocks an enemy piece down one tier: an Atom becomes a Gem, and a Gem becomes a Rune. A Rune knocked down **breaks** and is lost for good.

Every piece pulses the same way, into the squares next to it. Its **+ rays** (the four orthogonal directions) Evolve your pieces there. Its **× rays** (the four diagonals) Attack enemy pieces there, but **only pieces of a lower tier**:
- Runes can't attack each other.
- A Gem's × knocks Runes, but not Gems.
- An Atom's × knocks Gems and Runes, but not Atoms.

To knock down an Atom, you have to Attack it directly with a die.

Every knock-down, by a die or by a ray, is one **Force**: the Force track moves one step toward the attacker. Two other things move it: a **Warp**, where a pair of dice sacrifices one of your Atoms for 2 Force, and a **Pass**, where a player spends every die they hold for 1 Force each instead of a move. Reach 8 on your side and you win at once (**Forcebreak**). Four of your Atoms in a row, column or long diagonal also win at once (**Atommate**). Otherwise the most Atoms wins when the match ends.

### Terms

The engine uses the same words as this rulebook (`models/src/Meridian`).

| v3.8 | v3.7 | Engine |
| --- | --- | --- |
| Rune (tier 1) | Rune | a `piece` of tier `rune` |
| Gem (tier 2) | Gem | a `piece` of tier `gem` |
| Atom (tier 3) | Atom | a `piece` of tier `atom` |
| Cast a Rune (one die, on its element) | Cast (no resonance) | `cast-rune`; `Piece Cast` |
| Cast a Gem (a pair, on its element) | Cast on a matching square (resonance) | `cast-gem`; `Piece Cast` |
| Warp (a pair sacrifices your Atom for Force) | Warp | `warp`, `warpForce`; `Atom Warped` |
| Pass (every die held for Force, on any turn) | new | `pass`, `passForce`, `passAnytime`; `Dice Passed` |
| Evolve (one tier up, by a die or a + ray) | Charge (Rune → Gem) and Evolve (Gem → Atom) | `evolve`; `Piece Evolved` |
| Attack (one tier down, by a die or a × ray) | Strike | `attack`; `Piece Attacked` |
| Force (the tug-of-war track; one step is "1 Force") | the Rift | `force`; `Force Moved` |
| Forcebreak | Rift Break | `forcebreak` |
| Atommate | Alignment | `atommate` |
| Cycle | Cycle | `cycle`; `Cycle Started`, `Cycle Ended` |

## 2. Components and setup

As in v3.7:
- **Board:** a 4×4 board named like a chessboard, with A1 at Light's bottom left. Each element owns four randomly shuffled squares.
- **Supply:** 9 Runes per player.
- **Starting Atoms:** one each, on two random squares.
- **Dice:** four shared dice, each with Fire, Water, Earth, Air and two Wilds.
- **Force track:** runs from −8 (Dark) to +8 (Light) and starts at 0.
- **Length:** a 12-cycle limit.
- **Lead:** Light leads the first cycle.

## 3. Dice

- **An elemental die plays only on its own element's squares.** A Water die Casts on an empty Water square, and Evolves or Attacks a piece standing on a Water square.
- **A Wild** counts as any element: it plays on any square.
- **A pair** is two dice of one element, an element and a Wild, or two Wilds. Only a pair can Cast a Gem, on an empty square of the pair's element. Two Wilds can Cast it anywhere.

Resonance is gone: what a Cast makes depends only on how many dice it uses.

## 4. Cycle structure and initiative

Each cycle, roll the four dice. Draft in the order lead, other, other, lead. Then act in the order lead, other, lead, other, each player using one die per action (or both at once for a Gem).

The side the Force favors leads the next cycle. While the Force is even, the lead alternates.

### Pass

When your action comes, you may **Pass** instead of making a move. Every die you still hold is spent, and each moves the Force 1 step toward you: 1 Force for one die, 2 for two. A Pass can win by Forcebreak.

If you have **no move at all** with the dice you hold, the Pass happens by itself. With the element rule that is rare: a die has no move only when every square of its element holds your own Atom, or is empty while your supply is out.

The setup option **Pass on any turn** can be turned off, so that a player Passes only with no move at all (the first v3.8 rule).

## 5. Actions

On your action, do one of the following.

### Cast a Rune (one die)

Place a Rune from your supply on an empty square of the die's element (a Wild: any empty square). It pulses as a Rune: its + rays Evolve your pieces, and its × rays do nothing, since nothing is below a Rune.

### Cast a Gem (both dice, as a pair)

Place a Gem from your supply on an empty square of the pair's element (two Wilds: any empty square), using one Rune of supply. It pulses as a Gem: + Evolves your pieces, and × attacks enemy **Runes**.

You can't Cast an Atom. Atoms only come by evolving.

### Evolve (one die, on your piece)

Use a die on your own **Rune or Gem** standing on its element's square (a Wild anywhere). It rises one tier, then pulses **as its new tier**:
- A Rune Evolved into a Gem attacks Runes, but not Gems.
- A Gem Evolved into an Atom attacks Gems and Runes, but not Atoms.

Your Atom is already the top tier, so a die can't be used on it.

### Attack (one die, on their piece)

Use a die on **any** enemy piece standing on its element's square (a Wild anywhere): it drops one tier, and that is 1 Force toward you.
- An Atom becomes a Gem.
- A Gem becomes a Rune.
- A Rune breaks.

This is the only way to knock down an Atom. A direct Attack does not pulse.

### Warp (both dice, as a pair, on your Atom)

Sacrifice one of your own Atoms standing on a square of the pair's element (two Wilds: any of your Atoms). It leaves the board, and the Force moves 2 steps toward you. Use it to close out a Forcebreak, at the cost of a point.

## 6. Pulses

A pulse sends eight rays from the piece that fires it. Each ray reaches **one square**: the next square in its direction. It acts on a piece standing there:

| Ray | Your piece | Their piece |
| --- | --- | --- |
| + (orthogonal) | **Evolves** it one tier (an Atom stays an Atom). | nothing |
| × (diagonal) | nothing | **Attacks** it one tier down, **only if it is a lower tier than the pulser**. |

- **Conduction:** a ray passes through your own Atoms. It runs through any of them in a row and reaches the first square after them instead.
- **Stopping:** every other square stops a ray, and it goes no further: an empty square, or any other piece, whether the ray acts on it or not.
- **Atoms as walls:** an enemy Atom always stops a ray untouched, since no pulse can reach it.
- **No combos:** all rays are read from the board as it stood before the pulse, and pieces a pulse changes never pulse in turn. There are no chains and no overflows.

| Pulser | + rays | × rays reach |
| --- | --- | --- |
| Rune | Evolve | nothing |
| Gem | Evolve | Runes |
| Atom | Evolve | Gems and Runes |

When pulses fire:
- **A Cast:** the new Rune or Gem pulses.
- **An Evolve by a die:** the piece pulses as its new tier. This is how an Atom gets to pulse.
- **Never:** a direct Attack, or a piece a pulse changed.

## 7. The Force

The Force is the old Rift track, renamed. Every knock-down moves it one step (1 Force) toward the attacker, whether a die or a ray did it. A Warp moves it 2, and a Pass 1 a die held. Nothing else moves it: there is no Wild push and no Connect.

The Force stops at its ends, ±8. The side it favors leads the next cycle.

## 8. Victory

- **Forcebreak (immediate).** The Force reaches 8 on your side.
- **Atommate (immediate).** Four of your Atoms fill a row, a column or a long diagonal. This is checked after every action.
- **Most Atoms.** If neither instant win happens, the game ends at the end of a cycle when:
  - a supply runs out,
  - the board is full,
  - cycle 12 ends, or
  - nobody can ever act again.

  The most Atoms wins; equal Atoms is a draw.

## 9. Quick reference

| You use | On | It does |
| --- | --- | --- |
| One die (its element, or a Wild) | an empty square | Cast a Rune. It pulses: + Evolves. |
| A pair (its element, or two Wilds) | an empty square | Cast a Gem. It pulses: + Evolves, × attacks Runes. |
| A pair (its element, or two Wilds) | your Atom | Warp: the Atom is sacrificed for 2 Force. |
| Every die you hold, instead of a move | | Pass: 1 Force a die toward you. |
| One die (its element, or a Wild) | your Rune or Gem | Evolve it one tier, then it pulses as that tier. |
| One die (its element, or a Wild) | any enemy piece | Attack it one tier down: 1 Force. |

## 10. Build notes: options and bot results

### Options

The engine plays only v3.8 (`PRESETS['v3.8']`, also `DEFAULT_OPTIONS`). The setup dialog lists every option:

| Option | Engine | Default |
| --- | --- | --- |
| Force to win | `forceTarget` | 8 |
| Force per knock-down | `attackForce` | 1 |
| Four Atoms in a line win (Atommate) | `atommate` | on |
| Dice play only on their element's squares | `castOnElement` | on |
| Force per die when you Pass | `passForce` | 1 |
| Pass on any turn (off: only with no move) | `passAnytime` | on |
| Force per Warp (0: no Warp) | `warpForce` | 2 |
| Pulses pass your Atoms | `conduction` | on |
| Starting Atoms | `startAtoms` | random squares |
| Each cycle, lead goes to | `leadRule` | the side the Force favors |
| First lead | `firstLead` | Light |
| Cycle limit (0: none) | `cycleCap` | 12 |
| A full board ends the game | `fullBoardEnds` | on |
| Runes each | `supply` | 9 |
| Region layout, draft order | `layout`, `draftOrder` | random, snake |

Everything else from the earlier drafts (the tier switch, resonance, Build, the Wild push, Connect, Burst, the lines map and the Axis) is gone from the engine.

### Bot playtest data

These are one-move bots playing themselves, 300 games per row (seeded, so the runs repeat):

| Rules | Light | Dark | Draw | Forcebreak | Atommate | Most Atoms | Cycles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Defaults (Force 8, Warp 2, Pass on any turn)** | 138 | 147 | 15 | 63% | 4% | 33% | 9.3 |
| Pass only with no move | 142 | 140 | 18 | 49% | 21% | 30% | 10.0 |

**Pass on any turn changes the bots' game a lot.** They Pass about 8.5 times a game (13.7 dice), and spend those dice on Force instead of pieces: Rune Casts fall from 7.3 to 2.8 a game, Evolves from 9.0 to 5.0 and Attacks from 18.5 to 11.6. Fewer pieces means fewer Atoms (2.9 on the board at the end, down from 4.5), so Atommate almost disappears (4% of games, down from 21%) and Forcebreak takes most games (63%).

With Pass only on no move, an average game takes 7.3 Rune Casts, 1.8 Gem Casts, 9.0 Evolves by a die and 18.5 Attacks by a die, and makes 21.5 Force steps. The bots never needed to Pass. Either way they Warp rarely (under once in 12 games): an Atom is worth more to them than 2 Force, except at the edge of a Forcebreak.

The element rule keeps Atoms scarce, so Forcebreak is the most common ending.

### What to watch in human playtests

- **Attacks dominate the bots' play.** A direct Attack hits any tier, needs only one matching die, and is a full Force step, so it takes almost half of all dice. Pulse attacks add only a few. If it feels like a slugfest, try:
  - limiting direct Attacks to Gems and Atoms,
  - making a die Attack break a Rune without Force, or
  - raising the Force target.
- **Dark wins slightly more** (about 52 to 48 of decided games at the default), as in v3.7 with Alignment on. Light leading cycle 1 doesn't offset it.
- **Warp is a finisher.** Watch whether players hold a pair for the last 2 Force, and whether that makes the end of a close game feel decided by the draft.
- **Pass on any turn may be too strong.** 1 Force a die, with no piece at risk, is as much Force as a direct Attack and safer. The bots Pass most cycles. If it crowds out building, try Passing for 1 Force in all (not per die), Passing only one die, or Passing only with no move.
- **Gem Casts are rare** for the bot (about 2 a game). A pair is a whole turn, while a Rune plus an Evolve (on a matching square) gives the same Gem with two pulses.
- **Atommate needs Atoms on a line**, and Atoms only come by Evolve. Watch whether players race to line them up, and whether an Atom on a line draws an Attack every cycle.
