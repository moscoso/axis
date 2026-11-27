/**
 * Each action's one color, the single source of truth for every view: the 3D
 * board's target marks, the floating effect chips (`textures.ts`), the HUD's
 * action bar, legend, Build and Warp buttons and move-summary chips, and the
 * 2D board's target rings and badges (`meridian-board-crystals.scss` mirrors
 * these values; keep them in step). Keys keep the engine's names:
 *
 * | Key                          | Action  | Color                                    |
 * | ---------------------------- | ------- | ---------------------------------------- |
 * | `inscribe`, `resonate`       | Cast    | pearl `#eef0fb` (resonant: brighter)     |
 * | `activate`                   | Charge  | mint `#7dffb0` (the + charge rays)       |
 * | `forge`                      | Evolve  | amethyst `#c9a6ff`                       |
 * | `strike`, `shatter`, `crack` | Strike  | crimson `#ff3d5a` (the × attack rays)    |
 * | `build`                      | Build   | gem pink `#ff9de2`                       |
 * | `transmute`                  | Warp    | ice blue `#8fe3ff`                       |
 * | `push`                       | Push    | Rift gold `#ffd25a`                      |
 * | `detonate`                   | Burst   | ember orange `#ff9a4d` (v3.5/3.6 option) |
 *
 * Strike is one crimson for every knock-down (Gem → Rune, a Rune broken, an
 * Atom → Gem), kept redder than Fire's orange so the two never read alike.
 * Push shares the Rift's own gold, since all it does is move the Rift.
 */
export const ACTION_COLOR = {
    inscribe: '#eef0fb',
    resonate: '#eef0fb',
    activate: '#7dffb0',
    forge: '#c9a6ff',
    strike: '#ff3d5a',
    shatter: '#ff3d5a',
    crack: '#ff3d5a',
    build: '#ff9de2',
    transmute: '#8fe3ff',
    push: '#ffd25a',
    detonate: '#ff9a4d',
} as const;

export type ActionKind = keyof typeof ACTION_COLOR;

/** The color of a target kind (from `MeridianController.targetKinds`), or undefined for kinds without one. */
export const actionColor = (kind: string): string | undefined => ACTION_COLOR[kind as ActionKind];

/**
 * Each action's one short name, for buttons, legends and tags. Strike covers
 * every knock-down; the result (Gem → Rune and so on) is said where it helps.
 */
export const ACTION_NAME: Record<ActionKind, string> = {
    inscribe: 'Cast',
    resonate: 'Cast',
    activate: 'Charge',
    forge: 'Evolve',
    strike: 'Strike',
    shatter: 'Strike',
    crack: 'Strike',
    build: 'Build',
    transmute: 'Warp',
    push: 'Push',
    detonate: 'Burst',
};

/** What a knock-down or climb does to the piece, by target kind. */
export const ACTION_RESULT: Partial<Record<ActionKind, string>> = {
    resonate: 'Gem',
    inscribe: 'Rune',
    activate: 'Rune → Gem',
    forge: 'Gem → Atom',
    strike: 'Gem → Rune',
    shatter: 'breaks the Rune',
    crack: 'Atom → Gem',
    detonate: 'Gem lost, pulses',
};

/**
 * The engine's per-square effects (`CellEffect.kind`) by the action color
 * they show in: a charge is a Charge, any knock-down a Strike, and so on.
 * Overflow and Override (v1.x) keep their own colors.
 */
export const EFFECT_ACTION: Partial<Record<string, ActionKind>> = {
    placed: 'inscribe',
    charged: 'activate',
    crystallized: 'forge',
    forged: 'forge',
    built: 'build',
    exhausted: 'strike',
    shattered: 'shatter',
    cracked: 'crack',
    detonated: 'detonate',
    transmuted: 'transmute',
};
