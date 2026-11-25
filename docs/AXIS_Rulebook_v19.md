# AXIS — Rulebook (v19: Meridian 4×4)

*Four elements • Charge and shatter • One Rift*
**2 Players | 10–15 Minutes (not yet playtested)**

> **v19 is a design draft for playtesting.** The online game in `server/` and
> `pwa/` still runs [v18](./AXIS_Rulebook_v18.md). v19 has its own rules engine
> in `models/src/Meridian/` and a local playtest page at `/meridian` in the PWA.
> This file matches Meridian rules draft v1.2.

---

## Overview

Meridian is a two-player abstract strategy game on a 4×4 board. Players draft
shared dice to place Runes. Each placement charges your own Runes orthogonally
(`+`) and wears down enemy Runes diagonally (`×`).

- **Players:** 2 (Light and Dark)
- **Luck:** dice are rolled before anyone chooses, and everything on the table
  is visible

## Compared with v18

| Area | v18 (Dice & Chains) | v19 (Meridian 4×4) |
|---|---|---|
| Board | 6×6, six Cruxes | 4×4, four Cruxes (Fire, Water, Earth, Air) |
| Dice | 6 dice, faces are glyphs | 4 dice, faces are Fire, Water, Earth, Air, Light, Dark |
| Placement | Inscribe a glyph, fire a Crux's whole cross | Place a Rune, pulse the 8 squares around it |
| Pieces | Permanent stones | Active / Exhausted Runes that can be shattered |
| Turn order | One die per turn from a shared pool | Rounds: draft 4 dice one at a time, then inscribe in the opposite order |
| End of game | Rift Break, or higher score on a full board | Rift Break, or most Active Runes when the board fills or a supply runs out |

## Components

| Component | Count | Notes |
|---|---|---|
| Board | 1 | 4×4 grid, 16 squares |
| Crux tiles | 4 | Fire, Water, Earth, Air. Each blocks its square and sets the element of its row and column. |
| Runes | 16 (8 Light, 8 Dark) | Two-sided: Active (bright) and Exhausted (dim) |
| Dice | 4 custom d6 | Faces: Fire, Water, Earth, Air, Light, Dark |
| Rift track | 1 track + 1 marker | Runs from 6 on Dark's side, through 0, to 6 on Light's side |

## Setup

Place the Cruxes one per row and column. The Pinwheel layout below is
recommended for first games.

1. Place the 4 Crux tiles in the Pinwheel layout below, or in any layout with
   one Crux per row and column.
2. Each Crux sets the element of its whole row and column, so every open square
   belongs to two elements.
3. Put the Rift marker on 0.
4. Each player takes 8 Runes of their color.
5. Choose at random who plays Light. Light leads round 1.

**Pinwheel layout** (`·` = open square):

```
             Air col   Fire col   Earth col   Water col
Fire row       ·        [FIRE]       ·           ·
Water row      ·          ·          ·        [WATER]
Air row      [AIR]        ·          ·           ·
Earth row      ·          ·       [EARTH]        ·
```

An element die reaches 6 open squares: 3 in its row and 3 in its column. That
holds for every layout with one Crux per row and column.

## Core Concepts

Every Rune is Active or Exhausted, and every pulse moves a Rune one step along a
ladder.

**Active and Exhausted.** Runes enter the board Exhausted. Exhausted Runes still
block their square, but they don't count for final scoring, and one diagonal hit
shatters them.

**The Pulse.** When you place a Rune, it pulses into the 8 squares around it.
Each Rune it reaches moves one step:

| Direction | Affects | If the Rune is Exhausted | If the Rune is Active |
|---|---|---|---|
| `+` Orthogonal | Your Runes | Flips to Active | **Overflow:** Rift moves 1 toward you |
| `×` Diagonal | Opponent's Runes | **Shatter:** removed from the game, Rift moves 1 toward you | Flips to Exhausted |

A new Rune pulses even though it enters Exhausted. Pulses don't affect Cruxes,
and they don't chain: a Rune moved by a pulse does not fire a pulse of its own.

**Charging new Runes.** A new Rune becomes Active only when a later `+` reaches
it: your next placement beside it, an Aim, or a Rally. Your opponent usually
acts right after you inscribe, so a new Rune is exposed to a diagonal hit before
you can charge it.

