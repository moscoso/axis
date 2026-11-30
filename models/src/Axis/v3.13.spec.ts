import { expect } from 'chai';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { GameEvent } from './events';
import { tierDown, tierUp } from './moves';
import { applyAction, createGame } from './rules';
import { PRESETS, State, Tier, TIERS } from './types';

/**
 * v3.13, Four Tiers, the default rules: v3.12 with Rune, Spar, Core and Atom
 * and no cracks. The examples (examples.spec.ts) show each rule on a board;
 * this suite checks the preset and whole games.
 */

/** A bot-versus-bot game from `seed`, with every event it fired. */
function play(seed: number): { s: State; events: GameEvent[] } {
	const random = mulberry32(seed);
	let s = createGame(seed);
	const events: GameEvent[] = [...s.lastEvents];
	for (let moves = 0; s.phase !== 'game-over' && moves < 400; moves++) {
		s = applyAction(s, chooseBotAction(s, random));
		events.push(...s.lastEvents);
	}
	return { s, events };
}

describe('AXIS v3.13: Four Tiers', () => {
	it('is the default: v3.12 with four tiers, no cracks, and × rays to their own tier', () => {
		expect(createGame(1).options).to.deep.equal(PRESETS['v3.13']);
		expect(PRESETS['v3.13']).to.include({ tiers: 4, cracks: false, dieAttack: 'break', pulseReach: 'equal', plusReach: 'any' });
		expect({ ...PRESETS['v3.13'], tiers: 3, cracks: true, dieAttack: 'crack', pulseReach: 'any' }).to.deep.equal(PRESETS['v3.12']);
	});

	it('climbs Rune, Spar, Core, Atom, and falls back the same way (three tiers skip the Core)', () => {
		const four = PRESETS['v3.13'];
		const three = PRESETS['v3.12'];
		const climb = (o: typeof four, from: Tier | null): Tier[] => (from ? [from, ...climb(o, tierUp(o, from))] : []);
		expect(climb(four, 'rune')).to.deep.equal(TIERS);
		expect(climb(three, 'rune')).to.deep.equal(['rune', 'gem', 'atom']);
		expect(tierDown(four, 'atom')).to.equal('core');
		expect(tierDown(three, 'atom')).to.equal('gem');
		expect(tierDown(four, 'rune')).to.equal(null);
	});

	it('plays whole games with no crack and no heal, and Cores along the way', () => {
		let cores = 0;
		for (let seed = 1; seed <= 6; seed++) {
			const { s, events } = play(seed);
			expect(s.phase, `seed ${seed}`).to.equal('game-over');
			expect(events.some(e => e.type === 'Piece Cracked' || e.type === 'Piece Healed'), `seed ${seed}`).to.equal(false);
			expect(s.board.flat().some(c => c.piece?.cracked), `seed ${seed}`).to.equal(false);
			cores += events.filter(e => e.type === 'Piece Evolved' && e.payload.to === 'core').length;
		}
		expect(cores).to.be.greaterThan(0);
	});
});
