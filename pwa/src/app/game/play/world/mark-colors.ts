import type { Axis } from 'axis-models';

/**
 * Each action's one color, the single source of truth for every view: the 3D
 * board's target marks, the floating effect chips (`textures.ts`), and the
 * HUD's action bar, legend, Warp buttons and move-summary chips.
 *
 * | Action | Color                                             |
 * | ------ | ------------------------------------------------- |
 * | Seed   | pearl `#eef0fb` (a new piece, and its allies' energy drawn in) |
 * | Grow   | mint `#7dffb0` (a climb, the + rays)              |
 * | Hack   | crimson `#ff3d5a` (the × rays)                    |
 * | Nova   | gold `#ffd36e` (an Atom's rays, every way)        |
 * | Nuke   | reactor magenta `#ff4fd8`                         |
 * | Force  | Force gold `#ffd25a` (Force chips, and a Pull)    |
 * | Spin   | brass `#f0a95e` (a quadrant turning, like Orbit's ring) |
 *
 * Grow is one mint for every climb (Rune → Spar → Core → Atom). Hack is one
 * crimson for every knock-down (Atom → Core → Spar → Rune, a Rune broken), kept
 * redder than Fire's orange so the two never read alike. The Force's moves
 * (and a Pull) share the Force track's own gold.
 */
/** A Seed: pearl, light gathering into a new piece (v3.16: drawn in from the allies around it). */
export const SEED_COLOR = '#eef0fb';
export const GROW_COLOR = '#7dffb0';
export const HACK_COLOR = '#ff3d5a';
/** A Nuke: reactor magenta, apart from every element's color and the Hack's crimson. */
export const NUKE_COLOR = '#ff4fd8';
export const FORCE_COLOR = '#ffd25a';
/** The ring turning (Orbit): an orrery's brass, apart from the Force's gold and every element's color. */
export const ORBIT_COLOR = '#f0a95e';
/** A Spin: the same brass, a quadrant turning as the ring does; also the Spin die's own color. */
export const SPIN_COLOR = ORBIT_COLOR;
/** A nova (an Atom's Grow, or a Nuke): its rays go every way, lifting yours and dropping theirs, in one gold. */
export const NOVA_COLOR = '#ffd36e';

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
 * A mark: what a move or a ray does to its square. The Seeds are named for
 * the piece they make, a Grow for the piece it is used on (`grow-rune` lifts
 * a Rune to a Spar), and a ray's drop for the piece it hits (`hack-atom`
 * knocks an Atom down to a Core). Every mark with its color and its words:
 * the one table the board, the preview's chips, the codex and the HUD read.
 * A climb is a Grow (◆ when it makes an Atom), and every knock-down a Hack
 * (a Rune it drops is Void).
 */
const MARK_TABLE = {
    /** A Seed, by the piece it makes: by the allies around it. */
    'seed-rune': { color: SEED_COLOR, chip: '✦ Rune', badge: 'Seed', result: 'a new Rune' },
    'seed-spar': { color: SEED_COLOR, chip: '✦ Spar', badge: 'Seed', result: 'a new Spar' },
    'seed-core': { color: SEED_COLOR, chip: '✦ Core', badge: 'Seed', result: 'a new Core' },
    'seed-atom': { color: SEED_COLOR, chip: '✦ Atom', badge: 'Seed', result: 'a new Atom' },
    'grow-rune': { color: GROW_COLOR, chip: '+ Grow', badge: 'Grow', result: 'Rune → Spar' },
    'grow-spar': { color: GROW_COLOR, chip: '+ Grow', badge: 'Grow', result: 'Spar → Core' },
    /** A climb that makes an Atom, from a Core. */
    'grow-core': { color: GROW_COLOR, chip: '◆ Grow', badge: 'Grow', result: 'Core → Atom' },
    /** A Grow on your Atom, the top tier: it stays, and its rays warp. */
    'grow-atom': { color: NOVA_COLOR, chip: '✺ Warp', badge: 'Grow', result: 'rays that warp' },
    'hack-atom': { color: HACK_COLOR, chip: '× Hack', badge: 'Hack', result: 'Atom → Core' },
    'hack-core': { color: HACK_COLOR, chip: '× Hack', badge: 'Hack', result: 'Core → Spar' },
    'hack-spar': { color: HACK_COLOR, chip: '× Hack', badge: 'Hack', result: 'Spar → Rune' },
    'hack-rune': { color: HACK_COLOR, chip: '∅ Void', badge: 'Void', result: 'Rune voided' },
    nuke: { color: NUKE_COLOR, chip: '☢ Nuke', badge: 'Nuke' },
    pull: { color: FORCE_COLOR, chip: '', badge: '' },
    /** A Spin: the quadrant turns a quarter turn (a half turn with a second Spin or a Wild). */
    spin: { color: SPIN_COLOR, chip: '↻ Spin', badge: 'Spin', result: 'a quarter turn' },
    'spin-half': { color: SPIN_COLOR, chip: '↻ ½ turn', badge: 'Spin', result: 'a half turn' },
    /** Your Atom a ray reached, which pulls the Force instead of rising. */
    'pull-atom': { color: FORCE_COLOR, chip: '↗ Pull', badge: 'Pull', result: 'pulls the Force 1' },
} satisfies Record<string, MarkLook>;

export type Mark = keyof typeof MARK_TABLE;

export const MARKS: Record<Mark, MarkLook> = MARK_TABLE;

/** A mark's look, or undefined for a name that is not a mark (a pick). */
export const markLook = (mark: string): MarkLook | undefined => (MARKS as Record<string, MarkLook>)[mark];

/** A mark's color, or undefined for a name that is not a mark (a pick). */
export const markColor = (mark: string): string | undefined => markLook(mark)?.color;

/** The mark of a die used on a piece of `tier`. */
export const useMark = (use: Axis.DieUse, tier: Axis.Tier): Mark => `${use}-${tier}` as Mark;

/** The mark that made a square's effect (`CellEffect`): its tier is the piece's tier afterwards. */
export function effectMark(effect: Pick<Axis.CellEffect, 'kind' | 'tier'>): Mark {
    switch (effect.kind) {
        case 'seeded':
            return `seed-${effect.tier ?? 'rune'}`;
        case 'grown':
            return effect.tier === 'atom' ? 'grow-core' : effect.tier === 'core' ? 'grow-spar' : 'grow-rune';
        case 'hacked':
            return effect.tier === 'core' ? 'hack-atom' : effect.tier === 'spar' ? 'hack-core' : 'hack-spar';
        case 'voided':
            return 'hack-rune';
        case 'nuked':
            return 'nuke';
        case 'pulled':
            return 'pull-atom';
        case 'spun':
            return 'spin';
    }
}
