import { PlayerSide } from '../Player/Player';
import type { GameEvent } from './events';

/** A square of the 4×4 board: row 0 is Dark's back row, col 0 the A file. */
export interface Position {
	row: number;
	col: number;
}

/** The four elements. Each owns four squares of the board. */
export type Element = 'fire' | 'water' | 'earth' | 'air';
export const ELEMENTS: Element[] = ['fire', 'water', 'earth', 'air'];

/** A die face: one of the four elements, or the Wild, which counts as any element. */
export type Face = Element | 'wild';
/** The six faces of a die: one of each element and two Wilds. */
export const FACES: Face[] = ['fire', 'water', 'earth', 'air', 'wild', 'wild'];

export const isElement = (face: Face): face is Element => (ELEMENTS as Face[]).includes(face);

/** A piece's tier, lowest to highest: Rune, Spar, Core and Atom. */
export type Tier = 'rune' | 'spar' | 'core' | 'atom';
/** The tiers from lowest to highest. */
export const TIERS: Tier[] = ['rune', 'spar', 'core', 'atom'];

export interface Piece {
	owner: PlayerSide;
	tier: Tier;
}

export interface Cell {
	position: Position;
	/** The square's element. */
	element: Element;
	/** The Rune, Spar, Core or Atom on the square, if any. */
	piece: Piece | null;
}

export interface Die {
	id: number;
	face: Face;
	/** Who picked it this cycle; null while it is still in the pool. */
	owner: PlayerSide | null;
	used: boolean;
	/** It was used for a Pull. */
	pulled?: boolean;
	/** It Seeded or Grew a piece. */
	use?: 'seed' | 'grow';
}

/** `setup`: no game dealt yet (a hosted table waiting for players). `act`: players use the dice they picked. */
export type Phase = 'setup' | 'pick' | 'act' | 'game-over';
/**
 * Where the elements' squares lie: `random` scatters each element's four
 * squares anywhere; `quadrants` gives each element a quadrant, in a shuffled
 * order.
 */
export type Layout = 'random' | 'quadrants';
/**
 * `forcebreak`: the Force at its end. `atommate`: four Atoms in a line.
 * `atoms`: the most Atoms when the game ends.
 */
export type WinReason = 'forcebreak' | 'atommate' | 'atoms';
/** What ended a game decided by Atoms: the last cycle. */
export type Ending = 'cycle-cap';

/** The table's choices: everything else is the rule. */
export interface Options {
	/** Forcebreak: the Force reaching this on your side wins (less the steps your Atom Nukes broke, never below 4). The track ends there. */
	forceTarget: number;
	/** The game ends after this many cycles, `CYCLE_CAP.min` to `CYCLE_CAP.max`, won by the most Atoms. */
	cycleCap: number;
	/** Where the elements' squares lie. */
	layout: Layout;
	/**
	 * Orbit: at the end of each cycle the board's outer ring turns one square
	 * clockwise (as either side sees it). Its twelve squares turn with their
	 * pieces, each piece riding its own square (and keeping its element), so
	 * the board's pattern of elements turns round the centre. The four centre
	 * squares stay. A turn can make a line of four Atoms (for both sides at
	 * once, a draw). `off`: the board keeps still.
	 */
	orbit: 'ring' | 'off';
	/**
	 * What a ray does at your Core: your Cores and Atoms conduct your rays,
	 * passing them on to the next square. `pass`: the Core passes the ray on
	 * as it is. `rise`: a + ray lifts the Core to an Atom as it passes.
	 */
	conduct: 'pass' | 'rise';
	/** Who leads each cycle after the first (Light leads it): `alternate`, or the side the Force favors (`force`; an even Force alternates). */
	leadRule: 'alternate' | 'force';
	/**
	 * How each cycle's four dice reach the sides. `draft`: they are rolled
	 * into a pool and picked, lead, other, other, lead. `roll`: no pick: each
	 * side plays the two rolled for it.
	 */
	dice: 'draft' | 'roll';
}

/** The cycle limit's range. */
export const CYCLE_CAP = { min: 12, max: 256 } as const;

/**
 * The rules. `v3.19` is the current draft, and the only one the engine
 * plays (the drafts before it are in git history and their rulebooks in
 * docs/): the tier ladder, conduction, Atoms warp.
 *
 * A die plays only on its element's squares (a Wild anywhere). Seed an empty
 * square: its tier by your pieces on the eight squares around (0–1 a Rune, 2
 * a Spar, 3 a Core, 4+ an Atom); across the board's edges only your Atoms
 * count. Grow your own piece: it rises a tier (an Atom stays one) and sends
 * rays by the tier it was: a Rune + rays; a Spar or a Core + and × rays; an
 * Atom + and × rays that warp round the edges. + rays lift your pieces, ×
 * rays drop theirs. A ray reaches the square beside it, and your Cores and
 * Atoms conduct it on to the next. A lifting ray at your Atom pulls the Force
 * 1. Pull: the Force moves by your pieces on the die's element (a Wild 1).
 * Nuke a piece of yours with a pair of its element: it goes nova, then is
 * gone, for Force by its tier (a Rune 1, a Spar 2, a Core 3, an Atom 3 and a
 * broken step). No die targets their pieces. Forcebreak at 8, Atommate, or
 * the most Atoms after 24 cycles.
 */
export const PRESETS: Record<'v3.19', Options> = {
	'v3.19': {
		forceTarget: 8,
		cycleCap: 24,
		layout: 'random',
		orbit: 'ring',
		conduct: 'pass',
		leadRule: 'alternate',
		dice: 'draft',
	},
};

