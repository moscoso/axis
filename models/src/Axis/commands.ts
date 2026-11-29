import { Action, Position } from './types';

/**
 * The move commands, one per kind of action: what a player sends to make a
 * move, as `{ name, params }` (`{ name: 'CastRune', params: { dieId, target } }`).
 * This file names them and converts between them and the engine's actions;
 * the commands themselves (online.ts) run on the server. Clients use this
 * one, which needs nothing but the engine's types.
 */
export const MOVE_COMMANDS = {
	'draft': 'Draft',
	'cast-rune': 'CastRune',
	'cast-gem': 'CastGem',
	'evolve': 'Evolve',
	'attack': 'Attack',
	'strike': 'Strike',
	'warp': 'Warp',
	'pull': 'Pull',
} as const satisfies Record<Action['type'], string>;

export type MoveCommandName = (typeof MOVE_COMMANDS)[Action['type']];

/** A move command's params: its action without the `type`, which the command's name already says. */
export type MoveParams<T extends Action['type'] = Action['type']> = Omit<Extract<Action, { type: T }>, 'type'>;

/** A move as it travels. */
export interface MoveCommandData {
	name: MoveCommandName;
	params: MoveParams;
}

/** The command that makes `action`, as it travels. */
export function commandFor(action: Action): MoveCommandData {
	const { type, ...params } = action;
	return { name: MOVE_COMMANDS[type], params };
}

const ACTION_TYPE = Object.fromEntries(Object.entries(MOVE_COMMANDS).map(([type, name]) => [name, type])) as Record<MoveCommandName, Action['type']>;

export const isMoveCommand = (name: unknown): name is MoveCommandName => typeof name === 'string' && Object.hasOwn(ACTION_TYPE, name);

const isPosition = (v: unknown): v is Position =>
	!!v && typeof v === 'object' && Number.isInteger((v as Position).row) && Number.isInteger((v as Position).col);

/**
 * The action a move command makes, from its name and params as received (over
 * the wire, say): only the fields its kind of action has, with the right
 * types. Null for a name that isn't a move or params that don't fit; whether
 * the move is legal is the engine's to say.
 */
export function actionOf(name: unknown, params: unknown): Action | null {
	if (!isMoveCommand(name) || !params || typeof params !== 'object') return null;
	const p = params as Record<string, unknown>;
	const dieId = Number.isInteger(p['dieId']) ? (p['dieId'] as number) : null;
	const target = isPosition(p['target']) ? { row: p['target'].row, col: p['target'].col } : null;
	const dieIds = Array.isArray(p['dieIds']) && p['dieIds'].every(d => Number.isInteger(d)) ? (p['dieIds'] as number[]) : null;
	const type = ACTION_TYPE[name];
	switch (type) {
		case 'draft':
			return dieId === null ? null : { type, dieId };
		case 'cast-gem':
			return dieIds?.length === 2 && target ? { type, dieIds: [dieIds[0], dieIds[1]], target } : null;
		case 'pull':
			if (dieIds?.length === 1) return { type, dieIds: [dieIds[0]] };
			return dieIds?.length === 2 ? { type, dieIds: [dieIds[0], dieIds[1]] } : null;
		default:
			return dieId !== null && target ? ({ type, dieId, target } as Action) : null;
	}
}
