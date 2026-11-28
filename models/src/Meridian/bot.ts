import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { crystalCount, LINES, targetEffect } from './crystals';
import { applyAction, countRunes, heldDice, inscriptionsFor, legalActions, opponent, riftSign, simulateInscription } from './rules';
import { Action, Die, isElement, State } from './types';

const WIN = 1000;

/**
 * How good `state` looks for `me`. Higher is better. Atoms win at the end, the
 * Force can win at once, Gems are next turn's Atoms and pulses, and a Rune
 * left where the opponent can reach it is a Force step for them.
 */
export function evaluate(state: State, me: PlayerSide): number {
	if (state.phase === 'game-over') {
		if (state.winner === 'draw') return 0;
		return state.winner === me ? WIN : -WIN;
	}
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
		1.5 * (gemSetups(state, me) - gemSetups(state, them)) +
		(state.options.alignmentWin ? lineThreat(state, me) - 1.3 * lineThreat(state, them) : 0)
	);
}

/**
 * Atommate: how close `side` is to four Atoms in a line. A line counts only
 * while no enemy piece sits in it; three Atoms with the fourth square open
 * (empty, or `side`'s own Rune or Gem to evolve) is a real threat.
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
 * How exposed `side`'s Runes are to an Attack that breaks them: heavily if the
 * opponent holds a die that can reach one right now, a little otherwise.
 */
function exposure(state: State, side: PlayerSide): number {
	const them = opponent(side);
	const dice = state.phase === 'inscribe' ? heldDice(state, them) : [];
	let total = 0;
	for (const cell of state.board.flat()) {
		if (cell.rune?.owner !== side || cell.rune.state !== 'exhausted') continue;
		const reachable = dice.some(d => targetEffect(state, them, d.face, cell) === 'shatter');
		total += reachable ? 3 : 0.6;
	}
	return total;
}

/** Pairs of `side`'s Gems side by side, each one evolve away from an Atom. */
function gemSetups(state: State, side: PlayerSide): number {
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

/** A one-move-deep greedy bot. `random` only breaks ties. */
export function chooseBotAction(state: State, random: () => number = Math.random): Action {
	const actions = legalActions(state);
	if (actions.length === 0) throw new Error('No legal actions.');
	if (actions.length === 1) return actions[0];
	const me = state.turn;
	const score = (a: Action): number => (state.phase === 'draft' ? draftValue(state, me, a) : evaluate(applyAction(state, a), me));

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

/** The most `player` could gain by using `die` now. */
function bestUse(state: State, player: PlayerSide, die: Die): number {
	const base = evaluate(state, player);
	let best = 0;
	for (const action of inscriptionsFor(state, player, [{ ...die, owner: player, used: false }])) {
		best = Math.max(best, evaluate(simulateInscription(state, player, die, action), player) - base);
	}
	return best;
}
