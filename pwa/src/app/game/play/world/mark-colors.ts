import type { Axis } from 'axis-models';

/**
 * Each action's one color, the single source of truth for every view: the 3D
 * board's target marks, the floating effect chips (`textures.ts`), and the
 * HUD's action bar, legend, Warp buttons and move-summary chips.
 *
 * | Action | Color                                             |
 * | ------ | ------------------------------------------------- |
 * | Cast   | pearl `#eef0fb` (a Rune; a Spar with both dice)   |
 * | Evolve | mint `#7dffb0` (the + rays that evolve)           |
 * | Heal   | pale mint `#c6ffe8` (a + ray seals a crack)       |
 * | Attack | crimson `#ff3d5a` (the × attack rays)             |
 * | Crack  | white-hot `#fff1cf`                               |
 * | Warp   | ice blue `#8fe3ff`                                |
 * | Nuke   | reactor magenta `#ff4fd8` (and what it drains)    |
 * | Shift  | glide cyan `#5ce1e6`                              |
 * | Pulse  | Atom violet `#9a7bff` (an Atom fires its pulse)   |
 * | Force  | Force gold `#ffd25a` (Force chips, and a Pull)    |
 *
 * Evolve is one mint for every climb (Rune → Spar → Core → Atom). Attack is one
 * crimson for every knock-down (Atom → Core → Spar → Rune, a Rune broken), kept
 * redder than Fire's orange so the two never read alike. The Force's moves
 * (and a Pull) share the Force track's own gold.
 */
export const CAST_COLOR = '#eef0fb';
export const EVOLVE_COLOR = '#7dffb0';
/** A heal: the + rays' mint, paler, as light sealing a crack. */
export const HEAL_COLOR = '#c6ffe8';
export const ATTACK_COLOR = '#ff3d5a';
export const WARP_COLOR = '#8fe3ff';
/** A Nuke, and the energy it drains: reactor magenta, apart from every element's color and the Attack's crimson. */
export const NUKE_COLOR = '#ff4fd8';
/** A Shift: a cyan glide, apart from the elements and the other moves. */
export const SHIFT_COLOR = '#5ce1e6';
/** A Pulse: your Atom fires, in a violet apart from the elements and the other moves. */
export const PULSE_COLOR = '#9a7bff';
export const FORCE_COLOR = '#ffd25a';
/** A crack: white-hot, apart from every element's color. */
export const CRACK_COLOR = '#fff1cf';

/** How one mark looks and reads, wherever it shows. */
export interface MarkLook {
    /** Its action's one color. */
    color: string;
    /** Its chip over the square in a move's preview ('' for none). */
    chip: string;
    /** Its badge on the codex's boards, in a word ('' for none). */
    badge: string;
    /** What it does to a piece, when the piece changes tier. */
    result?: string;
}

/**
 * A mark: what a move does to its square. The Casts are named for the piece
 * they make, and a die on a piece for the piece it is used on: `evolve-rune`
 * lifts a Rune to a Gem, and `attack-atom` knocks an Atom down to a Gem.
 * Every mark with its color and its words: the one table the board, the
 * preview's chips, the codex and the HUD read. A climb is an Evolve (◆ when
 * it makes an Atom), a sealed crack a Heal, a hit on a healthy piece a Crack,
 * and every knock-down an Attack (a Rune it breaks says so).
 */
const MARK_TABLE = {
    'cast-rune': { color: CAST_COLOR, chip: '', badge: 'Cast' },
    'cast-gem': { color: CAST_COLOR, chip: '', badge: 'Cast' },
    'evolve-rune': { color: EVOLVE_COLOR, chip: '+ Evolve', badge: 'Evolve', result: 'Rune → Spar' },
    'evolve-gem': { color: EVOLVE_COLOR, chip: '+ Evolve', badge: 'Evolve', result: 'Spar → Core' },
    /** A climb that makes an Atom (from a Core; with three tiers, from a Spar). */
    'evolve-core': { color: EVOLVE_COLOR, chip: '◆ Evolve', badge: 'Evolve', result: 'Core → Atom' },
    'attack-atom': { color: ATTACK_COLOR, chip: '× Attack', badge: 'Attack', result: 'Atom → Core' },
    'attack-core': { color: ATTACK_COLOR, chip: '× Attack', badge: 'Attack', result: 'Core → Spar' },
    'attack-gem': { color: ATTACK_COLOR, chip: '× Attack', badge: 'Attack', result: 'Spar → Rune' },
    'attack-rune': { color: ATTACK_COLOR, chip: '× Breaks', badge: 'Breaks', result: 'Rune breaks' },
    heal: { color: HEAL_COLOR, chip: '+ Heal', badge: 'Heal', result: 'healed' },
    crack: { color: CRACK_COLOR, chip: '× Crack', badge: 'Crack', result: 'cracks' },
    warp: { color: WARP_COLOR, chip: 'Warp', badge: 'Warp' },
    nuke: { color: NUKE_COLOR, chip: '☢ Nuke', badge: 'Nuke' },
    drain: { color: NUKE_COLOR, chip: '− Drained', badge: 'Drained', result: 'drained' },
    shift: { color: SHIFT_COLOR, chip: '⇢ Shift', badge: 'Shift' },
    pulse: { color: PULSE_COLOR, chip: '✺ Pulse', badge: 'Pulse' },
    pull: { color: FORCE_COLOR, chip: '', badge: '' },
} satisfies Record<string, MarkLook>;

export type Mark = keyof typeof MARK_TABLE;

export const MARKS: Record<Mark, MarkLook> = MARK_TABLE;

/** A mark's look, or undefined for a name that is not a mark (a draft). */
export const markLook = (mark: string): MarkLook | undefined => (MARKS as Record<string, MarkLook>)[mark];

/** A mark's color, or undefined for a name that is not a mark (a draft). */
export const markColor = (mark: string): string | undefined => markLook(mark)?.color;

/** The mark of a die used on a piece of `tier` (an Attack that only cracks is a `crack`; see `toMove`). */
export const useMark = (use: Axis.DieUse, tier: Axis.Tier): Mark => (use === 'pulse' ? 'pulse' : (`${use}-${tier}` as Mark));

/** The mark that made a square's effect (`CellEffect`): its tier is the piece's tier afterwards. */
export function effectMark(effect: Pick<Axis.CellEffect, 'kind' | 'tier'>): Mark {
    switch (effect.kind) {
        case 'cast':
            return effect.tier === 'gem' ? 'cast-gem' : 'cast-rune';
        case 'evolved':
            return effect.tier === 'atom' ? 'evolve-core' : effect.tier === 'core' ? 'evolve-gem' : 'evolve-rune';
        case 'healed':
            return 'heal';
        case 'attacked':
            return effect.tier === 'core' ? 'attack-atom' : effect.tier === 'gem' ? 'attack-core' : 'attack-gem';
        case 'broken':
            return 'attack-rune';
        case 'warped':
            return 'warp';
        case 'nuked':
            return 'nuke';
        case 'drained':
            return 'drain';
        case 'shifted':
            return 'shift';
        case 'cracked':
            return 'crack';
    }
}
