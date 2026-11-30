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
	/** Warp: one die sacrifices your Atom on its element's square (a Wild: any of your Atoms) to pull the Force this far (0: no Warp). */
	warpForce: number;
	/** Warp any of your pieces, not only Atoms: a Rune pulls 1, a Gem 2, an Atom `warpForce`. */
	warpAnyTier: boolean;
	/**
	 * Nuke: two identical elemental dice sacrifice your healthy Atom on their
	 * element's square for Force. It drains your healthy pieces beside it
	 * (they crack) and blasts the enemy along its diagonals.
	 */
	nuke: boolean;
	/** How much Force a Nuke gives: `formation`, 1 and 1 more for each healthy piece of yours beside the Atom (5 at most); or `flat`, `nukeForce`. */
	nukeStrength: 'formation' | 'flat';
	/** A flat Nuke's Force. */
	nukeForce: number;
	/** The pieces a Nuke drains crack. */
	nukeCracks: boolean;
	/** A Nuke fires the Atom's four × rays at the enemy, as an Atom's pulse (what they break moves no Force). */
	nukeBlast: boolean;
	/** The blast's rays pass through your healthy Atoms (with `conduction`). */
	nukeBlastConduction: boolean;
	/** A Wild can stand in for one of a doubles Nuke's dice (two Wilds: any of your Atoms). */
	nukeWild: boolean;
	/**
	 * What a Nuke costs. `doubles`: two identical elemental dice of the Atom's
	 * element (a Wild only with `nukeWild`). `flexible`: any two dice, one of
	 * them the Atom's element or a Wild. `single`: one die of the Atom's
	 * element, or a Wild. `enhanced`: one such die without the blast, or a
	 * doubles Nuke with it.
	 */
	nukeDice: 'doubles' | 'flexible' | 'single' | 'enhanced';
	/** Pulse: one die on your healthy Atom (of its element, or a Wild) fires the Atom's pulse, as a Cast or an Evolve would; the Atom stays. */
	atomPulse: boolean;
	/** Shift: two dice move your healthy piece one square, beside it (never round the edges), onto an empty square. */
	shift: boolean;
	/**
	 * The dice a Shift takes. `element-wild`: an element and a Wild (the piece
	 * on that element's square), or two Wilds (any piece). `wilds`: two Wilds
	 * only. `pair`: any pair, two of an element too.
	 */
	shiftDice: 'element-wild' | 'wilds' | 'pair';
	/** A Shift can also swap the piece with your piece beside it. */
	shiftSwap: boolean;
	/** How many tiers a piece climbs: 4 (v3.13: Rune, Spar, Core, Atom) or 3 (no Core). */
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
 * Named rule sets. `v3.12` is the current draft and the default: v3.11 with
 * the Nuke instead of Warp (one die, its drained pieces left whole), Shift,
 * and Forcebreak at 9. `v3.11` (Formation &
 * Dominion): every piece can be cracked (the next hit breaks it), pulses'
 * × rays reach any tier, only + rays heal, a Pull counts your pieces on the
 * die's element against theirs (once a cycle), the lead alternates, and only
 * the cycle limit ends a game early. `v3.10` is the draft before it: pulses
 * reach only lower tiers, a pair Casts a Gem, any die Pulls 1 (both at once
 * for 2), the Force favors the lead, and a full board or a deadlock end the
 * game. (There is no supply of Runes in any preset now.) Earlier drafts live in git history (tag
 * `meridian-all-presets` for the oldest).
 */
