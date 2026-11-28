import { PlayerSide } from '../Player/Player';
import { CellEffect, CrystalEnding, Element, Face, Options, Position, RuneState, WinReason } from './types';

/**
 * Meridian domain events, in the style of `GAME_EVENT_TYPES`: when Meridian goes
 * online, each one becomes an `AppEvent<MeridianEventType, Payload>` subclass
 * 1:1 (same `type` string, same `payload`). The store assigns `eventNumber`,
 * `aggregateID` and `timestamp`, so the engine leaves them out.
 *
 * Internal names: a Rune is an Exhausted Rune, a Gem a Charged (active) Rune,
 * an Atom a Crystal, and the Force the Rift. "Charged" and "Crystallized" are
 * Evolves; "Exhausted", "Shattered" and "Cracked" are knock-downs.
 */
export const MERIDIAN_EVENT_TYPES = [
	'Game Started',
	'Round Started',
	'Dice Rolled',
	'Turn Started',
	'Die Drafted',
	'Rune Placed',
	'Pulse Fired',
	'Rune Charged',
	'Rune Exhausted',
	'Rune Shattered',
	'Rift Moved',
	'Rune Targeted',
	'Rune Crystallized',
	'Crystal Transmuted',
	'Crystal Cracked',
	'Dice Passed',
	'Round Ended',
	'Game Ended',
] as const;

export type MeridianEventType = (typeof MERIDIAN_EVENT_TYPES)[number];

/** What changed a piece: a pulse's ray, or a die used on it directly. */
export type EffectCause = 'pulse' | 'direct';

/**
 * What a die does to the piece it is used on, decided by the piece:
 * `activate` Evolves your Rune to a Gem, `forge` your Gem to an Atom;
 * `strike` knocks an enemy Gem to a Rune, `shatter` breaks an enemy Rune and
 * `crack` knocks an enemy Atom to a Gem.
 */
export type TargetEffect = 'activate' | 'forge' | 'strike' | 'shatter' | 'crack';

/**
 * One ray of a pulse. `path` runs outward from the source: any of the
 * pulser's Atoms it passed through, then the square it stopped on (absent
 * when it ran off the board). `end` says why it stopped.
 */
export interface PulseRay {
	direction: { row: number; col: number };
	path: Position[];
	end: 'edge' | 'empty' | 'blocked' | 'unaffected' | 'effect';
}

