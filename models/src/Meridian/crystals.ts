import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { cellAt, dieById, draws, emit, faceName, riftSign } from './core';
import { PulseRay, TargetEffect } from './events';
import { Action, Cell, CrystalEnding, Die, Element, ELEMENTS, Face, isElement, Options, Position, State } from './types';

/**
 * Rules draft v3.5: Crystals and the Rift, on the regions map.
 *
 * - Dice show the four elements and two Wilds. The square a die is used on
 *   decides the action: on an empty square it Inscribes (a matching element
 *   resonates: the Rune enters Charged and pulses; anything else enters
 *   Exhausted silently); on an existing Rune (its square's element, or any Rune
 *   with a Wild) it Activates, Detonates, Strikes or Shatters it.
 * - A pulse sends eight rays. Orthogonal rays charge your Runes, and a Charged
 *   Rune charged again crystallizes into a Crystal you own; diagonal rays
 *   exhaust enemy Runes and shatter Exhausted ones. Rays pass through your own
 *   Crystals (with `conduction`) and stop at anything else.
 * - A pair of dice (same element, or one element and a Wild) Transmutes your
 *   Crystal on that element's square to move the Rift.
 * - The Rift ends the game at once at ±`riftTarget`; otherwise the most
 *   Crystals wins when a supply runs out (or the board fills, or the round cap
 *   is reached, or nobody could ever act again).
 *
 * The engine's internal Rune state 'active' is what v3.5 calls Charged.
 */

/** A v3.5 action that uses dice. */
export type CrystalAction = Extract<Action, { type: 'place' | 'target' | 'transmute' }>;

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

/** True in v3.5: the regions map with Crystals and the Rift. */
export const isCrystals = (state: Pick<State, 'options'>): boolean => state.options.map === 'regions' && state.options.crystals;

export const isEmptySquare = (cell: Cell): boolean => !cell.rune && !cell.crystal;

/** Crystals each side owns on the board. */
export function crystalCount(state: State): Record<PlayerSide, number> {
	const count = { light: 0, dark: 0 };
	for (const cell of state.board.flat()) if (cell.crystal) count[cell.crystal]++;
	return count;
}

/** Whether a die showing `face` may be used on the Rune on `cell`: a Wild, or the square's own element. */
export const matchesSquare = (face: Face, cell: Cell): boolean => face === 'wild' || face === cell.region;

/** What `player` using a die showing `face` on `cell`'s Rune would do, or null when it can't be used there. */
export function targetEffect(state: State, player: PlayerSide, face: Face, cell: Cell): TargetEffect | null {
	const rune = cell.rune;
	if (!rune || !matchesSquare(face, cell)) return null;
	if (rune.owner === player) return rune.state === 'exhausted' ? 'activate' : 'detonate';
	if (rune.state === 'active') return 'strike';
	return state.options.directShatter ? 'shatter' : null;
}

/** The element a pair of dice Transmutes (two of an element, or an element and a Wild), or null. */
export function pairElement(a: Face, b: Face): Element | null {
	if (isElement(a) && (b === a || b === 'wild')) return a;
	if (isElement(b) && a === 'wild') return b;
	return null;
}

/** Every v3.5 action `player` could take with `dice` (Transmute needs both of their dice). */
export function crystalActions(state: State, player: PlayerSide, dice: Die[]): CrystalAction[] {
	const out: CrystalAction[] = [];
	const cells = state.board.flat();
	for (const die of dice) {
		if (state.supply[player] > 0) {
			for (const cell of cells) if (isEmptySquare(cell)) out.push({ type: 'place', dieId: die.id, target: cell.position });
		}
		for (const cell of cells) {
			if (targetEffect(state, player, die.face, cell)) out.push({ type: 'target', dieId: die.id, target: cell.position });
		}
	}
	if (dice.length === 2) {
		const element = pairElement(dice[0].face, dice[1].face);
		for (const cell of cells) {
			if (element && cell.crystal === player && cell.region === element) {
				out.push({ type: 'transmute', dieIds: [dice[0].id, dice[1].id], target: cell.position });
			}
		}
	}
	return out;
}

