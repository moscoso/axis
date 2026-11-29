import { expect } from 'chai';
import { mulberry32 } from './rng';

describe('rng', () => {
	it('mulberry32 is deterministic for a given seed', () => {
		const a = mulberry32(12345);
		const b = mulberry32(12345);
		expect([a(), a(), a()]).to.deep.equal([b(), b(), b()]);
	});

	it('different seeds diverge', () => {
		expect(mulberry32(1)()).to.not.equal(mulberry32(2)());
	});
});