const DRAFTS: Record<'v3.12' | 'v3.11' | 'v3.10', Options> = {
	'v3.12': {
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
		warpForce: 0,
		warpAnyTier: false,
		nuke: true,
		nukeStrength: 'formation',
		nukeForce: 3,
		nukeCracks: false,
		nukeBlast: true,
		nukeBlastConduction: true,
		nukeWild: true,
		nukeDice: 'doubles',
		atomPulse: true,
		shift: true,
		shiftDice: 'element-wild',
		shiftSwap: false,
		tiers: 3,
		cracks: true,
		pulseReach: 'any',
		plusReach: 'any',
		dieAttack: 'crack',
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
	'v3.11': {
		forceTarget: 8,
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
		wildPull: 'best',
		pullLimit: 'cycle',
		pullBoth: false,
		warpForce: 3,
		warpAnyTier: false,
		nuke: false,
		nukeStrength: 'formation',
		nukeForce: 3,
		nukeCracks: true,
		nukeBlast: true,
		nukeBlastConduction: true,
		nukeWild: false,
		nukeDice: 'doubles',
		atomPulse: false,
		shift: false,
		shiftDice: 'element-wild',
		shiftSwap: false,
		tiers: 3,
		cracks: true,
		pulseReach: 'any',
		plusReach: 'any',
		dieAttack: 'crack',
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
	'v3.10': {
		forceTarget: 8,
		layout: 'random',
		draftOrder: 'snake',
		attackForce: 1,
		knockForce: 'all',
		atommate: true,
		atommateHealthy: false,
		castOnElement: true,
		gemCast: true,
		pull: 'flat',
		pullForce: 1,
		pullCap: 4,
		pullHealthyOnly: false,
		pullDice: 'any',
		wildPull: 'best',
		pullLimit: 'die',
		pullBoth: true,
		warpForce: 3,
		warpAnyTier: false,
		nuke: false,
		nukeStrength: 'formation',
		nukeForce: 3,
		nukeCracks: true,
		nukeBlast: true,
		nukeBlastConduction: true,
		nukeWild: false,
		nukeDice: 'doubles',
		atomPulse: false,
		shift: false,
		shiftDice: 'element-wild',
		shiftSwap: false,
		tiers: 3,
		cracks: false,
		pulseReach: 'lower',
		plusReach: 'any',
		dieAttack: 'break',
		cracksPersist: true,
		healFirst: true,
		crackedConduct: false,
		startAtoms: 'random',
		conduction: true,
		wrapPulses: true,
		cycleCap: 12,
		earlyEndings: true,
		leadRule: 'force',
		firstLead: 'light',
	},
};

/**
 * Named rule sets, newest first. `v3.13` (Four Tiers) is the current draft
 * and the default: v3.12 with four tiers (Rune, Spar, Core, Atom) and no
 * cracks. Every hit knocks a piece down a tier (a Rune is gone); a pulse's ×
 * rays reach enemy pieces of its own tier or lower, and its + rays lift any of
 * your pieces below an Atom. The drafts before it are described above.
 */
export const PRESETS: Record<'v3.13' | 'v3.12' | 'v3.11' | 'v3.10', Options> = {
	'v3.13': { ...DRAFTS['v3.12'], tiers: 4, cracks: false, dieAttack: 'break', pulseReach: 'equal' },
	...DRAFTS,
};

/** The current rules draft: the default for new games, and what the variants change. */
export const CURRENT_DRAFT = 'v3.13' as const;

export const DEFAULT_OPTIONS: Options = PRESETS[CURRENT_DRAFT];

/**
 * The current draft's playtest variants, each with one change, to compare in
 * playtests and simulations (A is the draft itself). D has no Nuke (nor
 * Warp): the Force from territory and Breaks alone. H is the first plan's
 * default: no Force for knock-downs. I is a Nuke worth a flat 3.
 */
export const VARIANTS = {
	'A · Dominion': {},
	'B · Aggressive': { knockForce: 'per-pulse' },
	'C · Healthy': { pullHealthyOnly: true },
	'D · Pure': { nuke: false, warpForce: 0 },
	'E · Controlled': { pullCap: 2 },
	'F · Fragile': { cracksPersist: false },
	'G · Readable': { wrapPulses: false },
	'H · Peaceful': { attackForce: 0 },
	'I · Flat Nuke': { nukeStrength: 'flat' },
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
	nukeStrength: ['formation', 'flat'],
	nukeDice: ['doubles', 'flexible', 'single', 'enhanced'],
	shiftDice: ['element-wild', 'wilds', 'pair'],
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
		nukeForce: clamp(o.nukeForce, 0, 9),
	};
}

/**
 * What happened to a square, for highlights: a piece was `cast`, `evolved` a
 * tier, `healed`, `cracked`, `attacked` down a tier, `broken` (a Rune knocked
 * down), `warped` away, `nuked` (an Atom sacrificed in a Nuke), or
 * `drained` by a Nuke beside it, or `shifted` there (from `from`).
 */
export type EffectKind = 'cast' | 'evolved' | 'healed' | 'attacked' | 'broken' | 'warped' | 'cracked' | 'nuked' | 'drained' | 'shifted';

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
	/** Warp: one die sacrifices your Atom (with `warpAnyTier`, any piece) on `target` to pull the Force. */
	| { type: 'warp'; dieId: number; target: Position }
	/** Nuke: one die or two (`nukeDice`) sacrifice your healthy Atom on `target` for Force, draining and blasting around it. */
	| { type: 'nuke'; dieIds: [number] | [number, number]; target: Position }
	/** Pulse: one die fires the pulse of your healthy Atom on `target` (`atomPulse`). */
	| { type: 'pulse'; dieId: number; target: Position }
	/** Shift: two dice move your healthy piece on `target` one square beside it, to `to`. */
	| { type: 'shift'; dieIds: [number, number]; target: Position; to: Position }
	/** Pull: one die (v3.10: or both at once) pulls the Force toward you. */
	| { type: 'pull'; dieIds: [number] | [number, number] };
