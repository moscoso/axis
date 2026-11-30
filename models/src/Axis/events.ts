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
	'Die Drafted',
	'Piece Cast',
	'Pulse Fired',
	'Die Used',
	'Piece Evolved',
	'Piece Healed',
	'Piece Attacked',
	'Piece Cracked',
	'Force Moved',
	'Piece Warped',
	'Atom Nuked',
	'Energy Drained',
	'Piece Shifted',
	'Dice Pulled',
	'Turn Passed',
	'Cycle Ended',
	'Game Ended',
] as const;

export type GameEventType = (typeof GAME_EVENT_TYPES)[number];

/** What changed a piece: a pulse's ray, or a die used on it directly. */
export type EffectCause = 'pulse' | 'direct';

/** What a die does to the piece it is used on: it Evolves your own healthy Rune or Gem, and Attacks an enemy's piece. */
export type DieUse = 'evolve' | 'attack' | 'pulse';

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

/** How many of the pulser's Atoms a ray passed through: every square on its path but the one it stopped on. */
export const atomsPassed = (ray: PulseRay): number => (ray.end === 'edge' ? ray.path.length : Math.max(0, ray.path.length - 1));

interface Payloads {
	/**
	 * `elements`: each square's element. `atoms`: the starting Atoms.
	 * `rngCursor`: draws already used to lay out the board.
	 * `players`: who plays each side at a hosted table; null in local play.
	 */
	'Game Started': {
		seed: number;
		options: Options;
		elements: Element[][];
		atoms: { position: Position; owner: PlayerSide }[];
		rngCursor: number;
		players: Record<PlayerSide, string> | null;
	};
	'Cycle Started': { cycle: number; lead: PlayerSide };
	/** `faces[i]` is the face of die `i`. `rngCursor` is the cursor after the roll. */
	'Dice Rolled': { cycle: number; faces: Face[]; rngCursor: number };
	/** The next decision: `player` drafts or acts at `step` of that phase's order. */
	'Turn Started': { player: PlayerSide; phase: 'draft' | 'act'; step: number };
	/** `forced`: a pick with no choice (the last die, or every die left alike), handed to the player whose pick it was. */
	'Die Drafted': { player: PlayerSide; dieId: number; face: Face; forced: boolean };
	/**
	 * A Cast: a Rune with one die, or a Gem with a pair (`pairDieId` is its
	 * second die). `element` is the die's (or the pair's) element; with `wild`
	 * (a Wild, or two Wilds) the square's. A Pulse Fired follows.
	 */
	'Piece Cast': {
		player: PlayerSide;
		dieId: number;
		pairDieId?: number;
		element: Element;
		position: Position;
		tier: 'rune' | 'gem';
		wild?: boolean;
	};
	/**
	 * A pulse: `+` rays Evolve or heal the pulser's pieces, `×` rays hit enemy
	 * pieces (any tier, or with `pulseReach: 'lower'` only lower tiers than
	 * `tier`, the tier of the piece that fired it). `rays`: each ray's path
	 * through the pulser's Atoms and why it stopped. Effects follow.
	 * `blast`: a Nuke's blast, the × rays of the Atom it sacrificed.
	 */
	'Pulse Fired': { player: PlayerSide; position: Position; rays: PulseRay[]; tier: Tier; blast?: true };
	/**
	 * A die used on a piece of `tier`: `evolve` on the player's own healthy
	 * Rune or Gem (a Piece Evolved and a Pulse Fired follow), `attack` on an
	 * enemy's (a Piece Cracked, or a Piece Attacked and maybe a Force Moved).
	 */
	'Die Used': { player: PlayerSide; dieId: number; face: Face; position: Position; use: DieUse; tier: Tier };
	/** `player`'s piece rose one tier, to `to`, healthy. After a die (`direct`), a Pulse Fired follows. */
	'Piece Evolved': { player: PlayerSide; position: Position; to: Exclude<Tier, 'rune'>; cause: EffectCause };
	/** A + ray healed `player`'s cracked piece of `tier`. Healing never pulses. */
	'Piece Healed': { player: PlayerSide; position: Position; tier: Tier; cause: 'pulse' };
	/**
	 * `player` knocked `owner`'s piece down one tier (a Break), from `from` to
	 * `to`. A Rune has no tier below it: `to` is null, and it breaks and is out
	 * of the game. `cracked`: it stays cracked on its new tier
	 * (`cracksPersist`). A Force Moved may follow (`knockForce`).
	 */
	'Piece Attacked': {
		player: PlayerSide;
		owner: PlayerSide;
		position: Position;
		from: Tier;
		to: Exclude<Tier, 'atom'> | null;
		cause: EffectCause;
		cracked?: boolean;
	};
	/** `player` cracked `owner`'s healthy piece of `tier`, by a die or a pulse: the next hit breaks it. A crack never moves the Force. */
	'Piece Cracked': { player: PlayerSide; owner: PlayerSide; position: Position; tier: Tier; cause: EffectCause };
	/**
	 * The Force moves toward `player`, for an Attack, a Warp or a Pull.
	 * Positive `to` is toward Light. `position` is the square the energy came
	 * from, if any.
	 */
	'Force Moved': {
		player: PlayerSide;
		from: number;
		to: number;
		position?: Position;
		cause: 'attack' | 'warp' | 'pull' | 'nuke';
	};
	/** Warp: one die (`face`) sacrificed `player`'s piece of `tier` (an Atom, unless `warpAnyTier`) on an `element` square. A Force Moved follows. */
	'Piece Warped': { player: PlayerSide; dieId: number; face: Face; element: Element; position: Position; tier: Tier };
	/**
	 * Nuke: one die or two (`faces`) sacrificed `player`'s healthy Atom on an
	 * `element` square, for `force`. What follows comes from the board as it
	 * stood before: an Energy Drained for each piece it drew on, the blast (a
	 * Pulse Fired with `blast`, × rays only, its Breaks moving no Force; none
	 * for an enhanced one-die Nuke), then a Force Moved (cause `nuke`).
	 */
	'Atom Nuked': { player: PlayerSide; dieIds: number[]; faces: Face[]; element: Element; position: Position; force: number };
	/** A Nuke at `into` drew 1 Force from `player`'s healthy piece of `tier` beside it; `cracked`: the piece cracks (`nukeCracks`). */
	'Energy Drained': { player: PlayerSide; position: Position; into: Position; tier: Tier; cracked: boolean };
	/**
	 * Shift: two dice (`faces`) moved `player`'s healthy piece of `tier` from
	 * `from` to `to`, beside it. `swapped`: their piece of that tier was on
	 * `to` and went to `from` (`shiftSwap`). No pulse, no Force.
	 */
	'Piece Shifted': { player: PlayerSide; dieIds: [number, number]; faces: [Face, Face]; from: Position; to: Position; tier: Tier; swapped?: Tier };
	/**
	 * Pull: one die (v3.10: or both; `faces`) pulled the Force `force` toward
	 * `player`. A flat Pull counts `pullForce` for each die; a population or
	 * advantage Pull counts pieces on `element`'s squares (a Wild's is the
	 * player's best). A Force Moved (cause `pull`) follows, unless the Force
	 * was already at its end.
	 */
	'Dice Pulled': { player: PlayerSide; dieIds: number[]; faces: Face[]; force: number; element?: Element };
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
			case 'Piece Cast':
				out.push({ position: { ...e.payload.position }, kind: 'cast', tier: e.payload.tier });
				break;
			case 'Piece Evolved':
				out.push({ position: { ...e.payload.position }, kind: 'evolved', tier: e.payload.to });
				break;
			case 'Piece Healed':
				out.push({ position: { ...e.payload.position }, kind: 'healed', tier: e.payload.tier });
				break;
			case 'Piece Attacked':
				if (e.payload.to) out.push({ position: { ...e.payload.position }, kind: 'attacked', tier: e.payload.to, ...(e.payload.cracked ? { cracked: true } : {}) });
				else out.push({ position: { ...e.payload.position }, kind: 'broken' });
				break;
			case 'Piece Warped':
				out.push({ position: { ...e.payload.position }, kind: 'warped' });
				break;
			case 'Atom Nuked':
				out.push({ position: { ...e.payload.position }, kind: 'nuked', force: e.payload.force });
				break;
			case 'Energy Drained':
				out.push({ position: { ...e.payload.position }, kind: 'drained', tier: e.payload.tier, ...(e.payload.cracked ? { cracked: true } : {}) });
				break;
			case 'Piece Shifted':
				out.push({ position: { ...e.payload.to }, kind: 'shifted', tier: e.payload.tier, from: { ...e.payload.from } });
				if (e.payload.swapped) out.push({ position: { ...e.payload.from }, kind: 'shifted', tier: e.payload.swapped, from: { ...e.payload.to } });
				break;
			case 'Piece Cracked':
				out.push({ position: { ...e.payload.position }, kind: 'cracked', tier: e.payload.tier, cracked: true });
				break;
		}
	}
	return out;
}
