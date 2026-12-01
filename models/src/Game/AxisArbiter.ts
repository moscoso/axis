import { AppEvent, Command, CommandResult, ConstructorFactory, fail, ok } from '@moscoso/models';
import type { Arbiter, Dealer } from '@moscoso/models';
import { commandFor, MoveCommandName, MoveParamsOf, MOVES } from '../Axis/commands';
import { GameEvent, GameEventPayload, GameEventType, toEngineEvent } from '../Axis/events';
import { applyEvent, cloneState, emptyState } from '../Axis/evolve';
import { applyAction, createGame, sideName, validateAction } from '../Axis/rules';
import { Action, DEFAULT_OPTIONS, OPTION_CHOICES, Options, State } from '../Axis/types';
import { PlayerSide } from '../Player/Player';
import { resolveSides } from '../Table/resolveSides';
import { GameResult } from '../Table/GameResult';
import { Table } from '../Table/Table';
import { TableCommand } from '../Table/TableCommand';
import { TableEvent } from '../Table/TableEvent/TableEvent';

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

/**
 * A move command's params: the game (injected by the Dealer), the side
 * making the move (the server takes it from the player's seat), and the
 * move's own fields (see `MOVES`).
 */
export type MoveCommandParams<N extends MoveCommandName> = { game: State; player: PlayerSide } & MoveParamsOf<N>;

/**
 * Decides one move: it must be the player's turn and a legal action, and the
 * engine then gives its events. Every move command comes here, so the rules
 * live in one place, the engine.
 */
function decide<N extends MoveCommandName>(name: N, { game, player, ...move }: MoveCommandParams<N>): GameCommandResult {
	if (game.phase === 'setup') return failWith('The game has not started.');
	if (game.phase !== 'game-over' && player !== game.turn) return failWith(`It is ${sideName(game.turn)}'s turn.`);
	const action = { type: MOVES[name].action, ...move } as unknown as Action;
	const error = validateAction(game, action);
	if (error) return failWith(error);
	return okEvents(applyAction(game, action).lastEvents);
}

/** Picks a die from the pool. */
export class Pick implements GameCommand<MoveCommandParams<'Pick'>> {
	constructor(public name: string, public params: MoveCommandParams<'Pick'>) {}

	execute(): GameCommandResult {
		return decide('Pick', this.params);
	}
}

/** Warps a square of another element to the die's element (with the Warp option). */
export class WarpSquare implements GameCommand<MoveCommandParams<'WarpSquare'>> {
	constructor(public name: string, public params: MoveCommandParams<'WarpSquare'>) {}

	execute(): GameCommandResult {
		return decide('WarpSquare', this.params);
	}
}

/** Seeds a Spar with a pair of dice on an empty square (with the Spar Seed option). */
export class SeedSpar implements GameCommand<MoveCommandParams<'SeedSpar'>> {
	constructor(public name: string, public params: MoveCommandParams<'SeedSpar'>) {}

	execute(): GameCommandResult {
		return decide('SeedSpar', this.params);
	}
}

/** Seeds a piece on an empty square with one die: v3.16, its tier from your pieces around it; v3.14, a Rune. */
export class Seed implements GameCommand<MoveCommandParams<'Seed'>> {
	constructor(public name: string, public params: MoveCommandParams<'Seed'>) {}

	execute(): GameCommandResult {
		return decide('Seed', this.params);
	}
}

/** Grows your healthy Rune or Spar a tier with one die; it waves. */
export class Grow implements GameCommand<MoveCommandParams<'Grow'>> {
	constructor(public name: string, public params: MoveCommandParams<'Grow'>) {}

	execute(): GameCommandResult {
		return decide('Grow', this.params);
	}
}

/** Hits an enemy piece with one die. */
export class Hack implements GameCommand<MoveCommandParams<'Hack'>> {
	constructor(public name: string, public params: MoveCommandParams<'Hack'>) {}

	execute(): GameCommandResult {
		return decide('Hack', this.params);
	}
}

/** Moves your Atom to an empty square beside it with one die of its element; it waves there. */
export class Warp implements GameCommand<MoveCommandParams<'Warp'>> {
	constructor(public name: string, public params: MoveCommandParams<'Warp'>) {}

