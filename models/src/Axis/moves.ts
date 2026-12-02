import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { cellAt, dieById, draws, emit, faceName, forceSign, opponent } from './core';
import { DieUse, EffectCause, WaveRay } from './events';
import { Action, Cell, Die, Element, ELEMENTS, Ending, Face, isElement, Options, Piece, Position, State, Tier, TIERS } from './types';

/**
 * Rules draft v3.11 (Formation & Dominion), with v3.10 as options, and the
 * later drafts' options: v3.15's Grow + and Hack × (`energy`, see `Options`)
 * and v3.16's Seed (`seed`: a die on an empty square makes a piece whose tier
 * is set by your pieces around it; see `seedOf`).
 *
 * - Pieces stand on three tiers, a Rune, a Spar and an Atom, and each is
 *   healthy or chipped. A chipped piece breaks at the next hit, whatever hits
 *   it; only a + ray heals it, and it never waves.
 * - Every die plays on its own element's squares (with `seedOnElement`),
 *   and a Wild anywhere. One die Seeds a Rune on an empty square (with
 *   `sparSeed`, a pair Seeds a Spar). What is Seeded waves (v3.16's Seed,
 *   below, does not). Atoms only come by growing.
 * - A die on your own healthy Rune or Spar Grows it a tier, and it waves as
 *   its new tier. A die on your own Atom (with `warpAnyTier`, any piece)
 *   Warps it for Force. A die on an enemy piece hits it (see `hit`).
 * - A wave sends eight rays. + rays Grow your healthy Runes and Spars and
 *   heal your chipped pieces; × rays hit enemy pieces: a higher tier breaks a
 *   healthy lower one at once, anything else chips it, and a chipped piece
 *   breaks. With `waveReach: 'lower'` (v3.10) × reaches only lower tiers.
 *   Rays pass through your healthy Atoms (with `conduction`) and stop at
 *   anything else. With `wrapWaves` a ray leaving one edge comes back in at
 *   the other, for at most three steps. A wave changes a piece at most once,
 *   and pieces a wave changes never wave in turn.
 * - Nuke (v3.12, instead of Warp): dice (`nukeDice`) sacrifice your
 *   healthy Atom. It gives 1 Force and 1 more for each healthy piece of yours
 *   beside it (which chips), and blasts the enemy with the Atom's × rays
 *   (their Breaks move no Force). It never heals or grows anything.
 * - Shift (v3.12): two dice (`shiftDice`) move your healthy piece one
 *   square beside it (never round the edges) onto an empty square (with
 *   `shiftSwap`, or swap it with your piece there). No wave, no Force.
 * - A Break knocks a piece down a tier and moves the Force `hackForce`
 *   (`knockForce` says which). A Pull moves it by your pieces on the die's
 *   element, less theirs (`pull`), once a cycle (`pullLimit`).
 * - The Force wins at once at ±`forceTarget` (Forcebreak), and so do four of
 *   a side's Atoms in a line (Atommate, with `atommate`). Otherwise the most
 *   Atoms wins at the cycle limit (with `earlyEndings`, also when the board
 *   fills, or nobody could ever act again).
 */

/** An action that uses dice on the board. */
export type DiceAction = Extract<Action, { type: 'seed' | 'seed-spar' | 'grow' | 'hack' | 'warp' | 'warp-square' | 'swap' | 'storm' | 'nuke' }>;

const DIRECTIONS: ReadonlyArray<{ row: number; col: number }> = [
	{ row: -1, col: 0 },
	{ row: 0, col: 1 },
	{ row: 1, col: 0 },
	{ row: 0, col: -1 },
	{ row: -1, col: -1 },
	{ row: -1, col: 1 },
	{ row: 1, col: 1 },
	{ row: 1, col: -1 },
];

/** The faces a die can roll to look for any possible use (Wild once is enough). */
const ANY_FACE: Face[] = ['fire', 'water', 'earth', 'air', 'wild'];

/** How far a ray goes at most: three steps (a fourth would bring a wrapping ray back to its source). */
const MAX_STEPS = 3;

/** Each tier's rank: a higher rank's × breaks a healthy lower one at once. */
export const RANK: Record<Tier, number> = { rune: 1, spar: 2, core: 3, atom: 4 };

/** The tier a Grow lifts a piece to: Rune → Spar → Core → Atom (with three tiers a Spar → Atom). None above an Atom. */
export function tierUp(options: Pick<Options, 'tiers'>, tier: Tier): Tier | null {
	if (tier === 'rune') return 'spar';
	if (tier === 'spar') return options.tiers === 4 ? 'core' : 'atom';
	return tier === 'core' ? 'atom' : null;
}

/** The tier a Break knocks a piece down to: Atom → Core → Spar → Rune (with three tiers an Atom → Spar). A Rune has none, so it is gone. */
export function tierDown(options: Pick<Options, 'tiers'>, tier: Tier): Tier | null {
	if (tier === 'atom') return options.tiers === 4 ? 'core' : 'spar';
	if (tier === 'core') return 'spar';
	return tier === 'spar' ? 'rune' : null;
}

export const isEmptySquare = (cell: Cell): boolean => !cell.piece;

/** Whether `cell` holds `side`'s Atom. */
export const hasAtomOf = (cell: Cell, side: PlayerSide): boolean => cell.piece?.tier === 'atom' && cell.piece.owner === side;

/** The ten lines of four on the board: four rows, four columns and the two long diagonals. */
export const LINES: ReadonlyArray<ReadonlyArray<Position>> = [
	...[0, 1, 2, 3].map(row => [0, 1, 2, 3].map(col => ({ row, col }))),
	...[0, 1, 2, 3].map(col => [0, 1, 2, 3].map(row => ({ row, col }))),
	[0, 1, 2, 3].map(i => ({ row: i, col: i })),
	[0, 1, 2, 3].map(i => ({ row: i, col: 3 - i })),
];

/** A line of four of `side`'s Atoms, if they have one (Atommate). With `atommateHealthy`, a chipped Atom doesn't count. */
export function atommateOf(state: State, side: PlayerSide): Position[] | null {
	const counts = (cell: Cell) => hasAtomOf(cell, side) && !(state.options.atommateHealthy && cell.piece!.chipped);
	const line = LINES.find(l => l.every(p => counts(state.board[p.row][p.col])));
	return line ? line.map(p => ({ ...p })) : null;
}

/** Each side's pieces on the board, by tier. */
export function pieceCount(state: State): Record<PlayerSide, Record<Tier, number>> {
	const count = { light: { rune: 0, spar: 0, core: 0, atom: 0 }, dark: { rune: 0, spar: 0, core: 0, atom: 0 } };
	for (const cell of state.board.flat()) if (cell.piece) count[cell.piece.owner][cell.piece.tier]++;
	return count;
}

/** Atoms each side owns on the board, chipped ones included. */
export function atomCount(state: State): Record<PlayerSide, number> {
	const count = pieceCount(state);
	return { light: count.light.atom, dark: count.dark.atom };
}

/** Whether a die showing `face` may be used on `cell`: a Wild, or the square's own element. */
export const matchesSquare = (face: Face, cell: Cell): boolean => face === 'wild' || face === cell.element;

/** Whether a die showing `face` may Seed on `cell` (before v3.15): anywhere, or (with `seedOnElement`) only on its own element's squares (a Wild anywhere). */
const seedFits = (state: Pick<State, 'options'>, face: Face, cell: Cell): boolean => !state.options.seedOnElement || matchesSquare(face, cell);

