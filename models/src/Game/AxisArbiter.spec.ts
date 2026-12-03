import { expect } from 'chai';
import { Dealer } from '@moscoso/models';
import type { AnyDealer } from '@moscoso/models';
import { AXIS_TABLE, clientTableCommand } from '../Table';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from '../Axis/bot';
import { actionOf, commandFor, MOVES } from '../Axis/commands';
import { toEngineEvent } from '../Axis/events';
import { replay } from '../Axis/evolve';
import { applyAction, legalActions } from '../Axis/rules';
import { Action, State } from '../Axis/types';
import { AXIS_ARBITER, GAME_COMMANDS, gameCommand, moveCommand, tableOptions } from './AxisArbiter';

/** Lets the Dealer's deferred broadcasts and triggers run. */
const settle = async () => {
	for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve));
};

/** A table where Ana wants Light and Bo wants Dark; filling it deals the game. */
async function seat<D extends AnyDealer>(dealer: D): Promise<D> {
	dealer.executeTableCommand(clientTableCommand('JoinTable', { user: { id: 'ana', name: 'Ana', photoURL: '' } }));
	dealer.executeTableCommand(clientTableCommand('SelectSide', { userId: 'ana', sidePreference: 'light' }));
	dealer.executeTableCommand(clientTableCommand('JoinTable', { user: { id: 'bo', name: 'Bo', photoURL: '' } }));
	dealer.executeTableCommand(clientTableCommand('SelectSide', { userId: 'bo', sidePreference: 'dark' }));
	await settle();
	return dealer;
}

/** A seated table: the game is dealt, and the lead plays straight off the roll. */
const dealt = () => seat(new Dealer('room', undefined, AXIS_ARBITER, AXIS_TABLE));

const act = (player: State['turn'], action: Action) => moveCommand(player, action);

/** The position, without per-action fields the aggregate doesn't keep. */
const position = (s: State) => ({ ...s, lastEvents: [], lastEffects: [] });

