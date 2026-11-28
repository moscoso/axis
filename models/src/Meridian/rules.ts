import { PlayerSide } from '../Player/Player';
import { regionDraws, regionMap } from './board';
import { dieById, draws, emit, heldDice, opponent, riftSign } from './core';
import {
	alignmentOf,
	CrystalAction,
	crystalActions,
	crystalCount,
	crystalEnding,
	crystalSetup,
	nextLead,
	passDice,
	resolveCrystalAction,
	validateCrystalAction,
} from './crystals';
import { effectsOf } from './events';
import { cloneState, emptyState } from './evolve';
import { Action, CrystalEnding, DEFAULT_OPTIONS, Die, FACES, Options, Position, State, WinReason } from './types';

export { cellAt, coordName, faceName, heldDice, opponent, riftSign, sideName } from './core';

/** Any action except drafting: what a player does with the dice they hold. */
export type InscribeAction = Exclude<Action, { type: 'draft' }>;

const DICE_PER_ROUND = 4;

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
export function inscribeOrder(state: Pick<State, 'lead' | 'options'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return state.options.draftOrder === 'snake' ? [lead, other, lead, other] : [other, lead, other, lead];
}

/** Deals a new game. `players` names who plays each side when the game is hosted at a table. */
export function createGame(seed: number, options: Partial<Options> = {}, players: Record<PlayerSide, string> | null = null): State {
	const opts: Options = { ...DEFAULT_OPTIONS, ...options };
	let rngCursor = 0;
	const count = regionDraws(opts.layout);
	const regions = regionMap(opts.layout, draws(seed, rngCursor, count));
	rngCursor += count;
	const setup = crystalSetup(seed, rngCursor, opts);
	rngCursor += setup.used;
	const state = emptyState();
	emit(state, 'Game Started', {
		seed,
		options: { ...opts },
		regions: regions.map(row => [...row]),
		crystals: setup.crystals.map(c => ({ position: { ...c.position }, owner: c.owner })),
		rngCursor,
		players: players ? { ...players } : null,
	});
	startRound(state, 1, setup.lead);
	return state;
}

/** Each side's Gems (`active`) and Runes (`exhausted`) on the board. */
export function countRunes(state: State): Record<PlayerSide, { active: number; exhausted: number }> {
	const counts = { light: { active: 0, exhausted: 0 }, dark: { active: 0, exhausted: 0 } };
	for (const cell of state.board.flat()) {
		if (cell.rune) counts[cell.rune.owner][cell.rune.state]++;
	}
	return counts;
}

/** Every action available to `state.turn` right now. */
export function legalActions(state: State): Action[] {
	if (state.phase === 'draft') {
		return state.dice.filter(d => d.owner === null).map(d => ({ type: 'draft', dieId: d.id }));
	}
	if (state.phase !== 'inscribe') return [];
	const held = heldDice(state, state.turn);
	const actions = inscriptionsFor(state, state.turn, held);
	// A Pass spends every die held, so one Pass action stands for them all.
	if (held.length > 0 && (actions.length === 0 || state.options.passAnytime)) return [...actions, { type: 'pass', dieId: held[0].id }];
	return actions;
}

/** Every action `player` could take with `dice`. */
export function inscriptionsFor(state: State, player: PlayerSide, dice: Die[]): InscribeAction[] {
	return crystalActions(state, player, dice);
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
	if (state.phase !== 'inscribe') return 'It is not time to act.';
	const player = state.turn;
	const held = heldDice(state, player);
	if (action.type === 'pass') {
		if (!held.some(d => d.id === action.dieId)) return 'You do not hold that die.';
		if (state.options.passAnytime) return null;
		return inscriptionsFor(state, player, held).length > 0 ? 'You can only Pass with no move at all.' : null;
	}
	return validateCrystalAction(state, player, held, action);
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
		resolveInscription(s, player, action);
		if (!checkRiftBreak(s, player) && !checkAlignment(s, player)) advanceInscribe(s, s.step + 1);
	}
	s.lastEffects = effectsOf(s.lastEvents);
	return s;
}