/**
 * What `player` using a die showing `face` on `cell`'s piece would do: Grow
 * their own healthy piece below an Atom, or Hack any enemy piece. Null when
 * the die can't be used that way there: the wrong element, an empty square,
 * their own Atom (the top tier; it can Warp, see `warpDestinations`), or
 * their own chipped piece (only a + ray heals it).
 */
export function dieUse(player: PlayerSide, face: Face, cell: Cell): DieUse | null {
	if (!cell.piece || !matchesSquare(face, cell)) return null;
	if (cell.piece.owner !== player) return 'hack';
	return cell.piece.tier === 'atom' || cell.piece.chipped ? null : 'grow';
}

/**
 * Every use of a die showing `face` on `cell`'s piece for `player`. With
 * whole waves, `dieUse`'s one. With split waves (`waves: 'split'`) only your
 * own healthy piece takes a die: it Grows (below an Atom), or Hacks from it
 * when its × rays reach an enemy piece; a die on an enemy piece does nothing.
 */
export function dieUses(state: State, player: PlayerSide, face: Face, cell: Cell): DieUse[] {
	// v3.15's energy: a die Grows your piece (an Atom too: it sends its + rays) and Hacks theirs.
	if (state.options.energy) {
		if (!cell.piece || !matchesSquare(face, cell)) return [];
		if (cell.piece.owner === player) return ['grow'];
		// Without `directHack` no die targets their pieces.
		if (!state.options.directHack) return [];
		// With `wildHack: 'off'` a Wild only builds: only an element strikes.
		return face === 'wild' && state.options.wildHack === 'off' ? [] : ['hack'];
	}
	if (state.options.waves !== 'split') {
		const use = dieUse(player, face, cell);
		return use ? [use] : [];
	}
	if (cell.piece?.owner !== player || cell.piece.chipped || !matchesSquare(face, cell)) return [];
	const uses: DieUse[] = cell.piece.tier === 'atom' ? [] : ['grow'];
	if (hackReaches(state, player, cell.position)) uses.push('hack');
	return uses;
}

/**
 * The squares (row × 4 + col) `player`'s Hacks with `dice` would reach: with
 * split waves, the × rays of every piece a die can Hack from; with `energy`,
 * each enemy piece a die can Hack and its × rays.
 */
export function hackReach(state: State, player: PlayerSide, dice: Die[]): Set<number> {
	const out = new Set<number>();
	for (const cell of state.board.flat()) {
		const hackers = dice.filter(d => dieUses(state, player, d.face, cell).includes('hack'));
		if (!hackers.length) continue;
		if (state.options.energy) out.add(cell.position.row * 4 + cell.position.col);
		// A Wild that Hacks without rays reaches its target alone.
		const rays = !state.options.energy || hackers.some(d => !(d.face === 'wild' && state.options.wildHack === 'no-rays'));
		if (rays) for (const k of traceWave(state, player, cell.position, { crossOnly: true }).hits.keys()) out.add(k);
	}
	return out;
}

/** The enemy pieces a Hack from `player`'s piece at `source` would reach with its × rays (`waves: 'split'`). */
export const hackTargets = (state: State, player: PlayerSide, source: Position): Position[] =>
	[...traceWave(state, player, source, { crossOnly: true }).hits.values()].map(h => ({ ...h.cell.position }));

/** Whether `player`'s piece at `source` would Hack anything with its × rays (`waves: 'split'`). */
export const hackReaches = (state: State, player: PlayerSide, source: Position): boolean => traceWave(state, player, source, { crossOnly: true }).hits.size > 0;

/** Whether `player` could Warp the piece on `cell` (or, before v3.15, Nuke it): their own healthy Atom. */
export const ownAtom = (player: PlayerSide, cell: Cell): boolean => hasAtomOf(cell, player) && !cell.piece!.chipped;

/** Whether `player` could Nuke the piece on `cell`: their own healthy Atom, or (with `energy`) any healthy piece of theirs. */
export const nukeable = (state: Pick<State, 'options'>, player: PlayerSide, cell: Cell): boolean =>
	// v3.15's energy Nukes any of your pieces; Grown by tier (`growByTier`), only an Atom.
	state.options.energy && !state.options.growByTier ? cell.piece?.owner === player && !cell.piece.chipped : ownAtom(player, cell);

/** Whether two dice showing `a` and `b` Nuke an Atom on `cell`: a pair of its element (two of it, it and a Wild, or two Wilds). */
export const nukeFits = (a: Face, b: Face, cell: Cell): boolean => pairFits(pairOf(a, b), cell);

/** The four squares beside `position`, round the edges with `wrapWaves` (fewer at an edge without). */
export function besideOf(state: Pick<State, 'options'>, position: Position): Position[] {
	const out: Position[] = [];
	for (const d of DIRECTIONS.slice(0, 4)) {
		const p = { row: position.row + d.row, col: position.col + d.col };
		if (state.options.wrapWaves) out.push({ row: (p.row + 4) % 4, col: (p.col + 4) % 4 });
		else if (inBounds(p)) out.push(p);
	}
	return out;
}

/** The eight squares around `position`, round the edges with `wrapWaves` (fewer at an edge without). */
export function aroundOf(state: Pick<State, 'options'>, position: Position): Position[] {
	const out: Position[] = [];
	for (const d of DIRECTIONS) {
		const p = { row: position.row + d.row, col: position.col + d.col };
		if (state.options.wrapWaves) out.push({ row: (p.row + 4) % 4, col: (p.col + 4) % 4 });
		else if (inBounds(p)) out.push(p);
	}
	return out;
}

/**
 * The pieces on the eight squares around a Seed on `position` (v3.16), any
 * tier and element, round the edges with `wrapWaves`: `player`'s (its
 * allies) and the other side's.
 */
export function seedNeighbours(state: State, player: PlayerSide, position: Position): { allies: Position[]; enemies: Position[] } {
	const around = aroundOf(state, position);
	const owner = (p: Position) => state.board[p.row][p.col].piece?.owner;
	return { allies: around.filter(p => owner(p) === player), enemies: around.filter(p => owner(p) && owner(p) !== player) };
}

/** The tier a Seed drawing on `allies` pieces makes: none or one, a Rune; two, a Spar; three, a Core (with three tiers, a Spar); four or more, an Atom. */
export function seedTier(options: Pick<Options, 'tiers'>, allies: number): Tier {
	if (allies >= 4) return 'atom';
	if (allies === 3) return options.tiers === 4 ? 'core' : 'spar';
	return allies === 2 ? 'spar' : 'rune';
}

/**
 * What a Seed by `player` on `position` would make: its tier, the allies it
 * draws on, and (`seedCount: 'difference'`) the enemies around that count
 * against them, with the count the tier comes from.
 */
export function seedOf(state: State, player: PlayerSide, position: Position): { tier: Tier; allies: Position[]; enemies: Position[]; count: number } {
	const { allies, enemies } = seedNeighbours(state, player, position);
	const contested = state.options.seedCount === 'difference';
	const count = allies.length - (contested ? enemies.length : 0);
	return { tier: seedTier(state.options, count), allies, enemies: contested ? enemies : [], count };
}

