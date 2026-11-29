import { AppEvent, Command, UserID } from '@moscoso/models';
import { PlayerSide } from '../Player/Player';
import { Table } from '../Table/Table';

/** A finished game's result, as the table records it. `reason` is the game's own win-reason name. */
export interface GameResult {
	lightId: UserID;
	darkId: UserID;
	winner: PlayerSide | 'draw' | null;
	reason: string | null;
}

/**
 * Everything the {@link Dealer} needs to host one kind of game at a table: its
 * event-sourced aggregate (initial state + reducer), how commands receive the
 * current state, how a new game is dealt for a seated table, and how a
 * finished game is recognized and recorded.
 *
 * @typeParam S the game's state
 * @typeParam E the game's events
 * @typeParam C the game's commands
 */
export interface GameModule<S, E extends AppEvent<string, any>, C extends Command<any, any>> {
	/** Names the game in rooms and on the wire, e.g. `'axis'` or `'meridian'`. */
	readonly kind: string;
	readonly initState: S;
	readonly reducer: (event: E, state: S) => S;
	/** Hands a command the current state before it runs (commands read it from their params). */
	prepare(command: C, state: S): void;
	/** True while no game has been dealt, so a full table may start one. */
	isIdle(state: S): boolean;
	/** The command that deals a new game for a table with both seats filled. */
	start(table: Table): C;
	/** Event types after which the game is over and its result should be recorded. */
	readonly endEvents: readonly string[];
	/** The finished game's result, or null when it can't be attributed to seated players. */
	result(state: S): GameResult | null;
	/** The state as clients may see it (without what would let them foresee the dice, say). */
	forClients(state: S): S;
	/** An event as clients may see it. */
	eventForClients(event: E): E;
}

/** A Dealer of any game, for code that only touches the table and lifecycle. */
export type AnyGameModule = GameModule<any, any, any>;
