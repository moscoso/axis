import { PlayerSide } from '../Player/Player';
import { elementDraws, elementMap } from './board';
import { cellAt, dieById, draws, emit, faceName, heldDice, opponent, forceSign } from './core';
import { atommateOf, atomCount, DiceAction, diceActions, dealSetup, endingOf, forceTargetOf, nextLead, orbitMoves, piecePullable, pullDie, pullOf, pullsPieces, resolveDiceAction, validateDiceAction } from './moves';
import { effectsOf } from './events';
import { cloneState, emptyState } from './evolve';
import { Action, Ending, Die, Face, FACES, isElement, normalizeOptions, Options, Position, State, WinReason } from './types';

export { cellAt, coordName, faceName, heldDice, opponent, forceSign, sideName } from './core';

/** Any action except picking: what a player does with the dice they hold. */
export type Play = Exclude<Action, { type: 'pick' }>;

const DICE_PER_CYCLE = 4;

/** The order of the pick (`dice: draft`), a snake draft: lead, other, other, lead. */
export function pickOrder(state: Pick<State, 'lead'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return [lead, other, other, lead];
}

/** The order of play: the lead plays first and the sides take turns, lead, other, lead, other (off the roll or drafted). */
export function actOrder(state: Pick<State, 'lead'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return [lead, other, lead, other];
}

/**
 * The dice `player` may play now. Drafted, the ones they hold. Straight off
 * the roll, every die still in the pool.
 */
export function playableDice(state: State, player: PlayerSide): Die[] {
	return state.options.dice === 'roll' ? state.dice.filter(d => d.owner === null && !d.used) : heldDice(state, player);
}

/**
 * Whether `player` may play two dice at once now (a Nuke, a double Spin).
 * Drafted, when they hold both. Straight off the roll, only as their first
 * die of the cycle, with two or more in the pool.
 */
export function pairsOpen(state: State, player: PlayerSide): boolean {
	const dice = playableDice(state, player);
	if (state.options.dice !== 'roll') return dice.length === 2;
	return dice.length >= 2 && !state.dice.some(d => d.owner === player);
}

/** Deals a new game. `players` names who plays each side when the game is hosted at a table. */
export function createGame(seed: number, options: Partial<Options> = {}, players: Record<PlayerSide, string> | null = null): State {
	const opts: Options = normalizeOptions(options);
	let rngCursor = 0;
	const count = elementDraws(opts.layout);
	const elements = elementMap(opts.layout, draws(seed, rngCursor, count));
	rngCursor += count;
	const setup = dealSetup(seed, rngCursor);
	rngCursor += setup.used;
	const state = emptyState();
	emit(state, 'Game Started', {
		seed,
		options: { ...opts },
		elements: elements.map(row => [...row]),
		runes: setup.runes.map(c => ({ position: { ...c.position }, owner: c.owner })),
		rngCursor,
		players: players ? { ...players } : null,
	});
	// Light leads the first cycle.
	startCycle(state, 1, 'light');
	return state;
}

/** Every action available to `state.turn` right now. */
export function legalActions(state: State): Action[] {
	if (state.phase === 'pick') {
		return state.dice.filter(d => d.owner === null).map(d => ({ type: 'pick', dieId: d.id }));
	}
	if (state.phase !== 'act') return [];
	return playsFor(state, state.turn, playableDice(state, state.turn), pairsOpen(state, state.turn));
}

/** Every action `player` could take with `dice`: their board actions (with `pairs`, the doubles too), and a Pull with each die that can Pull. */
export function playsFor(state: State, player: PlayerSide, dice: Die[], pairs = dice.length === 2): Play[] {
	const pulls: Play[] = [];
	const cells = state.board.flat();
	for (const d of dice) {
		// Spending a piece (`pull: piece`), a Pull names it: one for each piece the die can Pull.
		if (pullsPieces(state)) {
			for (const c of cells) if (piecePullable(player, d.face, c)) pulls.push({ type: 'pull', dieIds: [d.id], target: { ...c.position } });
		} else if (pullOf(state, player, d.face)) pulls.push({ type: 'pull', dieIds: [d.id] });
	}
	return [...diceActions(state, player, dice, pairs), ...pulls];
}

/** Why `player` can't Pull with a die showing `face` right now (an element they have no pieces on), or null when they can. */
export function whyNoPull(state: State, player: PlayerSide, face: Face): string | null {
	if (pullOf(state, player, face)) return null;
	if (!pullsPieces(state)) return `You have no pieces on ${faceName(face)}.`;
	return isElement(face) ? `You have no Rune, Spar or Core on ${faceName(face)}.` : 'You have no Rune, Spar or Core to Pull.';
}

