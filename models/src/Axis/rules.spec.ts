import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { effectsOf, GAME_EVENT_TYPES, GameEventOf, GameEventType, passedThrough } from './events';
import { evolve, replay } from './evolve';
import { logOf } from './log';
import { forceTargetOf, pullOf, RING, seedTier, tierDown, tierUp } from './moves';
import { actOrder, applyAction, coordName, createGame, legalActions, validateAction, whyNoPull } from './rules';
import { Action, CURRENT_DRAFT, DEFAULT_OPTIONS, Element, ELEMENTS, Face, normalizeOptions, Options, Position, PRESETS, State, Tier, TIERS, VARIANTS } from './types';

/**
 * v3.21, the only draft: its moves' edges, the cycle, the eight options and
 * whole games. The codex's examples (examples.spec.ts) show each rule on a
 * board. Squares go by internal test names: "B2" is { row: 1, col: 1 },
 * rows from the top (players see A1 at Light's bottom left; `sq` converts).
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
/** Dark's Wild, still to play: the cycle goes on after Light's move, so the ring doesn't turn under it. */
const DARK_WILD: DieSpec = { face: 'wild', owner: 'dark' };

const only = <T extends GameEventType>(s: State, type: T) => s.lastEvents.filter((e): e is GameEventOf<T> => e.type === type).map(e => e.payload);
const types = (s: State) => s.lastEvents.map(e => e.type);

/**
 * A cycle-1 position on the fixed map, Light leading, at an action step with
 * the given dice and pieces. The dice are held, as drafted, and the ring
 * turns (as it did before v3.20), unless `options` say otherwise: the moves' own
 * rules are the same either way. Play straight off the roll has its own
 * tests below.
 */
const position = (spec: { step: number; dice: DieSpec[]; pieces?: Piece[]; force?: number; cycle?: number; options?: Partial<Options> }): State => {
	const s = createGame(1, { dice: 'draft', orbit: 'ring', ...spec.options });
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
/** Light to act with die 0, its last die of the cycle; Dark holds a Wild to play after it. */
const lightWith = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}, force = 0) =>
	position({ step: 0, dice: [{ face, owner: 'light' }, DARK_WILD, { ...SPENT, owner: 'light' }, SPENT], pieces, options, force });
/** Light to act with die 0, the cycle's last die: the cycle ends after it. */
const lastDie = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces, options });
/** Light to act holding dice 0 and 2; Dark holds a Wild to play after them. */
const lightPair = (a: Face, b: Face, pieces: Piece[] = [], force = 0, options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face: a, owner: 'light' }, DARK_WILD, { face: b, owner: 'light' }, SPENT], pieces, force, options });
const piece = (s: State, name: string) => s.board[at(name).row][at(name).col].piece;
const on = (type: 'seed' | 'grow', name: string, dieId = 0): Action => ({ type, dieId, target: at(name) });
const nuke = (name: string): Action => ({ type: 'nuke', dieIds: [0, 2], target: at(name) });
const pull = (dieId = 0): Action => ({ type: 'pull', dieIds: [dieId] });
const has = (s: State, a: Action) => legalActions(s).some(x => JSON.stringify(x) === JSON.stringify(a));
const names = (list: Position[]) => list.map(p => 'ABCD'[p.col] + (p.row + 1)).sort();
const text = (s: State) => logOf(s.lastEvents)[0].text;