/** Whether these rules have Warp, a die turning a square to its element (`warpSquares`, with `energy`'s actions). */
export const warpsSquares = (state: Pick<State, 'options'>): boolean => state.options.energy && state.options.warpSquares !== 'off';

/**
 * Whether `player` may Warp `cell` with a die showing `face`: an elemental
 * die (a Wild always matches) on a square of another element, and, with
 * `warpSquares: 'not-theirs'`, not one their piece stands on.
 */
export function warpFits(state: Pick<State, 'options'>, player: PlayerSide, face: Face, cell: Cell): boolean {
	if (!warpsSquares(state) || !isElement(face) || cell.element === face) return false;
	return state.options.warpSquares !== 'not-theirs' || !cell.piece || cell.piece.owner === player;
}

/** The element a pair raises a Storm on: doubles of an element, `any` for two Wilds, or null (not doubles). */
export function stormOf(a: Face, b: Face): Element | 'any' | null {
	if (a === 'wild' && b === 'wild') return 'any';
	return isElement(a) && a === b ? a : null;
}

/** The outer ring, clockwise as either side sees it: A1 A2 A3 A4 B4 C4 D4 D3 D2 D1 C1 B1 (rows as the board is stored, Dark's side first). */
export const RING: Position[] = [
	{ row: 3, col: 0 }, { row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 },
	{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 3 }, { row: 1, col: 3 },
	{ row: 2, col: 3 }, { row: 3, col: 3 }, { row: 3, col: 2 }, { row: 3, col: 1 },
];

/** Where each piece on the ring goes when it turns (`orbit`): one square on, clockwise. */
export function orbitMoves(state: State): { from: Position; to: Position }[] {
	return RING.flatMap((from, i) => (state.board[from.row][from.col].piece ? [{ from: { ...from }, to: { ...RING[(i + 1) % RING.length] } }] : []));
}

/** The lowest the broken step (`nukeStep`) takes a side's Force target. */
export const NUKE_STEP_FLOOR = 4;

/** Where `side` wins by Forcebreak: `forceTarget`, less the steps their Atom Nukes broke (`nukeStep`), never below 4 (or the target, if lower). */
export function forceTargetOf(state: Pick<State, 'options' | 'broken'>, side: PlayerSide): number {
	const target = state.options.forceTarget;
	return Math.max(Math.min(NUKE_STEP_FLOOR, target), target - (state.broken?.[side] ?? 0));
}

/** Whether these rules have Swap (`swap`). */
export const swaps = (state: Pick<State, 'options'>): boolean => state.options.swap !== 'off';

/**
 * Whether `player`'s piece on `from` can Swap to `to` with a die showing
 * `face`: `to` is one of the eight squares around `from` (`aroundOf`) of the
 * die's element (a Wild: any of them); neither piece moved this cycle; a
 * piece of theirs there only with `swap: any`; one of yours only when it
 * differs, or nothing would change.
 */
export function swapFits(state: State, player: PlayerSide, face: Face, from: Cell, to: Cell): boolean {
	if (!swaps(state)) return false;
	const mover = from.piece;
	if (!mover || mover.owner !== player || mover.moved) return false;
	if (!aroundOf(state, from.position).some(p => p.row === to.position.row && p.col === to.position.col)) return false;
	if (!matchesSquare(face, to)) return false;
	const other = to.piece;
	if (!other) return true;
	if (other.moved) return false;
	if (other.owner !== player) return state.options.swap === 'any';
	return other.tier !== mover.tier || !!other.chipped !== !!mover.chipped;
}

/** Whether these rules have v3.16's Seed (it comes with `energy`'s actions). */
export const seeds = (state: Pick<State, 'options'>): boolean => state.options.energy && state.options.seed;

/** Where `player`'s Atom on `from` can Warp to: an empty square beside it, round the edges. */
export const warpDestinations = (state: State, from: Position): Position[] =>
	besideOf(state, from).filter(p => isEmptySquare(state.board[p.row][p.col]));

/**
 * The pieces a Nuke on `position` draws energy from: `player`'s healthy
 * pieces beside it, any tier, round the edges with wrapping but never
 * through conduction. Chipped pieces give nothing.
 */
export function nukeDrain(state: State, player: PlayerSide, position: Position): Position[] {
	// v3.15: a Nuke's Force is its piece's tier alone.
	if (state.options.energy) return [];
	return besideOf(state, position).filter(p => {
		const piece = state.board[p.row][p.col].piece;
		return !!piece && piece.owner === player && !piece.chipped;
	});
}

/**
 * The Force a Nuke on `position` gives `player`: 1, and 1 for each piece it
 * drains (5 at most); with `energy`, the tier of the piece it sacrifices (a
 * Rune 1, a Spar 2, a Core 3, an Atom 4).
 */
export function nukeForceOf(state: State, player: PlayerSide, position: Position): number {
	const piece = state.board[position.row][position.col].piece;
	// With the broken step's trade, or Grow by tier, an Atom gives 2 Force (and a step).
	if (state.options.energy && piece?.tier === 'atom' && (state.options.nukeStep === 'trade' || state.options.growByTier)) return 2;
	if (state.options.energy) return piece ? RANK[piece.tier] : 0;
	return 1 + nukeDrain(state, player, position).length;
}

/**
 * What a hit does to `piece`: a die's (`by` null) or a wave's of tier `by`.
 * Without chips (v3.10, v3.13) every hit breaks. With them, a chipped
 * piece breaks, whatever hits it; a healthy one breaks when a higher tier's
 * wave hits it, or a die with `dieHack: 'hack'`; anything else chips it.
 */
export function hitOutcome(options: Pick<Options, 'dieHack' | 'chips'>, by: Tier | null, piece: Pick<Piece, 'tier' | 'chipped'>): 'chip' | 'hack' {
	if (!options.chips || piece.chipped) return 'hack';
	if (by === null) return options.dieHack === 'hack' ? 'hack' : 'chip';
	return RANK[by] > RANK[piece.tier] ? 'hack' : 'chip';
}

/** Whether a wave of tier `by` can hit an enemy piece of tier `target`: any tier, its own tier or lower (`equal`), or only a lower one (`lower`). */
export function waveReaches(options: Pick<Options, 'waveReach'>, by: Tier, target: Tier): boolean {
	if (options.waveReach === 'lower') return RANK[by] > RANK[target];
	return options.waveReach !== 'equal' || RANK[by] >= RANK[target];
}

/**
 * What a pair of dice fits: an element (two of it, or it and a Wild), `any`
 * (two Wilds), or null (no pair).
 */
export function pairOf(a: Face, b: Face): Element | 'any' | null {
	if (a === 'wild' && b === 'wild') return 'any';
	if (isElement(a) && (b === a || b === 'wild')) return a;
	if (isElement(b) && a === 'wild') return b;
	return null;
}

/** Whether a pair that fits `pair` can be used on `cell` (its square's element, or any square for two Wilds). */
export const pairFits = (pair: Element | 'any' | null, cell: Cell): boolean => pair !== null && (pair === 'any' || cell.element === pair);

