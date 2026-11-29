import { PlayerSide } from '../Player/Player';
import type { MeridianEvent } from './events';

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

/** A piece's tier: a Rune is the lowest, a Gem the middle and an Atom the highest. */
export type Tier = 'rune' | 'gem' | 'atom';
/** The tiers from lowest to highest. */
export const TIERS: Tier[] = ['rune', 'gem', 'atom'];

export interface Piece {
	owner: PlayerSide;
	tier: Tier;
	/**
	 * Hits it has taken in its tier, with toughness (see `Options.damage`):
	 * enough knock it down a tier. Cleared when it changes tier.
	 */
	cracks?: number;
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
export type Ending = 'supply' | 'cycle-cap' | 'full-board' | 'deadlock';

/** Playtest knobs from the rulebook's open decisions. */
export interface Options {
	/** Forcebreak: the Force reaching this on your side wins. */
	forceTarget: number;
	/** Runes per player. */
	supply: number;
	layout: Layout;
	/**
	 * alternate: draft lead, other, lead, other, then act in the reverse order.
	 * snake: draft lead, other, other, lead, then act lead, other, lead, other.
	 */
	draftOrder: DraftOrder;
	/** Force steps toward the attacker per Attack, by a die or a ray. */
	attackForce: number;
	/** Atommate: four of your Atoms in a full row, column or long diagonal win at once. */
	atommate: boolean;
	/** A die plays only on its own element's squares (a Wild anywhere), a pair's Gem only on its element's (two Wilds anywhere). */
	castOnElement: boolean;
	/** Pull: each die pulls the Force this far toward you, whatever its face (a Wild no further). One die, or both at once. */
	pullForce: number;
	/** Warp: one die sacrifices your Atom on its element's square (a Wild: any of your Atoms) to pull the Force this far (0: no Warp). */
	warpForce: number;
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
	/** The game ends after this many cycles (0: no limit). */
	cycleCap: number;
	/** The game ends at the end of a cycle with no empty square. */
	fullBoardEnds: boolean;
	/** Who leads each cycle: the side the Force favors (alternating while it is even), or always alternate. */
	leadRule: 'force' | 'alternate';
	/** Who leads cycle 1. */
	firstLead: 'random' | 'light';
	/**
	 * How pieces take damage (a playtest rule; see `toughness` and
	 * `hitDamage` in moves.ts). Every hit moves the Force `attackForce`.
	 * - `tiers` (v3.10): a hit knocks a piece down a tier; a pulse's × ray
	 *   reaches only lower tiers.
	 * - `toughness`: a tier takes as many hits as its rank to drop (a Rune 1,
	 *   a Gem 2, an Atom 3); short of that, a hit cracks it. A die hits for
	 *   `dieDamage`, a pulse for 1 and 1 more for each tier it stands above
	 *   its target; × rays reach any enemy piece, Atoms included.
	 */
	damage: 'tiers' | 'toughness';
	/** Toughness: how many hits a die Attack lands (in `tiers` a die knocks a piece down at once). */
	dieDamage: 1 | 2;
	/**
	 * Strike (a playtest rule): one die on your own Atom (its square's
	 * element, or a Wild) makes it fire its four × rays, as an Atom's pulse,
	 * and the Atom stays. Legal only when a ray would hit. Runes and Gems
	 * already attack whenever they Evolve, with a stronger pulse.
	 */
	strike: boolean;
}

/**
 * Named rule sets. `v3.10` is the current draft and the default: the tiers
 * (every piece pulses + and ×, attacks only reach a lower tier), every die
 * plays on its own element's squares, and one die does one thing: Cast a Rune
 * on an empty square, Evolve your Rune or Gem, Warp your Atom, Attack an enemy
 * piece, or Pull the Force. A Gem takes a pair, and a Pull can take both dice.
 * A Pull counts dice, not faces. Pulses wrap around the board's edges. Only
 * Attacks, Warps and Pulls move the Force. v3.9 (a Wild pulled 2), v3.8 (Pass,
 * a pair's Warp, pulses stopped at the edge) and earlier drafts live in git
 * history (tag `meridian-all-presets` for the oldest).
 */
export const PRESETS: Record<'v3.10', Options> = {
	'v3.10': {
		forceTarget: 8,
		supply: 9,
		layout: 'random',
		draftOrder: 'snake',
		attackForce: 1,
		atommate: true,
		castOnElement: true,
		pullForce: 1,
		warpForce: 3,
		startAtoms: 'random',
		conduction: true,
		wrapPulses: true,
		cycleCap: 12,
		fullBoardEnds: true,
		leadRule: 'force',
		firstLead: 'light',
		damage: 'tiers',
		dieDamage: 1,
		strike: false,
	},
};

export const DEFAULT_OPTIONS: Options = PRESETS['v3.10'];

/**
 * What happened to a square, for highlights: a piece was `cast`, `evolved` a
 * tier, `attacked` down a tier, `broken` (a Rune attacked) or `warped` away.
 */
export type EffectKind = 'cast' | 'evolved' | 'attacked' | 'broken' | 'warped' | 'cracked';

/** One thing that happened to one square during the latest action (for UI highlights). */
export interface CellEffect {
	position: Position;
	kind: EffectKind;
	/** The piece's tier afterwards, when one is left on the square. */
	tier?: Tier;
	/** `cracked`: its hits now, of the toughness that knocks it down. */
	cracks?: number;
	toughness?: number;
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
	supply: Record<PlayerSide, number>;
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
	lastEvents: MeridianEvent[];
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
	/** Strike: one die makes your Atom on `target` fire its × rays (with `Options.strike`). */
	| { type: 'strike'; dieId: number; target: Position }
	/** Warp: one die sacrifices your Atom on `target` to pull the Force. */
	| { type: 'warp'; dieId: number; target: Position }
	/** Pull: one die, or both at once, pull the Force toward you. */
	| { type: 'pull'; dieIds: [number] | [number, number] };
