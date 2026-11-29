import { Dealer, Meridian } from 'axis-models';

/**
 * The id prefix of synthetic bot users: any seated user whose id begins with
 * it is a bot, and plays from the server.
 */
export const BOT_USER_PREFIX = 'bot-';

export const isBotUser = (userId: string | undefined | null): boolean => !!userId && userId.startsWith(BOT_USER_PREFIX);

type MeridianDealer = Dealer<Meridian.State, Meridian.MeridianAppEvent, Meridian.MeridianCommand>;

/**
 * Plays Meridian for any seated bot user (id starting with `bot-`) in one room.
 * Reactive: every update that leaves a bot to move schedules one move after
 * `delayMs`, so humans can follow the bot's turns.
 */
export class MeridianBotRunner {
	private timer: ReturnType<typeof setTimeout> | null = null;
	private disposed = false;

	constructor(
		private readonly dealer: MeridianDealer,
		private readonly delayMs = 600,
		private readonly random: () => number = Math.random
	) {
		dealer.emitter.on('GameUpdate', () => this.schedule());
		dealer.emitter.on('TableUpdate', () => this.schedule());
	}

	public dispose(): void {
		this.disposed = true;
		if (this.timer) clearTimeout(this.timer);
	}

	private schedule(): void {
		if (this.disposed || this.timer) return;
		this.timer = setTimeout(() => {
			this.timer = null;
			this.drive();
		}, this.delayMs);
	}

	private drive(): void {
		if (this.disposed) return;
		const state = this.dealer.gameState;
		if (state.phase !== 'draft' && state.phase !== 'act') return;
		if (!isBotUser(state.players?.[state.turn])) return;

		const action = Meridian.chooseBotAction(state, this.random);
		const result = this.dealer.executeGameCommand(Meridian.meridianCommand('MeridianAct', { player: state.turn, action }));
		if (result.isFailure) console.warn('[MeridianBotRunner] rejected bot move:', result.error);
	}
}