/** The current rules draft: the default for new games, and what the variants change. */
export const CURRENT_DRAFT = 'v3.19' as const;

export const DEFAULT_OPTIONS: Options = PRESETS[CURRENT_DRAFT];

/**
 * The current draft's playtest variants, each with one change, to compare in
 * playtests and simulations (A is the draft itself). B lifts your Cores as
 * rays pass through them; C keeps the ring still (no Orbit); D keeps each
 * element to a quadrant; E gives each cycle's lead to the side the Force
 * favors; F wins by Forcebreak at 9; G skips the pick, each side playing the
 * two dice rolled for it.
 */
export const VARIANTS = {
	'A · As drafted': {},
	'B · Cores rise': { conduct: 'rise' },
	'C · Still': { orbit: 'off' },
	'D · Quadrants': { layout: 'quadrants' },
	'E · Force leads': { leadRule: 'force' },
	'F · Long': { forceTarget: 9 },
	'G · Rolled': { dice: 'roll' },
} as const satisfies Record<string, Partial<Options>>;

export type VariantName = keyof typeof VARIANTS;

/** The values each option with a fixed set of choices may take. */
export const OPTION_CHOICES = {
	layout: ['random', 'quadrants'],
	orbit: ['ring', 'off'],
	conduct: ['pass', 'rise'],
	leadRule: ['alternate', 'force'],
	dice: ['draft', 'roll'],
} as const satisfies { [K in keyof Options]?: readonly Options[K][] };

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(n)));

/**
 * `options` as a whole, valid rule set: a missing or ill-typed option, or a
 * choice that doesn't exist, takes its default, and anything that isn't an
 * option is dropped; numbers stay in range (a cycle limit of 0 or less
 * becomes the longest).
 */
export function normalizeOptions(options: Partial<Options> = {}): Options {
	const out = { ...DEFAULT_OPTIONS } as Record<string, unknown>;
	for (const [key, value] of Object.entries(options)) {
		if (!(key in DEFAULT_OPTIONS) || typeof value !== typeof DEFAULT_OPTIONS[key as keyof Options]) continue;
		if (typeof value === 'number' && !Number.isFinite(value)) continue;
		const choices = (OPTION_CHOICES as Record<string, readonly unknown[]>)[key];
		if (choices && !choices.includes(value)) continue;
		out[key] = value;
	}
	const o = out as unknown as Options;
	return {
		...o,
		cycleCap: o.cycleCap <= 0 ? CYCLE_CAP.max : clamp(o.cycleCap, CYCLE_CAP.min, CYCLE_CAP.max),
		forceTarget: clamp(o.forceTarget, 1, 99),
	};
}

/**
 * What happened to a square, for highlights: a piece was `seeded`, `grown` a
 * tier, `hacked` down a tier, `voided` (a Rune knocked down), `nuked` (a
 * piece sacrificed in a Nuke), or `pulled` (an Atom a ray reached, which
 * pulled the Force).
 */
export type EffectKind = 'seeded' | 'grown' | 'hacked' | 'voided' | 'nuked' | 'pulled';

/** One thing that happened to one square during the latest action (for UI highlights). */
export interface CellEffect {
	position: Position;
	kind: EffectKind;
	/** The piece's tier afterwards, when one is left on the square. */
	tier?: Tier;
	/** `nuked`: the Force the Nuke gives. */
	force?: number;
}

export interface LogEntry {
	cycle: number;
	player: PlayerSide | null;
	text: string;
}

export interface State {
	/** 4×4 grid, indexed board[row][col]. */
	board: Cell[][];
	/** The cycle. */
	cycle: number;
	/** The cycle's lead: picks first. */
	lead: PlayerSide;
	phase: Phase;
	/** This cycle's four dice. */
	dice: Die[];
	/** The side whose decision it is (a pick or an action). */
	turn: PlayerSide;
	/** Index into the current phase's order of play. */
	step: number;
	/** Runes broken: out of the game for good. */
	lost: Record<PlayerSide, number>;
	/** Steps broken off each side's Force target by its Atom Nukes: it wins at `forceTarget` less these, never below 4. */
	broken: Record<PlayerSide, number>;
	/** The Force: positive toward Light, negative toward Dark. */
	force: number;
	rngSeed: number;
	rngCursor: number;
	options: Options;
	/** Who plays each side when the game is hosted at a table; null in local play. */
	players: Record<PlayerSide, string> | null;
	winner: PlayerSide | 'draw' | null;
	winReason: WinReason | null;
	/**
	 * What the latest `applyAction` (or `createGame`) did, in resolution order,
	 * including the automatic steps after it: the forced last pick, the
	 * cycle's end and the next roll.
	 */
	lastEvents: GameEvent[];
	/** Per-square highlights for the same action, derived from `lastEvents`. */
	lastEffects: CellEffect[];
}

/** Actions are always taken by `state.turn`. */
export type Action =
	| { type: 'pick'; dieId: number }
	/** Seed a piece with one die on the empty square `target`, its tier by your pieces around it. */
	| { type: 'seed'; dieId: number; target: Position }
	/** Grow your piece on `target` with one die: what it does depends on its tier. */
	| { type: 'grow'; dieId: number; target: Position }
	/** Nuke: a pair of its element sacrifices your piece on `target` for Force; it goes nova as it goes. */
	| { type: 'nuke'; dieIds: [number, number]; target: Position }
	/** Pull: one die pulls the Force toward you. */
	| { type: 'pull'; dieIds: [number] };