	execute(): GameCommandResult {
		return decide('Warp', this.params);
	}
}

/** Swap (with `swap`): one die moves your piece to a square around it of the die's element, trading places with any piece there. */
export class Swap implements GameCommand<MoveCommandParams<'Swap'>> {
	constructor(public name: string, public params: MoveCommandParams<'Swap'>) {}

	execute(): GameCommandResult {
		return decide('Swap', this.params);
	}
}

/** Sacrifices your Atom with a pair of its element: Force from the pieces beside it, and a blast along its diagonals. */
export class Nuke implements GameCommand<MoveCommandParams<'Nuke'>> {
	constructor(public name: string, public params: MoveCommandParams<'Nuke'>) {}

	execute(): GameCommandResult {
		return decide('Nuke', this.params);
	}
}

/** Pulls the Force toward you with one die (v3.10: or both). */
export class Pull implements GameCommand<MoveCommandParams<'Pull'>> {
	constructor(public name: string, public params: MoveCommandParams<'Pull'>) {}

	execute(): GameCommandResult {
		return decide('Pull', this.params);
	}
}

/** Storm (with `storms`): doubles fire every square of an element, named by one of its squares. */
export class Storm implements GameCommand<MoveCommandParams<'Storm'>> {
	constructor(public name: string, public params: MoveCommandParams<'Storm'>) {}

	execute(): GameCommandResult {
		return decide('Storm', this.params);
	}
}

type CommandClass = new (name: string, params: never) => GameCommand;

/** The commands players may send: one per move in `MOVES` (the compiler checks they match). */
export const PLAYER_COMMANDS = { Pick, Seed, SeedSpar, WarpSquare, Grow, Hack, Warp, Swap, Nuke, Storm, Pull } satisfies Record<MoveCommandName, CommandClass>;

/** The commands only the server issues: the deal. */
export const SERVER_COMMANDS = { StartGame };

/** Every game command, by name. */
export const GAME_COMMANDS = { ...SERVER_COMMANDS, ...PLAYER_COMMANDS };

export const GameCommandFactory: ConstructorFactory<typeof GAME_COMMANDS> = new ConstructorFactory(GAME_COMMANDS);

/** Rebuilds a command from its name and params, e.g. as received over the wire. `game` is injected by the Dealer. */
export const gameCommand = <K extends keyof typeof GAME_COMMANDS>(
	name: K,
	params: Omit<ConstructorParameters<(typeof GAME_COMMANDS)[K]>[1], 'game'>
): InstanceType<(typeof GAME_COMMANDS)[K]> =>
	GameCommandFactory.get(name, params as ConstructorParameters<(typeof GAME_COMMANDS)[K]>[1]) as InstanceType<
		(typeof GAME_COMMANDS)[K]
	>;

/** The command that makes `action` for `player` (the Dealer adds the game). */
export function moveCommand(player: PlayerSide, action: Action): GameCommand {
	const { name, params } = commandFor(action);
	return GameCommandFactory.get(name, { player, ...params } as never) as GameCommand;
}

// ─── Module ─────────────────────────────────────────────────────────────────

/**
 * The rules a client asks a table for, kept to real options with values of
 * the right type (anything else is dropped).
 */
export function tableOptions(raw: unknown): Partial<Options> {
	const out: Record<string, unknown> = {};
	if (!raw || typeof raw !== 'object') return out;
	for (const [key, value] of Object.entries(raw)) {
		const choices = (OPTION_CHOICES as Record<string, readonly unknown[]>)[key];
		if (key in DEFAULT_OPTIONS && typeof value === typeof DEFAULT_OPTIONS[key as keyof Options] && (!choices || choices.includes(value))) out[key] = value;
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

/**
 * AXIS's Arbiter: what the Dealer consults to host AXIS. Its event store folds
 * events with the engine's own reducer, and its commands rule on moves through
 * the engine.
 */
export const AXIS_ARBITER: Arbiter<State, GameAppEvent, GameCommand, Table, GameResult> = {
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

/** A Dealer hosting AXIS: its game is `AXIS_ARBITER`'s, its table `AXIS_TABLE`. */
export type AxisDealer = Dealer<State, GameAppEvent, GameCommand, Table, TableEvent, TableCommand<any>>;
