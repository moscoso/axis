# AXIS — Rulebook (v19: Meridian 4×4)

*Four elements • Charge and shatter • One Rift*
**2 Players | 10–15 Minutes (not yet playtested)**

> **v19 is a design draft for playtesting.** The online game in `server/` and
> `pwa/` still runs [v18](./AXIS_Rulebook_v18.md). v19 has its own rules engine
> in `models/src/Meridian/` and a local playtest page at `/meridian-3d` in the
> PWA (with a top view; `/meridian` redirects there). This file matches Meridian rules draft **v1.3**;
> the previous draft was v1.2.
> The engine now plays only **[v3.10](./AXIS_Rulebook_v3.10.md)** (the tiers: + evolves, × attacks a lower tier, and pulses wrap round the edges; attacks, Warps and Pulls move the Force, a Pull 1 for each die). Earlier drafts, this one included, are in git history (tag `meridian-all-presets`): [v3.9 (a Wild pulled 2)](./AXIS_Rulebook_v3.9.md), [v3.8 (Pass)](./AXIS_Rulebook_v3.8.md), [v3.7](./AXIS_Rulebook_v3.7.md), [v3.6](./AXIS_Rulebook_v3.6.md), [v3.5 (Crystals and the Rift)](./AXIS_Rulebook_v3.5.md) and [v2.0 (regions and the Axis)](./AXIS_Rules_v2.0.md).

---

## Overview

Meridian is a two-player abstract strategy game on a 4×4 board. Players draft
shared dice to place Runes. Each placement charges your own Runes orthogonally
(`+`) and wears down enemy Runes diagonally (`×`). Each result feeds one front:

| Front | Fed by | Instant win | At the end |
|---|---|---|---|
| **Rift** | Shatters, and Light/Dark dice pushed onto it | Reach 6 on your side | 1 point per step on your side |
| **Cruxes** | Overflow, along the line it came from | Hold 3 of 4 (Crux Lock) | 2 points per Crux held; held Cruxes also make their element wild |
| **Board** | Active Runes | — | 1 point per Active Rune |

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
| End of game | Rift Break, or higher score on a full board | Rift Break, Crux Lock, or the higher score when the board fills or a supply runs out |

## Components

| Component | Count | Notes |
|---|---|---|
| Board | 1 | 4×4 grid, 16 squares |
| Crux tiles | 4 | Fire, Water, Earth, Air. Each blocks its square and sets the element of its row and column. |
| Crux dials | 4 | One per Crux: a marker on a 5-step track (Dark 2, 1, 0, 1, 2 Light) |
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
3. Put the Rift marker and every Crux dial on 0.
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

**Active and Exhausted.** Runes enter the board Active. A hit exhausts them;
Exhausted Runes still block their square, but they don't score, and the next
diagonal hit shatters them. So a lone Rune takes two hits to kill, and its owner
gets a turn in between to answer.

**The Pulse.** When you place a Rune, it pulses into the 8 squares around it.
Each Rune it reaches moves one step:

| Direction | Affects | If the Rune is Exhausted | If the Rune is Active |
|---|---|---|---|
| `+` Orthogonal | Your Runes | Flips to Active | **Overflow** into a Crux (below) |
| `×` Diagonal | Opponent's Runes | **Shatter:** removed from the game, Rift moves 1 toward you | Flips to Exhausted |

Pulses don't affect Cruxes, and they don't chain: a Rune moved by a pulse does
not fire a pulse of its own.

**Overflow feeds a Crux.** A `+` that reaches an Active Rune keeps going in the
direction it travelled: along that Rune's row into the row's Crux, or along its
column into the column's Crux. That Crux's dial turns one step toward you, up
to 2 on your side.

**Holding a Crux.** A Crux is yours while its dial is on your side, and neutral
at 0. Your opponent's Overflows into the same Crux turn it back. While you hold
a Crux, dice of its element are wild for you: you may place them on any empty
square.

**The Rift.** The Rift only moves toward the player taking their turn: a
Shatter moves it 1 toward whoever shattered, and so does a push (see Actions).
So a Rift win can be checked the moment it happens.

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
| **Place** | 1 element die | Place an Active Rune from your supply on an empty square in that element's row or column (anywhere, if you hold that element's Crux). It pulses. |
| **Aim** | 1 Light or Dark die | Your color: charge one of your Exhausted Runes to Active. Opponent's color: drain one of their Runes (`×` ladder: Active → Exhausted, Exhausted → Shatter). |
| **Push** | 1 die of your own color | Move the Rift 1 toward you instead of Aiming. |
| **Rally** | Both your dice, same element | Every Exhausted Rune of yours in that element's row and column flips to Active. Rally takes both of your actions: do it on your first one and skip your second. |

