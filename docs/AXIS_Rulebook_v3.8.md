# AXIS — Rules Draft v3.8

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
> - A player with **no move at all Passes**: every die they hold is spent for 1 Force each, toward them.
> - Warp, Build and the Wild push are gone.
>
> The two instant wins are now called **Forcebreak** and **Atommate**. v3.7
> stays available as a preset, and every rule below that is in question is a
> setup option. See section 10 for the options and the bot results.

**Light vs. Dark • Runes, Gems and Atoms • The Force**
**2 players | Rune-based match length | Experimental ruleset (bot-tested only)**

> Core principle: Evolve your pieces, then attack downward. Every knock-down is Force.

## 1. Overview

Light and Dark draft shared dice to place and grow pieces on a 4×4 board. Every piece stands on a three-step ladder: a **Rune** (tier 1, the lowest), a **Gem** (tier 2) or an **Atom** (tier 3, the highest).

- **Evolve** lifts a piece one tier: a Rune becomes a Gem, and a Gem becomes an Atom.
- **Attack** knocks an enemy piece down one tier: an Atom becomes a Gem, and a Gem becomes a Rune. A Rune knocked down **breaks** and is lost for good.

Every piece pulses the same way. Its **+ rays** (the four orthogonal directions) Evolve your pieces. Its **× rays** (the four diagonals) Attack enemy pieces, but **only pieces of a lower tier**:
- Runes can't attack each other.
- A Gem's × knocks Runes, but not Gems.
- An Atom's × knocks Gems and Runes, but not Atoms.

To knock down an Atom, you have to Attack it directly with a die.

Every knock-down, by a die or by a ray, is one **Force**: the Force track moves one step toward the attacker. The only other thing that moves it is a **Pass**: a player with no move at all spends their dice for 1 Force each. Reach 8 on your side and you win at once (**Forcebreak**). Four of your Atoms in a row, column or long diagonal also win at once (**Atommate**). Otherwise the most Atoms wins when the match ends.

### Terms

| v3.8 | v3.7 | Engine |
| --- | --- | --- |
| Rune (tier 1) | Rune | Exhausted Rune |
| Gem (tier 2) | Gem | Charged (active) Rune |
| Atom (tier 3) | Atom | Crystal |
| Cast a Rune (one die, on its element) | Cast (no resonance) | `place` |
| Cast a Gem (a pair, on its element) | Cast on a matching square (resonance) | `build` with `tiers` |
| Pass (no move at all: dice for Force) | new | `Dice Passed`, `passForce` |
| Evolve (one tier up, by a die or a + ray) | Charge (Rune → Gem) and Evolve (Gem → Atom) | activate, forge (a die); charged, crystallize (a ray) |
| Attack (one tier down, by a die or a × ray) | Strike | strike, shatter, crack |
| Force (the tug-of-war track; one step is "1 Force") | the Rift | `rift` |
| Forcebreak | Rift Break | `rift-break` |
| Atommate | Alignment | `alignment` |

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

If, when your action comes, you have **no move at all** with the dice you hold, you **Pass**. Every die you still hold is spent, and each moves the Force 1 step toward you: 1 Force for one die, 2 for two. A Pass happens by itself, since there is nothing else to do, and it can win by Forcebreak.

With the element rule, a die has no move only when every square of its element holds your own Atom, or is empty while your supply is out. Any other piece there can be Evolved or Attacked. So a Pass is rare: bots met one in about 1 game in 100.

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

## 6. Pulses

A pulse sends eight rays from the piece that fires it. Each ray acts on the **first piece** it meets:

| Ray | Your piece | Their piece |
| --- | --- | --- |
| + (orthogonal) | **Evolves** it one tier (an Atom stays an Atom). | nothing |
| × (diagonal) | nothing | **Attacks** it one tier down, **only if it is a lower tier than the pulser**. |

- **Conduction:** rays pass through your own Atoms and act on the piece beyond.
- **Stopping:** any other piece stops a ray.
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

