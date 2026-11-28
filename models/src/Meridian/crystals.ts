import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { cellAt, dieById, draws, emit, faceName, riftSign } from './core';
import { PulseRay, TargetEffect } from './events';
import { Action, Cell, CrystalEnding, Die, Element, Face, isElement, Options, Position, State } from './types';

/**
 * Rules draft v3.8: Runes, Gems and Atoms, and the Force.
 *
 * - Pieces stand on three tiers: a Rune (tier 1, the engine's Exhausted
 *   Rune), a Gem (tier 2, its Charged Rune) and an Atom (tier 3, its Crystal).
 * - Every die plays on its own element's squares (with `castOnElement`), and
 *   a Wild anywhere.
 * - One die Casts a Rune on an empty square; a pair (two of an element, an
 *   element and a Wild, or two Wilds) Casts a Gem on an empty square of its
 *   element. What is Cast pulses. Atoms only come by evolving.
 * - A die on your own Rune or Gem Evolves it a tier, and it pulses as its new
 *   tier. Your Atom is already the top tier. A die on any enemy piece knocks it
 *   down a tier: an Atom to a Gem, a Gem to a Rune, and a Rune breaks.
 * - A pulse sends eight rays: + rays Evolve your pieces a tier; × rays attack
 *   enemy pieces of a lower tier than the pulser only. Rays pass through your
 *   own Atoms (with `conduction`) and stop at anything else. Pieces a pulse
 *   changes never pulse in turn.
 * - Every knock-down moves the Force (the engine's Rift) `strikeRift` toward
 *   the attacker. Warp: a pair sacrifices your Atom on the pair's element's
 *   square for `transmuteRift`. A player with no move at all Passes: every
 *   die they hold moves the Force `passForce` toward them.
 * - The Force wins at once at ±`riftTarget` (Forcebreak), and so do four of
 *   a side's Atoms in a line (Atommate, with `alignmentWin`). Otherwise the
 *   most Atoms wins when a supply runs out (or the board fills, or the cycle
 *   cap is reached, or nobody could ever act again).
 *
 * Internal names keep the early drafts' words: Inscribe is Cast, Activate and
 * Forge are Evolve, Strike, Shatter and Crack are Attack, Transmute is Warp.
 */

/** An action that uses dice. */
export type CrystalAction = Extract<Action, { type: 'place' | 'target' | 'transmute' | 'build' }>;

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

export const isEmptySquare = (cell: Cell): boolean => !cell.rune && !cell.crystal;

/** A square's piece tier: 0 empty, 1 a Rune, 2 a Gem, 3 an Atom. */
export const tierOf = (cell: Cell): number => (cell.crystal ? 3 : !cell.rune ? 0 : cell.rune.state === 'active' ? 2 : 1);

/** The ten lines of four on the board: four rows, four columns and the two long diagonals. */
export const LINES: ReadonlyArray<ReadonlyArray<Position>> = [
	...[0, 1, 2, 3].map(row => [0, 1, 2, 3].map(col => ({ row, col }))),
	...[0, 1, 2, 3].map(col => [0, 1, 2, 3].map(row => ({ row, col }))),
	[0, 1, 2, 3].map(i => ({ row: i, col: i })),
	[0, 1, 2, 3].map(i => ({ row: i, col: 3 - i })),
];

/** A line of four of `side`'s Atoms, if they have one (Atommate). */
export function alignmentOf(state: State, side: PlayerSide): Position[] | null {
	const line = LINES.find(l => l.every(p => state.board[p.row][p.col].crystal === side));
	return line ? line.map(p => ({ ...p })) : null;
}

/** Atoms each side owns on the board. */
export function crystalCount(state: State): Record<PlayerSide, number> {
	const count = { light: 0, dark: 0 };
	for (const cell of state.board.flat()) if (cell.crystal) count[cell.crystal]++;
	return count;
}

/** Whether a die showing `face` may be used on `cell`: a Wild, or the square's own element. */
export const matchesSquare = (face: Face, cell: Cell): boolean => face === 'wild' || face === cell.region;

/** Whether a die showing `face` may Cast on `cell`: anywhere, or (with `castOnElement`) only on its own element's squares (a Wild anywhere). */
const castFits = (state: Pick<State, 'options'>, face: Face, cell: Cell): boolean => !state.options.castOnElement || matchesSquare(face, cell);

