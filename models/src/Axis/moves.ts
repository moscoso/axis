import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { cellAt, dieById, draws, emit, faceName, forceSign, opponent } from './core';
import { DieUse, EffectCause, PulseRay } from './events';
import { Action, Cell, Die, Element, ELEMENTS, Ending, Face, isElement, Options, Piece, Position, State, Tier } from './types';

/**
 * Rules draft v3.11 (Formation & Dominion), with v3.10 as options.
 *
 * - Pieces stand on three tiers, a Rune, a Gem and an Atom, and each is
 *   healthy or cracked. A cracked piece breaks at the next hit, whatever hits
 *   it; only a + ray heals it, and it never pulses.
 * - Every die plays on its own element's squares (with `castOnElement`), and
 *   a Wild anywhere. One die Casts a Rune on an empty square (with `gemCast`,
 *   a pair Casts a Gem). What is Cast pulses. Atoms only come by evolving.
 * - A die on your own healthy Rune or Gem Evolves it a tier, and it pulses as
 *   its new tier. A die on your own Atom (with `warpAnyTier`, any piece)
 *   Warps it for Force. A die on an enemy piece hits it (see `hit`).
 * - A pulse sends eight rays. + rays Evolve your healthy Runes and Gems and
 *   heal your cracked pieces; × rays hit enemy pieces: a higher tier breaks a
 *   healthy lower one at once, anything else cracks it, and a cracked piece
 *   breaks. With `pulseReach: 'lower'` (v3.10) × reaches only lower tiers.
 *   Rays pass through your healthy Atoms (with `conduction`) and stop at
 *   anything else. With `wrapPulses` a ray leaving one edge comes back in at
 *   the other, for at most three steps. A pulse changes a piece at most once,
 *   and pieces a pulse changes never pulse in turn.
 * - Nuke (v3.12, instead of Warp): dice (`nukeDice`) sacrifice your
 *   healthy Atom. It gives 1 Force and 1 more for each healthy piece of yours
 *   beside it (which cracks), and blasts the enemy with the Atom's × rays
 *   (their Breaks move no Force). It never heals or grows anything.
 * - Shift (v3.12): two dice (`shiftDice`) move your healthy piece one
 *   square beside it (never round the edges) onto an empty square (with
 *   `shiftSwap`, or swap it with your piece there). No pulse, no Force.
 * - A Break knocks a piece down a tier and moves the Force `attackForce`
 *   (`knockForce` says which). A Pull moves it by your pieces on the die's
 *   element, less theirs (`pull`), once a cycle (`pullLimit`).
 * - The Force wins at once at ±`forceTarget` (Forcebreak), and so do four of
 *   a side's Atoms in a line (Atommate, with `atommate`). Otherwise the most
 *   Atoms wins at the cycle limit (with `earlyEndings`, also when the board
 *   fills, or nobody could ever act again).
 */

/** An action that uses dice on the board. */
export type DiceAction = Extract<Action, { type: 'cast-rune' | 'cast-gem' | 'evolve' | 'attack' | 'warp' | 'nuke' }>;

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
export const RANK: Record<Tier, number> = { rune: 1, gem: 2, core: 3, atom: 4 };

/** The tier an Evolve lifts a piece to: Rune → Spar → Core → Atom (with three tiers a Spar → Atom). None above an Atom. */
export function tierUp(options: Pick<Options, 'tiers'>, tier: Tier): Tier | null {
	if (tier === 'rune') return 'gem';
	if (tier === 'gem') return options.tiers === 4 ? 'core' : 'atom';
	return tier === 'core' ? 'atom' : null;
}

