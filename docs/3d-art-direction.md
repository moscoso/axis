# AXIS 3D — Art Direction

The target look for the 3D board (`/play`, code in
`pwa/src/app/game/play/`). The concept image is
[images/axis-3d-target.webp](./images/axis-3d-target.webp). Treat it as the
mood and composition to aim for, not a spec. Where it shows something the game
doesn't have (an "End turn" button, for example), the game's rules win.

## Ground rules

- **Presentation only.** Don't invent or change rules. The engine
  (`models/src/Axis/`) and `GameController` stay the only authority.
  The scene animates the engine's events and then snaps to the engine's state.
- **Keep everything that works:** the 2D page, Fast, Sound, Undo, the bot,
  both rule maps (v2.0 regions and the v1.x lines map with Rift and Cruxes),
  touch input, reduced motion and the quality fallback for slow GPUs.
- **Reuse.** Shared materials, geometry and animation helpers; instancing for
  repeated geometry; no per-frame allocations in `tick` or render loops.
- **Readable first.** All 16 squares, every Rune's owner and state, and every
  lane position must read at a glance. Brightness signals importance: don't
  make everything glow.

## Identity: Celestial Minimalism

Ancient cosmic technology with elegant futuristic geometry: a sacred contest
played on an artifact of a lost civilization.

- Monumental architecture
- Obsidian stone and brushed metal
- Restrained golden light against deep navy and violet atmosphere
- Physical, tactile pieces
- Elemental energy, used sparingly
- Clean, deliberate composition

Avoid generic cyberpunk, heavy neon outlines, flat untextured surfaces and
visual noise.

## A second theme: Sanctum

A brighter look to set beside Celestial, from a second concept,
[images/axis-3d-sanctum.webp](./images/axis-3d-sanctum.webp): a celestial
temple above the clouds. The same composition, at daybreak instead of in the
void. Its HUD shows older rules (gems, supply, Attack, Warp): take the look,
not the content.

Take from it:

- **Light:** high-key and cool, a blue-white sky light with a warm gold key;
  pale haze instead of a black void.
- **Materials:** white marble with soft blue-grey veins, polished (not
  brushed) gold trim, ivory and gold dice.
- **Board:** the squares as lit glass, saturated, with crisp bright rims, set
  in a deep navy well so they still read against the bright marble.
- **Force track:** a raised marble plinth with gold edges; the helix stands
  on it.
- **Setting:** a sea of clouds below the platform, ruined colonnades and
  arches, banners with gold stars, a distant mountain sending up a pillar of
  light, stone arcs across a starry sky.
- **Interface:** navy glass panels with fine gold borders, a classical serif
  wordmark.

The board must still win: brightness goes to the squares, the pieces and the
Force; the marble and the setting stay calm and slightly hazed. Check every
step at phone size.

## Environment

A celestial megastructure suspended in a cosmic void, replacing the hex
background:

- floating obsidian monoliths at varied distances and scales
- two massive orbital rings around the platform, with segmented golden
  emissive engravings
- a distant monumental structure emitting a vertical energy beam
- deep violet and indigo clouds
- floating debris and fine particles
- fog separating foreground from background

Build it from procedural geometry, instancing, shaders and layered textures.
It should move slowly and feel enormous, mysterious and alive without pulling
attention from play.

### Composition: five layers, back to front

1. **Sky and distant clouds:** a deep navy-to-violet gradient with nebula
   clouds, darker toward the bottom.
2. **Floating monoliths:** tall, narrow, beveled obsidian slabs with angled
   tops, flanking the board left and right at different depths and heights.
   None sits directly behind the board.