/** Why a Pull with `die` on `target` is illegal for `player` (`pull: piece`), or null when it is legal. */
function whyNoPiecePull(state: State, player: PlayerSide, die: Die, target: Position | undefined): string | null {
	if (!target) return 'A Pull takes one of your pieces: name it.';
	const cell = cellAt(state, target);
	if (!cell?.piece || cell.piece.owner !== player) return 'Pull one of your own pieces.';
	if (cell.piece.tier === 'atom') return 'An Atom can’t be Pulled.';
	return piecePullable(player, die.face, cell) ? null : `A ${faceName(die.face)} die can only Pull on ${faceName(die.face)} squares.`;
}

/** Why `action` is illegal for `state.turn`, or null when it is legal. */
export function validateAction(state: State, action: Action): string | null {
	if (state.phase === 'game-over') return 'The game is over.';
	if (state.phase === 'setup') return 'The game has not started.';
	if (action.type === 'pick') {
		if (state.phase !== 'pick') return 'It is not the pick.';
		const die = state.dice.find(d => d.id === action.dieId);
		return die && die.owner === null ? null : 'That die is not in the pool.';
	}
	if (state.phase !== 'act') return 'It is not time to act.';
	const player = state.turn;
	const held = playableDice(state, player);
	if (action.type === 'pull') {
		const ids: number[] = Array.isArray(action.dieIds) ? action.dieIds : [];
		if (ids.length !== 1) return 'Pull with one die.';
		const die = held.find(d => d.id === ids[0]);
		if (!die) return 'You do not hold that die.';
		if (pullsPieces(state)) return whyNoPiecePull(state, player, die, action.target);
		if (action.target) return 'A Pull takes no square in these rules.';
		return whyNoPull(state, player, die.face);
	}
	return validateDiceAction(state, player, held, action, pairsOpen(state, player));
}

/**
 * Returns the next state. Its `lastEvents` lists everything the action caused,
 * in order, through to the next decision. Throws when the action is illegal
 * (see {@link validateAction}).
 */
export function applyAction(state: State, action: Action): State {
	const error = validateAction(state, action);
	if (error) throw new Error(error);
	const s = cloneState(state);
	const player = s.turn;
	if (action.type === 'pick') {
		pick(s, player, action.dieId);
	} else {
		// Straight off the roll, a die is taken from the pool as it is played.
		for (const id of 'dieIds' in action ? action.dieIds : [action.dieId]) {
			const die = dieById(s, id);
			if (die.owner === null) emit(s, 'Die Picked', { player, dieId: id, face: die.face, forced: false });
		}
		resolvePlay(s, player, action);
		if (!checkForcebreak(s, player) && !checkAtommate(s, player)) advanceAct(s, s.step + 1);
	}
	s.lastEffects = effectsOf(s.lastEvents);
	return s;
}

/**
 * The state after `player` uses `die` for `action` right now, ignoring turn
 * order and cycle flow. For bots weighing a die before picking it.
 */
export function simulatePlay(state: State, player: PlayerSide, die: Die, action: Play): State {
	const s = cloneState(state);
	s.dice = s.dice.map(d => (d.id === die.id ? { ...die, owner: player, used: false } : d));
	resolvePlay(s, player, action);
	if (!checkForcebreak(s, player)) checkAtommate(s, player);
	s.lastEffects = effectsOf(s.lastEvents);
	return s;
}

// ─── Cycle flow ─────────────────────────────────────────────────────────────

function startCycle(s: State, cycle: number, lead: PlayerSide): void {
	// The Horizon rolls each cycle's dice a cycle early: this cycle plays the ones it showed (the first rolls its own), and the next
	// cycle's are rolled now, unless this is the last. Drawn in the same order, a seed's dice are the same with it or without.
	const horizon = s.options.horizon === 'on';
	const shown = horizon && s.horizon.length === DICE_PER_CYCLE ? s.horizon : null;
	const ahead = horizon && cycle < s.options.cycleCap;
	const count = (shown ? 0 : DICE_PER_CYCLE) + (ahead ? DICE_PER_CYCLE : 0);
	const rolled = draws(s.rngSeed, s.rngCursor, count).map(x => FACES[Math.floor(x * FACES.length)]);
	const faces = shown ? [...shown] : rolled.slice(0, DICE_PER_CYCLE);
	const next = ahead ? rolled.slice(shown ? 0 : DICE_PER_CYCLE) : [];
	emit(s, 'Cycle Started', { cycle, lead });
	emit(s, 'Dice Rolled', { cycle, faces, horizon: next, rngCursor: s.rngCursor + count });
	// Straight off the roll there is no pick: the lead plays first.
	if (s.options.dice === 'roll') advanceAct(s, 0);
	else pickFrom(s, 0);
}

