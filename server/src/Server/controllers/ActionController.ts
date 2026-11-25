import { Socket } from 'socket.io';
import { GameServer, RoomDealer } from '../GameServer';
import { gameCommand, Meridian, tableCommand } from 'axis-models';
import { LogErrors } from '../decorator/LogErrors';

/** A command as clients send it: `{ name, params }`, as JSON text or an object. */
type WireCommand = { name: string; params: any };

const parseCommand = (command: unknown): WireCommand =>
	(typeof command === 'string' ? JSON.parse(command) : command) as WireCommand;

/**
 * Rebuilds a client's game command for the game the room hosts, or explains why
 * it can't. Meridian clients may only act (MeridianAct); dealing is the server's
 * job, so a client can never start a game with a seed of its choosing.
 */
function buildGameCommand(dealer: RoomDealer, wire: WireCommand): { command?: any; error?: string } {
	if (dealer.module.kind === 'meridian') {
		if (wire?.name !== 'MeridianAct') return { error: `Unknown Meridian command: ${wire?.name}` };
		const { player, action } = wire.params ?? {};
		if ((player !== 'light' && player !== 'dark') || typeof action?.type !== 'string') {
			return { error: 'MeridianAct needs a player side and an action.' };
		}
		return { command: Meridian.meridianCommand('MeridianAct', { player, action }) };
	}
	return { command: gameCommand(wire.name as any, wire.params) };
}

export class ActionController {
	@LogErrors
	public static gameAction(payload: any, socket: Socket) {
		const server = GameServer.getInstance();
		const dealer = server.dealerMap.get(payload.roomID);
		if (!dealer) {
			socket.emit('ServerError', `Dealer for roomID: ${payload.roomID} not found`);
			return;
		}
		const { command, error } = buildGameCommand(dealer, parseCommand(payload.command));
		if (!command) {
			socket.emit('ServerError', `GameError: ${error}`);
			return;
		}
		const result = dealer.executeGameCommand(command);
		if (result.isFailure) {
			socket.emit('ServerError', `GameError: ${describe(result.error)}`);
		}
	}

	@LogErrors
	public static tableAction(payload: any, socket: Socket) {
		const server = GameServer.getInstance();
		const dealer = server.dealerMap.get(payload.roomID);
		if (!dealer) {
			socket.emit('ServerError', `Dealer for roomID: ${payload.roomID} not found`);
			return;
		}
		const commandJSON = parseCommand(payload.command);
		const command = tableCommand(commandJSON.name as any, commandJSON.params);
		const result = dealer.executeTableCommand(command);
		if (result?.isFailure) {
			socket.emit('ServerError', `TableError: ${describe(result.error)}`);
		}
	}

	public static readonly handlers = [
		{ name: 'gameAction',  fn: ActionController.gameAction  },
		{ name: 'tableAction', fn: ActionController.tableAction }
	];

	public static addActionListeners(socket: Socket): void {
		ActionController.handlers.forEach((handler) => {
			socket.on(handler.name, (payload: any) => handler.fn(payload, socket));
		});
	}
}

/** Error text for clients: an Error's message, an AppError's reason, or the value itself. */
function describe(error: any): string {
	return error?.message ?? error?.reason ?? String(error);
}
