import type { Meridian } from 'axis-models';

/**
 * Each action's one color, the single source of truth for every view: the 3D
 * board's target marks, the floating effect chips (`textures.ts`), and the
 * HUD's action bar, legend, Warp buttons and move-summary chips.
 *
 * | Action | Color                                             |
 * | ------ | ------------------------------------------------- |
 * | Cast   | pearl `#eef0fb` (a Rune; a Gem with both dice)    |
 * | Evolve | mint `#7dffb0` (the + rays that evolve)           |
 * | Attack | crimson `#ff3d5a` (the × attack rays)             |
 * | Warp   | ice blue `#8fe3ff`                                |
 * | Force  | Force gold `#ffd25a` (Force chips, and a Pass)    |
 *
 * Evolve is one mint for every climb (Rune → Gem, Gem → Atom). Attack is one
 * crimson for every knock-down (Atom → Gem, Gem → Rune, a Rune broken), kept
 * redder than Fire's orange so the two never read alike. The Force's moves
 * (and a Pass) share the Force track's own gold.
 */
export const CAST_COLOR = '#eef0fb';
export const EVOLVE_COLOR = '#7dffb0';
export const ATTACK_COLOR = '#ff3d5a';
export const WARP_COLOR = '#8fe3ff';
export const FORCE_COLOR = '#ffd25a';

/**
 * A mark: what a move does to its square. The Casts are named for the piece
 * they make, and a die on a piece for the piece it is used on: `evolve-rune`
 * lifts a Rune to a Gem, and `attack-atom` knocks an Atom down to a Gem.
 */
export const MARK_COLORS = {
    'cast-rune': CAST_COLOR,
    'cast-gem': CAST_COLOR,
    'evolve-rune': EVOLVE_COLOR,
    'evolve-gem': EVOLVE_COLOR,
    'attack-atom': ATTACK_COLOR,
    'attack-gem': ATTACK_COLOR,
    'attack-rune': ATTACK_COLOR,
    warp: WARP_COLOR,
    pass: FORCE_COLOR,
} as const;

export type Mark = keyof typeof MARK_COLORS;

/** A mark's color, or undefined for a name that is not a mark (a draft). */
export const markColor = (mark: string): string | undefined => MARK_COLORS[mark as Mark];

/** The mark of a die used on a piece of `tier`. */
export const useMark = (use: Meridian.DieUse, tier: Meridian.Tier): Mark => `${use}-${tier}` as Mark;

/** The mark that made a square's effect (`CellEffect`): its tier is the piece's tier afterwards. */
export function effectMark(effect: Pick<Meridian.CellEffect, 'kind' | 'tier'>): Mark {
    switch (effect.kind) {
        case 'cast':
            return effect.tier === 'gem' ? 'cast-gem' : 'cast-rune';
        case 'evolved':
            return effect.tier === 'atom' ? 'evolve-gem' : 'evolve-rune';
        case 'attacked':
            return effect.tier === 'gem' ? 'attack-atom' : 'attack-gem';
        case 'broken':
            return 'attack-rune';
        case 'warped':
            return 'warp';
    }
}
