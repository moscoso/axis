# AXIS — Rules Draft v3.7

> **Superseded.** [v3.8](./AXIS_Rulebook_v3.8.md) supersedes this draft and is now the engine's default: every piece pulses + and ×, attacks only reach a lower tier, a pair Seeds a Gem, and only attacks move the Force (the Rift, renamed). The engine no longer plays v3.7: it is in git history (tag `meridian-all-presets`).

> **Build note.** This is the rules source for the engine's `v3.7` preset, the
> engine's default for new games on `/meridian` and `/meridian-3d`. It is
> [v3.6](./AXIS_Rulebook_v3.6.md) on a **tier ladder**: three pieces, Rune →
> Gem → Atom. A charge lifts a piece one tier; an attack knocks an enemy piece
> down one tier, and every knock-down moves the Rift one step toward the
> attacker. Every Seed pulses, Connect is off, the Rift to win is 8, each player has 9 Runes, and Light leads the first cycle. A third way to win, **Alignment**, is new: four of your Atoms in a line. v3.6
> stays available as a preset. Every rule below that is in question is a setup
> option. See section 15 for the options and the bot results.

**Light vs. Dark • Resonance • Runes, Gems and Atoms • The Rift**  
**2 players | Rune-based match length | Experimental ruleset (not yet playtested)**

> Core principle: Charging lifts a piece. Attacking knocks one down.
>
> Atoms represent wealth. The Rift represents power. Every knock-down pulls the Rift toward the attacker.

## 1. Overview

Light and Dark draft shared dice to place and grow pieces on a 4×4 board. Every piece stands on a three-step ladder: a **Rune** (tier 1), a **Gem** (tier 2) or an **Atom** (tier 3). Charging lifts a piece one tier, so a Rune becomes a Gem and a Gem becomes an Atom. Attacking knocks an enemy piece down one tier, and a Rune knocked down is destroyed.

Pieces pulse, and the tier decides the pulse. A **Rune's** pulse only charges, along the four orthogonal rays (+). A **Gem's** pulse charges along + and attacks along the four diagonals (×). An **Atom's** pulse charges and attacks along all eight rays. Atoms are victory points, and your rays pass through your own Atoms.

Every knock-down, by a die or by a ray, moves the shared Rift one step toward the attacker. Spending a Wild die moves it one step toward you, and sacrificing your own Atom with a matching pair of dice (**Warp**) moves it two. The Rift sets initiative and can win the game at once (Rift Break). Otherwise, the player with the most Atoms when the match ends wins.

**Light and Dark are the player factions. Yin-Yang (☯) is a single shared Wild dice symbol, not a faction.**

### Terms

v3.7 renames the pieces and folds three v3.6 attacks into one. The rules engine keeps its own names internally.

