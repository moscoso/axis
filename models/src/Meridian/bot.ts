import { PlayerSide } from '../Player/Player';
import { inBounds, inElementLines, openCells } from './board';
import {
	applyAction,
	countRunes,
	heldCruxes,
	heldDice,
	inscriptionsFor,
	legalActions,
	opponent,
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
	const them = opponent(me);
	const runes = countRunes(state);
	const dialLean = ELEMENTS.reduce((sum, el) => sum + state.cruxDials[el], 0) * riftSign(me);
	const mine = heldCruxes(state, me).length;
	const theirs = heldCruxes(state, them).length;
	const lockThreat = state.options.cruxLock ? 8 * (Number(mine >= 3) - Number(theirs >= 3)) : 0;
	return (
		4 * state.rift * riftSign(me) +
		3 * (runes[me].active - runes[them].active) +
		1.5 * (runes[me].exhausted - runes[them].exhausted) -
		risk(state, me) +
		risk(state, them) +
		dialLean +
		3 * (mine - theirs) +
		lockThreat
	);
}

/**
 * How exposed `side`'s Exhausted Runes are to being shattered. A Rune the
 * opponent's dice in hand can shatter right now counts heavily; one with merely
 * an empty diagonal square counts a little.
 */
function risk(state: State, side: PlayerSide): number {
	const them = opponent(side);
	const dice = state.phase === 'inscribe' ? heldDice(state, them) : [];
	const canDrain = dice.some(d => d.face === side);
	const elements = dice.map(d => d.face).filter(isElement);
	const canOverride =
		elements.length > 0 &&
		state.supply[them] > 0 &&
		openCells(state.board).some(c => c.rune?.owner === them && c.rune.state === 'active');

	let total = 0;
	for (const cell of openCells(state.board)) {
		if (cell.rune?.owner !== side || cell.rune.state !== 'exhausted') continue;
		const empties = emptyDiagonals(state, cell.position);
		const reachable = state.supply[them] > 0 && empties.some(p => {
			const target = state.board[p.row][p.col];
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

function bestUse(state: State, player: PlayerSide, die: Die): number {
	const base = evaluate(state, player);
	let best = 0;
	for (const action of inscriptionsFor(state, player, [{ ...die, owner: player, used: false }])) {
		best = Math.max(best, evaluate(simulateInscription(state, player, die, action), player) - base);
	}
	return best;
}
