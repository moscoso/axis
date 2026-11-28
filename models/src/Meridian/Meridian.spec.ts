import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { canEverAct } from './crystals';
import { effectsOf, MeridianEventOf, MeridianEventType } from './events';
import { evolve, replay } from './evolve';
import { logOf } from './log';
import { applyAction, coordName, createGame, inscribeOrder, legalActions, validateAction } from './rules';
import { Action, Element, ELEMENTS, Face, FACES, Options, Position, PRESETS, RuneState, State } from './types';

/**
 * A square by its internal test name: "B2" → { row: 1, col: 1 } (column A–D,
 * row from the top + 1). These names predate the chess-style names players see
 * (A1 at Light's bottom left); `sq` turns one into what the game shows.
 */
const at = (name: string): Position => ({ row: Number(name[1]) - 1, col: 'ABCD'.indexOf(name[0]) });
const sq = (name: string): string => coordName(at(name));

type Piece = [string, PlayerSide, RuneState | 'crystal'];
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
const position = (spec: { step: number; dice: DieSpec[]; pieces?: Piece[]; rift?: number; round?: number; options?: Partial<Options> }): State => {
	const s = createGame(1, { startCrystals: 'none', firstLead: 'light', ...spec.options });
	for (const cell of s.board.flat()) Object.assign(cell, { region: MAP[cell.position.row][cell.position.col], rune: null, crystal: null });
	s.phase = 'inscribe';
	s.lead = 'light';
	s.round = spec.round ?? 1;
	s.step = spec.step;
	s.turn = inscribeOrder(s)[spec.step];
	s.dice = spec.dice.map((d, id) => ({ id, face: d.face, owner: d.owner, used: d.used ?? false }));
	s.rift = spec.rift ?? 0;
	for (const [name, owner, what] of spec.pieces ?? []) {
		const cell = s.board[at(name).row][at(name).col];
		if (what === 'crystal') cell.crystal = owner;
		else cell.rune = { owner, state: what };
	}
	return s;
};
/** Light to act with die 0; every other die is spent, so the cycle ends after it. */
const lightWith = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces, options });
/** Light to act with a pair: dice 0 and 2. */
const lightPair = (a: Face, b: Face, pieces: Piece[] = [], options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face: a, owner: 'light' }, SPENT, { face: b, owner: 'light' }, SPENT], pieces, options });
const rune = (s: State, name: string) => s.board[at(name).row][at(name).col].rune;
const crystalAt = (s: State, name: string) => s.board[at(name).row][at(name).col].crystal;
const place = (name: string, dieId = 0): Action => ({ type: 'place', dieId, target: at(name) });
const target = (name: string, dieId = 0): Action => ({ type: 'target', dieId, target: at(name) });
const gem = (name: string): Action => ({ type: 'build', dieIds: [0, 2], target: at(name) });