/** Every board action `player` could take with `dice` (a Spar needs both of them). Pulls are added by `playsFor`. */
export function diceActions(state: State, player: PlayerSide, dice: Die[]): DiceAction[] {
	const out: DiceAction[] = [];
	const cells = state.board.flat();
	// A Seed, Grow or Hack already made this cycle, with `moveLimit`.
	const open = {
		seed: !whyMoveClosed(state, player, 'seed'),
		grow: !whyMoveClosed(state, player, 'grow'),
		hack: !whyMoveClosed(state, player, 'hack'),
		warp: !whyMoveClosed(state, player, 'warp'),
		swap: !whyMoveClosed(state, player, 'swap'),
	};
	const { energy } = state.options;
	const seeding = seeds(state);
	for (const die of dice) {
		for (const cell of cells) {
			if (!isEmptySquare(cell)) continue;
			// A die on an empty square Seeds a piece there (v3.16: of its element, the tier by the allies around; v3.14: a Rune). v3.15 Grows a Rune there instead.
			if (seeding) {
				if (open.seed && matchesSquare(die.face, cell)) out.push({ type: 'seed', dieId: die.id, target: cell.position });
			} else if (energy) {
				if (open.grow && matchesSquare(die.face, cell)) out.push({ type: 'grow', dieId: die.id, target: cell.position });
			} else if (seedFits(state, die.face, cell)) out.push({ type: 'seed', dieId: die.id, target: cell.position });
		}
		for (const cell of cells) {
			for (const use of dieUses(state, player, die.face, cell)) if (open[use]) out.push({ type: use, dieId: die.id, target: cell.position });
			// A die on a square of another element Warps it to its own (with `warpSquares`).
			if (open.warp && warpFits(state, player, die.face, cell)) out.push({ type: 'warp-square', dieId: die.id, target: cell.position });
			// Your piece Swaps to a square around it of the die's element (with `swap`).
			if (open.swap && cell.piece?.owner === player && !cell.piece.moved) {
				for (const p of aroundOf(state, cell.position)) {
					if (swapFits(state, player, die.face, cell, state.board[p.row][p.col])) out.push({ type: 'swap', dieId: die.id, target: cell.position, to: p });
				}
			}
			if (!energy && ownAtom(player, cell) && matchesSquare(die.face, cell)) {
				for (const to of warpDestinations(state, cell.position)) out.push({ type: 'warp', dieId: die.id, target: cell.position, to });
			}
		}
	}
	if (dice.length === 2 && state.options.storms) {
		// A Storm on each element the pair can raise, named by its first square (any square of it would do the same).
		const storm = stormOf(dice[0].face, dice[1].face);
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		if (storm) {
			for (const element of storm === 'any' ? ELEMENTS : [storm]) {
				const square = cells.find(c => c.element === element);
				if (square) out.push({ type: 'storm', dieIds, target: { ...square.position } });
			}
		}
	} else if (dice.length === 2) {
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		for (const cell of cells) {
			if (nukeable(state, player, cell) && nukeFits(dice[0].face, dice[1].face, cell)) out.push({ type: 'nuke', dieIds, target: cell.position });
		}
	}
	if (dice.length === 2 && state.options.sparSeed) {
		const pair = pairOf(dice[0].face, dice[1].face);
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		if (pair) {
			for (const cell of cells) {
				const fits = pairFits(pair, cell);
				if (isEmptySquare(cell) && (fits || !state.options.seedOnElement)) {
					out.push({ type: 'seed-spar', dieIds, target: cell.position });
				}
			}
		}
	}
	return out;
}

/** Why an action is illegal for `player` holding `held`, or null when it is legal. */
export function validateDiceAction(state: State, player: PlayerSide, held: Die[], action: Action): string | null {
	const own = (id: number) => held.find(d => d.id === id);
	switch (action.type) {
		case 'seed': {
			if (state.options.energy && !state.options.seed) return 'There is no Seed in these rules: Grow on an empty square.';
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'Seed an empty square.';
			// v3.16: on its element's squares (a Wild anywhere), at most once a cycle with `moveLimit`.
			if (seeds(state)) {
				if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only Seed ${faceName(die.face)} squares.`;
				return whyMoveClosed(state, player, 'seed');
			}
			return seedFits(state, die.face, cell) ? null : `A ${faceName(die.face)} die can only Seed ${faceName(die.face)} squares.`;
		}
		case 'warp-square': {
			if (!warpsSquares(state)) return 'There is no Warp in these rules.';
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell) return 'There is no such square.';
			if (!isElement(die.face)) return 'A Wild matches every square, so it cannot Warp one.';
			if (cell.element === die.face) return `That square is ${faceName(die.face)} already: Warp a square of another element.`;
			if (!warpFits(state, player, die.face, cell)) return 'You cannot Warp a square their piece stands on.';
			return whyMoveClosed(state, player, 'warp');
		}
		case 'swap': {
			if (!swaps(state)) return 'There is no Swap in these rules.';
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const from = cellAt(state, action.target);
			const to = action.to && cellAt(state, action.to);
			if (!from || from.piece?.owner !== player) return 'Swap one of your own pieces.';
			if (from.piece.moved) return 'That piece moved this cycle: it rests until the next.';
			if (!to) return 'Swap it to a square around it.';
			if (!aroundOf(state, from.position).some(p => p.row === to.position.row && p.col === to.position.col)) return 'Swap it to one of the eight squares around it.';
			if (!matchesSquare(die.face, to)) return `A ${faceName(die.face)} die can only Swap onto ${faceName(die.face)} squares.`;
			if (to.piece?.moved) return 'That piece moved this cycle: it rests until the next.';
			if (to.piece && to.piece.owner !== player && state.options.swap !== 'any') return 'You cannot Swap with their pieces in these rules.';
			if (!swapFits(state, player, die.face, from, to)) return 'Those two pieces are the same: the Swap would change nothing.';
			return whyMoveClosed(state, player, 'swap');
		}
		case 'seed-spar': {
			if (!state.options.sparSeed) return 'There is no Spar Seed in these rules.';
			const [a, b] = action.dieIds.map(own);
			if (!a || !b || a.id === b.id) return 'A Spar needs both of your dice.';
			const pair = pairOf(a.face, b.face);
			if (!pair) return 'A Spar needs a pair: two of an element, one with a Wild, or two Wilds.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'Seed a Spar on an empty square.';
			if (!state.options.seedOnElement) return null;
			return pairFits(pair, cell) ? null : `That square is not ${faceName(pair as Element)}.`;
		}
		case 'grow':
		case 'hack': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			// v3.15: Grow on an empty square or your piece, Hack theirs; each once a cycle. v3.16: an empty square is Seeded instead.
			if (state.options.energy) {
				if (!cell) return 'There is no such square.';
				if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only be used on ${faceName(die.face)} squares.`;
				if (action.type === 'grow' && !cell.piece && seeds(state)) return 'Seed an empty square; Grow one of your own pieces.';
				const mine = !cell.piece || cell.piece.owner === player;
				if (action.type === 'grow' && !mine) return seeds(state) ? 'Grow one of your own pieces.' : 'Grow on an empty square or one of your own pieces.';
				if (action.type === 'hack' && mine) return 'Hack one of their pieces.';
				if (action.type === 'hack' && !state.options.directHack) return "In these rules no die targets their pieces: strike with your pieces' rays.";
				if (action.type === 'hack' && die.face === 'wild' && state.options.wildHack === 'off') return "A Wild can't Hack in these rules: only an element strikes.";
				return whyMoveClosed(state, player, action.type);
			}
			if (!cell?.piece) return 'There is no piece there.';
			const split = state.options.waves === 'split';
			if (hasAtomOf(cell, player) && (action.type === 'grow' || !split)) return 'Your Atom is already the top tier.';
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only be used on ${faceName(die.face)} squares.`;
			if (dieUses(state, player, die.face, cell).includes(action.type)) return whyMoveClosed(state, player, action.type);
			if (action.type === 'hack' && split) return cell.piece.owner === player ? 'Its × rays reach no enemy piece.' : 'Hack from one of your own pieces.';
			if (action.type === 'hack') return 'Hack an enemy piece.';
			return cell.piece.owner === player ? 'A chipped piece is healed only by a + ray.' : 'Grow one of your own pieces.';
		}
		case 'warp': {
			if (state.options.energy) return 'There is no Warp in these rules.';
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell || !ownAtom(player, cell)) return 'Warp one of your own Atoms.';
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only Warp an Atom on a ${faceName(die.face)} square.`;
			const to = action.to;
			const ok = !!to && warpDestinations(state, cell.position).some(p => p.row === to.row && p.col === to.col);
			return ok ? null : 'Warp it to an empty square beside it.';
		}
		case 'storm': {
			if (!state.options.storms) return 'There are no Storms in these rules.';
			const ids: number[] = Array.isArray(action.dieIds) ? action.dieIds : [];
			const [a, b] = ids.map(own);
			if (ids.length !== 2 || !a || !b || a.id === b.id) return 'A Storm takes both of your dice.';
			const storm = stormOf(a.face, b.face);
			if (!storm) return 'A Storm needs doubles: two dice of one element, or two Wilds.';
			const cell = cellAt(state, action.target);
			if (!cell) return 'There is no such square.';
			return storm === 'any' || cell.element === storm ? null : `Name the Storm's element with one of its squares: a ${faceName(storm)} square.`;
		}
		case 'nuke': {
			if (state.options.storms) return 'With Storms there is no Nuke.';
			const ids: number[] = Array.isArray(action.dieIds) ? action.dieIds : [];
			const [a, b] = ids.map(own);
			if (ids.length !== 2 || !a || !b || a.id === b.id) return 'A Nuke takes both of your dice.';
			const cell = cellAt(state, action.target);
			const what = state.options.energy && !state.options.growByTier ? 'piece' : 'Atom';
			if (!cell || !nukeable(state, player, cell)) return `Nuke one of your own ${what}s.`;
			if (nukeFits(a.face, b.face, cell)) return null;
			const pair = pairOf(a.face, b.face);
			return pair ? `That ${what} is not on a ${faceName(pair as Element)} square.` : `A Nuke needs a pair: two of the ${what}'s element, one with a Wild, or two Wilds.`;
		}
		default:
			return 'That is not a move in these rules.';
	}
}

