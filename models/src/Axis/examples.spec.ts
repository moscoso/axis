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
		expect(under('hack-tier', { hackForce: 2 }).holds).to.equal(false);
		expect(under('hack-tier', { chips: true, dieHack: 'chip' }).holds).to.equal(false);
		expect(under('grow-piece', { tiers: 3 }).holds).to.equal(false);
		expect(under('hack-atom', { tiers: 3 }).holds).to.equal(false);
		expect(under('hack-cross', { waveReach: 'equal' }).holds).to.equal(false);
		expect(under('grow-plus', { plusReach: 'lower' }).holds).to.equal(false);
		expect(under('rays-beside', { wrapWaves: false }).holds).to.equal(false);
		expect(under('pull', { pull: 'advantage' }).holds).to.equal(false);
		expect(under('pull', { pullTiers: true }).holds).to.equal(false);
		expect(under('atommate', { atommate: false }).holds).to.equal(false);
		// The ring turns in the standard rules; a still board leaves its pieces where they were.
		expect(under('orbit', { orbit: 'off' }).holds).to.equal(false);
		// With its × rays back (variant L), a Wild's Hack reaches the diagonals.
		expect(under('hack-wild', { wildHack: 'full' }).holds).to.equal(false);
		// With only the pieces turning, the squares keep their elements.
		expect(under('orbit', { orbit: 'pieces' }).holds).to.equal(false);
		expect(under('pull-wild', { wildPull: 'best' }).holds).to.equal(false);
		// A Seed's reach: off the edges (variant B) a corner has three squares around it; contested (variant F) theirs count against; three tiers have no Core.
		expect(under('seed-edges', { wrapWaves: false }).holds).to.equal(false);
		expect(under('seed-tier', { seedCount: 'difference' }).holds).to.equal(false);
		expect(under('seed-tier', { tiers: 3 }).holds).to.equal(false);
		// v3.14's Seed is always a Rune (which waves), whatever stands around it.
		expect(under('seed-tier', { energy: false }).holds).to.equal(false);
		// A move the setup takes away is not legal at all: v3.15 Grows on empty squares instead, and v3.14 Nukes only Atoms.
		expect(under('seed-rune', { seed: false }).after).to.equal(null);
		expect(under('nuke-tier', { energy: false }).after).to.equal(null);
		// Variant C holds Grow, Hack and Pull to once a cycle each: a second Grow is not legal.
		expect(under('twice', { moveLimit: 'each' }).after).to.equal(null);
		// Rules the setup leaves alone still hold.
		expect(under('seed-rune', { conduction: false, hackForce: 2 }).holds).to.equal(true);
		expect(under('seed-atom', { moveLimit: 'each' }).holds).to.equal(true);
	});
});
