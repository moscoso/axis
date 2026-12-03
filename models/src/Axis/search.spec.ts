import { expect } from 'chai';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { applyAction, createGame, legalActions, validateAction } from './rules';
import { chooseSearchAction } from './search';
import { DEFAULT_OPTIONS, State } from './types';

/** Every position of a greedy bot game on `seed`. */
function positions(seed: number): State[] {
	const random = mulberry32(seed);
	const out: State[] = [];
	let s = createGame(seed, DEFAULT_OPTIONS);
	while (s.phase !== 'game-over') {
		out.push(s);
		s = applyAction(s, chooseBotAction(s, random));
	}
	return out;
}

describe('The search bot', function () {
	this.timeout(60000);
	const games = [1, 4, 6].map(positions);

	it('makes a legal move at every depth, in the pick and the act', () => {
		const sample = games.flat().filter((_, i) => i % 7 === 0);
		for (const depth of [1, 2, 3, 4]) {
			for (const s of sample) expect(validateAction(s, chooseSearchAction(s, depth, mulberry32(depth))), `depth ${depth}`).to.equal(null);
		}
	});

	it('takes a move that wins at once when there is one', () => {
		let found = 0;
		for (const s of games.flat()) {
			const wins = legalActions(s).filter(a => applyAction(s, a).winner === s.turn);
			if (!wins.length) continue;
			found++;
			for (const depth of [1, 4]) {
				const chosen = applyAction(s, chooseSearchAction(s, depth, mulberry32(depth)));
				expect(chosen.winner, `depth ${depth}`).to.equal(s.turn);
			}
		}
		expect(found).to.be.greaterThan(0);
	});

	it('never sees the next cycle’s dice: the same position with other dice to come gets the same move', () => {
		// The next cycle's dice come from the seed; a different seed changes only them.
		const sample = games.flat().filter((s, i) => s.phase === 'act' && i % 5 === 0);
		expect(sample.length).to.be.greaterThan(10);
		for (const s of sample) {
			const other = { ...s, rngSeed: s.rngSeed + 9973 };
			const a = chooseSearchAction(s, 4, mulberry32(1));
			const b = chooseSearchAction(other, 4, mulberry32(1));
			expect(b).to.deep.equal(a);
		}
	});
});
