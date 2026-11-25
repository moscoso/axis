import { EventEmitter } from 'events';
import { GameCommand, GameEvent } from '../Game';
import { Game } from '../Game/Game';
import { TableCommand, TableEvent } from '../Table';
import { TableError } from '../Table/TableError/TableError';
import { Table } from '../Table/Table';

/** What a Dealer emits, typed by its game's state `S`, events `E` and commands `C`. */
export type DealerEvents<S = Game, E = GameEvent, C = GameCommand> = {
	GameError:   (payload: { command: C; error: unknown }) => void;
	GameUpdate:  (payload: { events: E[]; game: S }) => void;
	TableError:  (payload: { command: TableCommand; error: TableError }) => void;
	TableUpdate: (payload: { events: TableEvent[]; table: Table }) => void;
};

/**
 * A typed wrapper around Node's {@link EventEmitter} scoped to {@link DealerEvents}.
 */
export interface DealerEmitter<S = Game, E = GameEvent, C = GameCommand> extends EventEmitter {
	on<K extends keyof DealerEvents<S, E, C>>(event: K, listener: DealerEvents<S, E, C>[K]): this;
	emit<K extends keyof DealerEvents<S, E, C>>(event: K, ...args: Parameters<DealerEvents<S, E, C>[K]>): boolean;
}

export const newDealerEmitter = <S = Game, E = GameEvent, C = GameCommand>(): DealerEmitter<S, E, C> =>
	new EventEmitter() as DealerEmitter<S, E, C>;

/**
 * A minimal broadcasting interface that allows emitting events to a specific room.
 * Typically backed by a Socket.IO server instance.
 *
 * @example
 * broadcaster.to('room123').emit('GameUpdate', { events, game });
 */
export interface RoomBroadcaster {
	to(room: string): {
		emit(event: string, payload: any): void;
	};
}
