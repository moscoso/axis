import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { chooseBotAction } from './bot';
import { GameEventOf, GameEventType } from './events';
import { replay } from './evolve';
import { logOf } from './log';
import { atommateOf, nextLead } from './moves';
import { applyAction, actOrder, createGame as newGame, legalActions, validateAction } from './rules';
import { Action, Element, Face, normalizeOptions, Options, Position, PRESETS, State, Tier } from './types';

/**
 * v3.11 (Formation & Dominion), the default rules: one crack system for every
 * piece, + rays that heal, Pulls that count territory, and a cycle limit as
 * the only early end. v3.10's rules are in Axis.spec.ts.
 *
 * Squares go by their internal test names, as in Axis.spec.ts: "B2" is
 * { row: 1, col: 1 }, rows from the top.
 */
/** v3.11's rules: its preset, with options on top (v3.12, the default, adds the Nuke). */
const createGame = (seed: number, options: Partial<Options> = {}): State => newGame(seed, { ...PRESETS['v3.11'], ...options });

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

/** A cycle-1 position on the fixed map under v3.11, Light leading, at `step` with the given dice and pieces. */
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
	for (const [name, owner, tier, cracked] of spec.pieces ?? []) s.board[at(name).row][at(name).col].piece = { owner, tier, ...(cracked ? { cracked: true } : {}) };
	return s;
};
/** Light to act with die 0; every other die is spent, so the cycle ends after it. */
const lightWith = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces, options });
/** Light to act with dice 0 and 2. */
const lightTwo = (a: Face, b: Face, pieces: Piece[] = [], options: Partial<Options> = {}) =>
	position({ step: 0, dice: [{ face: a, owner: 'light' }, SPENT, { face: b, owner: 'light' }, SPENT], pieces, options });
const piece = (s: State, name: string) => s.board[at(name).row][at(name).col].piece;
const castOn = (name: string, dieId = 0): Action => ({ type: 'cast-rune', dieId, target: at(name) });
const evolveOn = (name: string, dieId = 0): Action => ({ type: 'evolve', dieId, target: at(name) });
const attackOn = (name: string, dieId = 0): Action => ({ type: 'attack', dieId, target: at(name) });
const warpOn = (name: string, dieId = 0): Action => ({ type: 'warp', dieId, target: at(name) });
const pull = (dieId = 0): Action => ({ type: 'pull', dieIds: [dieId] });
const has = (s: State, a: Action) => legalActions(s).some(x => JSON.stringify(x) === JSON.stringify(a));

