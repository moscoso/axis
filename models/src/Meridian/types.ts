import { PlayerSide } from '../Player/Player';
import { Position } from '../Zone/Zone';
import type { MeridianEvent } from './events';

export type { Position };

/** The four Meridian elements. Each Crux owns one, along its row and column. */
export type Element = 'fire' | 'water' | 'earth' | 'air';
export const ELEMENTS: Element[] = ['fire', 'water', 'earth', 'air'];

/** A die face: one of the four elements, or a side color used for Aim. */
export type Face = Element | PlayerSide;
export const FACES: Face[] = ['fire', 'water', 'earth', 'air', 'light', 'dark'];

export const isElement = (face: Face): face is Element => (ELEMENTS as Face[]).includes(face);

export type RuneState = 'active' | 'exhausted';

export interface Rune {
	owner: PlayerSide;
	state: RuneState;
}

export interface Cell {
	position: Position;
	/** Element of the Crux that owns this cell's row. */
	rowElement: Element;
	/** Element of the Crux that owns this cell's column. */
	colElement: Element;
	/** Set on the four Crux squares, which can never hold a Rune. */
	crux: Element | null;
	rune: Rune | null;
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
export type Layout = 'pinwheel' | 'random';
export type DraftOrder = 'alternate' | 'snake';
export type WinReason = 'rift-break' | 'crux-lock' | 'attrition';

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
}

/** Named rule sets. `v1.3` is the current design; `v1.2` is the previous playtest build. */
export const PRESETS: Record<'v1.3' | 'v1.2', Options> = {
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
	},
};

export const DEFAULT_OPTIONS: Options = PRESETS['v1.3'];

export type EffectKind = 'placed' | 'charged' | 'overflow' | 'exhausted' | 'shattered' | 'override';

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
	/** Positive toward Light, negative toward Dark. */
	rift: number;
	/**
	 * Each Crux's dial, from −cruxDial (Dark) to +cruxDial (Light). A Crux is
	 * held by the side its dial leans toward; 0 is neutral.
	 */
	cruxDials: Record<Element, number>;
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
	| { type: 'push'; dieId: number }
	| { type: 'rally'; dieIds: [number, number] }
	| { type: 'pass'; dieId: number };
