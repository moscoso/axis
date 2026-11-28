/**
 * Each action's one color, the single source of truth for every view: the 3D
 * board's target marks, the floating effect chips (`textures.ts`), and the
 * HUD's action bar, legend, Warp buttons and move-summary chips. Keys keep the
 * engine's names:
 *
 * | Key                          | Action  | Color                                    |
 * | ---------------------------- | ------- | ---------------------------------------- |
 * | `inscribe`, `resonate`       | Cast    | pearl `#eef0fb` (a Rune; a Gem with both dice) |
 * | `activate`, `forge`          | Evolve  | mint `#7dffb0` (the + rays that evolve)  |
 * | `strike`, `shatter`, `crack` | Attack  | crimson `#ff3d5a` (the × attack rays)    |
 * | `transmute`                  | Warp    | ice blue `#8fe3ff`                       |
 * | `push`                       | Force   | Force gold `#ffd25a` (Force chips, Pass) |
 *
 * Evolve is one mint for every climb (Rune → Gem, Gem → Atom), as the + rays
 * that evolve. Attack is one crimson for every knock-down (Gem → Rune, a Rune
 * broken, an Atom → Gem), kept redder than Fire's orange so the two never
 * read alike. The Force's moves (and a Pass) share the Force track's own gold.
 */
export const ACTION_COLOR = {
    inscribe: '#eef0fb',
    resonate: '#eef0fb',
    activate: '#7dffb0',
    forge: '#7dffb0',
    strike: '#ff3d5a',
    shatter: '#ff3d5a',
    crack: '#ff3d5a',
    transmute: '#8fe3ff',
    push: '#ffd25a',
} as const;

export type ActionKind = keyof typeof ACTION_COLOR;

/** The color of a target kind (from `MeridianController.targetKinds`), or undefined for kinds without one. */
export const actionColor = (kind: string): string | undefined => ACTION_COLOR[kind as ActionKind];

/**
 * Each action's one short name, for buttons, legends and tags. Evolve covers
 * every climb and Attack every knock-down; the result (Gem → Rune and so on)
 * is said where it helps.
 */
export const ACTION_NAME: Record<ActionKind, string> = {
    inscribe: 'Cast',
    resonate: 'Cast',
    activate: 'Evolve',
    forge: 'Evolve',
    strike: 'Attack',
    shatter: 'Attack',
    crack: 'Attack',
    transmute: 'Warp',
    push: 'Pass',
};

/** What a knock-down or climb does to the piece, by target kind. */
export const ACTION_RESULT: Partial<Record<ActionKind, string>> = {
    resonate: 'Gem',
    inscribe: 'Rune',
    activate: 'Rune → Gem',
    forge: 'Gem → Atom',
    strike: 'Gem → Rune',
    shatter: 'Rune breaks',
    crack: 'Atom → Gem',
};

/**
 * The engine's per-square effects (`CellEffect.kind`) by the action color
 * they show in: a climb is an Evolve, any knock-down an Attack, and so on.
 */
export const EFFECT_ACTION: Partial<Record<string, ActionKind>> = {
    placed: 'inscribe',
    charged: 'activate',
    crystallized: 'forge',
    forged: 'forge',
    exhausted: 'strike',
    shattered: 'shatter',
    cracked: 'crack',
    transmuted: 'transmute',
};
