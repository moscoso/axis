import { PlayerSide } from '../Player/Player';
import { Position } from '../Zone/Zone';
import type { MeridianEvent } from './events';

export type { Position };

/**
 * The four elements. On the lines map each Crux owns a row and a column; on
 * the regions map each element owns a region of four squares.
 */
export type Element = 'fire' | 'water' | 'earth' | 'air';
export const ELEMENTS: Element[] = ['fire', 'water', 'earth', 'air'];

/**
 * A die face: one of the four elements, a side color (Aim on the lines map, the
 * Axis in v2.0), or the Wild (v3.5), which matches every element but resonates
 * with none.
 */
export type Face = Element | PlayerSide | 'wild';
/** The faces of a die in v1.x and v2.0. */
export const FACES: Face[] = ['fire', 'water', 'earth', 'air', 'light', 'dark'];
/** The faces of a die in v3.5: one of each element and two Wilds. */
export const CRYSTAL_FACES: Face[] = ['fire', 'water', 'earth', 'air', 'wild', 'wild'];

export const isElement = (face: Face): face is Element => (ELEMENTS as Face[]).includes(face);

export type RuneState = 'active' | 'exhausted';

export interface Rune {
	owner: PlayerSide;
	state: RuneState;
}

export interface Cell {
	position: Position;
	/** Element of the Crux that owns this cell's row. On the regions map, the square's own element. */
	rowElement: Element;
	/** Element of the Crux that owns this cell's column. On the regions map, the square's own element. */
	colElement: Element;
	/** The square's element on the regions map; null on the lines map. */
	region: Element | null;
	/** Set on the four Crux squares, which can never hold a Rune (lines map only). */
	crux: Element | null;
	rune: Rune | null;
	/** v3.5: the side that owns a Crystal on this square. A square holds a Rune, a Crystal or nothing. */
	crystal: PlayerSide | null;
}

export interface Crux {
	element: Element;
	position: Position;
}

export interface Die {
	id: number;
	face: Face;
	/** Who drafted it this round; null while it is still in the pool. */
	owner: PlayerSide | null;
	used: boolean;
}

/** `setup`: no game dealt yet (a hosted table waiting for players). */
export type Phase = 'setup' | 'draft' | 'inscribe' | 'game-over';
/**
 * Lines map: where the Cruxes sit (`quadrants` falls back to `pinwheel`).
 * Regions map: the shape of the four regions. Elements are shuffled onto the
 * quadrants or pinwheel arms (and the arms spin either way); `random`
 * scatters each element's four squares anywhere.
 */
export type Layout = 'pinwheel' | 'random' | 'quadrants';
export type DraftOrder = 'alternate' | 'snake';
export type WinReason = 'rift-break' | 'crux-lock' | 'dominion' | 'attrition' | 'crystals';
/** v3.5: what ended a game decided by Crystals. */
export type CrystalEnding = 'supply' | 'round-cap' | 'full-board' | 'deadlock';
export type MapKind = 'lines' | 'regions';

