import { AXIS_GAME, Meridian } from 'axis-models';

/** The games a room can host, by the name clients use. */
export const GAME_KINDS = {
	axis: AXIS_GAME,
	meridian: Meridian.MERIDIAN_GAME
} as const;

export type GameKind = keyof typeof GAME_KINDS;

export const isGameKind = (kind: unknown): kind is GameKind => typeof kind === 'string' && kind in GAME_KINDS;
