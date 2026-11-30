import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { canNuke, diceActions, dieUse, hasAtomOf, LINES, nukeForceOf, pieceCount, territory } from './moves';
import { applyAction, forceSign, heldDice, legalActions, opponent, playsFor, simulatePlay } from './rules';
import { Action, Cell, Die, ELEMENTS, isElement, Options, State, Tier } from './types';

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
	const pieces = pieceCount(state);
	const target = state.options.forceTarget;
	const force = state.force * forceSign(me);
	return (
		12 * (pieces[me].atom - pieces[them].atom) +
		5 * force +
		(force === target - 1 ? 8 : 0) -
		(force === 1 - target ? 8 : 0) +
		5.5 * (pieces[me].core - pieces[them].core) +
		2.5 * (pieces[me].gem - pieces[them].gem) +
		(pieces[me].rune - pieces[them].rune) +
		-		exposure(state, me) +
		exposure(state, them) +
		1.5 * (gemSetups(state, me) - gemSetups(state, them)) +
		(state.options.atommate ? lineThreat(state, me) - 1.3 * lineThreat(state, them) : 0) -
		crackLoss(state, me) +
		crackLoss(state, them) +
		(state.options.pull === 'flat' ? 0 : dominion(state, me) - dominion(state, them)) +
		(state.options.nuke ? nukeOutlook(state, me) - 1.2 * nukeOutlook(state, them) : 0)
	);
}

/**
 * How often the dice for a Nuke come, by `nukeDice`: identical doubles of
 * the Atom's element are rare; one die of it (or a Wild) is common.
 */
const NUKE_REACH: Record<Options['nukeDice'], number> = { doubles: 0.3, flexible: 0.7, single: 1, enhanced: 1 };

/** The Force a Nuke would give `side` now on each of their healthy Atoms, strongest first. */
function nukeForces(state: State, side: PlayerSide): number[] {
	if (!state.options.nuke) return [];
	const out: number[] = [];
	for (const cell of state.board.flat()) if (canNuke(state, side, cell)) out.push(nukeForceOf(state, side, cell.position));
	return out.sort((a, b) => b - a);
}

/**
 * Reactors: what `side`'s Atoms are worth as Nukes before the dice for
 * them come. The best one's Force is stored energy (and a threat when it
 * would finish the game); every other Atom's formation counts a little, so
 * building pieces round an Atom pays even before a Nuke is in reach. Scaled
 * by how often a Nuke's dice come (`NUKE_REACH`).
 */
function nukeOutlook(state: State, side: PlayerSide): number {
	const forces = nukeForces(state, side);
	if (!forces.length) return 0;
	const [best, ...rest] = forces;
	const toWin = state.options.forceTarget - state.force * forceSign(side);
	const stored = 0.7 * best + 0.25 * rest.reduce((sum, f) => sum + (f - 1), 0);
	// A pair of the element with a Wild standing in comes about four times as often as identical doubles.
	const reach = state.options.nukeDice === 'doubles' && state.options.nukeWild ? 0.5 : NUKE_REACH[state.options.nukeDice];
	return reach * (stored + (best >= toWin ? 6 : 0));
}

/** What the next knock-down of a tier costs, in `evaluate`'s terms. */
const DROP_VALUE: Record<Tier, number> = { atom: 9.5, core: 3, gem: 1.5, rune: 1 };

/** What `side`'s cracked pieces stand to lose: half their next knock-down each, since any hit now breaks them. */
function crackLoss(state: State, side: PlayerSide): number {
	let total = 0;
	for (const cell of state.board.flat()) {
		const p = cell.piece;
		if (p?.owner === side && p.cracked) total += 0.5 * DROP_VALUE[p.tier];
	}
	return total;
}

/**
 * Territory for population and advantage Pulls: what `side` could Pull on
 * each element (their pieces there, less the opponent's for an advantage
 * Pull), the best element counting double when a Wild would Pull there too.
 */
