# AXIS — Rules Draft v3.6

> **Superseded.** [v3.7](./AXIS_Rulebook_v3.7.md) (the tier ladder: Runes, Gems and Atoms) supersedes this draft and is now the engine's default; v3.6 stays available as a preset.

> **Build note.** This is the rules source for the engine's `v3.6` preset (the
> default on the `/meridian` and `/meridian-3d` setup screens). It is
> [v3.5](./AXIS_Rulebook_v3.5.md) with new player terms and seven rule changes:
> a die on your own Charged Rune **Evolves** it into a Crystal; a matching pair
> of dice **Builds** a Crystal on an empty square; a pulse fired from a Crystal
> charges and attacks on every ray; attacking rays **crack** enemy Crystals;
> every pulse that reaches your own Crystals moves the Rift your way
> (**Connect**); only a Spike's Break moves the Rift; and a Wild die can push
> the Rift. v3.5 stays available as a preset. Every rule below that is in
> question is a setup option. See section 15 for the options and the bot
> results.

**Light vs. Dark • Resonance • Crystals • The Rift**  
**2 players | Rune-based match length | Experimental ruleset (not yet playtested)**

> Core principle: Playing Runes releases energy. Charging Runes stores energy.
>
> Crystals represent wealth. The Rift represents power. Every pulse through your Crystals turns one into the other.

## 1. Overview

Light and Dark draft shared dice to place and manipulate Runes on a 4×4 board. Runes emit pulses: **Charges** (orthogonal rays) charge allies and **Spikes** (diagonal rays) attack enemies. A Charge that lands on an already Charged ally **Evolves** it into an owned Crystal, and so does a die played on your own Charged Rune. A matching pair of dice can also **Build** a Crystal on an empty square. Crystals are victory points and the strongest pieces on the board: a pulse fired from a Crystal charges and attacks along all eight rays. Crystals conduct their owner's future pulses and pull the Rift toward their owner whenever a pulse fired from another of the owner's Crystals reaches them (**Connect**); a Rune's pulse passes through them without moving the Rift. An enemy Crystal stops a ray, and an attacking ray **cracks** it back into a Drained Rune.

Breaking enemies with a pulse (a Spike Break) moves the shared Rift toward your faction. So do Connect, spending a Wild die to push it, and sacrificing an owned Crystal with a matching pair of dice (**Warp**). The Rift controls initiative and can produce an immediate victory (Rift Break). Otherwise, the player with the most Crystals when the match ends wins.

**Light and Dark are the player factions. Yin-Yang (☯) is a single shared Wild dice symbol, not a faction.**

### Terms

v3.6 renames the player-facing terms. For readers coming from v3.5, or from earlier v3.6 drafts:

| v3.6 | v3.5 |
| --- | --- |
| Seed | Inscribe |
| Charge (a die on your Drained Rune) | Activate |
| Evolve (a die on your Charged Rune) | new; replaces Detonate as the default (earlier v3.6 drafts: Forge) |
| Evolve (a charging ray on your Charged Rune) | Crystallize (by a pulse) (earlier v3.6 drafts: Fuse) |
| Burst (option) | Detonate |
| Drain | Strike |
| Break | Shatter |
| Warp | Transmute |
| Build (a pair on an empty square) | new |
| Cycle (one roll, draft and act; the engine's "round") | Round |
| Crystal pulse (a pulse fired from a Crystal) | new |
| Crack (an attacking ray on an enemy Crystal) | new |
| Connect (the Rift from your Crystals a pulse reaches) | new (earlier v3.6 drafts: the Crystal-pulse Rift; "Crystal pulse" now means a pulse fired from a Crystal) |
| Charged / Drained (Rune states) | Charged (Active) / Exhausted |
| Charges: orthogonal rays (+) | Orthogonal pulse (Charge) |
| Spikes: diagonal rays (×) | Diagonal pulse (Attack) |

Forge, Fuse and Crystallize are all now **Evolve**: a Charged Rune evolves into a Crystal, by a die or by a ray. Unchanged: Pulse, Crystal, Rift, Wild, Resonance, and Rift Break (the Rift victory).

## 2. Components and setup

- One 4×4 board (16 squares).
- Four elements: Fire, Water, Earth, Air. Assign exactly four squares to each element, uniformly shuffled across the board (regions need not be contiguous).
- Two factions: Light and Dark.
- 12 Runes in each player's starting supply.
- Runes have two states: Drained and Charged.
- One starting Crystal owned by each faction. Select two distinct random board squares and assign one to each player. Starting Crystals are independent of the Rune supply.
- Four shared six-sided dice.
- A shared Rift track from −4 (Dark) to +4 (Light), starting at 0.
- A 12-cycle limit (an option; 0 turns it off). Cycles organize dice drafting and actions; the 12-Rune supply is the main match clock.

All other squares begin empty. Select the first cycle's lead player randomly. Each player begins with one point represented by their starting Crystal.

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

An elemental die can Seed on any empty square. It resonates only on a square of its own element. It can target an existing Rune only if the Rune's square matches the die's element.

### Wild dice

**A Wild counts as any element** (option "Wilds count as any element", on by default; in v3.5 a Wild matched every element but resonated with none). It is as good as any elemental die and simply gives you the most choice.

- A Wild can target any existing Rune, regardless of its square's element or its faction.
- A Wild can Seed on any empty square, and it resonates there: the new Rune enters Charged and pulses. (Option off: the Rune is always Drained and emits no pulse.)
- Instead of being used on the board, a Wild can push the Rift one step toward the player who spends it (the Wild push, section 5).
- A Wild can substitute for one elemental die in a Build or Warp pair.
- Two Wilds are a pair for any square: they can Build on any empty square or Warp any of your Crystals. (Option off: two Wilds cannot Build or Warp.)

The Yin-Yang symbol never targets a particular faction. It moves the Rift only through the Wild push, and then always toward the player who spends it.

## 4. Cycle structure and initiative

At the start of each cycle, determine the lead player:

- If the Rift favors Light, Light leads.
- If the Rift favors Dark, Dark leads.
- If the Rift is neutral, the opposite of the previous cycle's lead player leads. In cycle 1, use the randomly selected starting lead.

Initiative is fixed for the entire cycle. Rift changes during the cycle affect the next cycle's initiative, not the current action order.

1. **Roll:** Roll all four shared dice independently.
2. **Draft (Snake):** Lead → Other → Other → Lead. Each player receives two dice.
3. **Act:** Lead → Other → Lead → Other. On each action slot, the player selects either of their remaining dice and executes a legal action. A two-die action (Build or Warp, section 9) spends both dice at once and forfeits the player's second action slot.
4. **End of cycle:** If either player has no Runes left in their supply, or the board is permanently deadlocked (see section 11), determine the winner by Crystal count. If the cycle limit has been reached, or the board is full (both options, on by default), the same applies. Otherwise, start another cycle and determine initiative again.

A die that has no legal action can be discarded; the corresponding action slot is skipped. Do not permit a voluntary pass while a legal action is available in the default ruleset. With the Wild push on, a Wild always has a legal action.

## 5. Single-die actions

The chosen square's contents, ownership, and state automatically determine the action. No separate action menu is necessary; the Wild push is the one action that uses no square.

| Target | Action | Result | Pulse? |
| --- | --- | --- | --- |
| Empty square, matching elemental die | Seed (Resonance) | Place a Charged Rune | Yes (a Rune pulse) |
| Empty square, Wild | Seed (Resonance) | Place a Charged Rune (option off: Drained, no pulse) | Yes |
| Empty square, different elemental die | Seed | Place a Drained Rune | No |
| Friendly Drained Rune | Charge | Turn it Charged | Yes (a Rune pulse) |
| Friendly Charged Rune | Evolve | Turn it into your Crystal on the same square | Yes (a Crystal pulse) |
| Enemy Charged Rune | Drain | Turn it Drained | No |
| Enemy Drained Rune | Break | Permanently destroy it, leave square empty; the Rift does not move | No |
| Any Crystal | None | Cannot target with a single die | No |
| No square (Wild only) | Wild push | Move the Rift one step toward you | No |

Existing Rune targets require a matching elemental die or a Wild. Seeding requires a Rune in the acting player's supply. A Rune's element is determined by its square, not by the die that originally placed it.

### Seed

Spend one die and take one Rune from your supply. Place it on an empty square. If an elemental die matches the square, or the die is a Wild, the placement resonates: the Rune enters Charged and pulses. Otherwise, it enters Drained and does not pulse. (With "Wilds count as any element" off, Wild placements never resonate.)

### Charge

Spend one matching die or Wild on a friendly Drained Rune. Turn it Charged and emit a pulse from its square. It remains on the board unless removed by a later action.

### Evolve

Spend one matching die or Wild on a friendly Charged Rune. The Rune Evolves: it becomes your Crystal on the same square at once. The Rune does not return to your supply unless the "Evolved Rune returns to supply" option is on (the same option as for a Rune Evolved by a ray, section 7). Then a Crystal pulse fires from that square: every ray charges your Runes and attacks enemies (section 6).

Evolving itself does not move the Rift, but its pulse can Evolve allies, Break enemies, crack enemy Crystals, and move the Rift through your other Crystals (Connect, section 10). The new Crystal is the pulse's source: its rays start next to it, so it neither conducts that pulse nor counts toward that pulse's Connect.

**Option: Burst.** With "A die on your Charged Rune" set to Burst, a die on your own Charged Rune Bursts it instead: the Rune is permanently removed from the game and a pulse fires from its former square, which stays empty. Bursting itself does not create a Crystal or move the Rift; its pulse is a Rune pulse and works like any other.

### Drain and Break

Spend one matching die or Wild on an enemy Rune. A Charged enemy becomes Drained (Drain). A Drained enemy is permanently removed (Break); the Rune is lost for good. Neither action emits a pulse.

A Break with a die does **not** move the Rift (option "Rift per Break with a die", default 0). Only a pulse's Break (a Spike Break) moves it (section 6). Breaking with a die is allowed by default; with the option "Break with a die" off, only pulses can Break.

### Wild push

Instead of using a Wild on the board, spend it to move the Rift one step toward yourself (option "A Wild pushes the Rift": default 1 step, up to 2, 0 turns it off). This is that die's action for the slot: it uses no square and no Rune, and emits no pulse. It is legal even with an empty supply. If the push brings the Rift to your end, you win at once (Rift Break).

Only a Wild can push. Elemental dice cannot.

## 6. Pulse rules

A resonant Seed, a Charge, an Evolve with a die, and a Build (or, with that option, a Burst) emit pulses. Every pulse can Evolve allies, Break enemies and crack enemy Crystals; a Crystal pulse (from an Evolve with a die or a Build) also moves the Rift through your other Crystals (Connect).

A pulse travels outward in eight directions: four orthogonal rays (+) and four diagonal rays (×). What a ray does depends on where the pulse fires from:

- **Rune pulse** (a resonant Seed, a Charge, or a Burst): orthogonal rays are **Charges** and only charge your Runes; diagonal rays are **Spikes** and only attack enemies.
- **Crystal pulse** (fired from your Crystal: a Build, or a Rune Evolved by a die): every ray, + and × alike, charges your Runes and attacks enemies (option "Crystal pulses charge and attack on every ray"; with it off, a Crystal's pulse works like a Rune's).

```text
Rune pulse:
    Spike   Charge   Spike
       ↖       ↑       ↗
   Charge ←  SOURCE  → Charge
       ↙       ↓       ↘
    Spike   Charge   Spike

Crystal pulse (every ray charges and attacks):
     Both    Both    Both
       ↖       ↑       ↗
     Both ← CRYSTAL  → Both
       ↙       ↓       ↘
     Both    Both    Both
```

| Ray reaches | Rune pulse: Charge (+) | Rune pulse: Spike (×) | Crystal pulse: any ray |
| --- | --- | --- | --- |
| Friendly Drained Rune | Turn it Charged | Unaffected; stops the ray | Turn it Charged |
| Friendly Charged Rune | Evolve it into your Crystal | Unaffected; stops the ray | Evolve it into your Crystal |
| Enemy Charged Rune | Unaffected; stops the ray | Drain it (turn it Drained) | Drain it |
| Enemy Drained Rune | Unaffected; stops the ray | Break it; move the Rift one step toward the pulser | Break it; move the Rift one step toward the pulser |
| Your own Crystal | The ray passes through (conduction, section 8) | Same | Passes through; Connect: move the Rift one step toward the pulser (section 10) |
| Enemy Crystal | Stops the ray; no effect | Crack it into a Drained Rune of its owner; the ray stops (section 8) | Crack it; the ray stops |

With cracking off, an enemy Crystal stops every ray with no effect. Empty squares, Runes, enemy Crystals, and board edges stop rays. Only friendly Crystals conduct rays (see section 8). A Break by any pulse ray, a Crystal pulse's included, is a **Spike Break** and moves the Rift (option "Rift per Spike Break").

**Theme:** a Crystal is a Rune evolved, the queen of the board. A Rune's pulse splits its work, charging along + and attacking along ×; a Crystal's pulse does both along every ray.

### Playing vs. charging

These are intentionally different operations:

| Friendly Rune state | Played directly with a die | Reached by a charging ray (a Charge, or any ray of your Crystal pulse) |
| --- | --- | --- |
| Drained | Charge: become Charged, emit a Rune pulse | Become Charged only |
| Charged | Evolve: become your Crystal at once, emit a Crystal pulse from it (Burst option: removed permanently, emit a Rune pulse from the empty square) | Evolve into your Crystal, with no pulse (the Rune does not return to supply) |

**There are three ways to make a Crystal. Evolving with a die is the direct way: one die, one Crystal, and a Crystal pulse. Evolving by a ray is the cooperative way: another pulse charges a Charged Rune. Building takes your whole turn: a matching pair and a Rune from supply make a Crystal on an empty square, which then fires a Crystal pulse.** All three make the same kind of Crystal. With the Burst option, a die never Evolves a Rune; Evolving by a ray and Building remain.

### Resolution

- Evaluate all eight rays against a single snapshot of the board before applying the pulse's effects. The pulse origin is the source square: the Rune's square for a Seed or a Charge, the new Crystal for an Evolve with a die or a Build, and the former (now empty) square of a Burst Rune. A pulse whose source is the pulser's own Crystal is a Crystal pulse; any other is a Rune pulse.
- Each ray passes through consecutive friendly Crystals, then stops at the first other square (including an enemy Crystal) or board edge. Apply at most one interaction (a Rune effect or a crack) per ray.
- Apply all resulting effects simultaneously.
- Each Spike Break moves the Rift one step toward the pulser (option "Rift per Spike Break"). Cracks do not move it.
- After those effects, if the pulse was fired from a Crystal, Connect: move the Rift one step toward the pulser for each of the pulser's own Crystals the rays reached (option "Connect: Rift per Crystal reached", section 10).
- Sum all Rift movement from the action.
- Runes charged by pulses do not emit another pulse, and neither do Crystals Evolved by a pulse.
- Newly created Crystals do not conduct the pulse that created them and do not count toward its Connect. A Rune left by a crack is not hit again by the same pulse.
- No recursive pulses, branching, reflection, or board wrapping.
- Check Rift victory after the entire action resolves, including all pulse effects.

## 7. Crystals: Evolve and Build

A Crystal is made in one of three ways:

- **Evolve by a ray:** a friendly Charged Rune receives a charging ray from its own side's pulse (Overflow): a Charge, or any ray of a Crystal pulse.
- **Evolve with a die:** its owner plays a matching die or a Wild on the Charged Rune (section 5).
- **Build:** its owner spends a matching pair of dice on an empty square of that element, using a Rune from supply (section 9).

When a Rune Evolves:

1. The Rune does not return to its owner's supply. (Option: return it.)
2. Replace it with a Crystal owned by that faction on the same square.

A Build takes one Rune from the builder's supply and places the Crystal on the empty square directly. That Rune does not return, even with the return option.

Each owned Crystal is worth one point while it remains on the board. There is no separate accumulated point currency. Evolving by a ray emits no additional pulse; an Evolve with a die and a Build emit only their own Crystal pulse. None of them moves the Rift by itself, but every later Crystal pulse of the owner that reaches the Crystal does (Connect, section 10).

A Crystal is not a Rune. It cannot be charged, drained, placed over, captured, Evolved, or Burst, and a single die cannot target it. It stays on the board until its owner sacrifices it with a Warp, or an enemy's attacking ray cracks it back into a Drained Rune (section 8).

## 8. Crystal conduction and cracking

A pulse can travel through its own faction's Crystals only, regardless of their elements. An opponent's Crystal stops the ray completely: no effect reaches any square beyond it along that ray. An attacking ray cracks that Crystal (see Cracking, below); a Rune's Charge leaves it unchanged.

A friendly Crystal extends a pulse in its original straight-line direction. Multiple consecutive friendly Crystals extend the ray further. A ray keeps its type through them: Charges remain Charges, Spikes remain Spikes, and the rays of a Crystal pulse still charge and attack. Crystals a ray passes through never emit, amplify, redirect, or branch pulses. When the pulse was fired from a Crystal, each friendly Crystal a ray passes through also moves the Rift toward the pulser (Connect, section 10).

```text
Charge example:
[Light source] → [Light Crystal] → [Light Crystal] → [Charged Light Rune]
                                                        ↓
                                                  Light Crystal (Evolve)
```

This ray reaches two Light Crystals. If the source is a Crystal (a Build, or a Rune Evolved by a die), Connect also moves the Rift two steps toward Light; a Rune's pulse passes through them without moving the Rift. The Crystal it Evolves does not count either way.

Blocked example: `[Light source] → [Light Crystal] → [Dark Crystal] | [Rune]`, along a Charge of a Light Rune pulse. The Dark Crystal stops the ray without taking damage and never moves the Rift; the Rune beyond is unaffected. The Light Crystal before it still counts for one step toward Light. The same rule applies to Dark pulses encountering Light Crystals.

If a Drained enemy occupies the end of a Rune's Charge, it is unaffected. To Break it with a pulse, the ray must attack: a Spike, or any ray of a Crystal pulse. If an empty square occurs between two Crystals, conduction stops at that empty square.

With the option "Pulses pass your Crystals" off, every Crystal stops a ray. An own Crystal that a ray stops on still counts toward Connect, and an enemy Crystal that an attacking ray stops on is still cracked.

### Cracking

With the option "Attacks crack enemy Crystals" (on in v3.6), an attacking ray that reaches an enemy Crystal **cracks** it: the Crystal becomes a **Drained** Rune of its owner on that square, and the ray stops there. Attacking rays are a Rune pulse's Spikes (×) and every ray of a Crystal pulse. A Rune's Charge (+) that reaches an enemy Crystal is simply blocked, as before.

Crack example: `[Light source] → [Light Crystal] → [Dark Crystal] | [Rune]`, along a Spike of a Light Rune pulse or any ray of a Light Crystal pulse. The Dark Crystal becomes a Drained Dark Rune and the ray stops there; the Rune beyond is unaffected. The Light Crystal still counts for one step toward Light; the crack itself moves nothing.

- Cracking does not move the Rift, and no Rune is lost or returned to supply: the owner loses one Crystal point and has a Drained Rune on that square instead. Starting Crystals crack the same way.
- From then on it is an ordinary Drained Rune: a later attacking ray can Break it (a Spike Break, which moves the Rift), as can a die, and its owner can Charge it and Evolve it again.
- The crack is one of the pulse's simultaneous effects, so the new Rune is not hit again by the same pulse.

Without the option, enemy Crystals only block rays, every ray alike, and stay unchanged (the v3.5 behaviour).

## 9. Two-die actions: Build and Warp

Spend both of your unspent drafted dice as a matching pair: two of one element, one element and a Wild, or two Wilds (which fit any element). The square you choose decides the action: an empty square of the pair's element Builds your Crystal there; your own Crystal on a square of that element Warps it.

| Drafted dice | Valid Build square | Valid Warp target |
| --- | --- | --- |
| Fire + Fire | Empty Fire square | Owned Crystal on Fire |
| Fire + Wild | Empty Fire square | Owned Crystal on Fire |
| Water + Wild | Empty Water square | Owned Crystal on Water |
| Fire + Water | None | None |
| Wild + Wild | Any empty square (option off: none) | Any owned Crystal (option off: none) |

Both dice must still be unspent, so a two-die action is performed in the player's first action slot of the cycle, and it forfeits the second.

### Build

With the option "A pair builds a Crystal" (on in v3.6), spend the pair to make your Crystal on an empty square of its element.

To Build:

1. Both dice must still be unspent, and you need at least one Rune in your supply.
2. Select an empty square of the pair's element.
3. Spend both dice and take one Rune from your supply. Your Crystal appears on that square at once.
4. Fire a Crystal pulse from the new Crystal (section 6). It is the pulse's source: its rays start next to it, so it neither conducts that pulse nor counts toward that pulse's Connect.
5. Skip your second action slot this cycle.

Building itself does not move the Rift, but its pulse can (Spike Breaks and Connect). The Rune used never returns to supply, even with "Evolved Rune returns to supply" on. With "Crystal pulses charge and attack on every ray" off, a Build's pulse works like a Rune's. With the Build option off, Warp is the only two-die action.

### Warp

Spend the pair to sacrifice one of your own Crystals on a square of its element and move the Rift two steps toward your faction.

To Warp:

1. Both dice must still be unspent.
2. Select an owned Crystal matching the pair's elemental face.
3. Spend both dice and remove the Crystal from the board.
4. Move the Rift two steps toward your faction.
5. Leave the square empty. Do not emit a pulse or return any Rune to supply.
6. Skip your second action slot this cycle.

A player cannot Warp an opponent's Crystal. A Warp reduces the acting player's Crystal count by one and removes a conductive pathway (and a source of Connect) for the owner and a pulse barrier (or a Crystal to crack) for the opponent.

## 10. The Rift

The Rift is a single shared tug-of-war track, starting at 0. In the suggested numeric representation, Light moves it toward +4 and Dark toward −4.

| Event | Rift movement (default) | Option |
| --- | --- | --- |
| Spike Break (a pulse ray Breaks an enemy Drained Rune: a Rune's Spike, or any ray of a Crystal pulse) | 1 step toward the pulser per Rune Broken | Rift per Spike Break (1–3) |
| Break with a die | None | Rift per Break with a die (0–3) |
| Wild push | 1 step toward the player spending the Wild | A Wild pushes the Rift (0–2; 0 is off) |
| Connect: a pulse reaches the pulser's own Crystals | 1 step toward the pulser per own Crystal reached, no limit per pulse | Connect: Rift per Crystal reached (0–2; 0 is off); Connect: most Rift per pulse (no limit, 1–4) |
| Warp | 2 steps toward the acting faction | Rift per Warp (1–4) |
| Crack (an attacking ray cracks an enemy Crystal) | None | — |
| Seed, Charge, Drain, Evolve, Build, Burst themselves | None (their pulses still count) | — |

### Connect

After a **Crystal pulse**'s other effects resolve (a pulse fired from a Crystal: a Build, or a Rune Evolved by a die), the Rift moves one step toward the pulser for each of the pulser's **own** Crystals that the pulse's rays reached. This is **Connect**. A Rune's pulse doesn't Connect: it passes through your Crystals without moving the Rift (option "Rune pulses Connect too", default Off; earlier v3.6 drafts let every pulse Connect).

- **Reached** means every own Crystal a ray passes through (conduction), including Crystals on a ray that then runs off the board edge, stops at an enemy Crystal, or cracks one. With conduction off, it is an own Crystal a ray stops on. Every ray of the Crystal pulse counts.
- Enemy Crystals never move the Rift, whether a ray is blocked by one or cracks it.
- Crystals created by the same pulse (Evolved by its rays) do not count. The square an Evolve with a die or a Build pulses from does not count either: its rays start next to it.
- Only Crystal pulses count: an Evolve with a die and a Build. A resonant Seed, a Charge and a Burst fire Rune pulses, which Connect only with "Rune pulses Connect too" on.
- The optional cap "Connect: most Rift per pulse" (default: no limit) limits how far one pulse's Connect can move the Rift; for example, 1 means at most one step per pulse. The cap does not apply to Spike Breaks.

Example: a Light Crystal pulse whose east ray passes through two Light Crystals and whose south ray passes through one moves the Rift three steps toward Light. A Dark Crystal on a diagonal never adds to that: the Spike cracks it (or, with cracking off, is blocked by it). With the cap at 1, the same pulse moves the Rift one step.

### Endpoints and initiative

Reaching your endpoint (±4, option "Rift to win") wins immediately after the current action resolves. The Rift is clamped at the endpoints. There is no Rift decay, reset, or automatic movement between cycles.

Any nonzero Rift position determines the next cycle's lead faction. The Rift does **not** award endgame points and is **not** a tiebreaker.

## 11. Victory

### Rift victory (Rift Break) — immediate

Light wins when the Rift reaches +4. Dark wins when it reaches −4. End the game after resolving the action that reaches the threshold, without completing the cycle. Any action that moves the Rift can do it: a pulse (Spike Breaks and Connect), a Wild push, a Warp, or a Break with a die when that option moves the Rift.

### Crystal victory — Rune-supply exhaustion

Each player begins with 12 Runes. Seeding and Building take a Rune from supply; Evolving turns a Rune into a Crystal (it does not return to supply unless that option is on); Breaking and Bursting permanently remove Runes from the game. Cracking takes no Rune and returns none: the cracked Crystal becomes a Drained Rune on the board.

At the end of each cycle, if either player has zero Runes remaining in their unplaced supply, the match ends. The faction owning the most Crystals on the board wins. Equal Crystal counts result in a draw, regardless of Rift position.

- Finish the current cycle to give both players their normal action opportunities. An empty supply during a cycle does not prevent actions on existing Runes or Crystals, or a Wild push.
- Check supply only at the end of the cycle, after all actions and pulse effects. (With the return option, a supply refilled by an Evolve before that check lets the game continue.)
- Rift victory takes precedence at all times.
- The game also ends at the end of a cycle with no empty square, and after the last cycle (both options, on by default).

### Permanent deadlock (fallback)

If neither faction could perform any legal action with any possible single die or valid two-die pair, end the match by Crystal count. A single unlucky roll is not a permanent deadlock; discard unusable dice and continue. This fallback prevents an endless reroll loop when no future roll can produce an action. With the Wild push on (the default), a Wild always has a legal action, so the fallback only applies with the push off.

With the return option on, returning Runes through Evolve can extend play; the cycle limit and the full-board end keep every game finite.

## 12. Quick reference

| Operation | Board result | Rune supply | Reward |
| --- | --- | --- | --- |
| Seed | New Rune | −1 | Rune pulse if resonant |
| Charge (with a die) | Drained → Charged | Unchanged | Rune pulse |
| Charge (a ray) | Drained → Charged | Unchanged | None |
| Evolve (a ray) | Own Charged Rune → owned Crystal | Unchanged (option: +1 to owner) | 1 retained Crystal point |
| Evolve (with a die) | Own Charged Rune → owned Crystal | Unchanged (option: +1 to owner) | 1 retained Crystal point; Crystal pulse |
| Build (a pair) | Empty square → owned Crystal | −1 | 1 retained Crystal point; Crystal pulse; uses both dice |
| Drain / attack on Charged enemy | Charged → Drained | Unchanged | None |
| Spike Break (any pulse ray) | Enemy Drained Rune → empty | Rune permanently lost | +1 Rift |
| Crack (an attacking ray) | Enemy Crystal → enemy Drained Rune | Unchanged | Opponent loses 1 Crystal point; no Rift |
| Break with a die | Enemy Drained Rune → empty | Rune permanently lost | None (option: +Rift) |
| Connect (a pulse reaching own Crystals) | None | Unchanged | +1 Rift per own Crystal reached (optional cap per pulse) |
| Wild push | None | Unchanged | +1 Rift |
| Burst (option) | Own Charged Rune → empty | Rune permanently lost | Rune pulse |
| Warp | Own Crystal → empty | Unchanged | +2 Rift; lose 1 Crystal point |

## 13. Changes from v3.5

- New player terms throughout (see the Terms note in section 1). The rules engine keeps the v3.5 names internally.
- **Evolve** is the default for a die on your own Charged Rune: the Rune becomes your Crystal at once and fires a Crystal pulse from that square. A die can now make a Crystal directly. Burst (the v3.5 rule: Rune lost, pulse from the empty square) is an option. A Charged Rune charged by a ray also Evolves (v3.5: crystallizes), as before.
- **Build:** a matching pair on an empty square of its element makes your Crystal there at once, using a Rune from supply, and it fires a Crystal pulse. Like a Warp, it uses both dice.
- **Crystal pulses:** a pulse fired from a Crystal (a Build, or a Rune Evolved by a die) charges your Runes and attacks enemy Runes on all eight rays. A Rune's pulse is unchanged: Charges only charge, Spikes only attack.
- **Cracking:** an attacking ray (a Rune's Spike, or any ray of a Crystal pulse) that reaches an enemy Crystal cracks it back into a Drained Rune of its owner, and the ray stops there. It moves no Rift and loses no Rune. In v3.5, enemy Crystals only block.
- **Connect:** pulses into your Crystals move the Rift, one step toward the pulser per own Crystal a pulse reaches, after its other effects, with an optional cap per pulse.
- **Only a Spike's Break moves the Rift** by default. A Break with a die is still allowed but moves nothing (v3.5: one step). Either way the Rune is lost for good.
- **Wild push:** a Wild die can move the Rift one step toward its user instead of acting on the board. Because a Wild always has this use, permanent deadlock no longer occurs with the default options.
- **Wilds count as any element:** a Wild Seed resonates on any square (Charged, and it pulses), and two Wilds pair for any square in a Build or Warp. In v3.5 a Wild Seed was Drained with no pulse, and two Wilds were no pair.
- Unchanged: setup, dice faces (including two Wilds), Snake draft, Resonance, conduction through your own Crystals, lead by the Rift, Warp, the endings (supply, full board, cycle limit, deadlock), Crystal-count victory, and draws.

For the changes from v2.0, see section 13 of the [v3.5 rulebook](./AXIS_Rulebook_v3.5.md).

## 14. Implementation and playtest notes

Treat this file as the rules source of truth for the `v3.6` preset. Keep older presets available, `v3.5` included. Inspect the existing engine before changing it; update the rules model, legal-action generation, bot, 2D and 3D presentations, tutorial/tooltips, and tests as applicable. Do not silently preserve conflicting rules from earlier presets in this one.

### UI requirements

- Preview the exact action and its full pulse outcome before committing a die or a pair. Show direct effects, conducted paths, new Crystals (Evolves and Builds), cracks, Breaks, Rune-supply changes, and Rift movement, including Connect steps.
- Make Charged/Drained states, Rune ownership, Crystal ownership, and Wild/non-resonant placements immediately distinguishable. Show whether a pulse is a Rune pulse (+ charges, × attacks) or a Crystal pulse (every ray does both).
- Display both unplaced Rune supplies, permanently lost Runes, both Crystal counts, the Rift, current lead, and drafted dice. Show the cycle number only as informational; never show remaining cycles.
- Offer the Wild push as its own choice for a held Wild whenever the option is on.
- Show Build and Warp as two-die actions only when both unspent dice form a valid pair and an eligible square exists: an empty square of the pair's element (with a Rune in supply) for Build, an owned Crystal on one for Warp. When no die is selected, mark the squares you can Build on and the Crystals you can Warp; tapping one acts directly, and the square decides which (your Crystal: Warp; an empty square: Build). Players can also choose both dice as a pair: with one die chosen, tapping the other adds it when the two pair (two of an element, an element and a Wild, or two Wilds), and the board then offers only the pair's moves; if they don't pair, the tap switches dice. Tapping a die of a chosen pair chooses that die alone: the die you tap is always the one you get.
- On touch screens a first tap on any move (a square, or a move button) previews it, as hovering does with a mouse; a second tap on the same move confirms it. A chosen die (or pair) turns slowly, sways and glows.
- List the chosen die's moves on Runes (Charge, Evolve, Burst, Drain, Break) and its resonant squares as buttons beside the prompt; hovering one previews it on the board exactly as hovering its square does.
- Animate energy in straight lines through friendly Crystals, and show each own Crystal a ray reaches pulling the Rift (Connect); visibly stop rays at opposing Crystals, and show a crack turning one into a Drained Rune. Do not imply recursive propagation.
- Clearly distinguish a current-cycle lead from the faction that will lead the next cycle.

### Tests and provisional tuning

All numbers are experimental: 12 Runes per player, a 12-cycle limit, Rift endpoints ±4, Spike Break movement 1, Break-with-a-die movement 0, Wild push 1, Connect movement 1 per Crystal with no cap, Warp movement 2, and one starting Crystal each, with Build, Crystal pulses, cracking and Wilds as any element on. Test these defaults before adding mechanics.

At minimum, verify:

- Off-element placements are Drained and never pulse. A Wild placement resonates (Charged, pulses) with "Wilds count as any element" on, and is Drained without a pulse with it off.
- Charge with a die emits a pulse; receiving a Charge never does.
- A die on a Charged friendly Rune Evolves it: it becomes its owner's Crystal on that square at once (no Rune lost; the supply changes only with the return option) and a Crystal pulse fires from that square. With the Burst option, the Rune is lost for good and a Rune pulse fires from the empty square.
- A charging ray on a Charged friendly Rune Evolves it, with no pulse (returning the Rune to supply only with that option).
- Build needs a matching pair (two of an element, or an element and a Wild; two Wilds fit any square with Wilds as any element, and are no pair without it), both dice unspent, an empty square of the pair's element, a Rune in supply, and the option. It takes one Rune, places the Crystal at once, fires a Crystal pulse from it, and forfeits the second action slot. The same pair on an owned Crystal of that element Warps instead.
- A Crystal pulse (from a Build or an Evolve with a die) charges own Runes and attacks enemy Runes on all eight rays; a Rune pulse (a resonant Seed, a Charge, or a Burst) charges only along + and attacks only along ×. With the option off, every pulse acts like a Rune pulse.
- An attacking ray (a Rune's Spike, or any ray of a Crystal pulse) that reaches an enemy Crystal cracks it into a Drained Rune of its owner and stops there; the Rift does not move, no Rune is lost, and neither supply changes. A Rune's Charge is blocked. With the option off, enemy Crystals block every ray and stay unchanged.
- Pulse rays drain or Break. A Spike Break (by any pulse ray) moves the Rift by "Rift per Spike Break"; a Break with a die removes the Rune just the same but moves the Rift only by "Rift per Break with a die" (0 by default). Both lose the Rune for good, and "Break with a die" off removes the direct Break.
- The Wild push works only with a Wild and only with the option on, spends the die without using a Rune, moves the Rift toward its user, and wins on reaching the endpoint.
- Connect counts every own Crystal a ray passes through (or, without conduction, stops on), on any ray of any pulse; never enemy Crystals (blocked or cracked), never Crystals Evolved by the same pulse, and never the source square of an Evolve or a Build. It applies after the pulse's other effects, respects the cap, and can win the game.
- Crystal conduction works through one or more friendly Crystals, stops at empty squares, Runes, opposing Crystals or board edges, and preserves each ray's type. Test both factions, both ray types, both pulse types, and mixed-ownership Crystal lines; targets beyond an opposing Crystal are never reached by that ray, and the opposing Crystal itself changes only when an attacking ray cracks it.
- Newly created Crystals do not participate in the pulse that created them.
- A valid Warp consumes two dice, removes exactly one owned matching Crystal, grants two Rift movement, and forfeits the second action slot; double Wild can Warp any owned Crystal with Wilds as any element, and is invalid without it.
- Rift movement changes only the next cycle's lead, except that reaching an endpoint ends the match immediately after action resolution. The Rift is clamped at the endpoints.
- At end of a cycle, either empty unplaced Rune supply ends the game by Crystal count; with the return option, an empty supply replenished before the check does not. Crystal ties are draws; Rift position does not break a tie.
- Broken and Burst Runes never return to supply; Evolved Runes return only with that option; a Build's Rune never returns; a crack loses no Rune.
- The cycle limit (12 by default) and the full-board end apply only when set. Check permanent deadlock independently of the current roll; with the Wild push on, it never triggers.

Track Rift-vs-Crystal wins, draft priority of Wilds and Wild pushes against Wilds used on the board, first-action advantage and initiative snowballing, Builds against Warps (the same pair), Crystal count by cycle, Evolves with a die against Evolves by a ray, cracks and what becomes of the cracked Runes (Broken, or Charged and Evolved again), Rift steps from Connect (per pulse and per game), Spike Breaks against Breaks with a die, remaining Rune supplies, permanently lost Runes, match length distribution, long-running matches, and skipped actions. Human playtests should establish whether Crystal pathways are intentionally created and exploited, rather than merely incidental scoring effects.

### Defaults requiring confirmation

The following operational details are retained from prior proposals or specified to remove implementation ambiguity: random first lead; alternating lead when the Rift is neutral; mandatory legal actions (no voluntary passing); independently randomized starting Crystal squares; simultaneous pulse effects and victory checks at the end of an action; Connect movement applied after the pulse's other effects; a Build's Rune never returning to supply, even with the return option. The end-of-cycle supply check (rather than immediate exhaustion) and permanent-deadlock fallback are proposed operational choices. These and the numerical defaults, including the new Rift sources, the uncapped Connect movement, and Build, Crystal pulses and cracking, are testable design choices, not established balance results.

## 15. Build notes: options and bot results

The engine's `v3.6` preset (`PRESETS['v3.6']`, also `DEFAULT_OPTIONS`, in
`models/src/Meridian/types.ts`; the rules are in `models/src/Meridian/crystals.ts`)
implements this draft. The setup screen and the game log use the v3.6 terms.
Every setting is an option on the setup screen:

| Option | Default | Choices |
| --- | --- | --- |
| Rift to win | 4 | 2–8 |
| Rift per Spike Break | 1 | 1–3 |
| Rift per Break with a die | None (0) | None (0), 1–3 |
| A Wild pushes the Rift | 1 | Off (0), 1–2 |
| Wilds count as any element | On (Off in v3.5) | On, Off (a Wild Seed is Drained, and two Wilds are no pair) |
| A die on your Charged Rune | Evolve | Evolve, Burst |
| A pair builds a Crystal | On (Off in v3.5) | On, Off |
| Crystal pulses charge and attack on every ray | On (Off in v3.5) | On, Off (a Crystal's pulse works like a Rune's) |
| Attacks crack enemy Crystals | On (Off in v3.5) | On, Off (enemy Crystals only block) |
| Connect: Rift per Crystal reached | 1 | Off (0), 1–2 |
| Connect: most Rift per pulse | No limit | No limit (0), 1–4 (shown while Connect is on) |
| Rune pulses Connect too | Off | On, Off (Off: only a pulse fired from a Crystal Connects) |
| Rift per Warp | 2 | 1–4 |
| Pulses pass your Crystals (conduction) | On | On, Off (every Crystal stops a ray) |
| Break with a die | On | On, Off (only pulses Break) |
| Evolved Rune returns to supply (by a die or a ray; never a Build's Rune) | No | Yes, No |
| Starting Crystals | Random | Random, Mirrored (point-symmetric), None |
| Each cycle, lead goes to | The Rift | The Rift, Alternate |
| First lead | Random | Random, Light |
| Cycle limit | 12 | None, 1–30 |
| A full board ends the game | On | On, Off |
| Runes each | 12 | 4–16 |
| Regions | Random | Quadrants, Pinwheel, Random |
| Draft order | Snake | Snake, Alternate |

### Bot playtest data

These numbers come from the engine's one-ply greedy bots playing each other.
"First lead" is the side that led cycle 1; "Cycles" is the average game length,
with the longest game in brackets; "—" means not recorded for that variant.
They are signals, not balance proof.

#### v3.6 as set: with Build, Crystal pulses and cracking

150 games per variant, with default v3.6 options except as noted.

| Variant | Rift Breaks | Crystal wins | Light / Dark / draw | First lead wins | Cycles (max) | Builds / Cracks / Connect steps per game |
| --- | --- | --- | --- | --- | --- | --- |
| v3.6 as set | 150 | 0 | 84 / 66 / 0 | 52% | 3.9 (9) | 2.9 / 6.2 / 4.0 |
| Connect capped at 1 per pulse | 150 | 0 | 82 / 68 / 0 | 56% | 4.4 (10) | 3.2 / 7.2 / 3.8 |
| No Build | 150 | 0 | 79 / 71 / 0 | 59% | 3.7 (11) | 0 / 4.7 / 4.4 |
| No Crystal pulses | 150 | 0 | 81 / 69 / 0 | 55% | 3.8 (9) | 2.6 / 5.3 / 4.7 |
| No cracking | 150 | 0 | 71 / 79 / 0 | 49% | 3.5 (7) | 2.7 / 0 / 9.6 |
| Cap 1 and Rift to win 6 | 142 | 8 (cycle limit 3, supply 5) | 79 / 70 / 1 | 57% | 6.6 (12) | 4.9 / 12.7 / 7.1 |

Per game, v3.6 as set: 4.0 Crystals formed and 2.5 Spike Breaks, alongside the
Builds, cracks and Connect steps in the table.

The bots still end every game by the Rift, in about four cycles, and turning off
any one of the new rules doesn't change that. Cracks are the most frequent new
event: they cut Crystal counts and leave Drained Runes for Spikes to Break,
which keeps feeding the Rift. Connect moves the Rift far less than it did before
these rules (4.0 steps a game, against 11.8), probably because cracks keep
Crystal lines short; without cracking it more than doubles (9.6). Capping
Connect at 1 and raising Rift to win to 6 lengthens games to about 6.6 cycles
and brings back a few Crystal wins. The Light/Dark split moves both ways between
variants, within what 150 games can show.

#### Before Build, Crystal pulses and cracking

200 games per variant, with the v3.6 options of the time (Build, Crystal pulses
and cracking off) except as noted.

| Variant | Rift Breaks | Crystal wins | Light / Dark / draw | First lead wins | Cycles (max) |
| --- | --- | --- | --- | --- | --- |
| v3.5 preset | 70 | 130 (supply 64 / full board 50 / cycle limit 16) | 77 / 102 / 21 | 37% | 8.9 |
| v3.6 as written | 200 | 0 | 90 / 110 / 0 | 49% | 3.2 (7) |
| No Connect | 123 | 77 (mostly full board) | — | — | 7.1 |
| Burst instead of Evolve | 200 | 0 | — | — | 3.5 |
| No Wild push | 200 | 0 | — | — | 2.9 |
| Rift to win 6 | 189 | 11 | — | — | 4.4 |
| Cap 1 per pulse | 120 | 80 | 84 / 102 / 14 | — | 6.1 |
| Cap 1, Rift to win 6 | 41 | 159 | — | — | 7.5 |
| Cap 1, Rift to win 8 | 13 | 187 | — | — | 7.8 |

Per game, v3.6 as written:
- 3.6 Crystals formed, with 2.35 Evolves with a die
- 11.8 Rift steps from Connect
- 1.04 Wild pushes
- 0.5 Spike Breaks and almost no Breaks with a die
- 0.07 Warps

Bots draft Wilds about as often as they appear (31% of picks). Uncapped,
Connect decides every bot game, in about three cycles; without it, Crystal wins
return (mostly by full board) and bots push with Wilds far more (4.4 per game).
Evolve against Burst and the Wild push barely change game length. Capping
Connect at one step per pulse brings back a mix of endings and about six cycles;
with the cap, a higher Rift to win tips games toward Crystals. One-move bots
don't plan pairs or Crystal paths, so human playtests decide the open questions.

With Connect limited to Crystal pulses (the current default; 150 games each):
v3.6 as set ends every game by the Rift in 4.3 cycles (up from 3.7 when Rune
pulses Connected too), Light 82 / Dark 68, with 5.3 Crystals formed per game.
With Rift to win 6: 145 Rift Breaks, 5 Crystal wins, 6.6 cycles, Light 75 /
Dark 74 / 1 draw.

Earlier, with Wilds as any element (150 games each): v3.6 as set ends every game by the
Rift in 3.7 cycles, Light 75 / Dark 75, and bots draft Wilds for 42% of picks
(33% with the option off, where Light won 84 to 66). Capped Connect with Rift to
win 6: 148 Rift Breaks, 2 Crystal wins, 5.9 cycles, Light 66 / Dark 82 / 2 draws.

### What to watch in human playtests

- **Pace:** the bots end every game by the Rift, in about four cycles, with or without each new rule. If human games also end in a few cycles, try Rift to win 6 with Connect capped at 1 per pulse first (6.6 cycles for the bots, and the first Crystal wins).
- **Cracking:** it turns enemy Crystals into Drained Runes that Spikes then Break, so it feeds the Rift as well as cutting Crystal counts. Watch whether Crystals feel too fragile to plan around.
- **Build and Crystal pulses:** whether they make Crystal positioning the core decision: where to Build, which Rune to Evolve, and which lines a Crystal's pulse reaches.
- **Evolve:** whether it makes Crystal paths deliberate, with players building lines of Crystals to pulse through, rather than incidental.
- **Wild push:** whether pushing the Rift crowds out board play, especially if Connect is weakened.

---

**Build wealth. Bend the Rift. Rewire the battlefield.**
