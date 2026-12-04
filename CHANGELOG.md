# Changelog

What changed in AXIS, the 4×4 game (code-named Meridian while it was
designed, so older entries call it that), newest first: its rules (the engine
in `models/src/Axis/`), the board that plays them (`pwa/`) and the
online server. Each rules draft has a rulebook that explains it in full
(the last three are in [`docs/`](./docs); the earlier ones, with the engine
that played them, are at the git tags `v3.17-final`, `v3.18-final`,
`v3.19-final` and `v3.20-final`);
this file says what changed and what it means for play.

There are no releases yet, so entries are grouped by date. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Rules draft v3.21: A Rune each, in turn

Rules draft v3.21 ([rulebook](./docs/AXIS_Rulebook_v3.21.md)) replaces
v3.20 as the only rule set the engine plays. Two changes:

- **A Rune each:** each side starts with one Rune, Dark's opposite Light's
  through the centre, and no Atom. Every Atom on the board was built.
- **In turn:** the dice are still played straight off the roll, but the
  sides alternate, lead, other, lead, other, instead of lead, other, other,
  lead. Your first die may still go with a second; that is your two for the
  cycle, and the other side plays the rest. The draft (variant G) still
  picks lead, other, other, lead, a snake draft, then plays in turn.
- The dice option's off-the-roll setting is now called `roll` (it was
  `snake`, a name that belongs to the draft's pick).
- **Variant J · Horizon** (`horizon: on`): each cycle's four dice are rolled
  a cycle early and shown face up, so the next cycle's dice, and who will
  lead them, are known all through this one. A seed rolls the same dice
  either way; the Horizon only shows them sooner, and the last cycle shows
  none. In the app they wait on a low ledge past the tray (below it in
  portrait) over a line lit in the next lead's color; when the cycle ends
  they arc into the tray and the next four rise. The look-ahead bot
  searches through the cycle the Horizon shows.
- Saves from v3.20 move aside to `axis.playtests.before-v3.21` (and
  `axis.rulesets.before-v3.21`); the git tag `v3.20-final` plays them. The
  v3.18 rulebook leaves `docs/` (it is at the git tag `v3.18-final`).

### Rules draft v3.20: Spin, off the roll

Rules draft v3.20 ([rulebook](./docs/AXIS_Rulebook_v3.20.md)) replaces
v3.19 as the only rule set the engine plays. The dice change twice: a new
face, and no draft.

- **The Spin face** replaces one of the two Wilds (the faces are Fire,
  Water, Earth, Air, Wild and Spin). A Spin die on any piece of yours turns
  its quadrant (a 2×2 corner) a quarter turn clockwise, squares and pieces
  together, then your piece acts from where it lands by its tier, as a Grow
  would, without rising. A Spin with a second Spin or a Wild, both at once,
  turns it a half turn. A Spin never Nukes, and it can carry Atoms into an
  Atommate (theirs too; a line for both wins for the mover).
- **Straight off the roll:** no pick. The lead plays a die, the other side
  two in a row, the lead the last, each taking a die as they play it. Your
  first die of the cycle may go with a second (a Nuke, a double Spin); a
  lead who plays two at once is done for the cycle.
- **Pulls:** a Wild Pulls by your best element, 1 at the least; a Spin
  Pulls 1. An element's die is as before.
- **A Nuke gives less Force:** a Rune 0, a Spar 1, a Core 2, an Atom 2
  (and its broken step), down from 1, 2, 3 and 3. Every Nuke still goes
  nova, and your Atoms in the blast still pull. Off the roll, the cycle's
  lead can pair any two of four dice, so Nukes came far more often.
