import { PlayerSide } from '../Player/Player';
import { elementDraws, elementMap } from './board';
import { dieById, draws, emit, heldDice, opponent, forceSign } from './core';
import {
	atommateOf,
	DiceAction,
	diceActions,
	atomCount,
	endingOf,
	dealSetup,
	nextLead,
	passDice,
	resolveDiceAction,
	validateDiceAction,
} from './moves';
import { effectsOf } from './events';
import { cloneState, emptyState } from './evolve';
import { Action, Ending, DEFAULT_OPTIONS, Die, FACES, Options, Position, State, WinReason } from './types';

export { cellAt, coordName, faceName, heldDice, opponent, forceSign, sideName } from './core';

/** Any action except drafting: what a player does with the dice they hold. */
export type Play = Exclude<Action, { type: 'draft' }>;

const DICE_PER_CYCLE = 4;

export function draftOrder(state: Pick<State, 'lead' | 'options'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return state.options.draftOrder === 'snake' ? [lead, other, other, lead] : [lead, other, lead, other];
}

/**
 * The order of play for acting. After an alternate draft it is the draft
 * reversed, so the lead picks first but acts second. After a snake draft
 * (lead, other, other, lead) whoever picked first also acts first, alternating.
 */
export function actOrder(state: Pick<State, 'lead' | 'options'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return state.options.draftOrder === 'snake' ? [lead, other, lead, other] : [other, lead, other, lead];
}

/** Deals a new game. `players` names who plays each side when the game is hosted at a table. */
export function createGame(seed: number, options: Partial<Options> = {}, players: Record<PlayerSide, string> | null = null): State {
	const opts: Options = { ...DEFAULT_OPTIONS, ...options };
	let rngCursor = 0;
	const count = elementDraws(opts.layout);
	const elements = elementMap(opts.layout, draws(seed, rngCursor, count));
	rngCursor += count;
	const setup = dealSetup(seed, rngCursor, opts);
	rngCursor += setup.used;
	const state = emptyState();
	emit(state, 'Game Started', {
		seed,
		options: { ...opts },
		elements: elements.map(row => [...row]),
		atoms: setup.atoms.map(c => ({ position: { ...c.position }, owner: c.owner })),
		rngCursor,
		players: players ? { ...players } : null,
	});
	startCycle(state, 1, setup.lead);
	return state;
}

/** Every action available to `state.turn` right now. */
export function legalActions(state: State): Action[] {
	if (state.phase === 'draft') {
		return state.dice.filter(d => d.owner === null).map(d => ({ type: 'draft', dieId: d.id }));
	}
	if (state.phase !== 'act') return [];
	const held = heldDice(state, state.turn);
	const actions = playsFor(state, state.turn, held);
	// A Pass spends every die held, so one Pass action stands for them all.
	if (held.length > 0 && (actions.length === 0 || state.options.passAnytime)) return [...actions, { type: 'pass', dieId: held[0].id }];
	return actions;
}

/** Every action `player` could take with `dice`. */
export function playsFor(state: State, player: PlayerSide, dice: Die[]): Play[] {
	return diceActions(state, player, dice);
}

/** Why `action` is illegal for `state.turn`, or null when it is legal. */
export function validateAction(state: State, action: Action): string | null {
	if (state.phase === 'game-over') return 'The game is over.';
	if (state.phase === 'setup') return 'The game has not started.';
	if (action.type === 'draft') {
		if (state.phase !== 'draft') return 'It is not the draft.';
		const die = state.dice.find(d => d.id === action.dieId);
		return die && die.owner === null ? null : 'That die is not in the pool.';
	}
	if (state.phase !== 'act') return 'It is not time to act.';
	const player = state.turn;
	const held = heldDice(state, player);
	if (action.type === 'pass') {
		if (!held.some(d => d.id === action.dieId)) return 'You do not hold that die.';
		if (state.options.passAnytime) return null;
		return playsFor(state, player, held).length > 0 ? 'You can only Pass with no move at all.' : null;
	}
	return validateDiceAction(state, player, held, action);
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
	if (action.type === 'draft') {
		draft(s, player, action.dieId);
	} else {
		resolvePlay(s, player, action);
		if (!checkForcebreak(s, player) && !checkAtommate(s, player)) advanceAct(s, s.step + 1);
	}
	s.lastEffects = effectsOf(s.lastEvents);
	return s;
}

/**
 * The state after `player` uses `die` for `action` right now, ignoring turn
 * order and cycle flow. For bots weighing a die before drafting it.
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
	const faces = draws(s.rngSeed, s.rngCursor, DICE_PER_CYCLE).map(x => FACES[Math.floor(x * FACES.length)]);
	emit(s, 'Cycle Started', { cycle, lead });
	emit(s, 'Dice Rolled', { cycle, faces, rngCursor: s.rngCursor + DICE_PER_CYCLE });
	emit(s, 'Turn Started', { player: draftOrder(s)[0], phase: 'draft', step: 0 });
}

function draft(s: State, player: PlayerSide, dieId: number): void {
	const order = draftOrder(s);
	emit(s, 'Die Drafted', { player, dieId, face: dieById(s, dieId).face, forced: false });
	let step = s.step + 1;

	const pool = s.dice.filter(d => d.owner === null);
	if (pool.length === 1) {
		emit(s, 'Die Drafted', { player: order[step], dieId: pool[0].id, face: pool[0].face, forced: true });
		step++;
	}
	if (pool.length <= 1) advanceAct(s, 0);
	else emit(s, 'Turn Started', { player: order[step], phase: 'draft', step });
}

/**
 * Hands the next action to whoever's slot it is, from `step` on: empty slots
 * are passed over, and a player with no move at all Passes by themselves.
 */
function advanceAct(s: State, step: number): void {
	const order = actOrder(s);
	for (; step < order.length; step++) {
		const player = order[step];
		const held = heldDice(s, player);
		if (held.length === 0) continue;
		if (playsFor(s, player, held).length === 0) {
			passDice(s, player, held, true);
			// A Pass can move the Force to its end.
			if (checkForcebreak(s, player)) return;
			continue;
		}
		emit(s, 'Turn Started', { player, phase: 'act', step });
		return;
	}
	endCycle(s);
}

function endCycle(s: State): void {
	emit(s, 'Cycle Ended', { cycle: s.cycle });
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
	if (s.force * forceSign(player) < s.options.forceTarget) return false;
	endGame(s, player, 'forcebreak');
	return true;
}

/**
 * Atommate: four of a side's Atoms in a line win at once. Only the actor's own
 * move can complete one (an opponent's move never adds your Atoms), but both
 * sides are checked in case setup dealt one.
 */
function checkAtommate(s: State, player: PlayerSide): boolean {
	if (!s.options.atommate) return false;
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

function resolvePlay(s: State, player: PlayerSide, action: Play, auto = false): void {
	if (action.type === 'pass') {
		// A Pass spends every die held for Force.
		passDice(s, player, heldDice(s, player), auto);
		return;
	}
	resolveDiceAction(s, player, action as DiceAction);
}
