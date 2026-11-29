import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { cellAt, dieById, draws, emit, faceName, forceSign } from './core';
import { DieUse, EffectCause, PulseRay } from './events';
import { Action, Cell, Die, Element, Ending, Face, isElement, Options, Position, State, Tier } from './types';

/**
 * Rules draft v3.10: Runes, Gems and Atoms, and the Force.
 *
 * - Pieces stand on three tiers: a Rune, a Gem and an Atom.
 * - Every die plays on its own element's squares (with `castOnElement`), and
 *   a Wild anywhere.
 * - One die Casts a Rune on an empty square; a pair (two of an element, an
 *   element and a Wild, or two Wilds) Casts a Gem on an empty square of its
 *   element. What is Cast pulses. Atoms only come by evolving.
 * - A die on your own Rune or Gem Evolves it a tier, and it pulses as its new
 *   tier. A die on your own Atom Warps it: the Atom is sacrificed to pull the
 *   Force `warpForce`. A die on any enemy piece Attacks it down a tier: an
 *   Atom to a Gem, a Gem to a Rune, and a Rune breaks.
 * - A pulse sends eight rays: + rays Evolve your pieces a tier; × rays Attack
 *   enemy pieces of a lower tier than the pulser only (other damage models
 *   reach further and crack; see `Options.damage` and `hitDamage`). Rays
 *   pass through your own Atoms (with `conduction`) and stop at anything
 *   else, an empty square included. With `wrapPulses` a ray leaving one edge comes back in at the
 *   other, for at most three steps. A pulse changes a piece at most once, and
 *   pieces a pulse changes never pulse in turn.
 * - With `strike`, a die on your own Atom can Strike instead of Warping: it
 *   fires its four × rays as an Atom's pulse, and stays.
 * - Every Attack moves the Force `attackForce` toward the attacker. Pull: one
 *   die, or both at once, pull the Force `pullForce` per die toward you (a
 *   Wild counts as one die like any other).
 * - The Force wins at once at ±`forceTarget` (Forcebreak), and so do four of
 *   a side's Atoms in a line (Atommate, with `atommate`). Otherwise the most
 *   Atoms wins when a supply runs out (or the board fills, or the cycle cap
 *   is reached, or nobody could ever act again).
 */

/** An action that uses dice on the board. */
export type DiceAction = Extract<Action, { type: 'cast-rune' | 'cast-gem' | 'evolve' | 'attack' | 'strike' | 'warp' }>;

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

/** Each tier's rank. A pulse's × rays reach only pieces of a lower rank. */
export const RANK: Record<Tier, number> = { rune: 1, gem: 2, atom: 3 };

/** How many hits a piece of `tier` takes before it drops a tier: 1 in v3.10's tiers, its rank with toughness (a Rune 1, a Gem 2, an Atom 3). */
export function toughness(mode: Options['damage'] | undefined, tier: Tier): number {
	return mode === 'toughness' ? RANK[tier] : 1;
}

/**
 * How hard a hit lands on an enemy piece of tier `target`, from a die (`by`
 * null) or a pulse of tier `by`; 0 when it can't reach it. In v3.10's tiers
 * a hit knocks a piece down at once, and a × ray reaches only lower tiers.
 * With toughness a die hits for `dieDamage` (1 by default), and a pulse for
 * 1 and 1 more for each tier it stands above its target.
 */
export function hitDamage(mode: Options['damage'] | undefined, by: Tier | null, target: Tier, dieDamage: number = 1): number {
	if (mode !== 'toughness') return by === null || RANK[by] > RANK[target] ? 1 : 0;
	return by === null ? dieDamage : 1 + Math.max(0, RANK[by] - RANK[target]);
}

/** The tier an Evolve lifts a Rune or a Gem to. */
const TIER_UP: Record<'rune' | 'gem', 'gem' | 'atom'> = { rune: 'gem', gem: 'atom' };

/** The tier an Attack knocks a piece down to; a Rune has none, so it breaks. */
const TIER_DOWN: Record<Tier, 'gem' | 'rune' | null> = { atom: 'gem', gem: 'rune', rune: null };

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

/** A line of four of `side`'s Atoms, if they have one (Atommate). */
export function atommateOf(state: State, side: PlayerSide): Position[] | null {
	const line = LINES.find(l => l.every(p => hasAtomOf(state.board[p.row][p.col], side)));
	return line ? line.map(p => ({ ...p })) : null;
}