- **Cores rise:** a + ray that passes through your Core lifts it to an
  Atom, and still carries on past it (v3.19's variant B). Before, the Core
  passed the ray on and stayed a Core, so a Grow beside your Core couldn't
  make it an Atom, which felt wrong in play. Passing it on unchanged is no
  longer an option at all, and variant B is gone (the other variants keep
  their letters). Games saved under it may replay only part way.
- **Orbit is off:** the ring stands still, and turning it is now variant C.
  The variants are A · As drafted, C · Orbit, D · Quadrants, E · Force leads, F · Long, G · Draft first (the pick, then
  act, as in v3.19), H · Atom Nukes (only your Atoms can be Nuked) and
  I · Pull pieces (below). v3.19's rolled dice option is gone.
- **Variant I · Pull pieces**, to playtest a Force made only by Pulls: one
  die on your Rune, Spar or Core (on the die's element; a Wild or a Spin,
  any square) takes it off the board, and the Force moves 1, 2 or 3 by its
  tier. An Atom can't be Pulled, there are no Nukes, and a ray at your Atom
  pulls nothing. In the app the Pull becomes a square move like a Grow:
  choose Pull, then the piece. Or hold your piece a moment and it lifts:
  drag it to your Pull socket, beside your end of the Force track, which
  lights with what it gives. The piece flies into the socket, and the
  socket keeps a ghost of each piece your side Pulled this cycle, so both
  players see what was spent.
- **A move chooser:** a tapped square that offers more than one move (your
  piece's Grow, Spin or Pull) hangs a row of them over it, each saying what
  it gives ("Grow → Core · Fire", "Pull +3 · Spin"). The staged one is lit
  and makes the move; another stages that one instead.
- Games and rule sets saved under v3.19 move aside (to
  `axis.playtests.before-v3.20`), since its dice rolled other faces; from
  now on each save names its draft. v3.19 is at the git tag `v3.19-final`,
  and the v3.17 rulebook left `docs/`.
- In the app the Spin die wears a turning arrow in brass, the quadrant
  rotates on the board with its tiles and pieces, and a spent die shows ↻.
  Off the roll, the pool's dice are tapped directly (or as chips in the
  action bar), and the dice already played sit by their side as ghosts.
- The bot scripts count Spins, and the ladder's stats read a play off the
  roll as the pick.

### Rules draft v3.19: The tier ladder

Rules draft v3.19 ([rulebook](./docs/AXIS_Rulebook_v3.19.md)) replaces
v3.18 as the only rule set the engine plays. Every Grow now sends rays,
further as a piece rises:

- **The tier ladder:** Growing a Rune sends + rays (yours beside it rise);
  a Spar or a Core + and × rays (theirs on the diagonals drop); an Atom,
  which stays one, + and × rays that warp. The Atom's nova is gone; a Nuke
  still goes nova.
- **Conduct:** a ray that reaches your own Core or Atom passes through it
  to the next square, and on along a line of them. Their pieces never
  conduct. A + ray passing your Atom still pulls the Force 1.
- **Warp,** the word for passing through the board's edge, is now an
  Atom's alone: only an Atom's rays warp (and an Atom's Nuke), and only
  your Atoms count across an edge for a Seed. The option for wrapping rays
  is gone.
- **A Wild strikes like any die:** its Grow drops their pieces again.
- **Two new options for playtests:** a ray through your Core can lift it to
  an Atom as it passes (variant B · Cores rise), and the dice can be rolled
  to each side with no pick (variant G · Rolled). The variants are now A ·
  As drafted, B · Cores rise, C · Still, D · Quadrants, E · Force leads, F
  · Long and G · Rolled.
- Games saved under v3.18 no longer load; the app moves them aside, as it
  did for the drafts before. v3.18 is at the git tag `v3.18-final`, and the
  v3.16 rulebook left `docs/`.
- In the app, a ray that passes through your Cores and Atoms lights each
  one as it goes, and the preview draws it and makes those Atoms glow. An
  Atom's Grow is marked "✺ Warp".

### Rules draft v3.18: Power by tier

Rules draft v3.18 (its rulebook is at the git tag `v3.18-final`) is now the only
rule set the engine plays. It is v3.17 with a Grow that does more as its
piece rises:

- **Grow by tier:** a Rune just rises; a Spar rises and sends + rays; a
  Core rises and sends + and × rays; an Atom goes **nova**, lifting yours
  and dropping theirs on all eight squares around it, and stays. A Wild's
  Grow drops none of theirs.
- **Atoms pull:** a ray that would lift your piece but reaches your own Atom
  pulls the Force 1 toward you instead, once for each Atom.
- **No die on their pieces:** there is no Hack move; you strike only with
  your pieces' rays.
- **A Nuke of any piece of yours goes nova,** then the piece is gone, for
  its tier's Force: a Rune 1, a Spar 2, a Core 3, an Atom 3 and a broken
  step. The move guide draws it as the Seed's diagram turned outward.
- **Six options, everything else fixed.** The setup keeps how rays wrap
  round the edges (all waves, only an Atom's, or none), the board (random
  or quadrants), Orbit (the ring turns, or not), who leads (alternate, or
  the side the Force favours), Forcebreak and the cycle limit. The
  variants: A · As drafted, B · Atoms wrap, C · No wrap, D · Still, E ·
  Quadrants, F · Force leads, G · Long.
- **The old rules are cut** from the engine, the app and the server: the
  v3.14–v3.17 rule sets and the options only they used (the Hack and Warp
  moves, Swap, Fusion Seed, Storms, the drift, chipped pieces, two-die
  Pulls and more). Games saved under earlier drafts no longer load. All of
  it is at the git tag `v3.17-final`, and the rulebooks before v3.16 were
  removed from `docs/`.
- In the app, a nova's rays are gold, every way, in the preview and the
  animation; an Atom that will pull shows "↗ Pull", and its energy runs to
  the Force.

### Turn the view

- **The 3D view turns round the board.** Right-drag orbits it (across turns
  it round the board, up and down tilts it, from a low look across the
  table to nearly straight down); a double right-click puts it back. The
  top bar's **Turn** button turns it a quarter at a time, four presses
  bringing it round again; on a phone, where the bar has no room for it,
  two fingers on the table orbit the view. Every turn refits the framing,
  so the board, track and dice stay in view, and the Top view turns with it.

### Sanctum, a new look

- **Sanctum's finish:** the Force's two colours (gold for Light, violet for
  Dark) are inlaid as a flat enamel band along the plinth's top edge, the
  Force's light running along it, in place of the raised strands; and a
  spent die's ghost is dark glass with its mark painted on, so both read on
  white marble.
- **The temple's surroundings, in code:** ruins float round the platform on
  islands of marble over rock keels (colonnades under a broken lintel with
  gold-banded capitals and navy banners with gold stars swaying between the
  columns, freestanding arches, broken stumps and fallen drums), bobbing and
  turning very slowly; far behind Dark's side a range of pale peaks rises
  from the clouds, a gold path spiralling up to the summit the pillar of
  light leaves from. They sit at the sides of the usual view and come into
  their own as the view is turned. The obsidian monoliths, debris and tower
  stay in Celestial.
- Sanctum's lacquer is a little less mirror-like, its back lights dimmer and
  its bloom threshold higher, so low views no longer glare.
- The art direction lists what more ambitious upgrades would need in art:
  a painted panorama and reflection sky, a modelled ruins kit, banners,
  scanned materials, sculpted pieces and dice, effect flipbooks, interface
  art and sound, with formats, sizes and the order to do them in.
- **A third theme, Sanctum** (the top bar's theme button cycles Celestial,
  Sanctum and Abyss; `?theme=sanctum` opens it): a temple above the clouds,
  from a second concept (`docs/images/axis-3d-sanctum.webp`). Polished white
  marble baked in code (soft clouding, ragged blue-grey veins, a lacquer
  that catches the sky) with bright gold trim, under a cool sky light and a
  warm sun; pale cloud below and a blue sky in place of the void. The board
  sits in a deep navy well so its squares still lead, and they glow brighter
  here. The Force's helix stands on a raised marble plinth with a gold foot,
  its steps in navy lacquer so their numbers read. Two gold rings are inlaid
  in the floor round the board, the dice tray is navy with a gold compass,
  and the HUD is navy glass with gold hairlines and a serif wordmark.
- **Sharper and more solid in every theme:** the scene is multisampled again
  (rendering it off screen for the bloom had lost the antialiasing), and
  shadows have soft edges (three.js dropped the soft shadow type the world
  asked for). Sanctum adds ambient occlusion at desktop quality (contact
  shadows under dice and pieces; glows, clouds and rays are left out of it)
  and a navy vignette.
- A theme can now set its tone mapping, a reflected sky (polished stone and
  gold reflect it instead of a neutral studio), bloom threshold, ambient
  occlusion, vignette, the environment's palette and the helix's plinth.

### The Force track breaks

- **The board shows the broken step.** When an Atom Nuke breaks a step, the
  Nuke's energy runs on from the Force's marble to the end of that side's
  track; the last step tears away in a flash of magenta and breaks into
  stone shards, which fly out past the track's edge and float there for the
  rest of the game, turning slowly, the step's number still on one of them.
  The side's Sun or Moon glides in to the new last step, and the strands
  beyond it go dark. A game opened or reloaded shows its broken steps as
  they stand, without the animation.
- The Force label beside the track counts to each side's own Forcebreak
  ("6 to Forcebreak", or "Light 7, Dark 8 to Forcebreak" when even), and a
  previewed move says "wins" against the mover's own target.
- The last-move card names the break ("Breaks a Force step · wins at 7"),
  and the setup's broken-step and Wild Hack options list v3.17's choice
  first.
- A Nuke whose Force wins at once breaks no step (the game is over, and the
  Force stands on that step), and the Force stops at the end of the mover's
  side, its last step standing.

### The broken step, an option

- **An Atom Nuke breaks a Force step** (`nukeStep`): Nuking one of your
  Atoms breaks a step off your side of the Force track for good, so you win
  by Forcebreak a step sooner, never below 4. `plus`: the Atom still gives
  its 4 Force; `trade`: it gives 2. Other Nukes break nothing. The engine
  keeps each side's broken steps (event Force Step Broken), and the bot reads
  each side's own target.

### A lighter Wild, an option

- **A Wild's Hack** (`wildHack`): `full` (the default, as any die's),
  `no-rays` (it drops its target but sends no × rays) or `off` (a Wild
  Seeds, Grows and Pulls and still joins a Nuke's pair; only an element's
  die strikes, on its own squares). A test of a lighter Wild: Wilds are a
  third of the dice and are taken first most of the time.
- The bot ladder's `--stats` reports what each bot chose: its picks, what
  its Wild and elemental dice went to, Pulls, Nukes and the pairs it held,
  the tiers it Seeded, Grew and Hacked, and the most Atoms it held.

### v3.17: The ring turns

- **Orbit** is the rule: at the end of every cycle the outer ring of twelve
  squares turns one square clockwise like an orrery, each square carrying
  its element and its piece; the centre four stay. A piece keeps its
  element, and the board's pattern of elements turns. The turn can complete
  a line of four Atoms (Atommate), for one side or, rarely, both (a draw).
  On the board the ring's tiles slide round with their pieces.
- The option `orbit` has three settings: `ring` (v3.17), `pieces` (variant
  **K · Pieces orbit**: only the pieces move, onto the next squares'
  elements) and `off`. A setup saved when Orbit was on or off loads as
  pieces or off.
- **No drift:** the Force moves only by Pulls and Nukes.
- **A Wild's Hack sends no × rays** (`wildHack: 'no-rays'`): a Wild still
  reaches any square, but strikes its target alone. Variant **L · Wild
  rays** gives the rays back.
- **The broken step** (`nukeStep: 'plus'`): Nuking one of your Atoms also
  breaks the last step off your side of the Force track for good, so you
  win by Forcebreak a step sooner (never below 4). Nukes become a lasting
  investment, and Forcebreak and Atommate end about as many games. Variant
  **M · Whole track** keeps the track whole.
- **24 cycles** at most, then the most Atoms (16 before).
- New variants: **I · Drift** (v3.16's drift back) and **J · Still** (the
  ring doesn't turn). The [v3.17 rulebook](./docs/AXIS_Rulebook_v3.17.md) is
  the new source; v3.16 stays as a rule set to compare.
- The search bot never reads the next cycle's dice at the cycle's end, even
  when that roll comes up all alike and its picks are handed out at once.

### A random board by default

- **v3.16's default board is random:** each element's four squares are
  scattered over the board, a new board each game. The quadrants (an
  element to each) stay a setup choice, as they were the default before.
  The rule set is the same; only the default table changes, and a setup
  saved with quadrants keeps them.

### The move limit: free play or each once

- **Moves a cycle** (`moveLimit`) has two settings: **Free play** (any move
  with any die, the same twice if you like) and **Each once** (one Seed, one
  Grow, one Hack and one Pull a cycle, and one Warp with Warp on; variant
  **C · Controlled**). "One of them" (one Seed, Grow, Hack or Pull a cycle in
  all) is gone: it left the second die with nothing to do. A setup saved
  with it plays freely.
- The cycle limit goes up to 256, so a game can run until a Forcebreak or an
  Atommate ends it.

### Warp, a playtest option

- **Warp** (`warpSquares`, variants **G · Warp** and **H · Warp, not
  theirs**): one elemental die on a square of another element turns it to
  the die's element, whatever stands there; a Wild always matches, so it
  never Warps. H never Warps a square their piece stands on. No rays, no
  Force; once a cycle with variant C. An element can then hold more or
  fewer than four squares, which Pulls, Seeds, Grows and Hacks follow.
- On the board the squares a die can Warp are lit with a "↻ Water → Fire"
  chip; the square twists into its new element and its territory flares.
  The move is `warp-square` (command WarpSquare, event Square Warped), apart
  from v3.14's Warp, which moves an Atom.

### The side panel, and clicks

- **The side panel no longer jumps.** Pointing at a move grew the panel
  past its slot, a scrollbar appeared, the row slid away and the preview
  went, over and over. The panel now never scrolls (only a long list of
  squares scrolls inside itself), and a hover never changes its size.
- **Fewer words:** a row for each move (its guide, its name, and the
  squares it reaches or a Pull's Force), and under the chosen move its
  squares to pick from; and the dice in the pick. Each move's line moved to
  a Moves section at the top of the Rules screen, and the Force a hovered
  move would win shows on the board's own track only (its ghost marble and
  label).
- **The last move is by the log,** in words again: under the log's heading,
  who moved, what, and what it did ("Light hacks D4 with Water · Atom →
  Core · Hacks A1"), whoever's turn it is. In the open log a move's line
  opens to the same, the newest open; a click opens another.
- **A click makes its move;** a tap still stages it for a second tap. The
  top bar's Confirm clicks toggle asks for a second click again.

### v3.16: Seed receives, Grow radiates

Rules draft v3.16 (its rulebook is at the git tag `v3.17-final`), the default for
new games, adds a fifth action. v3.15 and v3.14 stay as rule sets to compare.

- **Seed:** a die on an empty square of its element (a Wild on any) makes a
  new piece there, its tier set by your pieces on the eight squares around
  it, any element, round the edges: none or one, a Rune; two, a Spar;
  three, a Core; four or more, an Atom. It draws energy in: no rays go out,
  the Force doesn't move, and the pieces around it stay as they are
  (`seed`).
- **Grow** takes only your own pieces now (a tier up, then + rays); an empty
  square is Seeded, never Grown.
- **Contested** (`seedCount: difference`, variant **F · Contested**): each
  of their pieces around a Seed takes one away from yours. Variant C holds
  Seed, Grow, Hack and Pull to once a cycle each.
- **Seed is the only word** for a new piece, in the code and the docs: the
  one-die move of v3.14 (and earlier) is its Seed, a Rune that waves, and a
  pair Seeds a Spar. The action is `seed` (and `seed-spar`), the event
  `Piece Seeded`, the commands `Seed` and `SeedSpar`, the options
  `seedOnElement` and `sparSeed`, and the sound `seed.wav`. Setups and
  playtests saved under the earlier names load and replay as before; a
  setup saved before v3.16 keeps v3.15's Grow on an empty square.
- **The preview:** pointing at a Seed's square shows each contributing
  piece's light running in to it with an arrow, the new piece ghosted there
  (an Atom too), and a chip naming it and its count ("✦ Core · 3 allies";
  contested, a crimson ray out to each of theirs and "3 allies − 1");
  the action button says "Seed Core". When it lands, the allies' light flows
  in and the piece forms of it. A spent die's ghost shows a pearl ◇.
- **Guide card:** Seed's card in the side panel draws the move as its
  energy drawn in: an arrow in each of the eight squares around, pointing to
  the new piece in the middle (also in
  [docs/images/seed.svg](./docs/images/seed.svg)).
  The Rules screen has a Seed topic, the log says "Light seeds a Core on B3
  with Fire (3 allies).", and the help, prompts and move summary speak
  v3.16.
- In 300 bot games v3.16 ends by Forcebreak two times in three, in about 13
  cycles (11 under v3.15), with 6% draws and Light–Dark 155–127. Half the
  Seeds make more than a Rune (Spar 27%, Core 19%, Atom 4%). Contested,
  three Seeds in four are Runes and 15% of games are draws. The simulation
  has `--rows v316` and a table of what the Seeds made.

### v3.15: Grow + and Hack ×

Rules draft v3.15 (rulebook), the default for
new games, cuts the game to four actions. v3.14 stays as a second rule set.

- **The square decides:** a die on an empty square or your piece **Grows**
  (a Rune, or a tier up; an Atom just sends its rays) and sends + rays; a die
  on their piece **Hacks** it a tier and sends × rays from its square.
  There is no Seed and no Warp.
- **Any die, any move:** Grow, Hack or Pull with each die, the same twice
  if you like. A Pull counts your pieces on the die's element, 4 at most.
- **Nuke** takes any piece of yours, for Force by its tier (a Rune 1 … an
  Atom 4), with no drain.
- **Rays reach only the eight squares around**, round the edges, and lift
  or drop any tier (`energy`, `rayReach: beside`, `waveReach: any`).
- **The playtest setup is the default:** Forcebreak at 8, a Pull by
  population (at most 4) with every die, no once-a-cycle limit, rays round
  the edges, quadrant regions. v3.15 was first drafted with Grow, Hack and
  Pull once a cycle each; that is now variant C · Controlled. The variants
  are A · Race, B · Readable (rays stay on the board), C · Controlled,
  D · Advantage (a Pull less theirs) and E · Long (Forcebreak at 9).
- **On the board:** a spent die's ghost in its rack shows what it did, a
  green + for a Grow, a red × for a Hack, a Nuke's burst; a Pulled die rests
  in the Pull dock as before. The player cards show the same marks, lit once
  made this cycle.
- **Guide cards:** each move in the side panel is drawn as what it does, its
  + or × on the 3×3 around its square (a Nuke's burst, a Pull's arrow), and
  the action bar's chips carry the same marks. The Rules screen's examples
  are v3.15's.
- In 300 bot games the default ends by Forcebreak four times in five, in
  about 11 cycles, with 3% draws and Light–Dark 155–137; a reply to a Hack
  never hits the hacker (59% under v3.14), and Nukes come about 3.5 a game
  (0.4). The first form drew 14% of its games. The simulation has
  `--rows playtest` and `--rows v315` sets, and a table of each game's moves,
  how often the Force changes hands and how early games end.
- The Spar's marks were still named for the Gem, so a die on a Spar found
  no mark color; they are the Spar's now.

### v3.14: the Force by Pulls and the board's drift

- **A Hack moves no Force** (`hackForce: 0`). A voided Rune's energy no
  longer flies to the Force unless a Hack really moved it (the animation
  did, even with Force per Hack off).
- **The board's drift** (`drift`): at the end of each cycle the Force moves
  1 toward the side with more Atoms (or, as options, by the difference in
  Atoms or in pieces). It can win by Forcebreak. On the board each of that
  side's Atoms sparks into the Force; the log and the move summary name it.
- **A Pull counts your pieces** on the die's element less theirs, with no
  cap but the board's (an element has four squares: `pullCap` 16). A Pull
  that counts tiers is an option (`pullTiers`).
- In 300 bot games: Forcebreak 51%, Atommate 30%, the most Atoms 19%, about
  12 cycles, with Forcebreak at 9. Light, leading cycle 1, wins 166–127: a
  random first lead shares that out.
- **The start:** an Atom and a Rune each, mirrored through the centre
  (`startRune`, `startAtoms: mirrored`). In 300 bot games it evens the
  first lead's edge (55% to 47%) and Light–Dark (142–148), with the same mix
  of wins and games about a cycle shorter.
- Variants: **B · Aggressive** is a Force for each Hack again; **E · Tiers**
  Pulls by tiers, at most 3, with no drift. The simulation has `--rows pull`,
  `population`, `fours` and `drift` sets.

### The words: one syllable, four letters

Every core action renamed, in the rules and in the code, in the
v3.14 rulebook's table: **PICK** (was
Draft), **GROW** (Evolve), **HACK** (Attack: a piece down a tier),
**VOID** (a Rune hacked, gone), **CHIP** (Crack), **WAVE** (Pulse), with
SEED, HEAL, WARP, NUKE, PULL and PASS as they were; the Gem is the
**Spar** everywhere, its code name too.

- The engine's names follow: the actions (`grow`, `hack`, `pick`,
  `seed-spar`), events (Piece Grown, Piece Hacked, Piece Chipped, Wave
  Fired, Die Picked), options (`hackForce`, `dieHack`, `waveReach`,
  `wrapWaves`, `pickOrder`, `sparSeed`, `chips`…), the server's
  commands (Pick, Grow, Hack, SeedSpar) and the app's marks, colors and
  views.
- Setups and playtests saved under the old names still load.

### Rules draft v3.14: Warp and Nuke

The rules the engine plays, in the v3.14 rulebook:
v3.13 with the Atom's moves made simple. It is the only rule set now: the
presets v3.10 to v3.13 are at the git tag `axis-presets-v3.10-v3.13`, and
their rulebooks stay in `docs/`.

- **Warp:** one die of its element (or a Wild) moves your Atom to an empty
  square beside it, round the edges, and it waves where it lands (an
  `Atom Warped` event, then its wave). It replaces Shift (and its swap),
  the Atom Pulse, and the old Warp that sacrificed an Atom for Force.
- **Nuke:** a pair of the Atom's element (two of it, it and a Wild, or two
  Wilds): 1 Force and 1 more for each of your pieces beside it, and a blast
  along its diagonals for no Force.