The Force is the old Rift track, renamed. Every knock-down moves it one step (1 Force) toward the attacker, whether a die or a ray did it. The only other thing that moves it is a Pass, 1 Force a die. There is no Warp, no Wild push and no Connect.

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
| Every die you hold, with no move at all | | Pass: 1 Force a die toward you. |
| One die (its element, or a Wild) | your Rune or Gem | Evolve it one tier, then it pulses as that tier. |
| One die (its element, or a Wild) | any enemy piece | Attack it one tier down: 1 Force. |

## 10. Build notes: options and bot results

### Options

The `v3.8` preset is v3.7 plus `tiers: true`, `castOnElement: true`, `passForce: 1`, `wildPush: 0` and `queenPulse: false`. The setup dialog shows three v3.8 switches while the tier ladder is on:
- **"Tiers: attacks only reach a lower tier; a pair Casts a Gem (v3.8)"** (`tiers`).
- **"Dice play only on their element's squares (v3.8)"** (`castOnElement`). Off, a die Casts a Rune and a pair a Gem on any empty square.
- **"Force per die when you Pass (no move)"** (`passForce`, 0–2). Off, a die with no use is skipped, as before.

With `tiers` on:
- One die always Casts a Rune.
- The **build** switch ("A pair Casts a Gem") Casts a Gem with a pair.
- Every pulse is + Evolve, × Attack, limited by tier.
- Warp is gone.

These still apply:
- **Force per knock-down** (`strikeRift`, 1).
- **Force to win** (`riftTarget`, 8).
- **Runes pulse when Cast** (`runePulse`, on).
- **Four Atoms in a line win** (`alignmentWin`, on).
- **Wilds count as any element** (`wildAny`, on).
- Conduction, the cycle limit, the supply, starting Atoms, the lead rule and the first lead.

### Bot playtest data

These are one-move bots playing themselves, 300 games per row on the defaults (seeded, so the runs repeat):

| Rules | Light | Dark | Draw | Forcebreak | Atommate | Most Atoms | Cycles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Force to win 6 | 129 | 159 | 12 | 64% | 13% | 24% | 9.1 |
| **Force to win 8 (default)** | 136 | 154 | 10 | 54% | 18% | 28% | 10.1 |
| Force to win 10 | 147 | 147 | 6 | 27% | 34% | 38% | 10.4 |
| Force to win 8, dice play anywhere | 142 | 155 | 3 | 37% | 43% | 21% | 9.1 |

On the defaults, an average game takes 7.2 Rune Casts, 1.8 Gem Casts, 9.1 Evolves by a die and 18.9 Attacks by a die, and makes 21.9 Force steps. The bots never Passed in these 300 games; in a 100-game check, one die once had no move.

The element rule makes Atoms harder to gather: 4.5 on the board at the end, against 6.2 when dice play anywhere. So Atommate falls from 43% to 18%, and Forcebreak rises to 54%. A Force target of 10 evens the endings out and, in this run, the sides too (147 each).

### What to watch in human playtests

- **Attacks dominate the bots' play.** A direct Attack hits any tier, needs only one matching die, and is a full Force step, so it takes almost half of all dice. Pulse attacks add only a few. If it feels like a slugfest, try:
  - limiting direct Attacks to Gems and Atoms,
  - making a die Attack break a Rune without Force, or
  - raising the Force target.
- **Dark wins slightly more** in most rows (about 53 to 47 of decided games at the default), as in v3.7 with Alignment on. Light leading cycle 1 doesn't offset it; at a Force target of 10 the sides came out even.
- **A Pass almost never happens** with the element rule, since a die stuck with no move is rare. If Passing for Force should be a real choice, it would have to be allowed with moves left, or for a die that has no Cast.
- **Gem Casts are rare** for the bot (about 2 a game). A pair is a whole turn, while a Rune plus an Evolve (on a matching square) gives the same Gem with two pulses.
- **Atommate needs Atoms on a line**, and Atoms only come by Evolve. Watch whether players race to line them up, and whether an Atom on a line draws an Attack every cycle.
