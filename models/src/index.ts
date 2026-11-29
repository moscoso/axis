export * from './Table';
export * from './Game';
export * from './Player';
export * from './Utility';

/**
 * The Dealer is shared by every game (from `@moscoso/models`); re-exported so
 * the server can host AXIS from this package alone. AXIS's side of it is the
 * game's Arbiter, `AXIS_ARBITER` (Game/AxisArbiter.ts, with the commands),
 * and its table's host, `AXIS_TABLE` (Table/AxisTable.ts).
 */
export { Dealer } from '@moscoso/models';
export type { AnyDealer } from '@moscoso/models';

/**
 * AXIS: the rules engine, its events, and the move commands' names. It
 * imports no server code, so the PWA can take it whole.
 */
export * as Axis from './Axis';
export type { Position } from './Axis/types';