- **No options for the Atom's moves** (`nuke*`, `warp*`, `shift*`,
  `atomPulse` are gone); the variants are re-lettered A to E.
- **One test suite** (`rules.spec.ts`) for the rules as they are, with the
  event-sourcing, replay and whole-game checks of the old suites.
- **The most even draft yet** in 300 bot games: 144–146, 3% draws,
  Forcebreak 48%, Atommate 24%, the most Atoms 28%; about 3 Warps a game.
- On the board: Warp's two taps (your Atom, then where it goes), its glide
  (out past an edge and in from the other when it wraps) and wave; every
  piece lights its cell as the Spar did, the Atom without its metal ring;
  and a bigger Core.

### Rules draft v3.13: Four Tiers

The new default rules, in the v3.13 rulebook:
v3.12 with four tiers and no cracks. v3.12, v3.11 and v3.10 are still presets.

- **Four tiers:** Rune, Spar, Core, Atom. The Gem is now the Spar (a floating
  octahedron on the board), and the Core is new: a glowing heart in a turning
  wire icosahedron. Evolve and + rays lift a piece one tier; Attacks and ×
  rays knock it down one, and a Rune knocked down is gone (`tiers`).
- **No cracks:** every hit knocks a piece down a tier at once, and nothing
  heals (`cracks`). The corrupted look stays for presets with cracks.