describe('AXIS v3.21', () => {
	describe('the rules', () => {
		it('are one draft, v3.21, with eight options for the table', () => {
			expect(Object.keys(PRESETS)).to.deep.equal(['v3.21']);
			expect(CURRENT_DRAFT).to.equal('v3.21');
			expect(DEFAULT_OPTIONS).to.equal(PRESETS['v3.21']);
			expect(DEFAULT_OPTIONS).to.deep.equal({ forceTarget: 8, cycleCap: 24, layout: 'random', orbit: 'off', leadRule: 'alternate', dice: 'roll', nuke: 'any', pull: 'count', atomPull: 'on', horizon: 'off' });
			expect(createGame(1).options).to.deep.equal(DEFAULT_OPTIONS);
		});

		it('has playtest variants of one change each, made of those options alone', () => {
			expect(VARIANTS['A · As drafted']).to.deep.equal({});
			for (const [name, change] of Object.entries(VARIANTS)) {
				expect(Object.keys(change).length, name).to.be.at.most(1);
				expect(normalizeOptions(change), name).to.deep.equal({ ...DEFAULT_OPTIONS, ...change });
			}
		});

		it('keeps options to the eight: anything else dropped, a bad value back to its default, numbers in range', () => {
			const old = { sparSeed: true, wrapWaves: false, wrap: 'atoms', growByTier: false, pickOrder: 'alternate' } as unknown as Partial<Options>;
			expect(normalizeOptions(old)).to.deep.equal(DEFAULT_OPTIONS);
			const bad = { layout: 'pinwheel', orbit: 'pieces', leadRule: 'trailing', dice: 'snake', forceTarget: '9', cycleCap: Number.NaN } as unknown as Partial<Options>;
			expect(normalizeOptions(bad)).to.deep.equal(DEFAULT_OPTIONS);
			const all = { layout: 'quadrants', orbit: 'ring', leadRule: 'force', dice: 'draft', nuke: 'atom', pull: 'net', atomPull: 'off', horizon: 'on' } as const;
			expect(normalizeOptions(all)).to.include(all);
			expect([0, 7.6, 500].map(forceTarget => normalizeOptions({ forceTarget }).forceTarget)).to.deep.equal([1, 8, 99]);
			expect([0, 5, 30, 1000].map(cycleCap => normalizeOptions({ cycleCap }).cycleCap)).to.deep.equal([256, 12, 30, 256]);
		});
	});

	describe('setup', () => {
		it('deals a Rune each, Dark\'s opposite Light\'s through the centre, and Light leads cycle 1', () => {
			for (const seed of [1, 2, 3, 4, 5]) {
				const s = createGame(seed);
				const find = (owner: PlayerSide) => s.board.flat().find(c => c.piece?.owner === owner)!.position;
				expect(s.board.flat().filter(c => c.piece).map(c => `${c.piece!.owner} ${c.piece!.tier}`).sort()).to.deep.equal(['dark rune', 'light rune']);
				const l = find('light');
				expect(find('dark')).to.deep.equal({ row: 3 - l.row, col: 3 - l.col });
				expect(s.lead).to.equal('light');
			}
		});

		it('scatters each element four squares at random, or gives each one a quadrant', () => {
			for (const seed of [1, 2, 3]) {
				const random = createGame(seed);
				for (const element of ELEMENTS) expect(random.board.flat().filter(c => c.element === element)).to.have.length(4);
				const quadrants = createGame(seed, { layout: 'quadrants' });
				for (const [r, c] of [[0, 0], [0, 2], [2, 0], [2, 2]]) {
					const elements = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([dr, dc]) => quadrants.board[r + dr][c + dc].element);
					expect(new Set(elements).size, `quadrant ${r} ${c}`).to.equal(1);
				}
			}
		});

		it('climbs Rune, Spar, Core, Atom and falls back the same way', () => {
			const climb = (from: Tier | null): Tier[] => (from ? [from, ...climb(tierUp(from))] : []);
			expect(climb('rune')).to.deep.equal(TIERS);
			expect([tierDown('atom'), tierDown('core'), tierDown('spar'), tierDown('rune')]).to.deep.equal(['core', 'spar', 'rune', null]);
		});
	});

	describe('the pick', () => {
		/** Four different faces, so every pick is a choice. */
		const distinct = (s: State): State => ({ ...s, dice: s.dice.map((d, i) => ({ ...d, face: (['fire', 'water', 'air', 'earth'] as const)[i] })) });

		it('runs lead, other, other, lead, then acts lead, other, lead, other', () => {
			let s = distinct(createGame(1, { dice: 'draft' }));
			const lead = s.lead;
			const other = lead === 'light' ? 'dark' : 'light';
			for (const id of [0, 1, 2]) s = applyAction(s, { type: 'pick', dieId: id });
			expect(s.dice.map(d => d.owner)).to.deep.equal([lead, other, other, lead]);
			expect(s.phase).to.equal('act');
			expect(actOrder(s)).to.deep.equal([lead, other, lead, other]);
		});

		it('deals out the dice left when they are all alike', () => {
			const s = createGame(7, { dice: 'draft' });
			const faces: Face[] = ['fire', 'water', 'water', 'water'];
			s.dice = s.dice.map((d, i) => ({ ...d, face: faces[i], owner: null, used: false }));
			const after = applyAction(s, { type: 'pick', dieId: 0 });
			expect(only(after, 'Die Picked').map(d => d.forced)).to.deep.equal([false, true, true, true]);
			expect(after.phase).to.equal('act');
		});

		it('rejects a die that was already picked', () => {
			const s = applyAction(distinct(createGame(1, { dice: 'draft' })), { type: 'pick', dieId: 0 });
			expect(validateAction(s, { type: 'pick', dieId: 0 })).to.match(/not in the pool/);
		});

		it('is skipped when the dice are played straight off the roll: the lead plays first', () => {
			const s = createGame(1);
			expect([s.phase, s.turn, s.step]).to.deep.equal(['act', 'light', 0]);
			expect(s.dice.every(d => d.owner === null)).to.equal(true);
			expect(legalActions(s).some(a => a.type === 'pick')).to.equal(false);
		});
	});

	describe('Seed', () => {
		/** The eight squares around B2 on the test map, and the tier a Seed there makes with the first `n` of them Light's. */
		const AROUND_B2 = ['A1', 'B1', 'C1', 'A2', 'C2', 'A3', 'B3', 'C3'];
		const seedB2 = (n: number) => piece(applyAction(lightWith('fire', AROUND_B2.slice(0, n).map((name): Piece => [name, 'light', 'rune'])), on('seed', 'B2')), 'B2')?.tier;

		it('takes its tier from your pieces on the eight squares around it: 0–1 a Rune, 2 a Spar, 3 a Core, 4 or more an Atom', () => {
			expect([0, 1, 2, 3, 4, 5, 8].map(seedB2)).to.deep.equal(['rune', 'rune', 'spar', 'core', 'atom', 'atom', 'atom']);
			expect([0, 1, 2, 3, 4, 8].map(seedTier)).to.deep.equal(['rune', 'rune', 'spar', 'core', 'atom', 'atom']);
		});

		it('counts your pieces of any tier and element around it, never theirs, and changes none of them', () => {
			const board: Piece[] = [['A1', 'light', 'atom'], ['C3', 'light', 'spar'], ['B1', 'dark', 'core'], ['A2', 'dark', 'rune'], ['D2', 'light', 'rune']];
			const after = applyAction(lightWith('fire', board), on('seed', 'B2'));
			expect(piece(after, 'B2')).to.deep.equal({ owner: 'light', tier: 'spar' });
			for (const [name, owner, tier] of board) expect(piece(after, name), name).to.deep.equal({ owner, tier });
			expect(names(only(after, 'Piece Seeded')[0].allies)).to.deep.equal(['A1', 'C3']);
			// It draws energy in: no rays, no Force.
			expect(types(after)).to.not.include('Wave Fired');
			expect(after.force).to.equal(0);
		});

		it("counts across the board's edges only your Atoms, which warp", () => {
			const seedA1 = (across: Tier) => {
				const corner: Piece[] = [['D4', 'light', across], ['A4', 'light', across], ['D1', 'light', 'rune'], ['B2', 'light', 'rune']];
				const after = applyAction(lightWith('fire', corner), on('seed', 'A1'));
				return [piece(after, 'A1')?.tier, names(only(after, 'Piece Seeded')[0].allies).join(' ')];
			};
			expect(seedA1('rune')).to.deep.equal(['rune', 'B2']);
			expect(seedA1('atom')).to.deep.equal(['core', 'A4 B2 D4']);
		});

		it('plays on an empty square of its element, a Wild on any', () => {
			const s = lightWith('fire', [['A1', 'light', 'rune']]);
			expect([has(s, on('seed', 'B2')), has(s, on('seed', 'C2')), has(s, on('seed', 'A1'))]).to.deep.equal([true, false, false]);
			expect(validateAction(s, on('seed', 'C2'))).to.equal('A Fire die can only Seed Fire squares.');
			expect(validateAction(s, on('seed', 'A1'))).to.equal('Seed an empty square.');
			expect(validateAction(s, on('seed', 'B2', 1))).to.equal('You do not hold that die.');
			expect(has(lightWith('wild'), on('seed', 'D4'))).to.equal(true);
		});

		it('leaves Grow to your own pieces: an empty square is Seeded, never Grown', () => {
			const s = lightWith('fire', [['A1', 'light', 'rune']]);
			expect(legalActions(s).filter(a => a.type === 'grow').map(a => coordName((a as { target: Position }).target))).to.deep.equal([sq('A1')]);
			expect(validateAction(s, on('grow', 'B2'))).to.equal('Seed an empty square; Grow one of your own pieces.');
		});

		it('can make the Atom that completes an Atommate', () => {
			// Row 1 (A1 B1 C1 D1): Atoms on A1, B1, C1; Seed D1 with four of Light's pieces around it (C1, C2, D2, and A1 round the edge).
			const board: Piece[] = [['A1', 'light', 'atom'], ['B1', 'light', 'atom'], ['C1', 'light', 'atom'], ['C2', 'light', 'rune'], ['D2', 'light', 'rune']];
			const after = applyAction(lightWith('water', board), on('seed', 'D1'));
			expect(piece(after, 'D1')?.tier).to.equal('atom');
			expect([after.winner, after.winReason]).to.deep.equal(['light', 'atommate']);
		});

		it('logs the piece and the allies it drew on', () => {
			const three: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'rune'], ['C3', 'light', 'atom']];
			expect(text(applyAction(lightWith('fire', three), on('seed', 'B2')))).to.equal(`Light seeds a Core on ${sq('B2')} with Fire (3 allies).`);
			expect(text(applyAction(lightWith('wild'), on('seed', 'D4')))).to.equal(`Light seeds a Rune on ${sq('D4')} with Wild (0 allies).`);
		});
	});

	describe('Grow, the tier ladder', () => {
		// B2 is Fire. Light's Runes beside it (A2, C2) and on a diagonal (A3); Dark's on its diagonals (A1 a Rune, C3 a Spar) and beside it (B1 a Rune).
		const around: Piece[] = [['A2', 'light', 'rune'], ['C2', 'light', 'rune'], ['A3', 'light', 'rune'], ['A1', 'dark', 'rune'], ['C3', 'dark', 'spar'], ['B1', 'dark', 'rune']];
		const grow = (tier: Tier, face: Face = 'fire') => applyAction(lightWith(face, [['B2', 'light', tier], ...around]), on('grow', 'B2'));
		const look = (s: State) => ['B2', 'A2', 'C2', 'A3', 'A1', 'C3', 'B1'].map(n => piece(s, n)?.tier ?? null);

		it('a Rune rises and sends + rays; a Spar or a Core rises and sends + and × rays', () => {
			const rune = grow('rune');
			expect(look(rune)).to.deep.equal(['spar', 'spar', 'spar', 'rune', 'rune', 'spar', 'rune']);
			expect(only(rune, 'Wave Fired')[0].rays).to.have.length(4);
			expect(look(grow('spar'))).to.deep.equal(['core', 'spar', 'spar', 'rune', null, 'rune', 'rune']);
			expect(look(grow('core'))).to.deep.equal(['atom', 'spar', 'spar', 'rune', null, 'rune', 'rune']);
			expect(only(grow('spar'), 'Piece Hacked').map(h => h.cause)).to.deep.equal(['wave', 'wave']);
		});

		it('an Atom stays an Atom and sends + and × rays; the Force stays', () => {
			const s = grow('atom');
			expect(look(s)).to.deep.equal(['atom', 'spar', 'spar', 'rune', null, 'rune', 'rune']);
			expect(s.force).to.equal(0);
			expect(only(s, 'Wave Fired')[0]).to.deep.include({ tier: 'atom' });
			expect(only(s, 'Wave Fired')[0]).to.not.have.property('nova');
			expect(only(s, 'Wave Fired')[0].rays).to.have.length(8);
			expect(text(s)).to.match(/^Light fires the Atom on \w\d with Fire: its rays warp\./);
		});

		it("a Wild's Grow strikes like any die's", () => {
			expect(look(grow('spar', 'wild'))).to.deep.equal(look(grow('spar')));
			expect(look(grow('atom', 'wild'))).to.deep.equal(look(grow('atom')));
		});

		it('takes a die of its element (a Wild on any), on your own piece only: no die targets their pieces', () => {
			const s = lightWith('fire', [['B2', 'dark', 'spar'], ['C2', 'light', 'rune'], ['A1', 'light', 'rune']]);
			expect(validateAction(s, on('grow', 'B2'))).to.equal('Grow one of your own pieces.');
			expect(validateAction(s, on('grow', 'C2'))).to.equal('A Fire die can only be used on Fire squares.');
			expect(validateAction(s, { type: 'hack', dieId: 0, target: at('B2') } as unknown as Action)).to.equal('That is not a move in these rules.');
			expect([...new Set(legalActions(s).map(a => a.type))].sort()).to.deep.equal(['grow', 'pull', 'seed']);
			expect(has(lightWith('wild', [['C2', 'light', 'rune']]), on('grow', 'C2'))).to.equal(true);
		});

		it('logs a Grow and what its wave did', () => {
			const s = applyAction(lightWith('fire', [['B2', 'light', 'spar'], ['A2', 'light', 'rune']]), on('grow', 'B2'));
			expect(text(s)).to.equal(`Light grows ${sq('B2')} with Fire. Grew ${sq('A2')}.`);
			expect(s.lastEffects.map(e => e.kind)).to.deep.equal(['grown', 'grown']);
		});
	});

	describe('Atoms pull', () => {
		it('a lifting ray that reaches your Atom pulls the Force 1 instead, once for each Atom; their Atoms only drop', () => {
			// A Spar's Grow beside two of your Atoms pulls 2.
			const spar = applyAction(lightWith('fire', [['B2', 'light', 'spar'], ['A2', 'light', 'atom'], ['C2', 'light', 'atom']]), on('grow', 'B2'));
			expect([spar.force, only(spar, 'Atom Pulled').length]).to.deep.equal([2, 2]);
			expect(spar.lastEffects.filter(e => e.kind === 'pulled')).to.have.length(2);
			expect(only(spar, 'Force Moved')).to.deep.equal([{ player: 'light', from: 0, to: 2, position: at('B2'), cause: 'pull' }]);
			// The rays go up, right, down, left: C2's Atom pulls before A2's.
			expect(text(spar)).to.equal(`Light grows ${sq('B2')} with Fire. ${sq('C2')} pulls; ${sq('A2')} pulls; Force Light 2.`);
			// An Atom's + ray pulls at your Atom beside it; their Atom on a diagonal only drops.
			const atom = applyAction(lightWith('fire', [['B2', 'light', 'atom'], ['A2', 'light', 'atom'], ['C3', 'dark', 'atom']]), on('grow', 'B2'));
			expect([atom.force, piece(atom, 'C3')?.tier]).to.deep.equal([1, 'core']);
			// A × ray never pulls: a Core's diagonal Atom of yours just stands.
			expect(applyAction(lightWith('fire', [['B2', 'light', 'core'], ['A1', 'light', 'atom']]), on('grow', 'B2')).force).to.equal(0);
		});

		it('can win by Forcebreak', () => {
			const s = applyAction(lightWith('fire', [['B2', 'light', 'spar'], ['A2', 'light', 'atom']], {}, 7), on('grow', 'B2'));
			expect([s.force, s.winner, s.winReason]).to.deep.equal([8, 'light', 'forcebreak']);
		});
	});

	describe('conduct and warp', () => {
		const wave = (s: State) => only(s, 'Wave Fired')[0];
		const right = (s: State) => wave(s).rays.find(r => r.direction.row === 0 && r.direction.col === 1)!;

		it('passes a ray through your Cores and Atoms to the next square, on along a line of them', () => {
			// A2's + ray runs right through B2's Core (lifting it) and C2's Atom (which pulls) to D2's Rune.
			const s = applyAction(lightWith('fire', [['A2', 'light', 'rune'], ['B2', 'light', 'core'], ['C2', 'light', 'atom'], ['D2', 'light', 'rune']]), on('grow', 'A2'));
			expect(['A2', 'B2', 'C2', 'D2'].map(n => piece(s, n)?.tier)).to.deep.equal(['spar', 'atom', 'atom', 'spar']);
			expect(names(right(s).path)).to.deep.equal(['B2', 'C2', 'D2']);
			expect([right(s).end, passedThrough(right(s))]).to.deep.equal(['effect', 2]);
			expect(s.force).to.equal(1);
		});

		it('conducts × rays to their pieces beyond, and never through theirs', () => {
			const cross = applyAction(lightWith('fire', [['A1', 'light', 'spar'], ['B2', 'light', 'core'], ['C3', 'dark', 'atom']]), on('grow', 'A1'));
			expect(piece(cross, 'C3')?.tier).to.equal('core');
			const theirs = applyAction(lightWith('fire', [['A2', 'light', 'rune'], ['B2', 'dark', 'core'], ['C2', 'light', 'rune']]), on('grow', 'A2'));
			expect(['B2', 'C2'].map(n => piece(theirs, n)?.tier)).to.deep.equal(['core', 'rune']);
		});

		it('lifts the Core it passes to an Atom, and goes on past it; a Cores-pass option is gone', () => {
			const line: Piece[] = [['A2', 'light', 'rune'], ['B2', 'light', 'core'], ['C2', 'light', 'rune']];
			const s = applyAction(lightWith('fire', line), on('grow', 'A2'));
			expect(['B2', 'C2'].map(n => piece(s, n)?.tier)).to.deep.equal(['atom', 'spar']);
			// An old save's `conduct: pass` is dropped: the Core still rises.
			expect(normalizeOptions({ conduct: 'pass' } as unknown as Partial<Options>)).to.deep.equal(DEFAULT_OPTIONS);
		});

		it("warps only an Atom's rays through the board's edges", () => {
			// A2 is on the edge: its + ray to the left comes back in at D2, an Atom's only.
			const edge = (tier: Tier) => applyAction(lightWith('fire', [['A2', 'light', tier], ['D2', 'light', 'rune']]), on('grow', 'A2'));
			expect([piece(edge('spar'), 'D2')?.tier, piece(edge('atom'), 'D2')?.tier]).to.deep.equal(['rune', 'spar']);
			expect(wave(edge('spar')).rays.find(r => r.direction.col === -1)).to.deep.equal({ direction: { row: 0, col: -1 }, path: [], end: 'edge' });
		});

		it('stops a ray that comes all the way round at its source', () => {
			// The Atom's ray warps right round row 2, lifting each Core it passes, and ends back at A2.
			const s = applyAction(lightWith('fire', [['A2', 'light', 'atom'], ['B2', 'light', 'core'], ['C2', 'light', 'core'], ['D2', 'light', 'core']]), on('grow', 'A2'));
			expect(right(s).path.map(p => 'ABCD'[p.col] + (p.row + 1))).to.deep.equal(['B2', 'C2', 'D2', 'A2']);
			expect(right(s).end).to.equal('unaffected');
			expect(['B2', 'C2', 'D2'].map(n => piece(s, n)?.tier)).to.deep.equal(['atom', 'atom', 'atom']);
		});

		it("warps a Nuke's nova only from an Atom, and never conducts it", () => {
			const nukeA2 = (tier: Tier) => piece(applyAction(lightPair('fire', 'fire', [['A2', 'light', tier], ['D2', 'light', 'rune']]), nuke('A2')), 'D2')?.tier;
			expect([nukeA2('spar'), nukeA2('atom')]).to.deep.equal(['rune', 'spar']);
			const through = applyAction(lightPair('fire', 'fire', [['A2', 'light', 'spar'], ['B2', 'light', 'core'], ['C2', 'light', 'rune']]), nuke('A2'));
			expect(['B2', 'C2'].map(n => piece(through, n)?.tier)).to.deep.equal(['atom', 'rune']);
		});
	});

	describe('Spin', () => {
		// The quadrant of A1, B1, B2 and A2 (internal names) turns clockwise: A1 → B1 → B2 → A2 → A1.
		const spin = (target: string, dieIds: [number] | [number, number] = [0]): Action => ({ type: 'spin', dieIds, target: at(target) });

		it('turns your piece\'s quadrant a quarter turn clockwise, squares and pieces together; the piece then acts by its tier without rising', () => {
			const s = lightWith('spin', [['A1', 'light', 'rune'], ['B2', 'dark', 'spar'], ['C1', 'light', 'spar']]);
			s.board[0][0].element = 'water';
			const after = applyAction(s, spin('A1'));
			// The Rune lands on B1 with its Water square and sends + rays from there: C1's Spar rises; A1 and B2 are empty now.
			expect([piece(after, 'B1'), piece(after, 'A2'), piece(after, 'C1'), piece(after, 'A1'), piece(after, 'B2')]).to.deep.equal([
				{ owner: 'light', tier: 'rune' },
				{ owner: 'dark', tier: 'spar' },
				{ owner: 'light', tier: 'core' },
				null,
				null,
			]);
			expect(after.board[0][1].element).to.equal('water');
			expect(types(after).slice(0, 3)).to.deep.equal(['Quadrant Spun', 'Wave Fired', 'Piece Grown']);
			expect(only(after, 'Wave Fired')[0]).to.deep.include({ position: at('B1'), tier: 'rune' });
			expect([after.force, after.dice[0].used, after.dice[0].use]).to.deep.equal([0, true, 'spin']);
			expect(text(after)).to.equal(`Light spins ${sq('A2')}–${sq('B1')} a quarter turn with Spin; the Rune fires from ${sq('B1')}. Grew ${sq('C1')}.`);
		});

		it('plays on your own pieces only, on any square', () => {
			const s = lightWith('spin', [['A1', 'dark', 'rune'], ['D4', 'light', 'atom'], ['C4', 'light', 'rune']]);
			const spins = legalActions(s).filter((a): a is Extract<Action, { type: 'spin' }> => a.type === 'spin');
			expect(names(spins.map(a => a.target))).to.deep.equal(['C4', 'D4']);
			expect(validateAction(s, spin('A1'))).to.equal('Spin one of your own pieces.');
			expect(validateAction(s, spin('B1'))).to.equal('Spin one of your own pieces.');
		});

		it('turns a half turn with Spin and Spin, or Spin and a Wild; never with an element die', () => {
			// The Atom and their Rune trade corners; the Atom's × ray Voids it.
			const board: Piece[] = [['A1', 'light', 'atom'], ['B2', 'dark', 'rune']];
			const half = applyAction(lightPair('spin', 'wild', board), spin('A1', [0, 2]));
			expect([piece(half, 'B2'), piece(half, 'A1')]).to.deep.equal([{ owner: 'light', tier: 'atom' }, null]);
			expect(only(half, 'Quadrant Spun')[0]).to.include({ turns: 2 });
			expect(only(half, 'Piece Hacked')).to.have.length(1);
			expect(text(half)).to.match(/a half turn with Spin and Wild; the Atom fires from \w\d: its rays warp\./);
			expect(validateAction(lightPair('spin', 'spin', board), spin('A1', [0, 2]))).to.equal(null);
			expect(validateAction(lightPair('spin', 'fire', board), spin('A1', [0, 2]))).to.equal('A double Spin takes a Spin and a second Spin or a Wild.');
			expect(validateAction(lightPair('wild', 'fire', board), spin('A1'))).to.equal('Only a Spin die Spins.');
		});

		it('can complete their Atommate as well as yours: their line wins, unless it makes yours too', () => {
			// Light's Rune on B2 turns the quadrant: Dark's Atom on A2 comes to A1, and the one on A1 to B1, beside C1 and D1.
			const board: Piece[] = [['A1', 'dark', 'atom'], ['A2', 'dark', 'atom'], ['C1', 'dark', 'atom'], ['D1', 'dark', 'atom'], ['B2', 'light', 'rune']];
			const after = applyAction(lightWith('spin', board), spin('B2'));
			expect([after.winner, after.winReason]).to.deep.equal(['dark', 'atommate']);
		});

		it("can't Nuke, and Pulls when it doesn't Spin", () => {
			const s = lightPair('spin', 'wild', [['A1', 'light', 'rune'], ['C3', 'light', 'spar']]);
			expect(legalActions(s).filter(a => a.type === 'nuke')).to.deep.equal([]);
			expect([...new Set(legalActions(lightWith('spin', [['A1', 'light', 'rune']])).map(a => a.type))].sort()).to.deep.equal(['pull', 'spin']);
			expect(legalActions(lightWith('spin', [['A1', 'dark', 'rune']])).map(a => a.type)).to.deep.equal(['pull']);
		});
	});

	describe('dice played straight off the roll', () => {
		/** Cycle 1 straight off the roll, Light leading, the pool's faces set to `faces`, and `pieces` on the board. */
		const roll = (faces: Face[], pieces: Piece[] = []): State => {
			const s = createGame(1);
			s.dice = s.dice.map((d, i) => ({ ...d, face: faces[i] }));
			for (const [name, owner, tier] of pieces) s.board[at(name).row][at(name).col].piece = { owner, tier };
			return s;
		};
		const single = (s: State): Action => legalActions(s).find(a => ('dieId' in a ? true : a.dieIds.length === 1))!;
		const doubles = (s: State) => legalActions(s).filter(a => 'dieIds' in a && a.dieIds.length === 2);
		const seed = (s: State, dieId: number): Action => legalActions(s).find(a => a.type === 'seed' && a.dieId === dieId)!;

		it('takes a die as it is played: lead, other, lead, other, the other leading the next cycle', () => {
			let s = roll(['fire', 'water', 'air', 'earth']);
			const turns: string[] = [];
			for (let i = 0; i < 4; i++) {
				turns.push(`${s.turn} ${s.step}`);
				const a = single(s);
				s = applyAction(s, a);
				const id = 'dieId' in a ? a.dieId : a.dieIds[0];
				if (i < 3) expect(s.dice.find(d => d.id === id)!.owner).to.equal(turns[i].split(' ')[0]);
			}
			expect(turns).to.deep.equal(['light 0', 'dark 1', 'light 2', 'dark 3']);
			expect([s.cycle, s.lead, s.turn, s.step, s.phase]).to.deep.equal([2, 'dark', 'dark', 0, 'act']);
		});

		it('opens a double only with a side\'s first die: a lead who doubles is done, and the other plays the last two', () => {
			let s = roll(['spin', 'wild', 'fire', 'fire'], [['A1', 'light', 'rune']]);
			const spin = doubles(s).find(a => a.type === 'spin')!;
			expect(spin.dieIds).to.deep.equal([0, 1]);
			s = applyAction(s, spin);
			expect(only(s, 'Die Picked').map(d => d.dieId)).to.deep.equal([0, 1]);
			expect([s.turn, s.step]).to.deep.equal(['dark', 1]);
			// Dark may play the two one by one (or both at once, had they a piece on Fire to Nuke): the lead's turn between is passed over.
			s = applyAction(s, single(s));
			expect([s.turn, s.step]).to.deep.equal(['dark', 3]);
			expect(doubles(s)).to.deep.equal([]);
			s = applyAction(s, single(s));
			// The lead already played their two: the cycle is over.
			expect([s.cycle, s.lead]).to.deep.equal([2, 'dark']);
		});

		it('refuses a double after a side\'s first die', () => {
			let s = roll(['fire', 'water', 'spin', 'wild']);
			const light = seed(s, 0) as Extract<Action, { type: 'seed' }>;
			s = applyAction(s, light);
			s = applyAction(s, seed(s, 1));
			expect([s.turn, s.step]).to.deep.equal(['light', 2]);
			expect(validateAction(s, { type: 'spin', dieIds: [2, 3], target: light.target })).to.match(/only with your first die of the cycle/);
			expect(has(s, { type: 'spin', dieIds: [2], target: light.target })).to.equal(true);
		});

		it('logs the play, not a pick', () => {
			const s = applyAction(roll(['wild', 'water', 'air', 'earth']), { type: 'pull', dieIds: [0] });
			expect(types(s).slice(0, 2)).to.deep.equal(['Die Picked', 'Dice Pulled']);
			expect(text(s)).to.match(/^Light pulls \+1 with Wild\./);
		});
	});

	describe('the Horizon (variant J)', () => {
		const faces = (s: State) => s.dice.map(d => d.face);

		it("shows the next cycle's dice a cycle early, and that cycle plays them: the same dice as without it", () => {
			const rng = mulberry32(5);
			let on = createGame(5, { horizon: 'on' });
			let off = createGame(5);
			expect(off.horizon).to.deep.equal([]);
			expect(on.horizon).to.have.length(4);
			expect(faces(on)).to.deep.equal(faces(off));
			for (let cycle = 1; cycle <= 3; cycle++) {
				const shown = [...on.horizon];
				while (on.cycle === cycle) {
					const action = chooseBotAction(on, rng);
					on = applyAction(on, action);
					off = applyAction(off, action);
				}
				expect(faces(on), `cycle ${cycle + 1}`).to.deep.equal(shown);
				expect(faces(off), `cycle ${cycle + 1}`).to.deep.equal(shown);
				expect(on.horizon, `cycle ${cycle + 1}`).to.have.length(4);
			}
			expect(logOf(on.lastEvents).map(l => l.text).join(' ')).to.match(/Rolled \w+, \w+, \w+, \w+\. On the Horizon: \w+, \w+, \w+, \w+\.$/);
		});

		it('shows nothing in the last cycle', () => {
			const rng = mulberry32(2);
			let s: State = { ...createGame(2, { horizon: 'on', cycleCap: 12 }), cycle: 11 };
			const shown = [...s.horizon];
			while (s.cycle === 11) s = applyAction(s, chooseBotAction(s, rng));
			expect([s.cycle, s.horizon]).to.deep.equal([12, []]);
			expect(faces(s)).to.deep.equal(shown);
		});
	});

	describe('Nuke', () => {
		const around: Piece[] = [['A2', 'light', 'rune'], ['C2', 'light', 'rune'], ['A3', 'light', 'rune'], ['A1', 'dark', 'rune'], ['C3', 'dark', 'spar'], ['B1', 'dark', 'rune']];
		const look = (s: State) => ['B2', 'A2', 'C2', 'A3', 'A1', 'C3', 'B1'].map(n => piece(s, n)?.tier ?? null);
		/** Light holds a Fire pair (dice 0 and 2); A1 and B2 are Fire. */
		const fire = (pieces: Piece[], force = 0, options: Partial<Options> = {}) => lightPair('fire', 'fire', pieces, force, options);

		it("takes a pair of the piece's element: two of it, it and a Wild, or two Wilds; never one die or their piece", () => {
			const mine: Piece[] = [['B2', 'light', 'spar']];
			expect(has(lightPair('fire', 'fire', mine), nuke('B2'))).to.equal(true);
			expect(has(lightPair('fire', 'wild', mine), nuke('B2'))).to.equal(true);
			expect(has(lightPair('wild', 'wild', [['C3', 'light', 'rune']]), nuke('C3'))).to.equal(true);
			expect(has(lightPair('fire', 'water', mine), nuke('B2'))).to.equal(false);
			expect(validateAction(lightPair('water', 'water', mine), nuke('B2'))).to.equal('That piece is not on a Water square.');
			expect(validateAction(lightPair('fire', 'water', mine), nuke('B2'))).to.equal("A Nuke needs a pair: two of the piece's element, one with a Wild, or two Wilds.");
			expect(validateAction(lightWith('fire', mine), nuke('B2'))).to.equal('A Nuke takes both of your dice.');
			expect(validateAction(fire([['B2', 'dark', 'spar']]), nuke('B2'))).to.equal('Nuke one of your own pieces.');
		});

		it('with `nuke: atom`, takes only your Atoms', () => {
			const atoms = { nuke: 'atom' } as const;
			const s = fire([['B2', 'light', 'core'], ['A1', 'light', 'atom']], 0, atoms);
			expect(legalActions(s).filter(a => a.type === 'nuke').map(a => names([(a as { target: Position }).target])[0])).to.deep.equal(['A1']);
			expect(validateAction(s, nuke('B2'))).to.equal('Only an Atom can be Nuked.');
			expect(applyAction(s, nuke('A1')).force).to.equal(2);
		});

		it('takes any piece of yours, going nova as it goes, for Force by its tier: a Rune 0, a Spar 1, a Core 2', () => {
			const nukeB2 = (tier: Tier) => applyAction(fire([['B2', 'light', tier], ...around]), nuke('B2'));
			const rune = nukeB2('rune');
			expect(look(rune)).to.deep.equal([null, 'spar', 'spar', 'spar', null, 'rune', null]);
			expect([nukeB2('rune').force, nukeB2('spar').force, nukeB2('core').force]).to.deep.equal([0, 1, 2]);
			expect(rune.broken.light).to.equal(0);
			expect(only(rune, 'Wave Fired')[0]).to.include({ blast: true, nova: true, tier: 'rune' });
			// A Rune's Nuke gives no Force: only its nova.
			expect(only(rune, 'Atom Nuked')[0]).to.include({ force: 0, tier: 'rune' });
			expect(only(rune, 'Force Moved')).to.deep.equal([]);
			// What the nova drops gives no Force: the Nuke's own is all it gives.
			expect(only(nukeB2('spar'), 'Force Moved').map(m => m.cause)).to.deep.equal(['nuke']);
			expect(text(nukeB2('core'))).to.match(/^Light nukes the Core at \w\d with two Fire dice for \+2\./);
		});

		it('an Atom Nuke goes nova the same, then the Atom is gone, for 2 Force and a step broken off your side of the track for good', () => {
			const s = applyAction(fire([['B2', 'light', 'atom'], ...around]), nuke('B2'));
			expect(look(s)).to.deep.equal([null, 'spar', 'spar', 'spar', null, 'rune', null]);
			expect([s.force, s.broken.light, forceTargetOf(s, 'light'), forceTargetOf(s, 'dark')]).to.deep.equal([2, 1, 7, 8]);
			expect(logOf(s.lastEvents).map(l => l.text)).to.include('Light breaks a step off the Force: Light now wins at 7.');
		});

		it('pulls nothing for your Atoms with `atomPull: off`', () => {
			const s = applyAction(fire([['B2', 'light', 'spar'], ['A1', 'light', 'atom'], ['C2', 'light', 'atom']], 0, { atomPull: 'off' }), nuke('B2'));
			expect([only(s, 'Atom Pulled').length, s.force]).to.deep.equal([0, 1]);
		});

		it('pulls the Force for your Atoms its nova reaches, as well as its own', () => {
			const s = applyAction(fire([['B2', 'light', 'spar'], ['A1', 'light', 'atom'], ['C2', 'light', 'atom']]), nuke('B2'));
			// The Spar's own 1, and 1 for each Atom.
			expect([only(s, 'Atom Pulled').length, s.force]).to.deep.equal([2, 3]);
		});

		it('breaks no step below 4', () => {
			const floor = fire([['A1', 'light', 'atom']]);
			floor.broken = { light: 4, dark: 0 };
			const s = applyAction(floor, nuke('A1'));
			expect(types(s)).to.not.include('Force Step Broken');
			expect(forceTargetOf(s, 'light')).to.equal(4);
		});

		it('wins by Forcebreak at your own target', () => {
			// A step broken: Light wins at 7. A Core's 2 from 5 gets there.
			const s0 = fire([['A1', 'light', 'core']], 5);
			s0.broken = { light: 1, dark: 0 };
			const s = applyAction(s0, nuke('A1'));
			expect([s.force, s.winner, s.winReason]).to.deep.equal([7, 'light', 'forcebreak']);
		});

		it('breaks no step when the Nuke wins outright, and the Force stops at your last step', () => {
			// From 6 an Atom's 2 reaches 8: Forcebreak, the track whole.
			const won = applyAction(fire([['A1', 'light', 'atom']], 6), nuke('A1'));
			expect(types(won)).to.not.include('Force Step Broken');
			expect([won.force, won.winner, won.broken.light]).to.deep.equal([8, 'light', 0]);
			// A step broken: from 6 the Force stops at 7, Light's last step.
			const s0 = fire([['A1', 'light', 'atom']], 6);
			s0.broken = { light: 1, dark: 0 };
			const s = applyAction(s0, nuke('A1'));
			expect([s.force, s.winner, s.broken.light]).to.deep.equal([7, 'light', 1]);
		});
	});

	describe('Pull', () => {
		/** Light Pulls with die 0 mid-cycle (Dark still holds a die). */
		const midCycle = (face: Face, pieces: Piece[], force = 0) =>
			position({ step: 0, dice: [{ face, owner: 'light' }, { face: 'water', owner: 'dark' }, { ...SPENT, owner: 'light' }, SPENT], pieces, force });
		const board: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'atom'], ['A2', 'dark', 'rune']];

		it("pulls by your pieces on the die's element, whatever their tiers, never less theirs; a Wild by your best element, at least 1; a Spin 1", () => {
			expect(applyAction(midCycle('fire', board), pull()).force).to.equal(2);
			expect(applyAction(midCycle('fire', [...board, ['B2', 'light', 'spar']]), pull()).force).to.equal(3);
			expect(applyAction(midCycle('wild', board), pull()).force).to.equal(2);
			expect(applyAction(midCycle('spin', board), pull()).force).to.equal(1);
			expect(pullOf(midCycle('fire', board), 'light', 'fire')).to.deep.equal({ force: 2, element: 'fire' });
			expect(pullOf(midCycle('fire', board), 'light', 'wild')).to.deep.equal({ force: 2, element: 'fire' });
			expect(pullOf(midCycle('fire', []), 'light', 'wild')).to.deep.equal({ force: 1 });
			expect(pullOf(midCycle('fire', []), 'light', 'spin')).to.deep.equal({ force: 1 });
			// By your lead on Fire (Light 2, Dark 1: 1), or by half your 2, rounded up (1); none on an element you aren't ahead on.
			const under = (pull: Options['pull']) => position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, SPENT, SPENT, SPENT], pieces: board, options: { pull } });
			expect([pullOf(under('net'), 'light', 'fire'), pullOf(under('net'), 'dark', 'fire'), pullOf(under('half'), 'light', 'fire')]).to.deep.equal([{ force: 1, element: 'fire' }, null, { force: 1, element: 'fire' }]);
			const s = applyAction(midCycle('fire', board), pull());
			expect(text(s)).to.equal('Light pulls +2 with Fire. Force Light 2.');
			expect(only(s, 'Dice Pulled')[0]).to.deep.equal({ player: 'light', dieIds: [0], faces: ['fire'], force: 2, element: 'fire' });
		});

		it("can't Pull 0: an element with none of your pieces", () => {
			const s = midCycle('water', board);
			expect(has(s, pull())).to.equal(false);
			expect(whyNoPull(s, 'light', 'water')).to.equal('You have no pieces on Water.');
			expect(validateAction(s, pull())).to.equal('You have no pieces on Water.');
		});

		it('takes one die, and every die may Pull', () => {
			const s = position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, { face: 'fire', owner: 'dark' }, { face: 'wild', owner: 'light' }, SPENT], pieces: board });
			expect(validateAction(s, { type: 'pull', dieIds: [0, 2] } as unknown as Action)).to.equal('Pull with one die.');
			expect(validateAction(s, pull(1))).to.equal('You do not hold that die.');
			const back = applyAction(applyAction(s, pull()), on('seed', 'B2', 1));
			expect(back.turn).to.equal('light');
			expect(has(back, pull(2))).to.equal(true);
			// The Wild Pulls by Light's best element, Fire: 2 more.
			expect(applyAction(back, pull(2)).force).to.equal(4);
		});

		describe('spending a piece (`pull: piece`, variant I)', () => {
			const I: Partial<Options> = VARIANTS['I · Pull pieces'];
			const spend = (face: Face, pieces: Piece[], force = 0) =>
				position({ step: 0, dice: [{ face, owner: 'light' }, { face: 'water', owner: 'dark' }, { ...SPENT, owner: 'light' }, SPENT], pieces, force, options: I });
			const pullOn = (name: string, dieId = 0): Action => ({ type: 'pull', dieIds: [dieId], target: at(name) });
			const mixed: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'spar'], ['A2', 'light', 'core'], ['B2', 'light', 'atom'], ['C1', 'light', 'core'], ['D1', 'dark', 'core']];

			it('takes your piece off the board, and the Force moves by its tier: a Rune 1, a Spar 2, a Core 3', () => {
				const after = (name: string) => applyAction(spend('fire', mixed), pullOn(name));
				expect(['A1', 'B1', 'A2'].map(n => after(n).force)).to.deep.equal([1, 2, 3]);
				const s = after('A2');
				expect(piece(s, 'A2')).to.equal(null);
				expect(s.dice[0]).to.include({ used: true, pulled: true, pulledTier: 'core' });
				expect(only(s, 'Dice Pulled')[0]).to.deep.equal({ player: 'light', dieIds: [0], faces: ['fire'], force: 3, position: at('A2'), tier: 'core' });
				expect(text(s)).to.equal(`Light pulls the Core off ${sq('A2')} +3 with Fire. Force Light 3.`);
				expect(s.lost.light).to.equal(0);
			});

			it("can't Pull an Atom, their piece, or a square off the die's element; a Wild or a Spin Pulls on any square", () => {
				const s = spend('fire', mixed);
				expect(validateAction(s, pullOn('B2'))).to.equal('An Atom can’t be Pulled.');
				expect(validateAction(s, pullOn('D1'))).to.equal('Pull one of your own pieces.');
				expect(validateAction(s, pullOn('C1'))).to.equal('A Fire die can only Pull on Fire squares.');
				expect(validateAction(s, pull())).to.equal('A Pull takes one of your pieces: name it.');
				const targets = (face: Face) => names(legalActions(spend(face, mixed)).flatMap(a => (a.type === 'pull' && a.target ? [a.target] : [])));
				expect(targets('fire')).to.deep.equal(['A1', 'A2', 'B1']);
				expect(targets('wild')).to.deep.equal(['A1', 'A2', 'B1', 'C1']);
				expect(targets('spin')).to.deep.equal(['A1', 'A2', 'B1', 'C1']);
				expect(pullOf(s, 'light', 'fire')).to.deep.equal({ force: 3 });
				expect(whyNoPull(spend('water', [['A1', 'light', 'rune']]), 'light', 'water')).to.equal('You have no Rune, Spar or Core on Water.');
			});

			it('has no Nukes, and a ray at your Atom pulls nothing: only Pulls move the Force', () => {
				const s = lightPair('fire', 'fire', [['A1', 'light', 'core'], ['B1', 'light', 'rune'], ['C1', 'light', 'atom']], 0, I);
				expect(legalActions(s).some(a => a.type === 'nuke')).to.equal(false);
				expect(validateAction(s, nuke('A1'))).to.equal('There are no Nukes when a Pull spends a piece.');
				// B1's + ray runs right through C1's Atom, which pulls nothing.
				expect(applyAction(s, on('grow', 'B1')).force).to.equal(0);
			});

			it('wins by Forcebreak when a Pull reaches the target', () => {
				const s = applyAction(spend('fire', mixed, 5), pullOn('A2'));
				expect([s.phase, s.winner, s.winReason]).to.deep.equal(['game-over', 'light', 'forcebreak']);
			});
		});

		it('passes a player whose dice have no move', () => {
			// Light's second die is Water: Dark holds every Water square, so it can't Seed, Grow or Pull.
			const s = position({
				step: 0,
				dice: [{ face: 'fire', owner: 'light' }, SPENT, { face: 'water', owner: 'light' }, SPENT],
				pieces: [['C1', 'dark', 'rune'], ['D1', 'dark', 'rune'], ['C2', 'dark', 'rune'], ['D2', 'dark', 'rune']],
			});
			const after = applyAction(s, on('seed', 'A1'));
			expect(only(after, 'Turn Passed')).to.deep.equal([{ player: 'light', step: 2 }]);
			expect(after.cycle).to.equal(2);
		});
	});

	describe('Orbit', () => {
		const elementAt = (s: State, p: Position) => s.board[p.row][p.col].element;
		/** Light's last die of the cycle (a Wild, Pulling 1), so the cycle ends after it. */
		const endCycle = (pieces: [Position, PlayerSide, Tier][], options: Partial<Options> = {}) => {
			const s = lastDie('wild', [], options);
			for (const [p, owner, tier] of pieces) s.board[p.row][p.col].piece = { owner, tier };
			return applyAction(s, pull());
		};
		const at2 = (s: State, p: Position) => s.board[p.row][p.col].piece;
		const centre = { row: 1, col: 1 };

		it("turns the ring one square clockwise at the cycle's end, squares and pieces together; the centre stays", () => {
			const before = lastDie('wild');
			const ringElements = RING.map(p => elementAt(before, p));
			const centreElement = elementAt(before, centre);
			const s = endCycle([[RING[0], 'light', 'rune'], [RING[11], 'dark', 'core'], [centre, 'light', 'spar']]);
			expect(RING.map(p => elementAt(s, p))).to.deep.equal(RING.map((_, i) => ringElements[(i + 11) % 12]), 'each square moves on with its element');
			expect(elementAt(s, centre)).to.equal(centreElement);
			expect(s.cycle).to.equal(2);
			expect(only(s, 'Ring Orbited')[0]).to.deep.equal({ cycle: 1, moves: [{ from: RING[0], to: RING[1] }, { from: RING[11], to: RING[0] }] });
			expect([at2(s, RING[1]), at2(s, RING[0]), at2(s, RING[11]), at2(s, centre)]).to.deep.equal([
				{ owner: 'light', tier: 'rune' },
				{ owner: 'dark', tier: 'core' },
				null,
				{ owner: 'light', tier: 'spar' },
			]);
			expect(logOf(s.lastEvents).map(l => l.text)).to.include('The ring turns a square clockwise, carrying 2 pieces.');
		});

		it('keeps still with Orbit off', () => {
			const s = endCycle([[RING[0], 'light', 'rune']], { orbit: 'off' });
			expect(types(s)).to.not.include('Ring Orbited');
			expect(at2(s, RING[0])).to.deep.equal({ owner: 'light', tier: 'rune' });
		});

		it('can make a line of four Atoms: Atommate; both sides at once is a draw', () => {
			// After the turn, Light's four Atoms fill the top row.
			const light: [Position, PlayerSide, Tier][] = [RING[2], RING[3], RING[4], RING[5]].map(p => [p, 'light', 'atom']);
			const won = endCycle(light);
			expect([won.winner, won.winReason]).to.deep.equal(['light', 'atommate']);
			// And Dark's fill the bottom row.
			const dark: [Position, PlayerSide, Tier][] = [RING[8], RING[9], RING[10], RING[11]].map(p => [p, 'dark', 'atom']);
			const both = endCycle([...light, ...dark]);
			expect([both.winner, both.winReason]).to.deep.equal(['draw', 'atommate']);
		});
	});

	describe("the cycle's lead and end", () => {
		/** Light's last die of the cycle: a Pull with a Wild (the Force moves 1) or a Seed (it stays). */
		const lastMove = (move: 'pull' | 'seed', options: Partial<Options> = {}, cycle = 1, pieces: Piece[] = []) => {
			const s = position({ step: 0, dice: [{ face: 'wild', owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces, options, cycle });
			return applyAction(s, move === 'pull' ? pull() : on('seed', 'B2'));
		};

		it('alternates the lead; with `force`, the side the Force favors leads (an even Force alternates)', () => {
			expect(lastMove('pull').lead).to.equal('dark');
			expect(lastMove('pull', { leadRule: 'force' }).lead).to.equal('light');
			expect(lastMove('seed', { leadRule: 'force' }).lead).to.equal('dark');
		});

		it('ends the game after the last cycle: the most Atoms wins, the same number is a draw', () => {
			const atoms: Piece[] = [['B3', 'light', 'atom'], ['C3', 'light', 'atom'], ['C2', 'dark', 'atom']];
			expect(lastMove('seed', {}, 23, atoms).phase).to.not.equal('game-over');
			const s = lastMove('seed', {}, 24, atoms);
			expect([s.winner, s.winReason]).to.deep.equal(['light', 'atoms']);
			expect(only(s, 'Game Ended')[0]).to.include({ ending: 'cycle-cap' });
			expect(logOf(s.lastEvents).at(-1)!.text).to.equal('Atoms: Light 2, Dark 1 (the last cycle is over). Light wins by Atoms.');
			expect(lastMove('seed', { cycleCap: 12 }, 12, [['C2', 'dark', 'atom'], ['B3', 'light', 'atom']]).winner).to.equal('draw');
		});
	});

	describe('events', () => {
		it('opens a game with Game Started, Cycle Started and the first roll', () => {
			const s = createGame(7);
			expect(types(s).slice(0, 3)).to.deep.equal(['Game Started', 'Cycle Started', 'Dice Rolled']);
			const [started] = only(s, 'Game Started');
			expect(started.seed).to.equal(7);
			expect(started.runes.length).to.equal(2);
			expect(started).not.to.have.property('atoms');
			expect(only(s, 'Dice Rolled')[0].faces).to.deep.equal(s.dice.map(d => d.face));
		});
	});

	describe('event sourcing', () => {
		/** The state without the per-action fields, which describe a step rather than the position. */
		const positionOf = (s: State) => ({ ...s, lastEvents: [], lastEffects: [] });

		it('rebuilds every state by folding its events, and whole games by replay, under every variant', () => {
			const variants = Object.values(VARIANTS);
			for (let seed = 0; seed < 28; seed++) {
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
					expect(next.lastEffects).to.deep.equal(effectsOf(next.lastEvents));
					stream.push(...next.lastEvents);
					s = next;
				}
				expect(s.phase, `seed ${seed}`).to.equal('game-over');
				expect(positionOf(replay(stream)), `seed ${seed}`).to.deep.equal(positionOf(s));
			}
		});

		it('leaves the state it folds onto untouched', () => {
			const s = createGame(3);
			const before = JSON.stringify(s);
			evolve(s, { type: 'Force Moved', payload: { player: 'light', from: 0, to: 1, cause: 'pull' } });
			expect(JSON.stringify(s)).to.equal(before);
		});
	});

	describe('full games', () => {
		const variants: Partial<Options>[] = [
			{},
			VARIANTS['I · Pull pieces'],
			{ dice: 'draft' },
			{ orbit: 'ring' },
			{ layout: 'quadrants' },
			{ leadRule: 'force' },
			{ forceTarget: 4, cycleCap: 12 },
			{ forceTarget: 99, cycleCap: 12 },
		];
		const play = (seed: number, pick: (s: State, rng: () => number) => Action, options: Partial<Options>): { end: State; seen: Set<GameEventType> } => {
			const rng = mulberry32(seed);
			let s = createGame(seed, options);
			const seen = new Set<GameEventType>();
			for (let i = 0; i < 1500 && s.phase !== 'game-over'; i++) {
				s = applyAction(s, pick(s, rng));
				for (const e of s.lastEvents) seen.add(e.type);
			}
			return { end: s, seen };
		};

		it('finishes every game when both sides make random legal moves', () => {
			for (let seed = 0; seed < 60; seed++) {
				const { end } = play(seed, (s, rng) => {
					const actions = legalActions(s);
					return actions[Math.floor(rng() * actions.length)];
				}, variants[seed % variants.length]);
				expect(end.phase, `seed ${seed}`).to.equal('game-over');
			}
		});

		it('finishes bot-versus-bot games under each option, where every rule comes into play', () => {
			const seen = new Set<GameEventType>();
			for (let seed = 0; seed < 24; seed++) {
				const game = play(seed, (s, rng) => chooseBotAction(s, rng), variants[seed % variants.length]);
				expect(game.end.phase, `seed ${seed}`).to.equal('game-over');
				for (const t of game.seen) seen.add(t);
			}
			// Every event but the opening one (Game Started comes from createGame) and a pass, which bots rarely meet.
			expect([...GAME_EVENT_TYPES].filter(t => !seen.has(t))).to.deep.equal(['Game Started', 'Turn Passed'].filter(t => !seen.has(t as GameEventType)));
		});
	});
});
