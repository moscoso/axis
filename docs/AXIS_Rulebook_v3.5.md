# AXIS — Rules Draft v3.5

> **Build note.** This is the rules source for the engine's `v3.5` preset (the
> default on the `/meridian` and `/meridian-3d` setup screens). It follows the
> original draft, with the playtest decisions made since applied: crystallizing
> does **not** return the Rune to supply, a 12-round limit and a full board also
> end the game, and every rule below that was in question is a setup option. See
> section 15 for the options and the first bot results.

**Light vs. Dark • Resonance • Crystallization • The Rift**  
**2 players | Rune-based match length | Experimental ruleset (not yet playtested)**

> Core principle: Playing Runes releases energy. Charging Runes stores energy.
>
> Crystals represent wealth. The Rift represents power.

## 1. Overview

Light and Dark draft shared dice to place and manipulate Runes on a 4×4 board. Runes emit pulses that charge allies and attack enemies. Charging an already Charged ally crystallizes it into an owned victory point that also conducts its owner’s future pulses and blocks opposing pulses.

Shattering enemies moves the shared Rift toward your faction. Sacrificing an owned Crystal with a matching pair of dice also moves the Rift. The Rift controls initiative and can produce an immediate victory. Otherwise, the player with the most Crystals when Rune-supply exhaustion ends the match wins.

**Light and Dark are the player factions. Yin-Yang (☯) is a single shared Wild dice symbol, not a faction.**

## 2. Components and setup

- One 4×4 board (16 squares).
- Four elements: Fire, Water, Earth, Air. Assign exactly four squares to each element, uniformly shuffled across the board (regions need not be contiguous).
- Two factions: Light and Dark.
- 12 Runes in each player's starting supply.
- Runes have two states: Exhausted and Charged.
- One starting Crystal owned by each faction. Select two distinct random board squares and assign one to each player. Starting Crystals are independent of the Rune supply.
- Four shared six-sided dice.
- A shared Rift track from −4 (Dark) to +4 (Light), starting at 0.
- A 12-round limit (an option; 0 turns it off). Rounds organize dice drafting and actions; the 12-Rune supply is the main match clock.

All other squares begin empty. Select the first round's lead player randomly. Each player begins with one point represented by their starting Crystal.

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

An elemental die can Inscribe on any empty square. It resonates only on a square of its own element. It can target an existing Rune only if the Rune's square matches the die's element.

### Wild dice

**Wild matches every element but resonates with none.**

- A Wild can target any existing Rune, regardless of its square's element or its faction.
- A Wild can Inscribe on any empty square, but the new Rune is always Exhausted and emits no pulse.
- A Wild can substitute for one elemental die in a Transmutation pair.
- Two Wilds cannot Transmute.

The Yin-Yang symbol never targets a particular faction and does not directly move the Rift.

## 4. Round structure and initiative

At the start of each round, determine the lead player:

- If the Rift favors Light, Light leads.
- If the Rift favors Dark, Dark leads.
- If the Rift is neutral, the opposite of the previous round's lead player leads. In round 1, use the randomly selected starting lead.

Initiative is fixed for the entire round. Rift changes during the round affect the next round's initiative, not the current action order.

1. **Roll:** Roll all four shared dice independently.
2. **Draft (Snake):** Lead → Other → Other → Lead. Each player receives two dice.
3. **Act:** Lead → Other → Lead → Other. On each action slot, the player selects either of their remaining dice and executes a legal action. Transmutation spends both dice at once and forfeits the player's second action slot.
4. **End of round:** If either player has no Runes left in their supply, or the board is permanently deadlocked (see section 11), determine the winner by Crystal count. If the round limit has been reached, or the board is full (both options, on by default), the same applies. Otherwise, start another round and determine initiative again.

A die that has no legal action can be discarded; the corresponding action slot is skipped. Do not permit a voluntary pass while a legal action is available in the default ruleset.

## 5. Single-die actions

The chosen square's contents, ownership, and state automatically determine the action. No separate action menu is necessary.

