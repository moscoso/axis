import { expect } from 'chai';
import { resolveSides } from './resolveSides';

describe('resolveSides', () => {
	const heads = () => 0.1;
	const tails = () => 0.9;

	it('gives both players their sides when they pick opposite ones', () => {
		expect(resolveSides('a', 'light', 'b', 'dark', tails)).to.deep.equal({ lightPlayer: 'a', darkPlayer: 'b' });
		expect(resolveSides('a', 'dark', 'b', 'light', heads)).to.deep.equal({ lightPlayer: 'b', darkPlayer: 'a' });
	});

	it('gives the only player who picked a side that side', () => {
		expect(resolveSides('a', 'dark', 'b', null, heads)).to.deep.equal({ lightPlayer: 'b', darkPlayer: 'a' });
		expect(resolveSides('a', 'random', 'b', 'light', tails)).to.deep.equal({ lightPlayer: 'b', darkPlayer: 'a' });
	});

	it('flips a coin when both pick the same side or neither picks', () => {
		expect(resolveSides('a', 'light', 'b', 'light', heads)).to.deep.equal({ lightPlayer: 'a', darkPlayer: 'b' });
		expect(resolveSides('a', 'light', 'b', 'light', tails)).to.deep.equal({ lightPlayer: 'b', darkPlayer: 'a' });
		expect(resolveSides('a', null, 'b', 'random', tails)).to.deep.equal({ lightPlayer: 'b', darkPlayer: 'a' });
	});
});
