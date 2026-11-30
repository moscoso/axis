import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { GameEventOf, GameEventType } from './events';
import { evolve, replay } from './evolve';
import { logOf } from './log';
import { applyAction, actOrder, createGame, legalActions, validateAction } from './rules';
import { Action, Element, Face, Options, Position, PRESETS, State, Tier, VARIANTS } from './types';

/**
 * v3.12, the default rules: v3.11 with the Nuke instead of Warp, and
 * Forcebreak at 9. Squares go by their internal test names, as in the other
 * suites: "B2" is { row: 1, col: 1 }, rows from the top.
 */
const at = (name: string): Position => ({ row: Number(name[1]) - 1, col: 'ABCD'.indexOf(name[0]) });

type Piece = [string, PlayerSide, Tier, 'cracked'?];
type DieSpec = { face: Face; owner: PlayerSide; used?: boolean };

/** Fire A1 B1 A2 B2 · Water C1 D1 C2 D2 · Air A3 B3 A4 B4 · Earth C3 D3 C4 D4. */
const MAP: Element[][] = [
	['fire', 'fire', 'water', 'water'],
	['fire', 'fire', 'water', 'water'],
	['air', 'air', 'earth', 'earth'],
	['air', 'air', 'earth', 'earth'],
];
const SPENT: DieSpec = { face: 'fire', owner: 'dark', used: true };

const only = <T extends GameEventType>(s: State, type: T) => s.lastEvents.filter((e): e is GameEventOf<T> => e.type === type).map(e => e.payload);
const types = (s: State) => s.lastEvents.map(e => e.type);

/**
 * Light to act with dice 0 and 2 on the fixed map, cycle 1; every other die
 * is spent, so the cycle ends after a Nuke. The Nuke is the doubles Nuke
 * these tests were written for (it cracks what it drains) unless the options
 * say otherwise; v3.12's default (one die, nothing cracked) has its own.
 */
const lightTwo = (a: Face, b: Face, pieces: Piece[] = [], options: Partial<Options> = {}, force = 0): State => {
	const s = createGame(1, { startAtoms: 'none', firstLead: 'light', nukeDice: 'doubles', nukeCracks: true, nukeWild: false, ...options });
	for (const cell of s.board.flat()) Object.assign(cell, { element: MAP[cell.position.row][cell.position.col], piece: null });
	s.phase = 'act';
	s.lead = 'light';
	s.cycle = 1;
	s.step = 0;
	s.turn = actOrder(s)[0];
	const dice: DieSpec[] = [{ face: a, owner: 'light' }, SPENT, { face: b, owner: 'light' }, SPENT];
	s.dice = dice.map((d, id) => ({ id, face: d.face, owner: d.owner, used: d.used ?? false }));
	s.force = force;
	for (const [name, owner, tier, cracked] of pieces) s.board[at(name).row][at(name).col].piece = { owner, tier, ...(cracked ? { cracked: true } : {}) };
	return s;
};
/** Light to act with die 0 alone (the other three spent). */
const lightOne = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}): State => {
	const s = lightTwo(face, 'fire', pieces, options);
	s.dice[2] = { ...s.dice[2], used: true };
	return s;
};
const nukeWith = (name: string, ...dieIds: number[]): Action => ({ type: 'nuke', dieIds: dieIds as [number] | [number, number], target: at(name) });
const piece = (s: State, name: string) => s.board[at(name).row][at(name).col].piece;
const nukeOn = (name: string): Action => ({ type: 'nuke', dieIds: [0, 2], target: at(name) });
const has = (s: State, a: Action) => legalActions(s).some(x => JSON.stringify(x) === JSON.stringify(a));

/** Light's Atom on B2 (Fire) with a piece on each square beside it: B1, C2, B3 and A2. */
const reactor: Piece[] = [['B2', 'light', 'atom'], ['B1', 'light', 'rune'], ['C2', 'light', 'gem'], ['B3', 'light', 'atom'], ['A2', 'light', 'rune']];

