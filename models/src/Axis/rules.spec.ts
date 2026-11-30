import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { effectsOf, GameEventOf, GameEventType } from './events';
import { evolve, replay } from './evolve';
import { logOf } from './log';
import { tierDown, tierUp, warpDestinations } from './moves';
import { actOrder, applyAction, coordName, createGame, legalActions, validateAction } from './rules';
import { Action, Element, ELEMENTS, Face, Options, Position, PRESETS, State, Tier, TIERS, VARIANTS } from './types';

/**
 * v3.14 (Cast, Warp and the Atom's Nuke, whole waves along their lines) and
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
const castOn = (name: string, dieId = 0): Action => ({ type: 'cast-rune', dieId, target: at(name) });
const warp = (from: string, to: string, dieId = 0): Action => ({ type: 'warp', dieId, target: at(from), to: at(to) });
const nuke = (name: string): Action => ({ type: 'nuke', dieIds: [0, 2], target: at(name) });
const has = (s: State, a: Action) => legalActions(s).some(x => JSON.stringify(x) === JSON.stringify(a));
const names = (list: Position[]) => list.map(p => 'ABCD'[p.col] + (p.row + 1)).sort();

describe('AXIS v3.14', () => {
	describe('setup', () => {
		it('stays beside v3.15 for comparison: four tiers, no chips, an Atom and a Rune each to start', () => {
			expect(Object.keys(PRESETS)).to.have.members(['v3.14', 'v3.15']);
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
			const back = applyAction(after, castOn('B2', 1));
			expect(validateAction(back, { type: 'pull', dieIds: [2] })).to.not.equal(null);
		});
	});

	describe('once a cycle (moveLimit)', () => {
		/** Light Grows A1 with its Fire die, Dark Casts on C3, and Light is back with its Water die: C2 to Grow, D1 to Hack, C1 empty. */
		const secondTurn = (moveLimit: Options['moveLimit']) => {
			const s = position({
				step: 0,
				dice: [{ face: 'fire', owner: 'light' }, { face: 'earth', owner: 'dark' }, { face: 'water', owner: 'light' }, SPENT],
				pieces: [['A1', 'light', 'rune'], ['C2', 'light', 'rune'], ['D1', 'dark', 'rune']],
				options: { moveLimit },
			});
			return applyAction(applyAction(s, { type: 'grow', dieId: 0, target: at('A1') }), castOn('C3', 1));
		};
		const growC2: Action = { type: 'grow', dieId: 2, target: at('C2') };
		const hackD1: Action = { type: 'hack', dieId: 2, target: at('D1') };

		it('with no limit, Grows and Hacks with every die', () => {
			const s = secondTurn('none');
			expect([has(s, growC2), has(s, hackD1)]).to.deep.equal([true, true]);
		});

		it('each: one Grow, one Hack and one Pull a cycle', () => {
			const s = secondTurn('each');
			expect([has(s, growC2), has(s, hackD1), has(s, castOn('C1', 2))]).to.deep.equal([false, true, true]);
			expect(validateAction(s, growC2)).to.equal('You have already Grown this cycle.');
		});

		it('one: one Grow, Hack or Pull a cycle, so the other die Casts, Warps or Nukes', () => {
			const s = secondTurn('one');
			expect([has(s, growC2), has(s, hackD1), has(s, castOn('C1', 2))]).to.deep.equal([false, false, true]);
			expect(validateAction(s, hackD1)).to.equal('You have made your Grow, Hack or Pull this cycle.');
		});

		it('opens again in the next cycle', () => {
			const s = position({ step: 0, dice: [{ face: 'fire', owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces: [['A1', 'light', 'rune']], options: { moveLimit: 'one' } });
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

		it('Casts with + rays only', () => {
			const board: Piece[] = [['A2', 'dark', 'rune']];
			expect(piece(applyAction(lightWith('fire', board), castOn('B1')), 'A2')).to.equal(null);
			expect(piece(applyAction(lightWith('fire', board, split), castOn('B1')), 'A2')).to.deep.equal({ owner: 'dark', tier: 'rune' });
		});

		it('offers a Hack only when the × rays reach an enemy piece; an Atom Hacks but never Grows', () => {
			expect(has(lightWith('fire', [['B2', 'light', 'rune'], ['C3', 'dark', 'spar']], split), onB2('hack'))).to.equal(false);
			const atom = lightWith('fire', [['B2', 'light', 'atom'], ['C3', 'dark', 'spar']], split);
			expect([has(atom, onB2('hack')), has(atom, onB2('grow'))]).to.deep.equal([true, false]);
			expect(piece(applyAction(atom, onB2('hack')), 'C3')?.tier).to.equal('rune');
		});
	});

	describe('the board\'s drift', () => {
		/** Light's last die of the cycle: a Cast, so the cycle ends and the drift follows. */
		const lastCast = (pieces: Piece[], options: Partial<Options> = {}, force = 0) => applyAction(lightWith('air', pieces, options, force), castOn('A3'));

		it('draws the Force 1 toward the side with more Atoms at the end of each cycle', () => {
			const s = lastCast([['C1', 'light', 'atom'], ['D1', 'light', 'atom'], ['C3', 'dark', 'atom']]);
			const drift = only(s, 'Force Moved').find(m => m.cause === 'drift');
			expect(drift).to.deep.include({ player: 'light', from: 0, to: 1 });
			expect(types(s).indexOf('Force Moved')).to.be.greaterThan(types(s).indexOf('Cycle Ended'));
		});

		it('draws nothing when the Atoms are level, or with no drift; by the difference with drift by Atoms', () => {
			expect(only(lastCast([['C1', 'light', 'atom'], ['C3', 'dark', 'atom']]), 'Force Moved')).to.have.length(0);
			expect(only(lastCast([['C1', 'light', 'atom']], { drift: 'none' }), 'Force Moved')).to.have.length(0);
			expect(lastCast([['C1', 'light', 'atom'], ['D1', 'light', 'atom']], { drift: 'atoms' }).force).to.equal(2);
		});

		it('can win by Forcebreak', () => {
			const s = lastCast([['C1', 'light', 'atom']], {}, 8);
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
			const lines = logOf(applyAction(s, castOn('A2', 1)).lastEvents).map(l => l.text);
			expect(lines[0]).to.equal(`Dark casts a Rune on ${sq('A2')} with Fire. Grew ${sq('B2')}.`);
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
			{ castOnElement: false, sparCast: true },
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

	it('is the default for every new game: energy, rays beside their source round the edges, any die any move, Forcebreak at 8', () => {
		expect(createGame(1).options).to.deep.equal(V15);
		expect(V15).to.include({ energy: true, rayReach: 'beside', wrapWaves: true, waveReach: 'any', moveLimit: 'none', pullLimit: 'die', layout: 'quadrants' });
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
			expect(only(after, 'Piece Cast')[0]).to.include({ grow: true, tier: 'rune' });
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

	it('has no Cast and no Warp', () => {
		const s = lightWith15('fire', [['B2', 'light', 'atom']]);
		expect(legalActions(s).some(a => a.type === 'cast-rune' || a.type === 'warp')).to.equal(false);
		expect(validateAction(s, castOn('A1'))).to.match(/no Cast/);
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
