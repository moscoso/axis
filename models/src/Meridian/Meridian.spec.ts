import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { inElementLines, openCells } from './board';
import { chooseBotAction } from './bot';
import { effectsOf, MeridianEvent, MeridianEventOf, MeridianEventType } from './events';
import { applyAction, createGame, legalActions, validateAction } from './rules';
import { Action, ELEMENTS, Face, Options, Position, RuneState, State } from './types';
import { mulberry32 } from '../Utility/rng';

/** "B2" → { row: 1, col: 1 } (columns A–D, rows 1–4). */
const at = (name: string): Position => ({ row: Number(name[1]) - 1, col: 'ABCD'.indexOf(name[0]) });

const rune = (s: State, name: string) => s.board[at(name).row][at(name).col].rune;

type RuneSpec = [string, PlayerSide, RuneState];
type DieSpec = { face: Face; owner: PlayerSide; used?: boolean };

/**
 * A round-1 state (Light leads, so inscribing runs Dark, Light, Dark, Light)
 * at the given inscription step, with the given dice and Runes.
 */
function inscribing(spec: {
	step: number;
	dice: DieSpec[];
	runes?: RuneSpec[];
	rift?: number;
	options?: Partial<Options>;
}): State {
	const s = createGame(1, spec.options);
	s.phase = 'inscribe';
	s.step = spec.step;
	s.turn = spec.step % 2 === 0 ? 'dark' : 'light';
	s.dice = spec.dice.map((d, id) => ({ id, face: d.face, owner: d.owner, used: d.used ?? false }));
	s.rift = spec.rift ?? 0;
	for (const [name, owner, state] of spec.runes ?? []) {
		s.board[at(name).row][at(name).col].rune = { owner, state };
	}
	return s;
}

