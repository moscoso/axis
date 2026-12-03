import { expect } from 'chai';
import { io, Socket } from 'socket.io-client';
import { Axis, mulberry32 } from 'axis-models';
import { GameServer } from './GameServer';
import { playerFor, roomCode } from './identity';

type Update = { events: any[]; game: Axis.State };

describe('AXIS rooms on the server', function () {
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

	let secrets = 0;
	/** A connected client that has said hello (as `name`) and records the updates and errors it receives. */
	async function player(name: string) {
		const socket = io(url, { transports: ['websocket'], forceNew: true });
		clients.push(socket);
		const updates: Update[] = [];
		const errors: string[] = [];
		const tables: any[] = [];
		socket.on('GameUpdate', (u: Update) => updates.push(u));
		socket.on('ServerError', (e: string) => errors.push(e));
		socket.on('TableUpdate', (u: any) => tables.push(u));
		await once(socket, 'connect');
		socket.emit('hello', { secret: `secret-of-${name}-${++secrets}-0123456789`, name });
		const { player: me } = await once<{ player: { id: string; name: string } }>(socket, 'Welcome');
		return { socket, id: me.id, updates, errors, tables };
	}
	type Client = Awaited<ReturnType<typeof player>>;

	const create = async (c: Client, options: object = {}, side?: string) => {
		c.socket.emit('createRoom', { options, side });
		return once<any>(c.socket, 'RoomJoined');
	};

	const join = async (c: Client, roomID: string) => {
		c.socket.emit('joinRoom', { roomID });
		return once<any>(c.socket, 'RoomJoined');
	};

	const table = (c: Client, roomID: string, name: string, params: object = {}) =>
		c.socket.emit('tableAction', { roomID, command: JSON.stringify({ name, params }) });

	const sit = (c: Client, roomID: string, sidePreference?: 'light' | 'dark') => {
		table(c, roomID, 'JoinTable');
		if (sidePreference) table(c, roomID, 'SelectSide', { sidePreference });
	};

	const act = (c: Client, roomID: string, action: Axis.Action) =>
		c.socket.emit('gameAction', { roomID, command: JSON.stringify(Axis.commandFor(action)) });

	const position = (s: Axis.State) => ({ ...s, lastEvents: [], lastEffects: [] });

	it('plays a full game between two players at a new table, streaming every event without the seed', async () => {
		const ana = await player('Ana');
		const bo = await player('Bo');
		const created = await create(ana, { forceTarget: 5, nuke: 'atom', conduct: 'pass', wrap: 'none', sparSeed: true, nonsense: 1, supply: 'many' }, 'light');
		const room: string = created.roomID;
		expect(room).to.match(/^[A-Z2-9]{4}$/);
		expect(created.table.seats[0].user).to.deep.equal({ id: ana.id, name: 'Ana', photoURL: '' });
		// Only real options, with values of the right type.
		expect(created.table.options).to.deep.equal({ forceTarget: 5, nuke: 'atom' });

		expect((await join(bo, room.toLowerCase())).roomID).to.equal(room);
		sit(bo, room, 'dark');
		await waitFor(() => ana.updates.length > 0);

		let state = ana.updates.at(-1)!.game;
		expect(state.players).to.deep.equal({ light: ana.id, dark: bo.id });
		expect(state.options).to.include({ forceTarget: 5, nuke: 'atom' });
		const seats = { light: ana, dark: bo };
		const rng = mulberry32(3);
		while (state.phase !== 'game-over') {
			const seen = ana.updates.length;
			act(seats[state.turn], room, Axis.chooseBotAction(state, rng));
			await waitFor(() => ana.updates.length > seen);
			state = ana.updates.at(-1)!.game;
		}

		const events = ana.updates.flatMap(u => u.events);
		expect(events.map(e => e.eventNumber)).to.deep.equal(events.map((_, i) => i));
		// The clients' copy folds to the same position, and neither the state nor Game Started gives the seed away.
		expect(position(Axis.replay(events.map(Axis.toEngineEvent)))).to.deep.equal(position(state));
		expect(state.rngSeed).to.equal(0);
		expect(events.find(e => e.type === 'Game Started').payload.seed).to.equal(0);
		expect(server.dealerMap.get(room)!.gameState.rngSeed).to.not.equal(0);
		expect(bo.updates.at(-1)!.game).to.deep.equal(state);
		expect([...ana.errors, ...bo.errors]).to.deep.equal([]);

		await waitFor(() => ana.tables.some(t => t.events.some((e: any) => e.type === 'Game Recorded')));
		// A latecomer catches up from the room's events, still without the seed.
		const cy = await player('Cy');
		const caught = await join(cy, room);
		expect(caught.state.rngSeed).to.equal(0);
		expect(position(Axis.replay(caught.events.map(Axis.toEngineEvent)))).to.deep.equal(position(state));
	});

	it('acts only for the seat the player holds', async () => {
		const ana = await player('Ana');
		const bo = await player('Bo');
		const cy = await player('Cy');
		const room = (await create(ana, {}, 'light')).roomID;
		await join(bo, room);
		await join(cy, room);
		sit(bo, room, 'dark');
		await waitFor(() => ana.updates.length > 0);
		const state = ana.updates.at(-1)!.game;
		const legal = Axis.legalActions(state)[0];
		const [mover, waiting] = state.turn === 'light' ? [ana, bo] : [bo, ana];

		act(waiting, room, legal);
		await waitFor(() => waiting.errors.length === 1);
		expect(waiting.errors[0]).to.match(/turn/);
		act(cy, room, legal);
		await waitFor(() => cy.errors.length === 1);
		expect(cy.errors[0]).to.match(/not playing/);
		// A sent "player" is ignored: the seat decides.
		const { name, params } = Axis.commandFor(legal);
		cy.socket.emit('gameAction', { roomID: room, command: JSON.stringify({ name, params: { ...params, player: state.turn } }) });
		await waitFor(() => cy.errors.length === 2);
		expect(cy.errors[1]).to.match(/not playing/);
		for (const command of [{ name: 'StartGame', params: { seed: 1 } }, { name: 'Act', params: { action: legal } }]) cy.socket.emit('gameAction', { roomID: room, command });
		await waitFor(() => cy.errors.length === 4);
		expect(cy.errors[2]).to.match(/Unknown AXIS command: StartGame/);
		expect(cy.errors[3]).to.match(/Unknown AXIS command: Act/);
		cy.socket.emit('gameAction', { roomID: room, command: { name: 'Seed', params: { dieId: 0 } } });
		await waitFor(() => cy.errors.length === 5);
		expect(cy.errors[4]).to.match(/Seed is missing its dice or its square/);

		const seen = ana.updates.length;
		act(mover, room, legal);
		await waitFor(() => ana.updates.length > seen);
		expect(server.dealerMap.get(room)!.gameEvents.length).to.equal(ana.updates.flatMap(u => u.events).length);
	});

	it('keeps the table to its players: no recording results, clearing it standing, or acting before hello', async () => {
		const ana = await player('Ana');
		const cy = await player('Cy');
		const room = (await create(ana)).roomID;
		await join(cy, room);
		table(cy, room, 'RecordGame', { result: { lightId: 'x', darkId: 'y', winner: 'light', reason: 'atoms' } });
		table(cy, room, 'VacateTable');
		cy.socket.emit('restartGame', { roomID: room });
		await waitFor(() => cy.errors.length === 3);
		expect(cy.errors[0]).to.match(/may not send RecordGame/);
		expect(cy.errors[1]).to.match(/Only a seated player/);
		expect(cy.errors[2]).to.match(/Only a seated player/);
		// Sitting down as someone else is not a thing: JoinTable seats the asking player.
		cy.socket.emit('tableAction', { roomID: room, command: JSON.stringify({ name: 'JoinTable', params: { user: { id: ana.id, name: 'Ana' } } }) });
		await waitFor(() => cy.tables.length > 0);
		expect(cy.tables.at(-1).table.seats.map((s: any) => s?.user.id)).to.deep.equal([ana.id, cy.id]);

		const stranger = io(url, { transports: ['websocket'], forceNew: true });
		clients.push(stranger);
		const errors: string[] = [];
		stranger.on('ServerError', (e: string) => errors.push(e));
		await once(stranger, 'connect');
		stranger.emit('createRoom', {});
		stranger.emit('hello', { secret: 'short' });
		stranger.emit('joinRoom', { roomID: 'ZZZZ' });
		await waitFor(() => errors.length === 3);
		expect(errors[0]).to.match(/hello first/);
		expect(errors[1]).to.match(/secret/);
		expect(errors[2]).to.match(/No table with the code ZZZZ/);
	});

	it('lets a seated player add a server bot to play the other seat', async () => {
		const ana = await player('Ana');
		const room = (await create(ana, {}, 'light')).roomID;
		ana.socket.emit('addBot', { roomID: room });
		await waitFor(() => ana.updates.length > 0);

		const rng = mulberry32(8);
		let state = ana.updates.at(-1)!.game;
		expect(state.players?.dark).to.match(/^bot-/);
		let botMoves = 0;
		while (state.phase !== 'game-over') {
			const seen = ana.updates.length;
			if (state.turn === 'light') act(ana, room, Axis.chooseBotAction(state, rng));
			else botMoves++;
			await waitFor(() => ana.updates.length > seen);
			state = ana.updates.at(-1)!.game;
		}
		expect(botMoves).to.be.greaterThan(0);
		expect(ana.errors).to.deep.equal([]);

		ana.socket.emit('addBot', { roomID: room });
		await waitFor(() => ana.errors.length === 1);
		expect(ana.errors[0]).to.match(/full/);
	});

	it('hosts only AXIS, and lists its rooms', async () => {
		const rooms = (await (await fetch(`${url}/rooms`)).json()) as { roomId: string; game: string }[];
		expect(rooms).to.deep.include({ roomId: 'axis', game: 'axis', table: 'waiting', seated: 0 });
		expect(rooms.map(r => r.game)).to.deep.equal(rooms.map(() => 'axis'));
	});
});

describe('identity', () => {
	it('derives a stable id from the secret, never the secret itself, and cleans names', () => {
		const a = playerFor('a-long-enough-secret', '  Ana \n Lee ')!;
		expect(a).to.deep.equal({ id: playerFor('a-long-enough-secret', 'x')!.id, name: 'Ana Lee', photoURL: '' });
		expect(a.id).to.match(/^p-[0-9a-f]{20}$/);
		expect(a.id).to.not.contain('secret');
		expect(playerFor('another-long-secret', '')!.id).to.not.equal(a.id);
		expect(playerFor('another-long-secret', '')!.name).to.equal('Player');
		expect(playerFor('short', 'Ana')).to.equal(null);
		expect(playerFor(42, 'Ana')).to.equal(null);
	});

	it('makes room codes nobody has, from unambiguous characters', () => {
		const taken = new Set(['AAAA']);
		const rng = mulberry32(1);
		for (let i = 0; i < 50; i++) {
			const code = roomCode(c => taken.has(c), rng);
			expect(code).to.match(/^[A-HJ-KM-NP-Z2-9]{4}$/);
			expect(taken.has(code)).to.equal(false);
			taken.add(code);
		}
	});
});
