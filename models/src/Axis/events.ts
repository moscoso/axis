import { PlayerSide } from '../Player/Player';
import { CellEffect, Element, Ending, Face, Options, Position, Tier, WinReason } from './types';

/**
 * AXIS domain events. Online, each one travels as a `GameAppEvent`
 * (Game/AxisArbiter.ts) with the same `type` and `payload`; the store assigns
 * `eventNumber`, `aggregateID` and `timestamp`, so the engine leaves them out.
 */
export const GAME_EVENT_TYPES = [
	'Game Started',
	'Cycle Started',
	'Dice Rolled',
	'Turn Started',
	'Die Picked',
	'Piece Seeded',
	'Wave Fired',
	'Die Used',
	'Piece Grown',
	'Piece Hacked',
	'Force Moved',
	'Ring Orbited',
	'Quadrant Spun',
	'Force Step Broken',
	'Atom Pulled',
	'Atom Nuked',
	'Dice Pulled',
	'Turn Passed',
	'Cycle Ended',
	'Game Ended',
] as const;

export type GameEventType = (typeof GAME_EVENT_TYPES)[number];

/** What changed a piece: a die on it (`direct`), or a ray (`wave`). */
export type EffectCause = 'wave' | 'direct';

/** What a die does to the piece it is used on: it Grows your own piece. (A Seed, on an empty square, is a Piece Seeded.) */
export type DieUse = 'grow';

/**
 * One ray of a wave. `path` runs outward from the source: the squares of
 * the player's Cores and Atoms that conducted it, then the square it stopped
 * on (none when it ran off the board; its own source when it came all the way
 * round). An Atom's rays warp: a step off one edge comes back in at the
 * other. `end` says why it stopped.
 */
export interface WaveRay {
	direction: { row: number; col: number };
	path: Position[];
	end: 'edge' | 'empty' | 'blocked' | 'unaffected' | 'effect';
}

/** How many squares a ray passed through (the Cores and Atoms that conducted it) before it stopped. */
export const passedThrough = (ray: WaveRay): number => (ray.end === 'edge' ? ray.path.length : Math.max(0, ray.path.length - 1));