/** Playtest knobs from the rulebook's open decisions. */
export interface Options {
	/** Rift Break threshold (rulebook: 6). */
	riftTarget: number;
	/** Runes per player (rulebook: 8). */
	supply: number;
	/** State a newly placed Rune enters in. */
	runesEnter: RuneState;
	layout: Layout;
	/**
	 * alternate: draft lead, other, lead, other, then act in the reverse order.
	 * snake: draft lead, other, other, lead, then act lead, other, lead, other.
	 */
	draftOrder: DraftOrder;
	/**
	 * Where an Overflow's energy goes: the Rift (v1.2), or along the line the
	 * charge travelled into that line's Crux dial (v1.3).
	 */
	overflowTo: 'rift' | 'crux';
	/** How far each Crux dial runs toward either side. */
	cruxDial: number;
	/** Crux Lock: hold 3 of the 4 Cruxes right after your opponent acts and you win. */
	cruxLock: boolean;
	/** Dice of an element whose Crux you hold can be placed on any empty square. */
	wildCrux: boolean;
	/** Which Light/Dark dice may push the Rift 1 toward their user instead of Aiming. */
	riftPush: 'off' | 'own' | 'either';
	/**
	 * Attrition: most Active Runes, Rift breaks ties (v1.2); or points: Active
	 * Runes + 2 per Crux held + Rift steps on your side (v1.3).
	 */
	scoring: 'active' | 'points';
	/**
	 * lines (v1.x): elements own rows and columns, each with a Crux square.
	 * regions (v2.0): every square has one element, in four regions of four. A
	 * Rune placed in its own region resonates, and the Axis (one lane per
	 * element) replaces the Rift and the Cruxes. The lines-only options above
	 * (Rift, Cruxes, Aim, runesEnter, scoring) do nothing on the regions map.
	 */
	map: MapKind;
	/** Regions: steps from the axis line to either end of each element's lane. */
	laneLength: number;
	/** Regions: claimed elements needed to win by Dominion. */
	claimsToWin: number;
	/**
	 * v3.5 (regions map only): Crystals and the Rift replace the Axis. Dice show
	 * the four elements and two Wilds; the square a die is used on decides the
	 * action (Inscribe, Activate, Detonate, Strike, Shatter); charging a Charged
	 * Rune crystallizes it; two dice can Transmute a Crystal. The options below
	 * tune it; `riftTarget` and `supply` apply too.
	 */
	crystals: boolean;
	/** v3.5: Rift steps toward the actor per Shatter. */
	shatterRift: number;
	/** v3.5: Rift steps toward the actor per Transmutation. */
	transmuteRift: number;
	/** v3.5: each side's starting Crystal: two random squares, a random square and its mirror, or none. */
	startCrystals: 'random' | 'mirrored' | 'none';
	/** v3.5: pulses pass through their own side's Crystals (otherwise every Crystal stops a ray). */
	conduction: boolean;
	/** v3.5: a die may Shatter an Exhausted enemy Rune directly (otherwise only pulses shatter). */
	directShatter: boolean;
	/** v3.5: crystallizing returns the Rune to its owner's supply. */
	crystalReturnsRune: boolean;
	/** v3.5: the game ends after this many rounds (0: no limit). */
	roundCap: number;
	/** v3.5: the game ends at the end of a round with no empty square. */
	fullBoardEnds: boolean;
	/** v3.5: who leads each round: the side the Rift favors (alternating while it is neutral), or always alternate. */
	leadRule: 'rift' | 'alternate';
	/** v3.5: who leads round 1. */
	firstLead: 'random' | 'light';
}

/** v3.5's options, at their pre-3.5 values: off for every earlier preset. */
const NO_CRYSTALS = {
	crystals: false,
	shatterRift: 1,
	transmuteRift: 2,
	startCrystals: 'none',
	conduction: true,
	directShatter: true,
	crystalReturnsRune: false,
	roundCap: 0,
	fullBoardEnds: true,
	leadRule: 'alternate',
	firstLead: 'light',
} as const;

const LINES = { map: 'lines', laneLength: 3, claimsToWin: 2, ...NO_CRYSTALS } as const;

/**
 * Named rule sets. `v3.5` (Crystals and the Rift) is the current draft and the
 * default; `v2.0` is the Axis design; `v1.3` and `v1.2` are the earlier lines
 * builds.
 */
export const PRESETS: Record<'v3.5' | 'v2.0' | 'v1.3' | 'v1.2', Options> = {
	'v3.5': {
		riftTarget: 4,
		supply: 12,
		runesEnter: 'active',
		layout: 'random',
		draftOrder: 'snake',
		overflowTo: 'crux',
		cruxDial: 2,
		cruxLock: false,
		wildCrux: false,
		riftPush: 'off',
		scoring: 'active',
		map: 'regions',
		laneLength: 3,
		claimsToWin: 2,
		crystals: true,
		shatterRift: 1,
		transmuteRift: 2,
		startCrystals: 'random',
		conduction: true,
		directShatter: true,
		crystalReturnsRune: false,
		roundCap: 12,
		fullBoardEnds: true,
		leadRule: 'rift',
		firstLead: 'random',
	},
	'v2.0': {
		riftTarget: 6,
		supply: 8,
		runesEnter: 'active',
		layout: 'pinwheel',
		draftOrder: 'alternate',
		overflowTo: 'crux',
		cruxDial: 2,
		cruxLock: false,
		wildCrux: false,
		riftPush: 'off',
		scoring: 'active',
		map: 'regions',
		laneLength: 3,
		claimsToWin: 2,
		...NO_CRYSTALS,
	},
	'v1.3': {
		riftTarget: 6,
		supply: 8,
		runesEnter: 'active',
		layout: 'pinwheel',
		draftOrder: 'alternate',
		overflowTo: 'crux',
		cruxDial: 2,
		cruxLock: true,
		wildCrux: true,
		riftPush: 'own',
		scoring: 'points',
		...LINES,
	},
	'v1.2': {
		riftTarget: 6,
		supply: 8,
		runesEnter: 'exhausted',
		layout: 'pinwheel',
		draftOrder: 'alternate',
		overflowTo: 'rift',
		cruxDial: 2,
		cruxLock: false,
		wildCrux: false,
		riftPush: 'off',
		scoring: 'active',
		...LINES,
	},
};

