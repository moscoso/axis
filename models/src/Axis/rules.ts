import { PlayerSide } from '../Player/Player';
import { elementDraws, elementMap } from './board';
import { dieById, draws, emit, faceName, heldDice, opponent, forceSign } from './core';
import {
	atommateOf,
	canPull,
	DiceAction,
	diceActions,
	atomCount,
	endingOf,
	dealSetup,
	nextLead,
	pullDice,
	pullOf,
	resolveDiceAction,
	validateDiceAction,
	driftOf,
	moveForce,
	orbitMoves,
	forceTargetOf,
} from './moves';
import { effectsOf } from './events';
import { cloneState, emptyState } from './evolve';
import { Action, Ending, Die, Face, FACES, isElement, normalizeOptions, Options, Position, State, WinReason } from './types';

export { cellAt, coordName, faceName, heldDice, opponent, forceSign, sideName } from './core';

/** Any action except picking: what a player does with the dice they hold. */
export type Play = Exclude<Action, { type: 'pick' }>;

const DICE_PER_CYCLE = 4;

export function pickOrder(state: Pick<State, 'lead' | 'options'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return state.options.pickOrder === 'snake' ? [lead, other, other, lead] : [lead, other, lead, other];
}

/**
 * The order of play for acting. After an alternate pick it is the pick
 * reversed, so the lead picks first but acts second. After a snake pick
 * (lead, other, other, lead) whoever picked first also acts first, alternating.
 */
export function actOrder(state: Pick<State, 'lead' | 'options'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return state.options.pickOrder === 'snake' ? [lead, other, lead, other] : [other, lead, other, lead];
}

/** Deals a new game. `players` names who plays each side when the game is hosted at a table. */
export function createGame(seed: number, options: Partial<Options> = {}, players: Record<PlayerSide, string> | null = null): State {
	const opts: Options = normalizeOptions(options);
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
		...(setup.runes.length ? { runes: setup.runes.map(c => ({ position: { ...c.position }, owner: c.owner })) } : {}),
		rngCursor,
		players: players ? { ...players } : null,
	});
	startCycle(state, 1, setup.lead);
	return state;
}

/** Every action available to `state.turn` right now. */
export function legalActions(state: State): Action[] {
	if (state.phase === 'pick') {
		return state.dice.filter(d => d.owner === null).map(d => ({ type: 'pick', dieId: d.id }));
	}
	if (state.phase !== 'act') return [];
	return playsFor(state, state.turn, heldDice(state, state.turn));
}

/**
 * Every action `player` could take with `dice`: their board actions, and a
 * Pull with each die that can Pull (v3.10: holding two, also both at once).
 */
export function playsFor(state: State, player: PlayerSide, dice: Die[]): Play[] {
	const pulls: Play[] = [];
	if (canPull(state, player)) {
		for (const d of dice) if (pullOf(state, player, d.face)) pulls.push({ type: 'pull', dieIds: [d.id] });
		if (state.options.pullBoth && dice.length === 2 && pulls.length === 2) pulls.push({ type: 'pull', dieIds: [dice[0].id, dice[1].id] });
	}
	return [...diceActions(state, player, dice), ...pulls];
}

/** Why `player` can't Pull with a die showing `face` right now, or null when they can. */
export function whyNoPull(state: State, player: PlayerSide, face: Face): string | null {
	const o = state.options;
	if (!canPull(state, player)) return 'You have already Pulled this cycle.';
	if (pullOf(state, player, face)) return null;
	if (o.pullDice === 'elemental' && face === 'wild') return "A Wild can't Pull in these rules.";
	if (o.pullDice === 'wild' && face !== 'wild') return 'Only a Wild can Pull in these rules.';
	const what = o.pull === 'population' ? 'no pieces' : 'no more pieces than they do';
	return `You have ${what} on ${isElement(face) ? faceName(face) : 'any element'}.`;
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
	const held = heldDice(state, player);
	if (action.type === 'pull') {
		const ids: number[] = Array.isArray(action.dieIds) ? action.dieIds : [];
		const most = state.options.pullBoth ? 2 : 1;
		if (ids.length < 1 || ids.length > most || new Set(ids).size !== ids.length) return most === 2 ? 'Pull with one die, or both.' : 'Pull with one die.';
		const dice = ids.map(id => held.find(d => d.id === id));
		if (dice.some(d => !d)) return 'You do not hold that die.';
		for (const d of dice) {
			const why = whyNoPull(state, player, d!.face);
			if (why) return why;
		}
		return null;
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
	if (action.type === 'pick') {
		pick(s, player, action.dieId);
	} else {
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
	const faces = draws(s.rngSeed, s.rngCursor, DICE_PER_CYCLE).map(x => FACES[Math.floor(x * FACES.length)]);
	emit(s, 'Cycle Started', { cycle, lead });
	emit(s, 'Dice Rolled', { cycle, faces, rngCursor: s.rngCursor + DICE_PER_CYCLE });
	pickFrom(s, 0);
}

function pick(s: State, player: PlayerSide, dieId: number): void {
	emit(s, 'Die Picked', { player, dieId, face: dieById(s, dieId).face, forced: false });
	pickFrom(s, s.step + 1);
}

/**
 * Hands the pick to whoever picks at `step`, unless there is no choice left:
 * when every die in the pool shows the same face (four of a kind at the roll,
 * three alike after a pick, the last die), they are handed out in pick order,
 * each a forced pick, and the acting starts.
 */
function pickFrom(s: State, step: number): void {
	const order = pickOrder(s);
	const pool = s.dice.filter(d => d.owner === null);
	if (pool.some(d => d.face !== pool[0].face)) {
		emit(s, 'Turn Started', { player: order[step], phase: 'pick', step });
		return;
	}
	for (const die of pool) emit(s, 'Die Picked', { player: order[step++], dieId: die.id, face: die.face, forced: true });
	advanceAct(s, 0);
}

/**
 * Hands the next action to whoever's slot it is, from `step` on: empty slots
 * are passed over, and so is a player whose dice have no move (there is no
 * Discard): a Turn Passed says so, and they keep their dice for a later slot.
 */
function advanceAct(s: State, step: number): void {
	const order = actOrder(s);
	for (; step < order.length; step++) {
		const player = order[step];
		const held = heldDice(s, player);
		if (held.length === 0) continue;
		if (playsFor(s, player, held).length === 0) {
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
	// The board's drift: the Force moves toward the side ahead on the board, and can win by Forcebreak.
	const drift = driftOf(s);
	if (drift) {
		moveForce(s, drift.player, drift.steps, undefined, 'drift');
		if (checkForcebreak(s, drift.player)) return;
	}
	// Orbit: the ring turns, and can make (or break) a line of four Atoms for either side.
	if (s.options.orbit !== 'off') {
		emit(s, 'Ring Orbited', { cycle: s.cycle, moves: orbitMoves(s), squares: s.options.orbit === 'ring' });
		if (s.options.atommate) {
			const lines = { light: atommateOf(s, 'light'), dark: atommateOf(s, 'dark') };
			if (lines.light && lines.dark) return endGame(s, 'draw', 'atommate');
			if (lines.light) return endGame(s, 'light', 'atommate', undefined, lines.light);
			if (lines.dark) return endGame(s, 'dark', 'atommate', undefined, lines.dark);
		}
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

function resolvePlay(s: State, player: PlayerSide, action: Play): void {
	if (action.type === 'pull') {
		pullDice(s, player, action.dieIds.map(id => dieById(s, id)));
		return;
	}
	resolveDiceAction(s, player, action as DiceAction);
}
