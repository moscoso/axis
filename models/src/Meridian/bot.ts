import { PlayerSide } from '../Player/Player';
import { inBounds, inElementLines, openCells } from './board';
import { crystalCount, isCrystals, LINES, targetEffect } from './crystals';
import {
	applyAction,
	countRunes,
	heldCruxes,
	heldDice,
	inscriptionsFor,
	isRegions,
	legalActions,
	opponent,
	resonates,
	riftSign,
	simulateInscription,
} from './rules';
import { Action, Die, ELEMENTS, isElement, Position, State } from './types';

const WIN = 1000;

/** How good `state` looks for `me`. Higher is better. */
export function evaluate(state: State, me: PlayerSide): number {
	if (state.phase === 'game-over') {
		if (state.winner === 'draw') return 0;
		return state.winner === me ? WIN : -WIN;
	}
	if (isCrystals(state)) return crystalsValue(state, me);
	const them = opponent(me);
	const runes = countRunes(state);
	const board = 3 * (runes[me].active - runes[them].active) + 1.5 * (runes[me].exhausted - runes[them].exhausted) - risk(state, me) + risk(state, them);
	if (isRegions(state)) return board + axisValue(state, me);

	const dialLean = ELEMENTS.reduce((sum, el) => sum + state.cruxDials[el], 0) * riftSign(me);
	const mine = heldCruxes(state, me).length;
	const theirs = heldCruxes(state, them).length;
	const lockThreat = state.options.cruxLock ? 8 * (Number(mine >= 3) - Number(theirs >= 3)) : 0;
	return 4 * state.rift * riftSign(me) + board + dialLean + 3 * (mine - theirs) + lockThreat;
}

/**
 * v3.5 from `me`'s side: Crystals are what wins at the end, the Rift can win at
 * once, Charged Runes are next turn's pulses and crystals, and an Exhausted Rune
 * is a Rift step for the opponent if they can reach it.
 */
function crystalsValue(state: State, me: PlayerSide): number {
	const them = opponent(me);
	const crystals = crystalCount(state);
	const runes = countRunes(state);
	const target = state.options.riftTarget;
	const rift = state.rift * riftSign(me);
	return (
		12 * (crystals[me] - crystals[them]) +
		5 * rift +
		(rift === target - 1 ? 8 : 0) -
		(rift === 1 - target ? 8 : 0) +
		2.5 * (runes[me].active - runes[them].active) +
		(runes[me].exhausted - runes[them].exhausted) +
		0.4 * (state.supply[me] - state.supply[them]) -
		exposure(state, me) +
		exposure(state, them) +
		1.5 * (crystalSetups(state, me) - crystalSetups(state, them)) +
		(state.options.alignmentWin ? lineThreat(state, me) - 1.3 * lineThreat(state, them) : 0)
	);
}

/**
 * v3.7 Alignment: how close `side` is to four Atoms in a line. A line counts
 * only while no enemy piece sits in it; three Atoms with the fourth square
 * open (empty, or `side`'s own Rune or Gem to evolve) is a real threat.
 */
function lineThreat(state: State, side: PlayerSide): number {
	let total = 0;
	for (const line of LINES) {
		let atoms = 0;
		let blocked = false;
		for (const p of line) {
			const cell = state.board[p.row][p.col];
			if (cell.crystal === side) atoms++;
			else if (cell.crystal || (cell.rune && cell.rune.owner !== side)) blocked = true;
		}
		if (blocked) continue;
		total += atoms === 3 ? 9 : atoms === 2 ? 1.5 : 0;
	}
	return total;
}

/**
 * v3.5: how exposed `side`'s Exhausted Runes are to a direct Shatter: heavily
 * if the opponent holds a die that can reach one right now, a little otherwise.
 */
function exposure(state: State, side: PlayerSide): number {
	const them = opponent(side);
	const dice = state.phase === 'inscribe' ? heldDice(state, them) : [];
	let total = 0;
	for (const cell of state.board.flat()) {
		if (cell.rune?.owner !== side || cell.rune.state !== 'exhausted') continue;
		const reachable = state.options.directShatter && dice.some(d => targetEffect(state, them, d.face, cell) === 'shatter');
		total += reachable ? 3 : 0.6;
	}
	return total;
}

/** v3.5: pairs of `side`'s Charged Runes side by side, one charge away from a Crystal. */
function crystalSetups(state: State, side: PlayerSide): number {
	let pairs = 0;
	for (const cell of state.board.flat()) {
		if (cell.rune?.owner !== side || cell.rune.state !== 'active') continue;
		const { row, col } = cell.position;
		for (const p of [{ row, col: col + 1 }, { row: row + 1, col }]) {
			const next = inBounds(p) ? state.board[p.row][p.col].rune : null;
			if (next?.owner === side && next.state === 'active') pairs++;
		}
	}
	return pairs;
}

