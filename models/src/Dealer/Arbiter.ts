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
 * The Arbiter knows one game's rules; the {@link Dealer} runs the table and
 * consults it. It says what an empty game is and how each event changes it
 * (the game's event store), hands each command the current state, deals a
 * new game for a seated table, rules on moves (through its commands), knows
 * when a game is over and who won, and decides what players may see.
 *
 * @typeParam S the game's state
 * @typeParam E the game's events
 * @typeParam C the game's commands
 */
export interface Arbiter<S, E extends AppEvent<string, any>, C extends Command<any, any>> {
	/** Names the game in rooms and on the wire, e.g. `'axis'`. */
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
export type AnyArbiter = Arbiter<any, any, any>;
