import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { inBounds } from './board';
import { MeridianEvent, MeridianEventPayload, MeridianEventType } from './events';
import { applyEvent } from './evolve';
import { Cell, Die, Face, Position, State } from './types';

/**
 * The engine's shared plumbing: emitting events and small helpers used by both
 * the rules (`rules.ts`) and the v3.5 Crystal rules (`crystals.ts`).
 */

export const opponent = (p: PlayerSide): PlayerSide => (p === 'light' ? 'dark' : 'light');

/** +1 for Light, −1 for Dark: the direction a side pushes the Rift. */
export const riftSign = (p: PlayerSide): number => (p === 'light' ? 1 : -1);

export const sideName = (p: PlayerSide): string => (p === 'light' ? 'Light' : 'Dark');
export const faceName = (f: Face): string => f.charAt(0).toUpperCase() + f.slice(1);

/** Board coordinate as players read it: columns A–D, rows 1–4. */
export const coordName = (p: Position): string => `${'ABCD'.charAt(p.col)}${p.row + 1}`;

export const cellAt = (state: State, p: Position): Cell | undefined =>
	inBounds(p) ? state.board[p.row][p.col] : undefined;

export const heldDice = (state: State, player: PlayerSide): Die[] =>
	state.dice.filter(d => d.owner === player && !d.used);

export const dieById = (s: State, id: number): Die => s.dice.find(d => d.id === id)!;

/** `count` uniform draws in [0, 1) from the game's seeded stream, starting at `cursor`. */
export function draws(seed: number, cursor: number, count: number): number[] {
	const rng = mulberry32(seed);
	for (let i = 0; i < cursor; i++) rng();
	return Array.from({ length: count }, () => rng());
}

/** Records an event and applies it: the only way the engine changes `s`. */
export function emit<T extends MeridianEventType>(s: State, type: T, payload: MeridianEventPayload<T>): void {
	const event = { type, payload } as MeridianEvent;
	s.lastEvents.push(event);
	applyEvent(s, event);
}
