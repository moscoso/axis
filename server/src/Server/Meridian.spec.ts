import { expect } from 'chai';
import { io, Socket } from 'socket.io-client';
import { Meridian, mulberry32 } from 'axis-models';
import { GameServer } from './GameServer';

type Update = { events: any[]; game: Meridian.State };

describe('Meridian rooms on the server', function () {
	this.timeout(30000);

	let server: GameServer;
	let url: string;
	const clients: Socket[] = [];

	before(async () => {
		server = GameServer.getInstance();
		server.botDelayMs = 0;
		url = `http://localhost:${await server.listen(0)}`;
	});

	after(async () => {
		clients.forEach(c => c.close());
		await server.close();
	});

	const once = <T = any>(socket: Socket, event: string): Promise<T> => new Promise(resolve => socket.once(event, resolve));

	async function waitFor(check: () => boolean, ms = 5000): Promise<void> {
		const start = Date.now();
		while (!check()) {
			if (Date.now() - start > ms) throw new Error('Timed out waiting for the server');
			await new Promise(resolve => setTimeout(resolve, 5));
		}
	}

	/** A connected client that records the game updates and errors it receives. */
	async function player() {
		const socket = io(url, { transports: ['websocket'], forceNew: true });
		clients.push(socket);
		const updates: Update[] = [];
		const errors: string[] = [];
		const tables: any[] = [];
		socket.on('GameUpdate', (u: Update) => updates.push(u));
		socket.on('ServerError', (e: string) => errors.push(e));
		socket.on('TableUpdate', (u: any) => tables.push(u));
		await once(socket, 'connect');
		return { socket, updates, errors, tables };
	}

	const join = async (socket: Socket, roomID: string, game = 'meridian') => {
		socket.emit('joinRoom', { roomID, game });
		return once<any>(socket, 'RoomJoined');
	};

	const sit = (socket: Socket, roomID: string, id: string, sidePreference: 'light' | 'dark') => {
		socket.emit('tableAction', { roomID, command: JSON.stringify({ name: 'JoinTable', params: { user: { id, name: id, photoURL: '' } } }) });
		socket.emit('tableAction', { roomID, command: JSON.stringify({ name: 'SelectSide', params: { userId: id, sidePreference } }) });
	};

	const act = (socket: Socket, roomID: string, player: string, action: Meridian.Action) =>
		socket.emit('gameAction', { roomID, command: JSON.stringify({ name: 'MeridianAct', params: { player, action } }) });

	const position = (s: Meridian.State) => ({ ...s, lastEvents: [], lastEffects: [] });

	it('plays a full game between two sockets, streaming every event', async () => {
		const room = 'm-two-players';
		const ana = await player();
		const bo = await player();
		expect((await join(ana.socket, room)).game).to.equal('meridian');
		await join(bo.socket, room);
		sit(ana.socket, room, 'ana', 'light');
		sit(bo.socket, room, 'bo', 'dark');
		await waitFor(() => ana.updates.length > 0);

		let state = ana.updates.at(-1)!.game;
		expect(state.players).to.deep.equal({ light: 'ana', dark: 'bo' });
		const seats = { light: ana.socket, dark: bo.socket };
		const rng = mulberry32(3);
		while (state.phase !== 'game-over') {
			const seen = ana.updates.length;
			act(seats[state.turn], room, state.turn, Meridian.chooseBotAction(state, rng));
			await waitFor(() => ana.updates.length > seen);
			state = ana.updates.at(-1)!.game;
		}

		const events = ana.updates.flatMap(u => u.events);
		expect(events.map(e => e.eventNumber)).to.deep.equal(events.map((_, i) => i));
		expect(position(Meridian.replay(events.map(Meridian.toEngineEvent)))).to.deep.equal(position(state));
		expect(bo.updates.at(-1)!.game).to.deep.equal(state);
		expect([...ana.errors, ...bo.errors]).to.deep.equal([]);

		await waitFor(() => ana.tables.some(t => t.events.some((e: any) => e.type === 'Game Recorded')));
	});

	it('rejects moves out of turn and commands clients may not send', async () => {
		const room = 'm-rejects';
		const ana = await player();
		await join(ana.socket, room);
		sit(ana.socket, room, 'ana', 'light');
		sit(ana.socket, room, 'bo', 'dark');
		await waitFor(() => ana.updates.length > 0);
		const state = ana.updates.at(-1)!.game;
		const other = state.turn === 'light' ? 'dark' : 'light';

		act(ana.socket, room, other, { type: 'draft', dieId: 0 });
		ana.socket.emit('gameAction', { roomID: room, command: JSON.stringify({ name: 'StartMeridian', params: { seed: 1 } }) });
		await waitFor(() => ana.errors.length === 2);
		expect(ana.errors[0]).to.match(/turn/);
		expect(ana.errors[1]).to.match(/Unknown Meridian command/);
		expect(server.dealerMap.get(room)!.gameEvents.length).to.equal(ana.updates.flatMap(u => u.events).length);
	});

	it('lets a server bot play a seat', async () => {
		const room = 'm-bot';
		const ana = await player();
		await join(ana.socket, room);
		sit(ana.socket, room, 'bot-heuristic-1', 'dark');
		sit(ana.socket, room, 'ana', 'light');
		await waitFor(() => ana.updates.length > 0);

		const rng = mulberry32(8);
		let state = ana.updates.at(-1)!.game;
		let botMoves = 0;
		while (state.phase !== 'game-over') {
			const seen = ana.updates.length;
			if (state.turn === 'light') act(ana.socket, room, 'light', Meridian.chooseBotAction(state, rng));
			else botMoves++;
			await waitFor(() => ana.updates.length > seen);
			state = ana.updates.at(-1)!.game;
		}
		expect(botMoves).to.be.greaterThan(0);
		expect(ana.errors).to.deep.equal([]);
	});

	it('keeps each room on its own game', async () => {
		const ana = await player();
		expect((await join(ana.socket, 'blackhole', 'axis')).game).to.equal('axis');
		ana.socket.emit('joinRoom', { roomID: 'blackhole', game: 'meridian' });
		await waitFor(() => ana.errors.length === 1);
		expect(ana.errors[0]).to.match(/hosts axis/);

		const rooms = (await (await fetch(`${url}/rooms`)).json()) as { roomId: string; game: string }[];
		expect(rooms).to.deep.include({ roomId: 'meridian', game: 'meridian', table: 'waiting', seated: 0 });
		expect(rooms.find(r => r.roomId === 'blackhole')?.game).to.equal('axis');
	});
});