/** What `player` using a die showing `face` on `cell`'s piece would do, or null when it can't be used there. */
export function targetEffect(state: State, player: PlayerSide, face: Face, cell: Cell): TargetEffect | null {
	if (!matchesSquare(face, cell)) return null;
	if (cell.crystal) return cell.crystal === player ? null : 'crack';
	const rune = cell.rune;
	if (!rune) return null;
	if (rune.owner === player) return rune.state === 'exhausted' ? 'activate' : 'forge';
	return rune.state === 'active' ? 'strike' : 'shatter';
}

/**
 * What a pair of dice fits: an element (two of it, or it and a Wild), `any`
 * (two Wilds), or null (no pair).
 */
export function pairOf(_state: Pick<State, 'options'>, a: Face, b: Face): Element | 'any' | null {
	if (a === 'wild' && b === 'wild') return 'any';
	if (isElement(a) && (b === a || b === 'wild')) return a;
	if (isElement(b) && a === 'wild') return b;
	return null;
}

/** Whether a pair that fits `pair` can be used on `cell` (its square's element, or any square for two Wilds). */
export const pairFits = (pair: Element | 'any' | null, cell: Cell): boolean => pair !== null && (pair === 'any' || cell.region === pair);

/** Every action `player` could take with `dice` (a Gem and a Warp need both of their dice). */
export function crystalActions(state: State, player: PlayerSide, dice: Die[]): CrystalAction[] {
	const out: CrystalAction[] = [];
	const cells = state.board.flat();
	for (const die of dice) {
		if (state.supply[player] > 0) {
			for (const cell of cells) {
				if (isEmptySquare(cell) && castFits(state, die.face, cell)) out.push({ type: 'place', dieId: die.id, target: cell.position });
			}
		}
		for (const cell of cells) {
			if (targetEffect(state, player, die.face, cell)) out.push({ type: 'target', dieId: die.id, target: cell.position });
		}
	}
	if (dice.length === 2) {
		const pair = pairOf(state, dice[0].face, dice[1].face);
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		if (pair) {
			for (const cell of cells) {
				const fits = pairFits(pair, cell);
				if (state.supply[player] > 0 && isEmptySquare(cell) && (fits || !state.options.castOnElement)) {
					out.push({ type: 'build', dieIds, target: cell.position });
				}
				if (state.options.transmuteRift > 0 && cell.crystal === player && fits) out.push({ type: 'transmute', dieIds, target: cell.position });
			}
		}
	}
	return out;
}