| Target | Action | Result | Pulse? |
| --- | --- | --- | --- |
| Empty square, matching elemental die | Inscribe (Resonance) | Place a Charged Rune | Yes |
| Empty square, different elemental die or Wild | Inscribe | Place an Exhausted Rune | No |
| Friendly Exhausted Rune | Activate | Turn it Charged | Yes |
| Friendly Charged Rune | Detonate | Permanently sacrifice the Rune, leave square empty | Yes |
| Enemy Charged Rune | Strike | Turn it Exhausted | No |
| Enemy Exhausted Rune | Shatter | Permanently destroy it, leave square empty, move Rift +1 toward actor | No |
| Any Crystal | None | Cannot target with a single die | No |

Existing Rune targets require a matching elemental die or a Wild. Inscribe requires a Rune in the acting player's supply. A Rune's element is determined by its square, not by the die that originally placed it.

### Inscribe

Spend one die and take one Rune from your supply. Place it on an empty square. If an elemental die matches the square, the placement resonates: the Rune enters Charged and pulses. Otherwise, it enters Exhausted and does not pulse. Wild placements never resonate.

### Activate

Spend one matching die or Wild on a friendly Exhausted Rune. Turn it Charged and emit a pulse from its square. It remains on the board unless removed by a later action.

### Detonate

Spend one matching die or Wild on a friendly Charged Rune. Permanently remove the Rune from the game and emit a normal pulse from its former square. The source square remains empty. Detonation itself does not create a Crystal or move the Rift, but its pulse can crystallize allies and shatter enemies.

### Strike and Shatter

Spend one matching die or Wild on an enemy Rune. A Charged enemy becomes Exhausted (Strike). An Exhausted enemy is permanently removed (Shatter), and the Rift moves one step toward the acting player. Neither action emits a pulse.

## 6. Pulse rules

Only Resonant Inscribe, Activate, and Detonate emit pulses. All three use the same pulse behavior and can crystallize and shatter.

A pulse travels outward in eight directions. Orthogonal directions charge allies; diagonal directions attack enemies.

```text
   Attack   Charge   Attack
       ↖       ↑       ↗
   Charge ←  SOURCE  → Charge
       ↙       ↓       ↘
   Attack   Charge   Attack
```

| Direction | Target | Effect |
| --- | --- | --- |
| Orthogonal (+) | Friendly Exhausted Rune | Turn it Charged |
| Orthogonal (+) | Friendly Charged Rune | Crystallize |
| Diagonal (×) | Enemy Charged Rune | Turn it Exhausted |
| Diagonal (×) | Enemy Exhausted Rune | Shatter; move Rift one step toward actor |

Wrong-ownership Runes are unaffected and stop that ray. Empty squares, enemy Crystals, and board edges stop rays. Only friendly Crystals conduct rays (see section 8).

### Playing vs. charging

These are intentionally different operations:

| Friendly Rune state | Played directly with a die | Hit by an orthogonal friendly pulse |
| --- | --- | --- |
| Exhausted | Activate, become Charged, emit pulse | Become Charged only |
| Charged | Detonate, remove permanently, emit pulse | Crystallize (the Rune does not return to supply) |

**You cannot directly crystallize a Rune with a die. Crystallization requires cooperation between Runes.**

### Resolution

- Evaluate all eight rays against a single snapshot of the board before applying the pulse's effects. The pulse origin is the source square, including the former square of a detonated Rune.
- Each ray passes through consecutive friendly Crystals, then stops at the first other square (including an enemy Crystal) or board edge. Apply at most one Rune interaction per ray.
- Apply all resulting Rune effects simultaneously.
- Each shattered enemy moves the Rift one step toward the acting player; sum all Rift movement from the action.
- Runes charged by pulses do not emit another pulse.
- Newly created Crystals do not conduct the pulse that created them.
- No recursive pulses, branching, reflection, or board wrapping.
- Check Rift victory after the entire action resolves, including all pulse effects.

## 7. Crystallization

When a friendly Charged Rune receives an orthogonal Charge, it crystallizes (Overflow):

1. The Rune does not return to its owner's supply. (Option: return it.)
2. Replace it with a Crystal owned by that faction on the same square.

Each owned Crystal is worth one point while it remains on the board. There is no separate accumulated point currency. Crystallization emits no additional pulse and does not move the Rift.

A Crystal is not a Rune. It cannot be charged, exhausted, attacked, placed over, captured, or detonated. It stays on the board until its owner sacrifices it through Transmutation.

