import { Action, Position } from './types';

/** A field a move carries: one die, a pair or more of dice, or the square it targets. */
type MoveField = 'dieId' | 'dieIds' | 'target' | 'to';

interface MoveSpec {
	/** The engine action the move makes. */
	readonly action: Action['type'];
	/** The fields it carries, besides its name. */
	readonly fields: readonly MoveField[];
	/** How many dice a move with `dieIds` takes, at least and at most. */
	readonly dice?: readonly [number, number];
}

/**
 * The moves players make, one command each: the one list the rest derives
 * from (the names on the wire, reading moves back, the server's commands and
 * which commands players may send). A move travels as
 * `{ name: 'Seed', params: { dieId, target } }`. The commands themselves
 * (Game/AxisArbiter.ts) run on the server; clients use this file, which
 * needs nothing but the engine's types.
 */
export const MOVES = {
	Pick: { action: 'pick', fields: ['dieId'] },
	Seed: { action: 'seed', fields: ['dieId', 'target'] },
	SeedSpar: { action: 'seed-spar', fields: ['dieIds', 'target'], dice: [2, 2] },
	WarpSquare: { action: 'warp-square', fields: ['dieId', 'target'] },
	Grow: { action: 'grow', fields: ['dieId', 'target'] },
	Hack: { action: 'hack', fields: ['dieId', 'target'] },
	Warp: { action: 'warp', fields: ['dieId', 'target', 'to'] },
	Swap: { action: 'swap', fields: ['dieId', 'target', 'to'] },
	Nuke: { action: 'nuke', fields: ['dieIds', 'target'], dice: [2, 2] },
	Storm: { action: 'storm', fields: ['dieIds', 'target'], dice: [2, 2] },
	Pull: { action: 'pull', fields: ['dieIds'], dice: [1, 2] },
} as const satisfies Record<string, MoveSpec>;

export type MoveCommandName = keyof typeof MOVES;

// Every kind of action has its command: the compiler names any that doesn't.
type WithoutCommand = Exclude<Action['type'], (typeof MOVES)[MoveCommandName]['action']>;
const everyActionHasACommand: [WithoutCommand] extends [never] ? true : WithoutCommand = true;
void everyActionHasACommand;

/** A move's params: its action without the `type`, which the command's name already says. */
export type MoveParams<T extends Action['type'] = Action['type']> = Omit<Extract<Action, { type: T }>, 'type'>;

/** The params of the move command called `N`. */
export type MoveParamsOf<N extends MoveCommandName> = MoveParams<(typeof MOVES)[N]['action']>;

/** A move as it travels. */
export interface MoveCommandData {
	name: MoveCommandName;
	params: MoveParams;
}

/** The command that makes each kind of action. */
const COMMAND_OF = Object.fromEntries(Object.entries(MOVES).map(([name, move]) => [move.action, name])) as Record<Action['type'], MoveCommandName>;

/** The command that makes `action`, as it travels. */
export function commandFor(action: Action): MoveCommandData {
	const { type, ...params } = action;
	return { name: COMMAND_OF[type], params };
}

/** Whether `name` is a move: the commands players may send. */
export const isMoveCommand = (name: unknown): name is MoveCommandName => typeof name === 'string' && Object.hasOwn(MOVES, name);

const isPosition = (v: unknown): v is Position =>
	!!v && typeof v === 'object' && Number.isInteger((v as Position).row) && Number.isInteger((v as Position).col);

/** How each field is read from what was sent: its value, or null when it doesn't fit. */
const READ: Record<MoveField, (value: unknown, move: MoveSpec) => unknown> = {
	dieId: v => (Number.isInteger(v) ? v : null),
	target: v => (isPosition(v) ? { row: v.row, col: v.col } : null),
	to: v => (isPosition(v) ? { row: v.row, col: v.col } : null),
	dieIds: (v, move) => {
		const [least, most] = move.dice ?? [1, 2];
		const fits = Array.isArray(v) && v.length >= least && v.length <= most && v.every(d => Number.isInteger(d));
		return fits ? [...v] : null;
	},
};

/**
 * The action a move command makes, from its name and params as received (over
 * the wire, say): only the fields its move carries, with the right types.
 * Null for a name that isn't a move or params that don't fit; whether the move
 * is legal is the engine's to say.
 */
export function actionOf(name: unknown, params: unknown): Action | null {
	if (!isMoveCommand(name) || !params || typeof params !== 'object') return null;
	const move: MoveSpec = MOVES[name];
	const sent = params as Record<string, unknown>;
	const action: Record<string, unknown> = { type: move.action };
	for (const field of move.fields) {
		const value = READ[field](sent[field], move);
		if (value === null) return null;
		action[field] = value;
	}
	return action as Action;
}
