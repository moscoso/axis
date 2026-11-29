import type { TableHost } from '@moscoso/models';
import { GameResult } from './GameResult';
import { INIT_TABLE_STATE, Table } from './Table';
import { TableCommand, clientTableCommand } from './TableCommand';
import { TableEvent } from './TableEvent/TableEvent';
import { tableReducer } from './TableReducer/Table.reducer';

/**
 * The AXIS table as the Dealer hosts it (the table side of what the game's
 * Arbiter, `AXIS_ARBITER`, is the game side of): two seats, ready once both
 * are filled; a player sitting down or leaving may deal a game, cleaning the
 * table resets it, and finished games are recorded with who played each side.
 */
export const AXIS_TABLE: TableHost<Table, TableEvent, TableCommand<any>, GameResult> = {
	initState: INIT_TABLE_STATE,
	reducer: tableReducer,
	prepare: (command, table) => {
		command.params.table = table;
	},
	isReady: table => table.status === 'ready',
	startEvents: ['Player Joined', 'Player Left'],
	resetEvents: ['Table Cleaned'],
	record: result => clientTableCommand('RecordGame', { result }),
};
