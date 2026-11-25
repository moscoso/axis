import { GameEvent, Game, Table, TableEvent } from 'axis-models';

export interface ServerToClientEvents {
	ServerError: (message: string) => void;
	GameUpdate: (a: GameUpdate) => void;
	TableUpdate: (a: TableUpdate) => void;
	DeltaUpdate: (a: { game: unknown; table: Table | undefined; kind: string | undefined }) => void;
	RoomJoined: (a: RoomJoined) => void;
}

export interface ClientToServerEvents {
	joinRoom: (a: { roomID: string; game?: string }) => void;
	leaveRoom: (a: { roomID: string }) => void;
	gameAction: (a: { roomID: string; command: string | object }) => void;
	tableAction: (a: { roomID: string; command: string | object }) => void;
	SyncRequested: (a: { roomID: string }) => void;
	restartGame: (a: { roomID: string }) => void;
}

export interface InterServerEvents {
	ping: () => void;
}

export interface SocketData {
	name: string;
	age: number;
}

/** A game update: `events` and `game` are the hosted game's own (v18 or Meridian). */
export interface GameUpdate  { events: GameEvent[] | unknown[]; game: Game | unknown; }
export interface TableUpdate { events: TableEvent[]; table: Table; }

/** The answer to `joinRoom`: the room's game, table, state and the current game's events. */
export interface RoomJoined {
	roomID: string;
	game: string;
	table: Table;
	state: unknown;
	events: readonly unknown[];
}