describe('Meridian', () => {
	describe('setup', () => {
		it('deals four squares of each element, 9 Runes and an Atom each, Light leading cycle 1, and element and Wild dice', () => {
			const s = createGame(1);
			expect(s.options).to.deep.equal(PRESETS['v3.8']);
			for (const element of ELEMENTS) expect(s.board.flat().filter(c => c.region === element)).to.have.length(4);
			expect(s.supply).to.deep.equal({ light: 9, dark: 9 });
			expect(s.board.flat().filter(c => c.crystal).map(c => c.crystal).sort()).to.deep.equal(['dark', 'light']);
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
				const s = createGame(seed, { startCrystals: 'mirrored' });
				const light = s.board.flat().find(c => c.crystal === 'light')!.position;
				const dark = s.board.flat().find(c => c.crystal === 'dark')!.position;
				expect(dark).to.deep.equal({ row: 3 - light.row, col: 3 - light.col });
			}
			expect(createGame(1, { startCrystals: 'none' }).board.flat().some(c => c.crystal)).to.equal(false);
			for (const layout of ['quadrants', 'pinwheel'] as const) {
				const s = createGame(4, { layout });
				for (const element of ELEMENTS) expect(s.board.flat().filter(c => c.region === element)).to.have.length(4);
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
			expect(s.phase).to.equal('inscribe');
		});

		it('alternates lead, other, lead, other in the alternate variant', () => {
			let s = createGame(1, { draftOrder: 'alternate' });
			for (const id of [0, 1, 2]) s = applyAction(s, { type: 'draft', dieId: id });
			expect(s.dice.map(d => d.owner)).to.deep.equal(['light', 'dark', 'light', 'dark']);
		});

		it('lets whoever picked first act first after a snake draft, alternating', () => {
			const order = (lead: PlayerSide, draftOrder: Options['draftOrder']) => inscribeOrder({ lead, options: { ...PRESETS['v3.8'], draftOrder } });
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
			const s = applyAction(lightWith('fire'), place('A1'));
			expect(rune(s, 'A1')).to.deep.equal({ owner: 'light', state: 'exhausted' });
			expect(s.supply.light).to.equal(8);
			const water = lightWith('water');
			expect(legalActions(water).filter(a => a.type === 'place').map(a => (a.type === 'place' ? coordName(a.target) : ''))).to.have.members(['C1', 'D1', 'C2', 'D2'].map(sq));
			expect(validateAction(water, place('A1'))).to.match(/only Cast on Water squares/);
			expect(legalActions(lightWith('wild')).filter(a => a.type === 'place')).to.have.length(16);
			expect(validateAction(lightWith('water', [], { castOnElement: false }), place('A1'))).to.equal(null);
		});

		it("fires a Rune's pulse: four + rays that Evolve, since nothing is below a Rune", () => {
			const pieces: Piece[] = [['B1', 'light', 'exhausted'], ['A2', 'light', 'active'], ['B2', 'dark', 'exhausted']];
			const s = applyAction(lightWith('fire', pieces), place('A1'));
			const pulses = only(s, 'Pulse Fired');
			expect(pulses).to.have.length(1, 'pieces a pulse changes never pulse in turn');
			expect(pulses[0].shape).to.equal('rune');
			expect(pulses[0].rays.every(r => r.direction.row === 0 || r.direction.col === 0)).to.equal(true);
			expect(rune(s, 'B1')!.state).to.equal('active', 'Rune → Gem');
			expect(crystalAt(s, 'A2')).to.equal('light', 'Gem → Atom');
			expect(rune(s, 'B2')).to.deep.equal({ owner: 'dark', state: 'exhausted' }, 'a Rune attacks nothing');
			expect(s.rift).to.equal(0);
			expect(logOf(s.lastEvents)[0].text).to.equal(`Light casts a Rune on ${sq('A1')} with Fire. Evolved ${sq('B1')}; Evolved ${sq('A2')}.`);
		});

		it("Casts a Gem with a pair on its element's squares; a Gem's × breaks Runes but not Gems", () => {
			// B2 is a Fire square: C2 is beside it, A1 and C3 on its diagonals.
			const pieces: Piece[] = [['C2', 'light', 'exhausted'], ['C3', 'dark', 'exhausted'], ['A1', 'dark', 'active']];
			const s = applyAction(lightPair('fire', 'wild', pieces), gem('B2'));
			expect(rune(s, 'B2')).to.deep.equal({ owner: 'light', state: 'active' });
			expect(only(s, 'Rune Placed')[0]).to.include({ dieId: 0, pairDieId: 2, element: 'fire', state: 'active' });
			expect(s.supply.light).to.equal(8);
			expect(only(s, 'Pulse Fired')[0].shape).to.equal('gem');
			expect(rune(s, 'C2')!.state).to.equal('active', '+ evolves your Rune');
			expect(rune(s, 'C3')).to.equal(null, '× breaks their Rune');
			expect(s.lost.dark).to.equal(1);
			expect(rune(s, 'A1')).to.deep.equal({ owner: 'dark', state: 'active' }, 'a Gem cannot attack a Gem');
			expect(s.rift).to.equal(1);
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
				['B2', 'light', 'active'],
				['A1', 'dark', 'active'],
				['C1', 'dark', 'crystal'],
				['C3', 'dark', 'exhausted'],
				['B1', 'light', 'exhausted'],
				['A2', 'dark', 'active'],
			];
			const s = applyAction(lightWith('fire', pieces), target('B2'));
			expect(crystalAt(s, 'B2')).to.equal('light', 'Gem → Atom');
			expect(only(s, 'Pulse Fired')[0].shape).to.equal('atom');
			expect(rune(s, 'A1')).to.deep.equal({ owner: 'dark', state: 'exhausted' }, 'an Atom knocks a Gem down');
			expect(crystalAt(s, 'C1')).to.equal('dark', 'but never an Atom');
			expect(rune(s, 'C3')).to.equal(null, 'and breaks a Rune');
			expect(rune(s, 'B1')!.state).to.equal('active', '+ evolves your Rune');
			expect(rune(s, 'A2')).to.deep.equal({ owner: 'dark', state: 'active' }, '+ never attacks');
			expect(s.rift).to.equal(2);
			expect(logOf(s.lastEvents)[0].text).to.match(new RegExp(`^Light evolves ${sq('B2')} with Fire\\. `));
			// A Rune Evolved to a Gem attacks as a Gem: their Rune, not their Gem.
			const g = applyAction(lightWith('fire', [['B2', 'light', 'exhausted'], ['A1', 'dark', 'active'], ['C3', 'dark', 'exhausted']]), target('B2'));
			expect(rune(g, 'B2')).to.deep.equal({ owner: 'light', state: 'active' });
			expect(rune(g, 'A1')!.state).to.equal('active');
			expect(rune(g, 'C3')).to.equal(null);
			expect(g.rift).to.equal(1);
			expect(validateAction(lightWith('wild', [['A1', 'light', 'crystal']]), target('A1'))).to.match(/top tier/);
		});

		it('Attacks any enemy piece one tier down, Atoms included, for 1 Force and no pulse', () => {
			const atom = applyAction(lightWith('water', [['C1', 'dark', 'crystal']]), target('C1'));
			expect(rune(atom, 'C1')).to.deep.equal({ owner: 'dark', state: 'active' }, 'Atom → Gem');
			expect(atom.rift).to.equal(1);
			expect(only(atom, 'Pulse Fired')).to.have.length(0);
			expect(logOf(atom.lastEvents)[0].text).to.equal(`Light attacks ${sq('C1')} with Water. Devolved ${sq('C1')}; Force Light 1.`);
			const gemDown = applyAction(lightWith('water', [['C1', 'dark', 'active']]), target('C1'));
			expect(rune(gemDown, 'C1')).to.deep.equal({ owner: 'dark', state: 'exhausted' });
			const broke = applyAction(lightWith('wild', [['A1', 'dark', 'exhausted']]), target('A1'));
			expect(rune(broke, 'A1')).to.equal(null);
			expect(broke.lost.dark).to.equal(1);
			expect(logOf(broke.lastEvents)[0].text).to.equal(`Light attacks ${sq('A1')} with Wild. Broke ${sq('A1')}; Force Light 1.`);
			expect(validateAction(lightWith('fire', [['C1', 'dark', 'crystal']]), target('C1'))).to.match(/Fire squares/);
			expect(applyAction(lightWith('water', [['C1', 'dark', 'crystal']], { strikeRift: 2 }), target('C1')).rift).to.equal(2);
		});
	});

	describe('pulses', () => {
		it('pass through your own Atoms and act only on the first square after them', () => {
			const s = applyAction(
				lightPair('fire', 'fire', [
					// East: through two Atoms, then Evolves D1 into an Atom.
					['B1', 'light', 'crystal'],
					['C1', 'light', 'crystal'],
					['D1', 'light', 'active'],
					// South: Dark's Atom on A3 stops the ray, so A4 is untouched.
					['A2', 'light', 'crystal'],
					['A3', 'dark', 'crystal'],
					['A4', 'light', 'exhausted'],
					// South-east: through B2, breaks C3; D4 beyond is untouched.
					['B2', 'light', 'crystal'],
					['C3', 'dark', 'exhausted'],
					['D4', 'dark', 'exhausted'],
				]),
				gem('A1')
			);
			expect(crystalAt(s, 'D1')).to.equal('light');
			expect(crystalAt(s, 'A3')).to.equal('dark');
			expect(rune(s, 'A4')).to.deep.equal({ owner: 'light', state: 'exhausted' });
			expect(rune(s, 'C3')).to.equal(null);
			expect(rune(s, 'D4')).to.deep.equal({ owner: 'dark', state: 'exhausted' });
			const rays = only(s, 'Pulse Fired')[0].rays;
			const ray = (row: number, col: number) => rays.find(r => r.direction.row === row && r.direction.col === col)!;
			expect(ray(0, 1)).to.deep.equal({ direction: { row: 0, col: 1 }, path: [at('B1'), at('C1'), at('D1')], end: 'effect' });
			expect(ray(1, 0)).to.deep.equal({ direction: { row: 1, col: 0 }, path: [at('A2'), at('A3')], end: 'blocked' });
			expect(ray(1, 1)).to.deep.equal({ direction: { row: 1, col: 1 }, path: [at('B2'), at('C3')], end: 'effect' });
			expect(ray(0, -1)).to.deep.equal({ direction: { row: 0, col: -1 }, path: [], end: 'edge' });
		});

		it('stop at an empty square, and every Atom is a wall without conduction', () => {
			const gap = applyAction(lightWith('fire', [['B1', 'light', 'crystal'], ['D1', 'light', 'exhausted']]), place('A1'));
			expect(rune(gap, 'D1')).to.deep.equal({ owner: 'light', state: 'exhausted' });
			const off = applyAction(lightWith('fire', [['B1', 'light', 'crystal'], ['C1', 'light', 'exhausted']], { conduction: false }), place('A1'));
			expect(rune(off, 'C1')).to.deep.equal({ owner: 'light', state: 'exhausted' });
		});

		it('never let a new Atom conduct the pulse that made it', () => {
			const s = applyAction(lightWith('fire', [['B1', 'light', 'active'], ['C1', 'light', 'exhausted']]), place('A1'));
			expect(crystalAt(s, 'B1')).to.equal('light');
			expect(rune(s, 'C1')).to.deep.equal({ owner: 'light', state: 'exhausted' });
		});
	});

	describe('Warp', () => {
		it("sacrifices your Atom on the pair's element's square for 2 Force; two Wilds take any Atom", () => {
			const s = lightPair('fire', 'wild', [['A2', 'light', 'crystal'], ['C1', 'light', 'crystal']]);
			expect(legalActions(s).filter(a => a.type === 'transmute').map(a => (a.type === 'transmute' ? coordName(a.target) : ''))).to.deep.equal([sq('A2')]);
			const done = applyAction(s, { type: 'transmute', dieIds: [0, 2], target: at('A2') });
			expect(crystalAt(done, 'A2')).to.equal(null);
			expect(done.rift).to.equal(2);
			expect(only(done, 'Rift Moved')[0]).to.include({ cause: 'transmute' });
			expect(logOf(done.lastEvents)[0].text).to.equal(`Light warps the Atom at ${sq('A2')} with a Fire pair. Force Light 2.`);
			expect(validateAction(s, { type: 'transmute', dieIds: [0, 2], target: at('C1') })).to.match(/not on a Fire square/);
			const wilds = lightPair('wild', 'wild', [['C1', 'light', 'crystal']]);
			expect(validateAction(wilds, { type: 'transmute', dieIds: [0, 2], target: at('C1') })).to.equal(null);
		});

		it('is off with no Force per Warp', () => {
			const s = lightPair('fire', 'fire', [['A2', 'light', 'crystal']], { transmuteRift: 0 });
			expect(legalActions(s).some(a => a.type === 'transmute')).to.equal(false);
			expect(validateAction(s, { type: 'transmute', dieIds: [0, 2], target: at('A2') })).to.match(/no Warp/);
		});
	});

	describe('the Force and initiative', () => {
		it('holds at its ends, and Forcebreak wins at once with no Round Ended', () => {
			const s = applyAction(lightWith('water', [['C1', 'dark', 'active']], {}), target('C1'));
			expect(s.rift).to.equal(1);
			const win = applyAction(position({ step: 0, dice: [{ face: 'water', owner: 'light' }, SPENT, { face: 'fire', owner: 'light' }, SPENT], pieces: [['C1', 'dark', 'active']], rift: 7 }), target('C1'));
			expect(win).to.include({ phase: 'game-over', winner: 'light', winReason: 'rift-break' });
			expect(types(win).slice(-2)).to.deep.equal(['Rift Moved', 'Game Ended']);
			expect(logOf(win.lastEvents).at(-1)!.text).to.equal("The Force reaches 8 on Light's side. Light wins by Forcebreak.");
		});

		it('hands the next cycle to the side the Force favors, alternating while it is even (or always, as an option)', () => {
			const favored = applyAction(lightWith('water', [['C1', 'dark', 'active']]), target('C1'));
			expect(favored).to.include({ round: 2, lead: 'light' });
			const even = applyAction(lightWith('fire'), place('A1'));
			expect(even).to.include({ round: 2, lead: 'dark' });
			const alternate = applyAction(lightWith('water', [['C1', 'dark', 'active']], { leadRule: 'alternate' }), target('C1'));
			expect(alternate.lead).to.equal('dark');
		});
	});

	describe('Atommate', () => {
		it('wins at once when an Evolve completes a line of four Atoms, long diagonals included', () => {
			const row: Piece[] = [['A1', 'light', 'crystal'], ['B1', 'light', 'crystal'], ['C1', 'light', 'crystal'], ['D1', 'light', 'active']];
			const s = applyAction(lightWith('water', row), target('D1'));
			expect(s).to.include({ phase: 'game-over', winner: 'light', winReason: 'alignment' });
			expect(only(s, 'Game Ended')[0].line).to.deep.equal(['A1', 'B1', 'C1', 'D1'].map(at));
			expect(logOf(s.lastEvents).at(-1)!.text).to.equal(`Light lines up four Atoms, ${sq('A1')} to ${sq('D1')}, and wins by Atommate.`);
			const diagonal: Piece[] = [['A1', 'light', 'crystal'], ['B2', 'light', 'crystal'], ['C3', 'light', 'crystal'], ['D4', 'light', 'active']];
			expect(applyAction(lightWith('earth', diagonal), target('D4')).winReason).to.equal('alignment');
		});

		it('needs the option, and four of the same side', () => {
			const pieces: Piece[] = [['A1', 'light', 'crystal'], ['B2', 'light', 'crystal'], ['C3', 'light', 'crystal'], ['D4', 'light', 'active']];
			expect(applyAction(lightWith('earth', pieces, { alignmentWin: false }), target('D4')).phase).to.not.equal('game-over');
			const mixed: Piece[] = [['A1', 'light', 'crystal'], ['B2', 'dark', 'crystal'], ['C3', 'light', 'crystal'], ['D4', 'light', 'active']];
			expect(applyAction(lightWith('earth', mixed), target('D4')).winReason).to.not.equal('alignment');
		});
	});

	describe('Pass', () => {
		/** Every Water square (C1, D1, C2, D2) holds Light's own Atom. */
		const WATER_ATOMS: Piece[] = [['C1', 'light', 'crystal'], ['D1', 'light', 'crystal'], ['C2', 'light', 'crystal'], ['D2', 'light', 'crystal']];
		const opts = { transmuteRift: 0 };

		it('spends every die held, for 1 Force each', () => {
			const s = position({ step: 0, dice: [{ face: 'water', owner: 'light' }, SPENT, { face: 'water', owner: 'light' }, SPENT], pieces: WATER_ATOMS, options: opts });
			expect(legalActions(s)).to.deep.equal([{ type: 'pass', dieId: 0 }]);
			const next = applyAction(s, { type: 'pass', dieId: 0 });
			expect(only(next, 'Dice Passed')[0]).to.deep.equal({ player: 'light', dieIds: [0, 2], faces: ['water', 'water'], auto: false });
			expect(only(next, 'Rift Moved')[0]).to.include({ cause: 'pass', from: 0, to: 2 });
			expect(logOf(next.lastEvents)[0].text).to.equal('Light passes 2 dice (Water, Water). Force Light 2.');
		});

		it('can be chosen on any turn, or only with no move at all', () => {
			const free = lightWith('fire');
			expect(legalActions(free).at(-1)).to.deep.equal({ type: 'pass', dieId: 0 });
			expect(legalActions(free).filter(a => a.type === 'pass')).to.have.length(1);
			expect(applyAction(free, { type: 'pass', dieId: 0 }).rift).to.equal(1);
			const stuck = lightWith('fire', [], { passAnytime: false });
			expect(legalActions(stuck).some(a => a.type === 'pass')).to.equal(false);
			expect(validateAction(stuck, { type: 'pass', dieId: 0 })).to.match(/no move at all/);
		});

		it("happens by itself when a player's turn comes with no move, and can win by Forcebreak", () => {
			const dice: DieSpec[] = [{ ...SPENT, owner: 'light' }, { face: 'fire', owner: 'dark' }, { face: 'water', owner: 'light' }, SPENT];
			const next = applyAction(position({ step: 1, dice, pieces: WATER_ATOMS, options: opts }), place('A1', 1));
			expect(only(next, 'Dice Passed')[0]).to.include({ player: 'light', auto: true });
			expect(logOf(next.lastEvents).some(l => l.text.startsWith('Light has no move and passes the Water die.'))).to.equal(true);
			expect(next.rift).to.equal(1);
			const win = applyAction(position({ step: 1, dice, pieces: WATER_ATOMS, options: opts, rift: 7 }), place('A1', 1));
			expect(win).to.include({ phase: 'game-over', winner: 'light', winReason: 'rift-break' });
		});

		it('moves nothing with no Force per Pass', () => {
			const s = position({ step: 0, dice: [{ face: 'water', owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces: WATER_ATOMS, options: { ...opts, passForce: 0 } });
			expect(applyAction(s, { type: 'pass', dieId: 0 }).rift).to.equal(0);
		});
	});

	describe('the end', () => {
		/** Dark's last action of a cycle (a Wild Cast on D4). */
		const endOfRound = (pieces: Piece[] = [], options: Partial<Options> = {}, supply = { light: 5, dark: 5 }, round = 1) => {
			const s = position({
				step: 3,
				dice: [{ ...SPENT, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, { face: 'wild', owner: 'dark' }],
				pieces,
				options: { alignmentWin: false, ...options },
				round,
			});
			s.supply = { ...supply };
			return s;
		};
		const placeD4 = place('D4', 3);

		it('ends on Atoms when a supply is empty at the end of the cycle; ties are draws whatever the Force', () => {
			const won = endOfRound([['A1', 'light', 'crystal'], ['B1', 'light', 'crystal'], ['C1', 'dark', 'crystal']], {}, { light: 0, dark: 4 });
			won.rift = -3;
			const end = applyAction(won, placeD4);
			expect(end).to.include({ winner: 'light', winReason: 'crystals' });
			expect(only(end, 'Game Ended')[0]).to.include({ ending: 'supply' });
			expect(only(end, 'Game Ended')[0].crystals).to.deep.equal({ light: 2, dark: 1 });
			expect(types(end).slice(-2)).to.deep.equal(['Round Ended', 'Game Ended']);
			const tie = endOfRound([['A1', 'light', 'crystal'], ['C1', 'dark', 'crystal']], {}, { light: 0, dark: 4 });
			tie.rift = 3;
			expect(applyAction(tie, placeD4).winner).to.equal('draw');
		});

		it('ends after the cycle cap and on a full board, each only when set', () => {
			expect(only(applyAction(endOfRound([], {}, undefined, 12), placeD4), 'Game Ended')[0]).to.include({ ending: 'round-cap' });
			expect(applyAction(endOfRound([], { roundCap: 0 }, undefined, 12), placeD4).round).to.equal(13);
			const names = ['A1', 'B1', 'C1', 'D1', 'A2', 'B2', 'C2', 'D2', 'A3', 'B3', 'C3', 'D3', 'A4', 'B4', 'C4'];
			const atoms = names.map((name, i): Piece => [name, i % 2 ? 'dark' : 'light', 'crystal']);
			expect(only(applyAction(endOfRound(atoms), placeD4), 'Game Ended')[0]).to.include({ ending: 'full-board' });
			expect(applyAction(endOfRound(atoms, { fullBoardEnds: false }), placeD4).phase).to.equal('draft');
		});

		it('knows when a side could never act again', () => {
			const s = position({ step: 0, dice: [{ face: 'fire', owner: 'light' }] });
			s.supply.light = 0;
			expect(canEverAct(s, 'light')).to.equal(false);
			s.board[0][0].crystal = 'light';
			expect(canEverAct(s, 'light')).to.equal(true, 'a Warp');
			expect(canEverAct({ ...s, options: { ...s.options, transmuteRift: 0 } }, 'light')).to.equal(false);
		});
	});

	describe('events', () => {
		it('opens a game with Game Started, Round Started and the first roll', () => {
			const s = createGame(7);
			expect(types(s)).to.deep.equal(['Game Started', 'Round Started', 'Dice Rolled', 'Turn Started']);
			expect(only(s, 'Turn Started')).to.deep.equal([{ player: 'light', phase: 'draft', step: 0 }]);
			expect(only(s, 'Round Started')).to.deep.equal([{ round: 1, lead: 'light' }]);
			expect(only(s, 'Dice Rolled')[0].faces).to.deep.equal(s.dice.map(d => d.face));
			expect(only(s, 'Game Started')[0].seed).to.equal(7);
		});

		it('orders a Cast: Rune Placed, Pulse Fired, then each effect in ray order', () => {
			const s = applyAction(lightWith('fire', [['B1', 'light', 'active'], ['A2', 'light', 'exhausted'], ['C1', 'dark', 'exhausted']]), place('B2'));
			expect(types(s).slice(0, 4)).to.deep.equal(['Rune Placed', 'Pulse Fired', 'Rune Crystallized', 'Rune Charged']);
			expect(s.lastEffects.slice(0, 3)).to.deep.equal([
				{ position: at('B2'), kind: 'placed' },
				{ position: at('B1'), kind: 'crystallized' },
				{ position: at('A2'), kind: 'charged' },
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
					expect(folded.rift).to.equal(next.rift);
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
			{ startCrystals: 'mirrored', leadRule: 'alternate' },
			{ fullBoardEnds: false, roundCap: 0 },
			{ castOnElement: false },
			{ transmuteRift: 0, passForce: 0 },
			{ alignmentWin: false, riftTarget: 4 },
			{ layout: 'quadrants', draftOrder: 'alternate' },
			{ layout: 'pinwheel', firstLead: 'random' },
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
			const variants: Partial<Options>[] = [{}, { layout: 'quadrants' }, { layout: 'pinwheel', draftOrder: 'alternate' }, { conduction: false, castOnElement: false }, { startCrystals: 'mirrored', leadRule: 'alternate', roundCap: 0, fullBoardEnds: false }];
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
			evolve(s, { type: 'Rift Moved', payload: { player: 'light', from: 0, to: 1, cause: 'strike' } });
			expect(JSON.stringify(s)).to.equal(before);
		});

		it('projects the log from events, one line per decision with its effects', () => {
			const s = position({
				step: 1,
				dice: [{ ...SPENT, owner: 'light' }, { face: 'fire', owner: 'dark' }, { ...SPENT, owner: 'light' }, SPENT],
				pieces: [['A1', 'light', 'exhausted'], ['B2', 'dark', 'exhausted']],
			});
			const lines = logOf(applyAction(s, place('A2', 1)).lastEvents).map(l => l.text);
			expect(lines[0]).to.equal(`Dark casts a Rune on ${sq('A2')} with Fire. Evolved ${sq('B2')}.`);
			expect(lines[1]).to.match(/^Cycle 2: Dark leads\. Rolled \w+, \w+, \w+, \w+\.$/);
		});
	});
});
