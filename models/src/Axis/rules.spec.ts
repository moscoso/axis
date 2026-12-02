import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { effectsOf, GameEventOf, GameEventType } from './events';
import { evolve, replay } from './evolve';
import { logOf } from './log';
import { forceTargetOf, pullOf, RING, seedTier, tierDown, tierUp, warpDestinations } from './moves';
import { actOrder, applyAction, coordName, createGame, legalActions, validateAction } from './rules';
import { Action, Element, ELEMENTS, Face, Options, Position, PRESETS, State, Tier, TIERS, VARIANTS } from './types';

/**
 * v3.14 (Seed, Warp and the Atom's Nuke, whole waves along their lines) and
 * v3.15, the current draft (Grow and Hack as + and − energy, each once a
 * cycle, and a Nuke on any piece). Positions are v3.14's unless a test says
 * otherwise. The codex's examples (examples.spec.ts) show each rule on a
 * board; these suites check the moves' edges, the cycle, and whole games. Squares go by internal test names: "B2" is { row: 1, col: 1 }, rows
 * from the top (players see A1 at Light's bottom left; \`sq\` converts).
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

const only = <T extends GameEventType>(s: State, type: T) => s.lastEvents.filter((e): e is GameEventOf<T> => e.type === type).map(e => e.payload);
const types = (s: State) => s.lastEvents.map(e => e.type);

/** A cycle-1 position on the fixed map, Light leading, at an action step with the given dice and pieces. */
const position = (spec: { step: number; dice: DieSpec[]; pieces?: Piece[]; force?: number; cycle?: number; options?: Partial<Options> }): State => {
	const s = createGame(1, { ...PRESETS['v3.14'], startAtoms: 'none', firstLead: 'light', ...spec.options });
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
/** Light to act with die 0; every other die is spent. */
const lightWith = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}, force = 0) =>
	position({ step: 0, dice: [{ face, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces, options, force });
/** Light to act holding dice 0 and 2. */
const lightPair = (a: Face, b: Face, pieces: Piece[] = [], force = 0, options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face: a, owner: 'light' }, SPENT, { face: b, owner: 'light' }, SPENT], pieces, force, options });
const piece = (s: State, name: string) => s.board[at(name).row][at(name).col].piece;
const seedOn = (name: string, dieId = 0): Action => ({ type: 'seed', dieId, target: at(name) });
const warp = (from: string, to: string, dieId = 0): Action => ({ type: 'warp', dieId, target: at(from), to: at(to) });
const nuke = (name: string): Action => ({ type: 'nuke', dieIds: [0, 2], target: at(name) });
const has = (s: State, a: Action) => legalActions(s).some(x => JSON.stringify(x) === JSON.stringify(a));
const names = (list: Position[]) => list.map(p => 'ABCD'[p.col] + (p.row + 1)).sort();