3. **Energy monument:** one tall obsidian tower centred behind the opponent's
   (Dark's, far) side, with a vertical golden beam running up its face and a
   soft warm halo behind it. It is the only warm light source in the
   background.
4. **Orbital rings:** large gold-and-metal rings around the platform, seen as
   wide ellipses. They pass behind the board at the top and below or in front
   of the platform at the bottom, with a dashed line of golden engraving
   segments along each ring.
5. **Board and platform:** the board on a thick dark stone platform in the
   foreground, clearly the focal point.

A second concept for the background showed:

- a monumental spire, part of a city-like structure, directly behind the board
  with the golden beam rising from it
- gold-trimmed ring arcs sweeping past on both sides
- jagged floating obsidian rocks in the mid-ground
- violet cloud banks below and behind

Its board still used the old rows and columns, so take only the setting from
it.

### Building blocks

| Part | Approach |
|---|---|
| Sky | Generated panoramic texture on a large sphere (or a skybox) |
| Monoliths | Randomized extruded polygons with bevels |
| Stone | PBR materials with roughness (and normal) variation |
| Rings | Ring or torus geometry and extruded arcs, metallic materials |
| Engravings | Emissive textures or segmented geometry |
| Beam | Additive transparent meshes with an animated shader |
| Fog | `FogExp2` plus transparent cloud sprites |
| Glow | Bloom, on emissive surfaces only |
| Debris | `InstancedMesh` with slow procedural drift |
| Light | Warm directional key with cool ambient fill |

None of these parts is hard on its own. The hard part is composing them with
good proportions, lighting and restraint, so favor composition and lighting
over geometric complexity. Make the parts modular and configurable.

### Alive, but slow

- The orbital rings rotate slowly, in opposite directions.
- Monoliths drift and turn gently.
- The golden engravings pulse with energy now and then.
- Clouds pass slowly beneath the platform.
- Small particles drift up into the void.
- The monument grows brighter as the match nears its end.
- Major scoring events (a claim, a shatter, the win) send energy out into the
  surrounding machinery.

Keep ambient motion extremely slow: the player should feel they are operating
an enormous cosmic machine without being distracted by it.

## Board

- Large in the viewport and the dominant focal point, seen from a slightly
  more top-down camera, with no wasted space
- A thick, beveled obsidian foundation with metallic inlays and subtle lit
  trim
- Tiles with physical depth and beveled edges, slight surface imperfection,
  roughness variation and contact shadows

## Elemental territories (regions map)

Distinct materials, not transparent color overlays, kept restrained so the
pieces stand out:

- **Fire:** volcanic obsidian with faint molten fissures
- **Water:** deep blue crystal with energy flowing beneath
- **Earth:** dark jade stone with geometric mineral forms
- **Air:** smoky golden stone with fine swirling engravings

Each connected territory gets one continuous lit boundary, rather than every
tile outlined equally. The 4×4 grid and every layout (quadrants, pinwheel,
random) stay intact. When a territory is highlighted, chosen or affected,
energy runs across its tiles.

## Influence tracks (the Axis)

Physical mechanisms built into the board's architecture:

- recessed metal channels, one per element, with its symbol and color
- luminous crystal sliders instead of simple markers
- Light and Dark ends recognizable at a glance; position and claim thresholds
  obvious
- directly selectable when a Light/Dark die can push them, with the
  projected slider position previewed before committing and the matching
  territory lit while interacting
- when influence changes, energy travels from the territory into its track,
  then the slider moves with weight

A change of influence should feel consequential, not like a counter ticking.

## Stones and dice

**Light stones:**
- ivory ceramic or pale polished metal
- gold edges
- an engraved sun
- warm inner light

**Dark stones:**
- polished obsidian
- silver or violet edges
- an engraved moon
- cool violet inner light

Light and Dark need different silhouettes, not just different colors. Show
Active, Exhausted and charged through material, engraving and restrained
animation, never through color alone.

**Dice:**
- beveled edges and engraved element faces
- realistic shading and each element's own light
- satisfying roll, landing, selection and draft animations
- no glow that drowns the symbols

## Lighting and rendering

- cool ambient environment light
- warm golden key light
- subtle rim light on pieces
- physically based materials
- contact shadows and ambient occlusion where practical
- selective bloom on emissive surfaces only
- ACES filmic tone mapping with controlled exposure
- atmospheric depth and fog

It should look excellent even when nothing is happening.

## Interface

A polished competitive HUD rather than a developer one:

- AXIS as the wordmark
- round, phase and turn always obvious
- each side's Active, Exhausted, supply and claims
- a contextual panel with the selected die and action previews where the
  empty tray used to sit
- a collapsible log
- action buttons in the game's own visual language

Use dark translucent panels, restrained metal borders and small gold accents,
with elegant type. Not every panel should glow.

## Feel

Every interaction should show cause and effect:

- hovering a legal square
- selecting a die
- placing, charging and exhausting a stone
- shifting influence
- claiming an element
- changing turns
- winning

Preview real consequences from the engine before committing: ghost pieces,
affected squares, projected slider positions. Give consequential moves
anticipation, impact and resolution, and keep ordinary actions quick.

## Priorities

1. Camera, composition and board geometry
2. Materials and lighting
3. Territories and influence tracks
4. Stones and dice
5. Environment
6. HUD and previews
7. Animation and polish
