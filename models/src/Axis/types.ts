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

/** A die face: one of the four elements, the Wild, which counts as any element, or the Spin, which turns a quadrant. */
export type Face = Element | 'wild' | 'spin';
/** The six faces of a die: one of each element, a Wild and a Spin. */
export const FACES: Face[] = ['fire', 'water', 'earth', 'air', 'wild', 'spin'];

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
	/** The tier of the piece it Pulled off the board (`pull: piece`). */
	pulledTier?: Tier;
	/** It Seeded or Grew a piece, or Spun a quadrant. */
	use?: 'seed' | 'grow' | 'spin';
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
	/** Who leads each cycle after the first (Light leads it): `alternate`, or the side the Force favors (`force`; an even Force alternates). */
	leadRule: 'alternate' | 'force';
	/**
	 * How each cycle's four dice are played. Either way the sides play them
	 * in turn, lead, other, lead, other. `roll`: no pick: the side to play
	 * takes a die from the roll and plays it at once; a side's first die may
	 * be played with a second as a double, which is their two dice for the
	 * cycle (the other side then plays the rest). `draft`: the four are
	 * picked first, lead, other, other, lead (a snake draft), then played.
	 */
	dice: 'roll' | 'draft';
	/** What a Nuke may take: `any` piece of yours, or only your Atoms (`atom`). */
	nuke: 'any' | 'atom';
	/**
	 * How far a Pull moves the Force, by your pieces on the die's element (a
	 * Wild counts your best element and Pulls 1 at least; a Spin Pulls 1).
	 * `count`: one for each. `net`: one for each more than theirs there (none
	 * when you aren't ahead). `half`: half of them, rounded up. `piece`: a
	 * Pull spends a piece instead: one die on a piece of yours takes it off
	 * the board, and the Force moves by its tier (a Rune 1, a Spar 2, a Core
	 * 3; an Atom can't be Pulled). An element's die Pulls on its element's
	 * squares, a Wild or a Spin on any. These Pulls are then all that moves
	 * the Force: there are no Nukes, and a ray at your Atom pulls nothing.
	 */
	pull: 'count' | 'net' | 'half' | 'piece';
	/** Whether a lifting ray (or a nova) that reaches your Atom pulls the Force 1 (`on`), or passes it by (`off`). */
	atomPull: 'on' | 'off';
	/**
	 * Whether the next cycle's four dice are rolled a cycle early and shown
	 * face up (`on`, the Horizon), or rolled as their cycle starts (`off`).
	 * Either way each cycle gets the same dice from the game's seed; the
	 * Horizon only shows them sooner. The last cycle has none.
	 */
	horizon: 'off' | 'on';
}

/** The cycle limit's range. */
export const CYCLE_CAP = { min: 12, max: 256 } as const;

/**
 * The rules. `v3.21` is the current draft, and the only one the engine
 * plays (the drafts before it are in git history and their rulebooks in
 * docs/): the tier ladder, conduction, Atoms warp, the Spin, dice played
 * straight off the roll in turn, and a start with a Rune each.
 *
 * Each side starts with one Rune, Dark's opposite Light's through the
 * centre. Each cycle four dice are rolled (Fire, Water, Earth, Air, Wild,
 * Spin), and the sides take them one at a time and play each at once, lead,
 * other, lead, other; a side's first die may go with a second as a double (a
 * Nuke, a double Spin), and that is their two dice for the cycle. A Spin turns a
 * quadrant a quarter turn clockwise, squares and pieces together (Spin and
 * Spin, or Spin and a Wild, a half turn); the quadrant must hold a piece.
 * A die plays only on its element's squares (a Wild anywhere). Seed an empty
 * square: its tier by your pieces on the eight squares around (0–1 a Rune, 2
 * a Spar, 3 a Core, 4+ an Atom); across the board's edges only your Atoms
 * count. Grow your own piece: it rises a tier (an Atom stays one) and sends
 * rays by the tier it was: a Rune + rays; a Spar or a Core + and × rays; an
 * Atom + and × rays that warp round the edges. + rays lift your pieces, ×
 * rays drop theirs. A ray reaches the square beside it, and your Cores and
 * Atoms conduct it on to the next; a + ray lifts a Core it passes to an
 * Atom. A lifting ray at your Atom pulls the Force
 * 1. Pull: the Force moves by your pieces on the die's element (a Wild by
 * your best element, at least 1; a Spin 1). The ring stands still.
 * Nuke a piece of yours with a pair of its element: it goes nova, then is
 * gone, for Force by its tier (a Rune 0, a Spar 1, a Core 2, an Atom 2 and a
 * broken step). No die targets their pieces. Forcebreak at 8, Atommate, or
 * the most Atoms after 24 cycles.
 */