describe('AXIS v3.14', () => {
	describe('setup', () => {
		it('stays beside v3.15, v3.16 and v3.17 for comparison: four tiers, no chips, an Atom and a Rune each to start', () => {
			expect(Object.keys(PRESETS)).to.have.members(['v3.14', 'v3.15', 'v3.16', 'v3.17']);
			const s = createGame(1, PRESETS['v3.14']);
			expect(s.options).to.deep.equal(PRESETS['v3.14']);
			expect(s.options).to.include({ tiers: 4, chips: false, waveReach: 'equal', plusReach: 'any', forceTarget: 9, cycleCap: 16 });
			expect(s.options).to.include({ hackForce: 0, pull: 'advantage', pullTiers: false, pullCap: 16, drift: 'atom-lead' });
			for (const element of ELEMENTS) expect(s.board.flat().filter(c => c.element === element)).to.have.length(4);
			// An Atom and a Rune each, Dark's opposite Light's through the centre.
			const at = (owner: PlayerSide, tier: Tier) => s.board.flat().find(c => c.piece?.owner === owner && c.piece.tier === tier)!.position;
			expect(s.board.flat().filter(c => c.piece).map(c => `${c.piece!.owner} ${c.piece!.tier}`).sort()).to.deep.equal(['dark atom', 'dark rune', 'light atom', 'light rune']);
			for (const tier of ['atom', 'rune'] as const) {
				const l = at('light', tier);
				expect(at('dark', tier), tier).to.deep.equal({ row: 3 - l.row, col: 3 - l.col });
			}
		});

		it('climbs Rune, Spar, Core, Atom and falls back the same way (three tiers skip the Core)', () => {
			const four = PRESETS['v3.14'];
			const three = { ...four, tiers: 3 as const };
			const climb = (o: Options, from: Tier | null): Tier[] => (from ? [from, ...climb(o, tierUp(o, from))] : []);
			expect(climb(four, 'rune')).to.deep.equal(TIERS);
			expect(climb(three, 'rune')).to.deep.equal(['rune', 'spar', 'atom']);
			expect(tierDown(four, 'atom')).to.equal('core');
			expect(tierDown(three, 'atom')).to.equal('spar');
			expect(tierDown(four, 'rune')).to.equal(null);
		});
	});

	describe('the pick', () => {
		/** Four different faces, so every pick is a choice. */
		const distinct = (s: State): State => ({ ...s, dice: s.dice.map((d, i) => ({ ...d, face: (['fire', 'water', 'air', 'earth'] as const)[i] })) });

		it('runs lead, other, other, lead, then acts lead, other, lead, other', () => {
			let s = distinct(createGame(1));
			const lead = s.lead;
			const other = lead === 'light' ? 'dark' : 'light';
			for (const id of [0, 1, 2]) s = applyAction(s, { type: 'pick', dieId: id });
			expect(s.dice.map(d => d.owner)).to.deep.equal([lead, other, other, lead]);
			expect(s.phase).to.equal('act');
			expect(actOrder(s)).to.deep.equal([lead, other, lead, other]);
		});

		it('deals out the dice left when they are all alike', () => {
			const s = createGame(7);
			const faces: Face[] = ['fire', 'water', 'water', 'water'];
			s.dice = s.dice.map((d, i) => ({ ...d, face: faces[i], owner: null, used: false }));
			const after = applyAction(s, { type: 'pick', dieId: 0 });
			expect(only(after, 'Die Picked').map(d => d.forced)).to.deep.equal([false, true, true, true]);
			expect(after.phase).to.equal('act');
		});

		it('rejects a die that was already picked', () => {
			const s = applyAction(distinct(createGame(1)), { type: 'pick', dieId: 0 });
			expect(validateAction(s, { type: 'pick', dieId: 0 })).to.match(/not in the pool/);
		});
	});

	describe('Warp', () => {
		it('moves your Atom to an empty square beside it, round the edges, with one die of its element or a Wild', () => {
			const s = lightWith('fire', [['B2', 'light', 'atom'], ['B1', 'dark', 'rune']]);
			expect(names(warpDestinations(s, at('B2')))).to.deep.equal(['A2', 'B3', 'C2']);
			expect(has(s, warp('B2', 'C2'))).to.equal(true);
			expect(has(s, warp('B2', 'B1'))).to.equal(false, 'not onto a piece');
			expect(has(s, warp('B2', 'C3'))).to.equal(false, 'not diagonally');
			expect(has(lightWith('wild', [['B2', 'light', 'atom']]), warp('B2', 'C2'))).to.equal(true);
			expect(validateAction(lightWith('water', [['B2', 'light', 'atom']]), warp('B2', 'C2'))).to.match(/Water die can only Warp/);
			const edge = lightWith('fire', [['A1', 'light', 'atom']]);
			expect(names(warpDestinations(edge, at('A1')))).to.deep.equal(['A2', 'A4', 'B1', 'D1']);
			expect(names(warpDestinations(lightWith('fire', [['A1', 'light', 'atom']], { wrapWaves: false }), at('A1')))).to.deep.equal(['A2', 'B1']);
		});

		it('moves only your own Atoms', () => {
			expect(validateAction(lightWith('fire', [['B2', 'light', 'core']]), warp('B2', 'C2'))).to.match(/your own Atoms/);
			expect(validateAction(lightWith('fire', [['B2', 'dark', 'atom']]), warp('B2', 'C2'))).to.match(/your own Atoms/);
		});

		it('waves where it lands: + rays lift yours, × rays knock theirs down (for Force with Force per Hack)', () => {
			const s = applyAction(lightWith('fire', [['B2', 'light', 'atom'], ['C1', 'light', 'rune'], ['D1', 'dark', 'core']], { hackForce: 1, drift: 'none' }), warp('B2', 'C2'));
			expect(types(s).slice(0, 2)).to.deep.equal(['Atom Warped', 'Wave Fired']);
			expect(only(s, 'Atom Warped')[0]).to.deep.include({ from: at('B2'), to: at('C2') });
			expect(only(s, 'Wave Fired')[0]).to.deep.include({ position: at('C2'), tier: 'atom' });
			expect(piece(s, 'B2')).to.equal(null);
			expect(piece(s, 'C2')).to.deep.equal({ owner: 'light', tier: 'atom' });
			expect(piece(s, 'C1')).to.deep.equal({ owner: 'light', tier: 'spar' });
			expect(piece(s, 'D1')).to.deep.equal({ owner: 'dark', tier: 'spar' });
			expect(s.force).to.equal(1);
		});

		it('can complete an Atommate', () => {
			const s = applyAction(lightWith('water', [['A1', 'light', 'atom'], ['B1', 'light', 'atom'], ['C2', 'light', 'atom'], ['D1', 'light', 'atom']]), warp('C2', 'C1'));
			expect(s).to.include({ winner: 'light', winReason: 'atommate' });
		});
	});

	describe('Nuke', () => {
		const reactor: Piece[] = [['B2', 'light', 'atom'], ['B1', 'light', 'rune'], ['C2', 'light', 'spar'], ['B3', 'light', 'atom'], ['A2', 'light', 'core']];

		it('takes a pair of the Atom\'s element: two of it, it and a Wild, or two Wilds', () => {
			const atom: Piece[] = [['B2', 'light', 'atom']];
			expect(has(lightPair('fire', 'fire', atom), nuke('B2'))).to.equal(true);
			expect(has(lightPair('fire', 'wild', atom), nuke('B2'))).to.equal(true);
			expect(has(lightPair('wild', 'wild', [['C3', 'light', 'atom']]), nuke('C3'))).to.equal(true);
			expect(has(lightPair('fire', 'water', atom), nuke('B2'))).to.equal(false);
			expect(validateAction(lightPair('water', 'water', atom), nuke('B2'))).to.match(/not on a Water square/);
			expect(validateAction(lightWith('fire', atom), { type: 'nuke', dieIds: [0, 2], target: at('B2') })).to.match(/both of your dice/);
		});

		it('gives 1 Force and 1 more for each of your pieces beside it, and leaves them as they are', () => {
			const s = applyAction(lightPair('fire', 'fire', reactor), nuke('B2'));
			expect(only(s, 'Atom Nuked')[0].force).to.equal(5);
			expect(piece(s, 'B2')).to.equal(null);
			expect(piece(s, 'C2')).to.deep.equal({ owner: 'light', tier: 'spar' });
			expect(only(s, 'Energy Drained')).to.have.length(4);
		});

		it('blasts its diagonals as an Atom: every enemy piece there drops a tier, for no Force', () => {
			const s = applyAction(lightPair('fire', 'wild', [['B2', 'light', 'atom'], ['A1', 'dark', 'atom'], ['C3', 'dark', 'rune']]), nuke('B2'));
			expect(piece(s, 'A1')).to.deep.equal({ owner: 'dark', tier: 'core' });
			expect(piece(s, 'C3')).to.equal(null);
			expect(s.force).to.equal(1);
		});

		it('wins by Forcebreak', () => {
			const s = applyAction(lightPair('fire', 'fire', reactor, 4), nuke('B2'));
			expect(s).to.include({ winner: 'light', winReason: 'forcebreak' });
		});
	});

	describe('Pull', () => {
		it('pulls by your pieces on the die\'s element less theirs, whatever their tiers (by tiers with pullTiers); a Wild a flat 1; once a cycle', () => {
			// Pulled mid-cycle (Dark still holds a die), so no drift follows.
			const midCycle = (pieces: Piece[], options: Partial<Options> = {}) =>
				position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, { face: 'water', owner: 'dark' }, { ...SPENT, owner: 'light' }, SPENT], pieces, options });
			const board: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'spar'], ['A2', 'dark', 'rune']];
			expect(applyAction(midCycle(board), { type: 'pull', dieIds: [0] }).force).to.equal(1);
			expect(applyAction(midCycle([...board, ['B2', 'light', 'atom']]), { type: 'pull', dieIds: [0] }).force).to.equal(2);
			expect(applyAction(midCycle(board, { pullTiers: true }), { type: 'pull', dieIds: [0] }).force).to.equal(2);
			expect(applyAction(lightWith('wild', board), { type: 'pull', dieIds: [0] }).force).to.equal(1);
			const twice = position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, { face: 'fire', owner: 'dark' }, { face: 'wild', owner: 'light' }, SPENT], pieces: board });
			const after = applyAction(twice, { type: 'pull', dieIds: [0] });
			const back = applyAction(after, seedOn('B2', 1));
			expect(validateAction(back, { type: 'pull', dieIds: [2] })).to.not.equal(null);
		});
	});

	describe('once a cycle (moveLimit)', () => {
		/** Light Grows A1 with its Fire die, Dark Seeds on C3, and Light is back with its Water die: C2 to Grow, D1 to Hack, C1 empty. */
		const secondTurn = (moveLimit: Options['moveLimit']) => {
			const s = position({
				step: 0,
				dice: [{ face: 'fire', owner: 'light' }, { face: 'earth', owner: 'dark' }, { face: 'water', owner: 'light' }, SPENT],
				pieces: [['A1', 'light', 'rune'], ['C2', 'light', 'rune'], ['D1', 'dark', 'rune']],
				options: { moveLimit },
			});
			return applyAction(applyAction(s, { type: 'grow', dieId: 0, target: at('A1') }), seedOn('C3', 1));
		};
		const growC2: Action = { type: 'grow', dieId: 2, target: at('C2') };
		const hackD1: Action = { type: 'hack', dieId: 2, target: at('D1') };

		it('with no limit, Grows and Hacks with every die', () => {
			const s = secondTurn('none');
			expect([has(s, growC2), has(s, hackD1)]).to.deep.equal([true, true]);
		});

		it('each: one Grow, one Hack and one Pull a cycle', () => {
			const s = secondTurn('each');
			expect([has(s, growC2), has(s, hackD1), has(s, seedOn('C1', 2))]).to.deep.equal([false, true, true]);
			expect(validateAction(s, growC2)).to.equal('You have already Grown this cycle.');
		});

		it('opens again in the next cycle', () => {
			const s = position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces: [['A1', 'light', 'rune']], options: { moveLimit: 'each' } });
			const next = applyAction(s, { type: 'grow', dieId: 0, target: at('A1') });
			expect(next.cycle).to.equal(2);
			expect(next.dice.some(d => d.use)).to.equal(false);
		});
	});

	describe('split waves (waves: split)', () => {
		const split: Partial<Options> = { waves: 'split' };
		const onB2 = (type: 'grow' | 'hack'): Action => ({ type, dieId: 0, target: at('B2') });

		it('Hacks from your own piece: its × rays only, and it stays as it is; a die on an enemy piece does nothing', () => {
			const s = lightWith('fire', [['B2', 'light', 'rune'], ['C3', 'dark', 'rune'], ['A1', 'dark', 'rune']], split);
			expect([has(s, onB2('grow')), has(s, onB2('hack')), has(s, { type: 'hack', dieId: 0, target: at('A1') })]).to.deep.equal([true, true, false]);
			const after = applyAction(s, onB2('hack'));
			expect([piece(after, 'B2'), piece(after, 'C3'), piece(after, 'A1')]).to.deep.equal([{ owner: 'light', tier: 'rune' }, null, null]);
		});

		it('Grows with + rays only: the enemy beside it on a diagonal is untouched', () => {
			const after = applyAction(lightWith('fire', [['B2', 'light', 'rune'], ['C3', 'dark', 'rune']], split), onB2('grow'));
			expect([piece(after, 'B2')?.tier, piece(after, 'C3')?.tier]).to.deep.equal(['spar', 'rune']);
		});

		it('Seeds with + rays only', () => {
			const board: Piece[] = [['A2', 'dark', 'rune']];
			expect(piece(applyAction(lightWith('fire', board), seedOn('B1')), 'A2')).to.equal(null);
			expect(piece(applyAction(lightWith('fire', board, split), seedOn('B1')), 'A2')).to.deep.equal({ owner: 'dark', tier: 'rune' });
		});

		it('offers a Hack only when the × rays reach an enemy piece; an Atom Hacks but never Grows', () => {
			expect(has(lightWith('fire', [['B2', 'light', 'rune'], ['C3', 'dark', 'spar']], split), onB2('hack'))).to.equal(false);
			const atom = lightWith('fire', [['B2', 'light', 'atom'], ['C3', 'dark', 'spar']], split);
			expect([has(atom, onB2('hack')), has(atom, onB2('grow'))]).to.deep.equal([true, false]);
			expect(piece(applyAction(atom, onB2('hack')), 'C3')?.tier).to.equal('rune');
		});
	});

	describe('the board\'s drift', () => {
		/** Light's last die of the cycle: a Seed, so the cycle ends and the drift follows. */
		const lastSeed = (pieces: Piece[], options: Partial<Options> = {}, force = 0) => applyAction(lightWith('air', pieces, options, force), seedOn('A3'));

		it('draws the Force 1 toward the side with more Atoms at the end of each cycle', () => {
			const s = lastSeed([['C1', 'light', 'atom'], ['D1', 'light', 'atom'], ['C3', 'dark', 'atom']]);
			const drift = only(s, 'Force Moved').find(m => m.cause === 'drift');
			expect(drift).to.deep.include({ player: 'light', from: 0, to: 1 });
			expect(types(s).indexOf('Force Moved')).to.be.greaterThan(types(s).indexOf('Cycle Ended'));
		});

		it('draws nothing when the Atoms are level, or with no drift; by the difference with drift by Atoms', () => {
			expect(only(lastSeed([['C1', 'light', 'atom'], ['C3', 'dark', 'atom']]), 'Force Moved')).to.have.length(0);
			expect(only(lastSeed([['C1', 'light', 'atom']], { drift: 'none' }), 'Force Moved')).to.have.length(0);
			expect(lastSeed([['C1', 'light', 'atom'], ['D1', 'light', 'atom']], { drift: 'atoms' }).force).to.equal(2);
		});

		it('can win by Forcebreak', () => {
			const s = lastSeed([['C1', 'light', 'atom']], {}, 8);
			expect(s).to.include({ winner: 'light', winReason: 'forcebreak' });
		});
	});

	describe('events', () => {
		it('opens a game with Game Started, Cycle Started and the first roll', () => {
			const s = createGame(7);
			expect(types(s).slice(0, 3)).to.deep.equal(['Game Started', 'Cycle Started', 'Dice Rolled']);
			expect(only(s, 'Game Started')[0].seed).to.equal(7);
			expect(only(s, 'Dice Rolled')[0].faces).to.deep.equal(s.dice.map(d => d.face));
		});

		it('projects the log from events, one line per decision with its effects', () => {
			const s = position({
				step: 1,
				dice: [{ ...SPENT, owner: 'light' }, { face: 'fire', owner: 'dark' }, { ...SPENT, owner: 'light' }, SPENT],
				pieces: [['A1', 'light', 'rune'], ['B2', 'dark', 'rune']],
			});
			const lines = logOf(applyAction(s, seedOn('A2', 1)).lastEvents).map(l => l.text);
			expect(lines[0]).to.equal(`Dark seeds a Rune on ${sq('A2')} with Fire. Grew ${sq('B2')}.`);
		});
	});

	describe('event sourcing', () => {
		/** The state without the per-action fields, which describe a step rather than the position. */
		const positionOf = (s: State) => ({ ...s, lastEvents: [], lastEffects: [] });

		it('rebuilds every state by folding its events, and whole games by replay', () => {
			for (let seed = 0; seed < 24; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed, Object.values(VARIANTS)[seed % Object.keys(VARIANTS).length]);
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
			evolve(s, { type: 'Force Moved', payload: { player: 'light', from: 0, to: 1, cause: 'hack' } });
			expect(JSON.stringify(s)).to.equal(before);
		});
	});

	describe('full games', () => {
		const variants: Partial<Options>[] = [
			{},
			{ conduction: false },
			{ startAtoms: 'mirrored', leadRule: 'force' },
			{ tiers: 3 },
			{ chips: true, dieHack: 'chip', waveReach: 'any' },
			{ seedOnElement: false, sparSeed: true },
			{ wrapWaves: false },
			{ atommate: false, forceTarget: 4 },
			{ layout: 'quadrants', pickOrder: 'alternate' },
			{ pull: 'flat', pullLimit: 'die', earlyEndings: true },
		];
		const play = (seed: number, pick: (s: State, rng: () => number) => Action, options: Partial<Options>): State => {
			const rng = mulberry32(seed);
			let s = createGame(seed, options);
			for (let i = 0; i < 1500 && s.phase !== 'game-over'; i++) s = applyAction(s, pick(s, rng));
			return s;
		};

		it('finishes every game when both sides make random legal moves', () => {
			for (let seed = 0; seed < 60; seed++) {
				const end = play(seed, (s, rng) => {
					const actions = legalActions(s);
					return actions[Math.floor(rng() * actions.length)];
				}, variants[seed % variants.length]);
				expect(end.phase, `seed ${seed}`).to.equal('game-over');
			}
		});

		it('finishes bot-versus-bot games under each option, with no chip or heal unless chips are on', () => {
			for (let seed = 0; seed < 20; seed++) {
				const options = variants[seed % variants.length];
				const rng = mulberry32(seed);
				let s = createGame(seed, options);
				const seen = new Set<string>();
				for (let i = 0; i < 1500 && s.phase !== 'game-over'; i++) {
					s = applyAction(s, chooseBotAction(s, rng));
					for (const e of s.lastEvents) seen.add(e.type);
				}
				expect(s.phase, `seed ${seed}`).to.equal('game-over');
				if (!options.chips) expect(seen.has('Piece Chipped') || seen.has('Piece Healed'), `seed ${seed}`).to.equal(false);
			}
		});
	});
});

