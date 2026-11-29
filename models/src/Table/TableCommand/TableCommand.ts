import { Command, ConstructorFactory, ConstructorParams } from '@moscoso/models';
import { TableCommandResult, TableCommands } from '.';

export interface TableCommand<P = {}> extends Command<TableCommandResult, P> {}

export type TableCommandType = keyof typeof TableCommands;

export const TableCommandFactory: ConstructorFactory<typeof TableCommands> = new ConstructorFactory(TableCommands);

export const tableCommand = TableCommandFactory.get.bind(TableCommandFactory);

/**
 * Creates a {@link TableCommand} without requiring the `table` param — to be injected by the dealer.
 */
export const clientTableCommand = <T extends keyof typeof TableCommands>(
	type: T,
	params: Omit<ConstructorParams<typeof TableCommands[T]>, 'table'>
): InstanceType<typeof TableCommands[T]> => {
	return tableCommand(type, params as ConstructorParams<typeof TableCommands[T]>);
};

/** The table commands players may send; the server fills in who is asking. */
export const PLAYER_TABLE_COMMANDS = ['JoinTable', 'SelectSide', 'LeaveTable', 'SetOptions', 'VacateTable', 'CleanTable'] as const;

/** The table commands only the server issues: recording a finished game's result. */
export const SERVER_TABLE_COMMANDS = ['RecordGame'] as const;

export type PlayerTableCommand = (typeof PLAYER_TABLE_COMMANDS)[number];

// Every table command is in one group or the other: the compiler names any that isn't.
type Unsorted = Exclude<TableCommandType, PlayerTableCommand | (typeof SERVER_TABLE_COMMANDS)[number]>;
const everyTableCommandIsSorted: [Unsorted] extends [never] ? true : Unsorted = true;
void everyTableCommandIsSorted;

/** Whether players may send the table command called `name`. */
export const isPlayerTableCommand = (name: unknown): name is PlayerTableCommand =>
	typeof name === 'string' && (PLAYER_TABLE_COMMANDS as readonly string[]).includes(name);