export const PRESETS: Record<'v3.21', Options> = {
	'v3.21': {
		forceTarget: 8,
		cycleCap: 24,
		layout: 'random',
		orbit: 'off',
		leadRule: 'alternate',
		dice: 'roll',
		nuke: 'any',
		pull: 'count',
		atomPull: 'on',
		horizon: 'off',
	},
};

/** The current rules draft: the default for new games, and what the variants change. */
export const CURRENT_DRAFT = 'v3.21' as const;

export const DEFAULT_OPTIONS: Options = PRESETS[CURRENT_DRAFT];

/**
 * The current draft's playtest variants, each with one change, to compare in
 * playtests and simulations (A is the draft itself). B is gone (it passed
 * rays through your Cores without lifting them); the others keep their
 * letters. C turns the ring at each cycle's end (Orbit) as well; D keeps each element to a quadrant; E gives each cycle's lead to the
 * side the Force favors; F wins by Forcebreak at 9; G picks all four dice
 * before anyone plays (v3.19's draft, a snake: lead, other, other, lead);
 * H Nukes only Atoms; I moves the
 * Force by Pulls alone, each spending a piece of yours for its tier (no
 * Nukes, and no Atoms pulling); J shows the next cycle's dice a cycle early
 * (the Horizon).
 */
export const VARIANTS = {
	'A · As drafted': {},
	'C · Orbit': { orbit: 'ring' },
	'D · Quadrants': { layout: 'quadrants' },
	'E · Force leads': { leadRule: 'force' },
	'F · Long': { forceTarget: 9 },
	'G · Draft first': { dice: 'draft' },
	'H · Atom Nukes': { nuke: 'atom' },
	'I · Pull pieces': { pull: 'piece' },
	'J · Horizon': { horizon: 'on' },
} as const satisfies Record<string, Partial<Options>>;

export type VariantName = keyof typeof VARIANTS;

/** The values each option with a fixed set of choices may take. */
export const OPTION_CHOICES = {
	layout: ['random', 'quadrants'],
	orbit: ['ring', 'off'],
	leadRule: ['alternate', 'force'],
	dice: ['roll', 'draft'],
	nuke: ['any', 'atom'],
	pull: ['count', 'net', 'half', 'piece'],
	atomPull: ['on', 'off'],
	horizon: ['off', 'on'],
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
 * piece sacrificed in a Nuke), `pulled` (an Atom a ray reached, which
 * pulled the Force), or `spun` (a piece a Spin moved there).
 */
export type EffectKind = 'seeded' | 'grown' | 'hacked' | 'voided' | 'nuked' | 'pulled' | 'spun';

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
	/** The next cycle's faces, shown a cycle early (`horizon: on`); empty otherwise, and in the last cycle. */
	horizon: Face[];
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
	/** Pull: one die pulls the Force toward you; with `pull: piece`, by taking your piece on `target` off the board. */
	| { type: 'pull'; dieIds: [number]; target?: Position }
	/** Spin: a Spin die turns the quadrant holding `target` a quarter turn; a Spin with a second Spin or a Wild, a half turn. */
	| { type: 'spin'; dieIds: [number] | [number, number]; target: Position };