/** The tier a Break knocks a piece down to: Atom → Core → Spar → Rune (with three tiers an Atom → Spar). A Rune has none, so it is gone. */
export function tierDown(options: Pick<Options, 'tiers'>, tier: Tier): Tier | null {
	if (tier === 'atom') return options.tiers === 4 ? 'core' : 'gem';
	if (tier === 'core') return 'gem';
	return tier === 'gem' ? 'rune' : null;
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

/** A line of four of `side`'s Atoms, if they have one (Atommate). With `atommateHealthy`, a cracked Atom doesn't count. */
export function atommateOf(state: State, side: PlayerSide): Position[] | null {
	const counts = (cell: Cell) => hasAtomOf(cell, side) && !(state.options.atommateHealthy && cell.piece!.cracked);
	const line = LINES.find(l => l.every(p => counts(state.board[p.row][p.col])));
	return line ? line.map(p => ({ ...p })) : null;
}

/** Each side's pieces on the board, by tier. */
export function pieceCount(state: State): Record<PlayerSide, Record<Tier, number>> {
	const count = { light: { rune: 0, gem: 0, core: 0, atom: 0 }, dark: { rune: 0, gem: 0, core: 0, atom: 0 } };
	for (const cell of state.board.flat()) if (cell.piece) count[cell.piece.owner][cell.piece.tier]++;
	return count;
}

/** Atoms each side owns on the board, cracked ones included. */
export function atomCount(state: State): Record<PlayerSide, number> {
	const count = pieceCount(state);
	return { light: count.light.atom, dark: count.dark.atom };
}

/** Whether a die showing `face` may be used on `cell`: a Wild, or the square's own element. */
export const matchesSquare = (face: Face, cell: Cell): boolean => face === 'wild' || face === cell.element;

/** Whether a die showing `face` may Cast on `cell`: anywhere, or (with `castOnElement`) only on its own element's squares (a Wild anywhere). */
const castFits = (state: Pick<State, 'options'>, face: Face, cell: Cell): boolean => !state.options.castOnElement || matchesSquare(face, cell);

/**
 * What `player` using a die showing `face` on `cell`'s piece would do: Evolve
 * their own healthy piece below an Atom, or Attack any enemy piece. Null when
 * the die can't be used that way there: the wrong element, an empty square,
 * their own Atom (the top tier; it can Warp, see `warpDestinations`), or
 * their own cracked piece (only a + ray heals it).
 */
export function dieUse(player: PlayerSide, face: Face, cell: Cell): DieUse | null {
	if (!cell.piece || !matchesSquare(face, cell)) return null;
	if (cell.piece.owner !== player) return 'attack';
	return cell.piece.tier === 'atom' || cell.piece.cracked ? null : 'evolve';
}

/** Whether `player` could Warp or Nuke the piece on `cell`: their own healthy Atom. */
export const ownAtom = (player: PlayerSide, cell: Cell): boolean => hasAtomOf(cell, player) && !cell.piece!.cracked;

/** Whether two dice showing `a` and `b` Nuke an Atom on `cell`: a pair of its element (two of it, it and a Wild, or two Wilds). */
export const nukeFits = (a: Face, b: Face, cell: Cell): boolean => pairFits(pairOf(a, b), cell);

/** The four squares beside `position`, round the edges with `wrapPulses` (fewer at an edge without). */
export function besideOf(state: Pick<State, 'options'>, position: Position): Position[] {
	const out: Position[] = [];
	for (const d of DIRECTIONS.slice(0, 4)) {
		const p = { row: position.row + d.row, col: position.col + d.col };
		if (state.options.wrapPulses) out.push({ row: (p.row + 4) % 4, col: (p.col + 4) % 4 });
		else if (inBounds(p)) out.push(p);
	}
	return out;
}

/** Where `player`'s Atom on `from` can Warp to: an empty square beside it, round the edges. */
export const warpDestinations = (state: State, from: Position): Position[] =>
	besideOf(state, from).filter(p => isEmptySquare(state.board[p.row][p.col]));

/**
 * The pieces a Nuke on `position` draws energy from: `player`'s healthy
 * pieces beside it, any tier, round the edges with wrapping but never
 * through conduction. Cracked pieces give nothing.
 */
export function nukeDrain(state: State, player: PlayerSide, position: Position): Position[] {
	return besideOf(state, position).filter(p => {
		const piece = state.board[p.row][p.col].piece;
		return !!piece && piece.owner === player && !piece.cracked;
	});
}

/** The Force a Nuke on `position` gives `player`: 1, and 1 for each piece it drains (5 at most). */
export const nukeForceOf = (state: State, player: PlayerSide, position: Position): number => 1 + nukeDrain(state, player, position).length;

/**
 * What a hit does to `piece`: a die's (`by` null) or a pulse's of tier `by`.
 * Without cracks (v3.10, v3.13) every hit breaks. With them, a cracked
 * piece breaks, whatever hits it; a healthy one breaks when a higher tier's
 * pulse hits it, or a die with `dieAttack: 'break'`; anything else cracks it.
 */
export function hitOutcome(options: Pick<Options, 'dieAttack' | 'cracks'>, by: Tier | null, piece: Pick<Piece, 'tier' | 'cracked'>): 'crack' | 'break' {
	if (!options.cracks || piece.cracked) return 'break';
	if (by === null) return options.dieAttack === 'break' ? 'break' : 'crack';
	return RANK[by] > RANK[piece.tier] ? 'break' : 'crack';
}

/** Whether a pulse of tier `by` can hit an enemy piece of tier `target`: any tier, its own tier or lower (`equal`), or only a lower one (`lower`). */
export function pulseReaches(options: Pick<Options, 'pulseReach'>, by: Tier, target: Tier): boolean {
	if (options.pulseReach === 'lower') return RANK[by] > RANK[target];
	return options.pulseReach !== 'equal' || RANK[by] >= RANK[target];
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

/** Every board action `player` could take with `dice` (a Gem needs both of them). Pulls are added by `playsFor`. */
export function diceActions(state: State, player: PlayerSide, dice: Die[]): DiceAction[] {
	const out: DiceAction[] = [];
	const cells = state.board.flat();
	for (const die of dice) {
		for (const cell of cells) {
			if (isEmptySquare(cell) && castFits(state, die.face, cell)) out.push({ type: 'cast-rune', dieId: die.id, target: cell.position });
		}
		for (const cell of cells) {
			const use = dieUse(player, die.face, cell);
			if (use) out.push({ type: use, dieId: die.id, target: cell.position });
			if (ownAtom(player, cell) && matchesSquare(die.face, cell)) {
				for (const to of warpDestinations(state, cell.position)) out.push({ type: 'warp', dieId: die.id, target: cell.position, to });
			}
		}
	}
	if (dice.length === 2) {
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		for (const cell of cells) {
			if (ownAtom(player, cell) && nukeFits(dice[0].face, dice[1].face, cell)) out.push({ type: 'nuke', dieIds, target: cell.position });
		}
	}
	if (dice.length === 2 && state.options.gemCast) {
		const pair = pairOf(dice[0].face, dice[1].face);
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		if (pair) {
			for (const cell of cells) {
				const fits = pairFits(pair, cell);
				if (isEmptySquare(cell) && (fits || !state.options.castOnElement)) {
					out.push({ type: 'cast-gem', dieIds, target: cell.position });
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
		case 'cast-rune': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'That square is not empty.';
			return castFits(state, die.face, cell) ? null : `A ${faceName(die.face)} die can only Cast on ${faceName(die.face)} squares.`;
		}
		case 'cast-gem': {
			if (!state.options.gemCast) return 'There is no Gem Cast in these rules.';
			const [a, b] = action.dieIds.map(own);
			if (!a || !b || a.id === b.id) return 'A Gem needs both of your dice.';
			const pair = pairOf(a.face, b.face);
			if (!pair) return 'A Gem needs a pair: two of an element, one with a Wild, or two Wilds.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'Cast a Gem on an empty square.';
			if (!state.options.castOnElement) return null;
			return pairFits(pair, cell) ? null : `That square is not ${faceName(pair as Element)}.`;
		}
		case 'evolve':
		case 'attack': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell?.piece) return 'There is no piece there.';
			if (hasAtomOf(cell, player)) return 'Your Atom is already the top tier.';
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only be used on ${faceName(die.face)} squares.`;
			if (dieUse(player, die.face, cell) === action.type) return null;
			if (action.type === 'attack') return 'Attack an enemy piece.';
			return cell.piece.owner === player ? 'A cracked piece is healed only by a + ray.' : 'Evolve one of your own pieces.';
		}
		case 'warp': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell || !ownAtom(player, cell)) return 'Warp one of your own Atoms.';
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only Warp an Atom on a ${faceName(die.face)} square.`;
			const to = action.to;
			const ok = !!to && warpDestinations(state, cell.position).some(p => p.row === to.row && p.col === to.col);
			return ok ? null : 'Warp it to an empty square beside it.';
		}
		case 'nuke': {
			const ids: number[] = Array.isArray(action.dieIds) ? action.dieIds : [];
			const [a, b] = ids.map(own);
			if (ids.length !== 2 || !a || !b || a.id === b.id) return 'A Nuke takes both of your dice.';
			const cell = cellAt(state, action.target);
			if (!cell || !ownAtom(player, cell)) return 'Nuke one of your own Atoms.';
			if (nukeFits(a.face, b.face, cell)) return null;
			const pair = pairOf(a.face, b.face);
			return pair ? `That Atom is not on a ${faceName(pair as Element)} square.` : 'A Nuke needs a pair: two of the Atom\'s element, one with a Wild, or two Wilds.';
		}
		default:
			return 'That is not a move in these rules.';
	}
}

/** Applies a validated action for `player`, emitting its events. */
export function resolveDiceAction(s: State, player: PlayerSide, action: DiceAction): void {
	const position = { ...action.target };
	const cell = cellAt(s, action.target)!;
	switch (action.type) {
		case 'cast-rune': {
			// One die Casts a Rune; it pulses as a Rune.
			const die = dieById(s, action.dieId);
			emit(s, 'Piece Cast', {
				player,
				dieId: die.id,
				element: isElement(die.face) ? die.face : cell.element,
				position,
				tier: 'rune',
				...(die.face === 'wild' ? { wild: true } : {}),
			});
			firePulse(s, player, position);
			return;
		}
		case 'cast-gem': {
			// A pair Casts a Gem; it pulses as a Gem.
			const [a, b] = action.dieIds.map(id => dieById(s, id));
			const pair = pairOf(a.face, b.face);
			emit(s, 'Piece Cast', {
				player,
				dieId: a.id,
				pairDieId: b.id,
				element: pair && pair !== 'any' ? pair : cell.element,
				position,
				tier: 'gem',
				...(pair === 'any' ? { wild: true } : {}),
			});
			firePulse(s, player, position);
			return;
		}
		case 'evolve': {
			// Your healthy piece below an Atom rises a tier, then pulses as its new tier.
			const die = dieById(s, action.dieId);
			const tier = cell.piece!.tier;
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'evolve', tier });
			emit(s, 'Piece Evolved', { player, position, to: tierUp(s.options, tier) as Exclude<Tier, 'rune'>, cause: 'direct' });
			firePulse(s, player, position);
			return;
		}
		case 'attack': {
			// A die hits their piece. A direct Attack does not pulse.
			const die = dieById(s, action.dieId);
			const { tier } = cell.piece!;
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'attack', tier });
			hit(s, player, cell, null, 'direct');
			return;
		}
		case 'warp': {
			// Your Atom moves to an empty square beside it, then waves from there.
			const die = dieById(s, action.dieId);
			emit(s, 'Atom Warped', { player, dieId: die.id, face: die.face, from: position, to: { ...action.to } });
			firePulse(s, player, { ...action.to });
			return;
		}
		case 'nuke': {
			// Everything reads the board as it stands before the Nuke: what it drains, and where its blast reaches.
			const dice = action.dieIds.map(id => dieById(s, id));
			const drained = nukeDrain(s, player, position);
			const force = nukeForceOf(s, player, position);
			const blast = tracePulse(s, player, position, { crossOnly: true });
			emit(s, 'Atom Nuked', { player, dieIds: dice.map(d => d.id), faces: dice.map(d => d.face), element: cell.element, position, force });
			for (const p of drained) {
				emit(s, 'Energy Drained', { player, position: { ...p }, into: position, tier: cellAt(s, p)!.piece!.tier, cracked: false });
			}
			// The Atom's × rays, as its wave: what they break moves no Force (the Nuke's own Force is all it gives).
			emit(s, 'Pulse Fired', { player, position, rays: blast.rays, tier: 'atom', blast: true });
			for (const target of blast.hits.values()) hit(s, player, target.cell, 'atom', 'pulse', false);
			moveForce(s, player, force, position, 'nuke');
			return;
		}
	}
}