describe('AXIS v3.11', () => {
	it('is a preset: Runes only, territory Pulls once a cycle, alternating lead, and a 16-cycle limit', () => {
		const s = createGame(1);
		expect(s.options).to.deep.equal(PRESETS['v3.11']);
		expect(s.options).to.include({ gemCast: false, pull: 'advantage', pullLimit: 'cycle', leadRule: 'alternate', cycleCap: 16, earlyEndings: false });
		expect(legalActions(lightTwo('fire', 'fire')).some(a => a.type === 'cast-gem')).to.equal(false);
		expect(legalActions(lightTwo('fire', 'fire', [], { gemCast: true })).some(a => a.type === 'cast-gem')).to.equal(true);
	});

	it('keeps options whole and in range: the cycle limit runs 12 to 99, and unknown choices take their defaults', () => {
		expect(normalizeOptions({ cycleCap: 5 }).cycleCap).to.equal(12);
		expect(normalizeOptions({ cycleCap: 200 }).cycleCap).to.equal(99);
		expect(normalizeOptions({ cycleCap: 0 }).cycleCap).to.equal(99, 'no limit, before v3.11');
		expect(normalizeOptions({ pullCap: 9 }).pullCap).to.equal(4);
		expect(normalizeOptions({ pull: 'nonsense' as never, leadRule: 'trailing' })).to.include({ pull: 'advantage', leadRule: 'trailing' });
		expect(createGame(1, { cycleCap: 3 }).options.cycleCap).to.equal(12);
	});

	describe('a die on an enemy piece', () => {
		it('cracks a healthy piece, any tier, and moves no Force', () => {
			for (const tier of ['rune', 'gem', 'atom'] as Tier[]) {
				const s = applyAction(lightWith('fire', [['B2', 'dark', tier]]), attackOn('B2'));
				expect(piece(s, 'B2')).to.deep.equal({ owner: 'dark', tier, cracked: true });
				expect(s.force).to.equal(0);
				expect(only(s, 'Piece Cracked')).to.deep.equal([{ player: 'light', owner: 'dark', position: at('B2'), tier, cause: 'direct' }]);
			}
		});

		it('breaks a cracked piece a tier down, for the Force; it stays cracked, and a cracked Rune is gone', () => {
			const atom = applyAction(lightWith('fire', [['B2', 'dark', 'atom', 'cracked']]), attackOn('B2'));
			expect(piece(atom, 'B2')).to.deep.equal({ owner: 'dark', tier: 'gem', cracked: true });
			expect(atom.force).to.equal(1);
			const rune = applyAction(lightWith('fire', [['B2', 'dark', 'rune', 'cracked']]), attackOn('B2'));
			expect(piece(rune, 'B2')).to.equal(null);
			expect(rune.lost.dark).to.equal(1);
		});

		it('with cracksPersist off, a broken piece is healthy on its new tier', () => {
			const s = applyAction(lightWith('fire', [['B2', 'dark', 'atom', 'cracked']], { cracksPersist: false }), attackOn('B2'));
			expect(piece(s, 'B2')).to.deep.equal({ owner: 'dark', tier: 'gem' });
		});

		it('with dieAttack break, breaks a healthy piece at once (only an existing crack carries over)', () => {
			const s = applyAction(lightWith('fire', [['B2', 'dark', 'atom']], { dieAttack: 'break' }), attackOn('B2'));
			expect(piece(s, 'B2')).to.deep.equal({ owner: 'dark', tier: 'gem' });
			expect(s.force).to.equal(1);
		});
	});

	describe('pulses', () => {
		/** A pulse of tier `by` from B2 on Dark's piece of tier `target` at C3, its diagonal: a Cast for a Rune, an Evolve for a Gem or an Atom. */
		const pulseOn = (by: Tier, target: Tier, cracked = false, options: Partial<Options> = {}): State => {
			const pieces: Piece[] = [['C3', 'dark', target, ...(cracked ? (['cracked'] as const) : [])]];
			if (by === 'rune') return applyAction(lightWith('fire', pieces, options), castOn('B2'));
			pieces.push(['B2', 'light', by === 'gem' ? 'rune' : 'gem']);
			return applyAction(lightWith('fire', pieces, options), evolveOn('B2'));
		};
		const outcome = (s: State) => (only(s, 'Piece Cracked').length ? 'crack' : only(s, 'Piece Attacked').length ? 'break' : 'none');

		it('hit any tier: a higher tier breaks a healthy lower piece, an equal or lower one cracks it', () => {
			const table: Record<Tier, Record<Tier, string>> = {
				rune: { rune: 'crack', gem: 'crack', atom: 'crack' },
				gem: { rune: 'break', gem: 'crack', atom: 'crack' },
				atom: { rune: 'break', gem: 'break', atom: 'crack' },
			};
			for (const by of ['rune', 'gem', 'atom'] as Tier[]) {
				for (const target of ['rune', 'gem', 'atom'] as Tier[]) {
					expect(outcome(pulseOn(by, target)), `${by} on a healthy ${target}`).to.equal(table[by][target]);
					expect(outcome(pulseOn(by, target, true)), `${by} on a cracked ${target}`).to.equal('break');
				}
			}
		});

		it('break a healthy piece to a healthy lower tier, and only Breaks move the Force', () => {
			const s = pulseOn('atom', 'gem');
			expect(piece(s, 'C3')).to.deep.equal({ owner: 'dark', tier: 'rune' });
			expect(s.force).to.equal(1);
			expect(pulseOn('rune', 'atom').force).to.equal(0);
		});

		it("with pulseReach lower, reach only lower tiers (v3.10): a Rune's × rays reach nothing", () => {
			expect(outcome(pulseOn('rune', 'rune', false, { pulseReach: 'lower' }))).to.equal('none');
			expect(only(pulseOn('rune', 'rune', false, { pulseReach: 'lower' }), 'Pulse Fired')[0].rays).to.have.length(4);
			expect(outcome(pulseOn('gem', 'gem', false, { pulseReach: 'lower' }))).to.equal('none');
			expect(outcome(pulseOn('atom', 'gem', false, { pulseReach: 'lower' }))).to.equal('break');
		});

		it('heal a cracked piece instead of evolving it; healing never pulses', () => {
			const s = applyAction(lightWith('fire', [['B1', 'light', 'gem', 'cracked'], ['A2', 'light', 'rune']]), castOn('B2'));
			expect(piece(s, 'B1')).to.deep.equal({ owner: 'light', tier: 'gem' });
			expect(piece(s, 'A2')).to.deep.equal({ owner: 'light', tier: 'gem' });
			expect(only(s, 'Piece Healed')).to.deep.equal([{ player: 'light', position: at('B1'), tier: 'gem', cause: 'pulse' }]);
			expect(only(s, 'Pulse Fired')).to.have.length(1);
		});

		it('with healFirst off, evolve a cracked piece, whole again', () => {
			const s = applyAction(lightWith('fire', [['B1', 'light', 'gem', 'cracked']], { healFirst: false }), castOn('B2'));
			expect(piece(s, 'B1')).to.deep.equal({ owner: 'light', tier: 'atom' });
		});

		it('stop at a cracked Atom, healing it with a + ray; with crackedConduct they pass through it', () => {
			const pieces: Piece[] = [['C2', 'light', 'atom', 'cracked'], ['D2', 'light', 'rune']];
			const stopped = applyAction(lightWith('fire', pieces), castOn('B2'));
			expect(piece(stopped, 'C2')).to.deep.equal({ owner: 'light', tier: 'atom' });
			expect(piece(stopped, 'D2')).to.deep.equal({ owner: 'light', tier: 'rune' });
			const passed = applyAction(lightWith('fire', pieces, { crackedConduct: true }), castOn('B2'));
			expect(piece(passed, 'C2')).to.deep.equal({ owner: 'light', tier: 'atom', cracked: true });
			expect(piece(passed, 'D2')).to.deep.equal({ owner: 'light', tier: 'gem' });
		});

		it('move the Force by knockForce: every Break, a pulse’s only, or one step a pulse', () => {
			const twoRunes: Piece[] = [['B2', 'light', 'gem'], ['A1', 'dark', 'rune'], ['C3', 'dark', 'rune']];
			const force = (knockForce: Options['knockForce']) => applyAction(lightWith('fire', twoRunes, { knockForce }), evolveOn('B2')).force;
			expect([force('all'), force('pulses'), force('per-pulse')]).to.deep.equal([2, 2, 1]);
			const byDie = (knockForce: Options['knockForce']) => applyAction(lightWith('fire', [['B2', 'dark', 'rune', 'cracked']], { knockForce }), attackOn('B2')).force;
			expect([byDie('all'), byDie('pulses'), byDie('per-pulse')]).to.deep.equal([1, 0, 0]);
		});
	});

	describe('your own pieces', () => {
		it('a die cannot Evolve a cracked Rune or Gem: only a + ray heals it', () => {
			const s = lightWith('fire', [['B2', 'light', 'gem', 'cracked']]);
			expect(validateAction(s, evolveOn('B2'))).to.match(/healed only by a \+ ray/);
			expect(legalActions(s).some(a => a.type !== 'pull' && 'target' in a && JSON.stringify(a.target) === JSON.stringify(at('B2')))).to.equal(false);
		});

		it('a cracked Atom can still Warp, for the full Force', () => {
			const s = applyAction(lightWith('fire', [['B2', 'light', 'atom', 'cracked']]), warpOn('B2'));
			expect(piece(s, 'B2')).to.equal(null);
			expect(s.force).to.equal(3);
			expect(only(s, 'Piece Warped')[0]).to.include({ tier: 'atom' });
		});

		it('with warpAnyTier, a Rune Warps for 1 and a Gem for 2, beside its Evolve', () => {
			const rune = lightWith('fire', [['B2', 'light', 'rune']], { warpAnyTier: true });
			expect(has(rune, evolveOn('B2')) && has(rune, warpOn('B2'))).to.equal(true);
			expect(applyAction(rune, warpOn('B2')).force).to.equal(1);
			expect(applyAction(lightWith('fire', [['B2', 'light', 'gem']], { warpAnyTier: true }), warpOn('B2')).force).to.equal(2);
			expect(has(lightWith('fire', [['B2', 'light', 'rune']]), warpOn('B2'))).to.equal(false);
		});
	});

	describe('Pull', () => {
		const fire: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'gem'], ['A2', 'dark', 'rune']];

		it("moves the Force by your pieces on the die's element less theirs, and is closed at 0 or less", () => {
			const s = applyAction(lightWith('fire', fire), pull());
			expect(s.force).to.equal(1);
			expect(only(s, 'Dice Pulled')[0]).to.deep.include({ force: 1, element: 'fire' });
			const even = lightWith('fire', [...fire, ['B2', 'dark', 'atom']]);
			expect(has(even, pull())).to.equal(false);
			expect(validateAction(even, pull())).to.equal('You have no more pieces than they do on Fire.');
			expect(validateAction(lightWith('water', fire), pull())).to.match(/on Water/);
		});

		it('counts only your pieces with population, holds at pullCap, and leaves cracked pieces out with pullHealthyOnly', () => {
			expect(applyAction(lightWith('fire', [...fire, ['B2', 'dark', 'atom']], { pull: 'population' }), pull()).force).to.equal(2);
			const four: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'rune', 'cracked'], ['A2', 'light', 'rune'], ['B2', 'light', 'rune', 'cracked']];
			expect(applyAction(lightWith('fire', four), pull()).force).to.equal(4);
			expect(applyAction(lightWith('fire', four, { pullCap: 2 }), pull()).force).to.equal(2);
			expect(applyAction(lightWith('fire', four, { pullHealthyOnly: true }), pull()).force).to.equal(2);
		});

		it('with a Wild, counts your best element (the first in order on a tie)', () => {
			const board: Piece[] = [['A1', 'light', 'rune'], ['C1', 'light', 'rune'], ['D1', 'light', 'atom'], ['C3', 'dark', 'rune']];
			const s = applyAction(lightWith('wild', board), pull());
			expect(only(s, 'Dice Pulled')[0]).to.deep.include({ force: 2, element: 'water' });
			expect(logOf(s.lastEvents).some(l => l.text.startsWith('Light pulls +2 with Wild (Water).'))).to.equal(true);
			const tie = applyAction(lightWith('wild', [...board, ['B1', 'light', 'rune']]), pull());
			expect(only(tie, 'Dice Pulled')[0]).to.deep.include({ force: 2, element: 'fire' });
			expect(has(lightWith('wild', [['C3', 'dark', 'rune']]), pull())).to.equal(false);
		});

		it('takes the dice the setup allows: any, elemental only, or Wilds only', () => {
			const board: Piece[] = [['A1', 'light', 'rune'], ['C1', 'light', 'rune']];
			expect(has(lightWith('wild', board, { pullDice: 'elemental' }), pull())).to.equal(false);
			expect(has(lightWith('fire', board, { pullDice: 'elemental' }), pull())).to.equal(true);
			expect(has(lightWith('fire', board, { pullDice: 'wild' }), pull())).to.equal(false);
			expect(has(lightWith('wild', board, { pullDice: 'wild' }), pull())).to.equal(true);
		});

		it('is once a cycle (pullLimit die lifts that), with one die at a time', () => {
			const board: Piece[] = [['A1', 'light', 'rune'], ['B1', 'light', 'rune']];
			const s = lightTwo('fire', 'fire', board);
			expect(validateAction(s, { type: 'pull', dieIds: [0, 2] })).to.equal('Pull with one die.');
			s.dice[0] = { ...s.dice[0], used: true, pulled: true };
			expect(has(s, pull(2))).to.equal(false);
			expect(validateAction(s, pull(2))).to.equal('You have already Pulled this cycle.');
			expect(has({ ...s, options: { ...s.options, pullLimit: 'die' } }, pull(2))).to.equal(true);
		});
	});

	describe('passing', () => {
		it('passes over a player with no move, who keeps the die for a later slot (there is no Discard)', () => {
			// Light's Fire squares hold only their own cracked pieces, which a die can't Evolve, and count for nothing.
			const stuck: Piece[] = [['A1', 'light', 'rune', 'cracked'], ['B1', 'light', 'gem', 'cracked'], ['A2', 'light', 'rune', 'cracked'], ['B2', 'light', 'rune', 'cracked']];
			const s = position({
				step: 1,
				dice: [{ ...SPENT, owner: 'light' }, { face: 'wild', owner: 'dark' }, { face: 'fire', owner: 'light' }, { face: 'wild', owner: 'dark' }],
				pieces: stuck,
				options: { pullHealthyOnly: true, wrapPulses: false },
			});
			const after = applyAction(s, castOn('D4', 1));
			expect(only(after, 'Turn Passed')).to.deep.equal([{ player: 'light', step: 2 }]);
			expect(types(after).slice(-2)).to.deep.equal(['Turn Passed', 'Turn Started']);
			expect([after.turn, after.step, after.dice[2].used]).to.deep.equal(['dark', 3, false]);
			expect(logOf(after.lastEvents).map(l => l.text)).to.include('Light has no move and passes.');
		});
	});

	describe('lead and ending', () => {
		it('alternates the lead whatever the Force; force and trailing follow the Force, and an even Force alternates', () => {
			const s = createGame(1);
			const lead = (leadRule: Options['leadRule'], force: number) => nextLead({ ...s, lead: 'light', force, options: { ...s.options, leadRule } });
			expect([lead('alternate', 3), lead('force', 3), lead('trailing', 3)]).to.deep.equal(['dark', 'light', 'dark']);
			expect([lead('force', -2), lead('trailing', -2)]).to.deep.equal(['dark', 'light']);
			expect([lead('alternate', 0), lead('force', 0), lead('trailing', 0)]).to.deep.equal(['dark', 'dark', 'dark']);
		});

		/** Dark's last action of a cycle (a Wild Cast on D4, which pulses at nothing). */
		const endOfCycle = (pieces: Piece[], options: Partial<Options>, supply: Record<PlayerSide, number>, cycle: number) => {
			const s = position({
				step: 3,
				dice: [{ ...SPENT, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, { face: 'wild', owner: 'dark' }],
				pieces,
				options: { atommate: false, wrapPulses: false, ...options },
				cycle,
			});
			s.supply = { ...supply };
			return applyAction(s, castOn('D4', 3));
		};

		it('ends only at the cycle limit: an empty supply or a full board plays on (earlyEndings brings them back)', () => {
			expect(endOfCycle([], {}, { light: 0, dark: 4 }, 1).phase).to.equal('draft');
			expect(only(endOfCycle([], { earlyEndings: true }, { light: 0, dark: 4 }, 1), 'Game Ended')[0]).to.include({ ending: 'supply' });
			const names = ['A1', 'B1', 'C1', 'D1', 'A2', 'B2', 'C2', 'D2', 'A3', 'B3', 'C3', 'D3', 'A4', 'B4', 'C4'];
			const full = names.map((name, i): Piece => [name, i % 2 ? 'dark' : 'light', 'atom']);
			expect(endOfCycle(full, {}, { light: 4, dark: 4 }, 1).phase).to.equal('draft');
			expect(endOfCycle([], {}, { light: 4, dark: 4 }, 15).phase).to.equal('draft');
			const last = endOfCycle([['A1', 'light', 'atom', 'cracked']], {}, { light: 4, dark: 4 }, 16);
			expect(only(last, 'Game Ended')[0]).to.include({ ending: 'cycle-cap', winner: 'light', reason: 'atoms' });
		});

		it('counts cracked Atoms for Atommate, unless atommateHealthy', () => {
			const line: Piece[] = [['A1', 'light', 'atom'], ['B1', 'light', 'atom', 'cracked'], ['C1', 'light', 'atom'], ['D1', 'light', 'atom']];
			expect(atommateOf(lightWith('fire', line), 'light')).to.have.length(4);
			expect(atommateOf(lightWith('fire', line, { atommateHealthy: true }), 'light')).to.equal(null);
		});
	});

	describe('full games', () => {
		/** The rulebook's test variants on top of the default (A, Dominion). */
		const VARIANTS: Record<string, Partial<Options>> = {
			A: {},
			B: { knockForce: 'per-pulse' },
			C: { pullHealthyOnly: true },
			D: { warpForce: 0 },
			E: { pullCap: 2 },
			F: { cracksPersist: false },
			G: { wrapPulses: false },
			population: { pull: 'population' },
			flat: { pull: 'flat', pullLimit: 'die' },
			legacyCombat: { pulseReach: 'lower', dieAttack: 'break' },
			gems: { gemCast: true, warpAnyTier: true, leadRule: 'trailing', cycleCap: 24 },
		};
		const names = Object.keys(VARIANTS);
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

		it('finishes every game with random legal moves, and its events replay to the same board', () => {
			for (let seed = 0; seed < 110; seed++) {
				const { s, events } = play(seed, (st, rng) => {
					const actions = legalActions(st);
					return actions[Math.floor(rng() * actions.length)];
				}, VARIANTS[names[seed % names.length]]);
				expect(s.phase, `seed ${seed}`).to.equal('game-over');
				const rebuilt = replay(events);
				expect(rebuilt.board, `seed ${seed}`).to.deep.equal(s.board);
				expect([rebuilt.force, rebuilt.winner], `seed ${seed}`).to.deep.equal([s.force, s.winner]);
			}
		});

		it('finishes bot-versus-bot games under each variant', () => {
			for (let seed = 0; seed < names.length; seed++) {
				const { s } = play(seed, (st, rng) => chooseBotAction(st, rng), VARIANTS[names[seed]]);
				expect(s.phase, names[seed]).to.equal('game-over');
			}
		});
	});
});
