import { AppEvent, Command, CommandResult, ConstructorFactory, fail, ok } from '@moscoso/models';
import type { GameModule } from '../Dealer/GameModule';
import { PlayerSide } from '../Player/Player';
import { resolveSides } from '../Table/resolveSides';
import { Table } from '../Table/Table';
import { MeridianEvent, MeridianEventPayload, MeridianEventType } from './events';
import { applyEvent, cloneState, emptyState } from './evolve';
import { applyAction, createGame, sideName, validateAction } from './rules';
import { Action, DEFAULT_OPTIONS, Options, State } from './types';

/**
 * A Meridian event as an `AppEvent` for the event-sourced aggregate: the same
 * `type` and `payload` as the engine's event, plus the store's `eventNumber`,
 * `aggregateID` and `timestamp`.
 */
export class MeridianAppEvent<T extends MeridianEventType = MeridianEventType> extends AppEvent<T, MeridianEventPayload<T>> {
	override readonly type: T;
	override readonly payload: MeridianEventPayload<T>;

	constructor(event: { type: T; payload: MeridianEventPayload<T> }) {
		super();
		this.type = event.type;
		this.payload = event.payload;
	}
}

/** The engine's plain event for a stored one (store fields dropped). */
export const toEngineEvent = (e: { type?: string; payload?: unknown }): MeridianEvent =>
	({ type: e.type, payload: e.payload }) as MeridianEvent;

export type MeridianCommandResult = CommandResult<MeridianAppEvent, MeridianCommand>;
export interface MeridianCommand<P = any> extends Command<MeridianCommandResult, P> {}

const okEvents = (events: MeridianEvent[]): MeridianCommandResult =>
	ok({ events: events.map(e => new MeridianAppEvent(e)), commands: [] });

const failWith = (message: string): MeridianCommandResult => fail(new Error(message), { events: [], commands: [] });

// ─── Commands ───────────────────────────────────────────────────────────────

export type StartMeridianParams = {
	/** Injected by the Dealer. */
	game: State;
	table: Table;
	/** Fixed seed for tests and replays; random when omitted. */
	seed?: number;
	options?: Partial<Options>;
};

/** Deals a new Meridian game for a table with both seats filled, resolving sides from their preferences. */
export class StartMeridian implements MeridianCommand<StartMeridianParams> {
	constructor(public name: string, public params: StartMeridianParams) {}

	execute(): MeridianCommandResult {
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

export type MeridianActParams = {
	/** Injected by the Dealer. */
	game: State;
	/** The side taking the action; it must be that side's turn. */
	player: PlayerSide;
	action: Action;
};

/** One player decision (a draft pick, or a die's move: a Cast, Evolve, Attack, Strike, Warp or Pull), validated by the engine. */
export class MeridianAct implements MeridianCommand<MeridianActParams> {
	constructor(public name: string, public params: MeridianActParams) {}

	execute(): MeridianCommandResult {
		const { game, player, action } = this.params;
		if (game.phase === 'setup') return failWith('The game has not started.');
		if (game.phase !== 'game-over' && player !== game.turn) return failWith(`It is ${sideName(game.turn)}'s turn.`);
		const error = validateAction(game, action);
		if (error) return failWith(error);
		return okEvents(applyAction(game, action).lastEvents);
	}
}

export const MERIDIAN_COMMANDS = { StartMeridian, MeridianAct };

export const MeridianCommandFactory: ConstructorFactory<typeof MERIDIAN_COMMANDS> = new ConstructorFactory(MERIDIAN_COMMANDS);

/** Rebuilds a command from its name and params, e.g. as received over the wire. `game` is injected by the Dealer. */
export const meridianCommand = <K extends keyof typeof MERIDIAN_COMMANDS>(
	name: K,
	params: Omit<ConstructorParameters<(typeof MERIDIAN_COMMANDS)[K]>[1], 'game'>
): InstanceType<(typeof MERIDIAN_COMMANDS)[K]> =>
	MeridianCommandFactory.get(name, params as ConstructorParameters<(typeof MERIDIAN_COMMANDS)[K]>[1]) as InstanceType<
		(typeof MERIDIAN_COMMANDS)[K]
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
export const meridianForClients = (state: State): State => ({ ...state, rngSeed: 0 });

/** An event with the seed hidden (Game Started carries it). */
export const meridianEventForClients = <E extends { type?: string; payload?: unknown }>(event: E): E =>
	event.type === 'Game Started' ? { ...event, payload: { ...(event.payload as object), seed: 0 } } : event;

/** Meridian as a game the Dealer can host: its aggregate folds events with the engine's own reducer. */
export const MERIDIAN_GAME: GameModule<State, MeridianAppEvent, MeridianCommand> = {
	kind: 'meridian',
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
	start: table => new StartMeridian('StartMeridian', { table, game: emptyState(), options: table.options }),
	endEvents: ['Game Ended'],
	result: state =>
		state.players && state.phase === 'game-over'
			? { lightId: state.players.light, darkId: state.players.dark, winner: state.winner, reason: state.winReason }
			: null,
	forClients: meridianForClients,
	eventForClients: meridianEventForClients,
};