/**
 * Sends a pulse from `source` for `player`, as the tier of the piece there.
 * + rays Evolve `player`'s healthy Runes and Gems and heal their cracked
 * pieces; × rays hit enemy pieces (see `hit`). Each ray passes through
 * `player`'s healthy Atoms (with conduction) and acts on at most the first
 * square after them. With `wrapPulses` a ray leaving one edge comes back in
 * at the other, for at most three steps (a fourth would reach the source). On
 * a 4×4 torus two rays can reach the same square, so a pulse changes each
 * piece at most once. Every ray is read from the board as it stands before
 * any effect, so applying the effects in turn is the same as applying them at
 * once: pieces a pulse changes never pulse in turn.
 */
export function firePulse(s: State, player: PlayerSide, source: Position): void {
	const { rays, hits, tier } = tracePulse(s, player, source);
	emit(s, 'Pulse Fired', { player, position: { ...source }, rays, tier });
	let breaks = 0;
	for (const { cell, use } of hits.values()) {
		const position = { ...cell.position };
		const { tier: from } = cell.piece!;
		if (use === 'evolve') emit(s, 'Piece Evolved', { player, position, to: tierUp(s.options, from) as Exclude<Tier, 'rune'>, cause: 'pulse' });
		else if (use === 'heal') emit(s, 'Piece Healed', { player, position, tier: from, cause: 'pulse' });
		else if (hit(s, player, cell, tier, 'pulse')) breaks++;
	}
	// `per-pulse`: one Force step for the whole pulse, if it broke anything.
	if (breaks > 0 && s.options.knockForce === 'per-pulse') moveForce(s, player, s.options.attackForce, source, 'attack');
}

