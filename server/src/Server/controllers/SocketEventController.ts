import { Server, Socket } from 'socket.io';
import { GameServer } from '../GameServer';
import { isGameKind } from '../rooms';
import { ActionController } from './ActionController';

export class SocketEventController {
	public static onConnect(socket: Socket) {
		console.log(`${socket.id} connected`);
		GameServer.getInstance().connections.add(socket);
		// The v18 client expects to be in the shared room without asking.
		socket.join('blackhole');
		socket.on('joinRoom', (payload: { roomID: string; game?: string }) => SocketEventController.onJoinRoom(socket, payload));
		socket.on('leaveRoom', (payload: { roomID: string }) => socket.leave(payload?.roomID));
		socket.on('SyncRequested', (payload: any) => {
			const d = GameServer.getInstance().dealerMap.get(payload.roomID);
			socket.emit('DeltaUpdate', {
				game:  d?.gameState,
				table: d?.tableState,
				kind:  d?.module.kind
			});
		});
		socket.on('restartGame', (payload: { roomID: string }) => {
			const dealer = GameServer.getInstance().dealerMap.get(payload.roomID);
			if (!dealer) {
				socket.emit('ServerError', `Dealer for roomID: ${payload.roomID} not found`);
				return;
			}
			dealer.restartGame();
		});
		socket.on('disconnect', () => SocketEventController.onDisconnect(socket));
		socket.on('pingLatency', (cb: any) => SocketEventController.onPingLatency(socket, cb));
		ActionController.addActionListeners(socket);
	}

	/**
	 * Joins a room, opening it for `game` (default `axis`) if it doesn't exist,
	 * and answers with everything a client needs to catch up: the game it hosts,
	 * the table, the game state and the current game's events.
	 */
	public static onJoinRoom(socket: Socket, payload: { roomID: string; game?: string }) {
		const roomID = payload?.roomID;
		const kind = payload?.game ?? 'axis';
		if (typeof roomID !== 'string' || !roomID || !isGameKind(kind)) {
			socket.emit('ServerError', 'joinRoom needs a roomID and a known game.');
			return;
		}
		let dealer;
		try {
			dealer = GameServer.getInstance().openRoom(roomID, kind);
		} catch (error: any) {
			socket.emit('ServerError', error?.message ?? String(error));
			return;
		}
		socket.join(roomID);
		socket.emit('RoomJoined', {
			roomID,
			game:   kind,
			table:  dealer.tableState,
			state:  dealer.gameState,
			events: dealer.gameEvents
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
