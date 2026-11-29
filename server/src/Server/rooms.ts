import { AXIS_ARBITER, AXIS_TABLE } from 'axis-models';

/** The games a room can host, by the name clients use: each game's rules (its Arbiter) and its table. */
export const GAME_KINDS = {
	axis: { arbiter: AXIS_ARBITER, table: AXIS_TABLE }
} as const;

export type GameKind = keyof typeof GAME_KINDS;

export const isGameKind = (kind: unknown): kind is GameKind => typeof kind === 'string' && kind in GAME_KINDS;