/** Applies a validated action for `player`, emitting its events. */
export function resolveDiceAction(s: State, player: PlayerSide, action: DiceAction): void {
	const position = { ...action.target };
	const cell = cellAt(s, action.target)!;
	// With split waves (and v3.15's energy) a Seed, Grow or Warp sends only its + rays; a Hack sends the × rays.
	const build = s.options.energy || s.options.waves === 'split' ? 'plus' : 'all';
	switch (action.type) {
		case 'seed': {
			const die = dieById(s, action.dieId);
			const element = isElement(die.face) ? die.face : cell.element;
			const wild = die.face === 'wild' ? { wild: true } : {};
			// v3.16: the new piece takes its tier from the allies around it (less the enemies there, contested). It draws energy in: no rays, no Force, and the pieces around stay as they are.
			if (seeds(s)) {
				const { tier, allies, enemies } = seedOf(s, player, position);
				emit(s, 'Piece Seeded', {
					player,
					dieId: die.id,
					element,
					position,
					tier,
					allies: allies.map(p => ({ ...p })),
					...(s.options.seedCount === 'difference' ? { enemies: enemies.map(p => ({ ...p })) } : {}),
					...wild,
				});
				// Fusion: the allies on another element than the Seed's square pay for it, a tier each.
				if (s.options.fusion) {
					for (const p of allies) {
						const ally = s.board[p.row][p.col];
						if (ally.element !== cell.element && ally.piece?.owner === player) hit(s, player, ally, null, 'fusion', false);
					}
				}
				return;
			}
			// Before v3.15, one die Seeds a Rune, and it waves as a Rune.
			emit(s, 'Piece Seeded', { player, dieId: die.id, element, position, tier: 'rune', ...wild });
			fireWave(s, player, position, build);
			return;
		}
		case 'warp-square': {
			// The square takes the die's element; whatever stands on it stays as it is. No rays, no Force.
			const die = dieById(s, action.dieId);
			emit(s, 'Square Warped', { player, dieId: die.id, face: die.face as Element, position, from: cell.element, to: die.face as Element });
			return;
		}
		case 'storm': {
			// Every square of the element fires: your pieces there Grow a tier, theirs are Hacked a tier. No rays, no Force.
			const [a, b] = action.dieIds.map(id => dieById(s, id));
			const element = cell.element;
			emit(s, 'Storm Raged', { player, dieIds: [a.id, b.id], faces: [a.face, b.face], element, position });
			// Read from the board before any effect, so every piece is changed once.
			const struck = s.board.flat().filter(c => c.element === element && c.piece);
			for (const c of struck) {
				const p = c.piece!;
				if (p.owner === player) {
					if (p.tier !== 'atom') emit(s, 'Piece Grown', { player, position: { ...c.position }, to: tierUp(s.options, p.tier) as Exclude<Tier, 'rune'>, cause: 'storm' });
				} else hit(s, player, c, null, 'storm', false);
			}
			return;
		}
		case 'swap': {
			// The piece moves to `to`; whatever stood there takes its place. Both rest. No rays, no Force.
			const die = dieById(s, action.dieId);
			const other = cellAt(s, action.to)!.piece;
			emit(s, 'Pieces Swapped', {
				player,
				dieId: die.id,
				face: die.face,
				from: position,
				to: { ...action.to },
				tier: cell.piece!.tier,
				other: other ? { owner: other.owner, tier: other.tier } : null,
			});
			return;
		}
		case 'seed-spar': {
			// A pair Seeds a Spar; it waves as a Spar.
			const [a, b] = action.dieIds.map(id => dieById(s, id));
			const pair = pairOf(a.face, b.face);
			emit(s, 'Piece Seeded', {
				player,
				dieId: a.id,
				pairDieId: b.id,
				element: pair && pair !== 'any' ? pair : cell.element,
				position,
				tier: 'spar',
				...(pair === 'any' ? { wild: true } : {}),
			});
			fireWave(s, player, position, build);
			return;
		}
		case 'grow': {
			const die = dieById(s, action.dieId);
			// v3.15: a Grow on an empty square Seeds a Rune there, which sends its + rays.
			if (!cell.piece) {
				emit(s, 'Piece Seeded', {
					player,
					dieId: die.id,
					element: isElement(die.face) ? die.face : cell.element,
					position,
					tier: 'rune',
					grow: true,
					...(die.face === 'wild' ? { wild: true } : {}),
				});
				fireWave(s, player, position, build);
				return;
			}
			// Your healthy piece below an Atom rises a tier, then waves as its new tier. With `energy`, an Atom just sends its + rays.
			const tier = cell.piece.tier;
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'grow', tier });
			if (tier !== 'atom') emit(s, 'Piece Grown', { player, position, to: tierUp(s.options, tier) as Exclude<Tier, 'rune'>, cause: 'direct' });
			if (s.options.growByTier && s.options.energy) {
				// A Wild's Grow drops none of theirs (unless a Wild's Hack keeps its rays).
				const gentle = die.face === 'wild' && s.options.wildHack !== 'full';
				// The tier Grown from also decides whether its rays wrap (`wrapAtomsOnly`: only an Atom's).
				if (tier === 'spar') fireWave(s, player, position, 'plus', undefined, 'spar');
				else if (tier === 'core') fireWave(s, player, position, gentle ? 'plus' : 'all', undefined, 'core');
				else if (tier === 'atom') fireWave(s, player, position, gentle ? 'nova-mine' : 'nova');
				return;
			}
			fireWave(s, player, position, build);
			return;
		}
		case 'hack': {
			const die = dieById(s, action.dieId);
			const { tier } = cell.piece!;
			// v3.15: their piece drops a tier, then × rays go out from its square (read as the struck piece's tier).
			if (s.options.energy) {
				emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'hack', tier });
				hit(s, player, cell, null, 'direct');
				// With `wildHack: 'no-rays'` a Wild's Hack strikes its target alone.
				if (!(die.face === 'wild' && s.options.wildHack === 'no-rays')) fireWave(s, player, position, 'cross', tier);
				return;
			}
			// Split waves: your piece sends its × rays and stays as it is.
			if (s.options.waves === 'split') {
				emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'hack', tier, from: true });
				fireWave(s, player, position, 'cross');
				return;
			}
			// Otherwise the die hits their piece, and a direct Hack does not wave.
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'hack', tier });
			hit(s, player, cell, null, 'direct');
			return;
		}
		case 'warp': {
			// Your Atom moves to an empty square beside it, then waves from there.
			const die = dieById(s, action.dieId);
			emit(s, 'Atom Warped', { player, dieId: die.id, face: die.face, from: position, to: { ...action.to } });
			fireWave(s, player, { ...action.to }, build);
			return;
		}
		case 'nuke': {
			// Everything reads the board as it stands before the Nuke: what it drains, and where its blast reaches.
			const dice = action.dieIds.map(id => dieById(s, id));
			const { tier } = cell.piece!;
			const drained = nukeDrain(s, player, position);
			const force = nukeForceOf(s, player, position);
			// Grow by tier: an Atom Nuke goes nova on all eight squares around (yours rise, theirs drop) before it goes.
			const nova = s.options.growByTier && tier === 'atom';
			const blast = traceWave(s, player, position, nova ? { nova: 'all' } : { crossOnly: true });
			emit(s, 'Atom Nuked', {
				player,
				dieIds: dice.map(d => d.id),
				faces: dice.map(d => d.face),
				element: cell.element,
				position,
				force,
				...(tier !== 'atom' ? { tier } : {}),
			});
			for (const p of drained) {
				emit(s, 'Energy Drained', { player, position: { ...p }, into: position, tier: cellAt(s, p)!.piece!.tier, chipped: false });
			}
			// The piece's × rays, as its wave: what they hack moves no Force (the Nuke's own Force is all it gives).
			emit(s, 'Wave Fired', { player, position, rays: blast.rays, tier, blast: true, ...(nova ? { nova: true as const } : {}) });
			applyHits(s, player, blast.hits, tier, false);
			pullAtoms(s, player, position, blast.pulls);
			moveForce(s, player, force, position, 'nuke');
			// The broken step: an Atom Nuke breaks a step off your side of the track, down to 4 at the least
			// (none when its Force has already won: the Force stands on that step).
			const won = s.force * forceSign(player) >= forceTargetOf(s, player);
			if (s.options.nukeStep !== 'off' && tier === 'atom' && !won && forceTargetOf(s, player) > NUKE_STEP_FLOOR) {
				emit(s, 'Force Step Broken', { player, target: forceTargetOf(s, player) - 1 });
			}
			return;
		}
	}
}

