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

/**
 * A piece's tier, lowest to highest: Rune, Spar (`gem`, the Gem before
 * v3.13), Core and Atom. With three tiers (`tiers: 3`, before v3.13) there
 * is no Core: a Spar grows straight into an Atom.
 */
export type Tier = 'rune' | 'gem' | 'core' | 'atom';
/** The tiers from lowest to highest. */
export const TIERS: Tier[] = ['rune', 'gem', 'core', 'atom'];

export interface Piece {
	owner: PlayerSide;
	tier: Tier;
	/**
	 * Cracked: the next hit breaks it, whatever hits it. Only a + ray heals it,
	 * and a cracked piece never pulses (dice can't evolve it). Absent: healthy.
	 */
	cracked?: boolean;
}

export interface Cell {
	position: Position;
	/** The square's element. */
	element: Element;
	/** The Rune, Gem or Atom on the square, if any. */
	piece: Piece | null;
}

export interface Die {
	id: number;
	face: Face;
	/** Who drafted it this cycle; null while it is still in the pool. */
	owner: PlayerSide | null;
	used: boolean;
	/** It was used for a Pull (with `pullLimit: 'cycle'`, one Pull a cycle). */
	pulled?: boolean;
}

/** `setup`: no game dealt yet (a hosted table waiting for players). `act`: players use the dice they drafted. */
export type Phase = 'setup' | 'draft' | 'act' | 'game-over';
/**
 * The shape of the four regions. Elements are shuffled onto the quadrants or
 * the pinwheel arms (and the arms spin either way); `random` scatters each
 * element's four squares anywhere.
 */
export type Layout = 'pinwheel' | 'random' | 'quadrants';
export type DraftOrder = 'alternate' | 'snake';
/**
 * `forcebreak`: the Force at its end. `atommate`: four Atoms in a line.
 * `atoms`: the most Atoms when the game ends.
 */
export type WinReason = 'forcebreak' | 'atommate' | 'atoms';
/** What ended a game decided by Atoms. */
export type Ending = 'cycle-cap' | 'full-board' | 'deadlock';

/** Playtest knobs from the rulebook's open decisions. */
export interface Options {
	/** Forcebreak: the Force reaching this on your side wins. The track ends there. */
	forceTarget: number;
	layout: Layout;
	/**
	 * alternate: draft lead, other, lead, other, then act in the reverse order.
	 * snake: draft lead, other, other, lead, then act lead, other, lead, other.
	 */
	draftOrder: DraftOrder;
	/** Force steps toward the attacker per knock-down (a Break; 0: none). A crack alone never moves the Force. */
	attackForce: number;
	/**
	 * Which knock-downs move the Force: `all` (by a die or a ray), `pulses`
	 * (a ray's only), or `per-pulse` (one `attackForce` for each pulse that
	 * knocks anything down, however many).
	 */
	knockForce: 'all' | 'pulses' | 'per-pulse';
	/** Atommate: four of your Atoms in a full row, column or long diagonal win at once. */
	atommate: boolean;
	/** Atommate takes four healthy Atoms: a cracked Atom breaks the line. */
	atommateHealthy: boolean;
	/** A die plays only on its own element's squares (a Wild anywhere), a pair's Gem only on its element's (two Wilds anywhere). */
	castOnElement: boolean;
	/** A pair (two of an element, an element and a Wild, or two Wilds) can Cast a Gem, with both dice in one action. */
	gemCast: boolean;
	/**
	 * How far a Pull moves the Force. `flat`: `pullForce` for each die.
	 * `population`: your pieces on the die's element's squares. `advantage`:
	 * your pieces there minus theirs. A Wild uses your best element. A Pull
	 * of 0 or less can't be made.
	 */
	pull: 'flat' | 'population' | 'advantage';
	/** Flat Pulls: the Force for each die. */
	pullForce: number;
	/** The most a population or advantage Pull moves the Force (1 to 4). */
	pullCap: number;
	/** Population and advantage count healthy pieces only. */
	pullHealthyOnly: boolean;
	/** Which dice can Pull: any, elemental dice only, or Wilds only. */
	pullDice: 'any' | 'elemental' | 'wild';
	/** What a Wild Pulls (population and advantage Pulls): a flat `one`, always open; or its `best` element, as an elemental die there would. */
	wildPull: 'one' | 'best';
	/** How often you can Pull: once a cycle, or with every die. */
	pullLimit: 'cycle' | 'die';
	/** v3.10: both your dice can Pull together, as one action. */
	pullBoth: boolean;
	/** How many tiers a piece climbs: 4 (Rune, Spar, Core, Atom) or 3 (no Core). */
	tiers: 3 | 4;
	/**
	 * A hit on a healthy piece can crack it (v3.11, v3.12: the next hit
	 * breaks it, and a + ray heals it). Off, every hit knocks a piece down a
	 * tier at once (v3.10, v3.13).
	 */
	cracks: boolean;
	/**
	 * Which enemy pieces a pulse's × rays reach: `any` tier (with cracks, an
	 * equal or higher tier is cracked and a lower one breaks), the pulser's
	 * tier or lower (`equal`, v3.13), or only `lower` tiers than the
	 * pulser's (v3.10: a Rune's × reaches nothing, and enemy Atoms are walls).
	 */
	pulseReach: 'any' | 'equal' | 'lower';
	/** Which of your pieces a pulse's + rays lift a tier: `any` below an Atom, or only those `lower` than the pulser. */
	plusReach: 'any' | 'lower';
	/** A die on an enemy piece: `crack` cracks a healthy piece and breaks a cracked one; `break` breaks it at once (v3.10). */
	dieAttack: 'crack' | 'break';
	/** A cracked piece that breaks stays cracked on its new tier (a cracked Rune that breaks is gone). */
	cracksPersist: boolean;
	/** A + ray heals a cracked piece instead of evolving it (otherwise it evolves it, whole again). */
	healFirst: boolean;
	/** Rays pass through your cracked Atoms too. Otherwise a cracked Atom stops a ray, and a + ray heals it. */
	crackedConduct: boolean;
	/** Each side's starting Atom: two random squares, a random square and its mirror, or none. */
	startAtoms: 'random' | 'mirrored' | 'none';
	/** Pulses pass through their own side's Atoms (otherwise every Atom stops a ray). */
	conduction: boolean;
	/**
	 * Pulse rays wrap around the board's edges, as on a torus: a ray leaving one
	 * edge comes back in at the other, for at most three steps. Atommate's lines
	 * do not wrap.
	 */
	wrapPulses: boolean;
	/** The game ends after this many cycles, `CYCLE_CAP.min` to `CYCLE_CAP.max`. */
	cycleCap: number;
	/** v3.10: the game also ends at the end of a cycle when the board is full, or nobody could ever use a die on the board again. */
	earlyEndings: boolean;
	/** Who leads each cycle: `alternate`; the side the Force favors (`force`); or the side it is against (`trailing`). An even Force alternates. */
	leadRule: 'force' | 'alternate' | 'trailing';
	/** Who leads cycle 1. */
	firstLead: 'random' | 'light';
}

