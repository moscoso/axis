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

export type Phase = 'draft' | 'inscribe' | 'game-over';
export type Layout = 'pinwheel' | 'random';
export type DraftOrder = 'alternate' | 'snake';
export type WinReason = 'rift-break' | 'attrition';

/** Playtest knobs from the rulebook's open decisions. */
export interface Options {
	/** Rift Break threshold (rulebook: 6). */
	riftTarget: number;
	/** Runes per player (rulebook: 8). */
	supply: number;
	/** State a newly placed Rune enters in (rulebook: exhausted). */
	runesEnter: RuneState;
	layout: Layout;
	/** alternate = lead, other, lead, other; snake = lead, other, other, lead. */
	draftOrder: DraftOrder;
}

export const DEFAULT_OPTIONS: Options = {
	riftTarget: 6,
	supply: 8,
	runesEnter: 'exhausted',
	layout: 'pinwheel',
	draftOrder: 'alternate',
};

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
	rngSeed: number;
	rngCursor: number;
	options: Options;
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
	log: LogEntry[];
}

/** Actions are always taken by `state.turn`. */
export type Action =
	| { type: 'draft'; dieId: number }
	| { type: 'place'; dieId: number; target: Position; override?: Position }
	| { type: 'aim'; dieId: number; target: Position }
	| { type: 'rally'; dieIds: [number, number] }
	| { type: 'pass'; dieId: number };