describe('Meridian', () => {
	describe('setup', () => {
		it('uses the Pinwheel layout: Fire B1, Water D2, Air A3, Earth C4', () => {
			const s = createGame(1);
			const cruxes = s.board.flat().filter(c => c.crux).map(c => `${c.crux}@${'ABCD'[c.position.col]}${c.position.row + 1}`);
			expect(cruxes.sort()).to.deep.equal(['air@A3', 'earth@C4', 'fire@B1', 'water@D2']);
			expect(openCells(s.board)).to.have.length(12);
		});

		it('gives every element exactly 6 open squares', () => {
			const s = createGame(1);
			for (const el of ELEMENTS) {
				expect(openCells(s.board).filter(c => inElementLines(c, el))).to.have.length(6);
			}
		});

		it('starts round 1 with Light leading the draft', () => {
			const s = createGame(1);
			expect(s.round).to.equal(1);
			expect(s.phase).to.equal('draft');
			expect(s.turn).to.equal('light');
			expect(s.dice).to.have.length(4);
			expect(s.supply).to.deep.equal({ light: 8, dark: 8 });
			expect(s.rift).to.equal(0);
		});

		it('rolls the same dice for the same seed', () => {
			expect(createGame(42).dice).to.deep.equal(createGame(42).dice);
		});

		it('builds random layouts with one Crux per row and column', () => {
			for (let seed = 0; seed < 20; seed++) {
				const s = createGame(seed, { layout: 'random' });
				const cruxes = s.board.flat().filter(c => c.crux);
				expect(new Set(cruxes.map(c => c.position.row)).size).to.equal(4);
				expect(new Set(cruxes.map(c => c.position.col)).size).to.equal(4);
				for (const el of ELEMENTS) {
					expect(openCells(s.board).filter(c => inElementLines(c, el))).to.have.length(6);
				}
			}
		});
	});

	describe('draft', () => {
		/** Element faces so no die is auto-skipped when inscribing starts. */
		const freshGame = (options?: Partial<Options>): State => {
			const s = createGame(1, options);
			s.dice.forEach(d => (d.face = 'fire'));
			return s;
		};

		it('alternates lead, other, lead, then gives the last die to the other player', () => {
			let s = freshGame();
			s = applyAction(s, { type: 'draft', dieId: 0 });
			expect(s.turn).to.equal('dark');
			s = applyAction(s, { type: 'draft', dieId: 1 });
			expect(s.turn).to.equal('light');
			s = applyAction(s, { type: 'draft', dieId: 2 });
			expect(s.dice.map(d => d.owner)).to.deep.equal(['light', 'dark', 'light', 'dark']);
			expect(s.phase).to.equal('inscribe');
		});

		it('runs lead, other, other, lead in the snake variant', () => {
			let s = freshGame({ draftOrder: 'snake' });
			s = applyAction(s, { type: 'draft', dieId: 0 });
			s = applyAction(s, { type: 'draft', dieId: 1 });
			expect(s.turn).to.equal('dark');
			s = applyAction(s, { type: 'draft', dieId: 2 });
			expect(s.dice.map(d => d.owner)).to.deep.equal(['light', 'dark', 'dark', 'light']);
		});

		it('rejects a die that was already drafted', () => {
			const s = applyAction(freshGame(), { type: 'draft', dieId: 0 });
			expect(validateAction(s, { type: 'draft', dieId: 0 })).to.be.a('string');
		});
	});

	describe('placing and the pulse', () => {
		it('places an Exhausted Rune and resolves + and × around it', () => {
			const s = inscribing({
				step: 1,
				dice: [{ face: 'water', owner: 'dark', used: true }, { face: 'fire', owner: 'light' }],
				runes: [
					['A2', 'light', 'exhausted'], // + friendly exhausted → charged
					['C2', 'light', 'active'], // + friendly active → Overflow
					['A1', 'dark', 'active'], // × enemy active → exhausted
					['C1', 'dark', 'exhausted'], // × enemy exhausted → Shattered
					['C3', 'light', 'active'], // × friendly: untouched
					['B3', 'dark', 'active'], // + enemy: untouched
				],
			});
			const next = applyAction(s, { type: 'place', dieId: 1, target: at('B2') });

			expect(rune(next, 'B2')).to.deep.equal({ owner: 'light', state: 'exhausted' });
			expect(rune(next, 'A2')!.state).to.equal('active');
			expect(rune(next, 'C2')!.state).to.equal('active');
			expect(rune(next, 'A1')!.state).to.equal('exhausted');
			expect(rune(next, 'C1')).to.equal(null);
			expect(rune(next, 'C3')!.state).to.equal('active');
			expect(rune(next, 'B3')!.state).to.equal('active');
			expect(next.rift).to.equal(2);
			expect(next.supply.light).to.equal(7);
			expect(next.lastEffects.map(e => e.kind).sort()).to.deep.equal(
				['charged', 'exhausted', 'overflow', 'placed', 'shattered']
			);
		});

		it('can enter Active when that option is set', () => {
			const s = inscribing({ step: 0, dice: [{ face: 'fire', owner: 'dark' }], options: { runesEnter: 'active' } });
			const next = applyAction(s, { type: 'place', dieId: 0, target: at('B2') });
			expect(rune(next, 'B2')!.state).to.equal('active');
		});

		it(`only places in the die's row or column`, () => {
			const s = inscribing({ step: 0, dice: [{ face: 'fire', owner: 'dark' }] });
			expect(validateAction(s, { type: 'place', dieId: 0, target: at('C2') })).to.match(/not in the Fire/);
			expect(validateAction(s, { type: 'place', dieId: 0, target: at('B1') })).to.match(/not empty/);
		});

		it('lets Override exhaust an Active Rune to place anywhere', () => {
			const s = inscribing({
				step: 0,
				dice: [{ face: 'fire', owner: 'dark' }],
				runes: [['A4', 'dark', 'active'], ['D4', 'dark', 'exhausted']],
			});
			expect(validateAction(s, { type: 'place', dieId: 0, target: at('C2'), override: at('D4') })).to.match(/Active Runes/);
			const next = applyAction(s, { type: 'place', dieId: 0, target: at('C2'), override: at('A4') });
			expect(rune(next, 'A4')!.state).to.equal('exhausted');
			expect(rune(next, 'C2')!.owner).to.equal('dark');
		});
	});

	describe('aim', () => {
		it('charges your own Rune, overflowing when it is already Active', () => {
			const s = inscribing({
				step: 0,
				dice: [{ face: 'dark', owner: 'dark' }],
				runes: [['A1', 'dark', 'exhausted'], ['A2', 'dark', 'active']],
			});
			const charged = applyAction(s, { type: 'aim', dieId: 0, target: at('A1') });
			expect(rune(charged, 'A1')!.state).to.equal('active');
			const overflow = applyAction(s, { type: 'aim', dieId: 0, target: at('A2') });
			expect(overflow.rift).to.equal(-1);
		});

		it(`drains the opponent's Rune, shattering it when it is already Exhausted`, () => {
			const s = inscribing({
				step: 0,
				dice: [{ face: 'light', owner: 'dark' }],
				runes: [['A1', 'light', 'active'], ['A2', 'light', 'exhausted']],
			});
			expect(rune(applyAction(s, { type: 'aim', dieId: 0, target: at('A1') }), 'A1')!.state).to.equal('exhausted');
			const shattered = applyAction(s, { type: 'aim', dieId: 0, target: at('A2') });
			expect(rune(shattered, 'A2')).to.equal(null);
			expect(shattered.rift).to.equal(-1);
		});

		it('needs a Rune of the die color', () => {
			const s = inscribing({ step: 0, dice: [{ face: 'light', owner: 'dark' }], runes: [['A1', 'dark', 'active']] });
			expect(validateAction(s, { type: 'aim', dieId: 0, target: at('A1') })).to.match(/Light Rune/);
		});
	});

	describe('rally', () => {
		it(`flips your Exhausted Runes in the element's lines and uses both actions`, () => {
			const s = inscribing({
				step: 1,
				dice: [
					{ face: 'air', owner: 'dark', used: true },
					{ face: 'fire', owner: 'dark' },
					{ face: 'water', owner: 'light' },
					{ face: 'water', owner: 'light' },
				],
				runes: [['A2', 'light', 'exhausted'], ['D4', 'light', 'exhausted'], ['A4', 'light', 'exhausted']],
			});
			let next = applyAction(s, { type: 'rally', dieIds: [2, 3] });
			expect(rune(next, 'A2')!.state).to.equal('active');
			expect(rune(next, 'D4')!.state).to.equal('active');
			expect(rune(next, 'A4')!.state).to.equal('exhausted');
			expect(next.rift).to.equal(0);
			expect(next.turn).to.equal('dark');

			// Dark's action is the last one this round: Light's second slot is empty.
			next = applyAction(next, { type: 'place', dieId: 1, target: at('C1') });
			expect(next.round).to.equal(2);
			expect(next.phase).to.equal('draft');
			expect(next.lead).to.equal('dark');
		});

		it('is not allowed when it would flip nothing', () => {
			const s = inscribing({
				step: 1,
				dice: [{ face: 'water', owner: 'light' }, { face: 'water', owner: 'light' }],
				runes: [['A4', 'light', 'exhausted']],
			});
			expect(validateAction(s, { type: 'rally', dieIds: [0, 1] })).to.match(/at least one/);
			expect(legalActions(s).some(a => a.type === 'rally')).to.equal(false);
		});
	});

	describe('skipping', () => {
		it('only allows a pass when no die has a legal use', () => {
			const stuck = inscribing({ step: 0, dice: [{ face: 'light', owner: 'dark' }] });
			expect(legalActions(stuck)).to.deep.equal([{ type: 'pass', dieId: 0 }]);
			const free = inscribing({ step: 0, dice: [{ face: 'fire', owner: 'dark' }] });
			expect(validateAction(free, { type: 'pass', dieId: 0 })).to.match(/no legal use/);
		});

		it('skips a die with no legal use automatically', () => {
			const s = inscribing({
				step: 2,
				dice: [{ face: 'fire', owner: 'dark' }, { face: 'light', owner: 'light' }],
			});
			const next = applyAction(s, { type: 'place', dieId: 0, target: at('B2') });
			expect(next.round).to.equal(2);
			expect(next.log.some(l => /skipped/.test(l.text))).to.equal(true);
		});
	});

	describe('winning', () => {
		it('ends the game the moment the Rift reaches the target', () => {
			const s = inscribing({
				step: 1,
				dice: [{ face: 'fire', owner: 'light' }, { face: 'fire', owner: 'light' }],
				runes: [['A2', 'light', 'active']],
				rift: 5,
			});
			const next = applyAction(s, { type: 'place', dieId: 0, target: at('B2') });
			expect(next.phase).to.equal('game-over');
			expect(next.winner).to.equal('light');
			expect(next.winReason).to.equal('rift-break');
		});

		const fullBoard = (lightActive: number, darkActive: number): RuneSpec[] => {
			const names = ['A1', 'C1', 'D1', 'A2', 'B2', 'C2', 'B3', 'C3', 'D3', 'A4', 'B4', 'D4'];
			return names.map((name, i): RuneSpec => {
				const owner: PlayerSide = i % 2 === 0 ? 'light' : 'dark';
				const index = Math.floor(i / 2);
				const active = owner === 'light' ? index < lightActive : index < darkActive;
				return [name, owner, active ? 'active' : 'exhausted'];
			});
		};

		const finalSkip = (lightActive: number, darkActive: number, rift = 0): State => {
			const s = inscribing({
				step: 3,
				dice: [{ face: 'water', owner: 'light' }],
				runes: fullBoard(lightActive, darkActive),
				rift,
			});
			return applyAction(s, { type: 'pass', dieId: 0 });
		};

		it('ends by Attrition on a full board: most Active Runes wins', () => {
			const end = finalSkip(4, 2);
			expect(end.phase).to.equal('game-over');
			expect(end.winner).to.equal('light');
			expect(end.winReason).to.equal('attrition');
		});

		it('breaks Attrition ties with the Rift, then calls a draw', () => {
			expect(finalSkip(3, 3, -1).winner).to.equal('dark');
			expect(finalSkip(3, 3, 0).winner).to.equal('draw');
		});

		it('ends at the end of the round when a supply runs out', () => {
			const s = inscribing({ step: 3, dice: [{ face: 'fire', owner: 'light' }] });
			s.supply.light = 1;
			const next = applyAction(s, { type: 'place', dieId: 0, target: at('B2') });
			expect(next.phase).to.equal('game-over');
			expect(next.winReason).to.equal('attrition');
		});
	});

	describe('events', () => {
		const types = (s: State) => s.lastEvents.map(e => e.type);
		const only = <T extends MeridianEventType>(s: State, type: T) =>
			s.lastEvents.filter((e): e is MeridianEventOf<T> => e.type === type).map(e => e.payload);

		it('opens a game with Game Started, Round Started and the first roll', () => {
			const s = createGame(7);
			expect(types(s)).to.deep.equal(['Game Started', 'Round Started', 'Dice Rolled']);
			expect(only(s, 'Round Started')).to.deep.equal([{ round: 1, lead: 'light' }]);
			expect(only(s, 'Dice Rolled')[0].faces).to.deep.equal(s.dice.map(d => d.face));
			expect(only(s, 'Game Started')[0].seed).to.equal(7);
		});

		it('orders a placement: Rune Placed, Pulse Fired, then each effect in pulse order', () => {
			const s = inscribing({
				step: 1,
				dice: [{ face: 'water', owner: 'dark', used: true }, { face: 'fire', owner: 'light' }],
				runes: [
					['A1', 'dark', 'active'],
					['C1', 'dark', 'exhausted'],
					['A2', 'light', 'exhausted'],
					['C2', 'light', 'active'],
				],
			});
			const next = applyAction(s, { type: 'place', dieId: 1, target: at('B2') });
			expect(types(next)).to.deep.equal([
				'Rune Placed',
				'Pulse Fired',
				'Rune Exhausted', // A1
				'Rune Shattered', // C1
				'Rift Moved',
				'Rune Charged', // A2
				'Overflow', // C2
				'Rift Moved',
				'Round Ended', // nobody holds a die
				'Round Started',
				'Dice Rolled',
			]);
			expect(only(next, 'Rune Placed')).to.deep.equal([
				{ player: 'light', dieId: 1, element: 'fire', position: at('B2'), state: 'exhausted' },
			]);
			expect(only(next, 'Rune Shattered')).to.deep.equal([
				{ player: 'light', owner: 'dark', position: at('C1'), cause: 'pulse' },
			]);
			expect(only(next, 'Rift Moved').map(r => [r.from, r.to, r.cause])).to.deep.equal([
				[0, 1, 'shatter'],
				[1, 2, 'overflow'],
			]);
			expect(only(next, 'Dice Rolled')[0].faces).to.deep.equal(next.dice.map(d => d.face));
		});

		it('exhausts the Override Rune before placing', () => {
			const s = inscribing({
				step: 0,
				dice: [{ face: 'fire', owner: 'dark' }, { face: 'fire', owner: 'light' }],
				runes: [['A4', 'dark', 'active']],
			});
			const next = applyAction(s, { type: 'place', dieId: 0, target: at('C2'), override: at('A4') });
			expect(types(next).slice(0, 3)).to.deep.equal(['Rune Exhausted', 'Rune Placed', 'Pulse Fired']);
			expect(only(next, 'Rune Exhausted')[0]).to.deep.equal({
				player: 'dark',
				owner: 'dark',
				position: at('A4'),
				cause: 'override',
			});
			expect(only(next, 'Rune Placed')[0].override).to.deep.equal(at('A4'));
			expect(next.lastEffects.map(e => e.kind)).to.deep.equal(['override', 'placed']);
		});

		it('includes the forced last pick and auto-skips in the draft that triggers them', () => {
			let s = createGame(1);
			const faces: Face[] = ['fire', 'dark', 'fire', 'dark'];
			s.dice.forEach((d, i) => (d.face = faces[i]));
			s = applyAction(s, { type: 'draft', dieId: 0 });
			expect(types(s)).to.deep.equal(['Die Drafted']);
			s = applyAction(s, { type: 'draft', dieId: 1 });
			s = applyAction(s, { type: 'draft', dieId: 2 });
			// Dark is handed die 3, then its Dark dice have no Rune to Aim at.
			expect(s.lastEvents).to.deep.equal([
				{ type: 'Die Drafted', payload: { player: 'light', dieId: 2, face: 'fire', forced: false } },
				{ type: 'Die Drafted', payload: { player: 'dark', dieId: 3, face: 'dark', forced: true } },
				{ type: 'Die Skipped', payload: { player: 'dark', dieId: 1, face: 'dark', auto: true } },
			]);
			expect(s.turn).to.equal('light');

			s = applyAction(s, { type: 'place', dieId: 0, target: at('B2') });
			expect(types(s)).to.deep.equal(['Rune Placed', 'Pulse Fired', 'Die Skipped']);

			s = applyAction(s, { type: 'place', dieId: 2, target: at('B3') });
			expect(types(s)).to.deep.equal([
				'Rune Placed',
				'Pulse Fired',
				'Rune Charged',
				'Round Ended',
				'Round Started',
				'Dice Rolled',
			]);
			expect(only(s, 'Round Started')).to.deep.equal([{ round: 2, lead: 'dark' }]);
			expect(only(s, 'Dice Rolled')[0]).to.deep.equal({ round: 2, faces: s.dice.map(d => d.face), rngCursor: 8 });
		});

		it('names the cause of Aim and Rally effects', () => {
			const aim = applyAction(
				inscribing({ step: 0, dice: [{ face: 'light', owner: 'dark' }, { face: 'fire', owner: 'light' }], runes: [['A2', 'light', 'exhausted']] }),
				{ type: 'aim', dieId: 0, target: at('A2') }
			);
			expect(types(aim)).to.deep.equal(['Rune Aimed', 'Rune Shattered', 'Rift Moved']);
			expect(only(aim, 'Rune Shattered')[0].cause).to.equal('aim');

			const rally = applyAction(
				inscribing({
					step: 1,
					dice: [
						{ face: 'air', owner: 'dark', used: true },
						{ face: 'fire', owner: 'dark' },
						{ face: 'water', owner: 'light' },
						{ face: 'water', owner: 'light' },
					],
					runes: [['A2', 'light', 'exhausted'], ['D4', 'light', 'exhausted']],
				}),
				{ type: 'rally', dieIds: [2, 3] }
			);
			expect(types(rally)).to.deep.equal(['Rallied', 'Rune Charged', 'Rune Charged']);
			expect(only(rally, 'Rallied')[0]).to.deep.equal({ player: 'light', dieIds: [2, 3], element: 'water', flipped: 2 });
			expect(only(rally, 'Rune Charged').map(c => c.cause)).to.deep.equal(['rally', 'rally']);
		});

		it('ends with Game Ended the moment the Rift breaks, with no Round Ended', () => {
			const s = inscribing({
				step: 1,
				dice: [{ face: 'fire', owner: 'light' }, { face: 'fire', owner: 'light' }],
				runes: [['A2', 'light', 'active']],
				rift: 5,
			});
			const next = applyAction(s, { type: 'place', dieId: 0, target: at('B2') });
			expect(types(next)).to.deep.equal(['Rune Placed', 'Pulse Fired', 'Overflow', 'Rift Moved', 'Game Ended']);
			expect(only(next, 'Game Ended')[0]).to.deep.equal({
				winner: 'light',
				reason: 'rift-break',
				rift: 6,
				active: { light: 1, dark: 0 },
			});
		});

		it('ends the last round with Round Ended, then Game Ended by Attrition', () => {
			const s = inscribing({ step: 3, dice: [{ face: 'fire', owner: 'light' }] });
			s.supply.light = 1;
			const next = applyAction(s, { type: 'place', dieId: 0, target: at('B2') });
			expect(types(next).slice(-2)).to.deep.equal(['Round Ended', 'Game Ended']);
			expect(only(next, 'Game Ended')[0].reason).to.equal('attrition');
		});

		/** Folds one action's events onto the previous board, the way the 3D view and a future reducer would. */
		const replay = (prev: State, events: MeridianEvent[]) => {
			const runes = prev.board.map(row => row.map(c => (c.rune ? { ...c.rune } : null)));
			let rift = prev.rift;
			for (const e of events) {
				switch (e.type) {
					case 'Rune Placed':
						runes[e.payload.position.row][e.payload.position.col] = { owner: e.payload.player, state: e.payload.state };
						break;
					case 'Rune Charged':
						runes[e.payload.position.row][e.payload.position.col]!.state = 'active';
						break;
					case 'Rune Exhausted':
						runes[e.payload.position.row][e.payload.position.col]!.state = 'exhausted';
						break;
					case 'Rune Shattered':
						runes[e.payload.position.row][e.payload.position.col] = null;
						break;
					case 'Rift Moved':
						expect(e.payload.from).to.equal(rift);
						expect(Math.abs(e.payload.to - e.payload.from)).to.equal(1);
						rift = e.payload.to;
						break;
				}
			}
			return { runes, rift };
		};

		it('carries enough to rebuild the board and Rift through whole bot games', () => {
			for (let seed = 0; seed < 12; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed, seed % 3 === 0 ? { layout: 'random' } : {});
				for (let i = 0; i < 500 && s.phase !== 'game-over'; i++) {
					const next = applyAction(s, chooseBotAction(s, rng));
					const { runes, rift } = replay(s, next.lastEvents);
					expect(runes, `seed ${seed} step ${i}`).to.deep.equal(next.board.map(row => row.map(c => c.rune)));
					expect(rift).to.equal(next.rift);
					const rolls = next.lastEvents.filter(e => e.type === 'Dice Rolled');
					if (next.round !== s.round) expect(rolls).to.have.length(1);
					if (rolls.length) expect(rolls[0].payload).to.include({ round: next.round });
					expect(next.lastEvents.at(-1)!.type === 'Game Ended').to.equal(next.phase === 'game-over');
					expect(next.lastEffects).to.deep.equal(effectsOf(next.lastEvents));
					s = next;
				}
				expect(s.phase).to.equal('game-over');
			}
		});
	});

	describe('full games', () => {
		const play = (seed: number, pick: (s: State) => Action, options?: Partial<Options>): State => {
			let s = createGame(seed, options);
			for (let i = 0; i < 500 && s.phase !== 'game-over'; i++) s = applyAction(s, pick(s));
			return s;
		};

		it('finishes every game when both sides make random legal moves', () => {
			for (let seed = 0; seed < 200; seed++) {
				const rng = mulberry32(seed);
				const options: Partial<Options> = seed % 2 ? { layout: 'random', runesEnter: 'active' } : {};
				const end = play(seed, s => {
					const actions = legalActions(s);
					return actions[Math.floor(rng() * actions.length)];
				}, options);
				expect(end.phase, `seed ${seed}`).to.equal('game-over');
				expect(end.winner, `seed ${seed}`).to.not.equal(null);
			}
		});

		it('finishes bot-versus-bot games', () => {
			for (let seed = 0; seed < 10; seed++) {
				const rng = mulberry32(seed);
				const end = play(seed, s => chooseBotAction(s, rng));
				expect(end.phase, `seed ${seed}`).to.equal('game-over');
			}
		});
	});
});