## 8. Crystal conduction

A pulse can travel through its own faction’s Crystals only, regardless of their elements. An opponent’s Crystal blocks the ray completely and remains unchanged. No effect reaches any square beyond it along that ray.

A friendly Crystal extends a pulse in its original straight-line direction. Multiple consecutive friendly Crystals extend the ray further. Orthogonal rays remain Charges; diagonal rays remain Attacks. Crystals never emit, amplify, redirect, or branch pulses.

```text
Orthogonal example:
[Light source] → [Light Crystal] → [Light Crystal] → [Charged Light Rune]
                                                        ↓
                                                  Light Crystal
```

Blocked example: `[Light source] → [Light Crystal] → [Dark Crystal] | [Rune]`. The Dark Crystal stops the ray without taking damage; the Rune beyond is unaffected. The same rule applies to diagonal rays and to Dark pulses encountering Light Crystals.

If an Exhausted enemy occupies the end of an orthogonal ray, it is unaffected. To Shatter it with a pulse, the ray must be diagonal. If an empty square occurs between two Crystals, conduction stops at that empty square.

## 9. Transmutation (two-die action)

Spend both of your unspent drafted dice to sacrifice one of your own Crystals and move the Rift two steps toward your faction.

The dice must form a pair that matches the Crystal's square element. One Wild may substitute for one member of the pair.

| Drafted dice | Valid Transmutation target |
| --- | --- |
| Fire + Fire | Owned Crystal on Fire |
| Fire + Wild | Owned Crystal on Fire |
| Water + Wild | Owned Crystal on Water |
| Fire + Water | None |
| Wild + Wild | None |

To Transmute:

1. Both dice must still be unspent (therefore this is performed in the player's first action slot of the round).
2. Select an owned Crystal matching the pair's elemental face.
3. Spend both dice and remove the Crystal from the board.
4. Move the Rift two steps toward your faction.
5. Leave the square empty. Do not emit a pulse or return any Rune to supply.
6. Skip your second action slot this round.

A player cannot Transmute an opponent's Crystal. Transmutation reduces the acting player's Crystal count by one and removes a conductive pathway for the owner and a pulse barrier for the opponent.

## 10. The Rift

The Rift is a single shared tug-of-war track, starting at 0. In the suggested numeric representation, Light moves it toward +4 and Dark toward −4.

| Event | Rift movement |
| --- | --- |
| Direct or pulse Shatter | 1 step toward acting faction per enemy destroyed |
| Transmute | 2 steps toward acting faction |
| Inscribe, Activate, Strike, Crystallize, Detonate itself | None (pulse Shatters still count) |

Reaching or crossing your endpoint wins immediately after the current action resolves. Clamp the display to the endpoints. There is no Rift decay, reset, or automatic movement between rounds.

Any nonzero Rift position determines the next round's lead faction. The Rift does **not** award endgame points and is **not** a tiebreaker.

## 11. Victory

### Rift victory — immediate

Light wins when the Rift reaches +4. Dark wins when it reaches −4. End the game after resolving the action that reaches the threshold, without completing the round.

### Crystal victory — Rune-supply exhaustion

Each player begins with 12 Runes. Inscribing takes a Rune from supply; crystallizing turns it into a Crystal (it does not return to supply unless that option is on); shattering and detonating permanently remove Runes from the game.

At the end of each round, if either player has zero Runes remaining in their unplaced supply, the match ends. The faction owning the most Crystals on the board wins. Equal Crystal counts result in a draw, regardless of Rift position.

- Finish the current round to give both players their normal action opportunities. An empty supply during a round does not prevent actions on existing Runes or Crystals.
- Check supply only at the end of the round, after all actions and pulse effects. (With the return option, a supply refilled by crystallization before that check lets the game continue.)
- Rift victory takes precedence at all times.
- The game also ends at the end of a round with no empty square, and after the last round (both options, on by default).

### Permanent deadlock (fallback)

If neither faction could perform any legal action with any possible single die or valid two-die pair, end the match by Crystal count. A single unlucky roll is not a permanent deadlock; discard unusable dice and continue. This fallback prevents an endless reroll loop when no future roll can produce an action.

With the return option on, returning Runes through crystallization can extend play; the round limit and the full-board end keep every game finite.

## 12. Quick reference

| Operation | Board result | Rune supply | Reward |
| --- | --- | --- | --- |
| Inscribe | New Rune | −1 | Pulse if resonant |
| Activate | Exhausted → Charged | Unchanged | Pulse |
| Pulse Charge | Exhausted → Charged | Unchanged | None |
| Crystallize | Charged Rune → owned Crystal | Unchanged (option: +1 to owner) | 1 retained Crystal point |
| Strike / pulse Attack on Charged enemy | Charged → Exhausted | Unchanged | None |
| Shatter | Enemy Rune → empty | Rune permanently lost | +1 Rift |
| Detonate | Own Charged Rune → empty | Rune permanently lost | Pulse |
| Transmute | Own Crystal → empty | Unchanged | +2 Rift; lose 1 Crystal point |

## 13. Changes from v2.0

- Keep Light and Dark as factions; replace the former separate faction dice faces with two identical Yin-Yang Wild faces.
- Default to a fully randomized element layout, one owned random starting Crystal each, and 12 Runes each.
- Use Snake draft (lead, other, other, lead) and lead-first alternating actions (lead, other, lead, other).
- Replace four elemental influence lanes and Dominion claims with one shared Rift and owned Crystals.
- Restore the Rift as immediate victory and next-round initiative, not final scoring.
- Non-resonant Inscribe no longer pulses. Wild never resonates.
- Replace Rally with two-die Transmutation; require at least one elemental face in the pair.
- Introduce Activate, Detonate, and direct Strike/Shatter.
- Replace Overflow's lane movement with Crystallization; direct play on a Charged ally detonates instead.
- Crystals conduct both orthogonal and diagonal pulses for their owner and block opposing pulses; owner-only Transmutation is their only removal mechanism.
- Use Rune-supply exhaustion rather than a fixed round clock or crystal-count threshold. Crystal ties are draws.

## 14. Implementation and playtest notes

Treat this file as the proposed rules source of truth for the new preset. Keep older presets available. Inspect the existing engine before changing it; update the rules model, legal-action generation, bot, 2D and 3D presentations, tutorial/tooltips, and tests as applicable. Do not silently preserve conflicting rules from earlier presets in this one.

### UI requirements

- Preview the exact action and its full pulse outcome before committing a die. Show direct effects, conducted paths, new Crystals, Shatters, Rune-supply changes, and Rift movement.
- Make Charged/Exhausted states, Rune ownership, Crystal ownership, and Wild/non-resonant placements immediately distinguishable.
- Display both unplaced Rune supplies, permanently lost Runes, both Crystal counts, the Rift, current lead, and drafted dice. Show the round number only as informational; never show remaining rounds.
- Show Transmutation as a two-die action only when both unspent dice form a valid pair and an eligible owned Crystal exists.
- Animate energy in straight lines through friendly Crystals; visibly stop rays at opposing Crystals. Do not imply recursive propagation.
- Clearly distinguish a current-round lead from the faction that will lead the next round.

### Tests and provisional tuning

All numbers are experimental: 12 Runes per player, a 12-round limit, Rift endpoints ±4, Shatter movement 1, Transmute movement 2, and one starting Crystal each. Test these defaults before adding mechanics.

At minimum, verify:

- Wild and off-element placements are Exhausted and never pulse.
- Activate emits a pulse; receiving a Charge never does.
- Direct play on a Charged friendly Rune detonates, never directly crystallizes it.
- Orthogonal friendly Charge on a Charged Rune crystallizes it (returning the Rune to supply only with that option).
- Diagonal enemy attacks exhaust or shatter; direct Shatter and pulse Shatter have identical Rift/resource consequences.
- Crystal conduction works through one or more friendly Crystals, stops at empty squares, Runes, opposing Crystals or board edges, and preserves orthogonal/diagonal type. Test both factions, both ray types, and mixed-ownership Crystal lines; opposing Crystals and all targets beyond them remain unchanged by the blocked ray.
- Newly created Crystals do not participate in the pulse that created them.
- Valid Transmutation consumes two dice, removes exactly one owned matching Crystal, grants two Rift movement, and forfeits the second action slot; double Wild is invalid.
- Rift movement changes only the next round's lead, except that reaching an endpoint ends the match immediately after action resolution.
- At end of a round, either empty unplaced Rune supply ends the game by Crystal count; with the return option, an empty supply replenished before the check does not. Crystal ties are draws; Rift position does not break a tie.
- Shattered and detonated Runes never return to supply; crystallized Runes return only with that option.
- The round limit (12 by default) and the full-board end apply only when set. Check permanent deadlock independently of the current roll.

Track Rift-vs-Crystal wins, draft priority of Wilds, first-action advantage and initiative snowballing, Transmutation frequency, Crystal count by round, direct-vs-pulse Shatters, Detonation frequency, remaining Rune supplies, permanently lost Runes, match length distribution, long-running matches, and skipped actions. Human playtests should establish whether Crystal pathways are intentionally created and exploited, rather than merely incidental scoring effects.

### Defaults requiring confirmation

The following operational details are retained from prior proposals or specified to remove implementation ambiguity: random first lead; alternating lead when the Rift is neutral; mandatory legal actions (no voluntary passing); independently randomized starting Crystal squares; simultaneous pulse effects and victory checks at the end of an action. The end-of-round supply check (rather than immediate exhaustion) and permanent-deadlock fallback are proposed operational choices. These and the numerical defaults are testable design choices, not established balance results.

## 15. Build notes: options and first bot results

The engine's `v3.5` preset (`PRESETS['v3.5']` in `models/src/Meridian/types.ts`;
the rules are in `models/src/Meridian/crystals.ts`) implements this draft. Every
setting is an option on the setup screen:

| Option | Default | Choices |
| --- | --- | --- |
| Rift to win | 4 | 2–8 |
| Rift per Shatter / per Transmute | 1 / 2 | 1–3 / 1–4 |
| Pulses pass your Crystals (conduction) | On | On, Off (every Crystal stops a ray) |
| Direct Shatter with a die | On | On, Off (only pulses shatter) |
| Crystallized Rune returns to supply | No | Yes, No |
| Starting Crystals | Random | Random, Mirrored (point-symmetric), None |
| Each round, lead goes to | The Rift | The Rift, Alternate |
| First lead | Random | Random, Light |
| Round limit | 12 | None, 1–30 |
| A full board ends the game | On | On, Off |
| Runes each | 12 | 4–16 |
| Regions | Random | Quadrants, Pinwheel, Random |
| Draft order | Snake | Snake, Alternate |

First bot results: 300 games per row between the engine's one-move-deep bots,
default options except as noted. "First lead" is the side that led round 1.

| Variant | Rift wins | Crystal wins (supply / full board / round limit) | Light / Dark / draw | First lead wins | Rounds (max) |
| --- | --- | --- | --- | --- | --- |
| As written | 113 | 87 / 77 / 23 | 120 / 142 / 38 | 41% | 9.0 (12) |
| No conduction | 108 | 87 / 59 / 46 | 111 / 144 / 45 | 47% | 9.4 (12) |
| No direct Shatter | 139 | 50 / 101 / 10 | 133 / 136 / 31 | 42% | 8.4 (12) |
| Runes return | 123 | 1 / 113 / 63 | 121 / 146 / 33 | 43% | 9.2 (12) |
| Mirrored Crystals | 121 | 84 / 69 / 26 | 130 / 134 / 36 | 51% | 8.8 (12) |
| Alternate lead | 125 | 97 / 60 / 18 | 129 / 135 / 36 | 40% | 8.9 (12) |
| No round limit | 117 | 104 / 79 / 0 | 119 / 142 / 39 | 41% | 9.1 (18) |
| No full-board end | 131 | 125 / 0 / 44 | 122 / 143 / 35 | 42% | 9.6 (12) |

Per game, as written:
- 7.5 Crystals formed
- 2.9 direct and 2.3 pulse Shatters
- 0.6 Transmutations
- 0.8 Detonations

Bots draft Wilds about as often as they appear (31% of picks). These rows reuse
the same seeds, so small differences between them (and Dark's edge, which
mostly disappears with mirrored Crystals) need more runs before they mean
anything. One-move bots don't plan pairs or Crystal paths, so human playtests
decide the open questions.

---

**Build wealth. Bend the Rift. Rewire the battlefield.**
