import { PlayerSide } from '../Player/Player';
import { Position } from '../Zone/Zone';
import type { MeridianEvent } from './events';

export type { Position };

/** The four elements. Each owns four squares of the board (its region). */
export type Element = 'fire' | 'water' | 'earth' | 'air';
export const ELEMENTS: Element[] = ['fire', 'water', 'earth', 'air'];

/** A die face: one of the four elements, or the Wild, which counts as any element. */
export type Face = Element | 'wild';
/** The six faces of a die: one of each element and two Wilds. */
export const FACES: Face[] = ['fire', 'water', 'earth', 'air', 'wild', 'wild'];

export const isElement = (face: Face): face is Element => (ELEMENTS as Face[]).includes(face);

/**
 * A piece's tier below an Atom: `exhausted` is a Rune (tier 1) and `active` a
 * Gem (tier 2). An Atom (tier 3) is a square's `crystal`. The engine keeps
 * these internal names; players see Rune, Gem and Atom.
 */
export type RuneState = 'active' | 'exhausted';

export interface Rune {
	owner: PlayerSide;
	state: RuneState;
}

export interface Cell {
	position: Position;
	/** The square's element. */
	region: Element;
	/** A Rune or Gem on the square. */
	rune: Rune | null;
	/** The side that owns an Atom on this square. A square holds a Rune, a Gem, an Atom or nothing. */
	crystal: PlayerSide | null;
}

export interface Die {
	id: number;
	face: Face;
	/** Who drafted it this cycle; null while it is still in the pool. */
	owner: PlayerSide | null;
	used: boolean;
}

/** `setup`: no game dealt yet (a hosted table waiting for players). `inscribe`: the act phase. */
export type Phase = 'setup' | 'draft' | 'inscribe' | 'game-over';
/**
 * The shape of the four regions. Elements are shuffled onto the quadrants or
 * the pinwheel arms (and the arms spin either way); `random` scatters each
 * element's four squares anywhere.
 */
export type Layout = 'pinwheel' | 'random' | 'quadrants';
export type DraftOrder = 'alternate' | 'snake';
/**
 * `rift-break`: Forcebreak, the Force (the engine's Rift) at its end.
 * `alignment`: Atommate, four Atoms in a line. `crystals`: the most Atoms
 * when the game ends.
 */
export type WinReason = 'rift-break' | 'alignment' | 'crystals';
/** What ended a game decided by Atoms. */
export type CrystalEnding = 'supply' | 'round-cap' | 'full-board' | 'deadlock';

/** Playtest knobs from the rulebook's open decisions. */
export interface Options {
	/** Forcebreak: the Force (the engine's Rift) reaching this on your side wins. */
	riftTarget: number;
	/** Runes per player. */
	supply: number;
	layout: Layout;
	/**
	 * alternate: draft lead, other, lead, other, then act in the reverse order.
	 * snake: draft lead, other, other, lead, then act lead, other, lead, other.
	 */
	draftOrder: DraftOrder;
	/** Force steps toward the attacker per knock-down, by a die or a ray. */
	strikeRift: number;
	/** Atommate: four of your Atoms in a full row, column or long diagonal win at once. */
	alignmentWin: boolean;
	/** A die plays only on its own element's squares (a Wild anywhere), a pair's Gem only on its element's (two Wilds anywhere). */
	castOnElement: boolean;
	/** Force per die when a player Passes, spending every die they hold. */
	passForce: number;
	/** A player may Pass on any turn; otherwise only with no move at all. */
	passAnytime: boolean;
	/** Warp: a pair sacrifices your Atom on its element's square (two Wilds: any Atom) for this much Force (0: no Warp). */
	transmuteRift: number;
	/** Each side's starting Atom: two random squares, a random square and its mirror, or none. */
	startCrystals: 'random' | 'mirrored' | 'none';
	/** Pulses pass through their own side's Atoms (otherwise every Atom stops a ray). */
	conduction: boolean;
	/** The game ends after this many cycles (0: no limit). */
	roundCap: number;
	/** The game ends at the end of a cycle with no empty square. */
	fullBoardEnds: boolean;
	/** Who leads each cycle: the side the Force favors (alternating while it is even), or always alternate. */
	leadRule: 'rift' | 'alternate';
	/** Who leads cycle 1. */
	firstLead: 'random' | 'light';
}

/**
 * Named rule sets. `v3.8` is the current draft and the default: the tiers
 * (every piece pulses + and ×, attacks only reach a lower tier), one die Casts
 * a Rune and a pair a Gem, every die plays on its own element's squares, and
 * only attacks, Warps and Passes move the Force. Earlier drafts live in git
 * history (tag `meridian-all-presets`).
 */
export const PRESETS: Record<'v3.8', Options> = {
	'v3.8': {
		riftTarget: 8,
		supply: 9,
		layout: 'random',
		draftOrder: 'snake',
		strikeRift: 1,
		alignmentWin: true,
		castOnElement: true,
		passForce: 1,
		passAnytime: true,
		transmuteRift: 2,
		startCrystals: 'random',
		conduction: true,
		roundCap: 12,
		fullBoardEnds: true,
		leadRule: 'rift',
		firstLead: 'light',
	},
};

export const DEFAULT_OPTIONS: Options = PRESETS['v3.8'];

/** What happened to a square, for highlights. */
export type EffectKind = 'placed' | 'charged' | 'exhausted' | 'shattered' | 'crystallized' | 'forged' | 'cracked' | 'transmuted';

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
	/** The cycle. */
	round: number;
	/** The cycle's lead: drafts first. */
	lead: PlayerSide;
	phase: Phase;
	/** This cycle's four dice. */
	dice: Die[];
	/** The side whose decision it is (a draft pick or an action). */
	turn: PlayerSide;
	/** Index into the current phase's order of play. */
	step: number;
	supply: Record<PlayerSide, number>;
	/** Runes broken: out of the game for good. */
	lost: Record<PlayerSide, number>;
	/** The Force: positive toward Light, negative toward Dark. */
	rift: number;
	rngSeed: number;
	rngCursor: number;
	options: Options;
	/** Who plays each side when the game is hosted at a table; null in local play. */
	players: Record<PlayerSide, string> | null;
	winner: PlayerSide | 'draw' | null;
	winReason: WinReason | null;
	/**
	 * What the latest `applyAction` (or `createGame`) did, in resolution order,
	 * including the automatic steps after it: the forced last pick, Passes, the
	 * cycle's end and the next roll.
	 */
	lastEvents: MeridianEvent[];
	/** Per-square highlights for the same action, derived from `lastEvents`. */
	lastEffects: CellEffect[];
}

/** Actions are always taken by `state.turn`. */
export type Action =
	| { type: 'draft'; dieId: number }
	/** Cast a Rune with one die on an empty square. */
	| { type: 'place'; dieId: number; target: Position }
	/** A die on a piece: Evolve your Rune or Gem, or Attack any enemy piece. The piece decides which. */
	| { type: 'target'; dieId: number; target: Position }
	/** Warp: both dice, as a pair, sacrifice your Atom on `target` to move the Force. */
	| { type: 'transmute'; dieIds: [number, number]; target: Position }
	/** Both dice, as a pair, Cast a Gem on the empty square `target`. */
	| { type: 'build'; dieIds: [number, number]; target: Position }
	/** No move at all: every die held is spent for Force. */
	| { type: 'pass'; dieId: number };
