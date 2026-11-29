import { Aggregate, AppEvent, Command } from '@moscoso/models';
import { TableCommand, TableCommandFactory, TableCommandResult, TableEvent, INIT_TABLE_STATE, tableReducer } from '../Table';
import { Table } from '../Table/Table';
import { DealerEmitter, DealerEvents, newDealerEmitter, RoomBroadcaster } from './DealerEmitter';
import { DEALER_TRIGGERS } from './DealerTrigger';
import { Arbiter } from './Arbiter';

/**
 * The {@link Dealer} orchestrates a room's {@link Table} and the game played at
 * it. It executes commands, applies events, fires automatic triggers, and
 * broadcasts updates. It knows no rules: it consults the game's
 * {@link Arbiter} (AXIS's is `AXIS_ARBITER`, in AxisArbiter.ts).
 *
 * @typeParam S the game's state
 * @typeParam E the game's events
 * @typeParam C the game's commands
 */
export class Dealer<S, E extends AppEvent<string, any>, C extends Command<any, any>> {
	private table = new Aggregate('_table', INIT_TABLE_STATE, tableReducer);
	private game: Aggregate<E, S>;
	private eventEmitter = newDealerEmitter<S, E, C>();

	constructor(
		private roomId: string,
		private broadcaster: RoomBroadcaster | undefined,
		readonly arbiter: Arbiter<S, E, C>
	) {
		this.game = new Aggregate('_game', arbiter.initState, arbiter.reducer);
		this.setupBroadcaster();
	}

	// ─── Table ───────────────────────────────────────────────────────────────────

	/** Current table state */
	public get tableState(): Table { return this.table.state; }

	/** Full event history for the current table session */
	public get tableEvents(): readonly TableEvent[] { return this.table.events; }

	/**
	 * Executes a {@link TableCommand}.
	 * Injects the current table state, applies resulting events, and runs any follow-up commands.
	 */
	public executeTableCommand(command: TableCommand<any>): TableCommandResult {
		command.params.table = this.tableState;

		const result = this.table.executeCommand(command);

		if (result.isSuccess) {
			const { commands, events } = result.value;
			commands.forEach(c => this.executeTableCommand(c));
			setImmediate(() => {
				this.eventEmitter.emit('TableUpdate', { events, table: this.tableState });
				this.triggerCommands(events);
			});
		} else {
			this.eventEmitter.emit('TableError', { command, error: result.error });
		}

		return result;
	}

	/** Resets the table to its initial state. */
	public resetTable(): void {
		this.table.reset();
	}

	// ─── Game ────────────────────────────────────────────────────────────────────

	/** Current game state */
	public get gameState(): S { return this.game.state; }

	/** Full event history for the current game */
	public get gameEvents(): readonly E[] { return this.game.events; }

	/** The game state as clients may see it (see {@link Arbiter.forClients}). */
	public get clientState(): S { return this.arbiter.forClients(this.gameState); }

	/** The current game's events as clients may see them. */
	public get clientEvents(): E[] { return this.game.events.map(e => this.arbiter.eventForClients(e)); }

	/**
	 * Executes a game command.
	 * Injects the current game state, applies resulting events, and runs any follow-up commands.
	 */
	public executeGameCommand(command: C): ReturnType<C['execute']> {
		this.arbiter.prepare(command, this.gameState);

		const result = this.game.executeCommand(command as any);

		if (result.isSuccess) {
			const { commands, events } = result.value;
			(commands as C[]).forEach(c => this.executeGameCommand(c));
			setImmediate(() => {
				this.eventEmitter.emit('GameUpdate', { events, game: this.gameState });
				this.triggerCommands(events);
			});
		} else {
			this.eventEmitter.emit('GameError', { command, error: result.error });
		}

		return result as ReturnType<C['execute']>;
	}

	/** Deals a new game for the seated table. No-op unless both seats are filled. */
	public startGame(): void {
		const { seats } = this.tableState;
		if (!seats[0] || !seats[1]) return;
		this.executeGameCommand(this.arbiter.start(this.tableState));
	}

	/**
	 * Reset the game aggregate to its initial state (the lobby) and push the
	 * fresh state to the room. The broadcast matters when nothing follows to
	 * carry the update — e.g. "New Game" / Table Cleaned — otherwise clients
	 * never learn the reset and stay stuck on the game-over screen. (Play Again
	 * follows this with a new game, whose own broadcast lands it.)
	 */
	public resetGame(): void {
		this.game.reset();
		this.broadcaster?.to(this.roomId).emit('DeltaUpdate', {
			game: this.clientState,
			table: this.tableState,
			kind: this.arbiter.kind,
		});
	}

	/**
	 * "Play Again" — reset the game aggregate and immediately deal a new
	 * game against the still-seated table. No-op if the table isn't full.
	 */
	public restartGame(): void {
		this.resetGame();
		this.startGame();
	}

	// ─── Shared ──────────────────────────────────────────────────────────────────

	/** The typed event emitter */
	public get emitter(): DealerEmitter<S, E, C> { return this.eventEmitter; }

	/**
	 * Checks each event against {@link DEALER_TRIGGERS} and fires any matching commands automatically.
	 * Accepts both table and game events.
	 */
	private triggerCommands(events: readonly AppEvent<string, any>[]): void {
		events.forEach(event => {
			DEALER_TRIGGERS.forEach(trigger => {
				const type = event.type ?? '';
				const matches = trigger.on === '*' || trigger.on.includes(type);
				const passes  = !trigger.if || trigger.if(this, type);
				if (!matches || !passes) return;

				trigger.effect?.(this, type);

				if (trigger.tableCommand) {
					const commandClass = TableCommandFactory.getType(trigger.tableCommand);
					if (commandClass) {
						this.executeTableCommand(TableCommandFactory.get(commandClass, { table: this.tableState }));
					}
				}
			});
		});
	}

	private setupBroadcaster(): void {
		const handlers: [keyof DealerEvents<S, E, C>, (payload: any) => void][] = [
			// Clients get what the Arbiter lets them see; the emitter's own listeners (bots) get it all.
			['GameUpdate',  ({ events, game }) => this.broadcast('GameUpdate', {
				events: events.map((e: E) => this.arbiter.eventForClients(e)),
				game:   this.arbiter.forClients(game),
			})],
			['TableUpdate', payload => this.broadcast('TableUpdate', payload)],
			['GameError',   payload => console.warn('GameError',  payload)],
			['TableError',  payload => console.warn('TableError', payload)],
		];
		handlers.forEach(([event, handler]) => this.eventEmitter.on(event, handler));
	}

	private broadcast(event: keyof DealerEvents<S, E, C>, payload: any): void {
		this.broadcaster?.to(this.roomId).emit(event, payload);
	}
}

/** A Dealer of any game, for code that only touches the table and lifecycle. */
export type AnyDealer = Dealer<any, any, any>;