describe('AXIS v3.12: Nuke', () => {
	it('skips the draft picks with no choice: dice left all alike are handed out in draft order', () => {
		const s = createGame(7, PRESETS['v3.12']);
		const faces: Face[] = ['fire', 'water', 'water', 'water'];
		s.dice = s.dice.map((d, i) => ({ ...d, face: faces[i], owner: null, used: false }));
		const lead = s.lead;
		const other = lead === 'light' ? 'dark' : 'light';
		const after = applyAction(s, { type: 'draft', dieId: 0 });
		const drafted = after.lastEvents.filter(e => e.type === 'Die Drafted').map(e => e.payload as { player: string; forced: boolean });
		expect(drafted.map(d => [d.player, d.forced])).to.deep.equal([[lead, false], [other, true], [other, true], [lead, true]]);
		expect(after.phase).to.equal('act');
		expect(after.dice.every(d => d.owner !== null)).to.equal(true);
	});

	it('skips the whole draft when the roll is four of a kind', () => {
		let seed = 1;
		const alike = (g: State) => g.dice.every(d => d.face === g.dice[0].face);
		while (seed < 5000 && !alike(createGame(seed, PRESETS['v3.12']))) seed++;
		const g = createGame(seed, PRESETS['v3.12']);
		expect(alike(g)).to.equal(true);
		expect(g.dice.every(d => d.owner !== null)).to.equal(true);
		expect(g.phase).to.not.equal('draft');
	});

	it('has no supply: Casts never run out, and the count never moves (supply 9 brings it back)', () => {
		const none = lightOne('fire', [], { supply: 0 });
		none.supply = { light: 0, dark: 0 };
		const fire = none.board.flat().find(c => c.element === 'fire' && !c.piece)!;
		const cast = applyAction(none, { type: 'cast-rune', dieId: 0, target: fire.position });
		expect(cast.board[fire.position.row][fire.position.col].piece).to.deep.include({ owner: 'light', tier: 'rune' });
		expect(cast.supply).to.deep.equal({ light: 0, dark: 0 });
		const capped = lightOne('fire', [], { supply: 9 });
		capped.supply = { light: 0, dark: 9 };
		expect(() => applyAction(capped, { type: 'cast-rune', dieId: 0, target: fire.position })).to.throw(/supply/);
	});

	it('pulls a flat 1 with a Wild, wherever the board stands; its best element with wildPull best', () => {
		const water: Piece[] = [['C1', 'light', 'rune'], ['D1', 'light', 'atom'], ['C2', 'light', 'gem']];
		expect(applyAction(lightOne('wild', water, { wildPull: 'one' }), { type: 'pull', dieIds: [0] }).force).to.equal(1);
		expect(applyAction(lightOne('wild', [], { wildPull: 'one' }), { type: 'pull', dieIds: [0] }).force).to.equal(1);
		expect(applyAction(lightOne('wild', water, { wildPull: 'best' }), { type: 'pull', dieIds: [0] }).force).to.equal(3);
		expect(applyAction(lightOne('water', water, { wildPull: 'one' }), { type: 'pull', dieIds: [0] }).force).to.equal(3);
	});

	it('is the default: v3.11 with the Nuke instead of Warp (a pair of its element, nothing cracked), Atom Pulse, Shift, and Forcebreak at 9', () => {
		expect(createGame(1).options).to.deep.equal(PRESETS['v3.12']);
		expect(PRESETS['v3.12']).to.include({ wildPull: 'one', supply: 0, atomPulse: true });
		expect(PRESETS['v3.12']).to.include({ nuke: true, nukeStrength: 'formation', nukeDice: 'doubles', nukeWild: true, nukeCracks: false, shift: true, warpForce: 0, forceTarget: 9 });
		const s = applyAction(lightOne('fire', reactor, { nukeDice: 'single', nukeCracks: false }), nukeWith('B2', 0));
		expect(s.force).to.equal(5);
		expect(piece(s, 'B1')).to.deep.equal({ owner: 'light', tier: 'rune' });
		expect({ ...PRESETS['v3.12'], nuke: false, warpForce: 3, forceTarget: 8, shift: false, nukeCracks: true, nukeWild: false, atomPulse: false, wildPull: 'best', supply: 9 }).to.deep.equal({ ...PRESETS['v3.11'], nuke: false });
	});

	describe('Atom Pulse', () => {
		const atomAt = (face: Face, pieces: Piece[], options: Partial<Options> = {}) => lightOne(face, pieces, { atomPulse: true, ...options });

		it('fires your healthy Atom with one die of its element or a Wild: it pulses, and stays', () => {
			const board: Piece[] = [['B2', 'light', 'atom'], ['B1', 'light', 'rune'], ['A1', 'dark', 'rune']];
			const pulse: Action = { type: 'pulse', dieId: 0, target: at('B2') };
			expect(has(atomAt('fire', board), pulse)).to.equal(true);
			expect(has(atomAt('wild', board), pulse)).to.equal(true);
			expect(has(atomAt('water', board), pulse)).to.equal(false);
			const s = applyAction(atomAt('fire', board), pulse);
			expect(piece(s, 'B2')).to.deep.equal({ owner: 'light', tier: 'atom' });
			expect(s.lastEvents.some(e => e.type === 'Pulse Fired')).to.equal(true);
			expect(piece(s, 'B1')).to.deep.equal({ owner: 'light', tier: 'gem' });
		});

		it('never fires a cracked Atom, an enemy Atom, or another piece, and is not in the rules without atomPulse', () => {
			const pulse: Action = { type: 'pulse', dieId: 0, target: at('B2') };
			expect(has(atomAt('fire', [['B2', 'light', 'atom', 'cracked']]), pulse)).to.equal(false);
			expect(has(atomAt('fire', [['B2', 'dark', 'atom']]), pulse)).to.equal(false);
			expect(has(atomAt('fire', [['B2', 'light', 'gem']]), pulse)).to.equal(false);
			expect(validateAction(atomAt('fire', [['B2', 'light', 'atom']], { atomPulse: false }), pulse)).to.match(/no Atom Pulse/);
		});
	});

	describe('who can Nuke', () => {
		it('takes a pair of the Atom\'s element in v3.12, a Wild standing in for either die', () => {
			const preset = { nukeDice: 'doubles', nukeWild: true } as const;
			expect(has(lightTwo('fire', 'wild', [['B2', 'light', 'atom']], preset), nukeOn('B2'))).to.equal(true);
			expect(has(lightTwo('fire', 'fire', [['B2', 'light', 'atom']], preset), nukeOn('B2'))).to.equal(true);
			expect(has(lightTwo('fire', 'water', [['B2', 'light', 'atom']], preset), nukeOn('B2'))).to.equal(false);
			expect(has(lightOne('fire', [['B2', 'light', 'atom']], preset), nukeWith('B2', 0))).to.equal(false);
		});

		it('takes two identical elemental dice on a healthy Atom of yours on their element', () => {
			expect(has(lightTwo('fire', 'fire', [['B2', 'light', 'atom']]), nukeOn('B2'))).to.equal(true);
			expect(validateAction(lightTwo('fire', 'fire', [['C3', 'light', 'atom']]), nukeOn('C3'))).to.equal('That Atom is not on a Fire square.');
			expect(validateAction(lightTwo('fire', 'fire', [['B2', 'light', 'atom', 'cracked']]), nukeOn('B2'))).to.match(/healthy Atoms/);
			expect(validateAction(lightTwo('fire', 'fire', [['B2', 'dark', 'atom']]), nukeOn('B2'))).to.match(/your own healthy Atoms/);
			expect(validateAction(lightTwo('fire', 'fire', [['B2', 'light', 'gem']]), nukeOn('B2'))).to.match(/your own healthy Atoms/);
		});

		it('never takes a Wild, unless nukeWild: then a Wild stands in, and two Wilds Nuke any of your Atoms', () => {
			expect(validateAction(lightTwo('fire', 'wild', [['B2', 'light', 'atom']]), nukeOn('B2'))).to.match(/same element/);
			expect(has(lightTwo('fire', 'water', [['B2', 'light', 'atom']]), nukeOn('B2'))).to.equal(false);
			expect(has(lightTwo('fire', 'wild', [['B2', 'light', 'atom']], { nukeWild: true }), nukeOn('B2'))).to.equal(true);
			expect(has(lightTwo('wild', 'wild', [['C3', 'light', 'atom']], { nukeWild: true }), nukeOn('C3'))).to.equal(true);
		});

		it('is not in the rules with nuke off (v3.11 and v3.10)', () => {
			expect(has(lightTwo('fire', 'fire', [['B2', 'light', 'atom']], { nuke: false }), nukeOn('B2'))).to.equal(false);
			expect(validateAction(lightTwo('fire', 'fire', [['B2', 'light', 'atom']], { nuke: false }), nukeOn('B2'))).to.match(/no Nuke/);
		});
	});

	describe('Energy Drain', () => {
		it('gives 1 Force and 1 for each healthy piece of yours beside the Atom, any tier, and cracks them', () => {
			const s = applyAction(lightTwo('fire', 'fire', reactor), nukeOn('B2'));
			expect(s.force).to.equal(5);
			expect(piece(s, 'B2')).to.equal(null);
			for (const name of ['B1', 'C2', 'B3', 'A2']) expect(piece(s, name)!.cracked, name).to.equal(true);
			expect(only(s, 'Energy Drained').map(p => p.position)).to.have.deep.members(['B1', 'C2', 'B3', 'A2'].map(at));
			expect(only(s, 'Atom Nuked')[0]).to.deep.include({ dieIds: [0, 2], faces: ['fire', 'fire'], element: 'fire', force: 5 });
		});

		it('takes nothing from a cracked piece of yours or an enemy piece, and leaves them as they are', () => {
			const s = applyAction(lightTwo('fire', 'fire', [['B2', 'light', 'atom'], ['B1', 'light', 'gem', 'cracked'], ['C2', 'dark', 'rune']]), nukeOn('B2'));
			expect(s.force).to.equal(1);
			expect(piece(s, 'B1')).to.deep.equal({ owner: 'light', tier: 'gem', cracked: true });
			expect(piece(s, 'C2')).to.deep.equal({ owner: 'dark', tier: 'rune' });
		});

		it('reaches round the edges with wrapping, never through conduction', () => {
			// A1's neighbours round the edges are D1 and A4.
			const edge: Piece[] = [['A1', 'light', 'atom'], ['D1', 'light', 'rune'], ['A4', 'light', 'rune']];
			expect(applyAction(lightTwo('fire', 'fire', edge), nukeOn('A1')).force).to.equal(3);
			expect(applyAction(lightTwo('fire', 'fire', edge, { wrapPulses: false }), nukeOn('A1')).force).to.equal(1);
			const line: Piece[] = [['B2', 'light', 'atom'], ['C2', 'light', 'atom'], ['D2', 'light', 'rune']];
			const s = applyAction(lightTwo('fire', 'fire', line, { wrapPulses: false }), nukeOn('B2'));
			expect(s.force).to.equal(2);
			expect(piece(s, 'D2')).to.deep.equal({ owner: 'light', tier: 'rune' });
		});

		it('with nukeCracks off, leaves the drained pieces whole; a flat Nuke gives nukeForce and drains nothing', () => {
			const whole = applyAction(lightTwo('fire', 'fire', reactor, { nukeCracks: false }), nukeOn('B2'));
			expect(whole.force).to.equal(5);
			expect(piece(whole, 'B1')).to.deep.equal({ owner: 'light', tier: 'rune' });
			const flat = applyAction(lightTwo('fire', 'fire', reactor, { nukeStrength: 'flat', nukeForce: 3 }), nukeOn('B2'));
			expect(flat.force).to.equal(3);
			expect(only(flat, 'Energy Drained')).to.have.length(0);
			expect(piece(flat, 'B1')).to.deep.equal({ owner: 'light', tier: 'rune' });
		});
	});

	describe('Offensive Blast', () => {
		it("hits the diagonals as an Atom's pulse: healthy Gems and Runes break, an Atom cracks, cracked pieces break, for no Force", () => {
			const pieces: Piece[] = [['B2', 'light', 'atom'], ['A1', 'dark', 'gem'], ['C3', 'dark', 'atom'], ['A3', 'dark', 'rune', 'cracked'], ['C1', 'dark', 'rune']];
			const s = applyAction(lightTwo('fire', 'fire', pieces), nukeOn('B2'));
			expect(piece(s, 'A1')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			expect(piece(s, 'C3')).to.deep.equal({ owner: 'dark', tier: 'atom', cracked: true });
			expect(piece(s, 'A3')).to.equal(null);
			expect(piece(s, 'C1')).to.equal(null);
			// Only the Nuke's own Force moves the track: 1, for an Atom alone.
			expect(s.force).to.equal(1);
			expect(only(s, 'Force Moved')).to.deep.equal([{ player: 'light', from: 0, to: 1, position: at('B2'), cause: 'nuke' }]);
			expect(types(s).slice(0, 2)).to.deep.equal(['Atom Nuked', 'Pulse Fired']);
			expect(only(s, 'Pulse Fired')[0]).to.include({ tier: 'atom', blast: true });
			expect(only(s, 'Pulse Fired')[0].rays).to.have.length(4);
		});

		it('passes through your healthy Atoms on its diagonals (nukeBlastConduction), and can be turned off', () => {
			const pieces: Piece[] = [['B2', 'light', 'atom'], ['C3', 'light', 'atom'], ['D4', 'dark', 'rune']];
			expect(piece(applyAction(lightTwo('fire', 'fire', pieces, { wrapPulses: false }), nukeOn('B2')), 'D4')).to.equal(null);
			expect(piece(applyAction(lightTwo('fire', 'fire', pieces, { wrapPulses: false, nukeBlastConduction: false }), nukeOn('B2')), 'D4')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			const quiet = applyAction(lightTwo('fire', 'fire', [['B2', 'light', 'atom'], ['A1', 'dark', 'gem']], { nukeBlast: false }), nukeOn('B2'));
			expect(only(quiet, 'Pulse Fired')).to.have.length(0);
			expect(piece(quiet, 'A1')).to.deep.equal({ owner: 'dark', tier: 'gem' });
		});

		it('never heals or grows: a cracked piece of yours beside it stays cracked, and nothing evolves', () => {
			const s = applyAction(lightTwo('fire', 'fire', [['B2', 'light', 'atom'], ['B1', 'light', 'rune', 'cracked'], ['A1', 'light', 'gem']]), nukeOn('B2'));
			expect(only(s, 'Piece Healed')).to.have.length(0);
			expect(only(s, 'Piece Evolved')).to.have.length(0);
			expect(piece(s, 'A1')).to.deep.equal({ owner: 'light', tier: 'gem' });
		});
	});

	it('can win by Forcebreak, held at the end of the track', () => {
		const s = applyAction(lightTwo('fire', 'fire', reactor, {}, 7), nukeOn('B2'));
		expect(s.force).to.equal(9);
		expect(s).to.include({ winner: 'light', winReason: 'forcebreak' });
	});

	it('logs its Force, what it drained and what it broke, and replays to the same board', () => {
		const before = lightTwo('fire', 'fire', [...reactor, ['C3', 'dark', 'gem']]);
		const s = applyAction(before, nukeOn('B2'));
		expect(logOf(s.lastEvents)[0].text).to.match(/^Light nukes the Atom at \w\d with two Fire dice for \+5\. Drained /);
		const replayed = s.lastEvents.reduce((st, e) => evolve(st, e), { ...before, lastEvents: [] });
		expect(replayed.board).to.deep.equal(s.board);
		expect(replayed.force).to.equal(s.force);
	});

	describe('full games', () => {
		const names = Object.keys(VARIANTS) as (keyof typeof VARIANTS)[];
		const play = (seed: number, pick: (s: State, rng: () => number) => Action, options: Partial<Options>) => {
			const rng = mulberry32(seed);
			let s = createGame(seed, options);
			const events = [...s.lastEvents];
			for (let i = 0; i < 2000 && s.phase !== 'game-over'; i++) {
				s = applyAction(s, pick(s, rng));
				events.push(...s.lastEvents);
			}
			return { s, events };
		};

		it('finishes every game with random legal moves under each variant, and its events replay', () => {
			for (let seed = 0; seed < 90; seed++) {
				const { s, events } = play(seed, (st, rng) => {
					const actions = legalActions(st);
					return actions[Math.floor(rng() * actions.length)];
				}, VARIANTS[names[seed % names.length]]);
				expect(s.phase, `seed ${seed}`).to.equal('game-over');
				expect(replay(events).board, `seed ${seed}`).to.deep.equal(s.board);
			}
		});

		it('finishes bot-versus-bot games under each variant', () => {
			for (let seed = 0; seed < names.length; seed++) {
				const { s } = play(seed, (st, rng) => chooseBotAction(st, rng), VARIANTS[names[seed]]);
				expect(s.phase, names[seed]).to.equal('game-over');
			}
		});

		it('has the bot Nuke to finish a Forcebreak, but not a lone Atom far from winning', () => {
			// +5 from 4 reaches 9; a Pull on Fire (3 of Light's pieces) would only reach 7.
			expect(chooseBotAction(lightTwo('fire', 'fire', reactor, {}, 4), () => 0)).to.deep.equal(nukeOn('B2'));
			expect(chooseBotAction(lightTwo('fire', 'fire', [['B2', 'light', 'atom'], ['C4', 'light', 'rune']]), () => 0).type).to.not.equal('nuke');
		});
	});
});

const shiftOf = (from: string, to: string): Action => ({ type: 'shift', dieIds: [0, 2], target: at(from), to: at(to) });

describe('AXIS v3.12: Nuke dice', () => {
	const atom: Piece[] = [['B2', 'light', 'atom'], ['A1', 'dark', 'gem']];

	it('flexible: any two dice, one of them the Atom’s element or a Wild', () => {
		const o = { nukeDice: 'flexible' } as const;
		expect(has(lightTwo('fire', 'water', atom, o), nukeOn('B2'))).to.equal(true);
		expect(has(lightTwo('wild', 'air', atom, o), nukeOn('B2'))).to.equal(true);
		expect(validateAction(lightTwo('water', 'air', atom, o), nukeOn('B2'))).to.equal('One of the dice must be Fire or a Wild.');
		expect(has(lightOne('fire', atom, o), nukeWith('B2', 0))).to.equal(false);
	});

	it('single: one die of the Atom’s element or a Wild, with every effect, the blast included', () => {
		const o = { nukeDice: 'single' } as const;
		const s = applyAction(lightOne('fire', [...reactor, ['A1', 'dark', 'gem']], o), nukeWith('B2', 0));
		expect(s.force).to.equal(5);
		expect(piece(s, 'B1')!.cracked).to.equal(true);
		expect(piece(s, 'A1')).to.deep.equal({ owner: 'dark', tier: 'rune' });
		expect(has(lightOne('wild', atom, o), nukeWith('B2', 0))).to.equal(true);
		expect(validateAction(lightOne('water', atom, o), nukeWith('B2', 0))).to.equal('A Nuke takes a Fire die or a Wild.');
		expect(validateAction(lightTwo('fire', 'fire', atom, o), nukeOn('B2'))).to.equal('A Nuke takes one die.');
	});

	it('enhanced: one die drains for Force without the blast; doubles add the blast', () => {
		const o = { nukeDice: 'enhanced' } as const;
		const one = applyAction(lightOne('fire', atom, o), nukeWith('B2', 0));
		expect(only(one, 'Pulse Fired')).to.have.length(0);
		expect(piece(one, 'A1')).to.deep.equal({ owner: 'dark', tier: 'gem' });
		expect(one.force).to.equal(1);
		const both = applyAction(lightTwo('fire', 'fire', atom, o), nukeOn('B2'));
		expect(only(both, 'Pulse Fired')[0]).to.include({ blast: true });
		expect(piece(both, 'A1')).to.deep.equal({ owner: 'dark', tier: 'rune' });
		expect(has(lightTwo('fire', 'water', atom, o), nukeOn('B2'))).to.equal(false);
	});

	it('doubles (the plan’s A) takes identical elemental doubles only', () => {
		expect(has(lightTwo('fire', 'fire', atom), nukeOn('B2'))).to.equal(true);
		expect(has(lightOne('fire', atom), nukeWith('B2', 0))).to.equal(false);
		expect(has(lightTwo('fire', 'water', atom), nukeOn('B2'))).to.equal(false);
	});
});

describe('AXIS v3.12: Shift', () => {
	it('takes an element and a Wild for a healthy piece of yours on that element, or two Wilds for any', () => {
		expect(has(lightTwo('fire', 'wild', [['B2', 'light', 'rune']]), shiftOf('B2', 'C2'))).to.equal(true);
		expect(validateAction(lightTwo('water', 'wild', [['B2', 'light', 'rune']]), shiftOf('B2', 'C2'))).to.equal('A Shift takes a Fire die and a Wild, or two Wilds.');
		expect(has(lightTwo('wild', 'wild', [['C3', 'light', 'atom']]), shiftOf('C3', 'C2'))).to.equal(true);
		expect(has(lightTwo('fire', 'fire', [['B2', 'light', 'rune']]), shiftOf('B2', 'C2'))).to.equal(false);
		expect(validateAction(lightTwo('fire', 'wild', [['B2', 'light', 'rune', 'cracked']]), shiftOf('B2', 'C2'))).to.match(/healthy pieces/);
		expect(validateAction(lightTwo('fire', 'wild', [['B2', 'dark', 'rune']]), shiftOf('B2', 'C2'))).to.match(/your own healthy pieces/);
		expect(validateAction(lightTwo('fire', 'wild', [['B2', 'light', 'rune']], { shift: false }), shiftOf('B2', 'C2'))).to.match(/no Shift/);
	});

	it('takes two Wilds only, or any pair, by shiftDice', () => {
		expect(has(lightTwo('fire', 'wild', [['B2', 'light', 'rune']], { shiftDice: 'wilds' }), shiftOf('B2', 'C2'))).to.equal(false);
		expect(has(lightTwo('wild', 'wild', [['B2', 'light', 'rune']], { shiftDice: 'wilds' }), shiftOf('B2', 'C2'))).to.equal(true);
		expect(has(lightTwo('fire', 'fire', [['B2', 'light', 'rune']], { shiftDice: 'pair' }), shiftOf('B2', 'C2'))).to.equal(true);
		expect(has(lightTwo('fire', 'water', [['B2', 'light', 'rune']], { shiftDice: 'pair' }), shiftOf('B2', 'C2'))).to.equal(false);
	});

	it('moves one square beside it onto an empty square, never round the edges', () => {
		const s = lightTwo('wild', 'wild', [['A1', 'light', 'gem'], ['A2', 'dark', 'rune']]);
		const to = legalActions(s).filter((a): a is Extract<Action, { type: 'shift' }> => a.type === 'shift').map(a => a.to);
		expect(to).to.deep.equal([at('B1')]);
	});

	it('keeps the tier, fires no pulse, moves no Force, and spends both dice', () => {
		const s = applyAction(lightTwo('fire', 'wild', [['B2', 'light', 'atom'], ['C3', 'dark', 'rune'], ['C1', 'light', 'rune']]), shiftOf('B2', 'C2'));
		expect(piece(s, 'B2')).to.equal(null);
		expect(piece(s, 'C2')).to.deep.equal({ owner: 'light', tier: 'atom' });
		expect(piece(s, 'C1')).to.deep.equal({ owner: 'light', tier: 'rune' });
		expect(s.force).to.equal(0);
		expect(types(s).filter(t => t === 'Pulse Fired' || t === 'Force Moved')).to.have.length(0);
		expect(only(s, 'Piece Shifted')[0]).to.deep.equal({ player: 'light', dieIds: [0, 2], faces: ['fire', 'wild'], from: at('B2'), to: at('C2'), tier: 'atom' });
		expect(logOf(s.lastEvents)[0].text).to.match(/^Light shifts the Atom from \w\d to \w\d with Fire and Wild\.$/);
	});

	it('swaps with your piece beside it with shiftSwap, never with theirs', () => {
		const pieces: Piece[] = [['B2', 'light', 'atom'], ['C2', 'light', 'gem', 'cracked'], ['B1', 'dark', 'rune']];
		expect(has(lightTwo('fire', 'wild', pieces), shiftOf('B2', 'C2'))).to.equal(false);
		const s = applyAction(lightTwo('fire', 'wild', pieces, { shiftSwap: true }), shiftOf('B2', 'C2'));
		expect(piece(s, 'C2')).to.deep.equal({ owner: 'light', tier: 'atom' });
		expect(piece(s, 'B2')).to.deep.equal({ owner: 'light', tier: 'gem', cracked: true });
		expect(only(s, 'Piece Shifted')[0]).to.include({ swapped: 'gem' });
		expect(has(lightTwo('fire', 'wild', pieces, { shiftSwap: true }), shiftOf('B2', 'B1'))).to.equal(false);
	});

	it('can complete an Atommate, and changes the territory a Pull counts', () => {
		// Three Atoms on the top row, the fourth beside its square.
		const line: Piece[] = [['A1', 'light', 'atom'], ['B1', 'light', 'atom'], ['C1', 'light', 'atom'], ['D2', 'light', 'atom']];
		const won = applyAction(lightTwo('water', 'wild', line), shiftOf('D2', 'D1'));
		expect(won).to.include({ winner: 'light', winReason: 'atommate' });
		// A Rune moved from Fire (B2) to Water (C2): the Fire Pull drops, the Water one opens.
		const moved = lightTwo('fire', 'wild', [['B2', 'light', 'rune']]);
		const after = applyAction(moved, shiftOf('B2', 'C2'));
		expect(after.board[at('C2').row][at('C2').col].element).to.equal('water');
		const replayed = after.lastEvents.reduce((st, e) => evolve(st, e), { ...moved, lastEvents: [] });
		expect(replayed.board).to.deep.equal(after.board);
	});
});
