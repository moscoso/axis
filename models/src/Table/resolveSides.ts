import { UserID } from '@moscoso/models';
import { SidePreference } from './Table';

const isSide = (pref: SidePreference | null): pref is 'light' | 'dark' => pref === 'light' || pref === 'dark';

/**
 * Assigns sides from two seats' preferences, for any game dealt at a table.
 *
 * - One player picks 'light' and the other 'dark' → both get their choice.
 * - Only one player picks a side (the other picks 'random' or nothing) → they get it.
 * - Both pick the same side, or neither picks one → a coin flip.
 */
export function resolveSides(
	idA: UserID, prefA: SidePreference | null,
	idB: UserID, prefB: SidePreference | null,
	random: () => number = Math.random,
): { lightPlayer: UserID; darkPlayer: UserID } {
	const aLight = { lightPlayer: idA, darkPlayer: idB };
	const bLight = { lightPlayer: idB, darkPlayer: idA };
	if (isSide(prefA) && prefA !== prefB) return prefA === 'light' ? aLight : bLight;
	if (isSide(prefB) && prefB !== prefA) return prefB === 'light' ? bLight : aLight;
	return random() < 0.5 ? aLight : bLight;
}