describe('AXIS on the Dealer', () => {
	it('deals a game with sides from the seats once both are filled', async () => {
		const dealer = await dealt();
		const s = dealer.gameState;
		expect(s.phase).to.equal('act');
		expect(s.players).to.deep.equal({ light: 'ana', dark: 'bo' });
		expect(dealer.gameEvents.map(e => e.type).slice(0, 4)).to.deep.equal([
			'Game Started',
			'Cycle Started',
			'Dice Rolled',
			'Turn Started',
		]);
		expect(dealer.gameEvents.map(e => e.eventNumber)).to.deep.equal([0, 1, 2, 3]);
	});

	it('plays a whole game through commands, matching the engine at every step', async () => {
		const dealer = await seat(new Dealer('room', undefined, AXIS_ARBITER, AXIS_TABLE));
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
		const dealer = await seat(new Dealer('room', undefined, AXIS_ARBITER, AXIS_TABLE));
		const s = dealer.gameState;
		const count = dealer.gameEvents.length;
		const other = s.turn === 'light' ? 'dark' : 'light';
		expect(dealer.executeGameCommand(act(other, { type: 'pick', dieId: 0 })).isFailure).to.equal(true);
		expect(dealer.executeGameCommand(act(s.turn, { type: 'pick', dieId: 99 })).isFailure).to.equal(true);
		expect(dealer.gameEvents.length).to.equal(count);
	});

	it('rebuilds commands from their wire form', async () => {
		const dealer = await dealt();
		const s = dealer.gameState;
		// The deal is random: play whatever move comes first (a Pull, when no die can Seed).
		const wire = JSON.parse(JSON.stringify(commandFor(legalActions(s)[0])));
		const command = gameCommand(wire.name, { player: s.turn, ...wire.params });
		expect(command).to.be.instanceOf(GAME_COMMANDS[wire.name as keyof typeof GAME_COMMANDS]);
		expect(dealer.executeGameCommand(command).isSuccess).to.equal(true);
	});

	it('names one command per kind of action, and reads each back from the wire', () => {
		const at = { row: 1, col: 2 };
		const actions: Action[] = [
			{ type: 'pick', dieId: 0 },
			{ type: 'seed', dieId: 1, target: at },
			{ type: 'grow', dieId: 1, target: at },
			{ type: 'nuke', dieIds: [0, 2], target: at },
			{ type: 'pull', dieIds: [3] },
			{ type: 'spin', dieIds: [2], target: at },
			{ type: 'spin', dieIds: [2, 0], target: at },
		];
		expect(new Set(actions.map(a => a.type))).to.have.length(Object.keys(MOVES).length);
		for (const action of actions) {
			const wire = JSON.parse(JSON.stringify(commandFor(action)));
			expect(wire.params).to.not.have.property('type');
			expect(actionOf(wire.name, wire.params), wire.name).to.deep.equal(action);
			expect(moveCommand('light', action).name).to.equal(wire.name);
		}
		expect(commandFor({ type: 'seed', dieId: 1, target: at })).to.deep.equal({ name: 'Seed', params: { dieId: 1, target: at } });
	});

	it('turns away move commands that are not moves or have the wrong fields', () => {
		for (const name of ['Act', 'StartGame', 'toString', 'seed', 'Hack', 42]) expect(actionOf(name, { dieId: 0 }), String(name)).to.equal(null);
		expect(actionOf('Seed', { dieId: 0 })).to.equal(null);
		expect(actionOf('Seed', { dieId: '0', target: { row: 0, col: 0 } })).to.equal(null);
		expect(actionOf('Nuke', { dieIds: [0, 1, 2], target: { row: 0, col: 0 } })).to.equal(null);
		expect(actionOf('Nuke', { dieIds: [0], target: { row: 0, col: 0 } })).to.equal(null);
		expect(actionOf('Pull', { dieIds: [] })).to.equal(null);
		expect(actionOf('Pull', { dieIds: [1, 3] })).to.equal(null);
		// A Pull may name a piece (when Pulls spend pieces), and it must be a square.
		expect(actionOf('Pull', { dieIds: [1], target: { row: 0, col: 2 } })).to.deep.equal({ type: 'pull', dieIds: [1], target: { row: 0, col: 2 } });
		expect(actionOf('Pull', { dieIds: [1], target: 'B2' })).to.equal(null);
		// The moves of earlier drafts are gone.
		for (const name of ['Hack', 'Warp', 'WarpSquare', 'Swap', 'Storm', 'SeedSpar']) expect(actionOf(name, { dieId: 0, dieIds: [0, 1], target: { row: 0, col: 0 }, to: { row: 0, col: 1 } }), name).to.equal(null);
		expect(actionOf('Pick', null)).to.equal(null);
		// Only the action's own fields come through: a sent player or game is dropped.
		expect(actionOf('Grow', { dieId: 1, target: { row: 0, col: 3, x: 1 }, player: 'dark', game: {} })).to.deep.equal({ type: 'grow', dieId: 1, target: { row: 0, col: 3 } });
	});

	it('records the result at the table when the game ends, and deals again on restart', async () => {
		const dealer = await seat(new Dealer('room', undefined, AXIS_ARBITER, AXIS_TABLE));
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

		// A new deal, random again, played straight off the roll.
		dealer.restartGame();
		expect(dealer.gameState.phase).to.equal('act');
		expect(dealer.gameState.cycle).to.equal(1);
	});
	it("shows clients the game without its seed, and deals with the table's rules", async () => {
		const sent: { event: string; payload: any }[] = [];
		const broadcaster = { to: () => ({ emit: (event: string, payload: any) => sent.push({ event, payload }) }) };
		const dealer = new Dealer('room', broadcaster, AXIS_ARBITER, AXIS_TABLE);
		dealer.executeTableCommand(clientTableCommand('JoinTable', { user: { id: 'ana', name: 'Ana', photoURL: '' } }));
		dealer.executeTableCommand(clientTableCommand('SetOptions', { userId: 'ana', options: { forceTarget: 5, nuke: 'atom' } }));
		await seat(dealer);
		const update = sent.find(s => s.event === 'GameUpdate')!.payload;
		expect(update.game.rngSeed).to.equal(0);
		expect(update.events[0].type).to.equal('Game Started');
		expect(update.events[0].payload.seed).to.equal(0);
		expect(dealer.clientEvents[0].payload).to.include({ seed: 0 });
		expect(dealer.clientState.options).to.include({ forceTarget: 5, nuke: 'atom' });
		// The server keeps the seed: the game still rolls from it.
		expect(dealer.gameEvents[0].payload).to.have.property('seed', dealer.gameState.rngSeed);
	});

	it('keeps a table to real options with values of the right type', () => {
		// `conduct` is gone (a Core a ray passes always rises): an old table's is dropped.
		expect(tableOptions({ forceTarget: 6, nuke: 'atom', conduct: 'pass', wrap: 'atoms', bogus: 1, supply: '9', sparSeed: true, pull: 'population', leadRule: 'chaos', orbit: 'pieces' })).to.deep.equal({ forceTarget: 6, nuke: 'atom' });
		expect(tableOptions(null)).to.deep.equal({});
		expect(tableOptions('forceTarget')).to.deep.equal({});
	});
});