/**
 * The state after `player` uses `die` for `action` right now, ignoring turn
 * order and cycle flow. For bots weighing a die before drafting it.
 */
export function simulateInscription(state: State, player: PlayerSide, die: Die, action: InscribeAction): State {
	const s = cloneState(state);
	s.dice = s.dice.map(d => (d.id === die.id ? { ...die, owner: player, used: false } : d));
	resolveInscription(s, player, action);
	if (!checkRiftBreak(s, player)) checkAlignment(s, player);
	s.lastEffects = effectsOf(s.lastEvents);
	return s;
}

// ─── Cycle flow ─────────────────────────────────────────────────────────────

function startRound(s: State, round: number, lead: PlayerSide): void {
	const faces = draws(s.rngSeed, s.rngCursor, DICE_PER_ROUND).map(x => FACES[Math.floor(x * FACES.length)]);
	emit(s, 'Round Started', { round, lead });
	emit(s, 'Dice Rolled', { round, faces, rngCursor: s.rngCursor + DICE_PER_ROUND });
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
	if (pool.length <= 1) advanceInscribe(s, 0);
	else emit(s, 'Turn Started', { player: order[step], phase: 'draft', step });
}

/**
 * Hands the next action to whoever's slot it is, from `step` on: empty slots
 * are passed over, and a player with no move at all Passes by themselves.
 */
function advanceInscribe(s: State, step: number): void {
	const order = inscribeOrder(s);
	for (; step < order.length; step++) {
		const player = order[step];
		const held = heldDice(s, player);
		if (held.length === 0) continue;
		if (inscriptionsFor(s, player, held).length === 0) {
			passDice(s, player, held, true);
			// A Pass can move the Force to its end.
			if (checkRiftBreak(s, player)) return;
			continue;
		}
		emit(s, 'Turn Started', { player, phase: 'inscribe', step });
		return;
	}
	endRound(s);
}

function endRound(s: State): void {
	emit(s, 'Round Ended', { round: s.round });
	const ending = crystalEnding(s);
	if (ending) endByCrystals(s, ending);
	else startRound(s, s.round + 1, nextLead(s));
}

/** The most Atoms wins; equal counts are a draw, whatever the Force. */
function endByCrystals(s: State, ending: CrystalEnding): void {
	const count = crystalCount(s);
	const winner = count.light > count.dark ? 'light' : count.dark > count.light ? 'dark' : 'draw';
	endGame(s, winner, 'crystals', ending);
}

/** Forcebreak: the Force reaching its target on `player`'s side wins at once. */
function checkRiftBreak(s: State, player: PlayerSide): boolean {
	if (s.rift * riftSign(player) < s.options.riftTarget) return false;
	endGame(s, player, 'rift-break');
	return true;
}

/**
 * Atommate: four of a side's Atoms in a line win at once. Only the actor's own
 * move can complete one (an opponent's move never adds your Atoms), but both
 * sides are checked in case setup dealt one.
 */
function checkAlignment(s: State, player: PlayerSide): boolean {
	if (!s.options.alignmentWin) return false;
	for (const side of [player, opponent(player)]) {
		const line = alignmentOf(s, side);
		if (line) {
			endGame(s, side, 'alignment', undefined, line);
			return true;
		}
	}
	return false;
}

function endGame(s: State, winner: PlayerSide | 'draw', reason: WinReason, ending?: CrystalEnding, line?: Position[]): void {
	emit(s, 'Game Ended', {
		winner,
		reason,
		rift: s.rift,
		crystals: crystalCount(s),
		...(ending ? { ending } : {}),
		...(line ? { line } : {}),
	});
}

function resolveInscription(s: State, player: PlayerSide, action: InscribeAction, auto = false): void {
	if (action.type === 'pass') {
		// A Pass spends every die held for Force.
		passDice(s, player, heldDice(s, player), auto);
		return;
	}
	resolveCrystalAction(s, player, action as CrystalAction);
}
