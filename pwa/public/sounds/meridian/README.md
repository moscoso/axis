# Meridian 3D sound cues

These `.wav` files are **placeholders**, synthesized from sine tones and seeded
noise by `pwa/scripts/gen-meridian-sounds.mjs` (no third-party audio, nothing to
license). Running it again (`node scripts/gen-meridian-sounds.mjs
public/sounds/meridian` from `pwa/`) rebuilds the same files and overwrites any
replacements. Replace any of them with a real sound of
the same name and the 3D board (`/meridian-3d`) plays it on the next page load.
To use `.mp3` or `.ogg` instead, change that cue's `file` in
`src/app/meridian/meridian-3d/world/sound.ts`. A missing file plays nothing.

Keep cues short and trimmed tight at the start (the code times them). Mono is
fine; volume per cue is set in `sound.ts`.

| File | Plays when | Notes |
|---|---|---|
| `dice-throw.wav` | The dice leave the hand at the start of a round | ~0.3 s whoosh |
| `dice-hit.wav` | Each time a die hits the tray or another die | One short clack (~50 ms). Played many times per roll at the real collision times, with random pitch and volume by impact. |
| `die-draft.wav` | A drafted die lifts out of the tray | |
| `die-select.wav` | You select one of your dice | UI click |
| `rune-place.wav` | A Rune lands on its square | |
| `pulse.wav` | A new Rune pulses into its 8 neighbors (also Aim, pitched up) | |
| `charge.wav` | A Rune flips to Active | Can play several times quickly during a Rally |
| `exhaust.wav` | A Rune flips to Exhausted (Override plays it lower) | |
| `shatter.wav` | A Rune shatters | |
| `overflow.wav` | A charge overflows from an Active Rune | |
| `rift-move.wav` | The Rift moves one step | Pitch rises as the Rift nears a target |
| `crux-charge.wav` | A Crux dial turns (v1.3); Rally plays it lower | |
| `rift-push.wav` | A Light or Dark die pushes the Rift | |
| `skip.wav` | A die with no legal use is skipped | |
| `round-start.wav` | A new round begins | |
| `win.wav` | You win (or anyone wins, in pass and play) | |
| `lose.wav` | The bot wins, or a draw | |

If you add sounds from elsewhere, use CC0 or another license you can ship, and
note the source and license in this file.