/**
 * Sends a wave from `source` for `player`, as the tier of the piece there.
 * + rays Grow `player`'s healthy Runes and Spars and heal their chipped
 * pieces; × rays hit enemy pieces (see `hit`). Each ray passes through
 * `player`'s healthy Atoms (with conduction) and acts on at most the first
 * square after them. With `wrapWaves` a ray leaving one edge comes back in
 * at the other, for at most three steps (a fourth would reach the source). On
 * a 4×4 torus two rays can reach the same square, so a wave changes each
 * piece at most once. Every ray is read from the board as it stands before
 * any effect, so applying the effects in turn is the same as applying them at
 * once: pieces a wave changes never wave in turn.
 */
export function fireWave(s: State, player: PlayerSide, source: Position, which: 'all' | 'plus' | 'cross' | 'nova' | 'nova-mine' = 'all', as?: Tier, wrapAs?: Tier): void {
	const nova = which === 'nova' ? 'all' : which === 'nova-mine' ? 'mine' : undefined;
	const { rays, hits, tier, pulls } = traceWave(s, player, source, { plusOnly: which === 'plus', crossOnly: which === 'cross', nova, tier: as, wrapAs });
	emit(s, 'Wave Fired', { player, position: { ...source }, rays, tier, ...(nova ? { nova: true as const } : {}) });
	const breaks = applyHits(s, player, hits, tier, true);
	pullAtoms(s, player, source, pulls);
	// `per-wave`: one Force step for the whole wave, if it broke anything.
	if (breaks > 0 && s.options.knockForce === 'per-wave') moveForce(s, player, s.options.hackForce, source, 'hack');
}

/** `atomsPull`: each of `player`'s Atoms the wave reached pulls the Force 1, together. */
function pullAtoms(s: State, player: PlayerSide, source: Position, pulls: Position[]): void {
	if (!pulls.length) return;
	for (const p of pulls) emit(s, 'Atom Pulled', { player, position: { ...p }, from: { ...source } });
	moveForce(s, player, pulls.length, source, 'pull');
}

/** What a wave changes, in turn: your pieces grow or heal, theirs are hit (moving the Force by its rules, unless `force` is false). Returns how many it broke. */
function applyHits(s: State, player: PlayerSide, hits: Map<number, { cell: Cell; use: 'grow' | 'heal' | 'hack' }>, tier: Tier, force: boolean): number {
	let breaks = 0;
	for (const { cell, use } of hits.values()) {
		const position = { ...cell.position };
		const { tier: from } = cell.piece!;
		if (use === 'grow') emit(s, 'Piece Grown', { player, position, to: tierUp(s.options, from) as Exclude<Tier, 'rune'>, cause: 'wave' });
		else if (use === 'heal') emit(s, 'Piece Healed', { player, position, tier: from, cause: 'wave' });
		else if (hit(s, player, cell, tier, 'wave', force)) breaks++;
	}
	return breaks;
}

/**
 * What a wave of tier `by`'s + ray does to its own side's piece: evolve a
 * healthy piece below an Atom (with `plusReach: 'lower'`, only one below
 * `by`), or heal a chipped piece (with `healFirst`; a chipped Atom is
 * always healed).
 */
function plusEffect(options: Pick<Options, 'healFirst' | 'plusReach'>, piece: Piece, by: Tier): 'grow' | 'heal' | null {
	if (piece.chipped) return options.healFirst || piece.tier === 'atom' ? 'heal' : 'grow';
	if (piece.tier === 'atom') return null;
	return options.plusReach === 'lower' && RANK[piece.tier] >= RANK[by] ? null : 'grow';
}