describe('AXIS v3.15', () => {
	const V15 = PRESETS['v3.15'];
	/** Light's last die of the cycle, under v3.15 (no drift unless asked, so the Force is the move's). */
	const lightWith15 = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}) => lightWith(face, pieces, { ...V15, drift: 'none', ...options });
	const on = (type: 'grow' | 'hack', name: string, dieId = 0): Action => ({ type, dieId, target: at(name) });
	const tiers = (s: State, list: string[]) => list.map(n => piece(s, n)?.tier ?? null);

	it('stays beside v3.16 for comparison: energy, rays beside their source round the edges, any die any move, Forcebreak at 8, no Seed', () => {
		expect(createGame(1, V15).options).to.deep.equal(V15);
		expect(V15).to.include({ energy: true, seed: false, rayReach: 'beside', wrapWaves: true, waveReach: 'any', moveLimit: 'none', pullLimit: 'die', layout: 'quadrants' });
		expect(V15).to.include({ forceTarget: 8, pull: 'population', pullCap: 4, drift: 'atom-lead', startAtoms: 'mirrored', startRune: true, cycleCap: 16 });
	});

	describe('Grow', () => {
		it('on an empty square of its element: a Rune, whose + rays lift your pieces beside it and nothing else', () => {
			const board: Piece[] = [['A2', 'light', 'rune'], ['B3', 'light', 'spar'], ['C3', 'dark', 'rune'], ['C2', 'light', 'atom'], ['D2', 'light', 'rune']];
			const s = lightWith15('fire', board);
			expect([has(s, on('grow', 'B2')), has(s, on('grow', 'C1'))]).to.deep.equal([true, false]);
			expect(has(lightWith15('wild', board), on('grow', 'C1'))).to.equal(true);
			const after = applyAction(s, on('grow', 'B2'));
			expect(piece(after, 'B2')).to.deep.equal({ owner: 'light', tier: 'rune' });
			// + rays: A2 and B3 rise; the Atom on C2 can't, and the ray stops there (nothing passes through to D2); × does nothing.
			expect(tiers(after, ['A2', 'B3', 'C2', 'D2', 'C3'])).to.deep.equal(['spar', 'core', 'atom', 'rune', 'rune']);
			expect(only(after, 'Piece Seeded')[0]).to.include({ grow: true, tier: 'rune' });
		});

		it('on your piece: it rises a tier; an Atom stays one and just sends its + rays', () => {
			expect(piece(applyAction(lightWith15('fire', [['B2', 'light', 'core']]), on('grow', 'B2')), 'B2')?.tier).to.equal('atom');
			const after = applyAction(lightWith15('fire', [['B2', 'light', 'atom'], ['B1', 'light', 'rune']]), on('grow', 'B2'));
			expect(tiers(after, ['B2', 'B1'])).to.deep.equal(['atom', 'spar']);
			expect(only(after, 'Piece Grown').map(g => g.cause)).to.deep.equal(['wave']);
		});
	});

	describe('Hack', () => {
		it('drops their piece a tier, then its × rays drop their pieces on the diagonals, any tier; yours stand', () => {
			const s = lightWith15('fire', [['B2', 'dark', 'spar'], ['A1', 'dark', 'atom'], ['A3', 'dark', 'core'], ['C3', 'dark', 'rune'], ['C1', 'light', 'rune'], ['D4', 'dark', 'rune']]);
			const after = applyAction(s, on('hack', 'B2'));
			// D4 lies beyond C3: a ray goes one square.
			expect(tiers(after, ['B2', 'A1', 'A3', 'C3', 'C1', 'D4'])).to.deep.equal(['rune', 'core', 'spar', null, 'rune', 'rune']);
			expect(after.force).to.equal(0);
		});

		it('voids a Rune and still sends its × rays; round the edges, unless rays stay on the board', () => {
			const after = applyAction(lightWith15('fire', [['B2', 'dark', 'rune'], ['A1', 'dark', 'rune']]), on('hack', 'B2'));
			expect(tiers(after, ['B2', 'A1'])).to.deep.equal([null, null]);
			const corner: Piece[] = [['A1', 'dark', 'rune'], ['D4', 'dark', 'rune'], ['B2', 'dark', 'rune']];
			expect(tiers(applyAction(lightWith15('fire', corner), on('hack', 'A1')), ['A1', 'B2', 'D4'])).to.deep.equal([null, null, null]);
			expect(tiers(applyAction(lightWith15('fire', corner, { wrapWaves: false }), on('hack', 'A1')), ['A1', 'B2', 'D4'])).to.deep.equal([null, null, 'rune']);
		});

		it('takes their piece, never an empty square or yours', () => {
			const s = lightWith15('fire', [['B2', 'light', 'rune']]);
			expect([has(s, on('hack', 'B2')), has(s, on('hack', 'A1'))]).to.deep.equal([false, false]);
			expect(validateAction(s, on('hack', 'A1'))).to.equal('Hack one of their pieces.');
		});
	});

	describe('once a cycle (variant C: moveLimit each, pullLimit cycle)', () => {
		const once: Partial<Options> = { ...V15, moveLimit: 'each', pullLimit: 'cycle' };
		/** Light Grows A1 with its Fire die, Dark Grows C1, and Light is back with a Fire die: B1 empty, A2 its Rune, B2 theirs. */
		const secondTurn = (options: Partial<Options> = once) => {
			const s = position({
				step: 0,
				dice: [{ face: 'fire', owner: 'light' }, { face: 'water', owner: 'dark' }, { face: 'fire', owner: 'light' }, SPENT],
				pieces: [['A2', 'light', 'rune'], ['B2', 'dark', 'rune']],
				options,
			});
			return applyAction(applyAction(s, on('grow', 'A1')), on('grow', 'C1', 1));
		};

		it('by default your second die may Grow again', () => {
			const s = secondTurn(V15);
			expect([has(s, on('grow', 'B1', 2)), has(s, on('grow', 'A2', 2)), has(s, on('hack', 'B2', 2))]).to.deep.equal([true, true, true]);
		});

		it('one Grow and one Hack a cycle: your second die does the other, or Pulls', () => {
			const s = secondTurn();
			expect([has(s, on('grow', 'B1', 2)), has(s, on('grow', 'A2', 2)), has(s, on('hack', 'B2', 2))]).to.deep.equal([false, false, true]);
			expect(validateAction(s, on('grow', 'A2', 2))).to.equal('You have already Grown this cycle.');
			expect(has(s, { type: 'pull', dieIds: [2] })).to.equal(true);
		});

		it('passes a die with nothing left to do', () => {
			const s = position({
				step: 0,
				dice: [{ face: 'fire', owner: 'light' }, SPENT, { face: 'water', owner: 'light' }, SPENT],
				options: once,
			});
			const after = applyAction(s, on('grow', 'A1'));
			expect(only(after, 'Turn Passed')).to.deep.equal([{ player: 'light', step: 2 }]);
		});
	});

	describe('Nuke', () => {
		it('takes any piece of yours with a pair of its element, for Force by its tier, and blasts its diagonals', () => {
			const board: Piece[] = [['B2', 'light', 'spar'], ['A2', 'light', 'rune'], ['A1', 'dark', 'core'], ['C3', 'dark', 'rune']];
			const s = lightPair('fire', 'fire', board, 0, { ...V15, drift: 'none' });
			expect(has(s, nuke('A2'))).to.equal(true);
			expect(validateAction(s, nuke('A1'))).to.equal('Nuke one of your own pieces.');
			const after = applyAction(s, nuke('B2'));
			expect(only(after, 'Atom Nuked')[0]).to.include({ force: 2, tier: 'spar' });
			expect(only(after, 'Energy Drained')).to.have.length(0);
			expect(tiers(after, ['B2', 'A2', 'A1', 'C3'])).to.deep.equal([null, 'rune', 'spar', null]);
			expect(after.force).to.equal(2);
			const forceOf = (tier: Tier) => only(applyAction(lightPair('fire', 'wild', [['B2', 'light', tier]], 0, V15), nuke('B2')), 'Atom Nuked')[0].force;
			expect(TIERS.map(forceOf)).to.deep.equal([1, 2, 3, 4]);
		});
	});

	it('has no Seed and no Warp', () => {
		const s = lightWith15('fire', [['B2', 'light', 'atom']]);
		expect(legalActions(s).some(a => a.type === 'seed' || a.type === 'warp')).to.equal(false);
		expect(validateAction(s, seedOn('A1'))).to.match(/no Seed/);
		expect(validateAction(s, warp('B2', 'C2'))).to.match(/no Warp/);
	});

	it('logs a Grow on an empty square, a Grow on an Atom and a Nuke by their pieces', () => {
		const text = (s: State) => logOf(s.lastEvents)[0].text;
		expect(text(applyAction(lightWith15('fire'), on('grow', 'A1')))).to.equal(`Light grows a Rune on ${sq('A1')} with Fire.`);
		expect(text(applyAction(lightWith15('fire', [['B2', 'light', 'atom'], ['B1', 'light', 'rune']]), on('grow', 'B2')))).to.equal(
			`Light sends + rays from the Atom on ${sq('B2')} with Fire. Grew ${sq('B1')}.`
		);
		expect(text(applyAction(lightPair('fire', 'fire', [['B2', 'light', 'core']], 0, V15), nuke('B2')))).to.match(/^Light nukes the Core at .* with two Fire dice for \+3\./);
	});
});

