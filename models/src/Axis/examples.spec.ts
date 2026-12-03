import { expect } from 'chai';
import { exampleAction, exampleOptions, exampleState, piecesOf, playExample, RULE_EXAMPLES, RULE_TOPICS, ruleText, squareOf } from './examples';
import { applyAction, coordName, validateAction } from './rules';
import { DEFAULT_OPTIONS, Options } from './types';

const example = (id: string) => RULE_EXAMPLES.find(e => e.id === id)!;
const under = (id: string, options: Partial<Options>) => playExample(example(id), { ...DEFAULT_OPTIONS, ...options });

describe('AXIS rule examples', () => {
	it('names squares as players read them', () => {
		expect(squareOf('A1')).to.deep.equal({ row: 3, col: 0 });
		expect(squareOf('D4')).to.deep.equal({ row: 0, col: 3 });
		for (const name of ['A1', 'B3', 'C2', 'D4']) expect(coordName(squareOf(name))).to.equal(name);
	});

	it('has a unique id for each example, and at least one example for each topic', () => {
		const ids = RULE_EXAMPLES.map(e => e.id);
		expect(new Set(ids).size).to.equal(ids.length);
		for (const topic of RULE_TOPICS) expect(RULE_EXAMPLES.some(e => e.topic === topic.id), topic.title).to.equal(true);
	});

	// One test per example, named by its rule: a rule that changes fails here by name.
	for (const e of RULE_EXAMPLES) {
		it(`${e.id}: ${ruleText(e)}`, () => {
			const before = exampleState(e);
			expect(piecesOf(before), 'the position before').to.deep.equal([...e.pieces].sort());
			const action = exampleAction(e);
			expect(validateAction(before, action), 'the move is legal').to.equal(null);

			const after = applyAction(before, action);
			expect(piecesOf(after), 'the pieces after').to.deep.equal([...e.after.pieces].sort());
			expect(after.force, 'the Force after').to.equal(e.after.force ?? 0);
			expect(after.broken.light, 'the steps broken off Light\'s side').to.equal(e.after.broken ?? 0);
			expect(after.winner, 'the winner').to.equal(e.after.winner ?? null);
			expect(after.winReason, 'the way it was won').to.equal(e.after.reason ?? null);
			for (const [square, element] of e.after.elements ?? []) expect(after.board[squareOf(square).row][squareOf(square).col].element, square).to.equal(element);
			// A move that does not end the game hands the turn to Dark in the same cycle (or, ending the cycle, starts the next).
			if (!e.after.winner) expect([after.phase === 'act', after.cycle]).to.deep.equal(e.endsCycle ? [false, 2] : [true, 1]);
			expect(playExample(e).holds).to.equal(true);
		});
	}

	it('fills the numbers in each rule from the options', () => {
		for (const e of RULE_EXAMPLES) {
			const text = ruleText(e);
			expect(text, e.id).to.not.match(/[{}]/);
			const options = exampleOptions(e) as unknown as Record<string, unknown>;
			for (const [, key] of e.rule.matchAll(/\{(\w+)\}/g)) expect(text, e.id).to.include(String(options[key]));
		}
	});

	it('tells when another setup changes a rule: the example no longer holds there', () => {
		// Off the edges (variant C) a ray runs off the board, and a corner has three squares around it.
		expect(under('rays-beside', { wrap: 'none' }).holds).to.equal(false);
		expect(under('seed-edges', { wrap: 'none' }).holds).to.equal(false);
		// With only an Atom's waves wrapping (variant B), a Spar's + ray stops at the edge; a Seed still counts across it.
		expect(under('rays-beside', { wrap: 'atoms' }).holds).to.equal(false);
		expect(under('seed-edges', { wrap: 'atoms' }).holds).to.equal(true);
		// The ring turns in the standard rules; a still board (variant D) leaves its pieces where they were.
		expect(under('orbit', { orbit: 'off' }).holds).to.equal(false);
		// Forcebreak at 9 (variant G): 8 is a step short.
		expect(under('forcebreak', { forceTarget: 9 }).holds).to.equal(false);
		// Rules the setup leaves alone still hold.
		expect(under('grow-nova', { wrap: 'none' }).holds).to.equal(true);
		expect(under('seed-rune', { layout: 'quadrants', leadRule: 'force', cycleCap: 12 }).holds).to.equal(true);
		expect(under('nuke-atom', { orbit: 'off' }).holds).to.equal(true);
	});
});