export const DEFAULT_OPTIONS: Options = PRESETS['v3.5'];

export type EffectKind =
	| 'placed'
	| 'charged'
	| 'overflow'
	| 'exhausted'
	| 'shattered'
	| 'override'
	| 'crystallized'
	| 'detonated'
	| 'transmuted';

/** One thing that happened to one square during the latest action (for UI highlights). */
export interface CellEffect {
	position: Position;
	kind: EffectKind;
}

export interface LogEntry {
	round: number;
	player: PlayerSide | null;
	text: string;
}

export interface State {
	/** 4×4 grid, indexed board[row][col]. */
	board: Cell[][];
	cruxes: Crux[];
	round: number;
	/** The round's lead: picks first, inscribes second. */
	lead: PlayerSide;
	phase: Phase;
	/** This round's four dice. */
	dice: Die[];
	/** The side whose decision it is (draft pick or inscription). */
	turn: PlayerSide;
	/** Index into the current phase's order of play. */
	step: number;
	supply: Record<PlayerSide, number>;
	/** Runes shattered or detonated: out of the game for good. */
	lost: Record<PlayerSide, number>;
	/** Positive toward Light, negative toward Dark. */
	rift: number;
	/**
	 * Each Crux's dial, from −cruxDial (Dark) to +cruxDial (Light). A Crux is
	 * held by the side its dial leans toward; 0 is neutral.
	 */
	cruxDials: Record<Element, number>;
	/**
	 * Regions: each element's lane on the Axis, from −laneLength (Dark) to
	 * +laneLength (Light), starting on the axis line at 0.
	 */
	lanes: Record<Element, number>;
	/** Regions: who claimed each element (its lane reached their end and locked there). */
	claims: Record<Element, PlayerSide | null>;
	rngSeed: number;
	rngCursor: number;
	options: Options;
	/** Who plays each side when the game is hosted at a table; null in local play. */
	players: Record<PlayerSide, string> | null;
	winner: PlayerSide | 'draw' | null;
	winReason: WinReason | null;
	/**
	 * What the latest `applyAction` (or `createGame`) did, in resolution order,
	 * including the automatic steps after it: forced last pick, auto-skips, the
	 * round's end and the next roll.
	 */
	lastEvents: MeridianEvent[];
	/** Per-square highlights for the same action, derived from `lastEvents`. */
	lastEffects: CellEffect[];
}

/** Actions are always taken by `state.turn`. */
export type Action =
	| { type: 'draft'; dieId: number }
	| { type: 'place'; dieId: number; target: Position; override?: Position }
	| { type: 'aim'; dieId: number; target: Position }
	/** Lines: push the Rift. Regions: move `element`'s lane one step toward the die's color. */
	| { type: 'push'; dieId: number; element?: Element }
	| { type: 'rally'; dieIds: [number, number] }
	/**
	 * v3.5: a die on an existing Rune. The Rune decides what happens: your
	 * Exhausted one Activates, your Charged one Detonates, an enemy Charged one is
	 * Struck, an enemy Exhausted one is Shattered.
	 */
	| { type: 'target'; dieId: number; target: Position }
	/** v3.5: both dice, as a matching pair, sacrifice your Crystal on `target` to move the Rift. */
	| { type: 'transmute'; dieIds: [number, number]; target: Position }
	| { type: 'pass'; dieId: number };