/**
 * Regions: the Axis from `me`'s side. A claim is worth a lot (two win), a lane
 * one step from either end is a threat, and each step of lean counts a little.
 */
function axisValue(state: State, me: PlayerSide): number {
	const limit = state.options.laneLength;
	let value = 0;
	for (const element of ELEMENTS) {
		const claim = state.claims[element];
		if (claim) {
			value += claim === me ? 30 : -30;
			continue;
		}
		const lean = state.lanes[element] * riftSign(me);
		value += 5 * lean;
		if (lean === limit - 1) value += 6;
		if (lean === -(limit - 1)) value -= 6;
	}
	return value;
}

/**
 * How exposed `side`'s Exhausted Runes are to being shattered. A Rune the
 * opponent's dice in hand can shatter right now counts heavily; one with merely
 * an empty diagonal square counts a little.
 */
function risk(state: State, side: PlayerSide): number {
	const them = opponent(side);
	const dice = state.phase === 'inscribe' ? heldDice(state, them) : [];
	const regions = isRegions(state);
	const canDrain = !regions && dice.some(d => d.face === side);
	const elements = dice.map(d => d.face).filter(isElement);
	const canOverride =
		!regions &&
		elements.length > 0 &&
		state.supply[them] > 0 &&
		openCells(state.board).some(c => c.rune?.owner === them && c.rune.state === 'active');

	let total = 0;
	for (const cell of openCells(state.board)) {
		if (cell.rune?.owner !== side || cell.rune.state !== 'exhausted') continue;
		const empties = emptyDiagonals(state, cell.position);
		const reachable = state.supply[them] > 0 && empties.some(p => {
			const target = state.board[p.row][p.col];
			// Regions: only a resonant Rune shatters, so the die must match the square.
			if (regions) return elements.some(e => resonates(target, e));
			return canOverride || elements.some(e => inElementLines(target, e));
		});
		if (canDrain || reachable) total += 2;
		else if (empties.length > 0) total += 0.5;
	}
	return total;
}

function emptyDiagonals(state: State, { row, col }: Position): Position[] {
	return [
		{ row: row - 1, col: col - 1 },
		{ row: row - 1, col: col + 1 },
		{ row: row + 1, col: col - 1 },
		{ row: row + 1, col: col + 1 },
	].filter(p => {
		if (!inBounds(p)) return false;
		const cell = state.board[p.row][p.col];
		return cell.crux === null && cell.rune === null;
	});
}

/** A one-move-deep greedy bot. `random` only breaks ties. */
export function chooseBotAction(state: State, random: () => number = Math.random): Action {
	const actions = legalActions(state);
	if (actions.length === 0) throw new Error('No legal actions.');
	if (actions.length === 1) return actions[0];
	const me = state.turn;
	const score = (a: Action): number =>
		state.phase === 'draft' ? draftValue(state, me, a) : evaluate(applyAction(state, a), me);

	let best = actions[0];
	let bestScore = -Infinity;
	for (const action of actions) {
		const value = score(action) + random() * 0.01;
		if (value > bestScore) {
			best = action;
			bestScore = value;
		}
	}
	return best;
}

/** A die is worth what it does for me now, plus part of what it would do for my opponent. */
function draftValue(state: State, me: PlayerSide, action: Action): number {
	if (action.type !== 'draft') return 0;
	const die = state.dice.find(d => d.id === action.dieId)!;
	const pairs = heldDice(state, me).some(d => d.face === die.face && isElement(d.face));
	return bestUse(state, me, die) + 0.6 * bestUse(state, opponent(me), die) + (pairs ? 1 : 0);
}

/**
 * The most `player` could gain by using `die` now. On the regions map a Light
 * or Dark die always moves a lane, possibly toward the opponent, so its best use
 * can be negative: taking the other color is then about choosing the least harm.
 */
function bestUse(state: State, player: PlayerSide, die: Die): number {
	const base = evaluate(state, player);
	const uses = inscriptionsFor(state, player, [{ ...die, owner: player, used: false }]);
	let best = uses.length && isRegions(state) && !isElement(die.face) ? -Infinity : 0;
	for (const action of uses) {
		best = Math.max(best, evaluate(simulateInscription(state, player, die, action), player) - base);
	}
	return best === -Infinity ? 0 : best;
}