function dominion(state: State, side: PlayerSide): number {
	const counts = territory(state);
	const them = opponent(side);
	const pulls = ELEMENTS.map(e => Math.min(state.options.pullCap, Math.max(0, counts[e][side] - (state.options.pull === 'advantage' ? counts[e][them] : 0))));
	return 0.6 * pulls.reduce((a, b) => a + b, 0) + (state.options.wildPull === 'best' ? 0.6 * Math.max(...pulls) : 0);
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
			if (hasAtomOf(cell, side)) atoms++;
			else if (cell.piece && cell.piece.owner !== side) blocked = true;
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
	const dice = state.phase === 'act' ? heldDice(state, them) : [];
	let total = 0;
	for (const cell of state.board.flat()) {
		if (!holds(cell, side, 'rune')) continue;
		const reachable = dice.some(d => dieUse(them, d.face, cell) === 'attack');
		total += reachable ? 3 : 0.6;
	}
	return total;
}

/**
 * Pairs of `side`'s Gems side by side, each one evolve away from an Atom.
 * With wrapping pulses the board's edges meet, so squares across an edge are
 * side by side too.
 */
function gemSetups(state: State, side: PlayerSide): number {
	const wrap = state.options.wrapPulses;
	let pairs = 0;
	for (const cell of state.board.flat()) {
		if (!holds(cell, side, 'gem')) continue;
		const { row, col } = cell.position;
		for (const p of [{ row, col: col + 1 }, { row: row + 1, col }]) {
			const q = wrap ? { row: p.row % 4, col: p.col % 4 } : p;
			if (inBounds(q) && holds(state.board[q.row][q.col], side, 'gem')) pairs++;
		}
	}
	return pairs;
}

/** Whether `cell` holds `side`'s Rune (or Gem). */
const holds = (cell: Cell, side: PlayerSide, tier: 'rune' | 'gem'): boolean => cell.piece?.owner === side && cell.piece.tier === tier;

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
	const doubles = state.options.nuke ? nukeDraft(state, me, die) : 0;
	return bestUse(state, me, die) + 0.6 * bestUse(state, opponent(me), die) + (pairs ? 1 : 0) + doubles;
}

/**
 * A die that completes a two-dice Nuke (doubles, flexible, or an enhanced
 * Nuke's blast): for me, with a die I already hold; or, kept from the
 * opponent, with theirs (denial). Worth the Force past the Atom it costs,
 * and much more when it would win. One-die Nukes are in `bestUse` already.
 */
function nukeDraft(state: State, me: PlayerSide, die: Die): number {
	const gain = (side: PlayerSide): number => {
		const held = heldDice(state, side)[0];
		if (!held) return 0;
		let force = 0;
		for (const a of diceActions(state, side, [held, { ...die, owner: side, used: false }])) {
			if (a.type === 'nuke' && a.dieIds.length === 2) force = Math.max(force, nukeForceOf(state, side, a.target));
		}
		if (!force) return 0;
		const toWin = state.options.forceTarget - state.force * forceSign(side);
		return Math.max(0, 5 * force - 10) + (force >= toWin ? 60 : 0);
	};
	return gain(me) + 0.8 * gain(opponent(me));
}

/** Whether drafting `die` keeps from the opponent a two-dice Nuke worth `least` or more that they could make with a die they hold (for the simulations' counts). */
export function deniesNuke(state: State, picker: PlayerSide, die: Die, least = 3): boolean {
	if (!state.options.nuke) return false;
	const them = opponent(picker);
	const held = heldDice(state, them)[0];
	if (!held) return false;
	return diceActions(state, them, [held, { ...die, owner: them, used: false }]).some(a => a.type === 'nuke' && a.dieIds.length === 2 && nukeForceOf(state, them, a.target) >= least);
}

/** The most `player` could gain by using `die` now. */
function bestUse(state: State, player: PlayerSide, die: Die): number {
	const base = evaluate(state, player);
	let best = 0;
	for (const action of playsFor(state, player, [{ ...die, owner: player, used: false }])) {
		best = Math.max(best, evaluate(simulatePlay(state, player, die, action), player) - base);
	}
	return best;
}
