import { PlayerSide } from '../Player/Player';
import { CellEffect, CrystalEnding, Crux, Element, Face, Options, Position, RuneState, WinReason } from './types';

/**
 * Meridian domain events, in the style of `GAME_EVENT_TYPES`: when Meridian goes
 * online, each one becomes an `AppEvent<MeridianEventType, Payload>` subclass
 * 1:1 (same `type` string, same `payload`). The store assigns `eventNumber`,
 * `aggregateID` and `timestamp`, so the engine leaves them out.
 */
export const MERIDIAN_EVENT_TYPES = [
	'Game Started',
	'Round Started',
	'Dice Rolled',
	'Turn Started',
	'Die Drafted',
	'Rune Placed',
	'Pulse Fired',
	'Rune Aimed',
	'Rift Pushed',
	'Rallied',
	'Rune Charged',
	'Overflow',
	'Crux Charged',
	'Rune Exhausted',
	'Rune Shattered',
	'Rift Moved',
	'Lane Pushed',
	'Lane Moved',
	'Element Claimed',
	'Rune Targeted',
	'Rune Detonated',
	'Rune Crystallized',
	'Crystal Transmuted',
	'Crystal Built',
	'Crystal Cracked',
	'Die Skipped',
	'Dice Passed',
	'Round Ended',
	'Game Ended',
] as const;

export type MeridianEventType = (typeof MERIDIAN_EVENT_TYPES)[number];

/** What made a Rune move on its ladder. `direct`: a die used on it (v3.5 Activate, Strike, Shatter). */
export type EffectCause = 'pulse' | 'aim' | 'rally' | 'direct';

/** v3.5: what a die does to the Rune it is used on, decided by the Rune. */
/** `crack` (v3.7): a die on an enemy Atom knocks it down to a Gem. */
export type TargetEffect = 'activate' | 'detonate' | 'forge' | 'strike' | 'shatter' | 'crack';

/**
 * v3.5: one ray of a pulse. `path` runs outward from the source: any of the
 * pulser's Crystals it passed through, then the square it stopped on (absent
 * when it ran off the board). `end` says why it stopped.
 */
export interface PulseRay {
	direction: { row: number; col: number };
	path: Position[];
	end: 'edge' | 'empty' | 'blocked' | 'unaffected' | 'effect';
}

