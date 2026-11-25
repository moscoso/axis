import { UserID } from '@moscoso/models';
import { SidePreference } from './Table';

/**
 * Assigns sides from two seats' preferences, for any game dealt at a table.
 *
 * - One player picks 'light' and the other picks 'dark' → respect both choices.
 * - All other combinations (same side, either picks 'random' or null) → random.
 */
export function resolveSides(
	idA: UserID, prefA: SidePreference | null,
	idB: UserID, prefB: SidePreference | null,
): { lightPlayer: UserID; darkPlayer: UserID } {
	if (prefA === 'light' && prefB === 'dark') return { lightPlayer: idA, darkPlayer: idB };
	if (prefA === 'dark'  && prefB === 'light') return { lightPlayer: idB, darkPlayer: idA };

	const flip = Math.random() < 0.5;
	return flip
		? { lightPlayer: idA, darkPlayer: idB }
		: { lightPlayer: idB, darkPlayer: idA };
}
