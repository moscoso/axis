import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { canEverAct } from './moves';
import { effectsOf, MeridianEventOf, MeridianEventType } from './events';
import { evolve, replay } from './evolve';
import { logOf } from './log';
import { applyAction, coordName, createGame, actOrder, legalActions, validateAction } from './rules';
import { Action, Element, ELEMENTS, Face, FACES, Options, Position, PRESETS, State, Tier } from './types';

/**
 * A square by its internal test name: "B2" → { row: 1, col: 1 } (column A–D,
 * row from the top + 1). These names predate the chess-style names players see
 * (A1 at Light's bottom left); `sq` turns one into what the game shows.
 */
const at = (name: string): Position => ({ row: Number(name[1]) - 1, col: 'ABCD'.indexOf(name[0]) });
const sq = (name: string): string => coordName(at(name));

type Piece = [string, PlayerSide, Tier];
type DieSpec = { face: Face; owner: PlayerSide; used?: boolean };

/** A fixed map: Fire A1 B1 A2 B2 · Water C1 D1 C2 D2 · Air A3 B3 A4 B4 · Earth C3 D3 C4 D4. */
const MAP: Element[][] = [
	['fire', 'fire', 'water', 'water'],
	['fire', 'fire', 'water', 'water'],
	['air', 'air', 'earth', 'earth'],
	['air', 'air', 'earth', 'earth'],
];
const SPENT: DieSpec = { face: 'fire', owner: 'dark', used: true };

const only = <T extends MeridianEventType>(s: State, type: T) => s.lastEvents.filter((e): e is MeridianEventOf<T> => e.type === type).map(e => e.payload);
const types = (s: State) => s.lastEvents.map(e => e.type);

/**
 * A cycle-1 position on the fixed map, Light leading (snake order: Light,
 * Dark, Light, Dark), at the given action step with the given dice and pieces.
 */
const position = (spec: { step: number; dice: DieSpec[]; pieces?: Piece[]; force?: number; cycle?: number; options?: Partial<Options> }): State => {
	const s = createGame(1, { startAtoms: 'none', firstLead: 'light', ...spec.options });
	for (const cell of s.board.flat()) Object.assign(cell, { element: MAP[cell.position.row][cell.position.col], piece: null });
	s.phase = 'act';
	s.lead = 'light';
	s.cycle = spec.cycle ?? 1;
	s.step = spec.step;
	s.turn = actOrder(s)[spec.step];
	s.dice = spec.dice.map((d, id) => ({ id, face: d.face, owner: d.owner, used: d.used ?? false }));
	s.force = spec.force ?? 0;
	for (const [name, owner, tier] of spec.pieces ?? []) s.board[at(name).row][at(name).col].piece = { owner, tier };
	return s;
};
/** Light to act with die 0; every other die is spent, so the cycle ends after it. */
const lightWith = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces, options });
/** Light to act with a pair: dice 0 and 2. */
const lightPair = (a: Face, b: Face, pieces: Piece[] = [], options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face: a, owner: 'light' }, SPENT, { face: b, owner: 'light' }, SPENT], pieces, options });
const piece = (s: State, name: string) => s.board[at(name).row][at(name).col].piece;
const castOn = (name: string, dieId = 0): Action => ({ type: 'cast-rune', dieId, target: at(name) });
const evolveOn = (name: string, dieId = 0): Action => ({ type: 'evolve', dieId, target: at(name) });
const attackOn = (name: string, dieId = 0): Action => ({ type: 'attack', dieId, target: at(name) });
const gem = (name: string): Action => ({ type: 'cast-gem', dieIds: [0, 2], target: at(name) });

