import { AXIS_ARBITER } from 'axis-models';

/** The games a room can host, by the name clients use. */
export const GAME_KINDS = {
	axis: AXIS_ARBITER
} as const;

export type GameKind = keyof typeof GAME_KINDS;

export const isGameKind = (kind: unknown): kind is GameKind => typeof kind === 'string' && kind in GAME_KINDS;
