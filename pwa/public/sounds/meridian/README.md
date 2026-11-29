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
| `dice-throw.wav` | The dice leave the hand at the start of a cycle | ~0.3 s whoosh |
| `dice-hit.wav` | Each time a die hits the tray or another die | One short clack (~50 ms). Played many times per roll at the real collision times, with random pitch and volume by impact. |
| `die-draft.wav` | A drafted die lifts out of the tray | |
| `die-select.wav` | You select one of your dice | UI click |
| `cast.wav` | A Cast piece (a Rune or a Gem) lands on its square | |
| `pulse.wav` | A piece pulses | Pitched up when a die is used on a piece |
| `evolve.wav` | A Rune Evolves into a Gem | Played lower as a Gem gathers itself to become an Atom, and before a Warp |
| `atom.wav` | A Gem Evolves into an Atom | |
| `attack.wav` | A Gem is Attacked down to a Rune | Played lower when an Attacked Atom lands as a Gem |
| `break.wav` | A Rune breaks | Also when an Atom splits: Attacked (higher) or Warped (lower) |
| `warp.wav` | A pair Warps an Atom | |
| `force-gain.wav` | Energy flies to the Force: a Warp or a Pull | |
| `force-move.wav` | The Force marble starts to move | A rising glass resonance; pitched up as the Force nears an end |
| `force-tick.wav` | The marble crosses a notch | A soft glass tick, higher toward either end |
| `force-arrive.wav` | The marble settles on its notch | A deep, soft bell |
| `force-shift.wav` | A side takes the lead on the Force | One glass chord gives way to another |
| `force-victory.wav` | The marble reaches an end (Forcebreak) | A rising arpeggio over a shimmering swell, ending on a low bell |
| `commit.wav` | You commit a move (the action button, Enter, or a second tap) | A low thump under a quick rising glass chord; brighter for a winning move |
| `cycle-start.wav` | A new cycle begins | |
| `win.wav` | You win (or anyone wins, in pass and play) | |
| `lose.wav` | The bot wins, or a draw | |

If you add sounds from elsewhere, use CC0 or another license you can ship, and
note the source and license in this file.
