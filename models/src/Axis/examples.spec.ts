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
			// A move that does not end the game hands the turn to Dark in the same cycle.
			if (!e.after.winner) expect([after.phase, after.cycle, after.turn]).to.deep.equal(['act', 1, 'dark']);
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
		expect(under('pulse-conduction', { conduction: false }).holds).to.equal(false);
		expect(under('attack-tier', { attackForce: 2 }).holds).to.equal(false);
		expect(under('attack-tier', { cracks: true, dieAttack: 'crack' }).holds).to.equal(false);
		expect(under('evolve-spar', { tiers: 3 }).holds).to.equal(false);
		expect(under('attack-atom', { tiers: 3 }).holds).to.equal(false);
		expect(under('pulse-rune-cross', { pulseReach: 'lower' }).holds).to.equal(false);
		expect(under('pulse-cross', { pulseReach: 'any' }).holds).to.equal(false);
		expect(under('pulse-plus-cast', { plusReach: 'lower' }).holds).to.equal(false);
		expect(under('pull', { pull: 'population' }).holds).to.equal(false);
		expect(under('atommate', { atommate: false }).holds).to.equal(false);
		// A move the setup takes away is not legal at all.
		expect(under('nuke-alone', { nuke: false }).after).to.equal(null);
		expect(under('nuke-formation', { nukeStrength: 'flat' }).holds).to.equal(false);
		expect(under('nuke-formation', { nukeCracks: true }).holds).to.equal(false);
		expect(under('nuke-alone', { nukeDice: 'single' }).after).to.equal(null);
		expect(under('nuke-alone', { nukeWild: false }).after).to.equal(null);
		expect(under('atom-pulse', { atomPulse: false }).after).to.equal(null);
		expect(under('pull-wild', { wildPull: 'best' }).holds).to.equal(false);
		expect(under('nuke-blast', { nukeBlast: false }).holds).to.equal(false);
		expect(under('pulse-wrap', { wrapPulses: false }).holds).to.equal(false);
		// Rules the setup leaves alone still hold.
		expect(under('cast-rune', { conduction: false, attackForce: 2, warpForce: 0 }).holds).to.equal(true);
	});
});