/** The cycle limit's range. Nothing else ends a game decided by Atoms since v3.11, so there is always one. */
export const CYCLE_CAP = { min: 12, max: 99 } as const;

/**
 * The rules. `v3.14` is the current draft, and the only one the engine
 * plays: four tiers (Rune, Spar, Core, Atom) with no cracks, and two Atom
 * moves. Warp: one die of the Atom's element (or a Wild) moves your Atom to
 * an empty square beside it (round the edges), where it waves. Nuke: a pair
 * of its element (a Wild stands in for either die) sacrifices it for 1 Force
 * and 1 more for each of your pieces beside it, and blasts its diagonals.
 * The drafts before it (v3.10 to v3.13: the old Warp, Shift, the Atom Pulse,
 * the Nuke's variants) are in git history, tag `axis-presets-v3.10-v3.13`,
 * and their rulebooks in docs/.
 */
export const PRESETS: Record<'v3.14', Options> = {
	'v3.14': {
		forceTarget: 9,
		layout: 'random',
		draftOrder: 'snake',
		attackForce: 1,
		knockForce: 'all',
		atommate: true,
		atommateHealthy: false,
		castOnElement: true,
		gemCast: false,
		pull: 'advantage',
		pullForce: 1,
		pullCap: 4,
		pullHealthyOnly: false,
		pullDice: 'any',
		wildPull: 'one',
		pullLimit: 'cycle',
		pullBoth: false,
		tiers: 4,
		cracks: false,
		pulseReach: 'equal',
		plusReach: 'any',
		dieAttack: 'break',
		cracksPersist: true,
		healFirst: true,
		crackedConduct: false,
		startAtoms: 'random',
		conduction: true,
		wrapPulses: true,
		cycleCap: 16,
		earlyEndings: false,
		leadRule: 'alternate',
		firstLead: 'light',
	},
};

/** The current rules draft: the default for new games, and what the variants change. */
export const CURRENT_DRAFT = 'v3.14' as const;

export const DEFAULT_OPTIONS: Options = PRESETS[CURRENT_DRAFT];

/**
 * The current draft's playtest variants, each with one change, to compare in
 * playtests and simulations (A is the draft itself). E is the first plan's
 * default: no Force for knock-downs.
 */