- **The supply is gone from the game**, in every preset: no option, no count
  on the player cards, no coin stacks by the racks, and no "a supply ran
  out" ending (v3.11 and v3.10 played with 9 Runes each; that is in git
  history). Seeds are limited only by the dice and the empty squares.
- **× rays reach the pulser's tier or lower** (`pulseReach: equal`): a
  Rune's × hits only Runes, an Atom's everything.
- **+ rays still lift any of your pieces** (`plusReach`). Lifting only lower
  tiers was the first proposal; the bots drew half their games with it.
- **The most even draft yet** in 300 bot games: 148–140, 4% draws, Forcebreak
  42%, Atommate 27%, the most Atoms 31% (`simulate.cjs --rows tiers`).
  Nukes nearly vanish with four tiers, which playtests should watch.
- On the board: the Core and the Spar's new cut, their climbs and falls,
  "Spar" wherever "Gem" was, Cores and Spars on the player cards, the setup's
  Tiers group, and the codex's examples rewritten for four tiers.

### Rules draft v3.12: Nuke, Pulse and Shift

The new default rules, in the v3.12 rulebook:
v3.11 with the Nuke instead of Warp, Atom Pulse, Shift, and Forcebreak at 9.
v3.11 (Warp) and v3.10 are still presets.

- **Playtest rebalance:** the Nuke takes a pair of the Atom's element again,
  a Wild standing in for either die (`nukeDice: doubles`, `nukeWild` on),
  and **Pulse** is new: one die of its element (or a Wild) on your healthy
  Atom fires its pulse, and the Atom stays (`atomPulse`; a Pulse command on
  the server). Pulse is violet on the board.
- **No supply:** Seeds never run out (`supply: 0`; v3.11 and v3.10 keep 9).
  The coin stacks and the Supply count are gone from the table.
- **A Wild Pulls a flat 1** (`wildPull`): elementals are the strong Pull
  where you hold territory, Wilds mildly good anywhere.
- **The draft skips picks with no choice:** once every die left in the pool
  shows the same face, they are dealt out in draft order (four of a kind
  skips the draft). Older playtests still replay.
- **On the board:** the turn order (the draft's picks, then the act's) in the
  top bar; each side's Pull dock at its own end of a slightly shorter Force
  track, where a Pulled die rests for the cycle; dice square in their
  sockets; the helix's steps widening toward each Forcebreak, with glow pads
  under the numbers; a Nuke's "☢ +N" badges only while aiming a Nuke (the
  magenta glow stays); cracked pieces drawn as corrupted signal (a broken,
  glitching lattice, static and pixel shards) instead of a badge.
- **The simulation** has a `--rows pulse` set comparing the rebalance with
  the one-die Nuke, and counts Atom Pulses.

- **The Nuke, rebalanced:** one die of the Atom's element (or a Wild) now
  Nukes it, and the pieces it drains are left whole. A study of five ways to
  pay for a Nuke (doubles, any two dice, one die, one die or doubles for the
  blast, and no cracks), 300 bot games each, found only one die without cracks
  reaching about half a Nuke a game, two thirds of them midgame, and a +3 Nuke
  close to even with keeping the Atom. Every way is a setup option ("Nuke
  dice", "Drained pieces crack").
- **Shift:** an element and a Wild (or two Wilds) move your healthy piece one
  square, beside it and never round the edges, onto an empty square. No
  pulse, no Force; territory follows, and it can complete an Atommate.
  Options: two Wilds only or any pair; swapping with your piece beside it.
  On the board: the pieces that can move light up, then their destinations;
  the preview ghosts the piece and names the territory it changes; it glides
  with a cyan trail.
- **The bot** now weighs every Atom's formation, scaled by how often the dice
  for a Nuke come, and the simulation reports Nuke chances, conversion,
  finishers, draft denials and what the bot did instead
  (`simulate.cjs --rows nuke`).

- **Nuke:** two identical elemental dice (no Wilds) sacrifice your healthy
  Atom on their element for 1 Force, and 1 more for each healthy piece of
  yours beside it, which cracks (5 at most). The Atom's × rays blast the
  enemy as it goes: healthy Gems and Runes break, an Atom cracks, cracked
  pieces break, and none of it moves the Force. It never heals or grows
  anything. Pulse channels energy; Nuke consumes it.
- **Options:** Nuke on or off, formation or flat strength (3), drained pieces
  crack, the blast, the blast through your Atoms, a Wild standing in. Variant
  D is now "no Nuke and no Warp", and I · Flat Nuke is new.
- **On the board:** with matching dice chosen, each Atom a Nuke could take
  shows its Force ("☢ +4"); pointing at one previews the drained pieces, the
  blast's cracks and Breaks and the Force; the button reads "Nuke +4". The
  Nuke is the biggest animation in the game, scaled by its Force: energy torn
  from the drained pieces, the Atom imploding, a beat of stillness, a magenta
  shockwave down the diagonals, a restrained camera shake, and the surge into
  the Force.
- **Bots** weigh formations around their Atoms, the opponent's Nuke threats,
  and doubles (and denying them) in the draft.
- **Forcebreak at 9,** a prime: between 8 and 10 in the bot results.
- **Bot results** (300 games a row): Nukes are rare, by design, about once in
  a hundred games, because doubles rarely meet a healthy Atom on their
  element (0.4 times a game). Without Warp and at 9, Forcebreak decides 29%
  of games (63% in v3.11), Atommate 50% and the most Atoms 21%, and the sides
  are the most even yet (137 to 143).

### Rules draft v3.11: Formation & Dominion

The new default rules, explained in full in the
v3.11 rulebook. v3.10 is still a preset, so
its games replay and the two can be compared.

- **One crack system.** Every piece is healthy or cracked. A hit cracks a
  healthy piece; any hit on a cracked piece breaks it a tier down, and it stays
  cracked. A higher tier's pulse breaks a healthy lower piece at once. A crack
  moves no Force; every Break moves it 1, as before.
- **Pulses reach every tier.** A Seeded Rune's × rays crack enemy pieces, Atoms
  too, and break cracked ones. Enemy Atoms are no longer walls.
- **Only + rays heal.** A die can't Evolve your cracked Rune or Gem; a + ray
  heals it instead of evolving it, and healing never pulses. A cracked Atom
  stops a ray instead of passing it on. A die on your cracked Atom still Warps it.
- **Every piece starts as a Rune.** Gem Seed with a pair is an option, off.
- **Pull counts territory:** one die moves the Force by your pieces on its
  element less theirs, once a cycle; a Wild uses your best element. Nothing
  when that's 0 or less. No more Pull with both dice.
- **The lead alternates** every cycle, whatever the Force.
- **Only the cycle limit ends a game early,** at 16 cycles (12 to 99). A full
  board, an empty supply or a deadlock don't anymore.
- **No Discard:** a player whose dice have no move is passed over for that
  action, and keeps the dice for later in the cycle.
- **Strike and Toughness are gone.**
- **Options for everything in question:** how a die hits, how far × rays
  reach, whether broken pieces stay cracked, whether + rays heal first,
  whether cracked Atoms pass rays, which Breaks move the Force, the Pull's
  count, cap, dice and frequency, Warping any piece, a trailing-side lead, and
  Atommate with healthy Atoms only. The setup dialog draws every option from
  one list (`rule-options.ts`), shows each only where it matters, and offers
  v3.11's playtest variants, A to H, in one tap.
- **On the board:** cracked pieces show a lightning badge over a glowing
  fracture; heals flash and clear it; a territory Pull flares the element's
  squares; the context button and the prompt say how far a die would Pull
  (a Wild: which element) or why it can't. Playtest records count cracks,
  heals, passes and the Force from Pulls.
- **Bot results** (300 games a row, `models/scripts/simulate.cjs`): Atommate
  wins 26% of games (9% in v3.10) and draws fall from 29 to 16 of 300, but the
  Force still comes mostly from Breaks (about 21 steps a game, against 5 from
  Pulls and 5 from Warps). Without combat Force (variant H) Pulls and Warps
  carry the race and the sides are the most even.

### Code: each list written once

- **Moves:** `MOVES` (`commands.ts`) is the one list of moves: each command's
  name, the action it makes and the fields it carries. Everything else derives
  from it: a move's name on the wire, reading a move back (no more per-move
  `switch`), and which commands players may send. The compiler checks that
  every action has a command and every command its class.