interface Payloads {
	/**
	 * `elements`: each square's element. `runes`: each side's starting Rune.
	 * `rngCursor`: draws already used to lay out the board. `players`: who
	 * plays each side at a hosted table; null in local play.
	 */
	'Game Started': {
		seed: number;
		options: Options;
		elements: Element[][];
		runes: { position: Position; owner: PlayerSide }[];
		rngCursor: number;
		players: Record<PlayerSide, string> | null;
	};
	'Cycle Started': { cycle: number; lead: PlayerSide };
	/**
	 * `faces[i]` is the face of die `i`. `horizon`: the next cycle's faces,
	 * shown now (`horizon: on`; empty otherwise and in the last cycle), and
	 * under the Horizon this cycle's `faces` are the ones the last roll showed.
	 * `rngCursor` is the cursor after the roll.
	 */
	'Dice Rolled': { cycle: number; faces: Face[]; horizon: Face[]; rngCursor: number };
	/** The next decision: `player` picks or acts at `step` of that phase's order. */
	'Turn Started': { player: PlayerSide; phase: 'pick' | 'act'; step: number };
	/** `forced`: a pick with no choice (the last die, every die left alike, or every die when the dice are rolled, not drafted), handed to the player whose pick it was. */
	'Die Picked': { player: PlayerSide; dieId: number; face: Face; forced: boolean };
	/**
	 * A new piece on an empty square, of `tier`, set by `allies`: the
	 * player's pieces around it that it drew on. Nothing follows it. `element`
	 * is the die's; with `wild` (a Wild) the square's.
	 */
	'Piece Seeded': {
		player: PlayerSide;
		dieId: number;
		element: Element;
		position: Position;
		tier: Tier;
		allies: Position[];
		wild?: boolean;
	};
	/**
	 * A wave from a piece of `tier`: `+` rays lift the source's pieces, `×`
	 * rays drop enemy pieces. `rays`: each ray's squares and why it stopped.
	 * Effects follow. `blast`: a Nuke's, a `nova`: its rays went to all
	 * eight squares around, each lifting yours and dropping theirs.
	 */
	'Wave Fired': { player: PlayerSide; position: Position; rays: WaveRay[]; tier: Tier; blast?: true; nova?: true };
	/** A lifting ray of the wave from `from` reached (or passed through) `player`'s Atom at `position`, which can't rise, and pulled the Force 1. After a wave's pulls, one Force Moved (cause `pull`) for them all, unless the Force is at its end. */
	'Atom Pulled': { player: PlayerSide; position: Position; from: Position };
	/**
	 * A die used to Grow the player's own piece of `tier`: a Piece Grown
	 * follows, unless it is an Atom; then the wave its tier sends.
	 */
	'Die Used': {
		player: PlayerSide;
		dieId: number;
		face: Face;
		position: Position;
		use: DieUse;
		tier: Tier;
	};
	/** `player`'s piece rose one tier, to `to`. After a die (`direct`), the wave its old tier sends may follow. */
	'Piece Grown': { player: PlayerSide; position: Position; to: Exclude<Tier, 'rune'>; cause: EffectCause };
	/**
	 * `player` knocked `owner`'s piece down one tier, from `from` to `to`. A
	 * Rune has no tier below it: `to` is null, and it is Void, out of the game.
	 */
	'Piece Hacked': {
		player: PlayerSide;
		owner: PlayerSide;
		position: Position;
		from: Tier;
		to: Exclude<Tier, 'atom'> | null;
		cause: EffectCause;
	};
	/**
	 * The Force moves toward `player`, for a Pull (a die's, or Atoms a ray
	 * reached) or a Nuke. Positive `to` is toward Light. `position` is the
	 * square the energy came from, if any.
	 */
	'Force Moved': {
		player: PlayerSide;
		from: number;
		to: number;
		position?: Position;
		cause: 'pull' | 'nuke';
	};
	/**
	 * Spin: `player`'s dice (`faces`: a Spin, or a Spin with a second Spin or
	 * a Wild) turned the quadrant of `squares` (clockwise from its top left,
	 * as the board is stored) `turns` quarter turns clockwise, each square
	 * moving with its element and its piece. `moves`: where each piece went.
	 * Nothing else follows but a win, if it made a line of four Atoms.
	 */
	/** A Spin: the quadrant's `squares` turn `turns` quarter turns clockwise, carrying `moves`; then the piece of `tier` on `position` fires from `to` (its Wave Fired follows). */
	'Quadrant Spun': {
		player: PlayerSide;
		dieIds: number[];
		faces: Face[];
		squares: Position[];
		turns: 1 | 2;
		moves: { from: Position; to: Position }[];
		position: Position;
		to: Position;
		tier: Tier;
	};
	/** Orbit: at the cycle's end the outer ring turned one step clockwise, its squares (their elements) and every piece on them (`moves`) together. */
	'Ring Orbited': { cycle: number; moves: { from: Position; to: Position }[] };
	/** `player`'s Atom Nuke broke a step off their side of the Force track; they now win at `target`. */
	'Force Step Broken': { player: PlayerSide; target: number };
	/**
	 * Nuke: a pair (`faces`) sacrificed `player`'s piece of `tier` (absent:
	 * an Atom) on an `element` square, for `force`. What follows comes from the
	 * board as it stood before: its nova (a Wave Fired with `blast`, its Hacks
	 * moving no Force), any Atoms it pulled, then a Force Moved (cause `nuke`)
	 * and, for an Atom, a Force Step Broken.
	 */
	'Atom Nuked': { player: PlayerSide; dieIds: number[]; faces: Face[]; element: Element; position: Position; force: number; tier?: Exclude<Tier, 'atom'> };
	/**
	 * Pull: one die (`faces`) pulled the Force `force` toward `player`: an
	 * element's die by the player's pieces on `element`'s squares, a Wild 1. A
	 * Force Moved (cause `pull`) follows, unless the Force was already at its
	 * end.
	 */
	/** `position` and `tier`: the piece the Pull took off the board (`pull: piece`). */
	'Dice Pulled': { player: PlayerSide; dieIds: number[]; faces: Face[]; force: number; element?: Element; position?: Position; tier?: Tier };
	/** `player` holds dice but has no move at `step`: their action is passed over (there is no Discard). */
	'Turn Passed': { player: PlayerSide; step: number };
	'Cycle Ended': { cycle: number };
	/**
	 * `atoms`: the Atoms each side owned. `ending`: what ended a game decided
	 * by Atoms. `line`: an Atommate's four Atoms, in order.
	 */
	'Game Ended': {
		winner: PlayerSide | 'draw';
		reason: WinReason;
		force: number;
		atoms: Record<PlayerSide, number>;
		ending?: Ending;
		line?: Position[];
	};
}

export type GameEventPayload<T extends GameEventType> = Payloads[T];

/** One event: `{ type, payload }`, discriminated on `type`. */
export type GameEventOf<T extends GameEventType> = { type: T; payload: Payloads[T] };

export type GameEvent = { [T in GameEventType]: GameEventOf<T> }[GameEventType];

/** The engine's plain event for a stored one (the store's fields dropped). */
export const toEngineEvent = (e: { type?: string; payload?: unknown }): GameEvent => ({ type: e.type, payload: e.payload }) as GameEvent;

/** The per-square highlights (`State.lastEffects`) that a run of events adds up to. */
export function effectsOf(events: GameEvent[]): CellEffect[] {
	const out: CellEffect[] = [];
	for (const e of events) {
		switch (e.type) {
			case 'Piece Seeded':
				out.push({ position: { ...e.payload.position }, kind: 'seeded', tier: e.payload.tier });
				break;
			case 'Piece Grown':
				out.push({ position: { ...e.payload.position }, kind: 'grown', tier: e.payload.to });
				break;
			case 'Piece Hacked':
				if (e.payload.to) out.push({ position: { ...e.payload.position }, kind: 'hacked', tier: e.payload.to });
				else out.push({ position: { ...e.payload.position }, kind: 'voided' });
				break;
			case 'Atom Nuked':
				out.push({ position: { ...e.payload.position }, kind: 'nuked', force: e.payload.force });
				break;
			case 'Atom Pulled':
				out.push({ position: { ...e.payload.position }, kind: 'pulled', tier: 'atom' });
				break;
			case 'Quadrant Spun':
				for (const m of e.payload.moves) out.push({ position: { ...m.to }, kind: 'spun' });
				break;
		}
	}
	return out;
}
