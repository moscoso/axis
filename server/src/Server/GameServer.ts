import express from 'express';
import { Server, Socket } from 'socket.io';
import http from 'http';
import { AddressInfo } from 'net';
import { index as routes } from './routes';
import { Dealer, Table, TableCommand, TableEvent } from 'axis-models';
import { ClientToServerEvents, InterServerEvents, ServerToClientEvents } from './SocketEvents';
import { SocketEventController } from './controllers/SocketEventController';
import { BotRunner } from './BotRunner';
import { GAME_KINDS, GameKind } from './rooms';
import { roomCode } from './identity';

type RoomID = string;

/**
 * A room's Dealer, whatever game it hosts (`dealer.arbiter.kind` says which),
 * at the AXIS-shaped table every room uses: the server's table controllers
 * (seats, sides, options) are written against it.
 */
export type RoomDealer = Dealer<any, any, any, Table, TableEvent, TableCommand<any>>;

export class GameServer {
	private static instance: GameServer;

	public static readonly DEFAULT_PORT: number = 3000;
	private port: number = GameServer.DEFAULT_PORT;
	private httpServer: http.Server;
	private socketServer: Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents>;

	public dealerMap: Map<RoomID, RoomDealer> = new Map();
	public botRunners: Map<RoomID, BotRunner> = new Map();
	public connections: Set<Socket> = new Set();

	/** How long server bots wait before moving in AXIS rooms, so humans can follow. */
	public botDelayMs = 600;

	private constructor() {
		const expressApp = this.createApp();
		this.configPort();
		this.httpServer = this.createServer(expressApp);
		this.socketServer = this.createSockets(this.httpServer);
		GameServer.instance = this;

		this.openRoom('axis', 'axis');
	}

	/**
	 * Returns the room's Dealer, creating it to host `kind` if the room doesn't
	 * exist yet, with a bot runner so any bot-prefixed user who sits down is
	 * driven server-side. Throws if the room already hosts a different game.
	 */
	public openRoom(roomId: RoomID, kind: GameKind): RoomDealer {
		const existing = this.dealerMap.get(roomId);
		if (existing) {
			if (existing.arbiter.kind !== kind) {
				throw new Error(`Room ${roomId} hosts ${existing.arbiter.kind}, not ${kind}`);
			}
			return existing;
		}
		const { arbiter, table } = GAME_KINDS[kind];
		const dealer = new Dealer(roomId, this.getSocketServer(), arbiter, table);
		this.dealerMap.set(roomId, dealer);
		this.botRunners.set(roomId, new BotRunner(dealer, this.botDelayMs));
		return dealer;
	}

	/** A code no open room uses yet. */
	public newRoomCode(): RoomID {
		return roomCode(code => this.dealerMap.has(code));
	}

	public static getInstance(): GameServer {
		if (!GameServer.instance) GameServer.instance = new GameServer();
		return GameServer.instance;
	}

	private createApp(): express.Application {
		const expressApp = express();
		expressApp.set('json spaces', 2);
		expressApp.set('Cache-control', 'no-cache');
		expressApp.use('/', routes);
		return expressApp;
	}

	private configPort(): void {
		const envPort = process.env.PORT;
		if (envPort && !isNaN(+envPort)) {
			this.port = +envPort;
		} else {
			this.port = GameServer.DEFAULT_PORT;
		}
	}

	private createServer(expressApp: express.Application): http.Server {
		return http.createServer(expressApp);
	}

	private createSockets(server: http.Server): Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents> {
		return new Server(server, {
			cors: {
				origin: '*',
				methods: ['GET', 'POST']
			}
		});
	}

	/** Starts listening (on `port`, or PORT / 3000). Resolves with the port actually bound. */
	public listen(port: number = this.port): Promise<number> {
		SocketEventController.register(this.socketServer);
		return new Promise(resolve => {
			this.httpServer.listen(port, () => {
				const bound = (this.httpServer.address() as AddressInfo).port;
				console.log(`Running server on port ${bound}`);
				resolve(bound);
			});
		});
	}

	/** Stops the server and its bots (for tests and shutdown). */
	public close(): Promise<void> {
		for (const runner of this.botRunners.values()) runner.dispose();
		return new Promise(resolve => this.socketServer.close(() => resolve()));
	}

	public getSocketServer(): Server {
		return this.socketServer;
	}
}