**The Rift only moves toward the player taking their turn.** Every Overflow and
Shatter favors whoever caused it, so a Rift win can be checked the moment it
happens.

## Each Round

The lead player alternates: Light leads odd rounds, Dark leads even rounds. The
lead picks first and inscribes second.

1. **Roll** all 4 dice.
2. **Draft.** Take one die at a time: lead, other, lead, other.
3. **Inscribe.** Take one action at a time, each using one of your dice: other,
   lead, other, lead.
4. **End of round.** If the board is full or either supply is empty, the game
   ends (see Victory).

| Round | Draft | Inscribe |
|---|---|---|
| 1 (Light leads) | Light, Dark, Light, Dark | Dark, Light, Dark, Light |
| 2 (Dark leads) | Dark, Light, Dark, Light | Light, Dark, Light, Dark |

Each player gets two actions in a row once every two rounds, at a round
boundary, and never more than two.

### Actions

Each action uses one of your dice.

| Action | Dice | What happens |
|---|---|---|
| **Place** | 1 element die | Place an Exhausted Rune from your supply on an empty square in that element's row or column. It pulses. |
| **Aim** | 1 Light or Dark die | Move one Rune of the die's color one step. Your color: charge one of your Runes (`+` ladder). Opponent's color: drain one of theirs (`×` ladder). |
| **Rally** | Both your dice, same element | Every Exhausted Rune of yours in that element's row and column flips to Active. No Rift is gained. Rally takes both of your actions: do it on your first one and skip your second. |

**Override (Place only).** Before placing, you may Exhaust one of your Active
Runes anywhere on the board. You may then place on any empty square instead.

### Variant: Cut-and-Choose

Once players know the game, replace the draft: the lead splits the 4 dice into
two pairs, and the other player takes either pair. Inscribing is unchanged. This
stops a single game-winning die from being taken with first pick.

## Victory

There are two ways to win. Rift Break ends the game at once; Attrition decides
it when a round ends with a full board or an empty supply.

| Condition | Trigger | When it's checked |
|---|---|---|
| **Rift Break** | The Rift reaches 6 on your side | The moment it happens |
| **Attrition** | The board is full, or either player's supply is empty | End of round. Most Active Runes on the board wins. |

If Active Runes are tied, the player with the Rift on their side wins. If the
Rift is at 0, it's a draw.

## Clarifications

- **One die at a time:** resolve each die completely before using the next. For
  a Place: place the Rune, resolve its pulse, then check the Rift.
- **Cruxes only mark elements:** they block their square, pulses skip them, and
  nobody controls them.
- **A die with no legal use is skipped.**
- **A full element:** if an element's row and column are full, you can only
  Place with that die by using Override.
- **Shattered Runes are gone for good:** they leave the game and don't return to
  the supply.
- **Rally needs element dice:** two Light or two Dark dice are simply two Aims.
- **Rally must flip something:** you can only Rally when at least one of your
  Exhausted Runes is in that element's row or column. Otherwise it would be a
  way to pass.
- **Running out mid-round:** if your supply runs out, skip any Place you have
  left. The game ends at the end of the round, so both players always get the
  same number of turns.

## Open Decisions (playtest)

The draft uses the first option in each item until decided; the numbers are
starting points.

- [ ] **The second picker's last die.** With 4 dice picked one at a time, the
  second picker's last die is whatever is left. If that feels bad, roll 5 dice
  and set the last one aside.
- [ ] **Leading vs following.** The lead gets the 1st and 3rd picks but
  inscribes second. If leading is too strong, change the draft to lead, other,
  other, lead.
- [ ] **Immediate Shatters.** Every new Rune is exposed to the opponent's next
  inscription, and one diagonal hit shatters it. If Shatters swamp the game, let
  Runes enter Active again.
- [ ] **Rift threshold: 6.** Runes entering Exhausted means fewer Overflows but
  more Shatters. Tune it after a few games.
- [ ] **Game length.** With no Shatters, a full board ends the game after 3
  rounds. If games end too soon, end only when a supply runs out, or raise the
  supply above 8.
- [ ] **Layout: Pinwheel or random?** Without Crux control, any layout with one
  Crux per row and column is fair; random layouts add variety.