- **Who may send what:** game commands come in two groups, `PLAYER_COMMANDS`
  (the moves) and `SERVER_COMMANDS` (`StartGame`). So do table commands:
  `RecordGame` is the server's; the other six are players', and the server
  fills each one in as the asking player from one table (`TABLE_PARAMS`).
  Anything else is refused, and the compiler checks every command has a group.
- **On screen:** one `MOVE_UI` entry per move holds its name, short name,
  button verb, icon, mark, prompt and help line (they were seven tables in
  five files), and one `MARKS` entry per mark holds its color, preview chip,
  codex badge and result (four tables in four files). The die-use verbs
  ("evolves", "strikes from") come from the engine's log instead of three
  copies.
- **The Dealer and its Arbiter:** the Dealer runs the table and knows no
  rules; it consults the game's Arbiter (what `GameModule` was). AXIS's,
  `AXIS_ARBITER` with `StartGame` and the move commands, moved from
  `Axis/online.ts` to `Dealer/AxisArbiter.ts`, so `Axis/` is the engine alone
  and `Dealer/` is the hosting. The Dealer's `module` is its `arbiter`.

### Code: axis-models as ES modules

- `axis-models` builds twice: CommonJS for Node (the server, the tests) and ES
  modules for the PWA's bundler (`dist/esm`, picked through the `module`
  export condition), and it says it has no side effects.
- The `Axis` namespace is now the engine alone; the Dealer's side of the game
  (`AXIS_ARBITER`, the move commands) is exported next to the Dealer. So the
  bundler keeps only the engine, and the browser no longer loads
  `@moscoso/models`, nor the whole of RxJS's CommonJS build with it.
- The game page went from 312 to 275 kB gzipped; the first load is 121 kB.

### Code: one command per move

- Online, every kind of move is a command of its own: `Draft`, `Seed`,
  `SeedGem`, `Evolve`, `Attack`, `Strike`, `Warp` and `Pull` (with
  `StartGame` for the deal). Before, one `Act` command carried them all in
  its params, so the Dealer, the wire and the logs only ever saw "Act".
- A move travels as `{ name: 'Seed', params: { dieId, target } }`. The
  server reads only the move's own fields and takes the player from their
  seat; a move with missing or mistyped fields is refused before it reaches
  the game.
- The engine still decides every move: each command checks the turn and hands
  the action to the engine, which validates it and gives its events.
- `commands.ts` names the commands and converts them to and from the engine's
  actions, with nothing else imported, for clients and the server alike.

### Dependencies

- **No more Realtime Database at startup.** Nothing used it (profiles live in
  Firestore). The first load went from 238 to 209 kB gzipped.
- **No more @angular/fire.** It has no release for Angular 22 yet and held
  Firebase back at 12. The sign-in and profile services call the Firebase SDK
  directly now (`core/firebase/firebase.ts`), which also lets Firebase load
  only when it's needed later. Firebase is on 13.
- **Every package updated:** Angular 21.2.26, socket.io 4.8.4, Express 5.3,
  ESLint and the rest within their ranges, and new majors for concurrently
  (10) and jsdom (31).
- Known advisories went from 76 to 23, none critical. In production code from
  23 to 4, all one Firestore advisory about its gRPC library, which only runs
  in Node and is not in the browser bundle.
- Firestore 13 is larger and brings a regular expression engine (re2js), so
  the first load is now 265 kB gzipped until Firebase loads lazily.
- npm is on 11 (npm 10.7 could no longer work out this dependency tree, an npm
  bug with vitest's optional peers).
- **Node 26 and the new majors:** Node 26.13 (the LTS) and npm 12; Angular,
  Material and the CDK 22.3; NgRx 22; TypeScript 6.0 in the PWA too; vitest 5;
  Node's types 26. Known advisories went from 23 to 9; the 4 in production
  code are still the Firestore one.
- Angular 22's migrations: the root component is OnPush like the rest, and
  the HttpClient provider is gone (nothing used it). The first load is 118 kB
  gzipped.
- npm 12 runs no install scripts unless they're allowed; nothing here needs
  one, since the native pieces come prebuilt.
- npm now puts the PWA's Angular packages in `pwa/node_modules`, so
  `angular.json` names its three stylesheets by package instead of by a path
  into the root `node_modules`.
- **Not yet:** mocha stays on 11 until ts-mocha supports 12. TypeScript 7 (the
  new native compiler) is out, but Angular 22 supports only 6.0, and models
  and server stay on 6.0 with it for now.

### The name: AXIS

- **Meridian was a code name; the game is AXIS.** The board says AXIS alone,
  and so do invites, the rules and the docs.
- The board lives at `/play`. Old addresses (`/meridian-3d`, `/meridian`)
  redirect there, invite links included.
- Your settings, saved rule sets, playtest records and online identity move
  to their new storage keys the first time the page loads, so nothing is lost.
- In the code: the engine is `Axis` (`models/src/Axis/`, imported as
  `import { Axis } from 'axis-models'`), its events are `GameEvent`s, its
  commands `StartGame` and the moves, and its Arbiter `AXIS_ARBITER`. The PWA's game
  lives in `pwa/src/app/game/` (`GameController`, the `play/` page,
  `dialogs/`, `codex/`), and online play's game kind and standing room are
  `axis`. Older rulebook drafts, dated changelog entries and the git tag
  `meridian-all-presets` keep the old name.

### Playing online

- **Online play.** Choose **Online** in the New game screen and **Create
  table**: the game server opens a table with your rules and gives you a link
  (or its four-letter code) to send. Whoever opens it takes the free seat, and
  the game starts. **Play the server bot** fills the seat with the bot
  instead. Run the game server (`npm run develop:server`) next to the PWA;
  the dev server forwards the game connection, so an ngrok tunnel to it lets a
  phone play online too.
- No account needed: each browser keeps a secret, and the server makes your
  player id from it. You can only move for your own seat, and only seated
  players can clear the table or start a new game.
- Both screens play the server's events through the same engine as local play,
  so moves animate the same way. Undo is off online.
- Each player's card and the action bar show who plays which side (You, Bot,
  or the other player's name).
- The game server keeps the dice seed to itself: clients could have worked out
  every future roll from it.
- Sides follow the players' choices: one player asking for a side now gets it
  (before, only opposite choices were honoured).
- How it works: [docs/online.md](docs/online.md), which
  replaces the old event-sourcing plan.

### Code

- **world.ts is split.** The event playback (`event-player.ts`), the ray
  geometry, the supply stack and the shared types have files of their own;
  `world.ts` went from 1,768 lines to about 1,030. The playback reaches the
  world only through an explicit `Stage`.
- The controller's playtest records (finished games, saved rule sets, their
  export) moved to `PlaytestRecords`.
- One storage helper (`storage.ts`) replaces three, and one square
  index (`cellKey`) replaces five copies of `row * 4 + col`.
- Rule facts come from the engine: help texts take hit counts from
  `toughness`, and the move summary and the 3D rays count the Atoms a ray
  passes through with the engine's `atomsPassed`.
- Dead code is gone (unused controller values, a material, a bloom field, a
  text helper, unused imports), and so are names from older drafts
  (`RIFT_X` is `FORCE_X`; Crystal, Place and Pass in comments).
- The production build has no warnings: `axis-models` is a known CommonJS
  dependency. Lint allows double quotes where they avoid escapes.

### Removed: the v18 game

- **The earlier AXIS game is gone:** v18, dice and chains on a 6×6 board. Its
  last commit is tagged `v18-final`; check that tag out to see or run it.
  - models: its engine (Board, Chain, Game, Glyph, Selectors and its bots),
    the v16 to v18 rulebooks and its AI roadmap.
  - server: the `blackhole` room and its bots. Rooms host the 4×4 game only.
  - pwa: the `/game` page, its client store and its socket service. The home
    page is now the 3D board.
