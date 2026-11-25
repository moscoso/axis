import { TableCommand, TableCommandResult, okTableCommand } from '..';
import { Table } from '../../Table';
import { GameRecorded } from '../../TableEvent/TableEvent';
import { GameResult } from '../../../Dealer/GameModule';

export type RecordGameParams = {
	table: Table;
	/** Who played each side, and how the game ended (from the hosted game's module). */
	result: GameResult;
};

/**
 * Records the result of a finished game. Called by the dealer's game-end
 * trigger; that trigger is what guards "is the game actually over?", so this
 * command itself is precondition-free.
 */
export class RecordGame implements TableCommand<RecordGameParams> {
	constructor(public name: string, public params: RecordGameParams) {}

	public execute(): TableCommandResult {
		const { lightId, darkId, winner, reason } = this.params.result;
		return okTableCommand([new GameRecorded({ lightId, darkId, winner, reason })]);
	}
}