describe('AXIS v3.16', () => {
	const V16 = PRESETS['v3.16'];
	/** Light's last die of the cycle, under v3.16 (no drift unless asked, so the Force is the move's). */
	const lightWith16 = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}) => lightWith(face, pieces, { ...V16, drift: 'none', ...options });
	const on = (type: 'seed' | 'grow' | 'hack', name: string, dieId = 0): Action => ({ type, dieId, target: at(name) });
	/** The eight squares around B2 on the test map, and the tier a Seed there makes with the first `n` of them Light's. */
	const AROUND_B2 = ['A1', 'B1', 'C1', 'A2', 'C2', 'A3', 'B3', 'C3'];
	const seedB2 = (n: number) => piece(applyAction(lightWith16('fire', AROUND_B2.slice(0, n).map((name): Piece => [name, 'light', 'rune'])), on('seed', 'B2')), 'B2')?.tier;

	it("is v3.15 with Seed, counting your pieces around it, on a random board; v3.17, the default, adds Orbit, drops the drift, takes a Wild's × rays, breaks a step for an Atom Nuke and ends at 24 cycles", () => {
		expect(V16).to.deep.equal({ ...PRESETS['v3.15'], seed: true, seedCount: 'allies', layout: 'random' });
		expect(createGame(1).options).to.deep.equal(PRESETS['v3.17']);
		expect(PRESETS['v3.17']).to.deep.equal({ ...V16, orbit: 'ring', drift: 'none', cycleCap: 24, wildHack: 'no-rays', nukeStep: 'plus' });
		expect(Object.keys(VARIANTS)).to.include('F · Contested');
	});

	describe('Seed', () => {
		it('takes its tier from your pieces on the eight squares around it: 0–1 a Rune, 2 a Spar, 3 a Core, 4 or more an Atom', () => {
			expect([0, 1, 2, 3, 4, 5, 8].map(seedB2)).to.deep.equal(['rune', 'rune', 'spar', 'core', 'atom', 'atom', 'atom']);
			expect(seedTier({ tiers: 3 }, 3)).to.equal('spar');
		});

		it('counts your pieces of any tier and element around it, never theirs, and changes none of them', () => {
			const board: Piece[] = [['A1', 'light', 'atom'], ['C3', 'light', 'spar'], ['B1', 'dark', 'core'], ['A2', 'dark', 'rune'], ['D2', 'light', 'rune']];
			const after = applyAction(lightWith16('fire', board), on('seed', 'B2'));
			expect(piece(after, 'B2')).to.deep.equal({ owner: 'light', tier: 'spar' });
			for (const [name, owner, tier] of board) expect(piece(after, name), name).to.deep.equal({ owner, tier });
			const [seeded] = only(after, 'Piece Seeded');
			expect(names(seeded.allies!)).to.deep.equal(['A1', 'C3']);
			expect(seeded.enemies).to.equal(undefined);
			// It draws energy in: no rays, no Force.
			expect(types(after)).to.not.include('Wave Fired');
			expect(after.force).to.equal(0);
		});

		it("reaches round the board's edges as rays do; off the edges (variant B) a corner has three squares around it", () => {
			const corner: Piece[] = [['D4', 'light', 'rune'], ['A4', 'light', 'rune'], ['D1', 'light', 'rune'], ['B2', 'light', 'rune']];
			expect(piece(applyAction(lightWith16('fire', corner), on('seed', 'A1')), 'A1')?.tier).to.equal('atom');
			expect(piece(applyAction(lightWith16('fire', corner, { wrapWaves: false }), on('seed', 'A1')), 'A1')?.tier).to.equal('rune');
		});

		it('contested (variant F): each of their pieces around takes one away, down to a Rune', () => {
			const contested = { seedCount: 'difference' as const };
			const threeAndOne: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'rune'], ['C1', 'light', 'rune'], ['A2', 'dark', 'atom']];
			const after = applyAction(lightWith16('fire', threeAndOne, contested), on('seed', 'B2'));
			expect(piece(after, 'B2')?.tier).to.equal('spar');
			expect(names(only(after, 'Piece Seeded')[0].enemies!)).to.deep.equal(['A2']);
			expect(logOf(after.lastEvents)[0].text).to.equal(`Light seeds a Spar on ${sq('B2')} with Fire (3 allies, 1 enemy).`);
			const outnumbered: Piece[] = [['A1', 'light', 'rune'], ['B1', 'dark', 'rune'], ['C1', 'dark', 'rune'], ['A2', 'dark', 'rune']];
			expect(piece(applyAction(lightWith16('fire', outnumbered, contested), on('seed', 'B2')), 'B2')?.tier).to.equal('rune');
			// Counting allies only (the draft), theirs change nothing.
			expect(piece(applyAction(lightWith16('fire', threeAndOne), on('seed', 'B2')), 'B2')?.tier).to.equal('core');
		});

		it('plays on an empty square of its element, a Wild on any', () => {
			const s = lightWith16('fire', [['A1', 'light', 'rune']]);
			expect([has(s, on('seed', 'B2')), has(s, on('seed', 'C2')), has(s, on('seed', 'A1'))]).to.deep.equal([true, false, false]);
			expect(validateAction(s, on('seed', 'C2'))).to.equal('A Fire die can only Seed Fire squares.');
			expect(validateAction(s, on('seed', 'A1'))).to.equal('Seed an empty square.');
			expect(has(lightWith16('wild'), on('seed', 'D4'))).to.equal(true);
		});

		it('leaves Grow to your own pieces: an empty square is Seeded, never Grown', () => {
			const s = lightWith16('fire', [['A1', 'light', 'rune']]);
			expect(legalActions(s).filter(a => a.type === 'grow').map(a => coordName((a as { target: Position }).target))).to.deep.equal([sq('A1')]);
			expect(validateAction(s, on('grow', 'B2'))).to.equal('Seed an empty square; Grow one of your own pieces.');
		});

		it('can make the Atom that completes an Atommate', () => {
			// Row 1 (A1 B1 C1 D1): Atoms on A1, B1, C1; Seed D1 with four of Light's pieces around it (C1, C2, D2, and A1 round the edge).
			const board: Piece[] = [['A1', 'light', 'atom'], ['B1', 'light', 'atom'], ['C1', 'light', 'atom'], ['C2', 'light', 'rune'], ['D2', 'light', 'rune']];
			const after = applyAction(lightWith16('water', board), on('seed', 'D1'));
			expect(piece(after, 'D1')?.tier).to.equal('atom');
			expect([after.winner, after.winReason]).to.deep.equal(['light', 'atommate']);
		});

		it('is held to once a cycle by variant C, like Grow, Hack and Pull', () => {
			const twoDice = (options: Partial<Options>) =>
				position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, { face: 'wild', owner: 'dark' }, { face: 'fire', owner: 'light' }, SPENT], pieces: [['A1', 'light', 'rune']], options: { ...V16, ...options } });
			const again = (options: Partial<Options>) => applyAction(applyAction(twoDice(options), on('seed', 'B1')), on('seed', 'D4', 1));
			const each = again({ moveLimit: 'each', pullLimit: 'cycle' });
			expect(validateAction(each, on('seed', 'B2', 2))).to.equal('You have already Seeded this cycle.');
			expect(has(each, on('grow', 'A1', 2))).to.equal(true);
			expect(has(again({}), on('seed', 'B2', 2))).to.equal(true);
		});

		it('logs the piece and the allies it drew on', () => {
			const text = (s: State) => logOf(s.lastEvents)[0].text;
			const three: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'rune'], ['C3', 'light', 'atom']];
			expect(text(applyAction(lightWith16('fire', three), on('seed', 'B2')))).to.equal(`Light seeds a Core on ${sq('B2')} with Fire (3 allies).`);
			expect(text(applyAction(lightWith16('wild'), on('seed', 'D4')))).to.equal(`Light seeds a Rune on ${sq('D4')} with Wild (0 allies).`);
		});
	});

	describe('Warp (variants G and H)', () => {
		const G: Partial<Options> = { warpSquares: 'any' };
		const H: Partial<Options> = { warpSquares: 'not-theirs' };
		const warpOn = (name: string, dieId = 0): Action => ({ type: 'warp-square', dieId, target: at(name) });
		const element = (s: State, name: string) => s.board[at(name).row][at(name).col].element;

		it('is off in the draft', () => {
			const s = lightWith16('fire', [['C1', 'light', 'rune']]);
			expect(legalActions(s).some(a => a.type === 'warp-square')).to.equal(false);
			expect(validateAction(s, warpOn('C1'))).to.equal('There is no Warp in these rules.');
		});

		it('takes one elemental die to any square of another element, never a Wild: 12 squares on the quadrant board', () => {
			const s = lightWith16('fire', [], G);
			const squares = legalActions(s).filter(a => a.type === 'warp-square');
			expect(squares).to.have.length(12);
			expect(validateAction(s, warpOn('A1'))).to.equal('That square is Fire already: Warp a square of another element.');
			const wild = lightWith16('wild', [], G);
			expect(legalActions(wild).some(a => a.type === 'warp-square')).to.equal(false);
			expect(validateAction(wild, warpOn('C1'))).to.equal('A Wild matches every square, so it cannot Warp one.');
		});

		it("turns the square to the die's element, whatever stands there, theirs too: no rays, no Force", () => {
			const board: Piece[] = [['C1', 'dark', 'core'], ['C2', 'light', 'rune']];
			const after = applyAction(lightWith16('fire', board, G), warpOn('C1'));
			expect([element(after, 'C1'), element(after, 'C2')]).to.deep.equal(['fire', 'water']);
			expect(piece(after, 'C1')).to.deep.equal({ owner: 'dark', tier: 'core' });
			expect(types(after)).to.not.include('Wave Fired');
			expect(after.force).to.equal(0);
			expect(only(after, 'Square Warped')[0]).to.include({ from: 'water', to: 'fire', face: 'fire' });
			expect(logOf(after.lastEvents)[0].text).to.equal(`Light warps ${sq('C1')} from Water to Fire with Fire.`);
		});

		it('never on a square their piece stands on (variant H); empty squares and yours are open', () => {
			const board: Piece[] = [['C1', 'dark', 'rune'], ['C2', 'light', 'rune']];
			const s = lightWith16('fire', board, H);
			expect([has(s, warpOn('C1')), has(s, warpOn('C2')), has(s, warpOn('D1'))]).to.deep.equal([false, true, true]);
			expect(validateAction(s, warpOn('C1'))).to.equal('You cannot Warp a square their piece stands on.');
		});

		it("reshapes what a Pull counts: your piece now stands on the die's element", () => {
			const s = lightWith16('fire', [['C1', 'light', 'spar']], G);
			expect(pullOf(s, 'light', 'fire')).to.equal(null);
			expect(pullOf(applyAction(s, warpOn('C1')), 'light', 'fire')).to.deep.equal({ force: 1, element: 'fire' });
		});

		it('is held to once a cycle by variant C', () => {
			const s = position({
				step: 0,
				dice: [{ face: 'fire', owner: 'light' }, { face: 'wild', owner: 'dark' }, { face: 'fire', owner: 'light' }, SPENT],
				options: { ...V16, ...G, moveLimit: 'each', pullLimit: 'cycle' },
			});
			const again = applyAction(applyAction(s, warpOn('C1')), on('seed', 'D4', 1));
			expect(validateAction(again, warpOn('C2', 2))).to.equal('You have already Warped this cycle.');
		});
	});

	describe('Swap (an option)', () => {
		const ANY: Partial<Options> = { swap: 'any' };
		const NOT_THEIRS: Partial<Options> = { swap: 'not-theirs' };
		const swapTo = (from: string, to: string, dieId = 0): Action => ({ type: 'swap', dieId, target: at(from), to: at(to) });
		/** Where Light's piece on `from` can Swap to. */
		const destinations = (s: State, from: string) =>
			names(legalActions(s).flatMap(a => (a.type === 'swap' && coordName(a.target) === coordName(at(from)) ? [a.to] : [])));
		/** Light holding two dice (0 and 2) under v3.16 with Swap, Dark's spent. */
		const twoDice = (a: Face, b: Face, pieces: Piece[], options: Partial<Options> = {}) => lightPair(a, b, pieces, 0, { ...V16, drift: 'none', ...ANY, ...options });

		it('is off in the draft', () => {
			const s = lightWith16('water', [['B2', 'light', 'rune']]);
			expect(legalActions(s).some(a => a.type === 'swap')).to.equal(false);
			expect(validateAction(s, swapTo('B2', 'C2'))).to.equal('There is no Swap in these rules.');
		});

		it("moves your piece to one of the eight squares around it of the die's element (a Wild: any of them), round the edges", () => {
			expect(destinations(lightWith16('water', [['B2', 'light', 'rune']], ANY), 'B2')).to.deep.equal(['C1', 'C2']);
			expect(destinations(lightWith16('wild', [['B2', 'light', 'rune']], ANY), 'B2')).to.deep.equal(['A1', 'A2', 'A3', 'B1', 'B3', 'C1', 'C2', 'C3']);
			expect(destinations(lightWith16('water', [['A1', 'light', 'rune']], ANY), 'A1')).to.deep.equal(['D1', 'D2']);
			expect(destinations(lightWith16('water', [['A1', 'light', 'rune']], { ...ANY, wrapWaves: false }), 'A1')).to.deep.equal([]);
			expect(validateAction(lightWith16('water', [['B2', 'light', 'rune']], ANY), swapTo('B2', 'A1'))).to.equal('A Water die can only Swap onto Water squares.');
			expect(validateAction(lightWith16('water', [['B2', 'dark', 'rune']], ANY), swapTo('B2', 'C2'))).to.equal('Swap one of your own pieces.');
		});

		it('steps onto an empty square: no rays, no Force, and the piece rests until the next cycle', () => {
			const s = twoDice('water', 'water', [['B2', 'light', 'core'], ['C1', 'light', 'rune']]);
			const after = applyAction(s, swapTo('B2', 'C2'));
			expect(types(after)[0]).to.equal('Pieces Swapped');
			expect(types(after)).to.not.include('Wave Fired');
			expect(only(after, 'Pieces Swapped')[0]).to.deep.include({ from: at('B2'), to: at('C2'), tier: 'core', other: null });
			expect([piece(after, 'B2'), piece(after, 'C2'), after.force]).to.deep.equal([null, { owner: 'light', tier: 'core', moved: true }, 0]);
			expect(logOf(after.lastEvents)[0].text).to.equal(`Light moves the Core from ${coordName(at('B2'))} to ${coordName(at('C2'))} with Water.`);
			// Dark has no dice left, so Light plays its other die: the Core rests; the Rune may still move.
			expect(after.turn).to.equal('light');
			expect(validateAction(after, swapTo('C2', 'D2', 2))).to.equal('That piece moved this cycle: it rests until the next.');
			expect(has(after, swapTo('C1', 'D1', 2))).to.equal(true);
			// The cycle ends, and the Core may move again.
			const next = applyAction(after, swapTo('C1', 'D1', 2));
			expect(next.cycle).to.equal(2);
			expect([piece(next, 'C2'), piece(next, 'D1')]).to.deep.equal([{ owner: 'light', tier: 'core' }, { owner: 'light', tier: 'rune' }]);
		});

		it('trades places with their piece (any), never with not-theirs', () => {
			const pieces: Piece[] = [['B2', 'light', 'rune'], ['C2', 'dark', 'atom']];
			// Light's last die: the cycle ends with it, so the two may move again in the next.
			const after = applyAction(lightWith16('water', pieces, ANY), swapTo('B2', 'C2'));
			expect([piece(after, 'B2'), piece(after, 'C2'), after.cycle]).to.deep.equal([{ owner: 'dark', tier: 'atom' }, { owner: 'light', tier: 'rune' }, 2]);
			expect(only(after, 'Pieces Swapped')[0].other).to.deep.equal({ owner: 'dark', tier: 'atom' });
			expect(logOf(after.lastEvents)[0].text).to.equal(`Light swaps the Rune on ${coordName(at('B2'))} with Dark's Atom on ${coordName(at('C2'))}, with Water.`);
			expect(validateAction(lightWith16('water', pieces, NOT_THEIRS), swapTo('B2', 'C2'))).to.equal('You cannot Swap with their pieces in these rules.');
			expect(has(lightWith16('water', [['B2', 'light', 'rune']], NOT_THEIRS), swapTo('B2', 'C2'))).to.equal(true);
		});

		it('trades places with your own piece only when the two differ', () => {
			for (const options of [ANY, NOT_THEIRS]) {
				const differ = applyAction(lightWith16('water', [['B2', 'light', 'rune'], ['C2', 'light', 'atom']], options), swapTo('B2', 'C2'));
				expect([piece(differ, 'B2')?.tier, piece(differ, 'C2')?.tier]).to.deep.equal(['atom', 'rune']);
				expect(logOf(differ.lastEvents)[0].text).to.equal(`Light swaps the Rune on ${coordName(at('B2'))} with its Atom on ${coordName(at('C2'))}, with Water.`);
				const same = lightWith16('water', [['B2', 'light', 'rune'], ['C2', 'light', 'rune']], options);
				expect(validateAction(same, swapTo('B2', 'C2'))).to.equal('Those two pieces are the same: the Swap would change nothing.');
			}
		});

		it('is once a cycle with Each once, like every move', () => {
			const pieces: Piece[] = [['B2', 'light', 'rune'], ['A2', 'light', 'core']];
			const free = applyAction(twoDice('water', 'water', pieces), swapTo('B2', 'C2'));
			expect(has(free, swapTo('A2', 'D2', 2))).to.equal(true);
			const each = applyAction(twoDice('water', 'water', pieces, { moveLimit: 'each' }), swapTo('B2', 'C2'));
			expect(validateAction(each, swapTo('A2', 'D2', 2))).to.equal('You have already Swapped this cycle.');
		});

		it('replays from its events, whatever is played', () => {
			for (const [seed, options] of [[1, ANY], [2, NOT_THEIRS], [3, { ...ANY, wrapWaves: false }]] as const) {
				const rng = mulberry32(seed);
				let s = createGame(seed, { ...V16, ...options });
				const events = [...s.lastEvents];
				let swapped = 0;
				for (let i = 0; i < 400 && s.phase !== 'game-over'; i++) {
					const actions = legalActions(s);
					// Swaps half the time when one is open, so plenty of them are played.
					const swapsHere = actions.filter(a => a.type === 'swap');
					const action = swapsHere.length && rng() < 0.5 ? swapsHere[Math.floor(rng() * swapsHere.length)] : actions[Math.floor(rng() * actions.length)];
					if (action.type === 'swap') swapped++;
					const next = applyAction(s, action);
					expect(next.lastEffects).to.deep.equal(effectsOf(next.lastEvents));
					events.push(...next.lastEvents);
					s = next;
				}
				expect(swapped, `seed ${seed}`).to.be.greaterThan(5);
				expect(replay(events).board, `seed ${seed}`).to.deep.equal(s.board);
			}
		});
	});

	describe('Orbit (an option)', () => {
		const ORBIT: Partial<Options> = { orbit: 'ring' };
		const PIECES: Partial<Options> = { orbit: 'pieces' };
		const elementAt = (s: State, p: Position) => s.board[p.row][p.col].element;
		/** Light's last die of the cycle (a Wild, Pulling 1), so the cycle ends after it. */
		const endCycle = (pieces: [Position, PlayerSide, Tier][], options: Partial<Options> = {}) => {
			const s = lightWith16('wild', [], options);
			for (const [p, owner, tier] of pieces) s.board[p.row][p.col].piece = { owner, tier };
			return applyAction(s, { type: 'pull', dieIds: [0] });
		};
		const at2 = (s: State, p: Position) => s.board[p.row][p.col].piece;
		const centre = { row: 1, col: 1 };

		it('is off in the draft: the board stays as it is', () => {
			const s = endCycle([[RING[0], 'light', 'rune']]);
			expect(types(s)).to.not.include('Ring Orbited');
			expect(at2(s, RING[0])).to.deep.equal({ owner: 'light', tier: 'rune' });
		});

		it("turns the ring one square clockwise at the cycle's end, squares and pieces together; the centre stays", () => {
			const before = lightWith16('wild', [], ORBIT);
			const ringElements = RING.map(p => elementAt(before, p));
			const centreElement = elementAt(before, centre);
			const s = endCycle([[RING[0], 'light', 'rune'], [RING[11], 'dark', 'core'], [centre, 'light', 'spar']], ORBIT);
			expect(RING.map(p => elementAt(s, p))).to.deep.equal(RING.map((_, i) => ringElements[(i + 11) % 12]), 'each square moves on with its element');
			expect(elementAt(s, centre)).to.equal(centreElement);
			expect(only(s, 'Ring Orbited')[0].squares).to.equal(true);
			expect(s.cycle).to.equal(2);
			expect(only(s, 'Ring Orbited')[0].moves).to.have.length(2);
			expect([at2(s, RING[1]), at2(s, RING[0]), at2(s, RING[11]), at2(s, centre)]).to.deep.equal([
				{ owner: 'light', tier: 'rune' },
				{ owner: 'dark', tier: 'core' },
				null,
				{ owner: 'light', tier: 'spar' },
			]);
			expect(logOf(s.lastEvents).map(l => l.text)).to.include('The ring turns a square clockwise, carrying 2 pieces.');
		});

		it('with only the pieces turning (variant K), each lands on the next square, whose element stays', () => {
			const before = lightWith16('wild', [], PIECES);
			const s = endCycle([[RING[0], 'light', 'rune']], PIECES);
			expect(RING.map(p => elementAt(s, p))).to.deep.equal(RING.map(p => elementAt(before, p)));
			expect(at2(s, RING[1])).to.deep.equal({ owner: 'light', tier: 'rune' });
			expect(logOf(s.lastEvents).map(l => l.text)).to.include('The ring turns: one piece moves a square clockwise.');
		});

		it('can make a line of four Atoms: Atommate; both sides at once is a draw', () => {
			// After the turn, Light's four Atoms fill the top row.
			const light: [Position, PlayerSide, Tier][] = [RING[2], RING[3], RING[4], RING[5]].map(p => [p, 'light', 'atom']);
			const won = endCycle(light, ORBIT);
			expect([won.winner, won.winReason]).to.deep.equal(['light', 'atommate']);
			// And Dark's fill the bottom row.
			const dark: [Position, PlayerSide, Tier][] = [RING[8], RING[9], RING[10], RING[11]].map(p => [p, 'dark', 'atom']);
			const both = endCycle([...light, ...dark], ORBIT);
			expect([both.winner, both.winReason]).to.deep.equal(['draw', 'atommate']);
		});
	});

	describe('Fusion Seed (an option)', () => {
		// Around B2 (Fire): A1 is Fire, C1 Water, A3 Air on the test map.
		const pieces: Piece[] = [['A1', 'light', 'spar'], ['C1', 'light', 'spar'], ['A3', 'light', 'rune'], ['C3', 'dark', 'spar']];

		it('counts every ally around as before; those on another element pay a tier for it (a Rune is Voided)', () => {
			const plain = applyAction(lightWith16('fire', pieces), on('seed', 'B2'));
			expect([piece(plain, 'B2')?.tier, piece(plain, 'C1')?.tier, piece(plain, 'A3')?.tier]).to.deep.equal(['core', 'spar', 'rune']);
			const fused = applyAction(lightWith16('fire', pieces, { fusion: true }), on('seed', 'B2'));
			expect(piece(fused, 'B2')).to.deep.equal({ owner: 'light', tier: 'core' });
			expect(piece(fused, 'A1')).to.deep.equal({ owner: 'light', tier: 'spar' }, 'on Fire: feeds it free');
			expect(piece(fused, 'C1')).to.deep.equal({ owner: 'light', tier: 'rune' }, 'on Water: pays a tier');
			expect(piece(fused, 'A3')).to.equal(null, 'a Rune on Air pays with itself');
			expect(piece(fused, 'C3')).to.deep.equal({ owner: 'dark', tier: 'spar' }, 'theirs are left alone');
			expect(only(fused, 'Piece Hacked').map(e => e.cause)).to.deep.equal(['fusion', 'fusion']);
			expect(fused.force).to.equal(0);
		});
	});

	describe("A Wild's Hack (an option): full, without rays, or none", () => {
		const NO: Partial<Options> = { wildHack: 'off' };
		const pieces: Piece[] = [['B2', 'light', 'rune'], ['A1', 'dark', 'spar']];

		it('Seeds, Grows and Pulls, but never Hacks; an element still strikes on its own squares', () => {
			expect(has(lightWith16('wild', pieces), on('hack', 'A1'))).to.equal(true);
			const s = lightWith16('wild', pieces, NO);
			expect(has(s, on('hack', 'A1'))).to.equal(false);
			expect(validateAction(s, on('hack', 'A1'))).to.equal("A Wild can't Hack in these rules: only an element strikes.");
			expect([has(s, on('grow', 'B2')), has(s, on('seed', 'C3')), has(s, { type: 'pull', dieIds: [0] })]).to.deep.equal([true, true, true]);
			expect(has(lightWith16('fire', pieces, NO), on('hack', 'A1'))).to.equal(true);
		});

		it('without rays (no-rays): a Wild drops its target, but sends no × rays; an element still does', () => {
			// B2 their Spar, struck; A1 and C3 their Runes, on B2's diagonals.
			const board: Piece[] = [['B2', 'dark', 'spar'], ['A1', 'dark', 'rune'], ['C3', 'dark', 'rune']];
			const wild = applyAction(lightWith16('wild', board, { wildHack: 'no-rays' }), on('hack', 'B2'));
			expect([piece(wild, 'B2')?.tier, piece(wild, 'A1')?.tier, piece(wild, 'C3')?.tier]).to.deep.equal(['rune', 'rune', 'rune']);
			expect(types(wild)).to.not.include('Wave Fired');
			const full = applyAction(lightWith16('wild', board), on('hack', 'B2'));
			expect([piece(full, 'A1'), piece(full, 'C3')]).to.deep.equal([null, null]);
			const element = applyAction(lightWith16('fire', board, { wildHack: 'no-rays' }), on('hack', 'B2'));
			expect([piece(element, 'A1'), piece(element, 'C3')]).to.deep.equal([null, null]);
		});
	});

	describe('The broken step (an option)', () => {
		/** Light holds a Fire pair (dice 0 and 2) under v3.16, no drift; A1 is Fire. */
		const fire = (pieces: Piece[], options: Partial<Options> = {}, force = 0) => lightPair('fire', 'fire', pieces, force, { ...V16, drift: 'none', ...options });

		it('is off in the draft: a Nuke breaks no step', () => {
			const s = applyAction(fire([['A1', 'light', 'atom']]), nuke('A1'));
			expect(types(s)).to.not.include('Force Step Broken');
			expect([s.force, forceTargetOf(s, 'light')]).to.deep.equal([4, 8]);
		});

		it('plus: an Atom Nuke gives its 4 Force and breaks a step off your side for good; trade: a step and 2', () => {
			const plus = applyAction(fire([['A1', 'light', 'atom']], { nukeStep: 'plus' }), nuke('A1'));
			expect([plus.force, plus.broken.light, forceTargetOf(plus, 'light'), forceTargetOf(plus, 'dark')]).to.deep.equal([4, 1, 7, 8]);
			expect(logOf(plus.lastEvents).map(l => l.text)).to.include('Light breaks a step off the Force: Light now wins at 7.');
			const trade = applyAction(fire([['A1', 'light', 'atom']], { nukeStep: 'trade' }), nuke('A1'));
			expect([trade.force, trade.broken.light]).to.deep.equal([2, 1]);
		});

		it('breaks nothing for a Nuke of a lesser piece, and never below 4', () => {
			const core = applyAction(fire([['A1', 'light', 'core']], { nukeStep: 'plus' }), nuke('A1'));
			expect([core.force, core.broken.light]).to.deep.equal([3, 0]);
			const floor = fire([['A1', 'light', 'atom']], { nukeStep: 'plus' });
			floor.broken = { light: 4, dark: 0 };
			const s = applyAction(floor, nuke('A1'));
			expect(types(s)).to.not.include('Force Step Broken');
			expect(forceTargetOf(s, 'light')).to.equal(4);
		});

		it('wins by Forcebreak at your own target', () => {
			// A step broken: Light wins at 7. A Core's 3 from 4 gets there.
			const s0 = fire([['A1', 'light', 'core']], { nukeStep: 'plus' }, 4);
			s0.broken = { light: 1, dark: 0 };
			const s = applyAction(s0, nuke('A1'));
			expect([s.force, s.winner, s.winReason]).to.deep.equal([7, 'light', 'forcebreak']);
		});

		it('breaks no step when the Nuke wins outright, and the Force stops at your last step', () => {
			// From 5 an Atom's 4 reaches 8: Forcebreak, the track whole.
			const won = applyAction(fire([['A1', 'light', 'atom']], { nukeStep: 'plus' }, 5), nuke('A1'));
			expect(types(won)).to.not.include('Force Step Broken');
			expect([won.force, won.winner, won.broken.light]).to.deep.equal([8, 'light', 0]);
			// A step broken: from 5 the Force stops at 7, Light's last step.
			const s0 = fire([['A1', 'light', 'atom']], { nukeStep: 'plus' }, 5);
			s0.broken = { light: 1, dark: 0 };
			const s = applyAction(s0, nuke('A1'));
			expect([s.force, s.winner, s.broken.light]).to.deep.equal([7, 'light', 1]);
		});
	});

	describe('Grow by tier (an option)', () => {
		// B2 is Fire. Light's Runes beside it (A2, C2) and on a diagonal (A3); Dark's on its diagonals (A1 a Rune, C3 a Spar) and beside it (B1 a Rune).
		const around: Piece[] = [['A2', 'light', 'rune'], ['C2', 'light', 'rune'], ['A3', 'light', 'rune'], ['A1', 'dark', 'rune'], ['C3', 'dark', 'spar'], ['B1', 'dark', 'rune']];
		const TIERED: Partial<Options> = { growByTier: true, directHack: false };
		const grow = (tier: Tier, face: Face = 'fire', options: Partial<Options> = {}) =>
			applyAction(lightWith16(face, [['B2', 'light', tier], ...around], { ...TIERED, ...options }), on('grow', 'B2'));
		const look = (s: State) => ['B2', 'A2', 'C2', 'A3', 'A1', 'C3', 'B1'].map(n => piece(s, n)?.tier ?? null);

		it('is off in the draft: every Grow sends its + rays, and a die can Hack', () => {
			expect([PRESETS['v3.17'].growByTier, PRESETS['v3.17'].directHack]).to.deep.equal([false, true]);
			const s = applyAction(lightWith16('fire', [['B2', 'light', 'rune'], ...around]), on('grow', 'B2'));
			expect(look(s)).to.deep.equal(['spar', 'spar', 'spar', 'rune', 'rune', 'spar', 'rune']);
		});

		it('a Rune just rises; a Spar rises and sends + rays; a Core rises and sends + and × rays', () => {
			const rune = grow('rune');
			expect(look(rune)).to.deep.equal(['spar', 'rune', 'rune', 'rune', 'rune', 'spar', 'rune']);
			expect(types(rune)).to.not.include('Wave Fired');
			expect(look(grow('spar'))).to.deep.equal(['core', 'spar', 'spar', 'rune', 'rune', 'spar', 'rune']);
			expect(look(grow('core'))).to.deep.equal(['atom', 'spar', 'spar', 'rune', null, 'rune', 'rune']);
		});

		it('an Atom goes nova on all eight squares around it, yours rising and theirs dropping; it stays, and the Force stays', () => {
			const s = grow('atom');
			expect(look(s)).to.deep.equal(['atom', 'spar', 'spar', 'spar', null, 'rune', null]);
			expect(s.force).to.equal(0);
			expect(logOf(s.lastEvents)[0].text).to.match(/^Light sends the Atom on \w\d nova with Fire: all eight squares around\./);
		});

		it("a Wild's drops none of theirs unless a Wild's Hack keeps its rays", () => {
			expect(look(grow('core', 'wild', { wildHack: 'no-rays' }))).to.deep.equal(['atom', 'spar', 'spar', 'rune', 'rune', 'spar', 'rune']);
			expect(look(grow('atom', 'wild', { wildHack: 'no-rays' }))).to.deep.equal(['atom', 'spar', 'spar', 'spar', 'rune', 'spar', 'rune']);
			expect(look(grow('core', 'wild', { wildHack: 'full' }))).to.deep.equal(['atom', 'spar', 'spar', 'rune', null, 'rune', 'rune']);
		});

		it('any of your pieces can be Nuked, going nova: a Rune for 1 Force, a Spar 2, a Core 3', () => {
			const nukeB2 = (tier: Tier) => applyAction(lightPair('fire', 'fire', [['B2', 'light', tier], ...around], 0, { ...V16, drift: 'none', nukeStep: 'plus', ...TIERED }), nuke('B2'));
			const rune = nukeB2('rune');
			expect(look(rune)).to.deep.equal([null, 'spar', 'spar', 'spar', null, 'rune', null]);
			expect([nukeB2('rune').force, nukeB2('spar').force, nukeB2('core').force]).to.deep.equal([1, 2, 3]);
			expect(rune.broken.light).to.equal(0);
		});

		it('an Atom Nuke goes nova the same, then the Atom is gone, for 3 Force and a broken step', () => {
			const s0 = lightPair('fire', 'fire', [['B2', 'light', 'atom'], ...around], 0, { ...V16, drift: 'none', nukeStep: 'plus', ...TIERED });
			const s = applyAction(s0, nuke('B2'));
			expect(look(s)).to.deep.equal([null, 'spar', 'spar', 'spar', null, 'rune', null]);
			expect([s.force, s.broken.light]).to.deep.equal([3, 1]);
		});

		it('Atoms pull: a lifting ray that reaches your Atom pulls the Force 1 instead, once for each Atom; their Atoms only drop', () => {
			const PULLS: Partial<Options> = { ...TIERED, atomsPull: true };
			// A Spar's Grow beside two of your Atoms pulls 2.
			const spar = applyAction(lightWith16('fire', [['B2', 'light', 'spar'], ['A2', 'light', 'atom'], ['C2', 'light', 'atom']], PULLS), on('grow', 'B2'));
			expect([spar.force, types(spar).filter(t => t === 'Atom Pulled').length]).to.deep.equal([2, 2]);
			expect(spar.lastEffects.filter(e => e.kind === 'pulled')).to.have.length(2);
			// A nova reaches your Atom on a diagonal too; their Atom there only drops.
			const nova = applyAction(lightWith16('fire', [['B2', 'light', 'atom'], ['A3', 'light', 'atom'], ['C3', 'dark', 'atom']], PULLS), on('grow', 'B2'));
			expect([nova.force, piece(nova, 'C3')?.tier]).to.deep.equal([1, 'core']);
			// Off, a ray just stops at your Atom.
			expect(applyAction(lightWith16('fire', [['B2', 'light', 'spar'], ['A2', 'light', 'atom']], TIERED), on('grow', 'B2')).force).to.equal(0);
		});

		it("only an Atom's waves wrap round the edges, with `wrapAtomsOnly`", () => {
			// A2 is on the edge: its + ray to the left comes back in at D2.
			const edge = (tier: Tier, only: boolean) =>
				piece(applyAction(lightWith16('fire', [['A2', 'light', tier], ['D2', 'light', 'rune']], { ...TIERED, wrapAtomsOnly: only }), on('grow', 'A2')), 'D2')?.tier;
			expect([edge('spar', false), edge('spar', true), edge('atom', true)]).to.deep.equal(['spar', 'rune', 'spar']);
		});

		it('with no die on their pieces, a die can only Seed, Grow, Pull or Nuke', () => {
			const s = lightWith16('fire', [['B2', 'dark', 'spar']], { directHack: false });
			expect(validateAction(s, on('hack', 'B2'))).to.equal("In these rules no die targets their pieces: strike with your pieces' rays.");
			expect(legalActions(s).some(a => a.type === 'hack')).to.equal(false);
		});
	});

	describe('Storms (an option)', () => {
		const STORMS: Partial<Options> = { storms: true };
		const pair = (a: Face, b: Face, pieces: Piece[] = [], options: Partial<Options> = {}) => lightPair(a, b, pieces, 0, { ...V16, drift: 'none', ...options });
		const storm = (name: string): Action => ({ type: 'storm', dieIds: [0, 2], target: at(name) });
		const kinds = (s: State) => [...new Set(legalActions(s).map(a => a.type))];

		it('is off in the draft, where a pair Nukes', () => {
			const s = pair('fire', 'fire', [['A1', 'light', 'atom']]);
			expect(kinds(s)).to.include('nuke');
			expect(kinds(s)).to.not.include('storm');
			expect(validateAction(s, storm('A1'))).to.equal('There are no Storms in these rules.');
		});

		it('takes doubles, named by a square of the element (two Wilds: any element), and takes the Nuke\'s place', () => {
			const s = pair('fire', 'fire', [['A1', 'light', 'atom']], STORMS);
			expect(legalActions(s).filter(a => a.type === 'storm')).to.have.length(1);
			expect(kinds(s)).to.not.include('nuke');
			expect(validateAction(s, nuke('A1'))).to.equal('With Storms there is no Nuke.');
			expect(validateAction(s, storm('B2'))).to.equal(null, 'any Fire square names it');
			expect(validateAction(s, storm('C1'))).to.equal("Name the Storm's element with one of its squares: a Fire square.");
			expect(legalActions(pair('wild', 'wild', [], STORMS)).filter(a => a.type === 'storm')).to.have.length(4);
			expect(validateAction(pair('fire', 'wild', [], STORMS), storm('A1'))).to.equal('A Storm needs doubles: two dice of one element, or two Wilds.');
		});

		it('fires every square of the element: yours Grow, theirs are Hacked (a Rune is Voided); no rays, no Force', () => {
			const pieces: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'atom'], ['A2', 'dark', 'core'], ['B2', 'dark', 'rune'], ['C1', 'light', 'rune']];
			const s = applyAction(pair('fire', 'fire', pieces, STORMS), storm('A2'));
			expect(types(s)[0]).to.equal('Storm Raged');
			expect(types(s)).to.not.include('Wave Fired');
			expect([piece(s, 'A1')?.tier, piece(s, 'B1')?.tier, piece(s, 'A2')?.tier, piece(s, 'B2'), piece(s, 'C1')?.tier]).to.deep.equal(['spar', 'atom', 'spar', null, 'rune']);
			expect(s.force).to.equal(0);
			expect(logOf(s.lastEvents)[0].text).to.match(/^Light raises a Fire Storm with two Fire dice\./);
		});
	});

	it('plays whole games the bot can finish, and every game replays from its events', () => {
		for (const seed of [1, 2, 3]) {
			for (const options of [
				V16,
				{ ...V16, seedCount: 'difference' as const },
				{ ...V16, warpSquares: 'any' as const },
				{ ...V16, swap: 'any' as const },
				{ ...V16, orbit: 'ring' as const },
				{ ...V16, orbit: 'pieces' as const },
				{ ...V16, fusion: true },
				{ ...V16, storms: true },
				{ ...V16, orbit: 'ring' as const, fusion: true, storms: true },
				{ ...V16, nukeStep: 'plus' as const },
				{ ...V16, nukeStep: 'trade' as const, forceTarget: 7 },
				{ ...V16, growByTier: true },
				{ ...V16, growByTier: true, directHack: false },
				{ ...V16, ...VARIANTS['O · Atoms wrap'] },
			]) {
				const rng = mulberry32(seed);
				let s = createGame(seed, options);
				const events = [...s.lastEvents];
				while (s.phase !== 'game-over') {
					s = applyAction(s, chooseBotAction(s, rng));
					events.push(...s.lastEvents);
				}
				const rebuilt = replay(events);
				expect(rebuilt.board, `seed ${seed}`).to.deep.equal(s.board);
				expect([rebuilt.winner, rebuilt.force]).to.deep.equal([s.winner, s.force]);
			}
		}
	});
});