- The table and the dealer stay: they host the game online. A table's options
  are now the game's rules, and a hosted game is dealt with them (it always
  got the defaults before).
- Sign-in and profiles stay, for server games.

### Fixes

- The target list (choose a move, then its squares) showed no result for an
  Evolve or an Attack, and called every Strike "Gem → Rune". It now says what
  each does, "Crack 1 of 2" included under Toughness, and so do move titles.
- The dev server accepts ngrok's domains, so a phone can open it through a
  tunnel.

### Rules playtest: Strike

- **A new setup option, Strike (off by default).** One die on your own Atom
  (on its square's element, or a Wild) makes it Strike: the Atom fires its
  four × rays, as an Atom's pulse, and stays. No + ray fires.
- **Every piece can now attack again and again.** Runes and Gems already
  attack whenever they Evolve, with a stronger pulse. Without Strike an Atom
  attacks only once, as it forms.
- A Strike is open only when one of its rays would hit. Each hit moves the
  Force, like any attack.
- On the board, tapping your Atom Strikes; Warp stays in the move list
  beside it. The button counts the hits ("Strike B1 · 1 hit · +1 Force").
- **Bots (300 games each).** Under Toughness they Strike 2.7 times a game.
  Wins stay even (145 to 137, 18 draws), games last 7.7 cycles instead of
  7.1, and fewer Atoms survive to the end (3.9 against 4.5). Under Tiers an
  Atom's × rays can't reach Atoms, and bots Strike only 0.1 times a game.

### Looks: the helix Force track

- **A new shape for the Force track**, now the default: a double helix
  pinched into an hourglass.
  - Two strands of light rise from under Dark's Moon, swell apart round
    Dark's lobe, and cross under the 0 step, one passing just over the
    other. They swell round Light's lobe and meet again under Light's Sun.
  - The strands are violet in Dark's half and gold in Light's.
  - The strands carry the Force's light from 0 to the marble, in the leading
    side's color, flowing toward the marble. A previewed move adds its
    stretch as a dashed line in the mover's color.
- **A stair of steps runs between the strands,** one per value from 8 to 0
  to 8.
  - Each step is as wide as the helix there, with a glowing edge and its
    number: violet on Dark's side, gold on Light's, white at 0. The 0 step
    sits in a gold ring at the crossing.
  - Each step stands a little higher toward its crown, and the marble rides
    on them, climbing toward a Forcebreak.
- **The board makes room:** the track sits a little further left, so the
  camera frames slightly wider.
- **The old channel track is still there.** Switch with Track style in the
  debug panel (\`), which also tunes the helix's width and how steeply its
  steps rise.

### Rules playtest: Toughness

- **A new setup option, Damage: Tiers or Toughness.** Tiers is v3.10 and
  stays the default. Toughness is a rule to playtest.
- **Under Toughness, pieces take several hits.** A Rune breaks on 1 hit, a
  Gem drops a tier after 2, and an Atom after 3. A hit that falls short
  cracks the piece, and rising a tier clears its cracks.
  - A die hits for 1. "A die hits for 2" is a setup option.
  - A pulse hits for 1, plus 1 for each tier it stands above its target, so
    a higher tier still drops a lower one at once.
  - A pulse's × rays reach any enemy piece: equal and higher tiers get
    cracked, Atoms included.
  - A hit drops a piece at most one tier.
  - Every hit moves the Force 1, a crack included. Moving it on knock-downs
    only made every bot game a draw of nothing but Pulls.
- **On the board,** a cracked piece shows a health badge over it: one
  segment per hit its tier takes, cracked ones with a lightning bolt. The
  badge keeps its size on screen and also appears on any Gem or Atom you
  point at. Glowing fractures spread in its square.
- **Elsewhere,** previews mark cracks ("× Crack"), and the action button and
  move summary say "Crack 1 of 2".
- **Bot playtests** (300 games): Toughness had the most board play of
  anything tested. Rune Seeds more than doubled, pulses knocked down about 11
  pieces a game, fewer dice went to Pulls (4.5 against 10.9), and games
  ran 7.1 cycles against 8.9, with a win mix close to v3.10's. Dice
  Attacks nearly disappeared. With dice hitting for 2 they came back, but
  draws rose from 12 to 55. Two other versions were tested and dropped:
  cracks only from pulses, and pieces that stay whole until they break.

### Playing: dice that go where they are spent

- **The draft points at your rack.** Pointing at, picking or dragging a die
  in the draft now lights the rack it would go to: the empty sockets pulse,
  and a ghost of that die waits in the socket it would take. The squares it
  could play are only a faint hint, since it goes to the rack first.
- **A spent die goes into its move.** The die flies from its rack, or from
  wherever a drag let it go, and is absorbed:
  - a Seed's die (or pair) turns into the Rune or Gem on its square, and
    the supply gives up one piece in place;
  - an Evolve's or an Attack's die sinks into the piece;
  - a Warp's die into the Atom, and a Pull's dice into the Force's marble.
- **Its ghost stays.** A spent die leaves a ghost cube in its socket, in its
  element's color, so you can see what each side has spent this cycle.
- **The end of a cycle** draws the ghosts down into the racks, which flare
  as they take them in, ready for the next draft.
- **Dragging to Pull.** While you drag a die that can Pull, the Force track
  shows a faint outline in your color. Held over the track, the outline
  firms up, the ghost marble shows where the Force would go, and the prompt
  says what letting go does ("Let go to Pull +2 Force with both Wild dice").
- **No label over the ghost marble.** A Force preview no longer floats
  "+1 FORCE / TAKES THE LEAD" over the ghost marble, where it hid the
  marble. The status label beside the track already says it.
- **Fix: a Gem dragged to the middle of the board Pulled instead.** With two
  dice chosen, letting one go on B3, C2 or the board's centre made a double
  Pull. The drop counted as "on the Force track" because the track's hidden
  preview marble waits at the board's centre until its first preview. Only
  visible parts of the track, in front of the board, count now.

### Looks: the Abyss theme

- **A second look for the 3D table.** The new theme button in the top bar
  switches between Celestial (the floating stone platform in space) and
  Abyss, an observation deck in a deep-sea station. The choice is
  remembered; `?theme=abyss` in the address opens it directly. Switching
  mid-game rebuilds the scene around the same position.
- **The station.** The table stands on a plated steel console with a cyan
  line around its top and an amber running light beneath. A narrow deck
  rings it, then a glass floor framed by struts. Sunlight from far above
  ripples across the console and the deck as moving caustics.
  - On the deck: an open jellyfish tank, a glass dome of glowing coral and
    a sonar table with a turning sweep.
- **The abyss below the glass.** The camera looks down at the table, so the
  deep is what it sees past the deck.
  - A sunken city: lit towers ringed with saucer decks, spires and domes on
    the sea floor, with cyan and amber windows. Its lights fade more slowly
    than its walls, so they glimmer through the haze.
  - Shafts of sunlight, schools of fish, a manta gliding under the glass, a
    whale far below, jellyfish, bubbles and drifting specks.
  - The city glows brighter as the match nears its end. Big moments send a
    surge through the station's lights and the city's rims.
- **The board and HUD follow.** The board's frame and the Force track turn
  to brushed hull steel with cyan trim; the Force track's channel glows like
  a lit glass tube. The HUD turns to teal glass with cyan edges and amber
  accents.
- **The screenshot tool** takes `--theme abyss`.

### Playing: the action button

- **One place to commit.** A large action button on the right of the screen
  holds whatever you are about to do. It sits about halfway down, between
  the side panel and the log, and stays in the same place all game.
  - It names the move with its main consequence: "SEED RUNE · B3 · Air",
    "ATTACK · C2 · +1 Force", "WARP · A4 · +3 Force", "PULL · +2 Force ·
    both dice", "DRAFT DIE · Water".
  - Its numbers come from the engine's preview of the move.
  - A move that wins says "CLAIM VICTORY · Forcebreak" in gold.
  - With nothing chosen it reads "SELECT A MOVE", dimmed. On the other
    side's turn it reads "DARK'S TURN · Opponent acting…".
- **It feels like a mechanism.** The housing is obsidian in a beveled gold
  trim.
  - When a move is ready, its inner edge and a slow crystalline energy light
    in the move's color: the element for a Seed or a draft.
  - Pointing at it builds the energy; pressing it sinks it.
  - Committing releases a ring of light and plays a new activation sound
    (`commit.wav`), brighter for a winning move.
  - Fast mode, mute and reduced motion are respected.
- **Commit with the button, Enter, or a second tap on the square;** all
  three play the same release. Esc, or "Cancel" under the button, puts the
  move down. A double click commits once. Pointing at moves never commits
  them.
- **The bar and side panel say less.** The bar's Confirm button is gone:
  the bar keeps the moves and the Pull. The side panel no longer repeats
  the locked-in move's name.
- **On a phone** the button sits in the action bar, at a compact size, while
  a move is locked in, with × beside it.
- **Debug panel.** The \` panel now has two tabs: the Force track, and the
  action button.
  - The action button tab has its height on screen, nudge, width, height,
    glow, type size, animation length and accent colors.
  - It also has a sample state (ready, victory, idle, waiting) to tune
    without playing to it.
- Fixed: pointing at a pool die in the draft could throw an error in the
  console, from the die's Pulls (they have no square).

### Rules (v3.10)

The v3.10 rulebook has the full rules and bot
results.

- **A Pull counts dice, not faces.** Every die pulls the Force 1, a Wild
  included (it pulled 2 in v3.9). Wilds are two faces of every die, so they
  no longer pull further than any other die. The option **Force per Pull with
  a Wild** (`wildPullForce`) is gone.
- **Pull with both dice at once** for 2, in one action, like a Gem: it uses
  your whole hand. The two dice don't have to match.
- **Watch the balance.** In 300 bot games:
  - Forcebreak ends 67% of games, down from 77%, and the most Atoms 25%, up
    from 13%.
  - Light and Dark are even (140 to 139), with 21 draws.
  - The bots pull 10.9 dice a game, mostly with both at once.
  - With no Force per knock-down, every game stalls into a draw: both bots
    Pull with both dice every turn.
- The log reads "Light pulls +2 with Fire and Air." Saved setups drop the
  Wild option. Saved games' Pulls are read as one-die Pulls, but they replay
  under the new rule, so a Wild Pull moves the Force 1.

### Playing (v3.10)

- **Choose both dice to Pull with both.**
  - Tapping your other die now always adds it, whatever the two show; tap a
    die again to let it go.
  - With both chosen, the context button reads "Pull +2 · Fire + Water", and
    matching dice can still Seed a Gem.
  - Dropping either of the two chosen dice on the Force track Pulls with
    both.
- With no die chosen, the Pull button offers one die, keeping a Wild in hand.
- The setup dialog has the v3.10 preset and no longer has the Wild's Pull
  stepper.
- Rules by example has a Pull with both, and shows a Wild pulling 1 like any
  die.

### Playing: the Force track

The Force track is rebuilt as an instrument: a glowing marble in an obsidian
channel. No rule changed. Evidence: `pwa/screenshots/evidence/force-track/`.

- **Every value has its place.**
  - A seat on the channel's floor and a number on the housing mark each
    value the Force can take: 17 for a Force target of 8, set from the game's
    options.
  - 0 is a bright ring with a diamond. Each end has its side's color and
    glyph.
  - Light's Sun stands at the near end and Dark's Moon at the far end.
- **The marble** is glass with swirling energy round a bright core. It is
  silver-white while the Force is even, warm ivory and amber when it favors
  Light, and violet when it favors Dark. It grows stronger near either end.
- **The channel shows who leads.**
  - It lights from 0 to the marble in the leading side's color, with motes
    running toward the marble.
  - It gets brighter as the marble nears a Forcebreak, and the leading
    side's emblem glows.
- **A status label beside the track** reads, for example, "Light +2 · Leads
  next cycle · 6 to Forcebreak". On a phone it sits above the track's far
  end.
- **Moves you can feel.**
  - The square that moved the Force flares and sends a streak to the marble.
  - The marble speeds up, ticks over each notch, overshoots a little and
    settles with a chime. Several knock-downs from one pulse play as one
    move.
  - Crossing 0 flashes white.
  - A side taking the lead sends a wave to its rack and shows "Light seizes
    the Force".
  - A Forcebreak blazes at its end.
  - Fast mode, undo and reduced motion work as before.
- **A ghost marble in previews.** Pointing at a move that moves the Force
  shows a ghost marble where it would land, chevrons along the way and a
  "+1 FORCE" tag. The tag says "TAKES THE LEAD" or "FORCEBREAK" when the move
  would do that, and the status label adds the same line.
- **New sounds:** a glass tick per notch, a deep chime on landing, a chord
  that shifts when the lead changes, and a crescendo for a Forcebreak.
  `force-move.wav` is now a rising glass resonance.
- **A debug panel for the track.** Press ` (or open `/meridian-3d?debug`).
  - It has sliders for the marble, channel, glow, particles, timing, easing,
    label and colors.
  - Buttons play a move of one, a move of two, crossing 0, taking the lead
    and a victory. They play on the track alone and never touch the game.
  - The panel can reset, export and import its settings, and keeps them in
    `localStorage`.

### Rules (v3.9)

The v3.9 rulebook has the full rules and bot
results. Every die is now a choice between the board and the Force.

- **Pull replaces Pass.** Instead of playing a die on the board, you can spend
  it to pull the Force toward you: 1, or 2 with a Wild. It is one action, like
  any other, so the order of play stays lead, other, lead, other. You no
  longer spend your whole hand at once, and nobody passes by themselves: a
  player holding a die can always Pull. The options are **Force per Pull**
  (`pullForce`, 1) and **Force per Pull with a Wild** (`wildPullForce`, 2).
- **Warp takes one die and pulls 3.** A die on one of your Atoms, on its
  square's element or a Wild, sacrifices it for 3 Force. It used to take a
  pair and pull 2. Only a Gem still takes a pair. **Force per Warp**
  (`warpForce`) sets it, and 0 turns Warp off.
- **Pulses wrap round the edges.** A ray leaving one side of the board comes
  back in at the other, so every square has eight neighbours.
  - A ray goes three squares at most, and conducts through your Atoms across
    an edge too.
  - Two rays can meet on one square, and a piece changes at most once per
    pulse.
  - Atommate does not wrap: it is still the board's ten straight lines.
  - **Pulses wrap round the edges** (`wrapPulses`) turns it off.
- **Watch the balance.** In 300 bot games:
  - Forcebreak ends 77% of games, up from 63%. Atommate rises from 4% to 10%,
    and games are a cycle shorter (8.3 cycles).
  - Without wrapping, Atommate falls back to 3%.
  - With no Force per knock-down, Forcebreak drops to 41%, and Atommate rises
    to 34%.
- The log reads "Light pulls +2 with Wild." and "Light warps the Atom at C3
  with Water."
- A setup saved under v3.8 loads without its Pass options, and its Warp of 2
  becomes v3.9's 3.

### Playing (v3.9)

- **The Pull button.** With nothing locked in, the context button offers
  "Pull +1 · Earth": your chosen die, or else an element die, keeping the
  Wild for the board. Choose the Wild first to Pull +2 with it. Pointing at
  the button previews the Force. A click locks it in, and a second click
  makes it.
- **Pull on the Force track.** A tap on the Force track locks in the Pull,
  and a second tap makes it. A die dragged from your rack onto the track
  pulls with that die.
- **Warp on your Atom's square.** A single die now marks your Atom's square
  for a Warp, like any other one-die move.
- **Wrapped rays are drawn round the edge.** In previews and when a pulse
  fires, a ray that wraps leaves one edge and comes back in at the opposite
  one.
- **The setup dialog** has the v3.9 preset, steppers for Force per Pull, per
  Pull with a Wild and per Warp, and a switch for wrapping pulses.
- **Rules by example** gains four examples: a pulse that wraps, a one-die
  Warp, a Pull and a Pull with a Wild.
- Wherever the bar or side panel said Pass, it now says Pull.

### Code

- **The engine speaks the rulebook's words.** A square holds one `piece` with
  a tier (`rune`, `gem` or `atom`) instead of a Rune that was Active or
  Exhausted plus a separate Crystal. The Rift, rounds, inscribing, regions,
  Alignment and Transmute are now the Force, cycles, acting, elements, Atommate
  and Warp in every type, option and event.
- **Fewer events and moves to read.** Every climb is one `Piece Evolved` and
  every knock-down one `Piece Attacked`, each carrying its tiers, in place of
  five events. The moves are `seed`, `seed-gem`, `evolve`, `attack`,
  `warp` and `pass` (`pull` since v3.9).
- **No rule changed.** 360 seeded games (bots and random play, three sets of
  options) play out identically before and after, event by event.
- **Saved data is carried over.** Playtests, rule sets and the last setup
  saved in the browser under the old names are converted when they load.
  Exported CSV columns have new names: `cycles`, `atomsLight`, `atomsDark`,
  `force`, the counts (`runeEvolvesByDie`, `gemEvolvesByDie`,
  `gemEvolvesByRay`, `gemAttacksByDie`, `runeBreaksByDie`,
  `runeBreaksByRay`, `atomAttacks`) and the options.
- **Sound files are named for what they play.** `seed.wav`, `evolve.wav`,
  `atom.wav`, `attack.wav`, `break.wav`, `warp.wav`, `force-gain.wav`,
  `force-move.wav` and `cycle-start.wav` replace `rune-place`, `charge`,
  `overflow`, `exhaust`, `shatter`, `crux-charge`, `rift-push`,
  `rift-move` and `round-start`.

### Rules (v3.8)

- **Pass on any turn.** Instead of a move, you may spend every die you hold
  for 1 Force each. It is on by default. The setup option **Pass on any turn**
  switches back to Passing only with no move at all, which still happens by
  itself.
- **Watch the balance.** In 300 bot games, bots Pass about 8.5 times a game
  and build far less: 2.8 Rune Seeds a game instead of 7.3. Atommate drops
  from 21% of games to 4%, and Forcebreak rises from 49% to 63%. The
  v3.8 rulebook has the full table and ideas
  for toning it down.
- The log tells a chosen Pass ("Light passes 2 dice") from one made with no
  move ("has no move and passes").
- **The rulebook now says how far a ray reaches:** one square, or the first
  square past your own Atoms, and an empty square stops it. It used to read
  as if a ray ran on to the first piece it met. The engine has always played
  it this way, so no rule changed.

### Playing

- **Rules by example.** "How to play" now lists each rule with a **Show**
  button. It plays the rule on a small board: the position, the move, and
  what changed. The examples are the engine's own (`examples.ts`) and are
  checked by its tests, so the rules shown are the rules played. If your setup
  changes a rule, the list says so.
- **How to play and New game use the whole window on a desktop.**
  - How to play is a sheet across the window. The rules flow into two or
    three columns, and the example board stays beside them. In a short
    window the list scrolls on its own, and the example and Close stay in
    view.
  - New game puts its options in cards, up to three across: Rule set,
    Players, Winning and ending, Moving the Force, Pieces and pulses, Lead
    and Table. Start stays in view.
  - On a phone both still scroll as one column. The options keep their new
    groups there, and a control too wide for its row drops below its label.
- **Start and Rematch are cut stones.** The Start button in New game is big
  and sits in the middle of the dialog, with Playtests at the left and
  Cancel at the right. Rematch, after a game, is the same stone.
  - It is dark glass cut like a Gem, long and pointed at both ends, in a gold
    hairline with a lit line inside it. A light runs along that line.
  - Pointing at it lengthens and sharpens the stone, lights it from below and
    spreads its letters. Pressing it pulls the stone in and flashes it.
  - On a phone, and in the small result dialog, it takes a row to itself
    with the other buttons beneath. With reduced motion it stays still.
- **Moves by name first.** The bar shows a chip for each move open now:
  Evolve, Attack, Rune, Gem and Warp. Each chip shows how many squares it can
  reach. Pointing at a chip lights its squares and previews its first target,
  as pointing at a square does: the ghost piece, the pulse, the Force's ghost
  marble and the dice it would spend. Choosing it narrows the board to its
  squares. A move with a single target is lined up at once.
- **Every move waits for a confirm**, with a mouse or a finger.
  - Pointing at a target previews it, and clicking or tapping it locks the
    preview in.
  - A second click on the same target, or the context button, makes the move.
  - Esc steps back one stage: the locked move, then the chosen move, then the
    dice. Enter confirms.
- **The context button.** With nothing locked in it offers the Pass and its
  Force ("Pass · +2 Force"); pointing at it previews the Force move. With a
  move locked in it confirms it, in that move's color, with an × beside it to
  cancel.
- **More than one move on a square.** A click picks the likeliest move: an
  Evolve or Attack before a Seed, a Rune before a Gem, and an element die
  before the Wild. The side panel offers the others, such as "Seed a Gem with
  the Wild and Fire dice".
- **The side panel** lists your moves with a line on each. Once you choose a
  move, it lists that move's squares with the dice each would spend.
- **Dice toggle.** Each tap turns a die on or off, so you can always get back
  to no dice. Tapping your other die makes a pair when the two pair, and
  replaces the first die otherwise. A lone die is no longer picked for you.
- **A pair glows like a single die.** Each lit die rises over its own sigil.
  The dice that a previewed move would spend light up too.
- **Phones keep one row of controls.** While you choose, the bar shows icon
  chips and Pass. Once a move is locked in, it shows only × and Confirm. The
  other moves on a square aren't listed on phones; cancel, then choose a die
  or a chip first.
- **The draft is an offering.** Once the throw settles, the dice rise in the
  tray one by one, line up, and tip their faces toward you. As dice are
  drafted, the rest close up, and the tray glows while dice are on offer.
- **A pool die shows what it opens.** Pointing at a die in the tray or its
  chip lights its element's squares and marks every move it would open for
  you, counting pairs with the die you already hold. The side panel says the
  same for each die, for you and for the other side ("Fire. You: Attack 1 ·
  Rune 3. Dark: Rune 3"), since taking a die also keeps it from them.
- **Drafting waits for a confirm too.** A tap picks a die and lights its
  squares; a second tap, or the context button, drafts it.
- **Drag dice.** Drag a pool die out of the tray to draft it: while you
  drag, your rack lights up with its empty sockets outlined, brighter with
  the die held over it. When acting,
  drag a die from your rack onto a lit square to make that square's move: the
  board shows the die's moves and previews the square under it, and letting
  go makes the move. Drag half of a chosen pair to play the pair. Let go
  anywhere else and the die goes back.
- **Light is pearl-silver.** Light's pieces, supply coins, Atom sockets,
  dice rack, end of the Force track and HUD color move from cream and gold to
  a warm pearl-silver, and the sun keeps a warm-white heart. Light no longer
  blends with Air's yellow squares or the gold trim, which now belongs to
  neither side. Evidence: `pwa/screenshots/evidence/light-silver/`.
- **A quiet board until you choose.** With nothing chosen, the board marks
  only the square you point at or lock in, not nearly every square. Choosing a
  move or a die, or pointing at a chip, lights its squares as before, and
  every square still previews and plays.
- **Phone chips carry their count as a badge**, so five move chips and Pass
  share one row.
### Fixed

- **The phone bar no longer covers Light's card** when all five moves are
  open. Evidence: `pwa/screenshots/evidence/quick-wins/`.
- **The side panel counts squares, as the chips do.** A move two dice can make
  on one square counts once ("Attack · 2", not 3).
- **A Gem Seed previews its Gem.** Locking in (or pointing at) a Gem Seed now
  ghosts the Gem on its square, as a Rune Seed ghosts its Rune. Before, the
  square only lit up. Evidence: `pwa/screenshots/evidence/gem-ghost/` (made by
  the screenshot tool, below).

### Tools

- **Screenshots for UI review.** `npm run shots` shoots the board in every
  state worth checking, from real seeded games, at desktop and phone sizes
  and in both views. `npm run shots:view` serves a gallery of them at
  http://localhost:4420, with run-to-run comparison and notes that copy out
  as Markdown.
- **Before-and-after evidence.** `--evidence <name> --before` and `--after`
  keep a change's shots side by side, with close-ups of the square the move is
  on. See [pwa/tools/screenshots/README.md](./pwa/tools/screenshots/README.md).

## 2026-11-27: one board, v3.8 only, Warp back

### Rules

- Only v3.8 is played. The older drafts (v2.0 regions and the Axis, v3.5 to
  v3.7) are gone from the engine and the setup, and the git tag
  `meridian-all-presets` keeps them.
- **Warp is back.** A pair sacrifices your own Atom on the pair's element
  square (two Wilds: any Atom) for 2 Force. The setup's **Force per Warp**
  sets the amount, and 0 turns Warp off.

### Playing

- **Top view.** The top bar's **Top / 3D** button eases the camera to a flat,
  straight-down view of the board, and the choice is kept.
- The 2D page is gone: `/meridian` opens the 3D board. Without WebGL the page
  says so; there is no 2D fallback.
- The setup offers only v3.8's options. Old saved setups and playtest records
  still load, without the options that no longer exist, and replays use
  today's rules.

## 2026-11-27: rules draft v3.8

- **The tiers.** Every piece pulses: + Evolves your pieces, × Attacks enemy
  pieces of a lower tier only.
- **Seeding and dice.** One die Seeds a Rune and a pair Seeds a Gem; Atoms come
  only by Evolving. A die on your own piece Evolves it, and a die on an enemy
  piece knocks it down a tier.
- **The element rule.** Dice play only on their element's squares; a Wild plays
  anywhere.
- **The Force** (the Rift, renamed) moves only by Attacks, and by a Pass: a
  player with no move at all spends every die held for 1 Force each.
- **Wins:** Forcebreak, Atommate (four Atoms in a line), or the most Atoms.

## 2026-11-26 to 2026-11-27: earlier drafts

- **v3.6 and v3.7:** the tier ladder, with Rune, Gem and Atom pieces.
- **v3.5:** Crystals and the Rift.
- **v2.0:** regions and the Axis.
- **The 3D board:** rebuilt with stones, dice, tray, racks, territories, a
  celestial setting and a new HUD.