interface Payloads {
	/**
	 * `rngCursor`: draws already used to lay out the board.
	 * `regions`: each square's element on the regions map (`cruxes` is then
	 * empty); absent on the lines map.
	 * `players`: who plays each side at a hosted table; null in local play.
	 */
	'Game Started': {
		seed: number;
		options: Options;
		cruxes: Crux[];
		regions?: Element[][];
		/** v3.5: the starting Crystals. */
		crystals?: { position: Position; owner: PlayerSide }[];
		rngCursor: number;
		players: Record<PlayerSide, string> | null;
	};
	'Round Started': { round: number; lead: PlayerSide };
	/** `faces[i]` is the face of die `i`. `rngCursor` is the cursor after the roll. */
	'Dice Rolled': { round: number; faces: Face[]; rngCursor: number };
	/** The next decision: `player` drafts (draft) or acts (inscribe) at `step` of that phase's order. */
	'Turn Started': { player: PlayerSide; phase: 'draft' | 'inscribe'; step: number };
	/** `forced`: the last die in the pool, handed to the player whose pick it was. */
	'Die Drafted': { player: PlayerSide; dieId: number; face: Face; forced: boolean };
	/**
	 * `override` is the player's Rune exhausted to place off-line (see its Rune
	 * Exhausted). `resonant` (regions map): the die matched the square's
	 * element, so the Rune entered Active and its pulse can shatter.
	 * `wild` (v3.5): placed with a Wild, so `element` is the square's element; it
	 * never resonates.
	 */
	'Rune Placed': {
		player: PlayerSide;
		dieId: number;
		/** v3.8: the second die of a pair that Cast a Gem. */
		pairDieId?: number;
		element: Element;
		position: Position;
		state: RuneState;
		override?: Position;
		resonant?: boolean;
		wild?: boolean;
	};
	/**
	 * A pulse: `+` to orthogonal friends, `×` to diagonal enemies. Effects follow.
	 * `rays` (v3.5): each ray's path through the pulser's Crystals and why it stopped.
	 */
	/** `queen` (v3.6): fired from a Crystal, so every ray both charges and attacks. */
	/** `shape` (v3.7): the tier that fired it: a Rune (+ charges only), a Gem (+ charges, × attacks) or an Atom (`queen`: both, all rays). */
	'Pulse Fired': { player: PlayerSide; position: Position; rays?: PulseRay[]; queen?: boolean; shape?: 'rune' | 'gem' | 'atom' };
	/** A Light or Dark die used on one Rune. Its single effect follows. */
	'Rune Aimed': { player: PlayerSide; dieId: number; face: PlayerSide; position: Position };
	/** A Light or Dark die spent on the Rift instead of a Rune. A Rift Moved follows. */
	/** A Light/Dark die (lines) or a Wild (v3.6) spent to push the Rift. A Rift Moved follows. */
	'Rift Pushed': { player: PlayerSide; dieId: number; face: PlayerSide | 'wild' };
	/** Two same-element dice. A Rune Charged follows for each flipped Rune. */
	'Rallied': { player: PlayerSide; dieIds: [number, number]; element: Element; flipped: number };
	'Rune Charged': { player: PlayerSide; position: Position; cause: EffectCause };
	/**
	 * An already Active Rune charged again. With `element` set, the energy runs
	 * down that line into its Crux and a Crux Charged follows; otherwise a Rift
	 * Moved follows.
	 */
	'Overflow': { player: PlayerSide; position: Position; cause: Exclude<EffectCause, 'rally'>; element?: Element };
	/**
	 * A Crux dial turned toward `player` (`to` equals `from` when it was already
	 * at its limit). Positive is toward Light. `position` is the Crux square.
	 */
	'Crux Charged': { player: PlayerSide; element: Element; position: Position; from: number; to: number };
	/** `player` caused it; `owner` owns the Rune (the same side for an Override). */
	'Rune Exhausted': {
		player: PlayerSide;
		owner: PlayerSide;
		position: Position;
		cause: Exclude<EffectCause, 'rally'> | 'override';
	};
	/** An Exhausted Rune hit again: removed from the game. A Rift Moved follows. */
	'Rune Shattered': { player: PlayerSide; owner: PlayerSide; position: Position; cause: Exclude<EffectCause, 'rally'> };
	/**
	 * Always one step toward `player`. Positive `to` is toward Light. `position`
	 * is the square the energy came from; a push has none.
	 */
	'Rift Moved': {
		player: PlayerSide;
		from: number;
		to: number;
		position?: Position;
		/** `crystal`: a pulse reached the pulser's own Crystals (v3.6), one step per Crystal by default. */
		cause: 'overflow' | 'shatter' | 'push' | 'transmute' | 'crystal' | 'strike' | 'pass';
	};
	/**
	 * Regions: a Light or Dark die moves `element`'s lane one step toward the
	 * die's color (`face`), whoever uses it. A Lane Moved follows.
	 */
	'Lane Pushed': { player: PlayerSide; dieId: number; face: PlayerSide; element: Element };
	/**
	 * Regions: one step of an element's lane toward `toward`, caused by
	 * `player`. Positive is toward Light. `position` is the square of the
	 * Overflow or Shatter that moved it; a push has none. Claimed lanes never move.
	 */
	'Lane Moved': {
		player: PlayerSide;
		toward: PlayerSide;
		element: Element;
		from: number;
		to: number;
		position?: Position;
		cause: 'overflow' | 'shatter' | 'push';
	};
	/** Regions: a lane reached `player`'s end, so they claim its element and the lane locks. */
	'Element Claimed': { player: PlayerSide; element: Element };
	/**
	 * v3.5: a die used on an existing Rune; `effect` is what the Rune made of it.
	 * The effect's events follow (Rune Charged and a Pulse Fired, Rune Detonated
	 * and a Pulse Fired, Rune Exhausted, or Rune Shattered and a Rift Moved).
	 */
	'Rune Targeted': { player: PlayerSide; dieId: number; face: Face; position: Position; effect: TargetEffect };
	/** v3.5: `player` sacrificed their own Charged Rune; it is out of the game. A Pulse Fired from its square follows. */
	'Rune Detonated': { player: PlayerSide; position: Position };
	/**
	 * v3.5: a Charged Rune charged again by its own side's pulse became a Crystal
	 * owned by `owner`. `returned`: the Rune went back to its owner's supply.
	 */
	/** A Charged Rune becomes its owner's Crystal: charged again by a pulse (Fuse) or, with `forged`, by a die (Forge, v3.6). */
	'Rune Crystallized': { player: PlayerSide; owner: PlayerSide; position: Position; returned: boolean; forged?: boolean };
	/** v3.5: a pair of dice sacrificed `player`'s Crystal on an `element` square. A Rift Moved follows. */
	'Crystal Transmuted': { player: PlayerSide; dieIds: [number, number]; element: Element; position: Position };
	/** v3.6: a matching pair Builds `player`'s Crystal on an empty square of `element`, using a Rune. A Pulse Fired follows. */
	'Crystal Built': { player: PlayerSide; dieIds: [number, number]; element: Element; position: Position };
	/** v3.6: an attacking ray cracks `owner`'s Crystal back into a Drained Rune of theirs. */
	'Crystal Cracked': { player: PlayerSide; owner: PlayerSide; position: Position; to?: RuneState };
	/** `auto`: the engine skipped it because the die had no legal use. */
	'Die Skipped': { player: PlayerSide; dieId: number; face: Face; auto: boolean };
	/** v3.8: a player with no move at all spends every die they hold. A Rift Moved (cause `pass`) follows: `passForce` steps a die. */
	'Dice Passed': { player: PlayerSide; dieIds: number[]; faces: Face[]; auto: boolean };
	'Round Ended': { round: number };
	/**
	 * `score` is set when the game ended by Attrition under points scoring.
	 * `axis` (regions map): elements claimed, lanes leaning each way (claims
	 * included) and their total lean (positive toward Light).
	 */
	'Game Ended': {
		winner: PlayerSide | 'draw';
		reason: WinReason;
		rift: number;
		active: Record<PlayerSide, number>;
		cruxes: Record<PlayerSide, number>;
		score?: Record<PlayerSide, number>;
		axis?: { claims: Record<PlayerSide, number>; leaning: Record<PlayerSide, number>; lean: number };
		/** v3.5: Crystals each side owned, and what ended a game decided by them. */
		crystals?: Record<PlayerSide, number>;
		ending?: CrystalEnding;
		/** An Alignment win: the winner's four Atoms in a line, in order. */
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
	'Overflow': 'overflow',
	'Rune Shattered': 'shattered',
	'Rune Crystallized': 'crystallized',
	'Rune Detonated': 'detonated',
	'Crystal Transmuted': 'transmuted',
	'Crystal Built': 'built',
	'Crystal Cracked': 'cracked',
};

/** The per-square highlights (`State.lastEffects`) that a run of events adds up to. */
export function effectsOf(events: MeridianEvent[]): CellEffect[] {
	const out: CellEffect[] = [];
	for (const e of events) {
		if (e.type === 'Rune Exhausted') {
			out.push({ position: { ...e.payload.position }, kind: e.payload.cause === 'override' ? 'override' : 'exhausted' });
			continue;
		}
		const kind = e.type === 'Rune Crystallized' && e.payload.forged ? 'forged' : EFFECT_KIND[e.type];
		const position = 'position' in e.payload ? e.payload.position : undefined;
		if (kind && position) out.push({ position: { ...position }, kind });
	}
	return out;
}