/**
 * What a pulse of tier `by`'s + ray does to its own side's piece: evolve a
 * healthy piece below an Atom (with `plusReach: 'lower'`, only one below
 * `by`), or heal a cracked piece (with `healFirst`; a cracked Atom is
 * always healed).
 */
function plusEffect(options: Pick<Options, 'healFirst' | 'plusReach'>, piece: Piece, by: Tier): 'evolve' | 'heal' | null {
	if (piece.cracked) return options.healFirst || piece.tier === 'atom' ? 'heal' : 'evolve';
	if (piece.tier === 'atom') return null;
	return options.plusReach === 'lower' && RANK[piece.tier] >= RANK[by] ? null : 'evolve';
}

/**
 * A pulse's rays and what they would change, read from the board as it stands
 * (see `firePulse`). A Nuke's blast fires the × rays only (`crossOnly`),
 * with its own conduction.
 */
function tracePulse(s: State, player: PlayerSide, source: Position, opts: { crossOnly?: boolean; conduction?: boolean } = {}) {
	const rays: PulseRay[] = [];
	const hits = new Map<number, { cell: Cell; use: 'evolve' | 'heal' | 'attack' }>();
	const tier = cellAt(s, source)!.piece!.tier;
	const { wrapPulses: wrap, crackedConduct } = s.options;
	const conduction = opts.conduction ?? s.options.conduction;
	// One step along a ray: off the board without wrapping (null), or round to the other edge with it.
	const step = (p: Position, d: { row: number; col: number }): Position | null => {
		const next = { row: p.row + d.row, col: p.col + d.col };
		if (!wrap) return inBounds(next) ? next : null;
		return { row: (next.row + 4) % 4, col: (next.col + 4) % 4 };
	};
	// A ray passes through the pulser's Atoms, but a cracked one stops it unless `crackedConduct`.
	const conducts = (p: Position): boolean => {
		const cell = s.board[p.row][p.col];
		return conduction && hasAtomOf(cell, player) && (crackedConduct || !cell.piece!.cracked);
	};
	for (const direction of DIRECTIONS) {
		const orthogonal = direction.row === 0 || direction.col === 0;
		if (orthogonal && opts.crossOnly) continue;
		// Reaching only lower tiers (v3.10), nothing is below a Rune: its × rays would reach nothing.
		if (tier === 'rune' && !orthogonal && s.options.pulseReach === 'lower') continue;
		const path: Position[] = [];
		let p = step(source, direction);
		while (p && path.length < MAX_STEPS - 1 && conducts(p)) {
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
		let use: 'evolve' | 'heal' | 'attack' | null = null;
		if (target?.owner === player) use = orthogonal ? plusEffect(s.options, target, tier) : null;
		else if (target && !orthogonal && pulseReaches(s.options, tier, target.tier)) use = 'attack';
		let end: PulseRay['end'];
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
	return { rays, hits, tier };
}

/**
 * `player` hits the enemy piece in `cell`, with a die (`by` null) or a pulse
 * of tier `by` (see `hitOutcome`). A crack only marks it. A Break knocks it
 * down a tier (a Rune is gone): a cracked piece stays cracked on its new tier
 * with `cracksPersist`, and the Force moves `attackForce` toward the attacker
 * (by `knockForce`'s rule; never for a Nuke's blast, `force` false).
 * Returns whether it broke.
 */
function hit(s: State, player: PlayerSide, cell: Cell, by: Tier | null, cause: EffectCause, force = true): boolean {
	const position = { ...cell.position };
	const { owner, tier, cracked } = cell.piece!;
	if (hitOutcome(s.options, by, cell.piece!) === 'crack') {
		emit(s, 'Piece Cracked', { player, owner, position, tier, cause });
		return false;
	}
	const to = tierDown(s.options, tier) as Exclude<Tier, 'atom'> | null;
	const stays = !!to && !!cracked && s.options.cracksPersist;
	emit(s, 'Piece Attacked', { player, owner, position, from: tier, to, cause, ...(stays ? { cracked: true } : {}) });
	const { knockForce } = s.options;
	if (force && (knockForce === 'all' || (knockForce === 'pulses' && cause === 'pulse'))) moveForce(s, player, s.options.attackForce, position, 'attack');
	return true;
}

/** Each element's pieces, by side: what population and advantage Pulls count (healthy ones only with `pullHealthyOnly`). */
export function territory(state: State): Record<Element, Record<PlayerSide, number>> {
	const out = Object.fromEntries(ELEMENTS.map(e => [e, { light: 0, dark: 0 }])) as Record<Element, Record<PlayerSide, number>>;
	for (const cell of state.board.flat()) {
		const p = cell.piece;
		if (p && !(state.options.pullHealthyOnly && p.cracked)) out[cell.element][p.owner]++;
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

/** Whether `player` may still Pull this cycle: always with `pullLimit: 'die'`, otherwise not after a Pull. */
export const canPull = (state: State, player: PlayerSide): boolean =>
	state.options.pullLimit === 'die' || !state.dice.some(d => d.owner === player && d.pulled);

/** `player` Pulls with `dice` (one die; v3.10 also both): the Force moves toward them by each die's Pull. */
export function pullDice(s: State, player: PlayerSide, dice: Die[]): void {
	const pulls = dice.map(d => pullOf(s, player, d.face));
	const force = pulls.reduce((sum, p) => sum + (p?.force ?? 0), 0);
	const element = dice.length === 1 ? pulls[0]?.element : undefined;
	emit(s, 'Dice Pulled', { player, dieIds: dice.map(d => d.id), faces: dice.map(d => d.face), force, ...(element ? { element } : {}) });
	moveForce(s, player, force, undefined, 'pull');
}

/** Moves the Force `steps` toward `player`, held at its ends. */
function moveForce(s: State, player: PlayerSide, steps: number, position: Position | undefined, cause: 'attack' | 'pull' | 'nuke'): void {
	if (steps <= 0) return;
	const limit = s.options.forceTarget;
	const from = s.force;
	const to = Math.max(-limit, Math.min(limit, from + steps * forceSign(player)));
	if (to === from) return;
	emit(s, 'Force Moved', { player, from, to, ...(position ? { position: { ...position } } : {}), cause });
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
): { atoms: { position: Position; owner: PlayerSide }[]; lead: PlayerSide; used: number } {
	const [a, b, c] = draws(seed, cursor, 3);
	const square = (index: number): Position => ({ row: Math.floor(index / 4), col: index % 4 });
	const atoms: { position: Position; owner: PlayerSide }[] = [];
	if (options.startAtoms !== 'none') {
		const first = Math.floor(a * 16);
		// Mirrored: the point opposite through the centre (no square is its own mirror on a 4×4 board).
		const second = options.startAtoms === 'mirrored' ? 15 - first : (first + 1 + Math.floor(b * 15)) % 16;
		atoms.push({ position: square(first), owner: 'light' }, { position: square(second), owner: 'dark' });
	}
	const lead: PlayerSide = options.firstLead === 'random' && c < 0.5 ? 'dark' : 'light';
	return { atoms, lead, used: 3 };
}
