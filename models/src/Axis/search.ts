import { evaluate } from './bot';
import { applyAction, legalActions } from './rules';
import { Action, State } from './types';

/**
 * A bot that looks ahead: alpha-beta minimax over the moves to come, each
 * side choosing in turn (two in a row where the order says so), scored by
 * `evaluate` for the side to move at the root.
 *
 * `depth` counts moves with dice (each side's); the pick is always searched
 * through to the moves it allows, so a depth-1 bot picks for the move it will
 * make. A cycle has at most four moves, so depth 4 sees to the cycle's end
 * from anywhere in it.
 *
 * The search stops where the cycle ends. The next cycle's dice come from the
 * game's seed, so the state past that point already holds dice no player
 * has seen; scoring it there is fair, since `evaluate` reads no dice outside
 * the act phase, but searching on through them would not be.
 */
export function chooseSearchAction(state: State, depth: number, random: () => number = Math.random): Action {
	const actions = legalActions(state);
	if (actions.length === 0) throw new Error('No legal actions.');
	if (actions.length === 1) return actions[0];
	const me = state.turn;
	const cycle = state.cycle;
	const cost = (s: State): number => (s.phase === 'act' ? 1 : 0);

	/** The value of `s` for `me`, `left` moves with dice still to look at. */
	const search = (s: State, left: number, alpha: number, beta: number): number => {
		if (s.phase === 'game-over' || s.cycle !== cycle || (s.phase === 'act' && left === 0)) return evaluate(s, me);
		const moves = legalActions(s);
		if (moves.length === 0) return evaluate(s, me);
		const mine = s.turn === me;
		const next = left - cost(s);
		let children = moves.map(a => applyAction(s, a));
		// The last move before the horizon: its children are leaves, scored once each.
		if (s.phase === 'act' && next === 0) {
			let best = mine ? -Infinity : Infinity;
			for (const c of children) {
				const v = evaluate(c, me);
				best = mine ? Math.max(best, v) : Math.min(best, v);
			}
			return best;
		}
		// The likeliest best first, so the rest are cut off sooner.
		if (children.length > 2) {
			const scored = children.map(c => ({ c, v: evaluate(c, me) }));
			scored.sort((x, y) => (mine ? y.v - x.v : x.v - y.v));
			children = scored.map(x => x.c);
		}
		let best = mine ? -Infinity : Infinity;
		for (const c of children) {
			const v = search(c, next, alpha, beta);
			if (mine) {
				best = Math.max(best, v);
				alpha = Math.max(alpha, v);
			} else {
				best = Math.min(best, v);
				beta = Math.min(beta, v);
			}
			if (alpha >= beta) break;
		}
		return best;
	};

	// Every move within `TIE` of the best is scored exactly, so ties are broken at random rather than by order.
	const TIE = 0.02;
	const first = cost(state);
	let best = actions[0];
	let bestValue = -Infinity;
	let bestRaw = -Infinity;
	for (const action of actions) {
		const raw = search(applyAction(state, action), depth - first, bestRaw - TIE, Infinity);
		const value = raw + random() * 0.01;
		if (raw > bestRaw) bestRaw = raw;
		if (value > bestValue) {
			best = action;
			bestValue = value;
		}
	}
	return best;
}