/**
 * A wave's rays and what they would change, read from the board as it stands
 * (see `fireWave`). A Nuke's blast fires the × rays only (`crossOnly`),
 * with its own conduction. `tier`: the tier it goes out as, when the square
 * may be empty by then (a v3.15 Hack that voided a Rune); otherwise the
 * piece's there. With `rayReach: 'beside'` each ray goes one square.
 */
function traceWave(s: State, player: PlayerSide, source: Position, opts: { crossOnly?: boolean; plusOnly?: boolean; nova?: 'all' | 'mine'; conduction?: boolean; tier?: Tier; wrapAs?: Tier } = {}) {
	const rays: WaveRay[] = [];
	const hits = new Map<number, { cell: Cell; use: 'grow' | 'heal' | 'hack' }>();
	// `atomsPull`: your Atoms a lifting ray reaches (they can't rise), each once.
	const pulled = new Map<number, Position>();
	const tier = opts.tier ?? cellAt(s, source)!.piece!.tier;
	const { chippedConduct } = s.options;
	// With `wrapAtomsOnly` only an Atom's waves wrap (`wrapAs`: the tier to judge by, if not the wave's).
	const wrap = s.options.wrapWaves && (!s.options.wrapAtomsOnly || (opts.wrapAs ?? tier) === 'atom');
	const beside = s.options.rayReach === 'beside';
	const conduction = !beside && (opts.conduction ?? s.options.conduction);
	const maxSteps = beside ? 1 : MAX_STEPS;
	// One step along a ray: off the board without wrapping (null), or round to the other edge with it.
	const step = (p: Position, d: { row: number; col: number }): Position | null => {
		const next = { row: p.row + d.row, col: p.col + d.col };
		if (!wrap) return inBounds(next) ? next : null;
		return { row: (next.row + 4) % 4, col: (next.col + 4) % 4 };
	};
	// A ray passes through the source's Atoms, but a chipped one stops it unless `chippedConduct`.
	const conducts = (p: Position): boolean => {
		const cell = s.board[p.row][p.col];
		return conduction && hasAtomOf(cell, player) && (chippedConduct || !cell.piece!.chipped);
	};
	for (const direction of DIRECTIONS) {
		const orthogonal = direction.row === 0 || direction.col === 0;
		if (orthogonal && opts.crossOnly) continue;
		if (!orthogonal && opts.plusOnly) continue;
		// Reaching only lower tiers (v3.10), nothing is below a Rune: its × rays would reach nothing.
		if (tier === 'rune' && !orthogonal && s.options.waveReach === 'lower') continue;
		const path: Position[] = [];
		let p = step(source, direction);
		while (p && path.length < maxSteps - 1 && conducts(p)) {
			path.push(p);
			p = step(p, direction);
		}
		// Off the board (without wrapping), or (wrapping) three steps through your own Atoms with nothing past them.
		if (!p || conducts(p)) {
			if (p) path.push(p);
			rays.push({ direction: { ...direction }, path, end: 'edge' });
			continue;
		}
		const cell = s.board[p.row][p.col];
		const target = cell.piece;
		path.push(p);
		let use: 'grow' | 'heal' | 'hack' | null = null;
		// A nova (Grow by tier) works every way: yours rise on all eight squares, theirs drop (unless only `mine`).
		const lifts = !!opts.nova || orthogonal;
		if (opts.nova) {
			if (target?.owner === player) use = plusEffect(s.options, target, tier);
			else if (target && opts.nova === 'all' && waveReaches(s.options, tier, target.tier)) use = 'hack';
		} else if (target?.owner === player) use = orthogonal ? plusEffect(s.options, target, tier) : null;
		else if (target && !orthogonal && waveReaches(s.options, tier, target.tier)) use = 'hack';
		// A lifting ray that reaches your healthy Atom: it pulls the Force instead.
		if (s.options.atomsPull && lifts && !use && target?.owner === player && target.tier === 'atom' && !target.chipped) pulled.set(p.row * 4 + p.col, { ...p });
		let end: WaveRay['end'];
		if (!target) end = 'empty';
		else if (use) {
			end = 'effect';
			// Two rays can meet on one square: it changes once.
			hits.set(p.row * 4 + p.col, { cell, use });
		}
		// An Atom no ray can change stops it.
		else if (target.tier === 'atom') end = 'blocked';
		else end = 'unaffected';
		rays.push({ direction: { ...direction }, path, end });
	}
	return { rays, hits, tier, pulls: [...pulled.values()] };
}

/**
 * `player` hits the enemy piece in `cell`, with a die (`by` null) or a wave
 * of tier `by` (see `hitOutcome`). A chip only marks it. A Break knocks it
 * down a tier (a Rune is gone): a chipped piece stays chipped on its new tier
 * with `chipsPersist`, and the Force moves `hackForce` toward the hacker
 * (by `knockForce`'s rule; never for a Nuke's blast, `force` false).
 * Returns whether it broke.
 */
function hit(s: State, player: PlayerSide, cell: Cell, by: Tier | null, cause: EffectCause, force = true): boolean {
	const position = { ...cell.position };
	const { owner, tier, chipped } = cell.piece!;
	if (hitOutcome(s.options, by, cell.piece!) === 'chip') {
		emit(s, 'Piece Chipped', { player, owner, position, tier, cause });
		return false;
	}
	const to = tierDown(s.options, tier) as Exclude<Tier, 'atom'> | null;
	const stays = !!to && !!chipped && s.options.chipsPersist;
	emit(s, 'Piece Hacked', { player, owner, position, from: tier, to, cause, ...(stays ? { chipped: true } : {}) });
	const { knockForce } = s.options;
	if (force && (knockForce === 'all' || (knockForce === 'waves' && cause === 'wave'))) moveForce(s, player, s.options.hackForce, position, 'hack');
	return true;
}

/** Each element's pieces, by side: what population and advantage Pulls count (healthy ones only with `pullHealthyOnly`). */
export function territory(state: State): Record<Element, Record<PlayerSide, number>> {
	const out = Object.fromEntries(ELEMENTS.map(e => [e, { light: 0, dark: 0 }])) as Record<Element, Record<PlayerSide, number>>;
	for (const cell of state.board.flat()) {
		const p = cell.piece;
		if (p && !(state.options.pullHealthyOnly && p.chipped)) out[cell.element][p.owner] += state.options.pullTiers ? RANK[p.tier] : 1;
	}
	return out;
}

/** A Pull's strength on `element` for `player`, before the cap: their pieces there, less the opponent's for an advantage Pull. */
function territoryPull(state: State, player: PlayerSide, element: Element, counts = territory(state)): number {
	const here = counts[element];
	return state.options.pull === 'population' ? here[player] : here[player] - here[opponent(player)];
}

/**
 * What a Pull with one die showing `face` would do for `player`: how far it
 * moves the Force, and the element it counts (a Wild counts `player`'s best,
 * the first in `ELEMENTS` order on a tie; or, with `wildPull: 'one'`, Pulls 1
 * and counts none). Null when that die can't Pull: it
 * isn't a die that may Pull (`pullDice`), or a population or advantage Pull
 * would be 0 or less. A flat Pull is always open, even of 0 (as in v3.10,
 * where every die always had a move). It doesn't look at `pullLimit` (see
 * `canPull`).
 */
