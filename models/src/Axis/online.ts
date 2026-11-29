import { AppEvent, Command, CommandResult, ConstructorFactory, fail, ok } from '@moscoso/models';
import type { GameModule } from '../Dealer/GameModule';
import { PlayerSide } from '../Player/Player';
import { resolveSides } from '../Table/resolveSides';
import { Table } from '../Table/Table';
import { GameEvent, GameEventPayload, GameEventType } from './events';
import { applyEvent, cloneState, emptyState } from './evolve';
import { applyAction, createGame, sideName, validateAction } from './rules';
import { Action, DEFAULT_OPTIONS, Options, State } from './types';

/**
 * An AXIS event as an `AppEvent` for the event-sourced aggregate: the same
 * `type` and `payload` as the engine's event, plus the store's `eventNumber`,
 * `aggregateID` and `timestamp`.
 */
export class GameAppEvent<T extends GameEventType = GameEventType> extends AppEvent<T, GameEventPayload<T>> {
	override readonly type: T;
	override readonly payload: GameEventPayload<T>;

	constructor(event: { type: T; payload: GameEventPayload<T> }) {
		super();
		this.type = event.type;
		this.payload = event.payload;
	}
}

/** The engine's plain event for a stored one (store fields dropped). */
export const toEngineEvent = (e: { type?: string; payload?: unknown }): GameEvent =>
	({ type: e.type, payload: e.payload }) as GameEvent;

export type GameCommandResult = CommandResult<GameAppEvent, GameCommand>;
export interface GameCommand<P = any> extends Command<GameCommandResult, P> {}

const okEvents = (events: GameEvent[]): GameCommandResult =>
	ok({ events: events.map(e => new GameAppEvent(e)), commands: [] });

const failWith = (message: string): GameCommandResult => fail(new Error(message), { events: [], commands: [] });

// ─── Commands ───────────────────────────────────────────────────────────────

export type StartGameParams = {
	/** Injected by the Dealer. */
	game: State;
	table: Table;
	/** Fixed seed for tests and replays; random when omitted. */
	seed?: number;
	options?: Partial<Options>;
};

/** Deals a new AXIS game for a table with both seats filled, resolving sides from their preferences. */
export class StartGame implements GameCommand<StartGameParams> {
	constructor(public name: string, public params: StartGameParams) {}

	execute(): GameCommandResult {
		const { game, table, seed, options } = this.params;
		if (game.phase !== 'setup') return failWith('A game is already in progress.');
		const [a, b] = table.seats;
		if (!a || !b) return failWith('Both seats must be filled.');
		const { lightPlayer, darkPlayer } = resolveSides(a.user.id, a.sidePreference, b.user.id, b.sidePreference);
		const dealt = createGame(seed ?? Math.floor(Math.random() * 0xffffffff) >>> 0, options, {
			light: lightPlayer,
			dark: darkPlayer,
		});
		return okEvents(dealt.lastEvents);
	}
}

export type ActParams = {
	/** Injected by the Dealer. */
	game: State;
	/** The side taking the action; it must be that side's turn. */
	player: PlayerSide;
	action: Action;
};

/** One player decision (a draft pick, or a die's move: a Cast, Evolve, Attack, Strike, Warp or Pull), validated by the engine. */
export class Act implements GameCommand<ActParams> {
	constructor(public name: string, public params: ActParams) {}

	execute(): GameCommandResult {
		const { game, player, action } = this.params;
		if (game.phase === 'setup') return failWith('The game has not started.');
		if (game.phase !== 'game-over' && player !== game.turn) return failWith(`It is ${sideName(game.turn)}'s turn.`);
		const error = validateAction(game, action);
		if (error) return failWith(error);
		return okEvents(applyAction(game, action).lastEvents);
	}
}

export const GAME_COMMANDS = { StartGame, Act };

export const GameCommandFactory: ConstructorFactory<typeof GAME_COMMANDS> = new ConstructorFactory(GAME_COMMANDS);

/** Rebuilds a command from its name and params, e.g. as received over the wire. `game` is injected by the Dealer. */
export const gameCommand = <K extends keyof typeof GAME_COMMANDS>(
	name: K,
	params: Omit<ConstructorParameters<(typeof GAME_COMMANDS)[K]>[1], 'game'>
): InstanceType<(typeof GAME_COMMANDS)[K]> =>
	GameCommandFactory.get(name, params as ConstructorParameters<(typeof GAME_COMMANDS)[K]>[1]) as InstanceType<
		(typeof GAME_COMMANDS)[K]
	>;

// ─── Module ─────────────────────────────────────────────────────────────────

/**
 * The rules a client asks a table for, kept to real options with values of
 * the right type (anything else is dropped).
 */
export function tableOptions(raw: unknown): Partial<Options> {
	const out: Record<string, unknown> = {};
	if (!raw || typeof raw !== 'object') return out;
	for (const [key, value] of Object.entries(raw)) {
		if (key in DEFAULT_OPTIONS && typeof value === typeof DEFAULT_OPTIONS[key as keyof Options]) out[key] = value;
	}
	return out as Partial<Options>;
}

/**
 * The state with its seed hidden: with it a client could work out every
 * future roll. The cursor stays (clients fold it from Dice Rolled anyway).
 */
export const stateForClients = (state: State): State => ({ ...state, rngSeed: 0 });

/** An event with the seed hidden (Game Started carries it). */
export const eventForClients = <E extends { type?: string; payload?: unknown }>(event: E): E =>
	event.type === 'Game Started' ? { ...event, payload: { ...(event.payload as object), seed: 0 } } : event;

/** AXIS as a game the Dealer can host: its aggregate folds events with the engine's own reducer. */
export const AXIS_GAME: GameModule<State, GameAppEvent, GameCommand> = {
	kind: 'axis',
	initState: emptyState(),
	reducer: (event, state) => {
		const next = cloneState(state);
		applyEvent(next, toEngineEvent(event));
		return next;
	},
	prepare: (command, state) => {
		command.params.game = state;
	},
	isIdle: state => state.phase === 'setup',
	start: table => new StartGame('StartGame', { table, game: emptyState(), options: table.options }),
	endEvents: ['Game Ended'],
	result: state =>
		state.players && state.phase === 'game-over'
			? { lightId: state.players.light, darkId: state.players.dark, winner: state.winner, reason: state.winReason }
			: null,
	forClients: stateForClients,
	eventForClients: eventForClients,
};
