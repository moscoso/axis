# AXIS — Rules draft v2.0 (Regions and the Axis)

*Four regions • Resonance • Four lanes on the Axis*
**2 Players | 10–15 Minutes (bot-tested, not yet playtested by people)**

> v2.0 is a preset (`PRESETS['v2.0']` in `models/src/Meridian/types.ts`) on the
> `/meridian` and `/meridian-3d` setup screens. The current draft and default is
> [v3.5, Crystals and the Rift](./AXIS_Rulebook_v3.5.md). The earlier drafts, v1.3 and v1.2, are described
> in [the v19 rulebook](./AXIS_Rulebook_v19.md) and stay available as presets.

---

## Overview

Two players, Light and Dark, draft shared dice to place Runes on a 4×4 board.
Every square belongs to one of four elements: Fire, Water, Earth or Air. A Rune
placed on its own element's square **resonates**: it enters Active and its pulse
can shatter.

Beside the board is **the Axis**: one lane per element, running from Dark's end
to Light's end with a marker that starts on the axis line in the middle.
Whatever happens in an element's region moves that element's lane. Push a lane
to your end and you claim that element. **Claim two elements and you win.**

## Components

- A 4×4 board in four regions of four squares, one per element
- The Axis: four lanes (one per element), 3 steps each way from the axis line
- 8 Runes per player, two-sided: Active and Exhausted
- 4 dice, each with faces Fire, Water, Earth, Air, Light and Dark

## Setup

1. Lay out the regions. Each element always gets four squares:
   - **Quadrants:** each element takes one 2×2 corner, in a shuffled order.
   - **Pinwheel:** each element takes an L-shaped arm with one square in the
     centre, in a shuffled order; the arms turn clockwise or counterclockwise.
   - **Random:** each element's four squares are dealt anywhere, scattered or
     clumped.

   In Quadrants and Pinwheel the centre 2×2 holds one square of every element.
2. Put all four lane markers on the axis line.
3. Light leads round 1. The lead alternates every round.

## A round

1. **Roll** all 4 dice.
2. **Draft** one die at a time:
   - *Alternate* (default): lead, other, lead, other. Then act in the opposite
     order: other, lead, other, lead.
   - *Snake*: lead, other, other, lead. Then whoever picked first also acts
     first: lead, other, lead, other.
3. **Act** with one die at a time in that order. A die with no legal use is
   skipped.
4. **End of round:** if the board is full or either supply is empty, the game
   ends by Attrition. Otherwise the other player leads the next round.

## Element dice: placing and Resonance

Place one of your Runes on **any empty square**.

- On a square of the die's own element the Rune **resonates**: it enters
  **Active**, and its pulse can shatter.
- Anywhere else it enters **Exhausted**, and its pulse cannot shatter.

Then the new Rune pulses into the 8 squares around it:

| Direction | Hits | Effect |
|---|---|---|
| `+` orthogonal | your Runes | Exhausted → Active. An Active Rune **overflows** instead. |
| `×` diagonal | enemy Runes | Active → Exhausted. Exhausted → **Shatter** (removed), only if the new Rune resonated. |

**Rally:** if you hold two dice of the same element, you can spend both to turn
every Exhausted Rune of yours in that element's region Active. Rally never
overflows.

## The Axis

- **Overflow:** when your charge reaches one of your already Active Runes, that
  square's element moves 1 toward you.
- **Shatter:** when you shatter a Rune, that square's element moves 1 toward you.
- **Light / Dark dice** don't place Runes. Each moves any unclaimed lane 1 step
  toward the die's own color, whoever uses it. Your own color pushes the lane
  you need; your opponent's color still helps them, but you choose the lane.
  You can't spend it on a claimed lane.
- **Claiming:** a lane that reaches your end (3 steps) is yours. It locks there
  and nothing moves it again.

## Winning

- **Dominion:** claim 2 elements and you win at once, even when the second claim
  comes from your opponent's die.
- **Attrition:** when the board is full or a supply runs out at the end of a
  round, the side with more lanes leaning its way (claims included) wins. If
  that ties, the total lean across all lanes decides; then Active Runes; then
  it's a draw.

## What changed from v1.3

| v1.3 | v2.0 |
|---|---|
| Each element owns a row and a column; 4 Crux squares hold nothing | Each square is one element; all 16 squares are playable |
| Element dice place only in their element's lines (or anywhere with Override) | Element dice place anywhere; Resonance decides Active or Exhausted |
| Runes enter Active (a rules option) | Resonant Runes enter Active, others Exhausted |
| Any pulse can shatter | Only a resonant Rune shatters |
| Overflow feeds the Crux of the line the charge travelled | Overflow moves the lane of the square it happens on |
| Shatters move the Rift; win at Rift 6 | Shatters move a lane; the Rift is gone |
| Crux Lock: hold 3 Cruxes after the opponent acts | Dominion: claim 2 elements |
| Light/Dark dice Aim at a Rune anywhere, or push the Rift | Light/Dark dice move a lane toward their own color |
| Override, wild Crux dice, points scoring | Removed |
| Snake draft acted in the reverse order | Snake draft: whoever picks first acts first |

## Bot data

200 games per row between the engine's one-move-deep bots (`chooseBotAction`),
default options except where noted:

| Layout | Dominion | Attrition | Light / Dark / draw | Rounds | Placements that resonate | Shatters per game | Light/Dark dice per game (other color) |
|---|---|---|---|---|---|---|---|
| Quadrants | 104 | 96 | 103 / 95 / 2 | 5.1 | 64% | 2.1 | 6.2 (2.0) |
| Pinwheel | 113 | 87 | 94 / 101 / 5 | 5.1 | 65% | 2.2 | 6.2 (1.9) |
| Random | 88 | 112 | 104 / 95 / 1 | 5.2 | 64% | 2.2 | 6.4 (2.0) |
| Pinwheel, snake draft | 96 | 104 | 91 / 107 / 2 | 5.2 | 67% | 2.4 | 6.3 (2.0) |

The sides are even, where v1.3 favored Light (168 to 107), and games end about
half by Dominion and half by Attrition. These are bot games: they show the rules
work and are roughly balanced, not that they are fun.

## Open questions for playtesting

- **Lane length** (3) and **claims to win** (2) are setup options. Do claims come
  too fast, or does Attrition decide too many games?
- **Random regions** can scatter an element across the board. Is that
  interesting, or does it make Resonance too hard to plan for?
- **Alternate or snake draft?** Bots see no difference; people may.
- **Taking the other color:** is choosing the least harmful lane a satisfying
  decision, or does it feel like a wasted die?
