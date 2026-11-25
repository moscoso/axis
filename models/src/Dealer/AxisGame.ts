import { clientGameCommand, GameCommand, GameEvent, gameReducer, INIT_GAME_STATE } from '../Game';
import { Game } from '../Game/Game';
import { GameModule } from './GameModule';

/** The v18 AXIS game (dice & chains): the Dealer's default game. */
export const AXIS_GAME: GameModule<Game, GameEvent, GameCommand<any>> = {
	kind: 'axis',
	initState: INIT_GAME_STATE,
	reducer: gameReducer,
	prepare: (command, state) => {
		command.params.game = state;
	},
	isIdle: state => state.phase === 'setup',
	start: table => clientGameCommand('StartGame', { table }),
	endEvents: ['Game Ended'],
	result: state =>
		state.playerIds
			? { lightId: state.playerIds.light, darkId: state.playerIds.dark, winner: state.winner, reason: state.winReason }
			: null,
};