describe('Meridian', () => {
	describe('setup', () => {
		it('deals four squares of each element, 9 Runes and an Atom each, Light leading cycle 1, and element and Wild dice', () => {
			const s = createGame(1);
			expect(s.options).to.deep.equal(PRESETS['v3.10']);
			for (const element of ELEMENTS) expect(s.board.flat().filter(c => c.element === element)).to.have.length(4);
			expect(s.supply).to.deep.equal({ light: 9, dark: 9 });
			expect(s.board.flat().filter(c => c.piece).map(c => c.piece!.owner).sort()).to.deep.equal(['dark', 'light']);
			const leads = new Set<PlayerSide>();
			for (let seed = 0; seed < 20; seed++) {
				expect(createGame(seed).lead).to.equal('light');
				const g = createGame(seed, { firstLead: 'random' });
				leads.add(g.lead);
				for (const d of g.dice) expect(FACES).to.include(d.face);
			}
			expect([...leads].sort()).to.deep.equal(['dark', 'light']);
		});

		it('can mirror the starting Atoms or leave them out, and shape the regions', () => {
			for (let seed = 0; seed < 10; seed++) {
				const s = createGame(seed, { startAtoms: 'mirrored' });
				const light = s.board.flat().find(c => c.piece?.owner === 'light')!.position;
				const dark = s.board.flat().find(c => c.piece?.owner === 'dark')!.position;
				expect(dark).to.deep.equal({ row: 3 - light.row, col: 3 - light.col });
			}
			expect(createGame(1, { startAtoms: 'none' }).board.flat().some(c => c.piece)).to.equal(false);
			for (const layout of ['quadrants', 'pinwheel'] as const) {
				const s = createGame(4, { layout });
				for (const element of ELEMENTS) expect(s.board.flat().filter(c => c.element === element)).to.have.length(4);
			}
		});
	});

	describe('draft', () => {
		it('runs lead, other, other, lead, and gives the last die to the lead', () => {
			let s = createGame(1);
			s = applyAction(s, { type: 'draft', dieId: 0 });
			expect(s.turn).to.equal('dark');
			s = applyAction(s, { type: 'draft', dieId: 1 });
			expect(s.turn).to.equal('dark');
			s = applyAction(s, { type: 'draft', dieId: 2 });
			expect(s.dice.map(d => d.owner)).to.deep.equal(['light', 'dark', 'dark', 'light']);
			expect(s.phase).to.equal('act');
		});

		it('alternates lead, other, lead, other in the alternate variant', () => {
			let s = createGame(1, { draftOrder: 'alternate' });
			for (const id of [0, 1, 2]) s = applyAction(s, { type: 'draft', dieId: id });
			expect(s.dice.map(d => d.owner)).to.deep.equal(['light', 'dark', 'light', 'dark']);
		});

		it('lets whoever picked first act first after a snake draft, alternating', () => {
			const order = (lead: PlayerSide, draftOrder: Options['draftOrder']) => actOrder({ lead, options: { ...PRESETS['v3.10'], draftOrder } });
			expect(order('light', 'snake')).to.deep.equal(['light', 'dark', 'light', 'dark']);
			expect(order('dark', 'snake')).to.deep.equal(['dark', 'light', 'dark', 'light']);
			expect(order('light', 'alternate')).to.deep.equal(['dark', 'light', 'dark', 'light']);
		});

		it('rejects a die that was already drafted', () => {
			const s = applyAction(createGame(1), { type: 'draft', dieId: 0 });
			expect(validateAction(s, { type: 'draft', dieId: 0 })).to.be.a('string');
		});
	});

	describe('Cast', () => {
		it("Casts a Rune with one die on its own element's squares, and a Wild anywhere", () => {
			const s = applyAction(lightWith('fire'), castOn('A1'));
			expect(piece(s, 'A1')).to.deep.equal({ owner: 'light', tier: 'rune' });
			expect(s.supply.light).to.equal(8);
			const water = lightWith('water');
			expect(legalActions(water).filter(a => a.type === 'cast-rune').map(a => (a.type === 'cast-rune' ? coordName(a.target) : ''))).to.have.members(['C1', 'D1', 'C2', 'D2'].map(sq));
			expect(validateAction(water, castOn('A1'))).to.match(/only Cast on Water squares/);
			expect(legalActions(lightWith('wild')).filter(a => a.type === 'cast-rune')).to.have.length(16);
			expect(validateAction(lightWith('water', [], { castOnElement: false }), castOn('A1'))).to.equal(null);
		});

		it("fires a Rune's pulse: four + rays that Evolve, since nothing is below a Rune", () => {
			const pieces: Piece[] = [['B1', 'light', 'rune'], ['A2', 'light', 'gem'], ['B2', 'dark', 'rune']];
			const s = applyAction(lightWith('fire', pieces), castOn('A1'));
			const pulses = only(s, 'Pulse Fired');
			expect(pulses).to.have.length(1, 'pieces a pulse changes never pulse in turn');
			expect(pulses[0].tier).to.equal('rune');
			expect(pulses[0].rays.every(r => r.direction.row === 0 || r.direction.col === 0)).to.equal(true);
			expect(piece(s, 'B1')!.tier).to.equal('gem', 'Rune → Gem');
			expect(piece(s, 'A2')).to.deep.equal({ owner: 'light', tier: 'atom' }, 'Gem → Atom');
			expect(piece(s, 'B2')).to.deep.equal({ owner: 'dark', tier: 'rune' }, 'a Rune attacks nothing');
			expect(s.force).to.equal(0);
			expect(logOf(s.lastEvents)[0].text).to.equal(`Light casts a Rune on ${sq('A1')} with Fire. Evolved ${sq('B1')}; Evolved ${sq('A2')}.`);
		});

		it("Casts a Gem with a pair on its element's squares; a Gem's × breaks Runes but not Gems", () => {
			// B2 is a Fire square: C2 is beside it, A1 and C3 on its diagonals.
			const pieces: Piece[] = [['C2', 'light', 'rune'], ['C3', 'dark', 'rune'], ['A1', 'dark', 'gem']];
			const s = applyAction(lightPair('fire', 'wild', pieces), gem('B2'));
			expect(piece(s, 'B2')).to.deep.equal({ owner: 'light', tier: 'gem' });
			expect(only(s, 'Piece Cast')[0]).to.include({ dieId: 0, pairDieId: 2, element: 'fire', tier: 'gem' });
			expect(s.supply.light).to.equal(8);
			expect(only(s, 'Pulse Fired')[0].tier).to.equal('gem');
			expect(piece(s, 'C2')!.tier).to.equal('gem', '+ evolves your Rune');
			expect(piece(s, 'C3')).to.equal(null, '× breaks their Rune');
			expect(s.lost.dark).to.equal(1);
			expect(piece(s, 'A1')).to.deep.equal({ owner: 'dark', tier: 'gem' }, 'a Gem cannot attack a Gem');
			expect(s.force).to.equal(1);
			expect(logOf(s.lastEvents)[0].text).to.equal(`Light casts a Gem on ${sq('B2')} with a Fire pair. Evolved ${sq('C2')}; Broke ${sq('C3')}; Force Light 1.`);
			expect(validateAction(lightPair('fire', 'water'), gem('C3'))).to.match(/pair/);
			expect(validateAction(lightPair('fire', 'wild'), gem('C3'))).to.match(/not Fire/);
			const wilds = applyAction(lightPair('wild', 'wild'), gem('C3'));
			expect(logOf(wilds.lastEvents)[0].text).to.equal(`Light casts a Gem on ${sq('C3')} with two Wilds.`);
		});
	});

	describe('a die on a piece', () => {
		it('Evolves your piece a tier, then it pulses as its new tier', () => {
			// B2 (Fire) is in the middle: A1, C1, A3 and C3 are its diagonals; B1, A2, C2 and B3 its sides.
			const pieces: Piece[] = [
				['B2', 'light', 'gem'],
				['A1', 'dark', 'gem'],
				['C1', 'dark', 'atom'],
				['C3', 'dark', 'rune'],
				['B1', 'light', 'rune'],
				['A2', 'dark', 'gem'],
			];
			const s = applyAction(lightWith('fire', pieces), evolveOn('B2'));
			expect(piece(s, 'B2')).to.deep.equal({ owner: 'light', tier: 'atom' }, 'Gem → Atom');
			expect(only(s, 'Pulse Fired')[0].tier).to.equal('atom');
			expect(piece(s, 'A1')).to.deep.equal({ owner: 'dark', tier: 'rune' }, 'an Atom knocks a Gem down');
			expect(piece(s, 'C1')).to.deep.equal({ owner: 'dark', tier: 'atom' }, 'but never an Atom');
			expect(piece(s, 'C3')).to.equal(null, 'and breaks a Rune');
			expect(piece(s, 'B1')!.tier).to.equal('gem', '+ evolves your Rune');
			expect(piece(s, 'A2')).to.deep.equal({ owner: 'dark', tier: 'gem' }, '+ never attacks');
			expect(s.force).to.equal(2);
			expect(logOf(s.lastEvents)[0].text).to.match(new RegExp(`^Light evolves ${sq('B2')} with Fire\\. `));
			// A Rune Evolved to a Gem attacks as a Gem: their Rune, not their Gem.
			const g = applyAction(lightWith('fire', [['B2', 'light', 'rune'], ['A1', 'dark', 'gem'], ['C3', 'dark', 'rune']]), evolveOn('B2'));
			expect(piece(g, 'B2')).to.deep.equal({ owner: 'light', tier: 'gem' });
			expect(piece(g, 'A1')!.tier).to.equal('gem');
			expect(piece(g, 'C3')).to.equal(null);
			expect(g.force).to.equal(1);
			expect(validateAction(lightWith('wild', [['A1', 'light', 'atom']]), evolveOn('A1'))).to.match(/top tier/);
		});

		it('Attacks any enemy piece one tier down, Atoms included, for 1 Force and no pulse', () => {
			const atom = applyAction(lightWith('water', [['C1', 'dark', 'atom']]), attackOn('C1'));
			expect(piece(atom, 'C1')).to.deep.equal({ owner: 'dark', tier: 'gem' }, 'Atom → Gem');
			expect(atom.force).to.equal(1);
			expect(only(atom, 'Pulse Fired')).to.have.length(0);
			expect(logOf(atom.lastEvents)[0].text).to.equal(`Light attacks ${sq('C1')} with Water. Devolved ${sq('C1')}; Force Light 1.`);
			const gemDown = applyAction(lightWith('water', [['C1', 'dark', 'gem']]), attackOn('C1'));
			expect(piece(gemDown, 'C1')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			const broke = applyAction(lightWith('wild', [['A1', 'dark', 'rune']]), attackOn('A1'));
			expect(piece(broke, 'A1')).to.equal(null);
			expect(broke.lost.dark).to.equal(1);
			expect(logOf(broke.lastEvents)[0].text).to.equal(`Light attacks ${sq('A1')} with Wild. Broke ${sq('A1')}; Force Light 1.`);
			expect(validateAction(lightWith('fire', [['C1', 'dark', 'atom']]), attackOn('C1'))).to.match(/Fire squares/);
			expect(applyAction(lightWith('water', [['C1', 'dark', 'atom']], { attackForce: 2 }), attackOn('C1')).force).to.equal(2);
		});
	});

	describe('pulses', () => {
		it('pass through your own Atoms and act only on the first square after them', () => {
			const s = applyAction(
				lightPair('fire', 'fire', [
					// East: through two Atoms, then Evolves D1 into an Atom.
					['B1', 'light', 'atom'],
					['C1', 'light', 'atom'],
					['D1', 'light', 'gem'],
					// South: Dark's Atom on A3 stops the ray, so A4 is untouched.
					['A2', 'light', 'atom'],
					['A3', 'dark', 'atom'],
					['A4', 'light', 'rune'],
					// South-east: through B2, breaks C3; D4 beyond is untouched.
					['B2', 'light', 'atom'],
					['C3', 'dark', 'rune'],
					['D4', 'dark', 'rune'],
				], { wrapPulses: false }),
				gem('A1')
			);
			expect(piece(s, 'D1')).to.deep.equal({ owner: 'light', tier: 'atom' });
			expect(piece(s, 'A3')).to.deep.equal({ owner: 'dark', tier: 'atom' });
			expect(piece(s, 'A4')).to.deep.equal({ owner: 'light', tier: 'rune' });
			expect(piece(s, 'C3')).to.equal(null);
			expect(piece(s, 'D4')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			const rays = only(s, 'Pulse Fired')[0].rays;
			const ray = (row: number, col: number) => rays.find(r => r.direction.row === row && r.direction.col === col)!;
			expect(ray(0, 1)).to.deep.equal({ direction: { row: 0, col: 1 }, path: [at('B1'), at('C1'), at('D1')], end: 'effect' });
			expect(ray(1, 0)).to.deep.equal({ direction: { row: 1, col: 0 }, path: [at('A2'), at('A3')], end: 'blocked' });
			expect(ray(1, 1)).to.deep.equal({ direction: { row: 1, col: 1 }, path: [at('B2'), at('C3')], end: 'effect' });
			expect(ray(0, -1)).to.deep.equal({ direction: { row: 0, col: -1 }, path: [], end: 'edge' });
		});

		it('stop at an empty square, and every Atom is a wall without conduction', () => {
			const gap = applyAction(lightWith('fire', [['B1', 'light', 'atom'], ['D1', 'light', 'rune']], { wrapPulses: false }), castOn('A1'));
			expect(piece(gap, 'D1')).to.deep.equal({ owner: 'light', tier: 'rune' });
			const off = applyAction(lightWith('fire', [['B1', 'light', 'atom'], ['C1', 'light', 'rune']], { conduction: false }), castOn('A1'));
			expect(piece(off, 'C1')).to.deep.equal({ owner: 'light', tier: 'rune' });
		});

		it('never let a new Atom conduct the pulse that made it', () => {
			const s = applyAction(lightWith('fire', [['B1', 'light', 'gem'], ['C1', 'light', 'rune']]), castOn('A1'));
			expect(piece(s, 'B1')).to.deep.equal({ owner: 'light', tier: 'atom' });
			expect(piece(s, 'C1')).to.deep.equal({ owner: 'light', tier: 'rune' });
		});
	});

	describe('damage: toughness (option)', () => {
		const tough = (dieDamage: 1 | 2 = 1): Partial<Options> => ({ damage: 'toughness', dieDamage });
		const strikeC1 = (s0: State) => applyAction(s0, { type: 'attack', dieId: 0, target: at('C1') });
		/** Light's Gem on B2 becomes an Atom with the Fire die, and pulses as one. */
		const atomPulse = (pieces: Piece[]) => applyAction(lightWith('fire', [['B2', 'light', 'gem'], ...pieces], tough()), evolveOn('B2'));

		it('tiers (v3.10): a Rune\'s × rays do nothing', () => {
			const s = applyAction(lightWith('fire', [['C3', 'dark', 'rune']]), castOn('B2'));
			expect(only(s, 'Piece Cracked')).to.have.length(0);
			expect(piece(s, 'C3')).to.deep.equal({ owner: 'dark', tier: 'rune' });
		});
		it('a Rune\'s pulse cracks an enemy Gem on its diagonal, and the hit moves the Force', () => {
			const s = applyAction(lightWith('fire', [['C3', 'dark', 'gem']], tough()), castOn('B2'));
			expect(only(s, 'Piece Cracked')).to.deep.equal([{ player: 'light', owner: 'dark', position: at('C3'), tier: 'gem', cracks: 1, toughness: 2, cause: 'pulse' }]);
			expect(s.force).to.equal(1);
		});
		it('a die only cracks a Gem; the second hit drops it; each hit moves the Force', () => {
			const once = strikeC1(lightWith('water', [['C1', 'dark', 'gem']], tough()));
			expect(piece(once, 'C1')).to.deep.equal({ owner: 'dark', tier: 'gem', cracks: 1 });
			expect(only(once, 'Piece Cracked')[0].cause).to.equal('direct');
			expect(once.force).to.equal(1);
			const before = lightWith('water', [['C1', 'dark', 'gem']], tough());
			piece(before, 'C1')!.cracks = 1;
			const twice = strikeC1(before);
			expect(piece(twice, 'C1')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			expect(twice.force).to.equal(1);
		});
		it('an Atom takes three hits to drop', () => {
			const before = lightWith('water', [['C1', 'dark', 'atom']], tough());
			piece(before, 'C1')!.cracks = 1;
			expect(piece(strikeC1(before), 'C1')).to.deep.equal({ owner: 'dark', tier: 'atom', cracks: 2 });
			piece(before, 'C1')!.cracks = 2;
			expect(piece(strikeC1(before), 'C1')).to.deep.equal({ owner: 'dark', tier: 'gem' });
		});
		it('a die breaks a Rune at once', () => {
			expect(piece(strikeC1(lightWith('water', [['C1', 'dark', 'rune']], tough())), 'C1')).to.equal(null);
		});
		it('a Rune cracks an Atom', () => {
			const s = applyAction(lightWith('fire', [['C3', 'dark', 'atom']], tough()), castOn('B2'));
			expect(piece(s, 'C3')).to.deep.equal({ owner: 'dark', tier: 'atom', cracks: 1 });
		});
		it('an Atom\'s pulse drops a Gem a tier at once (1 + its lead of 1), and cracks an Atom', () => {
			const s = atomPulse([['C3', 'dark', 'gem'], ['A3', 'dark', 'atom']]);
			expect(piece(s, 'C3')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			expect(piece(s, 'A3')).to.deep.equal({ owner: 'dark', tier: 'atom', cracks: 1 });
		});
		it('extra damage is lost: a hit drops at most one tier', () => {
			const before = lightWith('fire', [['B2', 'light', 'gem'], ['C3', 'dark', 'gem']], tough());
			piece(before, 'C3')!.cracks = 1;
			expect(piece(applyAction(before, evolveOn('B2')), 'C3')).to.deep.equal({ owner: 'dark', tier: 'rune' });
		});
		it('dieDamage 2: a die drops a Gem at once, and puts two cracks on an Atom', () => {
			expect(piece(strikeC1(lightWith('water', [['C1', 'dark', 'gem']], tough(2))), 'C1')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			expect(piece(strikeC1(lightWith('water', [['C1', 'dark', 'atom']], tough(2))), 'C1')).to.deep.equal({ owner: 'dark', tier: 'atom', cracks: 2 });
		});
		it('an Evolve mends a cracked piece', () => {
			const before = lightWith('fire', [['B2', 'light', 'gem']], tough());
			piece(before, 'B2')!.cracks = 1;
			expect(piece(applyAction(before, evolveOn('B2')), 'B2')).to.deep.equal({ owner: 'light', tier: 'atom' });
		});
		it('replays to the same board', () => {
			const s = applyAction(lightWith('fire', [['C3', 'dark', 'gem']], tough()), castOn('B2'));
			const replayed = s.lastEvents.reduce((st, e) => evolve(st, e), lightWith('fire', [['C3', 'dark', 'gem']], tough()));
			expect(piece(replayed, 'C3')).to.deep.equal({ owner: 'dark', tier: 'gem', cracks: 1 });
		});
	});

	describe('wrapping pulses', () => {
		it('send + rays round the edges', () => {
			const pieces: Piece[] = [['A4', 'light', 'rune'], ['D1', 'light', 'rune']];
			const s = applyAction(lightWith('fire', pieces), castOn('A1'));
			expect(piece(s, 'A4')).to.deep.equal({ owner: 'light', tier: 'gem' });
			expect(piece(s, 'D1')).to.deep.equal({ owner: 'light', tier: 'gem' });
			const flat = applyAction(lightWith('fire', pieces, { wrapPulses: false }), castOn('A1'));
			expect(piece(flat, 'A4')).to.deep.equal({ owner: 'light', tier: 'rune' });
			expect(only(flat, 'Pulse Fired')[0].rays.filter(r => r.end === 'edge')).to.have.length(2);
		});

		it('send × rays round the corners', () => {
			const s = applyAction(lightPair('fire', 'fire', [['D4', 'dark', 'rune'], ['B4', 'dark', 'rune'], ['D2', 'dark', 'rune']]), gem('A1'));
			for (const name of ['D4', 'B4', 'D2']) expect(piece(s, name), name).to.equal(null);
			expect(s.force).to.equal(3);
		});

		it('pass through your own Atoms across an edge, for at most three steps', () => {
			const s = applyAction(lightWith('fire', [['D1', 'light', 'atom'], ['C1', 'light', 'rune']]), castOn('A1'));
			expect(piece(s, 'C1')).to.deep.equal({ owner: 'light', tier: 'gem' });
			// Three of your Atoms in a row: the ray is spent before it could come back to its source.
			const full = applyAction(lightWith('fire', [['B1', 'light', 'atom'], ['C1', 'light', 'atom'], ['D1', 'light', 'atom']]), castOn('A1'));
			const right = only(full, 'Pulse Fired')[0].rays.find(r => r.direction.row === 0 && r.direction.col === 1)!;
			expect(right).to.deep.equal({ direction: { row: 0, col: 1 }, path: [at('B1'), at('C1'), at('D1')], end: 'edge' });
		});

		it('change a piece once when two rays meet on it', () => {
			// Past Light's Atoms, both side rays from A1 meet on C1 and all four diagonals on C3.
			const atoms: Piece[] = ['B1', 'D1', 'B2', 'D4', 'B4', 'D2'].map((name): Piece => [name, 'light', 'atom']);
			const s = applyAction(lightPair('fire', 'fire', [...atoms, ['C1', 'light', 'rune'], ['C3', 'dark', 'rune']]), gem('A1'));
			const rays = only(s, 'Pulse Fired')[0].rays.filter(r => r.end === 'effect');
			const reaching = (name: string) => rays.filter(r => coordName(r.path.at(-1)!) === sq(name)).length;
			expect(reaching('C1')).to.equal(2);
			expect(reaching('C3')).to.equal(4);
			expect(piece(s, 'C1')).to.deep.equal({ owner: 'light', tier: 'gem' });
			expect(piece(s, 'C3')).to.equal(null);
			expect(only(s, 'Piece Evolved')).to.have.length(1);
			expect(only(s, 'Piece Attacked')).to.have.length(1);
			expect(s.force).to.equal(1);
		});

		it('never make an Atommate line wrap', () => {
			// B1 C2 D3 A4 is a diagonal only round the edge.
			const s = applyAction(lightWith('air', [['B1', 'light', 'atom'], ['C2', 'light', 'atom'], ['D3', 'light', 'atom'], ['A4', 'light', 'gem']]), evolveOn('A4'));
			expect(piece(s, 'A4')).to.deep.equal({ owner: 'light', tier: 'atom' });
			expect(s.winReason).to.not.equal('atommate');
		});
	});

	describe('Warp', () => {
		it("takes one die on your Atom's element (a Wild on any of your Atoms) for 3 Force", () => {
			const s = lightWith('fire', [['A2', 'light', 'atom'], ['C1', 'light', 'atom']]);
			expect(legalActions(s).filter(a => a.type === 'warp').map(a => (a.type === 'warp' ? coordName(a.target) : ''))).to.deep.equal([sq('A2')]);
			const done = applyAction(s, { type: 'warp', dieId: 0, target: at('A2') });
			expect(piece(done, 'A2')).to.equal(null);
			expect(done.force).to.equal(3);
			expect(only(done, 'Atom Warped')[0]).to.deep.equal({ player: 'light', dieId: 0, face: 'fire', element: 'fire', position: at('A2') });
			expect(only(done, 'Force Moved')[0]).to.include({ cause: 'warp', from: 0, to: 3 });
			expect(logOf(done.lastEvents)[0].text).to.equal(`Light warps the Atom at ${sq('A2')} with Fire. Force Light 3.`);
			expect(validateAction(s, { type: 'warp', dieId: 0, target: at('C1') })).to.match(/only Warp an Atom on a Fire square/);
			expect(validateAction(lightWith('wild', [['C1', 'light', 'atom']]), { type: 'warp', dieId: 0, target: at('C1') })).to.equal(null);
		});

		it('can win by Forcebreak', () => {
			const s = position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, SPENT, { face: 'water', owner: 'light' }, SPENT], pieces: [['A2', 'light', 'atom']], force: 5 });
			expect(applyAction(s, { type: 'warp', dieId: 0, target: at('A2') })).to.include({ phase: 'game-over', winner: 'light', winReason: 'forcebreak' });
		});

		it("is off with no Force per Warp, and never takes the enemy's Atom", () => {
			const s = lightWith('fire', [['A2', 'light', 'atom']], { warpForce: 0 });
			expect(legalActions(s).some(a => a.type === 'warp')).to.equal(false);
			expect(validateAction(s, { type: 'warp', dieId: 0, target: at('A2') })).to.match(/no Warp/);
			expect(validateAction(lightWith('fire', [['A2', 'dark', 'atom']]), { type: 'warp', dieId: 0, target: at('A2') })).to.match(/your own Atoms/);
		});
	});

	describe('Strike (option)', () => {
		const on = (o: Partial<Options> = {}): Partial<Options> => ({ strike: true, ...o });
		const strikeFrom = (name: string, dieId = 0): Action => ({ type: 'strike', dieId, target: at(name) });

		it("takes one die on your Atom's element: its × rays hit as an Atom's, no + ray fires, and it stays", () => {
			// B2 is Fire. Dark's Gem on C3 is on its diagonal; Light's Rune on B3 is beside it.
			const s = lightWith('fire', [['B2', 'light', 'atom'], ['C3', 'dark', 'gem'], ['B3', 'light', 'rune']], on());
			expect(legalActions(s).filter(a => a.type === 'strike')).to.deep.equal([strikeFrom('B2')]);
			const done = applyAction(s, strikeFrom('B2'));
			expect(piece(done, 'B2')).to.deep.equal({ owner: 'light', tier: 'atom' });
			expect(piece(done, 'C3')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			expect(piece(done, 'B3')).to.deep.equal({ owner: 'light', tier: 'rune' });
			expect(done.force).to.equal(1);
			expect(types(done).slice(0, 4)).to.deep.equal(['Die Used', 'Pulse Fired', 'Piece Attacked', 'Force Moved']);
			expect(only(done, 'Die Used')[0]).to.include({ use: 'strike', tier: 'atom' });
			const pulse = only(done, 'Pulse Fired')[0];
			expect(pulse).to.include({ strike: true, tier: 'atom' });
			expect(pulse.rays.map(r => r.direction.row !== 0 && r.direction.col !== 0)).to.deep.equal([true, true, true, true]);
			expect(logOf(done.lastEvents)[0].text).to.equal(`Light strikes from ${sq('B2')} with Fire. Devolved ${sq('C3')}; Force Light 1.`);
		});

		it('is open only when a × ray would hit: an enemy Atom is out of reach in the tiers, and cracks with toughness', () => {
			const pieces: Piece[] = [['B2', 'light', 'atom'], ['C3', 'dark', 'atom']];
			const tiers = lightWith('fire', pieces, on());
			expect(legalActions(tiers).some(a => a.type === 'strike')).to.equal(false);
			expect(validateAction(tiers, strikeFrom('B2'))).to.match(/would hit/);
			expect(validateAction(lightWith('fire', [['B2', 'light', 'atom']], on()), strikeFrom('B2'))).to.match(/would hit/);
			const done = applyAction(lightWith('fire', pieces, on({ damage: 'toughness' })), strikeFrom('B2'));
			expect(piece(done, 'C3')).to.deep.equal({ owner: 'dark', tier: 'atom', cracks: 1 });
			expect(done.force).to.equal(1);
		});

		it('hits every enemy piece on its diagonals, round the corners and through your Atoms, each hit a Force step', () => {
			// From A1: B2, D4 round one corner, and C3 past Light's Atom on D2 round another.
			const pieces: Piece[] = [['A1', 'light', 'atom'], ['B2', 'dark', 'rune'], ['D4', 'dark', 'gem'], ['D2', 'light', 'atom'], ['C3', 'dark', 'rune']];
			const done = applyAction(lightWith('fire', pieces, on()), strikeFrom('A1'));
			expect(piece(done, 'B2')).to.equal(null);
			expect(piece(done, 'D4')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			expect(piece(done, 'C3')).to.equal(null);
			expect(done.force).to.equal(3);
		});

		it("needs the option, your own Atom and a die of its square's element (or a Wild); Warp stays open beside it", () => {
			const pieces: Piece[] = [['B2', 'light', 'atom'], ['C3', 'dark', 'rune']];
			expect(validateAction(lightWith('fire', pieces), strikeFrom('B2'))).to.match(/no Strike/);
			expect(legalActions(lightWith('fire', pieces)).some(a => a.type === 'strike')).to.equal(false);
			expect(validateAction(lightWith('water', pieces, on()), strikeFrom('B2'))).to.match(/A Water die can only Strike with an Atom on a Water square/);
			expect(validateAction(lightWith('wild', pieces, on()), strikeFrom('B2'))).to.equal(null);
			expect(validateAction(lightWith('fire', [['B2', 'dark', 'atom'], ['C3', 'light', 'rune']], on()), strikeFrom('B2'))).to.match(/your own Atoms/);
			const atomMoves = legalActions(lightWith('fire', pieces, on())).filter(a => a.type === 'warp' || a.type === 'strike');
			expect(atomMoves.map(a => a.type)).to.deep.equal(['warp', 'strike']);
		});

		it('can win by Forcebreak, and replays to the same board', () => {
			const before = position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, SPENT, { face: 'water', owner: 'light' }, SPENT], pieces: [['B2', 'light', 'atom'], ['C3', 'dark', 'rune']], force: 7, options: on() });
			expect(applyAction(before, strikeFrom('B2'))).to.include({ phase: 'game-over', winner: 'light', winReason: 'forcebreak' });
			const s0 = lightWith('fire', [['B2', 'light', 'atom'], ['C3', 'dark', 'gem']], on({ damage: 'toughness' }));
			const done = applyAction(s0, strikeFrom('B2'));
			const replayed = done.lastEvents.reduce((st, e) => evolve(st, e), s0);
			expect(replayed.board).to.deep.equal(done.board);
		});
	});

	describe('the Force and initiative', () => {
		it('holds at its ends, and Forcebreak wins at once with no Cycle Ended', () => {
			const s = applyAction(lightWith('water', [['C1', 'dark', 'gem']], {}), attackOn('C1'));
			expect(s.force).to.equal(1);
			const win = applyAction(position({ step: 0, dice: [{ face: 'water', owner: 'light' }, SPENT, { face: 'fire', owner: 'light' }, SPENT], pieces: [['C1', 'dark', 'gem']], force: 7 }), attackOn('C1'));
			expect(win).to.include({ phase: 'game-over', winner: 'light', winReason: 'forcebreak' });
			expect(types(win).slice(-2)).to.deep.equal(['Force Moved', 'Game Ended']);
			expect(logOf(win.lastEvents).at(-1)!.text).to.equal("The Force reaches 8 on Light's side. Light wins by Forcebreak.");
		});

		it('hands the next cycle to the side the Force favors, alternating while it is even (or always, as an option)', () => {
			const favored = applyAction(lightWith('water', [['C1', 'dark', 'gem']]), attackOn('C1'));
			expect(favored).to.include({ cycle: 2, lead: 'light' });
			const even = applyAction(lightWith('fire'), castOn('A1'));
			expect(even).to.include({ cycle: 2, lead: 'dark' });
			const alternate = applyAction(lightWith('water', [['C1', 'dark', 'gem']], { leadRule: 'alternate' }), attackOn('C1'));
			expect(alternate.lead).to.equal('dark');
		});
	});

	describe('Atommate', () => {
		it('wins at once when an Evolve completes a line of four Atoms, long diagonals included', () => {
			const row: Piece[] = [['A1', 'light', 'atom'], ['B1', 'light', 'atom'], ['C1', 'light', 'atom'], ['D1', 'light', 'gem']];
			const s = applyAction(lightWith('water', row), evolveOn('D1'));
			expect(s).to.include({ phase: 'game-over', winner: 'light', winReason: 'atommate' });
			expect(only(s, 'Game Ended')[0].line).to.deep.equal(['A1', 'B1', 'C1', 'D1'].map(at));
			expect(logOf(s.lastEvents).at(-1)!.text).to.equal(`Light lines up four Atoms, ${sq('A1')} to ${sq('D1')}, and wins by Atommate.`);
			const diagonal: Piece[] = [['A1', 'light', 'atom'], ['B2', 'light', 'atom'], ['C3', 'light', 'atom'], ['D4', 'light', 'gem']];
			expect(applyAction(lightWith('earth', diagonal), evolveOn('D4')).winReason).to.equal('atommate');
		});

		it('needs the option, and four of the same side', () => {
			const pieces: Piece[] = [['A1', 'light', 'atom'], ['B2', 'light', 'atom'], ['C3', 'light', 'atom'], ['D4', 'light', 'gem']];
			expect(applyAction(lightWith('earth', pieces, { atommate: false }), evolveOn('D4')).phase).to.not.equal('game-over');
			const mixed: Piece[] = [['A1', 'light', 'atom'], ['B2', 'dark', 'atom'], ['C3', 'light', 'atom'], ['D4', 'light', 'gem']];
			expect(applyAction(lightWith('earth', mixed), evolveOn('D4')).winReason).to.not.equal('atommate');
		});
	});

	describe('Pull', () => {
		/** Light to act holding Fire (0) and Air (2); Dark holds Water (1) and Earth (3). */
		const twoEach = (force = 0) =>
			position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, { face: 'water', owner: 'dark' }, { face: 'air', owner: 'light' }, { face: 'earth', owner: 'dark' }], force });

		it('spends one die to pull the Force 1, a Wild no further', () => {
			const s = lightWith('fire');
			expect(legalActions(s).filter(a => a.type === 'pull')).to.deep.equal([{ type: 'pull', dieIds: [0] }]);
			const next = applyAction(s, { type: 'pull', dieIds: [0] });
			expect(only(next, 'Dice Pulled')[0]).to.deep.equal({ player: 'light', dieIds: [0], faces: ['fire'], force: 1 });
			expect(only(next, 'Force Moved')[0]).to.include({ cause: 'pull', from: 0, to: 1 });
			expect(logOf(next.lastEvents)[0].text).to.equal('Light pulls +1 with Fire. Force Light 1.');
			const wild = applyAction(lightWith('wild'), { type: 'pull', dieIds: [0] });
			expect(wild.force).to.equal(1);
			expect(logOf(wild.lastEvents)[0].text).to.equal('Light pulls +1 with Wild. Force Light 1.');
		});

		it('pulls with both dice at once, 1 each, in one action', () => {
			const s = twoEach();
			expect(legalActions(s).filter(a => a.type === 'pull')).to.deep.equal([
				{ type: 'pull', dieIds: [0] },
				{ type: 'pull', dieIds: [2] },
				{ type: 'pull', dieIds: [0, 2] },
			]);
			const next = applyAction(s, { type: 'pull', dieIds: [0, 2] });
			expect(next.force).to.equal(2);
			expect(next.dice.filter(d => d.owner === 'light').every(d => d.used)).to.equal(true);
			expect(only(next, 'Dice Pulled')[0]).to.deep.equal({ player: 'light', dieIds: [0, 2], faces: ['fire', 'air'], force: 2 });
			expect(logOf(next.lastEvents)[0].text).to.equal('Light pulls +2 with Fire and Air. Force Light 2.');
			// Light has nothing left this cycle: Dark acts twice in a row.
			expect(next).to.include({ turn: 'dark' });
			const after = applyAction(next, { type: 'pull', dieIds: [1] });
			expect(after.turn).to.equal('dark');
		});

		it('takes one die and keeps the order of play', () => {
			const next = applyAction(twoEach(), { type: 'pull', dieIds: [0] });
			expect(next.dice.find(d => d.id === 2)!.used).to.equal(false);
			expect(next).to.include({ turn: 'dark', step: 1 });
			// Holding a die is always a move, so nobody passes by themselves.
			expect(legalActions(next).filter(a => a.type === 'pull')).to.deep.equal([
				{ type: 'pull', dieIds: [1] },
				{ type: 'pull', dieIds: [3] },
				{ type: 'pull', dieIds: [1, 3] },
			]);
		});

		it('can win by Forcebreak', () => {
			expect(applyAction(twoEach(6), { type: 'pull', dieIds: [0, 2] })).to.include({ phase: 'game-over', winner: 'light', winReason: 'forcebreak' });
			expect(applyAction(twoEach(7), { type: 'pull', dieIds: [2] })).to.include({ phase: 'game-over', winner: 'light', winReason: 'forcebreak' });
		});

		it('pulls as far as the setup says, and only with dice you hold', () => {
			expect(applyAction(twoEach(), { type: 'pull', dieIds: [0, 2] }, ).force).to.equal(2);
			expect(applyAction(lightWith('fire', [], { pullForce: 2 }), { type: 'pull', dieIds: [0] }).force).to.equal(2);
			expect(applyAction(lightWith('fire', [], { pullForce: 0 }), { type: 'pull', dieIds: [0] }).force).to.equal(0);
			expect(validateAction(lightWith('fire'), { type: 'pull', dieIds: [1] })).to.match(/do not hold/);
			expect(validateAction(twoEach(), { type: 'pull', dieIds: [0, 1] })).to.match(/do not hold/);
			expect(validateAction(twoEach(), { type: 'pull', dieIds: [0, 0] } as never)).to.match(/one die, or both/);
			expect(validateAction(twoEach(), { type: 'pull', dieIds: [] } as never)).to.match(/one die, or both/);
		});
	});

	describe('the end', () => {
		/** Dark's last action of a cycle (a Wild Cast on D4). */
		const endOfRound = (pieces: Piece[] = [], options: Partial<Options> = {}, supply = { light: 5, dark: 5 }, cycle = 1) => {
			const s = position({
				step: 3,
				dice: [{ ...SPENT, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, { face: 'wild', owner: 'dark' }],
				pieces,
				options: { atommate: false, ...options },
				cycle,
			});
			s.supply = { ...supply };
			return s;
		};
		const placeD4 = castOn('D4', 3);

		it('ends on Atoms when a supply is empty at the end of the cycle; ties are draws whatever the Force', () => {
			const won = endOfRound([['A1', 'light', 'atom'], ['B1', 'light', 'atom'], ['C1', 'dark', 'atom']], {}, { light: 0, dark: 4 });
			won.force = -3;
			const end = applyAction(won, placeD4);
			expect(end).to.include({ winner: 'light', winReason: 'atoms' });
			expect(only(end, 'Game Ended')[0]).to.include({ ending: 'supply' });
			expect(only(end, 'Game Ended')[0].atoms).to.deep.equal({ light: 2, dark: 1 });
			expect(types(end).slice(-2)).to.deep.equal(['Cycle Ended', 'Game Ended']);
			const tie = endOfRound([['A1', 'light', 'atom'], ['C1', 'dark', 'atom']], {}, { light: 0, dark: 4 });
			tie.force = 3;
			expect(applyAction(tie, placeD4).winner).to.equal('draw');
		});

		it('ends after the cycle cap and on a full board, each only when set', () => {
			expect(only(applyAction(endOfRound([], {}, undefined, 12), placeD4), 'Game Ended')[0]).to.include({ ending: 'cycle-cap' });
			expect(applyAction(endOfRound([], { cycleCap: 0 }, undefined, 12), placeD4).cycle).to.equal(13);
			const names = ['A1', 'B1', 'C1', 'D1', 'A2', 'B2', 'C2', 'D2', 'A3', 'B3', 'C3', 'D3', 'A4', 'B4', 'C4'];
			const atoms = names.map((name, i): Piece => [name, i % 2 ? 'dark' : 'light', 'atom']);
			expect(only(applyAction(endOfRound(atoms), placeD4), 'Game Ended')[0]).to.include({ ending: 'full-board' });
			expect(applyAction(endOfRound(atoms, { fullBoardEnds: false }), placeD4).phase).to.equal('draft');
		});

		it('knows when a side could never act again', () => {
			const s = position({ step: 0, dice: [{ face: 'fire', owner: 'light' }] });
			s.supply.light = 0;
			expect(canEverAct(s, 'light')).to.equal(false);
			s.board[0][0].piece = { owner: 'light', tier: 'atom' };
			expect(canEverAct(s, 'light')).to.equal(true, 'a Warp');
			expect(canEverAct({ ...s, options: { ...s.options, warpForce: 0 } }, 'light')).to.equal(false);
		});
	});

	describe('events', () => {
		it('opens a game with Game Started, Cycle Started and the first roll', () => {
			const s = createGame(7);
			expect(types(s)).to.deep.equal(['Game Started', 'Cycle Started', 'Dice Rolled', 'Turn Started']);
			expect(only(s, 'Turn Started')).to.deep.equal([{ player: 'light', phase: 'draft', step: 0 }]);
			expect(only(s, 'Cycle Started')).to.deep.equal([{ cycle: 1, lead: 'light' }]);
			expect(only(s, 'Dice Rolled')[0].faces).to.deep.equal(s.dice.map(d => d.face));
			expect(only(s, 'Game Started')[0].seed).to.equal(7);
		});

		it('orders a Cast: Piece Cast, Pulse Fired, then each effect in ray order', () => {
			const s = applyAction(lightWith('fire', [['B1', 'light', 'gem'], ['A2', 'light', 'rune'], ['C1', 'dark', 'rune']]), castOn('B2'));
			expect(types(s).slice(0, 4)).to.deep.equal(['Piece Cast', 'Pulse Fired', 'Piece Evolved', 'Piece Evolved']);
			expect(s.lastEffects.slice(0, 3)).to.deep.equal([
				{ position: at('B2'), kind: 'cast', tier: 'rune' },
				{ position: at('B1'), kind: 'evolved', tier: 'atom' },
				{ position: at('A2'), kind: 'evolved', tier: 'gem' },
			]);
		});

		it('carries enough to rebuild the board and the Force through whole bot games', () => {
			for (let seed = 0; seed < 12; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed);
				for (let i = 0; i < 500 && s.phase !== 'game-over'; i++) {
					const next = applyAction(s, chooseBotAction(s, rng));
					const folded = next.lastEvents.reduce(evolve, s);
					expect(folded.board, `seed ${seed} step ${i}`).to.deep.equal(next.board);
					expect(folded.force).to.equal(next.force);
					expect(next.lastEvents.at(-1)!.type === 'Game Ended').to.equal(next.phase === 'game-over');
					expect(next.lastEffects).to.deep.equal(effectsOf(next.lastEvents));
					s = next;
				}
				expect(s.phase).to.equal('game-over');
			}
		});
	});

	describe('full games', () => {
		const variants: Partial<Options>[] = [
			{},
			{ conduction: false },
			{ startAtoms: 'mirrored', leadRule: 'alternate' },
			{ fullBoardEnds: false, cycleCap: 0 },
			{ castOnElement: false },
			{ warpForce: 0, pullForce: 0 },
			{ wrapPulses: false },
			{ atommate: false, forceTarget: 4 },
			{ layout: 'quadrants', draftOrder: 'alternate' },
			{ layout: 'pinwheel', firstLead: 'random' },
			{ strike: true, damage: 'toughness' },
			{ strike: true, warpForce: 0 },
		];
		const play = (seed: number, pick: (s: State, rng: () => number) => Action, options: Partial<Options>): State => {
			const rng = mulberry32(seed);
			let s = createGame(seed, options);
			for (let i = 0; i < 1500 && s.phase !== 'game-over'; i++) s = applyAction(s, pick(s, rng));
			return s;
		};

		it('finishes every game when both sides make random legal moves', () => {
			for (let seed = 0; seed < 120; seed++) {
				const end = play(seed, (s, rng) => {
					const actions = legalActions(s);
					return actions[Math.floor(rng() * actions.length)];
				}, variants[seed % variants.length]);
				expect(end.phase, `seed ${seed}`).to.equal('game-over');
				expect(end.winner, `seed ${seed}`).to.not.equal(null);
			}
		});

		it('finishes bot-versus-bot games under each option', () => {
			for (let seed = 0; seed < 18; seed++) {
				const end = play(seed, (s, rng) => chooseBotAction(s, rng), variants[seed % variants.length]);
				expect(end.phase, `seed ${seed}`).to.equal('game-over');
			}
		});
	});

	describe('event sourcing', () => {
		/** The state without the per-action fields, which describe a step rather than the position. */
		const positionOf = (s: State) => ({ ...s, lastEvents: [], lastEffects: [] });

		it('rebuilds every state by folding its events, and whole games by replay', () => {
			const variants: Partial<Options>[] = [{}, { layout: 'quadrants' }, { layout: 'pinwheel', draftOrder: 'alternate' }, { conduction: false, castOnElement: false }, { startAtoms: 'mirrored', leadRule: 'alternate', cycleCap: 0, fullBoardEnds: false }];
			for (let seed = 0; seed < 30; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed, variants[seed % variants.length]);
				const stream = [...s.lastEvents];
				expect(positionOf(replay(stream))).to.deep.equal(positionOf(s));
				for (let i = 0; i < 500 && s.phase !== 'game-over'; i++) {
					const actions = legalActions(s);
					const action = seed % 2 ? chooseBotAction(s, rng) : actions[Math.floor(rng() * actions.length)];
					const next = applyAction(s, action);
					const folded = next.lastEvents.reduce(evolve, s);
					expect(positionOf(folded), `seed ${seed} step ${i}`).to.deep.equal(positionOf(next));
					expect(folded.lastEvents.slice(-next.lastEvents.length)).to.deep.equal(next.lastEvents);
					stream.push(...next.lastEvents);
					s = next;
				}
				expect(positionOf(replay(stream)), `seed ${seed}`).to.deep.equal(positionOf(s));
			}
		});

		it('leaves the state it folds onto untouched', () => {
			const s = createGame(3);
			const before = JSON.stringify(s);
			evolve(s, { type: 'Force Moved', payload: { player: 'light', from: 0, to: 1, cause: 'attack' } });
			expect(JSON.stringify(s)).to.equal(before);
		});

		it('projects the log from events, one line per decision with its effects', () => {
			const s = position({
				step: 1,
				dice: [{ ...SPENT, owner: 'light' }, { face: 'fire', owner: 'dark' }, { ...SPENT, owner: 'light' }, SPENT],
				pieces: [['A1', 'light', 'rune'], ['B2', 'dark', 'rune']],
			});
			const lines = logOf(applyAction(s, castOn('A2', 1)).lastEvents).map(l => l.text);
			expect(lines[0]).to.equal(`Dark casts a Rune on ${sq('A2')} with Fire. Evolved ${sq('B2')}.`);
			expect(lines[1]).to.match(/^Cycle 2: Dark leads\. Rolled \w+, \w+, \w+, \w+\.$/);
		});
	});
});