interface Payloads {
	/**
	 * `regions`: each square's element. `crystals`: the starting Atoms.
	 * `rngCursor`: draws already used to lay out the board.
	 * `players`: who plays each side at a hosted table; null in local play.
	 */
	'Game Started': {
		seed: number;
		options: Options;
		regions: Element[][];
		crystals: { position: Position; owner: PlayerSide }[];
		rngCursor: number;
		players: Record<PlayerSide, string> | null;
	};
	/** A new cycle. */
	'Round Started': { round: number; lead: PlayerSide };
	/** `faces[i]` is the face of die `i`. `rngCursor` is the cursor after the roll. */
	'Dice Rolled': { round: number; faces: Face[]; rngCursor: number };
	/** The next decision: `player` drafts (draft) or acts (inscribe) at `step` of that phase's order. */
	'Turn Started': { player: PlayerSide; phase: 'draft' | 'inscribe'; step: number };
	/** `forced`: the last die in the pool, handed to the player whose pick it was. */
	'Die Drafted': { player: PlayerSide; dieId: number; face: Face; forced: boolean };
	/**
	 * A Cast: a Rune (`exhausted`) with one die, or a Gem (`active`) with a
	 * pair (`pairDieId` is its second die). `element` is the die's (or the
	 * pair's) element; with `wild` (a Wild, or two Wilds) the square's. A Pulse
	 * Fired follows.
	 */
	'Rune Placed': {
		player: PlayerSide;
		dieId: number;
		pairDieId?: number;
		element: Element;
		position: Position;
		state: RuneState;
		wild?: boolean;
	};
	/**
	 * A pulse: `+` rays Evolve the pulser's pieces, `×` rays attack enemy pieces
	 * of a lower tier than `shape`, the tier that fired it. `rays`: each ray's
	 * path through the pulser's Atoms and why it stopped. Effects follow.
	 */
	'Pulse Fired': { player: PlayerSide; position: Position; rays: PulseRay[]; shape: 'rune' | 'gem' | 'atom' };
	/** A Rune Evolved into a Gem. */
	'Rune Charged': { player: PlayerSide; position: Position; cause: EffectCause };
	/** A Gem knocked down to a Rune. `player` caused it; `owner` owns the piece. A Rift Moved follows. */
	'Rune Exhausted': { player: PlayerSide; owner: PlayerSide; position: Position; cause: EffectCause };
	/** A Rune knocked down: it breaks and is out of the game. A Rift Moved follows. */
	'Rune Shattered': { player: PlayerSide; owner: PlayerSide; position: Position; cause: EffectCause };
	/**
	 * The Force moves toward `player`: `strike`, a knock-down; `transmute`, a
	 * Warp; `pass`, dice passed with no move. Positive `to` is toward Light.
	 * `position` is the square the energy came from, if any.
	 */
	'Rift Moved': {
		player: PlayerSide;
		from: number;
		to: number;
		position?: Position;
		cause: 'strike' | 'transmute' | 'pass';
	};
	/**
	 * A die used on a piece; `effect` is what the piece made of it. Its events
	 * follow (an Evolve and a Pulse Fired, or a knock-down and a Rift Moved).
	 */
	'Rune Targeted': { player: PlayerSide; dieId: number; face: Face; position: Position; effect: TargetEffect };
	/** A Gem Evolved into `owner`'s Atom: by a pulse, or (`forged`) by a die, when a Pulse Fired follows. */
	'Rune Crystallized': { player: PlayerSide; owner: PlayerSide; position: Position; forged?: boolean };
	/** Warp: a pair sacrificed `player`'s Atom on an `element` square. A Rift Moved follows. */
	'Crystal Transmuted': { player: PlayerSide; dieIds: [number, number]; element: Element; position: Position };
	/** An enemy Atom knocked down to a Gem of `owner`'s. A Rift Moved follows. */
	'Crystal Cracked': { player: PlayerSide; owner: PlayerSide; position: Position };
	/**
	 * A player with no move at all spends every die they hold; `auto`: the
	 * engine did it for them. A Rift Moved (cause `pass`) follows: `passForce` a die.
	 */
	'Dice Passed': { player: PlayerSide; dieIds: number[]; faces: Face[]; auto: boolean };
	/** The end of a cycle. */
	'Round Ended': { round: number };
	/**
	 * `crystals`: the Atoms each side owned. `ending`: what ended a game
	 * decided by Atoms. `line`: an Atommate's four Atoms, in order.
	 */
	'Game Ended': {
		winner: PlayerSide | 'draw';
		reason: WinReason;
		rift: number;
		crystals: Record<PlayerSide, number>;
		ending?: CrystalEnding;
		line?: Position[];
	};
}

export type MeridianEventPayload<T extends MeridianEventType> = Payloads[T];

/** One event: `{ type, payload }`, discriminated on `type`. */
export type MeridianEventOf<T extends MeridianEventType> = { type: T; payload: Payloads[T] };

export type MeridianEvent = { [T in MeridianEventType]: MeridianEventOf<T> }[MeridianEventType];

const EFFECT_KIND: Partial<Record<MeridianEventType, CellEffect['kind']>> = {
	'Rune Placed': 'placed',
	'Rune Charged': 'charged',
	'Rune Exhausted': 'exhausted',
	'Rune Shattered': 'shattered',
	'Rune Crystallized': 'crystallized',
	'Crystal Transmuted': 'transmuted',
	'Crystal Cracked': 'cracked',
};

/** The per-square highlights (`State.lastEffects`) that a run of events adds up to. */
export function effectsOf(events: MeridianEvent[]): CellEffect[] {
	const out: CellEffect[] = [];
	for (const e of events) {
		const kind = e.type === 'Rune Crystallized' && e.payload.forged ? 'forged' : EFFECT_KIND[e.type];
		const position = 'position' in e.payload ? e.payload.position : undefined;
		if (kind && position) out.push({ position: { ...position }, kind });
	}
	return out;
}