/** Each side's pieces on the board, by tier. */
export function pieceCount(state: State): Record<PlayerSide, Record<Tier, number>> {
	const count = { light: { rune: 0, gem: 0, atom: 0 }, dark: { rune: 0, gem: 0, atom: 0 } };
	for (const cell of state.board.flat()) if (cell.piece) count[cell.piece.owner][cell.piece.tier]++;
	return count;
}

/** Atoms each side owns on the board. */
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
 * their own Rune or Gem, or Attack any enemy piece. Null when the die can't be
 * used there: the wrong element, an empty square, or their own Atom, which is
 * already the top tier.
 */
export function dieUse(player: PlayerSide, face: Face, cell: Cell): DieUse | null {
	if (!cell.piece || !matchesSquare(face, cell)) return null;
	if (cell.piece.owner !== player) return 'attack';
	return cell.piece.tier === 'atom' ? null : 'evolve';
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
		if (state.supply[player] > 0) {
			for (const cell of cells) {
				if (isEmptySquare(cell) && castFits(state, die.face, cell)) out.push({ type: 'cast-rune', dieId: die.id, target: cell.position });
			}
		}
		for (const cell of cells) {
			const use = dieUse(player, die.face, cell);
			if (use === 'evolve' || use === 'attack') out.push({ type: use, dieId: die.id, target: cell.position });
			// A die on your own Atom (its square's element, or a Wild) Warps it, or Strikes with it.
			else if (hasAtomOf(cell, player) && matchesSquare(die.face, cell)) {
				if (state.options.warpForce > 0) out.push({ type: 'warp', dieId: die.id, target: cell.position });
				if (state.options.strike && strikeReaches(state, player, cell.position)) out.push({ type: 'strike', dieId: die.id, target: cell.position });
			}
		}
	}
	if (dice.length === 2) {
		const pair = pairOf(dice[0].face, dice[1].face);
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		if (pair) {
			for (const cell of cells) {
				const fits = pairFits(pair, cell);
				if (state.supply[player] > 0 && isEmptySquare(cell) && (fits || !state.options.castOnElement)) {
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
			if (state.supply[player] <= 0) return 'Your supply is empty.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'That square is not empty.';
			return castFits(state, die.face, cell) ? null : `A ${faceName(die.face)} die can only Cast on ${faceName(die.face)} squares.`;
		}
		case 'cast-gem': {
			const [a, b] = action.dieIds.map(own);
			if (!a || !b || a.id === b.id) return 'A Gem needs both of your dice.';
			const pair = pairOf(a.face, b.face);
			if (!pair) return 'A Gem needs a pair: two of an element, one with a Wild, or two Wilds.';
			if (state.supply[player] <= 0) return 'Your supply is empty.';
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
			return action.type === 'evolve' ? 'Evolve one of your own pieces.' : 'Attack an enemy piece.';
		}
		case 'strike': {
			const die = own(action.dieId);
			if (!state.options.strike) return 'There is no Strike in these rules.';
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell || !hasAtomOf(cell, player)) return 'Strike with one of your own Atoms.';
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only Strike with an Atom on a ${faceName(die.face)} square.`;
			return strikeReaches(state, player, cell.position) ? null : 'No × ray from that Atom would hit anything.';
		}
		case 'warp': {
			const die = own(action.dieId);
			if (state.options.warpForce <= 0) return 'There is no Warp in these rules.';
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell || !hasAtomOf(cell, player)) return 'Warp one of your own Atoms.';
			return matchesSquare(die.face, cell) ? null : `A ${faceName(die.face)} die can only Warp an Atom on a ${faceName(die.face)} square.`;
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
			// Your Rune or Gem rises a tier, then pulses as its new tier.
			const die = dieById(s, action.dieId);
			const tier = cell.piece!.tier as 'rune' | 'gem';
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'evolve', tier });
			emit(s, 'Piece Evolved', { player, position, to: TIER_UP[tier], cause: 'direct' });
			firePulse(s, player, position);
			return;
		}
		case 'attack': {
			// Their piece drops a tier. A direct Attack does not pulse.
			const die = dieById(s, action.dieId);
			const { tier } = cell.piece!;
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'attack', tier });
			strike(s, player, cell, hitDamage(s.options.damage, null, tier, s.options.dieDamage ?? 1), 'direct');
			return;
		}
		case 'strike': {
			// Your Atom fires its × rays, and stays as it is.
			const die = dieById(s, action.dieId);
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'strike', tier: 'atom' });
			firePulse(s, player, position, true);
			return;
		}
		case 'warp': {
			// Your Atom is sacrificed to pull the Force.
			const die = dieById(s, action.dieId);
			emit(s, 'Atom Warped', { player, dieId: die.id, face: die.face, element: cell.element, position });
			moveForce(s, player, s.options.warpForce, position, 'warp');
			return;
		}
	}
}

/**
 * Sends a pulse from `source` for `player`, as the tier of the piece there.
 * + rays Evolve `player`'s pieces a tier; × rays Attack enemy pieces of a
 * lower tier (nothing is below a Rune, so a Rune fires only its + rays). Each
 * ray passes through `player`'s Atoms (with conduction) and acts on at most
 * the first square after them. With `wrapPulses` a ray leaving one edge comes
 * back in at the other, for at most three steps (a fourth would reach the
 * source). On a 4×4 torus two rays can reach the same square (both side rays
 * meet on the square opposite, past your Atoms), so a pulse changes each piece
 * at most once. Every ray is read from the board as it stands before any
 * effect, so applying the effects in turn is the same as applying them at
 * once: pieces a pulse changes never pulse in turn. A Strike (`strike`)
 * fires the × rays only.
 */
export function firePulse(s: State, player: PlayerSide, source: Position, crossOnly = false): void {
	const { rays, hits, tier } = tracePulse(s, player, source, crossOnly);
	emit(s, 'Pulse Fired', { player, position: { ...source }, rays, tier, ...(crossOnly ? { strike: true as const } : {}) });
	for (const hit of hits.values()) {
		const position = { ...hit.cell.position };
		const { tier: from } = hit.cell.piece!;
		if (hit.use === 'evolve') {
			emit(s, 'Piece Evolved', { player, position, to: TIER_UP[from as 'rune' | 'gem'], cause: 'pulse' });
			continue;
		}
		strike(s, player, hit.cell, hit.damage, 'pulse');
	}
}

/** Whether a Strike from `player`'s Atom on `source` would hit anything. */
export const strikeReaches = (state: State, player: PlayerSide, source: Position): boolean => tracePulse(state, player, source, true).hits.size > 0;

/** A pulse's rays and what they would change, read from the board as it stands (see `firePulse`). */
function tracePulse(s: State, player: PlayerSide, source: Position, crossOnly: boolean) {
	const rays: PulseRay[] = [];
	const hits = new Map<number, { cell: Cell; use: DieUse; damage: number }>();
	const tier = cellAt(s, source)!.piece!.tier;
	const wrap = s.options.wrapPulses;
	const mode = s.options.damage ?? 'tiers';
	// One step along a ray: off the board without wrapping (null), or round to the other edge with it.
	const step = (p: Position, d: { row: number; col: number }): Position | null => {
		const next = { row: p.row + d.row, col: p.col + d.col };
		if (!wrap) return inBounds(next) ? next : null;
		return { row: (next.row + 4) % 4, col: (next.col + 4) % 4 };
	};
	for (const direction of DIRECTIONS) {
		const orthogonal = direction.row === 0 || direction.col === 0;
		if (orthogonal && crossOnly) continue;
		// In v3.10's tiers nothing is below a Rune, so its × rays would reach nothing.
		if (tier === 'rune' && !orthogonal && mode === 'tiers') continue;
		const path: Position[] = [];
		let p = step(source, direction);
		while (p && path.length < MAX_STEPS - 1 && s.options.conduction && hasAtomOf(s.board[p.row][p.col], player)) {
			path.push(p);
			p = step(p, direction);
		}
		// Off the board (without wrapping), or (wrapping) three steps through your own Atoms with nothing past them.
		if (!p || (s.options.conduction && hasAtomOf(s.board[p.row][p.col], player))) {
			if (p) path.push(p);
			rays.push({ direction: { ...direction }, path, end: 'edge' });
			continue;
		}
		const cell = s.board[p.row][p.col];
		const target = cell.piece;
		path.push(p);
		let end: PulseRay['end'];
		// + Evolves your Rune or Gem; × hits an enemy piece it can reach (see `hitDamage`).
		const damage = target && target.owner !== player && !orthogonal ? hitDamage(mode, tier, target.tier) : 0;
		const use: DieUse | null = !target ? null : target.owner === player ? (orthogonal && target.tier !== 'atom' ? 'evolve' : null) : damage > 0 ? 'attack' : null;
		if (!target) end = 'empty';
		else if (use) {
			end = 'effect';
			// Two rays can meet on one square: it changes once.
			hits.set(p.row * 4 + p.col, { cell, use, damage });
		}
		// An Atom no ray can change stops it.
		else if (target.tier === 'atom') end = 'blocked';
		else end = 'unaffected';
		rays.push({ direction: { ...direction }, path, end });
	}
	return { rays, hits, tier };
}

/**
 * `player` lands a hit of `damage` on the enemy piece in `cell`. Short of
 * its toughness it cracks; at it, it drops one tier (extra damage is lost).
 * Every hit moves the Force, a crack included: with tough pieces a hit that
 * only cracks must still be worth as much as a Pull.
 */
function strike(s: State, player: PlayerSide, cell: Cell, damage: number, cause: EffectCause): void {
	const position = { ...cell.position };
	const { owner, tier } = cell.piece!;
	const mode = s.options.damage ?? 'tiers';
	const taken = (cell.piece!.cracks ?? 0) + damage;
	const tough = toughness(mode, tier);
	if (taken < tough) {
		emit(s, 'Piece Cracked', { player, owner, position, tier, cracks: taken, toughness: tough, cause });
		moveForce(s, player, s.options.attackForce, position, 'attack');
		return;
	}
	emit(s, 'Piece Attacked', { player, owner, position, from: tier, to: TIER_DOWN[tier], cause });
	moveForce(s, player, s.options.attackForce, position, 'attack');
}

/** How far a Pull with `dice` dice (one, or both) moves the Force: `pullForce` for each, whatever its face. */
export const pullForceOf = (options: Pick<Options, 'pullForce'>, dice: number): number => options.pullForce * dice;

/** `player` Pulls with `dice` (one die, or both): the Force moves toward them `pullForce` for each. */
export function pullDice(s: State, player: PlayerSide, dice: Die[]): void {
	const force = pullForceOf(s.options, dice.length);
	emit(s, 'Dice Pulled', { player, dieIds: dice.map(d => d.id), faces: dice.map(d => d.face), force });
	moveForce(s, player, force, undefined, 'pull');
}

/** Moves the Force `steps` toward `player`, held at its ends. */
function moveForce(s: State, player: PlayerSide, steps: number, position: Position | undefined, cause: 'attack' | 'warp' | 'pull'): void {
	if (steps <= 0) return;
	const limit = s.options.forceTarget;
	const from = s.force;
	const to = Math.max(-limit, Math.min(limit, from + steps * forceSign(player)));
	if (to === from) return;
	emit(s, 'Force Moved', { player, from, to, ...(position ? { position: { ...position } } : {}), cause });
}

/** Whether `side` could ever use a die on the board again with some roll (a Pull, always open, doesn't count). */
export function canEverAct(state: State, side: PlayerSide): boolean {
	for (const face of ANY_FACE) {
		if (diceActions(state, side, [{ id: -1, face, owner: side, used: false }]).length > 0) return true;
	}
	return false;
}

/** Why the game ends at the end of this cycle, or null to play on. */
export function endingOf(s: State): Ending | null {
	if (s.supply.light <= 0 || s.supply.dark <= 0) return 'supply';
	if (s.options.fullBoardEnds && s.board.flat().every(c => !isEmptySquare(c))) return 'full-board';
	if (s.options.cycleCap > 0 && s.cycle >= s.options.cycleCap) return 'cycle-cap';
	if (!canEverAct(s, 'light') && !canEverAct(s, 'dark')) return 'deadlock';
	return null;
}

/** Who leads the cycle after `s`: the side the Force favors, or (an even Force, or the alternate rule) the other side. */
export function nextLead(s: State): PlayerSide {
	if (s.options.leadRule === 'force' && s.force !== 0) return s.force > 0 ? 'light' : 'dark';
	return s.lead === 'light' ? 'dark' : 'light';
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