export function pullOf(state: State, player: PlayerSide, face: Face): { force: number; element?: Element } | null {
	const o = state.options;
	if ((o.pullDice === 'elemental' && face === 'wild') || (o.pullDice === 'wild' && face !== 'wild')) return null;
	if (o.pull === 'flat') return { force: o.pullForce };
	// A Wild Pulls a flat 1 (`wildPull: 'one'`), wherever the board stands.
	if (face === 'wild' && o.wildPull === 'one') return { force: 1 };
	const counts = territory(state);
	const options = isElement(face) ? [face] : ELEMENTS;
	let best: { force: number; element: Element } | null = null;
	for (const element of options) {
		const force = Math.min(o.pullCap, territoryPull(state, player, element, counts));
		if (force > 0 && (!best || force > best.force)) best = { force, element };
	}
	return best;
}

/** The moves `moveLimit` can hold to once a cycle. */
export type LimitedMove = 'seed' | 'grow' | 'hack' | 'warp' | 'swap' | 'pull';

/** What `player`'s dice have done this cycle among the limited moves. */
const limitedUses = (state: State, player: PlayerSide): LimitedMove[] =>
	state.dice.filter(d => d.owner === player && d.used).flatMap(d => (d.pulled ? ['pull' as const] : d.use && d.use !== 'storm' ? [d.use] : []));

/** Each limited move's past tense, for the reasons. */
const DONE: Record<LimitedMove, string> = { seed: 'Seeded', grow: 'Grown', hack: 'Hacked', warp: 'Warped', swap: 'Swapped', pull: 'Pulled' };

/**
 * Why `player` can't make `move` again this cycle, or null while they may:
 * with `moveLimit: 'each'` not after one of the same, and not a second Pull
 * with `pullLimit: 'cycle'`.
 */
export function whyMoveClosed(state: State, player: PlayerSide, move: LimitedMove): string | null {
	const done = limitedUses(state, player);
	const limit = state.options.moveLimit;
	const again = done.includes(move) && (limit === 'each' || (move === 'pull' && state.options.pullLimit === 'cycle'));
	if (!again) return null;
	return `You have already ${DONE[move]} this cycle.`;
}

/** Whether `player` may still Pull this cycle (see `whyMoveClosed`). */
export const canPull = (state: State, player: PlayerSide): boolean => !whyMoveClosed(state, player, 'pull');

/** `player` Pulls with `dice` (one die; v3.10 also both): the Force moves toward them by each die's Pull. */
export function pullDice(s: State, player: PlayerSide, dice: Die[]): void {
	const pulls = dice.map(d => pullOf(s, player, d.face));
	const force = pulls.reduce((sum, p) => sum + (p?.force ?? 0), 0);
	const element = dice.length === 1 ? pulls[0]?.element : undefined;
	emit(s, 'Dice Pulled', { player, dieIds: dice.map(d => d.id), faces: dice.map(d => d.face), force, ...(element ? { element } : {}) });
	moveForce(s, player, force, undefined, 'pull');
}

/** Moves the Force `steps` toward `player`, held at its ends. */
export function moveForce(s: State, player: PlayerSide, steps: number, position: Position | undefined, cause: 'hack' | 'pull' | 'nuke' | 'drift'): void {
	if (steps <= 0) return;
	// The Force stops at the end of the mover's side: its last step, past any broken off.
	const limit = forceTargetOf(s, player);
	const from = s.force;
	const to = player === 'light' ? Math.min(limit, from + steps) : Math.max(-limit, from - steps);
	if (to === from) return;
	emit(s, 'Force Moved', { player, from, to, ...(position ? { position: { ...position } } : {}), cause });
}

/** The Force's drift at the end of a cycle (`drift`): toward the side ahead on the board, and how far. Null with no drift, or level. */
export function driftOf(state: State): { player: PlayerSide; steps: number } | null {
	const d = state.options.drift;
	if (d === 'none') return null;
	const counts = pieceCount(state);
	const total = (side: PlayerSide) => (d === 'pieces' ? TIERS.reduce((sum, t) => sum + counts[side][t], 0) : counts[side].atom);
	const diff = total('light') - total('dark');
	if (diff === 0) return null;
	return { player: diff > 0 ? 'light' : 'dark', steps: d === 'atom-lead' ? 1 : Math.abs(diff) };
}

/** Whether `side` could ever use a die on the board again with some roll (a Pull doesn't count). */
export function canEverAct(state: State, side: PlayerSide): boolean {
	for (const face of ANY_FACE) {
		if (diceActions(state, side, [{ id: -1, face, owner: side, used: false }]).length > 0) return true;
	}
	return false;
}

/** Why the game ends at the end of this cycle, or null to play on. */
export function endingOf(s: State): Ending | null {
	const early = s.options.earlyEndings;
	if (early && s.board.flat().every(c => !isEmptySquare(c))) return 'full-board';
	if (s.cycle >= s.options.cycleCap) return 'cycle-cap';
	if (early && !canEverAct(s, 'light') && !canEverAct(s, 'dark')) return 'deadlock';
	return null;
}

/**
 * Who leads the cycle after `s`: the other side (`alternate`), or the side
 * the Force favors (`force`) or is against (`trailing`). An even Force
 * alternates.
 */
export function nextLead(s: State): PlayerSide {
	const rule = s.options.leadRule;
	if (rule !== 'alternate' && s.force !== 0) {
		const favored: PlayerSide = s.force > 0 ? 'light' : 'dark';
		return rule === 'force' ? favored : opponent(favored);
	}
	return opponent(s.lead);
}

/**
 * The starting Atoms and cycle 1's lead, drawn from the game's seed from
 * `cursor` on. Returns how many draws were used.
 */
export function dealSetup(
	seed: number,
	cursor: number,
	options: Options
): { atoms: { position: Position; owner: PlayerSide }[]; runes: { position: Position; owner: PlayerSide }[]; lead: PlayerSide; used: number } {
	const [a, b, c] = draws(seed, cursor, 3);
	const square = (index: number): Position => ({ row: Math.floor(index / 4), col: index % 4 });
	const atoms: { position: Position; owner: PlayerSide }[] = [];
	const taken = new Set<number>();
	if (options.startAtoms !== 'none') {
		const first = Math.floor(a * 16);
		// Mirrored: the point opposite through the centre (no square is its own mirror on a 4×4 board).
		const second = options.startAtoms === 'mirrored' ? 15 - first : (first + 1 + Math.floor(b * 15)) % 16;
		atoms.push({ position: square(first), owner: 'light' }, { position: square(second), owner: 'dark' });
		taken.add(first).add(second);
	}
	const lead: PlayerSide = options.firstLead === 'random' && c < 0.5 ? 'dark' : 'light';
	// A Rune each (`startRune`), drawn after everything else, so games without it deal as they always have.
	const runes: { position: Position; owner: PlayerSide }[] = [];
	if (!options.startRune) return { atoms, runes, lead, used: 3 };
	const [d, e] = draws(seed, cursor + 3, 2);
	const free = () => Array.from({ length: 16 }, (_, i) => i).filter(i => !taken.has(i));
	const light = free()[Math.floor(d * free().length)];
	taken.add(light);
	const dark = options.startAtoms === 'mirrored' && !taken.has(15 - light) ? 15 - light : free()[Math.floor(e * free().length)];
	runes.push({ position: square(light), owner: 'light' }, { position: square(dark), owner: 'dark' });
	return { atoms, runes, lead, used: 5 };
}
