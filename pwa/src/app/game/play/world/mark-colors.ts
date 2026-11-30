import type { Axis } from 'axis-models';

/**
 * Each action's one color, the single source of truth for every view: the 3D
 * board's target marks, the floating effect chips (`textures.ts`), and the
 * HUD's action bar, legend, Warp buttons and move-summary chips.
 *
 * | Action | Color                                             |
 * | ------ | ------------------------------------------------- |
 * | Cast   | pearl `#eef0fb` (v3.14: a Rune; a Spar, both dice) |
 * | Grow   | mint `#7dffb0` (a new Rune, a climb, the + rays)  |
 * | Heal   | pale mint `#c6ffe8` (a + ray seals a chip)       |
 * | Hack | crimson `#ff3d5a` (the × hack rays)             |
 * | Chip  | white-hot `#fff1cf`                               |
 * | Warp   | ice blue `#8fe3ff` (an Atom moves, then waves)     |
 * | Nuke   | reactor magenta `#ff4fd8` (and what it drains)    |
 * | Force  | Force gold `#ffd25a` (Force chips, and a Pull)    |
 *
 * Grow is one mint for every climb (Rune → Spar → Core → Atom). Hack is one
 * crimson for every knock-down (Atom → Core → Spar → Rune, a Rune broken), kept
 * redder than Fire's orange so the two never read alike. The Force's moves
 * (and a Pull) share the Force track's own gold.
 */
export const CAST_COLOR = '#eef0fb';
export const GROW_COLOR = '#7dffb0';
/** A heal: the + rays' mint, paler, as light sealing a chip. */
export const HEAL_COLOR = '#c6ffe8';
export const HACK_COLOR = '#ff3d5a';
export const WARP_COLOR = '#8fe3ff';
/** A Nuke, and the energy it drains: reactor magenta, apart from every element's color and the Hack's crimson. */
export const NUKE_COLOR = '#ff4fd8';
export const FORCE_COLOR = '#ffd25a';
/** A chip: white-hot, apart from every element's color. */
export const CHIP_COLOR = '#fff1cf';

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
 * lifts a Rune to a Spar, and `hack-atom` knocks an Atom down to a Spar.
 * Every mark with its color and its words: the one table the board, the
 * preview's chips, the codex and the HUD read. A climb is a Grow (◆ when
 * it makes an Atom), a sealed chip a Heal, a hit on a healthy piece a Chip,
 * and every knock-down a Hack (a Rune it breaks says so).
 */
const MARK_TABLE = {
    'cast-rune': { color: CAST_COLOR, chip: '', badge: 'Cast' },
    'cast-spar': { color: CAST_COLOR, chip: '', badge: 'Cast' },
    /** v3.15: a Grow on an empty square, a new Rune. */
    'grow-new': { color: GROW_COLOR, chip: '+ Rune', badge: 'Grow', result: 'a new Rune' },
    'grow-rune': { color: GROW_COLOR, chip: '+ Grow', badge: 'Grow', result: 'Rune → Spar' },
    'grow-spar': { color: GROW_COLOR, chip: '+ Grow', badge: 'Grow', result: 'Spar → Core' },
    /** A climb that makes an Atom (from a Core; with three tiers, from a Spar). */
    'grow-core': { color: GROW_COLOR, chip: '◆ Grow', badge: 'Grow', result: 'Core → Atom' },
    /** v3.15: a Grow on your Atom, the top tier, which only sends its + rays. */
    'grow-atom': { color: GROW_COLOR, chip: '+ Rays', badge: 'Grow' },
    'hack-atom': { color: HACK_COLOR, chip: '× Hack', badge: 'Hack', result: 'Atom → Core' },
    'hack-core': { color: HACK_COLOR, chip: '× Hack', badge: 'Hack', result: 'Core → Spar' },
    'hack-spar': { color: HACK_COLOR, chip: '× Hack', badge: 'Hack', result: 'Spar → Rune' },
    'hack-rune': { color: HACK_COLOR, chip: '∅ Void', badge: 'Void', result: 'Rune voided' },
    /** A Hack sent from your own piece's × rays (split waves): the piece itself stays as it is. */
    'hack-from': { color: HACK_COLOR, chip: '× Hack', badge: 'Hack' },
    heal: { color: HEAL_COLOR, chip: '+ Heal', badge: 'Heal', result: 'healed' },
    chip: { color: CHIP_COLOR, chip: '× Chip', badge: 'Chip', result: 'chips' },
    warp: { color: WARP_COLOR, chip: '⇢ Warp', badge: 'Warp' },
    nuke: { color: NUKE_COLOR, chip: '☢ Nuke', badge: 'Nuke' },
    drain: { color: NUKE_COLOR, chip: '− Drained', badge: 'Drained', result: 'drained' },
    pull: { color: FORCE_COLOR, chip: '', badge: '' },
} satisfies Record<string, MarkLook>;

export type Mark = keyof typeof MARK_TABLE;

export const MARKS: Record<Mark, MarkLook> = MARK_TABLE;

/** A mark's look, or undefined for a name that is not a mark (a pick). */
export const markLook = (mark: string): MarkLook | undefined => (MARKS as Record<string, MarkLook>)[mark];

/** A mark's color, or undefined for a name that is not a mark (a pick). */
export const markColor = (mark: string): string | undefined => markLook(mark)?.color;

/** The mark of a die used on a piece of `tier` (a Hack that only chips is a `chip`; see `toMove`). */
export const useMark = (use: Axis.DieUse, tier: Axis.Tier): Mark => `${use}-${tier}` as Mark;

/** The mark that made a square's effect (`CellEffect`): its tier is the piece's tier afterwards. */
export function effectMark(effect: Pick<Axis.CellEffect, 'kind' | 'tier'>): Mark {
    switch (effect.kind) {
        case 'cast':
            return effect.tier === 'spar' ? 'cast-spar' : 'cast-rune';
        case 'grown':
            return effect.tier === 'atom' ? 'grow-core' : effect.tier === 'core' ? 'grow-spar' : effect.tier === 'rune' ? 'grow-new' : 'grow-rune';
        case 'healed':
            return 'heal';
        case 'hacked':
            return effect.tier === 'core' ? 'hack-atom' : effect.tier === 'spar' ? 'hack-core' : 'hack-spar';
        case 'voided':
            return 'hack-rune';
        case 'warped':
            return 'warp';
        case 'nuked':
            return 'nuke';
        case 'drained':
            return 'drain';
        case 'chipped':
            return 'chip';
    }
}