| v3.7 | v3.6 | Engine |
| --- | --- | --- |
| Rune (tier 1) | Drained Rune | Exhausted Rune |
| Gem (tier 2) | Charged Rune | Charged (active) Rune |
| Atom (tier 3) | Crystal | Crystal |
| Strike (knock an enemy piece down one tier) | Drain, Break, and crack | strike, shatter, crack |
| Evolve (a Gem becomes an Atom, by a die or a ray) | Evolve (earlier drafts: Forge, Fuse, Crystallize) | forge (a die), crystallize (a ray) |
| Rune pulse (charges only, along +) | new | pulse shape `rune` |
| Gem pulse (+ charges, × attacks) | Rune pulse | pulse shape `gem` |
| Atom pulse (every ray does both) | Crystal pulse | pulse shape `atom` |
| Rift per knock-down (every Strike, by a die or a ray) | Rift per Spike Break (a pulse's Break only) | `strikeRift` |
| Cycle | Cycle (v3.5: Round) | round |

Unchanged: Seed, Charge, Build, Warp, the Wild push, Resonance, Wild, Rift, Rift Break and Connect (now off). The game log uses these words; for a Strike it says a Gem is *struck*, a Rune *broken* and an Atom *cracked*.

## 2. Components and setup

- One 4×4 board (16 squares), named like a chessboard: **files A–D** from left to right and **ranks 1–4** counting up from Light's side. **A1 is Light's bottom-left corner**; Dark sits beyond rank 4. The guides run along all four edges.
- Four elements: Fire, Water, Earth, Air. Assign exactly four squares to each element, uniformly shuffled across the board (regions need not be contiguous).
- Two factions: Light and Dark.
- 9 Runes in each player's supply, laid out in three stacks of three. A piece on the board shows its tier: Rune, Gem or Atom.
- One starting Atom for each faction, on two distinct random squares. Starting Atoms are independent of the supply.
- Four shared six-sided dice.
- A shared Rift track from −8 (Dark) to +8 (Light), starting at 0.
- A 12-cycle limit (an option; 0 turns it off). The 12-Rune supply is the main match clock.

All other squares begin empty. Light leads the first cycle (option "First lead": Random). Each player begins with one point: their starting Atom.

## 3. Dice

Each die has the following six faces:

| Face | Copies |
| --- | ---: |
| Fire | 1 |
| Water | 1 |
| Earth | 1 |
| Air | 1 |
| Yin-Yang (☯ Wild) | 2 |

### Elemental dice

An elemental die can Seed on any empty square. It resonates only on a square of its own element. It can be used on a piece only if the piece's square matches the die's element.

### Wild dice

**A Wild counts as any element** (option "Wilds count as any element", On).

- A Wild can be used on any piece, whatever its square's element or its faction.
- A Wild Seed resonates on any empty square: it places a Gem. (Option off: it places a Rune.)
- Instead of acting on the board, a Wild can push the Rift one step toward the player who spends it (section 5).
- A Wild can stand in for one die of a Build or Warp pair, and two Wilds are a pair for any square. (Option off: two Wilds are no pair.)

The Yin-Yang symbol never favours a faction. It moves the Rift only through the Wild push, and then always toward the player who spends it.

## 4. Cycle structure and initiative

At the start of each cycle, the side the Rift favors leads. If the Rift is at 0, the lead passes to the player who did not lead the previous cycle (cycle 1: Light, unless the first lead is set to random). Initiative is fixed for the whole cycle; Rift changes during it decide the next cycle's lead.

1. **Roll:** roll all four shared dice.
2. **Draft (Snake):** Lead → Other → Other → Lead. Each player receives two dice.
3. **Act:** Lead → Other → Lead → Other. In each action slot, the player uses either remaining die for a legal action. A two-die action (Build or Warp, section 9) spends both dice in the player's first slot and forfeits the second.
4. **End of cycle:** if either supply is empty, the board is full, the last cycle is over, or no one can ever act again (section 11), the most Atoms wins. Otherwise, start another cycle.

A die with no legal action is discarded and its slot skipped. No voluntary pass while a legal action exists. With the Wild push on, a Wild always has a legal action.

## 5. Single-die actions

The square you choose decides the action. The Wild push is the one action that uses no square.

| Target | Action | Result | Pulse | Rift |
| --- | --- | --- | --- | --- |
| Empty square, a die of its element or a Wild | Seed (Resonance) | Place your Gem | Gem pulse | — |
| Empty square, another element | Seed | Place your Rune | Rune pulse (option off: none) | — |
| Your Rune | Charge | It becomes a Gem | Gem pulse | — |
| Your Gem | Evolve | It becomes your Atom | Atom pulse | — |
| Your Atom | None | Top tier: a single die can't use it (Warp it with a pair) | — | — |
| Enemy Gem | Strike | It becomes a Rune | No | 1 step toward you |
| Enemy Rune | Strike | Destroyed and lost for good; the square is empty | No | 1 step toward you |
| Enemy Atom | Strike | It becomes their Gem | No | 1 step toward you |
| No square (Wild only) | Wild push | — | No | 1 step toward you |

A die on a piece needs the square's element or a Wild. Seeding needs a Rune in your supply. A piece's element is its square's, not the die's that placed it.

### Seed

Spend one die and take one Rune from your supply. Place it on an empty square. If the die resonates (its own element, or a Wild), the piece enters as a **Gem** and fires a Gem pulse. Otherwise it enters as a **Rune** and fires a Rune pulse (option "Runes pulse when Seeded", On; with it off, the Rune is silent, as in v3.6).

### Charge and Evolve

A die on your Rune **Charges** it: it becomes a Gem and fires a Gem pulse. A die on your Gem **Evolves** it: it becomes your Atom at once and fires an Atom pulse. The Rune stays on the board as the Atom and does not return to your supply (option "Evolved Rune returns to supply", No). Charging and Evolving move no Rift themselves; their pulses can.

### Strike

A die on an enemy piece knocks it down one tier: a Gem becomes a Rune, an Atom becomes its owner's Gem, and a Rune is destroyed and lost for good. Every Strike moves the Rift one step toward you (option "Rift per knock-down"). A Strike fires no pulse. With the option "Break with a die" off, a die can't Strike an enemy Rune; only rays destroy Runes.

### Wild push

Instead of using a Wild on the board, spend it to move the Rift one step toward yourself (option "A Wild pushes the Rift": default 1, up to 2, 0 turns it off). It uses no square and no Rune, fires no pulse, and is legal even with an empty supply. Only a Wild can push.

## 6. Pulses

Every resonant Seed, Charge, Evolve with a die and Build fires a pulse from its square, and so does every other Seed while "Runes pulse when Seeded" is on. The tier of the piece on that square after the action decides the pulse:

| Pulse | Fired by | + rays (orthogonal) | × rays (diagonal) |
| --- | --- | --- | --- |
| Rune pulse | A Seed that doesn't resonate | Charge | None |
| Gem pulse | A resonant Seed, or a Charge | Charge | Attack |
| Atom pulse | An Evolve with a die, or a Build | Charge and attack | Charge and attack |

```text
Rune pulse (charges only):
             Charge
               ↑
   Charge ←  RUNE  → Charge
               ↓
             Charge

Gem pulse:
    Attack   Charge   Attack
       ↖       ↑       ↗
   Charge ←   GEM   → Charge
       ↙       ↓       ↘
    Attack   Charge   Attack

Atom pulse (every ray does both):
     Both    Both    Both
       ↖       ↑       ↗
     Both ←  ATOM  → Both
       ↙       ↓       ↘
     Both    Both    Both
```

A ray passes through your own Atoms and acts on the first other square it reaches:

| Ray reaches | Charging ray (+ of a Rune or Gem pulse) | Attacking ray (× of a Gem pulse) | Any ray of an Atom pulse |
| --- | --- | --- | --- |
| Your Rune | Lift it to a Gem | No effect; the ray stops | Lift it to a Gem |
| Your Gem | Evolve it into your Atom | No effect; the ray stops | Evolve it into your Atom |
| Your Atom | Passes through (section 8) | Passes through | Passes through |
| Enemy Rune | No effect; the ray stops | Destroy it; Rift 1 toward you | Destroy it; Rift 1 toward you |
| Enemy Gem | No effect; the ray stops | Knock it down to a Rune; Rift 1 toward you | Knock it down to a Rune; Rift 1 toward you |
| Enemy Atom | Blocked; no effect | Knock it down to their Gem; Rift 1 toward you; the ray stops | Same as an attacking ray |
| Empty square or board edge | The ray stops | The ray stops | The ray stops |

**Theme:** a Rune is a spark that can only feed its neighbours; a Gem splits its work, charging along + and attacking along ×; an Atom, the queen of the board, does both along every ray.

### Playing vs. charging

| Your piece | A die on it | A charging ray on it |
| --- | --- | --- |
| Rune | Charge: it becomes a Gem and fires a Gem pulse | It becomes a Gem; no pulse |
| Gem | Evolve: it becomes your Atom and fires an Atom pulse | It becomes your Atom; no pulse |
| Atom | Not allowed (top tier) | The ray passes through |

A die lifts a piece and fires it; a ray only lifts it.

### Resolution

- Read all the rays from the board as it stood before the pulse, then apply all their effects at once.
- A ray starts on the square next to the source, passes through the pulser's own Atoms, and stops at the first other square: an empty square, any other piece, or the board edge. It acts on at most that one piece.
- Each knock-down moves the Rift one step toward the pulser. Add up all the Rift movement of the action.
- No chains: a piece the pulse charges or strikes does not pulse, and neither does an Atom it makes. An Atom the pulse makes doesn't conduct it, and a piece it knocks down isn't hit again by it.
- No recursive pulses, branching, reflection, or board wrapping.
- Check the Rift Break after the entire action resolves.

## 7. The ladder: Atoms and knock-downs

| Tier | Piece | Charged (a die or a charging ray of its owner) | Struck (a die or an attacking ray of the enemy) |
| --- | --- | --- | --- |
| 1 | Rune | Becomes a Gem | Destroyed; the Rune is lost for good |
| 2 | Gem | Evolves into an Atom | Becomes a Rune |
| 3 | Atom | Top tier; its owner's rays pass through it | Becomes its owner's Gem |

Each Atom is worth one point while it is on the board. There is no other score.

There are three ways to make an Atom, and all three make the same kind:

- **Evolve with a die:** a die on your Gem (section 5). It fires an Atom pulse.
- **Evolve by a ray:** a charging ray of your own pulse reaches your Gem. No pulse.
- **Build:** a matching pair on an empty square, using a Rune from your supply (section 9). It fires an Atom pulse.

An Evolved Rune stays on the board as the Atom; it does not return to supply (option: return it). A Build's Rune never returns, even with that option.

**Knock-downs.** Every Strike, by an enemy's die or attacking ray, knocks a piece down one tier and moves the Rift one step toward the attacker (option "Rift per knock-down"). An Atom knocked down becomes its owner's Gem on the same square: its owner loses a point, no Rune is lost or returned, and the Gem can be Evolved again or struck again. A Rune knocked down is destroyed and lost for good. Starting Atoms are knocked down the same way.

An Atom stays on the board until an enemy knocks it down to a Gem or its owner Warps it.

## 8. Conduction

A ray passes through its own side's Atoms, whatever their elements, in a straight line, and keeps its type: a charging ray still charges, an attacking ray still attacks. Atoms a ray passes through never fire, amplify, redirect or branch it. An empty square between two Atoms stops conduction.

An enemy Atom stops a ray: nothing beyond it is reached. An attacking ray knocks it down to a Gem; a charging ray is simply blocked.

```text
Charge example:
[Light source] → [Light Atom] → [Light Atom] → [Light Gem]
                                                   ↓
                                             Light Atom (Evolve)
```

Knock-down example: `[Light source] → [Light Atom] → [Dark Atom] | [Dark Gem]`, along an attacking ray (a Gem pulse's ×, or any ray of an Atom pulse). The Dark Atom becomes a Dark Gem, the Rift moves one step toward Light, and the Dark Gem beyond is untouched. Along a charging ray, the Dark Atom just blocks.

With the option "Pulses pass your Atoms" off, every Atom stops a ray: your own with no effect, and an enemy Atom is still knocked down by an attacking ray.

## 9. Two-die actions: Build and Warp

Spend both of your unspent dice as a matching pair: two of one element, one element and a Wild, or two Wilds (which fit any element). The square you choose decides the action: an empty square of the pair's element Builds your Atom there; your own Atom on a square of that element Warps it.

| Drafted dice | Valid Build square | Valid Warp target |
| --- | --- | --- |
| Fire + Fire, or Fire + Wild | Empty Fire square | Your Atom on Fire |
| Wild + Wild | Any empty square (option off: none) | Any of your Atoms (option off: none) |
| Fire + Water | None | None |

Both dice must still be unspent, so a two-die action takes the player's first action slot of the cycle and forfeits the second.

### Build

With the option "A pair builds an Atom" (On), spend the pair and one Rune from your supply: your Atom appears on the empty square at once and fires an Atom pulse. The new Atom is the pulse's source; its rays start next to it. Building moves no Rift itself; its pulse can.

### Warp

Spend the pair to remove one of your own Atoms from a square of the pair's element, and move the Rift two steps toward yourself (option "Rift per Warp"). Leave the square empty. No pulse fires and no Rune returns to supply. You cannot Warp an enemy Atom. A Warp costs you a point and a conductor, and takes a target away from your opponent.

## 10. The Rift

The Rift is a single shared tug-of-war track, starting at 0. Light moves it toward +8, Dark toward −8.

| Event | Rift movement (default) | Option |
| --- | --- | --- |
| Knock-down: a Strike by a die or an attacking ray (Gem → Rune, Rune destroyed, Atom → Gem) | 1 step toward the attacker per piece | Rift per knock-down |
| Wild push | 1 step toward the player spending the Wild | A Wild pushes the Rift (0–2; 0 is off) |
| Warp | 2 steps toward the player Warping | Rift per Warp (1–4) |
| Connect | None (off) | Connect: Rift per Atom reached (0–2) |
| Seed, Charge, Evolve, Build themselves | None (their pulses still count) | — |

Every Rift step during an action goes toward the player acting, so only the acting player can Rift Break.

### Endpoints and initiative

Reaching your endpoint (8, option "Rift to win") wins immediately after the current action resolves. The Rift is clamped at the endpoints. There is no Rift decay, reset, or automatic movement between cycles. Any nonzero Rift decides the next cycle's lead. The Rift does **not** award points and is **not** a tiebreaker.

### Connect (option, off)

With "Connect: Rift per Atom reached" above 0, an Atom pulse also moves the Rift toward the pulser for each of the pulser's own Atoms its rays pass through (or, with conduction off, stop on), after the pulse's other effects. Atoms the pulse makes and its source square don't count, and enemy Atoms never do. "Connect: most Rift per pulse" caps it, and "Rune pulses Connect too" lets Rune and Gem pulses Connect as well. Section 10 of the [v3.6 rulebook](./AXIS_Rulebook_v3.6.md) has the details.

## 11. Victory

### Rift victory (Rift Break) — immediate

Light wins when the Rift reaches +8. Dark wins when it reaches −8. End the game after the action that reaches it, without finishing the cycle. Knock-downs, Wild pushes and Warps can all do it.

### Alignment — immediate

Four of your Atoms filling a whole row, column or long diagonal win at once (option "Four Atoms in a line win", On). There are ten such lines on the 4×4 board: four rows, four columns and the two corner-to-corner diagonals. The check comes after every action, together with the Rift Break check, so a Build, an Evolve (by a die or by a ray) or an Atom pulse can complete one. Only Atoms count; a Gem in the line must be charged up first, and an enemy piece in the line blocks it until it is struck away. Striking one Atom of a three-Atom line down to a Gem is the usual defence.

### Atom victory

At the end of a cycle, the match ends when:

- either player has no Runes left in their supply;
- the board has no empty square (option "A full board ends the game", On); or
- the last cycle is over (option "Cycle limit", 12).

The faction with the most Atoms on the board wins. Equal Atom counts are a draw, whatever the Rift.

- Finish the cycle first: an empty supply doesn't stop actions on pieces, two-die Warps, or a Wild push.
- Check only at the end of the cycle, after all actions and pulses. (With the return option, a supply refilled by an Evolve before the check lets the game continue.)
- Rift victory takes precedence at all times.

Seeding and Building take a Rune from supply. Evolving keeps it on the board as an Atom. A destroyed Rune is lost for good. An Atom knocked down becomes a Gem, and no Rune moves.

### Permanent deadlock (fallback)

If neither faction could ever act again with any die or pair, end the match by Atom count. A single unlucky roll is not a deadlock. With the Wild push on (the default), a Wild always has a legal action, so this never triggers.

## 12. Quick reference

| Operation | Board result | Rune supply | Rift | Pulse |
| --- | --- | --- | --- | --- |
| Seed, resonant | Empty → your Gem | −1 | — | Gem pulse |
| Seed, not resonant | Empty → your Rune | −1 | — | Rune pulse (option) |
| Charge (a die) | Your Rune → Gem | — | — | Gem pulse |
| Evolve (a die) | Your Gem → your Atom | — (option: +1) | — | Atom pulse |
| Lift (a charging ray) | Your Rune → Gem, or Gem → Atom | — (option: +1 for an Atom) | — | None |
| Build (a pair) | Empty → your Atom | −1 | — | Atom pulse |
| Strike an enemy Gem (a die or a ray) | Gem → Rune | — | 1 toward you | None |
| Strike an enemy Rune (a die or a ray) | Destroyed | Lost for good | 1 toward you | None |
| Strike an enemy Atom (a die or a ray) | Atom → their Gem | — | 1 toward you | None |
| Wild push | — | — | 1 toward you | None |
| Warp (a pair) | Your Atom → empty | — | 2 toward you | None |

Points: one per Atom on the board.

## 13. Changes from v3.6

- **Alignment:** four of your Atoms in a row, column or long diagonal win at once (new; a setup option, on by default).
- **Three tiers and new names:** Rune, Gem and Atom replace the Drained Rune, Charged Rune and Crystal (see Terms in section 1).
- **Every knock-down moves the Rift** one step toward the attacker, by a die or by a ray: Gem to Rune, Rune destroyed, Atom to Gem. In v3.6 only a Spike's Break moved it; Drains, Breaks with a die and cracks moved nothing.
- **An Atom falls one tier, to a Gem** (v3.6: a crack turned a Crystal into a Drained Rune), and a die can now Strike an enemy Atom (v3.6: a single die couldn't use a Crystal).
- **Every Seed pulses.** A Seed that doesn't resonate places a Rune that fires a Rune pulse: four + rays that only charge. In v3.6 it was a silent Drained Rune.
- **Pulses by tier:** the Gem pulse is v3.6's Rune pulse and the Atom pulse is its Crystal pulse; the Rune pulse is new.
- **A die on your Gem always Evolves it.** Burst is not part of the ladder.
- **Connect is off** (v3.6: one step per Crystal reached). It remains an option.
- **The Rift to win is 8** (v3.6: 4), so the track runs from −8 to +8, and **each player has 9 Runes** (v3.6: 12).
- **Board coordinates like chess:** A1 is Light's bottom-left corner. Earlier builds counted rows down from Dark's side.
- Unchanged: setup, dice faces, Snake draft, Resonance, Wilds as any element, conduction, Build, Warp, the Wild push, lead by the Rift, the endings (supply, full board, cycle limit, deadlock), Atom-count victory, and draws.

For the changes from v3.5, see section 13 of the [v3.6 rulebook](./AXIS_Rulebook_v3.6.md).

## 14. Implementation and playtest notes

Treat this file as the rules source of truth for the `v3.7` preset. Keep older presets available, `v3.6` included. The engine keeps its internal names (Exhausted Rune, Charged Rune, Crystal); the game log uses the v3.7 words.

### UI notes (play aids)

- **Choosing dice:** tap or click your die to choose it. With one die chosen, tapping your other die pairs them when they pair (two of an element, an element and a Wild, or two Wilds), and the board then offers only the pair's moves; if they don't pair, the tap switches dice. Tapping a die of a chosen pair chooses that die alone: the die you tap is the one you get. With no die chosen, the board marks the squares you can Build on and the Atoms you can Warp, and the square decides which (your Atom: Warp; an empty square: Build).
- **Preview, then confirm:** hovering a square or a move button previews the move on the board. On touch screens, a first tap previews it and a second tap on the same move confirms it.
- **One colour per action:** each action (Charge, Evolve, Strike, Build, Warp…) keeps the same colour everywhere in the game: board marks, previews, move buttons and the legend.
- Preview the full outcome before a die or pair is committed: the pulse's shape, its rays and conducted paths, lifts, knock-downs, supply changes and Rift steps.
- Make the three tiers and their owners distinguishable at a glance, and show which shape each pulse is (Rune, Gem or Atom).
- Display both supplies, lost Runes, both Atom counts, the Rift, the current lead and the next cycle's lead, and the drafted dice. Show the cycle number only as information; never show remaining cycles.
- Offer the Wild push as its own choice for a held Wild whenever the option is on.
- **Playtests:** the Playtests screen records every finished game under the name of its rules, and exports them as CSV or JSON.

### Tests and provisional tuning

All numbers are experimental: Light leads cycle 1, 9 Runes per player, a 12-cycle limit, Rift to win 8, one step per knock-down, Wild push 1, Warp 2, Connect off, and one starting Atom each, with Build, Rune pulses and Wilds as any element on. The engine's tests are in `models/src/Meridian/Meridian.spec.ts` ('v3.7: the tier ladder').

At minimum, verify:

- A Seed that doesn't resonate places a Rune that fires a Rune pulse: four + rays that lift your Runes to Gems and your Gems to Atoms, and never attack. With "Runes pulse when Seeded" off, it is silent. A resonant Seed (a matching element, or a Wild) places a Gem that fires a Gem pulse.
- A die Charges your Rune (Gem pulse) and Evolves your Gem (Atom pulse), and can't be used on your own Atom.
- A die Strikes an enemy Gem to a Rune, destroys an enemy Rune (only with "Break with a die" on), and knocks an enemy Atom to their Gem. Each moves the Rift one step toward the striker, and none pulses.
- A Gem pulse charges along + and attacks along ×; an Atom pulse charges and attacks on all eight rays. Each knock-down by a ray moves the Rift one step toward the pulser.
- Rays pass through the pulser's own Atoms, stop at the first other square, and act on at most one piece. Effects are simultaneous, and nothing a pulse changes pulses again.
- Build and Warp need both dice unspent as a pair; Build needs an empty square of the pair's element and a Rune in supply and fires an Atom pulse; Warp removes your Atom and moves the Rift two steps. Both forfeit the second slot.
- Connect does nothing unless set above 0.
- The Rift is clamped at ±8, and reaching your end wins after the action resolves. At the end of a cycle, an empty supply, a full board or the last cycle ends the game by Atom count; equal counts are draws.
- Destroyed Runes never return; Evolved Runes return only with that option; a Build's Rune never returns; an Atom knocked down changes no supply.

Track Rift-vs-Atom wins, knock-down Rift steps per game, Atoms formed and Atoms knocked down (and whether the Gems left behind are Evolved again or struck again), resonant against plain Seeds, Rune pulses that lift a piece, Builds against Warps, Wild pushes, first-lead advantage, and match length.

### Defaults requiring confirmation

Light leading the first cycle (option: random); alternating lead when the Rift is neutral; no voluntary passing; random starting Atom squares; simultaneous pulse effects with victory checked after the action; the end-of-cycle supply check; and the deadlock fallback. These and the numerical defaults above are testable design choices, not established balance results.

## 15. Build notes: options and bot results

The engine's `v3.7` preset (`PRESETS['v3.7']`, also `DEFAULT_OPTIONS`, in
`models/src/Meridian/types.ts`; the rules are in `models/src/Meridian/crystals.ts`)
is the v3.6 preset with `ladder: true, strikeRift: 1, runePulse: true,
crystalRift: 0, riftTarget: 8, supply: 9, roundCap: 12, firstLead: 'light'`. With `ladder` off, the rules are v3.6's.

### Options

Labels are in v3.7 words; the engine's option is in the last column.

| Option | Default | Choices | Engine |
| --- | --- | --- | --- |
| Rift to win | 8 (v3.6: 4) | 2–8 | `riftTarget` |
| Four Atoms in a line win (Alignment) | On (v3.6: none) | On, Off | `alignmentWin` |
| Rift per knock-down (new) | 1 | 0 (none) or more | `strikeRift` |
| Runes pulse when Seeded (new) | On | On, Off (a Seed that doesn't resonate places a silent Rune) | `runePulse` |
| A Wild pushes the Rift | 1 | Off (0), 1–2 | `wildPush` |
| Wilds count as any element | On | On, Off (a Wild Seed places a Rune, and two Wilds are no pair) | `wildAny` |
| A pair builds an Atom | On | On, Off | `build` |
| Connect: Rift per Atom reached | Off (0) (v3.6: 1) | Off (0), 1–2 | `crystalRift` |
| Connect: most Rift per pulse | No limit | No limit (0), 1–4 (while Connect is on) | `crystalRiftCap` |
| Rune pulses Connect too | Off | On (Rune and Gem pulses Connect too), Off | `connectRunes` |
| Rift per Warp | 2 | 1–4 | `transmuteRift` |
| Pulses pass your Atoms (conduction) | On | On, Off (every Atom stops a ray) | `conduction` |
| Break with a die | On | On, Off (a die can't Strike an enemy Rune) | `directShatter` |
| Evolved Rune returns to supply (by a die or a ray; never a Build's Rune) | No | Yes, No | `crystalReturnsRune` |
| Starting Atoms | Random | Random, Mirrored (point-symmetric), None | `startCrystals` |
| Each cycle, lead goes to | The Rift | The Rift, Alternate | `leadRule` |
| First lead | Light (v3.6: Random) | Light, Random | `firstLead` |
| Cycle limit | 12 | None, 1–30 | `roundCap` |
| A full board ends the game | On | On, Off | `fullBoardEnds` |
| Runes each | 9 (v3.6: 12) | 4–16 | `supply` |
| Regions | Random | Quadrants, Pinwheel, Random | `layout` |
| Draft order | Snake | Snake, Alternate | `draftOrder` |

#### v3.6 only (ladder off)

The ladder overrides these v3.6 options; they apply only with `ladder` off.

| v3.6 option | On the ladder |
| --- | --- |
| Rift per Spike Break (`shatterRift`) | Replaced by Rift per knock-down |
| Rift per Break with a die (`directShatterRift`) | Replaced by Rift per knock-down |
| Attacks crack enemy Crystals (`crackCrystals`) | An attack always knocks an Atom down to a Gem |
| Crystal pulses charge and attack on every ray (`queenPulse`) | An Atom's pulse always does |
| A die on your Charged Rune: Evolve or Burst (`forge`) | A die on your Gem always Evolves it |

### Bot playtest data

These numbers come from the engine's one-ply greedy bots playing each other,
150 games per variant with the default v3.7 options except as noted. "First
lead" is the side that led cycle 1; "Atom wins" counts the games decided by
Atom count, draws included; "Cycles" is the average game length, with the
longest game in brackets. They are signals, not balance proof.

| Variant | Rift Breaks | Atom wins | Light / Dark / draw | First lead wins | Cycles (max) | Atoms formed / game | Knock-down Rift steps / game |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Rift to win 4 | 150 | 0 | 78 / 72 / 0 | 47% | 3.4 (7) | 5.9 | 13.1 |
| Rift to win 6 (default) | 147 | 3 | 82 / 68 / 0 | 49% | 6.0 (12) | 14.7 | 31.1 |
| Rift to win 8 | 122 | 28 | 75 / 72 / 3 | 54% | 8.4 (12) | 24.5 | 50.0 |
| Rift to win 8, Runes don't pulse | 119 | 31 | 66 / 79 / 5 | 46% | 8.5 (12) | 24.4 | 50.3 |

At the default, 147 of 150 games end by Rift Break, in six cycles on average.
The Rift takes about 31 knock-down steps a game to cover a 6-step target, so it
swings back and forth long before it breaks. Each two steps added to the Rift
to win add about two and a half cycles (3.4, 6.0, 8.4). Games decided by
Atoms are rare until 8: 3 of 150 at the default, 28 at 8 (3 of them draws).
Silencing Rune pulses at Rift 8 changes little for the bots: the same Atoms and
knock-downs, and 31 games decided by Atoms against 28. The first lead wins about half the time, and the Light/Dark split moves both
ways between variants, within what 150 games can show. One-move bots don't plan
Atom lines or pairs, so human playtests decide the open questions.

With the current defaults (9 Runes, Rift to win 8, 12-cycle limit, Light leads cycle 1; 300 bot games): games last 7.7 cycles on average (median 8, max 12); 68% end by Rift Break and 32% on Atom count (94 games because a supply ran out, 3 at the cycle limit); Light 146 / Dark 141 / 13 draws. The Rift moves about 45 steps per game in all, and its widest swing averages 10 steps. With Rift to win 6 (200 games): 5.7 cycles, 93% Rift Breaks. With Rift to win 10 (200 games): 8.9 cycles, 42% Rift Breaks. An earlier run (random first lead) found a player with 4 Atoms in a line (a row, column or long diagonal) in 20 of 150 games, around cycle 7, without aiming for it.

With Alignment on (the default; 300 bot games, with the bot valuing three-Atom lines): 57% Rift Breaks, 28% Alignments (around cycle 6), 15% decided by Atom count; 6.8 cycles on average; Light 132 / Dark 163 / 5 draws. With Alignment off (200 games): 69% Rift Breaks, 32% Atom count, 7.6 cycles, Light 95 / Dark 97. Watch whether Alignment favours the second player (Dark answers last in a cycle).

### What to watch in human playtests

- **Tug-of-war or coin flip:** the Rift swings hard, with dozens of knock-down steps a game against a 6-step target. Watch whether players feel they are pulling the Rift on purpose, or whether the last knock-down just decides it like a coin flip.
- **Are Atoms worth it:** one die or one attacking ray knocks an Atom back to a Gem, and moves the Rift while it does. Watch whether Building and Evolving still feel worth it, or whether players only strike.
- **Rune pulses:** a plain Seed now charges its four orthogonal neighbours, so a Seed beside your own Gem Evolves it. Watch whether Seeding next to your own pieces becomes the obvious play every time.
- **Longer games:** try Rift to win 8: about 8.4 cycles for the bots, and the first real share of games decided by Atoms (28 of 150).

---

**Lift your pieces. Knock theirs down. Bend the Rift.**
