import { Server, Socket } from 'socket.io';
import { Meridian, tableCommand } from 'axis-models';
import { GameServer, RoomDealer } from '../GameServer';
import { playerFor } from '../identity';
import { ActionController, playerOf } from './ActionController';

/**
 * A client's life on the server: it says hello (who it is), then creates or
 * joins rooms by code and acts in them through the {@link ActionController}.
 */
export class SocketEventController {
	public static onConnect(socket: Socket) {
		console.log(`${socket.id} connected`);
		GameServer.getInstance().connections.add(socket);
		socket.on('hello', (payload: { secret?: unknown; name?: unknown }) => SocketEventController.onHello(socket, payload));
		socket.on('createRoom', (payload: { options?: unknown; side?: unknown }) => SocketEventController.onCreateRoom(socket, payload));
		socket.on('joinRoom', (payload: { roomID: string }) => SocketEventController.onJoinRoom(socket, payload));
		socket.on('leaveRoom', (payload: { roomID: string }) => socket.leave(payload?.roomID));
		socket.on('disconnect', () => SocketEventController.onDisconnect(socket));
		socket.on('pingLatency', (cb: any) => SocketEventController.onPingLatency(socket, cb));
		ActionController.addActionListeners(socket);
	}

	/** Who the client is: its secret gives its player id, its name what others see. Answers Welcome. */
	public static onHello(socket: Socket, payload: { secret?: unknown; name?: unknown }) {
		const player = playerFor(payload?.secret, payload?.name);
		if (!player) {
			socket.emit('ServerError', 'hello needs a secret of 16 to 200 characters.');
			return;
		}
		socket.data.player = player;
		socket.emit('Welcome', { player });
	}

	/**
	 * Opens a room under a fresh code with the client's rules, seats the
	 * client (on the side they ask for, if any) and answers RoomJoined. The
	 * game starts once someone takes the other seat.
	 */
	public static onCreateRoom(socket: Socket, payload: { options?: unknown; side?: unknown }) {
		const player = playerOf(socket);
		if (!player) {
			socket.emit('ServerError', 'Say hello first.');
			return;
		}
		const server = GameServer.getInstance();
		const roomID = server.newRoomCode();
		const dealer = server.openRoom(roomID, 'meridian');
		dealer.executeTableCommand(tableCommand('JoinTable', { table: dealer.tableState, user: player }));
		const side = payload?.side;
		if (side === 'light' || side === 'dark' || side === 'random') {
			dealer.executeTableCommand(tableCommand('SelectSide', { table: dealer.tableState, userId: player.id, sidePreference: side }));
		}
		const options = Meridian.tableOptions(payload?.options);
		if (Object.keys(options).length) dealer.executeTableCommand(tableCommand('SetOptions', { table: dealer.tableState, userId: player.id, options }));
		socket.join(roomID);
		SocketEventController.sendRoom(socket, roomID, dealer);
	}

	/**
	 * Joins an open room (to watch, and to sit down if a seat is free) and
	 * answers with everything a client needs to catch up: the table, the game
	 * and the current game's events, as clients may see them.
	 */
	public static onJoinRoom(socket: Socket, payload: { roomID: string }) {
		// Codes are upper case, however they were typed.
		const raw = typeof payload?.roomID === 'string' ? payload.roomID.trim() : '';
		const rooms = GameServer.getInstance().dealerMap;
		const roomID = rooms.has(raw) ? raw : raw.toUpperCase();
		const dealer = rooms.get(roomID);
		if (!dealer) {
			socket.emit('ServerError', `No table with the code ${raw}.`);
			return;
		}
		socket.join(roomID);
		SocketEventController.sendRoom(socket, roomID, dealer);
	}

	private static sendRoom(socket: Socket, roomID: string, dealer: RoomDealer) {
		socket.emit('RoomJoined', {
			roomID,
			game: dealer.module.kind,
			table: dealer.tableState,
			state: dealer.clientState,
			events: dealer.clientEvents
		});
	}

	public static onDisconnect(socket: Socket) {
		GameServer.getInstance().connections.delete(socket);
		console.log(`${socket.id} disconnected`);
	}

	public static onPingLatency(socket: Socket, callback: any) {
		callback(Date.now());
	}

	public static register(server: Server) {
		server.on('connection', this.onConnect);
	}
}