export const VARIANTS = {
	'A · Dominion': {},
	'B · Aggressive': { knockForce: 'per-pulse' },
	'C · Controlled': { pullCap: 2 },
	'D · Readable': { wrapPulses: false },
	'E · Peaceful': { attackForce: 0 },
} as const satisfies Record<string, Partial<Options>>;

export type VariantName = keyof typeof VARIANTS;

/** The values each option with a fixed set of choices may take. */
export const OPTION_CHOICES = {
	layout: ['pinwheel', 'random', 'quadrants'],
	draftOrder: ['alternate', 'snake'],
	knockForce: ['all', 'pulses', 'per-pulse'],
	pull: ['flat', 'population', 'advantage'],
	pullDice: ['any', 'elemental', 'wild'],
	wildPull: ['one', 'best'],
	pullLimit: ['cycle', 'die'],
	tiers: [3, 4],
	pulseReach: ['any', 'equal', 'lower'],
	plusReach: ['any', 'lower'],
	dieAttack: ['crack', 'break'],
	startAtoms: ['random', 'mirrored', 'none'],
	leadRule: ['force', 'alternate', 'trailing'],
	firstLead: ['random', 'light'],
} as const satisfies { [K in keyof Options]?: readonly Options[K][] };

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(n)));

/**
 * `options` as a whole, valid rule set: a missing or ill-typed option, or a
 * choice that doesn't exist, takes its default; numbers stay in range (a
 * cycle limit of 0, "none" before v3.11, becomes the longest).
 */
export function normalizeOptions(options: Partial<Options> = {}): Options {
	const out = { ...DEFAULT_OPTIONS } as Record<string, unknown>;
	for (const [key, value] of Object.entries(options)) {
		if (!(key in DEFAULT_OPTIONS) || typeof value !== typeof DEFAULT_OPTIONS[key as keyof Options]) continue;
		const choices = (OPTION_CHOICES as Record<string, readonly unknown[]>)[key];
		if (choices && !choices.includes(value)) continue;
		out[key] = value;
	}
	const o = out as unknown as Options;
	return {
		...o,
		cycleCap: o.cycleCap <= 0 ? CYCLE_CAP.max : clamp(o.cycleCap, CYCLE_CAP.min, CYCLE_CAP.max),
		pullCap: clamp(o.pullCap, 1, 4),
		forceTarget: clamp(o.forceTarget, 1, 99),
	};
}

/**
 * What happened to a square, for highlights: a piece was `cast`, `evolved` a
 * tier, `healed`, `cracked`, `attacked` down a tier, `broken` (a Rune knocked
 * down), `warped` there (an Atom, from `from`), `nuked` (an Atom
 * sacrificed in a Nuke), or `drained` by a Nuke beside it.
 */
export type EffectKind = 'cast' | 'evolved' | 'healed' | 'attacked' | 'broken' | 'warped' | 'cracked' | 'nuked' | 'drained';

/** One thing that happened to one square during the latest action (for UI highlights). */
export interface CellEffect {
	position: Position;
	kind: EffectKind;
	/** The piece's tier afterwards, when one is left on the square. */
	tier?: Tier;
	/** The piece is cracked afterwards. */
	cracked?: boolean;
	/** `nuked`: the Force the Nuke gives. */
	force?: number;
	/** `shifted`: the square the piece came from. */
	from?: Position;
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
	/** The cycle's lead: drafts first. */
	lead: PlayerSide;
	phase: Phase;
	/** This cycle's four dice. */
	dice: Die[];
	/** The side whose decision it is (a draft pick or an action). */
	turn: PlayerSide;
	/** Index into the current phase's order of play. */
	step: number;
	/** Runes broken: out of the game for good. */
	lost: Record<PlayerSide, number>;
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
	| { type: 'draft'; dieId: number }
	/** Cast a Rune with one die on the empty square `target`. */
	| { type: 'cast-rune'; dieId: number; target: Position }
	/** Both dice, as a pair, Cast a Gem on the empty square `target`. */
	| { type: 'cast-gem'; dieIds: [number, number]; target: Position }
	/** Evolve your Rune or Gem on `target` one tier with one die. */
	| { type: 'evolve'; dieId: number; target: Position }
	/** Attack the enemy piece on `target` one tier down with one die. */
	| { type: 'attack'; dieId: number; target: Position }
	/** Warp: one die of its element moves your Atom on `target` to `to`, an empty square beside it (round the edges), where it waves. */
	| { type: 'warp'; dieId: number; target: Position; to: Position }
	/** Nuke: a pair of its element sacrifices your Atom on `target` for Force, blasting its diagonals. */
	| { type: 'nuke'; dieIds: [number, number]; target: Position }
	/** Pull: one die (v3.10: or both at once) pulls the Force toward you. */
	| { type: 'pull'; dieIds: [number] | [number, number] };
