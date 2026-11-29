import { UserID } from '@moscoso/models';
import { PlayerSide } from '../Player/Player';

/** A finished AXIS game's result, as the table records it. `reason` is the game's own win-reason name. */
export interface GameResult {
	lightId: UserID;
	darkId: UserID;
	winner: PlayerSide | 'draw' | null;
	reason: string | null;
}
