import { Socket } from 'socket.io';
import { Axis, isPlayerTableCommand, moveCommand, PlayerTableCommand, Table, tableCommand, tableOptions } from 'axis-models';
import { GameServer, RoomDealer } from '../GameServer';
import { Player } from '../identity';
import { LogErrors } from '../decorator/LogErrors';

/** A command as clients send it: `{ name, params }`, as JSON text or an object. */
type WireCommand = { name: string; params: any };

const parseCommand = (command: unknown): WireCommand =>
	(typeof command === 'string' ? JSON.parse(command) : command) as WireCommand;

/** The player a socket said hello as, if it has. */
export const playerOf = (socket: Socket): Player | undefined => socket.data.player;

export const isSeated = (table: Table, userId: string): boolean => table.seats.some(seat => seat?.user.id === userId);

const onlySeated = (seated: boolean): object | string => (seated ? {} : 'Only a seated player can clear the table.');

/**
 * How the server fills in each table command players may send: always as the
 * asking player, never as whoever the params name. The compiler checks every
 * player table command has its entry; the rest (RecordGame) are refused.
 */
const TABLE_PARAMS = {
	JoinTable: (_sent, player) => ({ user: player }),
	SelectSide: (sent, player) => ({ userId: player.id, sidePreference: sent.sidePreference }),
	LeaveTable: (_sent, player) => ({ userId: player.id }),
	SetOptions: (sent, player) => ({ userId: player.id, options: tableOptions(sent.options) }),
	VacateTable: (_sent, _player, seated) => onlySeated(seated),
	CleanTable: (_sent, _player, seated) => onlySeated(seated)
} satisfies Record<PlayerTableCommand, (sent: any, player: Player, seated: boolean) => object | string>;

/** The side `userId` plays in the current game, if they play in it. */
const sideOf = (state: Axis.State, userId: string): 'light' | 'dark' | null =>
	state.players?.light === userId ? 'light' : state.players?.dark === userId ? 'dark' : null;

/**
 * Everything a client may ask of a room. Who asks comes from the socket (its
 * `hello`), never from the command: a client acts only for its own seat, and
 * only seated players change the table or the game.
 */
export class ActionController {
	/**
	 * A move in the game, as its own command (`Draft`, `CastRune`, `Pull`…),
	 * made for the side the asking player sits on. Only a move's own fields
	 * are read; dealing (`StartGame`) is the server's job.
	 */
	@LogErrors
	public static gameAction(payload: any, socket: Socket) {
		const found = ActionController.room(payload, socket);
		if (!found) return;
		const { dealer, player } = found;
		const wire = parseCommand(payload.command);
		if (!Axis.isMoveCommand(wire?.name)) return fail(socket, `GameError: Unknown AXIS command: ${wire?.name}`);
		const action = Axis.actionOf(wire.name, wire.params);
		if (!action) return fail(socket, `GameError: That ${wire.name} is missing its dice or its square.`);
		const side = sideOf(dealer.gameState, player.id);
		if (!side) return fail(socket, 'GameError: You are not playing in this game.');
		const result = dealer.executeGameCommand(moveCommand(side, action));
		if (result.isFailure) fail(socket, `GameError: ${describe(result.error)}`);
	}

	/**
	 * A change to the table, made as the asking player: sit down, pick a side,
	 * get up, or (seated) set the rules or clear the table. The table records
	 * results itself, so clients can't.
	 */
	@LogErrors
	public static tableAction(payload: any, socket: Socket) {
		const found = ActionController.room(payload, socket);
		if (!found) return;
		const { dealer, player } = found;
		const wire = parseCommand(payload.command);
		const params = ActionController.tableParams(wire, dealer.tableState, player);
		if (typeof params === 'string') return fail(socket, `TableError: ${params}`);
		const result = dealer.executeTableCommand(tableCommand(wire.name as any, params));
		if (result?.isFailure) fail(socket, `TableError: ${describe(result.error)}`);
	}

	/** The params a table command runs with, filled in from the asking player, or why it can't run. */
	private static tableParams(wire: WireCommand, table: Table, player: Player): object | string {
		if (!isPlayerTableCommand(wire?.name)) return `Clients may not send ${wire?.name}.`;
		return TABLE_PARAMS[wire.name](wire.params ?? {}, player, isSeated(table, player.id));
	}

	/** Seats a server bot in the table's empty seat, for a seated player who wants one. */
	@LogErrors
	public static addBot(payload: any, socket: Socket) {
		const found = ActionController.room(payload, socket);
		if (!found) return;
		const { dealer, player } = found;
		const table = dealer.tableState;
		if (!isSeated(table, player.id)) return fail(socket, 'TableError: Sit down before you add a bot.');
		if (table.seats.every(Boolean)) return fail(socket, 'TableError: The table is full.');
		const bot = { id: `bot-${payload.roomID}-${dealer.tableEvents.length}`, name: 'Bot', photoURL: '' };
		// The bot takes the side the player didn't ask for, so the player gets theirs.
		const wanted = table.seats.find(seat => seat?.user.id === player.id)?.sidePreference;
		const result = dealer.executeTableCommand(tableCommand('JoinTable', { table, user: bot }));
		if (result?.isFailure) return fail(socket, `TableError: ${describe(result.error)}`);
		if (wanted === 'light' || wanted === 'dark') {
			const sidePreference = wanted === 'light' ? 'dark' : 'light';
			dealer.executeTableCommand(tableCommand('SelectSide', { table: dealer.tableState, userId: bot.id, sidePreference }));
		}
	}

	/** Deals a new game at the same table (Play again), for a seated player. */
	@LogErrors
	public static restartGame(payload: any, socket: Socket) {
		const found = ActionController.room(payload, socket);
		if (!found) return;
		if (!isSeated(found.dealer.tableState, found.player.id)) return fail(socket, 'GameError: Only a seated player can start a new game.');
		found.dealer.restartGame();
	}

	/** The room a payload names and the player asking, or null (having told the client why). */
	private static room(payload: any, socket: Socket): { dealer: RoomDealer; player: Player } | null {
		const player = playerOf(socket);
		if (!player) {
			fail(socket, 'Say hello first.');
			return null;
		}
		const dealer = GameServer.getInstance().dealerMap.get(payload?.roomID);
		if (!dealer) {
			fail(socket, `No table with the code ${payload?.roomID}.`);
			return null;
		}
		return { dealer, player };
	}

	public static readonly handlers = [
		{ name: 'gameAction', fn: ActionController.gameAction },
		{ name: 'tableAction', fn: ActionController.tableAction },
		{ name: 'addBot', fn: ActionController.addBot },
		{ name: 'restartGame', fn: ActionController.restartGame }
	];

	public static addActionListeners(socket: Socket): void {
		ActionController.handlers.forEach(handler => {
			socket.on(handler.name, (payload: any) => handler.fn(payload, socket));
		});
	}
}

function fail(socket: Socket, message: string): void {
	socket.emit('ServerError', message);
}

/** Error text for clients: an Error's message, an AppError's reason, or the value itself. */
function describe(error: any): string {
	return error?.message ?? error?.reason ?? String(error);
}
