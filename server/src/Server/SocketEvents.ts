import { Table, TableEvent } from 'axis-models';
import { Player } from './identity';

export interface ServerToClientEvents {
	ServerError: (message: string) => void;
	/** The answer to hello: who the server takes the client to be. */
	Welcome: (a: { player: Player }) => void;
	GameUpdate: (a: GameUpdate) => void;
	TableUpdate: (a: TableUpdate) => void;
	/** The game was reset (a cleared table): its fresh state. */
	DeltaUpdate: (a: { game: unknown; table: Table | undefined; kind: string | undefined }) => void;
	RoomJoined: (a: RoomJoined) => void;
}

export interface ClientToServerEvents {
	/** Who the client is: `secret` stays in its browser and gives its player id. */
	hello: (a: { secret: string; name?: string }) => void;
	/** Opens a room under a new code, with these rules, and seats the client. */
	createRoom: (a: { options?: object; side?: 'light' | 'dark' | 'random' }) => void;
	joinRoom: (a: { roomID: string }) => void;
	leaveRoom: (a: { roomID: string }) => void;
	/** A move, as its own command (`{ name: 'CastRune', params: { dieId, target } }`), for the client's own seat. */
	gameAction: (a: { roomID: string; command: string | object }) => void;
	tableAction: (a: { roomID: string; command: string | object }) => void;
	/** Seats a server bot in the empty seat. */
	addBot: (a: { roomID: string }) => void;
	restartGame: (a: { roomID: string }) => void;
}

export interface InterServerEvents {
	ping: () => void;
}

export interface SocketData {
	player: Player;
}

/** A game update: `events` and `game` as clients may see them. */
export interface GameUpdate  { events: unknown[]; game: unknown; }
export interface TableUpdate { events: TableEvent[]; table: Table; }

/** The answer to createRoom and joinRoom: the room's game, table, state and the current game's events. */
export interface RoomJoined {
	roomID: string;
	game: string;
	table: Table;
	state: unknown;
	events: readonly unknown[];
}
