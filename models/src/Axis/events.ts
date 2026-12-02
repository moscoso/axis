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
	'Piece Healed',
	'Piece Hacked',
	'Piece Chipped',
	'Force Moved',
	'Atom Warped',
	'Square Warped',
	'Pieces Swapped',
	'Storm Raged',
	'Ring Orbited',
	'Force Step Broken',
	'Atom Pulled',
	'Atom Nuked',
	'Energy Drained',
	'Dice Pulled',
	'Turn Passed',
	'Cycle Ended',
	'Game Ended',
] as const;

export type GameEventType = (typeof GAME_EVENT_TYPES)[number];

/** What changed a piece: a wave's ray, or a die used on it directly. */
/** What changed a piece: a die on it (`direct`), a ray (`wave`), feeding a Fusion Seed (`fusion`) or a Storm (`storm`). */
export type EffectCause = 'wave' | 'direct' | 'fusion' | 'storm';

/** What a die does to the piece it is used on: it Grows your own healthy Rune or Spar, and Hacks an enemy's piece. (A Seed, on an empty square, is a Piece Seeded.) */
export type DieUse = 'grow' | 'hack';

/**
 * One ray of a wave. `path` runs outward from the source: any of the
 * source's Atoms it passed through, then the square it stopped on (absent
 * when it ran off the board). `end` says why it stopped.
 */
export interface WaveRay {
	direction: { row: number; col: number };
	path: Position[];
	end: 'edge' | 'empty' | 'blocked' | 'unaffected' | 'effect';
}