**Override (Place only).** Before placing, you may Exhaust one of your Active
Runes anywhere on the board. You may then place on any empty square instead.

### Variant: Cut-and-Choose

Once players know the game, replace the draft: the lead splits the 4 dice into
two pairs, and the other player takes either pair. Inscribing is unchanged. This
stops a single game-winning die from being taken with first pick.

## Victory

There are three ways to win.

| Condition | Trigger | When it's checked |
|---|---|---|
| **Rift Break** | The Rift reaches 6 on your side | The moment it happens |
| **Crux Lock** | You hold 3 of the 4 Cruxes | Right after your opponent finishes an action, so a new hold always gets one answer |
| **Attrition** | The board is full, or either player's supply is empty | End of round. Higher score wins. |

**Score** = Active Runes + 2 per Crux held + 1 per Rift step on your side. Equal
scores are a draw.

## Clarifications

- **One die at a time:** resolve each die completely before using the next. For
  a Place: place the Rune, resolve its pulse, then check the Rift.
- **Overflow has a direction:** it follows the line the `+` travelled. A Rune
  charged from beside it (same row) feeds the row's Crux; from above or below
  (same column), the column's Crux.
- **Aim never overflows:** charging needs a direction, so your own color can
  only charge an Exhausted Rune. To spend it off the board, Push.
- **A full dial stays full:** an Overflow into a Crux already at 2 for you does
  nothing more.
- **Crux Lock needs an answer first:** if you take your third Crux, you win only
  if you still hold three after your opponent's next action.
- **A die with no legal use is skipped.**
- **A full element:** if an element's row and column are full and you don't
  hold its Crux, you can only Place with that die by using Override.
- **Shattered Runes are gone for good:** they leave the game and don't return to
  the supply.
- **Rally needs element dice:** two Light or two Dark dice are simply two
  separate actions.
- **Rally must flip something:** you can only Rally when at least one of your
  Exhausted Runes is in that element's row or column. Otherwise it would be a
  way to pass.
- **Running out mid-round:** if your supply runs out, skip any Place you have
  left. The game ends at the end of the round, so both players always get the
  same number of turns.

## Changes from v1.2

| Area | v1.2 | v1.3 |
|---|---|---|
| New Runes | Enter Exhausted | Enter Active (no instant shatter ping-pong) |
| Overflow | Moves the Rift | Feeds the Crux of the line it travelled |
| Cruxes | Only mark elements | Dials; a held Crux makes its element wild |
| Light/Dark dice | Aim only | Aim, or push the Rift with your own color |
| Victory | Rift Break, Attrition by Active Runes | Rift Break, Crux Lock, Attrition by score |

## Open Decisions (playtest)

Each item uses the first option until decided; the setup screen exposes all of
them. Bot numbers below are from greedy bots (300 games per variant), so they
hint at problems rather than prove them.

- [ ] **The Rift is nearly dead.** Bots end only ~0.3% of v1.3 games by Rift
  Break (5% even at a target of 4): Shatters fell from ~10 to ~4 per game, and
  both sides' pushes cancel out. Options: Shatters move the Rift 2, pushes from
  either color, or a lower target.
- [ ] **Light's edge.** Bots win ~56% as Light (round 1 lead) and ~36% as Dark
  in v1.3, under both draft orders. Crux Lock may reward the first lead.
  Options: Dark starts with the Rift at 1, or Dark leads round 1's draft.
- [ ] **Crux Lock pace.** It ends about a third of bot games. Watch whether it
  feels earned or sudden; a 3-step dial is the brake.
- [ ] **Light/Dark push: own color or either?** Own color by default.
- [ ] **The second picker's last die.** With 4 dice picked one at a time, the
  second picker's last die is whatever is left. If that feels bad, roll 5 dice
  and set the last one aside.
- [ ] **Leading vs following.** The lead gets the 1st and 3rd picks but
  inscribes second. If leading is too strong, change the draft to lead, other,
  other, lead.
- [ ] **Layout: Pinwheel or random?** Any layout with one Crux per row and
  column gives each element 6 squares; random layouts add variety.