function pick(s: State, player: PlayerSide, dieId: number): void {
	emit(s, 'Die Picked', { player, dieId, face: dieById(s, dieId).face, forced: false });
	pickFrom(s, s.step + 1);
}

/**
 * Hands the pick to whoever picks at `step`, unless there is no choice left:
 * when every die in the pool shows the same face (four of a kind at the roll,
 * three alike after a pick, the last die), they are handed out in pick
 * order, each a forced pick, and the acting starts.
 */
function pickFrom(s: State, step: number): void {
	const order = pickOrder(s);
	const pool = s.dice.filter(d => d.owner === null);
	if (s.options.dice === 'draft' && pool.some(d => d.face !== pool[0].face)) {
		emit(s, 'Turn Started', { player: order[step], phase: 'pick', step });
		return;
	}
	for (const die of pool) emit(s, 'Die Picked', { player: order[step++], dieId: die.id, face: die.face, forced: true });
	advanceAct(s, 0);
}

/**
 * Hands the next action to whoever's slot it is, from `step` on: empty slots
 * are passed over, and so is a player whose dice have no move (there is no
 * Discard): a Turn Passed says so, and drafted, they keep their dice for a
 * later slot. Straight off the roll, each side plays two dice a cycle: a
 * side that has played both (a double counts two) has no more slots, so the
 * other side plays the rest in a row.
 */
function advanceAct(s: State, step: number): void {
	const order = actOrder(s);
	const offTheRoll = s.options.dice === 'roll';
	for (; step < order.length; step++) {
		const player = order[step];
		if (offTheRoll && s.dice.filter(d => d.owner === player).length >= 2) continue;
		const held = playableDice(s, player);
		if (held.length === 0) continue;
		if (playsFor(s, player, held, pairsOpen(s, player)).length === 0) {
			emit(s, 'Turn Passed', { player, step });
			continue;
		}
		emit(s, 'Turn Started', { player, phase: 'act', step });
		return;
	}
	endCycle(s);
}

function endCycle(s: State): void {
	emit(s, 'Cycle Ended', { cycle: s.cycle });
	// Orbit: the ring turns, and can make (or break) a line of four Atoms for either side.
	if (s.options.orbit === 'ring') {
		emit(s, 'Ring Orbited', { cycle: s.cycle, moves: orbitMoves(s) });
		const lines = { light: atommateOf(s, 'light'), dark: atommateOf(s, 'dark') };
		if (lines.light && lines.dark) return endGame(s, 'draw', 'atommate');
		if (lines.light) return endGame(s, 'light', 'atommate', undefined, lines.light);
		if (lines.dark) return endGame(s, 'dark', 'atommate', undefined, lines.dark);
	}
	const ending = endingOf(s);
	if (ending) endByAtoms(s, ending);
	else startCycle(s, s.cycle + 1, nextLead(s));
}

/** The most Atoms wins; equal counts are a draw, whatever the Force. */
function endByAtoms(s: State, ending: Ending): void {
	const count = atomCount(s);
	const winner = count.light > count.dark ? 'light' : count.dark > count.light ? 'dark' : 'draw';
	endGame(s, winner, 'atoms', ending);
}

/** Forcebreak: the Force reaching its target on `player`'s side wins at once. */
function checkForcebreak(s: State, player: PlayerSide): boolean {
	if (s.force * forceSign(player) < forceTargetOf(s, player)) return false;
	endGame(s, player, 'forcebreak');
	return true;
}

/**
 * Atommate: four of a side's Atoms in a line win at once. A Spin can carry
 * either side's Atoms into a line, so both sides are checked, the mover's
 * first: a move that makes a line for both wins for the side that made it.
 */
function checkAtommate(s: State, player: PlayerSide): boolean {
	for (const side of [player, opponent(player)]) {
		const line = atommateOf(s, side);
		if (line) {
			endGame(s, side, 'atommate', undefined, line);
			return true;
		}
	}
	return false;
}

function endGame(s: State, winner: PlayerSide | 'draw', reason: WinReason, ending?: Ending, line?: Position[]): void {
	emit(s, 'Game Ended', {
		winner,
		reason,
		force: s.force,
		atoms: atomCount(s),
		...(ending ? { ending } : {}),
		...(line ? { line } : {}),
	});
}

function resolvePlay(s: State, player: PlayerSide, action: Play): void {
	if (action.type === 'pull') {
		pullDie(s, player, dieById(s, action.dieIds[0]), action.target);
		return;
	}
	resolveDiceAction(s, player, action as DiceAction);
}
