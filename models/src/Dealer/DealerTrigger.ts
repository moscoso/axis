import { clientTableCommand } from '../Table';
import { TableEventType } from '../Table/TableEvent/TableEvent';
import type { AnyDealer } from './Dealer';

type ConditionFn = (dealer: AnyDealer, eventType: string) => boolean;
type DealerFn    = (dealer: AnyDealer, eventType: string) => void;

/** Represents an automatic command trigger for the {@link Dealer}. */
export type DealerTrigger = {
	/** Event types that activate this trigger (table events, or the hosted game's), or `'*'` for all events. */
	on:            (TableEventType | string)[] | '*';
	/** Table command to execute when triggered — table state is auto-injected. */
	tableCommand?: string;
	/** Optional condition — trigger only fires if this returns true. */
	if?:           ConditionFn;
	/** Optional side-effect to run on the dealer before any command. Use for cross-domain triggers or commands requiring extra params. */
	effect?:       DealerFn;
};

/** Lifecycle rules shared by every game: each game supplies the specifics through its {@link GameModule}. */
export const DEALER_TRIGGERS: DealerTrigger[] = [
	/**
	 * Start (or restart) the game whenever a player joins or leaves
	 * and the table is ready with no game already in progress.
	 */
	{
		on:     ['Player Joined', 'Player Left'],
		if:     dealer => dealer.tableState.status === 'ready' && dealer.module.isIdle(dealer.gameState),
		effect: dealer => dealer.startGame(),
	},

	/**
	 * Reset the game when the table is cleaned so the next session starts fresh.
	 * resetGame broadcasts the reset, so "New Game" actually returns clients to
	 * the lobby instead of leaving them stuck on the game-over view.
	 */
	{
		on:     ['Table Cleaned'],
		effect: dealer => dealer.resetGame(),
	},

	/** Record the result when the hosted game says it has ended. */
	{
		on:     '*',
		if:     (dealer, type) => dealer.module.endEvents.includes(type) && dealer.module.result(dealer.gameState) !== null,
		effect: dealer => {
			const result = dealer.module.result(dealer.gameState);
			if (result) dealer.executeTableCommand(clientTableCommand('RecordGame', { result }));
		},
	},
];
