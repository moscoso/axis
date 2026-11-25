import { expect } from 'chai';
import { Dealer } from '../Dealer/Dealer';
import { clientTableCommand } from '../Table';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { replay } from './evolve';
import { MERIDIAN_GAME, MeridianAct, MeridianActParams, meridianCommand, toEngineEvent } from './online';
import { applyAction } from './rules';
import { Action, State } from './types';

/** Lets the Dealer's deferred broadcasts and triggers run. */
const settle = async () => {
	for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve));
};

/** A table where Ana wants Light and Bo wants Dark; filling it deals the game. */
async function seat<D extends Dealer<any, any, any>>(dealer: D): Promise<D> {
	dealer.executeTableCommand(clientTableCommand('JoinTable', { user: { id: 'ana', name: 'Ana', photoURL: '' } }));
	dealer.executeTableCommand(clientTableCommand('SelectSide', { userId: 'ana', sidePreference: 'light' }));
	dealer.executeTableCommand(clientTableCommand('JoinTable', { user: { id: 'bo', name: 'Bo', photoURL: '' } }));
	dealer.executeTableCommand(clientTableCommand('SelectSide', { userId: 'bo', sidePreference: 'dark' }));
	await settle();
	return dealer;
}

const act = (player: State['turn'], action: Action) =>
	new MeridianAct('MeridianAct', { player, action } as MeridianActParams);

/** The position, without per-action fields the aggregate doesn't keep. */
const position = (s: State) => ({ ...s, lastEvents: [], lastEffects: [] });

describe('Meridian on the Dealer', () => {
	it('deals a game with sides from the seats once both are filled', async () => {
		const dealer = await seat(new Dealer('room', undefined, MERIDIAN_GAME));
		const s = dealer.gameState;
		expect(s.phase).to.equal('draft');
		expect(s.players).to.deep.equal({ light: 'ana', dark: 'bo' });
		expect(dealer.gameEvents.map(e => e.type).slice(0, 4)).to.deep.equal([
			'Game Started',
			'Round Started',
			'Dice Rolled',
			'Turn Started',
		]);
		expect(dealer.gameEvents.map(e => e.eventNumber)).to.deep.equal([0, 1, 2, 3]);
	});

	it('plays a whole game through commands, matching the engine at every step', async () => {
		const dealer = await seat(new Dealer('room', undefined, MERIDIAN_GAME));
		const rng = mulberry32(5);
		for (let i = 0; i < 500 && dealer.gameState.phase !== 'game-over'; i++) {
			const before = dealer.gameState;
			const action = chooseBotAction(before, rng);
			const result = dealer.executeGameCommand(act(before.turn, action));
			expect(result.isSuccess, `step ${i}`).to.equal(true);
			expect(position(dealer.gameState)).to.deep.equal(position(applyAction(before, action)));
		}
		expect(dealer.gameState.phase).to.equal('game-over');
		expect(position(replay(dealer.gameEvents.map(toEngineEvent)))).to.deep.equal(position(dealer.gameState));
	});

	it('rejects out-of-turn and illegal actions without adding events', async () => {
		const dealer = await seat(new Dealer('room', undefined, MERIDIAN_GAME));
		const s = dealer.gameState;
		const count = dealer.gameEvents.length;
		const other = s.turn === 'light' ? 'dark' : 'light';
		expect(dealer.executeGameCommand(act(other, { type: 'draft', dieId: 0 })).isFailure).to.equal(true);
		expect(dealer.executeGameCommand(act(s.turn, { type: 'push', dieId: 0 })).isFailure).to.equal(true);
		expect(dealer.gameEvents.length).to.equal(count);
	});

	it('rebuilds commands from their wire form', async () => {
		const dealer = await seat(new Dealer('room', undefined, MERIDIAN_GAME));
		const s = dealer.gameState;
		const wire = JSON.parse(JSON.stringify({ name: 'MeridianAct', params: { player: s.turn, action: { type: 'draft', dieId: 0 } } }));
		const command = meridianCommand(wire.name, wire.params);
		expect(command).to.be.instanceOf(MeridianAct);
		expect(dealer.executeGameCommand(command).isSuccess).to.equal(true);
	});

	it('records the result at the table when the game ends, and deals again on restart', async () => {
		const dealer = await seat(new Dealer('room', undefined, MERIDIAN_GAME));
		const rng = mulberry32(9);
		while (dealer.gameState.phase !== 'game-over') {
			const s = dealer.gameState;
			dealer.executeGameCommand(act(s.turn, chooseBotAction(s, rng)));
		}
		await settle();
		const recorded = dealer.tableEvents.find(e => e.type === 'Game Recorded');
		expect(recorded?.payload).to.deep.equal({
			lightId: 'ana',
			darkId: 'bo',
			winner: dealer.gameState.winner,
			reason: dealer.gameState.winReason,
		});

		dealer.restartGame();
		expect(dealer.gameState.phase).to.equal('draft');
		expect(dealer.gameState.round).to.equal(1);
	});

	it('still deals the v18 game by default', async () => {
		const dealer = await seat(new Dealer('room'));
		expect(dealer.module.kind).to.equal('axis');
		expect(dealer.gameState.phase).to.not.equal('setup');
		expect(dealer.gameState.playerIds).to.deep.equal({ light: 'ana', dark: 'bo' });
	});
});