/** How many of the source's Atoms a ray passed through: every square on its path but the one it stopped on. */
export const atomsPassed = (ray: WaveRay): number => (ray.end === 'edge' ? ray.path.length : Math.max(0, ray.path.length - 1));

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
		/** Each side's starting Rune (`startRune`); absent without one. */
		runes?: { position: Position; owner: PlayerSide }[];
		rngCursor: number;
		players: Record<PlayerSide, string> | null;
	};
	'Cycle Started': { cycle: number; lead: PlayerSide };
	/** `faces[i]` is the face of die `i`. `rngCursor` is the cursor after the roll. */
	'Dice Rolled': { cycle: number; faces: Face[]; rngCursor: number };
	/** The next decision: `player` picks or acts at `step` of that phase's order. */
	'Turn Started': { player: PlayerSide; phase: 'pick' | 'act'; step: number };
	/** `forced`: a pick with no choice (the last die, or every die left alike), handed to the player whose pick it was. */
	'Die Picked': { player: PlayerSide; dieId: number; face: Face; forced: boolean };
	/**
	 * A new piece on an empty square. v3.16's Seed: of any `tier`, set by
	 * `allies`, the player's pieces around it that it drew on (contested,
	 * less `enemies`, the other side's around it); nothing follows it. Before: a Rune with one die, or a Spar with a pair
	 * (`pairDieId` is its second die), and a Wave Fired follows. `grow`: a
	 * v3.15 Grow on an empty square, the cycle's Grow. `element` is the die's
	 * (or the pair's) element; with `wild` (a Wild, or two Wilds) the square's.
	 */
	'Piece Seeded': {
		player: PlayerSide;
		dieId: number;
		pairDieId?: number;
		element: Element;
		position: Position;
		tier: Tier;
		wild?: boolean;
		grow?: true;
		allies?: Position[];
		enemies?: Position[];
	};
	/**
	 * A wave: `+` rays Grow or heal the source's pieces, `×` rays hit enemy
	 * pieces (any tier, or with `waveReach: 'lower'` only lower tiers than
	 * `tier`, the tier of the piece that fired it). `rays`: each ray's path
	 * through the source's Atoms and why it stopped. Effects follow.
	 * `blast`: a Nuke's blast, the × rays of the Atom it sacrificed.
	 */
	/** `nova` (Grow by tier, an Atom): the rays went to all eight squares around, each lifting yours and dropping theirs. */
	'Wave Fired': { player: PlayerSide; position: Position; rays: WaveRay[]; tier: Tier; blast?: true; nova?: true };
	/** `atomsPull`: a ray of the wave from `from` reached `player`'s Atom at `position`, which can't rise, and pulled the Force 1. After a wave's pulls, one Force Moved (cause `pull`) for them all, unless the Force is at its end. */
	'Atom Pulled': { player: PlayerSide; position: Position; from: Position };
	/**
	 * A die used on a piece of `tier`: `grow` on the player's own healthy
	 * piece (a Piece Grown, unless it is an Atom, then a Wave Fired), `hack`
	 * on an enemy's (a Piece Chipped, or a Piece Hacked and maybe a Force
	 * Moved; in v3.15 its × rays, a Wave Fired, follow).
	 */
	'Die Used': {
		player: PlayerSide;
		dieId: number;
		face: Face;
		position: Position;
		use: DieUse;
		tier: Tier;
		/** A Hack from the player's own piece (`waves: 'split'`): its × rays follow, and the piece stays as it is. */
		from?: true;
	};
	/** `player`'s piece rose one tier, to `to`, healthy. After a die (`direct`), a Wave Fired follows. */
	'Piece Grown': { player: PlayerSide; position: Position; to: Exclude<Tier, 'rune'>; cause: EffectCause };
	/** A + ray healed `player`'s chipped piece of `tier`. Healing never waves. */
	'Piece Healed': { player: PlayerSide; position: Position; tier: Tier; cause: 'wave' };
	/**
	 * `player` knocked `owner`'s piece down one tier (a Break), from `from` to
	 * `to`. A Rune has no tier below it: `to` is null, and it breaks and is out
	 * of the game. `chipped`: it stays chipped on its new tier
	 * (`chipsPersist`). A Force Moved may follow (`knockForce`).
	 */
	'Piece Hacked': {
		player: PlayerSide;
		owner: PlayerSide;
		position: Position;
		from: Tier;
		to: Exclude<Tier, 'atom'> | null;
		cause: EffectCause;
		chipped?: boolean;
	};
	/** `player` chipped `owner`'s healthy piece of `tier`, by a die or a wave: the next hit breaks it. A chip never moves the Force. */
	'Piece Chipped': { player: PlayerSide; owner: PlayerSide; position: Position; tier: Tier; cause: EffectCause };
	/**
	 * The Force moves toward `player`, for a Hack, a Warp or a Pull.
	 * Positive `to` is toward Light. `position` is the square the energy came
	 * from, if any.
	 */
	'Force Moved': {
		player: PlayerSide;
		from: number;
		to: number;
		position?: Position;
		cause: 'hack' | 'pull' | 'nuke' | 'drift';
	};
	/** Warp (with `warpSquares`): one elemental die (`face`) turned the square at `position` from `from` to `to`, its own element. Whatever stands there stays as it is; nothing follows. */
	'Square Warped': { player: PlayerSide; dieId: number; face: Element; position: Position; from: Element; to: Element };
	/** Swap (with `swap`): one die (`face`) moved `player`'s `tier` from `from` to `to`; `other`, the piece that stood on `to`, if any, went to `from`. Both rest until the next cycle. */
	'Pieces Swapped': { player: PlayerSide; dieId: number; face: Face; from: Position; to: Position; tier: Tier; other: { owner: PlayerSide; tier: Tier } | null };
	/** Storm (with `storms`): a pair (`faces`) raised a storm on `element`, named by `position`. A Piece Grown or Piece Hacked (cause `storm`) follows for each piece on its squares. */
	'Storm Raged': { player: PlayerSide; dieIds: [number, number]; faces: [Face, Face]; element: Element; position: Position };
	/** Orbit (with `orbit`): at the cycle's end the outer ring turned one step clockwise, carrying every piece on it to the next square (`moves`), and with `squares` the squares themselves (their elements) too. */
	'Ring Orbited': { cycle: number; moves: { from: Position; to: Position }[]; squares: boolean };
	/** The broken step (`nukeStep`): `player`'s Atom Nuke broke a step off their side of the Force track; they now win at `target`. */
	'Force Step Broken': { player: PlayerSide; target: number };
	/** Warp: one die (`face`) moved `player`'s Atom from `from` to `to`, an empty square beside it. Its wave (a Wave Fired from `to`) follows. */
	'Atom Warped': { player: PlayerSide; dieId: number; face: Face; from: Position; to: Position };
	/**
	 * Nuke: a pair (`faces`) sacrificed `player`'s Atom on an `element`
	 * square, for `force`; since v3.15 any piece of theirs, of `tier` (absent:
	 * an Atom). What follows comes from the board as it stood before: an
	 * Energy Drained for each piece it drew on (none since v3.15), the blast
	 * (a Wave Fired with `blast`, × rays only, its Hacks moving no Force),
	 * then a Force Moved (cause `nuke`).
	 */
	'Atom Nuked': { player: PlayerSide; dieIds: number[]; faces: Face[]; element: Element; position: Position; force: number; tier?: Exclude<Tier, 'atom'> };
	/** A Nuke at `into` drew 1 Force from `player`'s healthy piece of `tier` beside it, which stays as it is. `chipped` is always false (older drafts could chip it). */
	'Energy Drained': { player: PlayerSide; position: Position; into: Position; tier: Tier; chipped: boolean };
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
			case 'Piece Seeded':
				// v3.15: a Grow on an empty square shows as a Grow, of a new Rune.
				out.push({ position: { ...e.payload.position }, kind: e.payload.grow ? 'grown' : 'seeded', tier: e.payload.tier });
				break;
			case 'Piece Grown':
				out.push({ position: { ...e.payload.position }, kind: 'grown', tier: e.payload.to });
				break;
			case 'Piece Healed':
				out.push({ position: { ...e.payload.position }, kind: 'healed', tier: e.payload.tier });
				break;
			case 'Piece Hacked':
				if (e.payload.to) out.push({ position: { ...e.payload.position }, kind: 'hacked', tier: e.payload.to, ...(e.payload.chipped ? { chipped: true } : {}) });
				else out.push({ position: { ...e.payload.position }, kind: 'voided' });
				break;
			case 'Atom Warped':
				out.push({ position: { ...e.payload.to }, kind: 'warped', tier: 'atom', from: { ...e.payload.from } });
				break;
			case 'Atom Nuked':
				out.push({ position: { ...e.payload.position }, kind: 'nuked', force: e.payload.force });
				break;
			case 'Square Warped':
				out.push({ position: { ...e.payload.position }, kind: 'warped', was: e.payload.from, element: e.payload.to });
				break;
			case 'Pieces Swapped': {
				const { from, to, tier, other } = e.payload;
				out.push({ position: { ...to }, kind: 'warped', tier, from: { ...from } });
				if (other) out.push({ position: { ...from }, kind: 'warped', tier: other.tier, from: { ...to } });
				break;
			}
			case 'Atom Pulled':
				out.push({ position: { ...e.payload.position }, kind: 'pulled', tier: 'atom' });
				break;
			case 'Energy Drained':
				out.push({ position: { ...e.payload.position }, kind: 'drained', tier: e.payload.tier, ...(e.payload.chipped ? { chipped: true } : {}) });
				break;
			case 'Piece Chipped':
				out.push({ position: { ...e.payload.position }, kind: 'chipped', tier: e.payload.tier, chipped: true });
				break;
		}
	}
	return out;
}