/** Why a v3.5 action is illegal for `player` holding `held`, or null when it is legal. */
export function validateCrystalAction(state: State, player: PlayerSide, held: Die[], action: Action): string | null {
	const own = (id: number) => held.find(d => d.id === id);
	switch (action.type) {
		case 'place': {
			if (!own(action.dieId)) return 'You do not hold that die.';
			if (state.supply[player] <= 0) return 'Your supply is empty.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'That square is not empty.';
			return action.override ? 'There is no Override in v3.5.' : null;
		}
		case 'target': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell?.rune) return cell?.crystal ? 'A single die cannot be used on a Crystal.' : 'There is no Rune there.';
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only be used on ${faceName(die.face)} squares.`;
			return targetEffect(state, player, die.face, cell) ? null : 'Exhausted enemies can only be shattered by a pulse.';
		}
		case 'transmute': {
			const [a, b] = action.dieIds.map(own);
			if (!a || !b || a.id === b.id) return 'Transmutation needs both of your dice.';
			const element = pairElement(a.face, b.face);
			if (!element) return 'Transmutation needs two of an element, or an element and a Wild.';
			const cell = cellAt(state, action.target);
			if (cell?.crystal !== player) return 'Transmute one of your own Crystals.';
			return cell.region === element ? null : `That Crystal is not on a ${faceName(element)} square.`;
		}
		default:
			return 'That action is not part of v3.5.';
	}
}

/** Applies a validated v3.5 action for `player`, emitting its events. */
export function resolveCrystalAction(s: State, player: PlayerSide, action: CrystalAction): void {
	switch (action.type) {
		case 'place': {
			const die = dieById(s, action.dieId);
			const cell = cellAt(s, action.target)!;
			const resonant = isElement(die.face) && cell.region === die.face;
			emit(s, 'Rune Placed', {
				player,
				dieId: die.id,
				element: isElement(die.face) ? die.face : cell.region!,
				position: { ...action.target },
				state: resonant ? 'active' : 'exhausted',
				resonant,
				...(die.face === 'wild' ? { wild: true } : {}),
			});
			// Only a resonant Inscribe pulses.
			if (resonant) crystalPulse(s, player, action.target);
			return;
		}
		case 'target': {
			const die = dieById(s, action.dieId);
			const cell = cellAt(s, action.target)!;
			const effect = targetEffect(s, player, die.face, cell)!;
			const owner = cell.rune!.owner;
			const position = { ...action.target };
			emit(s, 'Rune Targeted', { player, dieId: die.id, face: die.face, position, effect });
			if (effect === 'activate') {
				emit(s, 'Rune Charged', { player, position, cause: 'direct' });
				crystalPulse(s, player, position);
			} else if (effect === 'detonate') {
				emit(s, 'Rune Detonated', { player, position });
				crystalPulse(s, player, position);
			} else if (effect === 'strike') {
				emit(s, 'Rune Exhausted', { player, owner, position, cause: 'direct' });
			} else {
				emit(s, 'Rune Shattered', { player, owner, position, cause: 'direct' });
				moveRiftBy(s, player, s.options.shatterRift, position, 'shatter');
			}
			return;
		}
		case 'transmute': {
			const cell = cellAt(s, action.target)!;
			const position = { ...action.target };
			emit(s, 'Crystal Transmuted', { player, dieIds: [...action.dieIds], element: cell.region!, position });
			moveRiftBy(s, player, s.options.transmuteRift, position, 'transmute');
			return;
		}
	}
}

/**
 * Sends a pulse from `source` for `player`: eight rays, each passing through
 * `player`'s Crystals (with conduction) and acting on at most the first square
 * after them. Every ray is read from the board as it stands before any effect,
 * and rays in different directions never share a square, so applying the
 * effects in turn is the same as applying them at once. New Crystals therefore
 * don't conduct the pulse that made them, and charged Runes don't pulse again.
 */
export function crystalPulse(s: State, player: PlayerSide, source: Position): void {
	const rays: PulseRay[] = [];
	const hits: { cell: Cell; orthogonal: boolean; owner: PlayerSide; charged: boolean }[] = [];
	for (const direction of DIRECTIONS) {
		const orthogonal = direction.row === 0 || direction.col === 0;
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
		if (cell.crystal) end = 'blocked';
		else if (!cell.rune) end = 'empty';
		else if (orthogonal ? cell.rune.owner === player : cell.rune.owner !== player) {
			end = 'effect';
			hits.push({ cell, orthogonal, owner: cell.rune.owner, charged: cell.rune.state === 'active' });
		} else end = 'unaffected';
		rays.push({ direction: { ...direction }, path, end });
	}
	emit(s, 'Pulse Fired', { player, position: { ...source }, rays });
	for (const hit of hits) {
		const position = { ...hit.cell.position };
		if (hit.orthogonal) {
			if (!hit.charged) emit(s, 'Rune Charged', { player, position, cause: 'pulse' });
			else emit(s, 'Rune Crystallized', { player, owner: hit.owner, position, returned: s.options.crystalReturnsRune });
		} else if (hit.charged) {
			emit(s, 'Rune Exhausted', { player, owner: hit.owner, position, cause: 'pulse' });
		} else {
			emit(s, 'Rune Shattered', { player, owner: hit.owner, position, cause: 'pulse' });
			moveRiftBy(s, player, s.options.shatterRift, position, 'shatter');
		}
	}
}

/** Moves the Rift `steps` toward `player`, held at the endpoints. */
function moveRiftBy(s: State, player: PlayerSide, steps: number, position: Position, cause: 'shatter' | 'transmute'): void {
	const limit = s.options.riftTarget;
	const from = s.rift;
	const to = Math.max(-limit, Math.min(limit, from + steps * riftSign(player)));
	if (to === from) return;
	emit(s, 'Rift Moved', { player, from, to, position: { ...position }, cause });
}

/** Whether `side` could ever act again with some roll: any single die, or a pair on one of their Crystals. */
export function canEverAct(state: State, side: PlayerSide): boolean {
	for (const face of ANY_FACE) {
		if (crystalActions(state, side, [{ id: -1, face, owner: side, used: false }]).length > 0) return true;
	}
	return state.board.flat().some(c => c.crystal === side && c.region !== null && ELEMENTS.includes(c.region));
}

/** Why the game ends at the end of this round, or null to play on. */
export function crystalEnding(s: State): CrystalEnding | null {
	if (s.supply.light <= 0 || s.supply.dark <= 0) return 'supply';
	if (s.options.fullBoardEnds && s.board.flat().every(c => !isEmptySquare(c))) return 'full-board';
	if (s.options.roundCap > 0 && s.round >= s.options.roundCap) return 'round-cap';
	if (!canEverAct(s, 'light') && !canEverAct(s, 'dark')) return 'deadlock';
	return null;
}

/** Who leads the round after `s`: the side the Rift favors, or (neutral Rift, or the alternate rule) the other side. */
export function nextLead(s: State): PlayerSide {
	if (s.options.leadRule === 'rift' && s.rift !== 0) return s.rift > 0 ? 'light' : 'dark';
	return s.lead === 'light' ? 'dark' : 'light';
}

/**
 * The starting Crystals and round 1's lead, drawn from the game's seed from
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