/** Why an action is illegal for `player` holding `held`, or null when it is legal. */
export function validateCrystalAction(state: State, player: PlayerSide, held: Die[], action: Action): string | null {
	const own = (id: number) => held.find(d => d.id === id);
	switch (action.type) {
		case 'place': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			if (state.supply[player] <= 0) return 'Your supply is empty.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'That square is not empty.';
			return castFits(state, die.face, cell) ? null : `A ${faceName(die.face)} die can only Cast on ${faceName(die.face)} squares.`;
		}
		case 'target': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell || (!cell.rune && !cell.crystal)) return 'There is no piece there.';
			if (cell.crystal === player) return 'Your Atom is already the top tier.';
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only be used on ${faceName(die.face)} squares.`;
			return targetEffect(state, player, die.face, cell) ? null : 'That die cannot be used there.';
		}
		case 'transmute': {
			const [a, b] = action.dieIds.map(own);
			if (state.options.transmuteRift <= 0) return 'There is no Warp in these rules.';
			if (!a || !b || a.id === b.id) return 'A Warp needs both of your dice.';
			const pair = pairOf(state, a.face, b.face);
			if (!pair) return 'A Warp needs a pair: two of an element, one with a Wild, or two Wilds.';
			const cell = cellAt(state, action.target);
			if (cell?.crystal !== player) return 'Warp one of your own Atoms.';
			return pairFits(pair, cell) ? null : `That Atom is not on a ${faceName(pair as Element)} square.`;
		}
		case 'build': {
			const [a, b] = action.dieIds.map(own);
			if (!a || !b || a.id === b.id) return 'A Gem needs both of your dice.';
			const pair = pairOf(state, a.face, b.face);
			if (!pair) return 'A Gem needs a pair: two of an element, one with a Wild, or two Wilds.';
			if (state.supply[player] <= 0) return 'Your supply is empty.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'Cast a Gem on an empty square.';
			if (!state.options.castOnElement) return null;
			return pairFits(pair, cell) ? null : `That square is not ${faceName(pair as Element)}.`;
		}
		default:
			return 'That is not a move in these rules.';
	}
}

/** Applies a validated action for `player`, emitting its events. */
export function resolveCrystalAction(s: State, player: PlayerSide, action: CrystalAction): void {
	switch (action.type) {
		case 'place': {
			// One die Casts a Rune; it pulses as a Rune.
			const die = dieById(s, action.dieId);
			const cell = cellAt(s, action.target)!;
			emit(s, 'Rune Placed', {
				player,
				dieId: die.id,
				element: isElement(die.face) ? die.face : cell.region,
				position: { ...action.target },
				state: 'exhausted',
				...(die.face === 'wild' ? { wild: true } : {}),
			});
			crystalPulse(s, player, action.target);
			return;
		}
		case 'build': {
			// A pair Casts a Gem; it pulses as a Gem.
			const cell = cellAt(s, action.target)!;
			const position = { ...action.target };
			const [a, b] = action.dieIds.map(id => dieById(s, id));
			const pair = pairOf(s, a.face, b.face);
			emit(s, 'Rune Placed', {
				player,
				dieId: a.id,
				pairDieId: b.id,
				element: pair && pair !== 'any' ? pair : cell.region,
				position,
				state: 'active',
				...(pair === 'any' ? { wild: true } : {}),
			});
			crystalPulse(s, player, position);
			return;
		}
		case 'target': {
			const die = dieById(s, action.dieId);
			const cell = cellAt(s, action.target)!;
			const effect = targetEffect(s, player, die.face, cell)!;
			const owner = (cell.rune?.owner ?? cell.crystal)!;
			const position = { ...action.target };
			emit(s, 'Rune Targeted', { player, dieId: die.id, face: die.face, position, effect });
			if (effect === 'activate') {
				emit(s, 'Rune Charged', { player, position, cause: 'direct' });
				crystalPulse(s, player, position);
			} else if (effect === 'forge') {
				emit(s, 'Rune Crystallized', { player, owner: player, position, forged: true });
				crystalPulse(s, player, position);
			} else {
				if (effect === 'strike') emit(s, 'Rune Exhausted', { player, owner, position, cause: 'direct' });
				else if (effect === 'crack') emit(s, 'Crystal Cracked', { player, owner, position });
				else emit(s, 'Rune Shattered', { player, owner, position, cause: 'direct' });
				moveRiftBy(s, player, s.options.strikeRift, position, 'strike');
			}
			return;
		}
		case 'transmute': {
			const cell = cellAt(s, action.target)!;
			const position = { ...action.target };
			emit(s, 'Crystal Transmuted', { player, dieIds: [...action.dieIds], element: cell.region, position });
			moveRiftBy(s, player, s.options.transmuteRift, position, 'transmute');
			return;
		}
	}
}

/**
 * Sends a pulse from `source` for `player`, as the tier of the piece there.
 * + rays Evolve `player`'s pieces a tier; × rays attack enemy pieces of a
 * lower tier (a Rune's × reach nothing, so a Rune fires only its + rays). Each
 * ray passes through `player`'s Atoms (with conduction) and acts on at most
 * the first square after them. Every ray is read from the board as it stands
 * before any effect, and rays in different directions never share a square, so
 * applying the effects in turn is the same as applying them at once: pieces a
 * pulse changes never pulse in turn.
 */
export function crystalPulse(s: State, player: PlayerSide, source: Position): void {
	const rays: PulseRay[] = [];
	/** evolve: your Rune or Gem; attack: their Rune or Gem; crack: their Atom. */
	const hits: { cell: Cell; kind: 'evolve' | 'attack' | 'crack'; owner: PlayerSide }[] = [];
	const tier = tierOf(cellAt(s, source)!);
	const shape = tier === 3 ? 'atom' : tier === 2 ? 'gem' : 'rune';
	for (const direction of DIRECTIONS) {
		const orthogonal = direction.row === 0 || direction.col === 0;
		if (tier === 1 && !orthogonal) continue;
		const path: Position[] = [];
		let p = { row: source.row + direction.row, col: source.col + direction.col };
		while (inBounds(p) && s.options.conduction && s.board[p.row][p.col].crystal === player) {
			path.push(p);
			p = { row: p.row + direction.row, col: p.col + direction.col };
		}
		if (!inBounds(p)) {
			rays.push({ direction: { ...direction }, path, end: 'edge' });
			continue;
		}
		const cell = s.board[p.row][p.col];
		path.push(p);
		let end: PulseRay['end'];
		if (cell.crystal) {
			// An Atom is the top tier: no pulse knocks one down, and it stops the ray.
			end = cell.crystal !== player && !orthogonal && tier > 3 ? 'effect' : 'blocked';
			if (end === 'effect') hits.push({ cell, kind: 'crack', owner: cell.crystal });
		} else if (!cell.rune) end = 'empty';
		else if (cell.rune.owner === player ? orthogonal : !orthogonal && tierOf(cell) < tier) {
			end = 'effect';
			hits.push({ cell, kind: cell.rune.owner === player ? 'evolve' : 'attack', owner: cell.rune.owner });
		} else end = 'unaffected';
		rays.push({ direction: { ...direction }, path, end });
	}
	emit(s, 'Pulse Fired', { player, position: { ...source }, rays, shape });
	for (const hit of hits) {
		const position = { ...hit.cell.position };
		if (hit.kind === 'evolve') {
			if (hit.cell.rune!.state === 'exhausted') emit(s, 'Rune Charged', { player, position, cause: 'pulse' });
			else emit(s, 'Rune Crystallized', { player, owner: hit.owner, position });
			continue;
		}
		if (hit.kind === 'crack') emit(s, 'Crystal Cracked', { player, owner: hit.owner, position });
		else if (hit.cell.rune!.state === 'active') emit(s, 'Rune Exhausted', { player, owner: hit.owner, position, cause: 'pulse' });
		else emit(s, 'Rune Shattered', { player, owner: hit.owner, position, cause: 'pulse' });
		moveRiftBy(s, player, s.options.strikeRift, position, 'strike');
	}
}

/** `player` Passes (by choice, or with no move at all when `auto`), spending every die in `held`; the Force moves `passForce` a die toward them. */
export function passDice(s: State, player: PlayerSide, held: Die[], auto: boolean): void {
	emit(s, 'Dice Passed', { player, dieIds: held.map(d => d.id), faces: held.map(d => d.face), auto });
	moveRiftBy(s, player, held.length * s.options.passForce, undefined, 'pass');
}

/** Moves the Force (the Rift) `steps` toward `player`, held at its ends. */
function moveRiftBy(s: State, player: PlayerSide, steps: number, position: Position | undefined, cause: 'strike' | 'transmute' | 'pass'): void {
	if (steps <= 0) return;
	const limit = s.options.riftTarget;
	const from = s.rift;
	const to = Math.max(-limit, Math.min(limit, from + steps * riftSign(player)));
	if (to === from) return;
	emit(s, 'Rift Moved', { player, from, to, ...(position ? { position: { ...position } } : {}), cause });
}

/** Whether `side` could ever act again with some roll: any single die, or a pair on one of their Atoms (a Warp). */
export function canEverAct(state: State, side: PlayerSide): boolean {
	for (const face of ANY_FACE) {
		if (crystalActions(state, side, [{ id: -1, face, owner: side, used: false }]).length > 0) return true;
	}
	return state.options.transmuteRift > 0 && state.board.flat().some(c => c.crystal === side);
}

/** Why the game ends at the end of this cycle, or null to play on. */
export function crystalEnding(s: State): CrystalEnding | null {
	if (s.supply.light <= 0 || s.supply.dark <= 0) return 'supply';
	if (s.options.fullBoardEnds && s.board.flat().every(c => !isEmptySquare(c))) return 'full-board';
	if (s.options.roundCap > 0 && s.round >= s.options.roundCap) return 'round-cap';
	if (!canEverAct(s, 'light') && !canEverAct(s, 'dark')) return 'deadlock';
	return null;
}

/** Who leads the cycle after `s`: the side the Force favors, or (an even Force, or the alternate rule) the other side. */
export function nextLead(s: State): PlayerSide {
	if (s.options.leadRule === 'rift' && s.rift !== 0) return s.rift > 0 ? 'light' : 'dark';
	return s.lead === 'light' ? 'dark' : 'light';
}

/**
 * The starting Atoms and cycle 1's lead, drawn from the game's seed from
 * `cursor` on. Returns how many draws were used.
 */
export function crystalSetup(
	seed: number,
	cursor: number,
	options: Options
): { crystals: { position: Position; owner: PlayerSide }[]; lead: PlayerSide; used: number } {
	const [a, b, c] = draws(seed, cursor, 3);
	const square = (index: number): Position => ({ row: Math.floor(index / 4), col: index % 4 });
	const crystals: { position: Position; owner: PlayerSide }[] = [];
	if (options.startCrystals !== 'none') {
		const first = Math.floor(a * 16);
		// Mirrored: the point opposite through the centre (no square is its own mirror on a 4×4 board).
		const second = options.startCrystals === 'mirrored' ? 15 - first : (first + 1 + Math.floor(b * 15)) % 16;
		crystals.push({ position: square(first), owner: 'light' }, { position: square(second), owner: 'dark' });
	}
	const lead: PlayerSide = options.firstLead === 'random' && c < 0.5 ? 'dark' : 'light';
	return { crystals, lead, used: 3 };
}
