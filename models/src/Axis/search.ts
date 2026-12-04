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
 * the act phase, but searching on through them would not be. Under the
 * Horizon (`horizon: on`) the next cycle's dice are in plain sight, so the
 * search goes on through that cycle and stops where it ends.
 */
export function chooseSearchAction(state: State, depth: number, random: () => number = Math.random): Action {
	const actions = legalActions(state);
	if (actions.length === 0) throw new Error('No legal actions.');
	if (actions.length === 1) return actions[0];
	const me = state.turn;
	// The last cycle whose dice both sides can see.
	const cycle = state.cycle + (state.options.horizon === 'on' && state.horizon.length ? 1 : 0);
	const cost = (s: State): number => (s.phase === 'act' ? 1 : 0);

	/**
	 * A position's score. Past the cycle's end it is read as a pick, blind to
	 * the new dice: when the roll is all alike its picks are handed out at
	 * once and the state is already acting, holding dice nobody has seen.
	 */
	const leaf = (s: State): number => evaluate(s.cycle > cycle && s.phase === 'act' ? { ...s, phase: 'pick' } : s, me);

	/** A finished game's score, a sooner win higher and a sooner loss lower (`left`: the moves still unseen when it ended). */
	const over = (s: State, left: number): number => {
		const v = evaluate(s, me);
		return v === 0 ? 0 : v + Math.sign(v) * left;
	};

	/** The value of `s` for `me`, `left` moves with dice still to look at. */
	const search = (s: State, left: number, alpha: number, beta: number): number => {
		if (s.phase === 'game-over') return over(s, left);
		if (s.cycle > cycle || (s.phase === 'act' && left === 0)) return leaf(s);
		const moves = legalActions(s);
		if (moves.length === 0) return leaf(s);
		const mine = s.turn === me;
		const next = left - cost(s);
		let children = moves.map(a => applyAction(s, a));
		// The last move before the horizon: its children are leaves, scored once each.
		if (s.phase === 'act' && next === 0) {
			let best = mine ? -Infinity : Infinity;
			for (const c of children) {
				const v = leaf(c);
				best = mine ? Math.max(best, v) : Math.min(best, v);
			}
			return best;
		}
		// The likeliest best first, so the rest are cut off sooner.
		if (children.length > 2) {
			const scored = children.map(c => ({ c, v: leaf(c) }));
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
