import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { inElementLines, openCells } from './board';
import { chooseBotAction } from './bot';
import { effectsOf, MeridianEvent, MeridianEventOf, MeridianEventType } from './events';
import { evolve, replay } from './evolve';
import { logOf } from './log';
import { applyAction, coordName, createGame, inscribeOrder, legalActions, validateAction } from './rules';
import { Action, CRYSTAL_FACES, Element, ELEMENTS, Face, Options, Position, PRESETS, RuneState, State } from './types';
import { canEverAct } from './crystals';
import { mulberry32 } from '../Utility/rng';

/** These suites pin the v1.2 rules; the v1.3 suite at the end uses the defaults. */
const game = (seed: number, options: Partial<Options> = {}): State => createGame(seed, { ...PRESETS['v1.2'], ...options });

/**
 * A square by its internal test name: "B2" → { row: 1, col: 1 } (column A–D,
 * row from the top + 1). These names predate the chess-style names players see
 * (A1 at Light's bottom left); `sq` turns one into what the game shows.
 */
const at = (name: string): Position => ({ row: Number(name[1]) - 1, col: 'ABCD'.indexOf(name[0]) });
const sq = (name: string): string => coordName(at(name));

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
	const s = game(1, spec.options);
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
			const s = game(1);
			const cruxes = s.board.flat().filter(c => c.crux).map(c => `${c.crux}@${'ABCD'[c.position.col]}${c.position.row + 1}`);
			expect(cruxes.sort()).to.deep.equal(['air@A3', 'earth@C4', 'fire@B1', 'water@D2']);
			expect(openCells(s.board)).to.have.length(12);
		});

		it('gives every element exactly 6 open squares', () => {
			const s = game(1);
			for (const el of ELEMENTS) {
				expect(openCells(s.board).filter(c => inElementLines(c, el))).to.have.length(6);
			}
		});

		it('starts round 1 with Light leading the draft', () => {
			const s = game(1);
			expect(s.round).to.equal(1);
			expect(s.phase).to.equal('draft');
			expect(s.turn).to.equal('light');
			expect(s.dice).to.have.length(4);
			expect(s.supply).to.deep.equal({ light: 8, dark: 8 });
			expect(s.rift).to.equal(0);
		});

		it('rolls the same dice for the same seed', () => {
			expect(game(42).dice).to.deep.equal(game(42).dice);
		});

		it('builds random layouts with one Crux per row and column', () => {
			for (let seed = 0; seed < 20; seed++) {
				const s = game(seed, { layout: 'random' });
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
			const s = game(1, options);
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

		it('lets whoever picked first act first after a snake draft, alternating', () => {
			const order = (lead: PlayerSide, draftOrder: Options['draftOrder']) => inscribeOrder({ lead, options: { ...PRESETS['v1.2'], draftOrder } });
			expect(order('light', 'snake')).to.deep.equal(['light', 'dark', 'light', 'dark']);
			expect(order('dark', 'snake')).to.deep.equal(['dark', 'light', 'dark', 'light']);
			expect(order('light', 'alternate')).to.deep.equal(['dark', 'light', 'dark', 'light']);

			// Light leads round 1, so Light acts (or has a die skipped) first.
			let s = freshGame({ draftOrder: 'snake' });
			while (s.phase === 'draft') s = applyAction(s, legalActions(s)[0]);
			const first = s.lastEvents.find(e => (e.type === 'Turn Started' && e.payload.phase === 'inscribe') || e.type === 'Die Skipped');
			expect(first && 'player' in first.payload ? first.payload.player : null).to.equal('light');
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
			expect(next.lastEvents.some(e => e.type === 'Die Skipped' && e.payload.auto)).to.equal(true);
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
			const s = game(7);
			expect(types(s)).to.deep.equal(['Game Started', 'Round Started', 'Dice Rolled', 'Turn Started']);
			expect(only(s, 'Turn Started')).to.deep.equal([{ player: 'light', phase: 'draft', step: 0 }]);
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
				'Turn Started',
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
			let s = game(1);
			const faces: Face[] = ['fire', 'dark', 'fire', 'dark'];
			s.dice.forEach((d, i) => (d.face = faces[i]));
			s = applyAction(s, { type: 'draft', dieId: 0 });
			expect(types(s)).to.deep.equal(['Die Drafted', 'Turn Started']);
			s = applyAction(s, { type: 'draft', dieId: 1 });
			s = applyAction(s, { type: 'draft', dieId: 2 });
			// Dark is handed die 3, then its Dark dice have no Rune to Aim at.
			expect(s.lastEvents).to.deep.equal([
				{ type: 'Die Drafted', payload: { player: 'light', dieId: 2, face: 'fire', forced: false } },
				{ type: 'Die Drafted', payload: { player: 'dark', dieId: 3, face: 'dark', forced: true } },
				{ type: 'Die Skipped', payload: { player: 'dark', dieId: 1, face: 'dark', auto: true } },
				{ type: 'Turn Started', payload: { player: 'light', phase: 'inscribe', step: 1 } },
			]);
			expect(s.turn).to.equal('light');

			s = applyAction(s, { type: 'place', dieId: 0, target: at('B2') });
			expect(types(s)).to.deep.equal(['Rune Placed', 'Pulse Fired', 'Die Skipped', 'Turn Started']);

			s = applyAction(s, { type: 'place', dieId: 2, target: at('B3') });
			expect(types(s)).to.deep.equal([
				'Rune Placed',
				'Pulse Fired',
				'Rune Charged',
				'Round Ended',
				'Round Started',
				'Dice Rolled',
				'Turn Started',
			]);
			expect(only(s, 'Round Started')).to.deep.equal([{ round: 2, lead: 'dark' }]);
			expect(only(s, 'Dice Rolled')[0]).to.deep.equal({ round: 2, faces: s.dice.map(d => d.face), rngCursor: 8 });
		});

		it('names the cause of Aim and Rally effects', () => {
			const aim = applyAction(
				inscribing({ step: 0, dice: [{ face: 'light', owner: 'dark' }, { face: 'fire', owner: 'light' }], runes: [['A2', 'light', 'exhausted']] }),
				{ type: 'aim', dieId: 0, target: at('A2') }
			);
			expect(types(aim)).to.deep.equal(['Rune Aimed', 'Rune Shattered', 'Rift Moved', 'Turn Started']);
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
			expect(types(rally)).to.deep.equal(['Rallied', 'Rune Charged', 'Rune Charged', 'Turn Started']);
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
				cruxes: { light: 0, dark: 0 },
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
				let s = game(seed, seed % 3 === 0 ? { layout: 'random' } : {});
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
			let s = game(seed, options);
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

	describe('v1.3 rules', () => {
		const V13 = PRESETS['v1.3'];
		const only = <T extends MeridianEventType>(s: State, type: T) =>
			s.lastEvents.filter((e): e is MeridianEventOf<T> => e.type === type).map(e => e.payload);

		/** Light to act (step 1) with a Fire die; Dark has nothing left this round. */
		const lightWithFire = (runes: RuneSpec[], dials: Partial<State['cruxDials']> = {}): State => {
			const s = inscribing({
				step: 1,
				dice: [{ face: 'water', owner: 'dark', used: true }, { face: 'fire', owner: 'light' }],
				runes,
				options: V13,
			});
			Object.assign(s.cruxDials, dials);
			return s;
		};

		it('enters Runes Active and feeds Overflow to the Cruxes', () => {
			const s = createGame(1, V13);
			expect(s.options).to.deep.equal(V13);
			expect(s.cruxDials).to.deep.equal({ fire: 0, water: 0, earth: 0, air: 0 });
		});

		it('sends an Overflow along the line the charge travelled, into that Crux', () => {
			// A2 sits in the Water row and the Air column.
			const down = applyAction(lightWithFire([['A2', 'light', 'active']]), { type: 'place', dieId: 1, target: at('A1') });
			expect(down.cruxDials).to.include({ air: 1, water: 0 });
			expect(only(down, 'Overflow')[0].element).to.equal('air');
			expect(only(down, 'Crux Charged')).to.deep.equal([{ player: 'light', element: 'air', position: at('A3'), from: 0, to: 1 }]);
			expect(down.rift).to.equal(0);

			const across = applyAction(lightWithFire([['A2', 'light', 'active']]), { type: 'place', dieId: 1, target: at('B2') });
			expect(across.cruxDials).to.include({ water: 1, air: 0 });
		});

		it('stops a dial at its limit and lets the other side turn it back', () => {
			const capped = applyAction(lightWithFire([['A2', 'light', 'active']], { air: 2 }), { type: 'place', dieId: 1, target: at('A1') });
			expect(only(capped, 'Crux Charged')[0]).to.include({ from: 2, to: 2 });

			const s = inscribing({ step: 0, dice: [{ face: 'fire', owner: 'dark' }], runes: [['A2', 'dark', 'active']], options: V13 });
			s.cruxDials.air = 1;
			expect(applyAction(s, { type: 'place', dieId: 0, target: at('A1') }).cruxDials.air).to.equal(0);
		});

		it('makes the element of a held Crux wild for its holder', () => {
			// C3 is in the Air row and the Earth column, not Fire's.
			expect(validateAction(lightWithFire([]), { type: 'place', dieId: 1, target: at('C3') })).to.match(/not in the Fire/);
			expect(validateAction(lightWithFire([], { fire: 1 }), { type: 'place', dieId: 1, target: at('C3') })).to.equal(null);
			expect(validateAction(lightWithFire([], { fire: -1 }), { type: 'place', dieId: 1, target: at('C3') })).to.match(/not in the Fire/);
		});

		describe('Crux Lock', () => {
			const darkToAct = (runes: RuneSpec[] = []): State => {
				const s = inscribing({ step: 0, dice: [{ face: 'earth', owner: 'dark' }], runes, options: V13 });
				Object.assign(s.cruxDials, { fire: 1, water: 1, air: 1 });
				return s;
			};

			it('wins for a side still holding 3 Cruxes after the opponent acts', () => {
				const next = applyAction(darkToAct(), { type: 'place', dieId: 0, target: at('C1') });
				expect(next.phase).to.equal('game-over');
				expect(next.winner).to.equal('light');
				expect(next.winReason).to.equal('crux-lock');
				expect(only(next, 'Game Ended')[0].cruxes).to.deep.equal({ light: 3, dark: 0 });
			});

			it('does not win if the opponent breaks the hold first', () => {
				// Dark's D1 sits in the Fire row: placing at C1 overflows it back into Fire.
				const next = applyAction(darkToAct([['D1', 'dark', 'active']]), { type: 'place', dieId: 0, target: at('C1') });
				expect(next.cruxDials.fire).to.equal(0);
				expect(next.phase).to.not.equal('game-over');
			});

			it('gives the opponent one action before a new hold wins', () => {
				const s = inscribing({
					step: 1,
					dice: [
						{ face: 'earth', owner: 'dark', used: true },
						{ face: 'fire', owner: 'light' },
						{ face: 'earth', owner: 'dark' },
					],
					runes: [['A2', 'light', 'active']],
					options: V13,
				});
				Object.assign(s.cruxDials, { fire: 1, water: 1 });
				const third = applyAction(s, { type: 'place', dieId: 1, target: at('A1') });
				expect(third.cruxDials.air).to.equal(1);
				expect(third.phase).to.equal('inscribe');
				expect(third.turn).to.equal('dark');
				const answered = applyAction(third, { type: 'place', dieId: 2, target: at('C1') });
				expect(answered.winReason).to.equal('crux-lock');
			});
		});

		describe('pushing the Rift', () => {
			const lightHolding = (face: Face, riftPush: Options['riftPush']) =>
				inscribing({
					step: 1,
					dice: [{ face: 'water', owner: 'dark', used: true }, { face, owner: 'light' }],
					runes: [['A2', 'dark', 'active']],
					options: { ...V13, riftPush },
				});
			const canPush = (s: State) => legalActions(s).some(a => a.type === 'push');

			it('lets your own color push the Rift 1 toward you', () => {
				const s = lightHolding('light', 'own');
				expect(canPush(s)).to.equal(true);
				const next = applyAction(s, { type: 'push', dieId: 1 });
				expect(next.rift).to.equal(1);
				expect(next.lastEvents.slice(0, 2).map(e => e.type)).to.deep.equal(['Rift Pushed', 'Rift Moved']);
				expect(only(next, 'Rift Moved')[0]).to.deep.equal({ player: 'light', from: 0, to: 1, cause: 'push' });
			});

			it('limits which dice may push by the riftPush option', () => {
				expect(canPush(lightHolding('dark', 'own'))).to.equal(false);
				expect(canPush(lightHolding('dark', 'either'))).to.equal(true);
				expect(canPush(lightHolding('light', 'off'))).to.equal(false);
				expect(validateAction(lightHolding('dark', 'own'), { type: 'push', dieId: 1 })).to.match(/cannot push/);
			});
		});

		it('only lets Aim charge your Exhausted Runes, since Overflow needs a direction', () => {
			const s = inscribing({
				step: 1,
				dice: [{ face: 'water', owner: 'dark', used: true }, { face: 'light', owner: 'light' }],
				runes: [['A1', 'light', 'active'], ['A2', 'light', 'exhausted']],
				options: V13,
			});
			expect(validateAction(s, { type: 'aim', dieId: 1, target: at('A1') })).to.match(/Exhausted/);
			expect(validateAction(s, { type: 'aim', dieId: 1, target: at('A2') })).to.equal(null);
		});

		it('scores Attrition as Active Runes + 2 per Crux held + Rift steps', () => {
			const names = ['A1', 'C1', 'D1', 'A2', 'B2', 'C2', 'B3', 'C3', 'D3', 'A4', 'B4', 'D4'];
			const runes = names.map((name, i): RuneSpec => {
				const owner: PlayerSide = i % 2 === 0 ? 'light' : 'dark';
				const index = Math.floor(i / 2);
				return [name, owner, index < (owner === 'light' ? 3 : 5) ? 'active' : 'exhausted'];
			});
			const s = inscribing({ step: 3, dice: [{ face: 'water', owner: 'light' }], runes, rift: 1, options: V13 });
			Object.assign(s.cruxDials, { fire: 1, water: 2 });
			const end = applyAction(s, { type: 'pass', dieId: 0 });
			expect(end.winReason).to.equal('attrition');
			expect(only(end, 'Game Ended')[0].score).to.deep.equal({ light: 3 + 4 + 1, dark: 5 });
			expect(end.winner).to.equal('light');
		});

		it('carries enough in events to rebuild the Crux dials and Rift through whole games', () => {
			for (let seed = 0; seed < 40; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed, seed % 4 === 0 ? { ...V13, layout: 'random', riftPush: 'either' } : V13);
				for (let i = 0; i < 500 && s.phase !== 'game-over'; i++) {
					const actions = legalActions(s);
					const action = seed % 2 ? chooseBotAction(s, rng) : actions[Math.floor(rng() * actions.length)];
					const next = applyAction(s, action);
					const dials = { ...s.cruxDials };
					let rift = s.rift;
					for (const e of next.lastEvents) {
						if (e.type === 'Crux Charged') {
							expect(e.payload.from).to.equal(dials[e.payload.element]);
							dials[e.payload.element] = e.payload.to;
						}
						if (e.type === 'Rift Moved') rift = e.payload.to;
					}
					expect(dials, `seed ${seed} step ${i}`).to.deep.equal(next.cruxDials);
					expect(rift).to.equal(next.rift);
					s = next;
				}
				expect(s.phase, `seed ${seed}`).to.equal('game-over');
				expect(s.winner).to.not.equal(null);
			}
		});
	});

	describe('v2.0 regions', () => {
		const V20 = PRESETS['v2.0'];
		const only = <T extends MeridianEventType>(s: State, type: T) =>
			s.lastEvents.filter((e): e is MeridianEventOf<T> => e.type === type).map(e => e.payload);

		/**
		 * A fixed map for these tests (games shuffle it):
		 *   A1 B1 A2 B2 Fire · C1 D1 C2 D2 Water · A3 B3 A4 B4 Air · C3 D3 C4 D4 Earth
		 */
		const MAP: Element[][] = [
			['fire', 'fire', 'water', 'water'],
			['fire', 'fire', 'water', 'water'],
			['air', 'air', 'earth', 'earth'],
			['air', 'air', 'earth', 'earth'],
		];
		const regionsAt = (spec: Parameters<typeof inscribing>[0]): State => {
			const s = inscribing({ ...spec, options: { ...V20, ...spec.options } });
			for (const cell of s.board.flat()) {
				const element = MAP[cell.position.row][cell.position.col];
				Object.assign(cell, { region: element, rowElement: element, colElement: element });
			}
			return s;
		};
		/** Light to act (step 1) holding one die; Dark has nothing left this round. */
		const lightWith = (face: Face, runes: RuneSpec[] = []) =>
			regionsAt({ step: 1, dice: [{ face: 'water', owner: 'dark', used: true }, { face, owner: 'light' }], runes });
		/** Dark to act (step 0) holding one die. */
		const darkWith = (face: Face, runes: RuneSpec[] = []) => regionsAt({ step: 0, dice: [{ face, owner: 'dark' }], runes });

		describe('the board', () => {
			const squares = (s: State, element: Element) =>
				s.board.flat().filter(c => c.region === element).map(c => c.position);

			it('opens all 16 squares, four of each element, with no Cruxes', () => {
				for (const layout of ['quadrants', 'pinwheel', 'random'] as const) {
					const s = createGame(7, { ...V20, layout });
					expect(s.options).to.deep.equal({ ...V20, layout });
					expect(s.cruxes).to.deep.equal([]);
					expect(openCells(s.board)).to.have.length(16);
					for (const el of ELEMENTS) expect(squares(s, el), `${layout} ${el}`).to.have.length(4);
				}
			});

			it('makes each quadrant one element, shuffled from game to game', () => {
				const corners = new Set<string>();
				for (let seed = 0; seed < 20; seed++) {
					const s = createGame(seed, { ...V20, layout: 'quadrants' });
					for (const el of ELEMENTS) {
						const rows = new Set(squares(s, el).map(p => Math.floor(p.row / 2)));
						const cols = new Set(squares(s, el).map(p => Math.floor(p.col / 2)));
						expect(rows.size + cols.size, `seed ${seed} ${el}`).to.equal(2);
					}
					corners.add(s.board[0][0].region!);
				}
				expect(corners.size).to.be.greaterThan(1);
			});

			it('gives every pinwheel arm one centre square, spinning either way', () => {
				const spins = new Set<string>();
				for (let seed = 0; seed < 20; seed++) {
					const s = createGame(seed, { ...V20, layout: 'pinwheel' });
					for (const el of ELEMENTS) {
						const centre = squares(s, el).filter(p => p.row >= 1 && p.row <= 2 && p.col >= 1 && p.col <= 2);
						expect(centre, `seed ${seed} ${el}`).to.have.length(1);
					}
					// The arm holding A1 runs along row 1 (one spin) or down column A (the other).
					spins.add(s.board[0][1].region === s.board[0][0].region ? 'row' : 'column');
				}
				expect([...spins].sort()).to.deep.equal(['column', 'row']);
			});

			it('carries the map in Game Started, so replay rebuilds it', () => {
				const s = createGame(5, { ...V20, layout: 'random' });
				const started = only(s, 'Game Started')[0];
				expect(started.regions).to.deep.equal(s.board.map(row => row.map(c => c.region)));
				expect(replay(s.lastEvents).board).to.deep.equal(s.board);
			});
		});

		describe('Resonance', () => {
			it('enters a Rune Active on its own element, Exhausted anywhere else', () => {
				const home = applyAction(lightWith('fire'), { type: 'place', dieId: 1, target: at('B2') });
				expect(rune(home, 'B2')).to.deep.equal({ owner: 'light', state: 'active' });
				expect(only(home, 'Rune Placed')[0]).to.include({ resonant: true, state: 'active' });

				const away = applyAction(lightWith('fire'), { type: 'place', dieId: 1, target: at('C2') });
				expect(rune(away, 'C2')).to.deep.equal({ owner: 'light', state: 'exhausted' });
				expect(only(away, 'Rune Placed')[0]).to.include({ resonant: false, state: 'exhausted' });
			});

			it('lets any element go on any empty square, with no Override', () => {
				const s = lightWith('fire', [['A1', 'dark', 'active']]);
				const places = legalActions(s).filter(a => a.type === 'place');
				expect(places).to.have.length(15);
				expect(places.some(a => a.type === 'place' && a.override)).to.equal(false);
				expect(validateAction(s, { type: 'place', dieId: 1, target: at('C3'), override: at('A1') })).to.match(/no Override/);
			});

			it('only shatters from a resonant Rune; any Rune can exhaust', () => {
				const target: RuneSpec[] = [['C3', 'dark', 'exhausted']];
				const resonant = applyAction(lightWith('fire', target), { type: 'place', dieId: 1, target: at('B2') });
				expect(rune(resonant, 'C3')).to.equal(null);
				expect(only(resonant, 'Lane Moved')).to.deep.equal([
					{ player: 'light', toward: 'light', element: 'earth', from: 0, to: 1, position: at('C3'), cause: 'shatter' },
				]);

				const flat = applyAction(lightWith('air', target), { type: 'place', dieId: 1, target: at('B2') });
				expect(rune(flat, 'C3')).to.deep.equal({ owner: 'dark', state: 'exhausted' });
				expect(only(flat, 'Rune Shattered')).to.deep.equal([]);

				const worn = applyAction(lightWith('air', [['C3', 'dark', 'active']]), { type: 'place', dieId: 1, target: at('B2') });
				expect(rune(worn, 'C3')).to.deep.equal({ owner: 'dark', state: 'exhausted' });
			});
		});

		describe('the Axis', () => {
			it('moves the lane of the overflowing square toward whoever charged it', () => {
				// Earth on A3 (an Air square, so not resonant) still pulses: + reaches Light's Active Rune on A2, a Fire square.
				const s = applyAction(lightWith('earth', [['A2', 'light', 'active']]), { type: 'place', dieId: 1, target: at('A3') });
				expect(only(s, 'Overflow')[0]).to.include({ element: 'fire' });
				expect(s.lanes).to.deep.equal({ fire: 1, water: 0, earth: 0, air: 0 });
			});

			it('lets a Light or Dark die move any unclaimed lane toward its own color', () => {
				const s = darkWith('light');
				expect(legalActions(s).map(a => (a.type === 'push' ? a.element : a.type)).sort()).to.deep.equal(['air', 'earth', 'fire', 'water']);
				expect(validateAction(s, { type: 'aim', dieId: 0, target: at('A1') })).to.match(/move the Axis/);
				expect(validateAction(s, { type: 'push', dieId: 0 })).to.match(/Choose which element/);

				const next = applyAction(s, { type: 'push', dieId: 0, element: 'water' });
				expect(next.lanes.water).to.equal(1);
				expect(next.lastEvents.slice(0, 2)).to.deep.equal([
					{ type: 'Lane Pushed', payload: { player: 'dark', dieId: 0, face: 'light', element: 'water' } },
					{ type: 'Lane Moved', payload: { player: 'dark', toward: 'light', element: 'water', from: 0, to: 1, cause: 'push' } },
				]);
			});

			it('claims an element at the end of its lane and locks it there', () => {
				const s = lightWith('light', [['A2', 'light', 'active']]);
				s.lanes.fire = 2;
				const claimed = applyAction(s, { type: 'push', dieId: 1, element: 'fire' });
				expect(only(claimed, 'Element Claimed')).to.deep.equal([{ player: 'light', element: 'fire' }]);
				expect(claimed.claims.fire).to.equal('light');
				expect(claimed.lanes.fire).to.equal(3);

				const locked = darkWith('dark', [['A2', 'light', 'active']]);
				Object.assign(locked.lanes, { fire: 3 });
				locked.claims.fire = 'light';
				expect(validateAction(locked, { type: 'push', dieId: 0, element: 'fire' })).to.match(/already claimed/);
				expect(legalActions(locked)).to.have.length(3);

				// An Overflow on a claimed element's square leaves its lane alone.
				const overflow = lightWith('air', [['A2', 'light', 'active']]);
				Object.assign(overflow.lanes, { fire: 3 });
				overflow.claims.fire = 'light';
				const after = applyAction(overflow, { type: 'place', dieId: 1, target: at('A3') });
				expect(only(after, 'Overflow')).to.have.length(1);
				expect(only(after, 'Lane Moved')).to.deep.equal([]);
			});

			it('wins by Dominion on the second claim, even one handed over by the other color', () => {
				const s = lightWith('light');
				s.claims.air = 'light';
				Object.assign(s.lanes, { air: 3, fire: 2 });
				const won = applyAction(s, { type: 'push', dieId: 1, element: 'fire' });
				expect(won.phase).to.equal('game-over');
				expect(won).to.include({ winner: 'light', winReason: 'dominion' });
				expect(only(won, 'Game Ended')[0].axis).to.deep.equal({ claims: { light: 2, dark: 0 }, leaning: { light: 2, dark: 0 }, lean: 6 });

				const forced = darkWith('light');
				forced.claims.air = 'light';
				Object.assign(forced.lanes, { air: 3, fire: 2 });
				expect(applyAction(forced, { type: 'push', dieId: 0, element: 'fire' })).to.include({ winner: 'light', winReason: 'dominion' });
			});

			it('decides Attrition by lanes leaning, then total lean, then Active Runes', () => {
				const ending = (lanes: Partial<State['lanes']>) => {
					const s = regionsAt({ step: 3, dice: [{ face: 'water', owner: 'light' }], runes: [['A1', 'dark', 'active']] });
					s.supply.light = 0;
					Object.assign(s.lanes, lanes);
					return applyAction(s, { type: 'pass', dieId: 0 });
				};
				const byLanes = ending({ fire: 1, water: 2, air: -1 });
				expect(byLanes).to.include({ winner: 'light', winReason: 'attrition' });
				expect(ending({ fire: 2, air: -1 })).to.include({ winner: 'light' });
				expect(ending({ fire: 1, air: -2 })).to.include({ winner: 'dark' });
				expect(ending({})).to.include({ winner: 'dark' });
				expect(logOf(byLanes.lastEvents).at(-1)!.text).to.equal('Lanes leaning: Light 2, Dark 1 (total lean Light 2). Light wins by Attrition.');
			});
		});

		it('rallies the Exhausted Runes in the element\'s region', () => {
			const s = regionsAt({
				step: 1,
				dice: [{ face: 'water', owner: 'dark', used: true }, { face: 'fire', owner: 'light' }, { face: 'fire', owner: 'light' }],
				runes: [['A1', 'light', 'exhausted'], ['C1', 'light', 'exhausted']],
			});
			const next = applyAction(s, { type: 'rally', dieIds: [1, 2] });
			expect(rune(next, 'A1')!.state).to.equal('active');
			expect(rune(next, 'C1')!.state).to.equal('exhausted');
		});

		it('logs Resonance and the lanes', () => {
			const s = applyAction(lightWith('fire', [['C3', 'dark', 'exhausted']]), { type: 'place', dieId: 1, target: at('B2') });
			expect(logOf(s.lastEvents)[0].text).to.equal(`Light casts a Gem on ${sq('B2')} with Fire, resonant. Broke ${sq('C3')}; Earth Light 1.`);
			const pushed = applyAction(darkWith('light'), { type: 'push', dieId: 0, element: 'water' });
			expect(logOf(pushed.lastEvents)[0].text).to.equal('Dark moves Water toward Light with Light. Water Light 1.');
		});

		it('plays whole games to an end, on every layout', () => {
			const reasons = new Set<string>();
			for (let seed = 0; seed < 24; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed, { ...V20, layout: (['quadrants', 'pinwheel', 'random'] as const)[seed % 3] });
				for (let i = 0; i < 500 && s.phase !== 'game-over'; i++) s = applyAction(s, chooseBotAction(s, rng));
				expect(s.phase, `seed ${seed}`).to.equal('game-over');
				reasons.add(s.winReason!);
			}
			expect([...reasons]).to.include('dominion');
		});
	});

	describe('v3.5 to v3.8: Crystals and the Rift (v3.8 is the default)', () => {
		const V35 = PRESETS['v3.5'];
		const only = <T extends MeridianEventType>(s: State, type: T) =>
			s.lastEvents.filter((e): e is MeridianEventOf<T> => e.type === type).map(e => e.payload);

		/** The fixed map from the v2.0 suite: Fire A1 B1 A2 B2 · Water C1 D1 C2 D2 · Air A3 B3 A4 B4 · Earth C3 D3 C4 D4. */
		const MAP: Element[][] = [
			['fire', 'fire', 'water', 'water'],
			['fire', 'fire', 'water', 'water'],
			['air', 'air', 'earth', 'earth'],
			['air', 'air', 'earth', 'earth'],
		];
		type Piece = [string, PlayerSide, RuneState | 'crystal'];
		const SPENT: DieSpec = { face: 'fire', owner: 'dark', used: true };

		/**
		 * A round-1 position on the fixed map, Light leading (snake order: Light,
		 * Dark, Light, Dark), at the given action step with the given dice and pieces.
		 */
		const crystalsAt = (spec: { step: number; dice: DieSpec[]; pieces?: Piece[]; rift?: number; round?: number; options?: Partial<Options> }): State => {
			const s = createGame(1, { ...V35, startCrystals: 'none', firstLead: 'light', ...spec.options });
			for (const cell of s.board.flat()) {
				const element = MAP[cell.position.row][cell.position.col];
				Object.assign(cell, { region: element, rowElement: element, colElement: element, rune: null, crystal: null });
			}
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
		/** Light to act with die 0; every other die is spent, so the round ends after it. */
		const lightWith = (face: Face, pieces: Piece[] = [], options: Partial<Options> = {}) =>
			crystalsAt({ step: 0, dice: [{ face, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, SPENT], pieces, options });
		/** Dark to act with die 1. */
		const darkWith = (face: Face, pieces: Piece[] = []) =>
			crystalsAt({ step: 1, dice: [{ ...SPENT, owner: 'light' }, { face, owner: 'dark' }, { ...SPENT, owner: 'light' }, SPENT], pieces });
		const crystalAt = (s: State, name: string) => s.board[at(name).row][at(name).col].crystal;

		describe('setup', () => {
			it('deals random regions, 9 Runes and an Atom each, Light leading cycle 1 (random with the option), and Wild dice', () => {
				const s = createGame(1);
				expect(s.options).to.deep.equal(PRESETS['v3.8']);
				expect(PRESETS['v3.8']).to.deep.equal({ ...PRESETS['v3.7'], tiers: true, wildPush: 0, queenPulse: false, castOnElement: true, passForce: 1 });
				expect(PRESETS['v3.7']).to.deep.equal({ ...PRESETS['v3.6'], ladder: true, strikeRift: 1, runePulse: true, crystalRift: 0, riftTarget: 8, supply: 9, roundCap: 12, firstLead: 'light', alignmentWin: true });
				expect(PRESETS['v3.6']).to.deep.equal({
					...V35,
					directShatterRift: 0,
					wildPush: 1,
					forge: true,
					crystalRift: 1,
					build: true,
					queenPulse: true,
					crackCrystals: true,
					wildAny: true,
				});
				expect(s.supply).to.deep.equal({ light: 9, dark: 9 });
				expect(s.board.flat().filter(c => c.crystal).map(c => c.crystal).sort()).to.deep.equal(['dark', 'light']);
				const leads = new Set<PlayerSide>();
				for (let seed = 0; seed < 20; seed++) {
					expect(createGame(seed).lead).to.equal('light');
					const g = createGame(seed, { firstLead: 'random' });
					leads.add(g.lead);
					for (const d of g.dice) expect(CRYSTAL_FACES).to.include(d.face);
				}
				expect([...leads].sort()).to.deep.equal(['dark', 'light']);
			});

			it('can mirror the starting Crystals, leave them out, or give Light the first lead', () => {
				for (let seed = 0; seed < 10; seed++) {
					const s = createGame(seed, { startCrystals: 'mirrored' });
					const light = s.board.flat().find(c => c.crystal === 'light')!.position;
					const dark = s.board.flat().find(c => c.crystal === 'dark')!.position;
					expect(dark).to.deep.equal({ row: 3 - light.row, col: 3 - light.col });
				}
				expect(createGame(1, { startCrystals: 'none' }).board.flat().some(c => c.crystal)).to.equal(false);
				expect(createGame(3, { firstLead: 'light' }).lead).to.equal('light');
			});
		});

		describe('single-die actions', () => {
			it('resonates an element on its own square: the Rune enters Charged and pulses', () => {
				const s = applyAction(lightWith('fire', [['B1', 'light', 'exhausted']]), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(s, 'A1')).to.deep.equal({ owner: 'light', state: 'active' });
				expect(only(s, 'Pulse Fired')).to.have.length(1);
				expect(rune(s, 'B1')!.state).to.equal('active');
				expect(s.supply.light).to.equal(11);
			});

			it('enters off-element and Wild placements Exhausted, without a pulse', () => {
				const pieces: Piece[] = [['B1', 'light', 'exhausted'], ['B2', 'dark', 'active']];
				for (const face of ['water', 'wild'] as const) {
					const s = applyAction(lightWith(face, pieces), { type: 'place', dieId: 0, target: at('A1') });
					expect(rune(s, 'A1')).to.deep.equal({ owner: 'light', state: 'exhausted' });
					expect(only(s, 'Pulse Fired')).to.deep.equal([]);
					expect(rune(s, 'B1')!.state).to.equal('exhausted');
					expect(rune(s, 'B2')!.state).to.equal('active');
				}
				const wild = applyAction(lightWith('wild'), { type: 'place', dieId: 0, target: at('C3') });
				expect(only(wild, 'Rune Placed')[0]).to.include({ wild: true, resonant: false, element: 'earth' });
			});

			it('Activates your Exhausted Rune: Charged, with a pulse, and what it charges does not pulse again', () => {
				const pieces: Piece[] = [['A1', 'light', 'exhausted'], ['B1', 'light', 'exhausted'], ['B2', 'dark', 'active']];
				const s = applyAction(lightWith('fire', pieces), { type: 'target', dieId: 0, target: at('A1') });
				expect(only(s, 'Rune Targeted')[0].effect).to.equal('activate');
				expect(rune(s, 'A1')!.state).to.equal('active');
				expect(rune(s, 'B1')!.state).to.equal('active');
				expect(rune(s, 'B2')!.state).to.equal('exhausted');
				expect(only(s, 'Pulse Fired')).to.have.length(1);
			});

			it('Detonates your Charged Rune: lost for good, pulsing from its empty square', () => {
				const s = applyAction(lightWith('fire', [['A1', 'light', 'active'], ['B1', 'light', 'exhausted']]), { type: 'target', dieId: 0, target: at('A1') });
				expect(only(s, 'Rune Targeted')[0].effect).to.equal('detonate');
				expect(rune(s, 'A1')).to.equal(null);
				expect(crystalAt(s, 'A1')).to.equal(null);
				expect(s.lost.light).to.equal(1);
				expect(s.supply.light).to.equal(12);
				expect(only(s, 'Pulse Fired')[0].position).to.deep.equal(at('A1'));
				expect(rune(s, 'B1')!.state).to.equal('active');
			});

			it('Strikes an enemy Charged Rune and Shatters an Exhausted one, moving the Rift and losing the Rune', () => {
				const struck = applyAction(lightWith('water', [['C1', 'dark', 'active']]), { type: 'target', dieId: 0, target: at('C1') });
				expect(rune(struck, 'C1')).to.deep.equal({ owner: 'dark', state: 'exhausted' });
				expect(only(struck, 'Pulse Fired')).to.deep.equal([]);
				expect(struck.rift).to.equal(0);
				const shattered = applyAction(lightWith('water', [['C1', 'dark', 'exhausted']]), { type: 'target', dieId: 0, target: at('C1') });
				expect(rune(shattered, 'C1')).to.equal(null);
				expect(shattered.rift).to.equal(1);
				expect(shattered.lost).to.deep.equal({ light: 0, dark: 1 });
			});

			it("needs the square's element or a Wild to use a die on a Rune, and never one die on a Crystal", () => {
				const pieces: Piece[] = [['C1', 'dark', 'active'], ['A1', 'light', 'crystal']];
				expect(validateAction(lightWith('fire', pieces), { type: 'target', dieId: 0, target: at('C1') })).to.match(/only be used on Fire squares/);
				expect(validateAction(lightWith('wild', pieces), { type: 'target', dieId: 0, target: at('C1') })).to.equal(null);
				expect(validateAction(lightWith('fire', pieces), { type: 'target', dieId: 0, target: at('A1') })).to.match(/Crystal/);
				expect(validateAction(lightWith('fire', pieces), { type: 'place', dieId: 0, target: at('A1') })).to.match(/not empty/);
			});

			it('can leave Shattering to pulses (directShatter off)', () => {
				const s = lightWith('wild', [['C1', 'dark', 'exhausted'], ['D1', 'dark', 'active']], { directShatter: false });
				expect(validateAction(s, { type: 'target', dieId: 0, target: at('C1') })).to.match(/only be shattered by a pulse/);
				expect(legalActions(s).some(a => a.type === 'target' && a.target.row === 0 && a.target.col === 2)).to.equal(false);
				expect(validateAction(s, { type: 'target', dieId: 0, target: at('D1') })).to.equal(null);
			});
		});

		describe('pulses and Crystals', () => {
			it('crystallizes a Charged Rune charged again by its own side; the Rune stays out of supply unless the option returns it', () => {
				const s = applyAction(lightWith('fire', [['B1', 'light', 'active']]), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(s, 'B1')).to.equal(null);
				expect(crystalAt(s, 'B1')).to.equal('light');
				expect(only(s, 'Rune Crystallized')[0]).to.include({ owner: 'light', returned: false });
				expect(s.supply.light).to.equal(11);
				const returned = applyAction(lightWith('fire', [['B1', 'light', 'active']], { crystalReturnsRune: true }), { type: 'place', dieId: 0, target: at('A1') });
				expect(returned.supply.light).to.equal(12);
			});

			it('shatters an Exhausted enemy on a diagonal with the same Rift step and loss as a direct Shatter', () => {
				const s = applyAction(lightWith('fire', [['B2', 'dark', 'exhausted']]), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(s, 'B2')).to.equal(null);
				expect(s.rift).to.equal(1);
				expect(s.lost).to.deep.equal({ light: 0, dark: 1 });
			});

			it('leaves wrong-side Runes alone, and they stop the ray', () => {
				const s = applyAction(lightWith('fire', [['B1', 'dark', 'active'], ['B2', 'light', 'exhausted']]), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(s, 'B1')).to.deep.equal({ owner: 'dark', state: 'active' });
				expect(rune(s, 'B2')).to.deep.equal({ owner: 'light', state: 'exhausted' });
			});

			it('conducts through your own Crystals, keeping the ray its kind, and acts only on the first square after them', () => {
				const s = applyAction(
					lightWith('fire', [
						// East: through two Crystals, then charges D1 into a Crystal.
						['B1', 'light', 'crystal'],
						['C1', 'light', 'crystal'],
						['D1', 'light', 'active'],
						// South: Dark's Crystal on A3 blocks the ray, so A4 is untouched.
						['A2', 'light', 'crystal'],
						['A3', 'dark', 'crystal'],
						['A4', 'light', 'exhausted'],
						// South-east: through B2, shatters C3; D4 beyond is untouched.
						['B2', 'light', 'crystal'],
						['C3', 'dark', 'exhausted'],
						['D4', 'dark', 'active'],
					]),
					{ type: 'place', dieId: 0, target: at('A1') }
				);
				expect(crystalAt(s, 'D1')).to.equal('light');
				expect(crystalAt(s, 'A3')).to.equal('dark');
				expect(rune(s, 'A4')).to.deep.equal({ owner: 'light', state: 'exhausted' });
				expect(rune(s, 'C3')).to.equal(null);
				expect(rune(s, 'D4')).to.deep.equal({ owner: 'dark', state: 'active' });
				const rays = only(s, 'Pulse Fired')[0].rays!;
				const ray = (row: number, col: number) => rays.find(r => r.direction.row === row && r.direction.col === col)!;
				expect(ray(0, 1)).to.deep.equal({ direction: { row: 0, col: 1 }, path: [at('B1'), at('C1'), at('D1')], end: 'effect' });
				expect(ray(1, 0)).to.deep.equal({ direction: { row: 1, col: 0 }, path: [at('A2'), at('A3')], end: 'blocked' });
				expect(ray(1, 1)).to.deep.equal({ direction: { row: 1, col: 1 }, path: [at('B2'), at('C3')], end: 'effect' });
				expect(ray(0, -1)).to.deep.equal({ direction: { row: 0, col: -1 }, path: [], end: 'edge' });
			});

			it('stops at an empty square, and makes every Crystal a wall without conduction', () => {
				const gap = applyAction(lightWith('fire', [['B1', 'light', 'crystal'], ['D1', 'light', 'active']]), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(gap, 'D1')).to.deep.equal({ owner: 'light', state: 'active' });
				const off = applyAction(lightWith('fire', [['B1', 'light', 'crystal'], ['C1', 'light', 'active']], { conduction: false }), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(off, 'C1')).to.deep.equal({ owner: 'light', state: 'active' });
				expect(crystalAt(off, 'C1')).to.equal(null);
			});

			it("works the same for Dark through Dark's Crystals, and Light's Crystals block Dark", () => {
				const pieces: Piece[] = [['C4', 'dark', 'crystal'], ['B4', 'dark', 'active'], ['C3', 'light', 'crystal'], ['B2', 'light', 'active']];
				const s = applyAction(darkWith('earth', pieces), { type: 'place', dieId: 1, target: at('D4') });
				expect(crystalAt(s, 'B4')).to.equal('dark');
				expect(rune(s, 'B2')).to.deep.equal({ owner: 'light', state: 'active' });
			});

			it('does not let a new Crystal conduct the pulse that made it', () => {
				const s = applyAction(lightWith('fire', [['B1', 'light', 'active'], ['C1', 'light', 'exhausted']]), { type: 'place', dieId: 0, target: at('A1') });
				expect(crystalAt(s, 'B1')).to.equal('light');
				expect(rune(s, 'C1')).to.deep.equal({ owner: 'light', state: 'exhausted' });
			});
		});

		describe('Transmutation', () => {
			const holding = (a: Face, b: Face, pieces: Piece[]) =>
				crystalsAt({ step: 0, dice: [{ face: a, owner: 'light' }, SPENT, { face: b, owner: 'light' }, SPENT], pieces });

			it('spends a matching pair on your Crystal to move the Rift 2, forfeiting your second action', () => {
				const s = holding('fire', 'wild', [['A2', 'light', 'crystal'], ['C1', 'light', 'crystal']]);
				expect(legalActions(s).filter(a => a.type === 'transmute')).to.deep.equal([{ type: 'transmute', dieIds: [0, 2], target: at('A2') }]);
				const next = applyAction(s, { type: 'transmute', dieIds: [0, 2], target: at('A2') });
				expect(crystalAt(next, 'A2')).to.equal(null);
				expect(crystalAt(next, 'C1')).to.equal('light');
				expect(next.rift).to.equal(2);
				expect(only(next, 'Turn Started').some(t => t.phase === 'inscribe')).to.equal(false);
				expect(next.round).to.equal(2);
			});

			it('needs two of an element, or an element and a Wild, and your own Crystal on that element', () => {
				const pieces: Piece[] = [['A2', 'light', 'crystal'], ['B2', 'dark', 'crystal']];
				const transmute = { type: 'transmute' as const, dieIds: [0, 2] as [number, number] };
				expect(validateAction(holding('wild', 'wild', pieces), { ...transmute, target: at('A2') })).to.match(/two of an element/);
				expect(validateAction(holding('fire', 'water', pieces), { ...transmute, target: at('A2') })).to.match(/two of an element/);
				expect(validateAction(holding('fire', 'fire', pieces), { ...transmute, target: at('B2') })).to.match(/your own/);
				expect(validateAction(holding('water', 'wild', pieces), { ...transmute, target: at('A2') })).to.match(/not on a Water square/);
				expect(validateAction(holding('fire', 'fire', pieces), { ...transmute, target: at('A2') })).to.equal(null);
			});
		});

		describe('the Rift and initiative', () => {
			it('wins at once when the Rift reaches your end, mid-round', () => {
				const s = crystalsAt({ step: 0, dice: [{ face: 'water', owner: 'light' }, { face: 'fire', owner: 'dark' }], pieces: [['C1', 'dark', 'exhausted']], rift: 3 });
				expect(applyAction(s, { type: 'target', dieId: 0, target: at('C1') })).to.include({ phase: 'game-over', winner: 'light', winReason: 'rift-break' });
			});

			it('gives the next round to the side the Rift favors, alternating while it is neutral', () => {
				// Dark acts last (step 3), then the round ends.
				const lastAct = (rift: number, options: Partial<Options> = {}) =>
					applyAction(
						crystalsAt({ step: 3, dice: [{ ...SPENT, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, { face: 'wild', owner: 'dark' }], rift, options }),
						{ type: 'place', dieId: 3, target: at('D4') }
					);
				expect(lastAct(1).lead).to.equal('light');
				expect(lastAct(-1).lead).to.equal('dark');
				expect(lastAct(0).lead).to.equal('dark');
				expect(lastAct(1, { leadRule: 'alternate' }).lead).to.equal('dark');
			});
		});

		describe('v3.6: only a Spike moves the Rift, and Wilds push it', () => {
			const V36: Partial<Options> = { directShatterRift: 0, wildPush: 1 };

			it('Breaks an enemy Drained Rune with a die without moving the Rift', () => {
				const s = applyAction(lightWith('water', [['C1', 'dark', 'exhausted']], V36), { type: 'target', dieId: 0, target: at('C1') });
				expect(rune(s, 'C1')).to.equal(null);
				expect(s.lost).to.deep.equal({ light: 0, dark: 1 });
				expect(s.rift).to.equal(0);
				expect(only(s, 'Rift Moved')).to.deep.equal([]);
			});

			it("still moves the Rift when a Spike (a pulse's diagonal ray) Breaks a Rune", () => {
				const s = applyAction(lightWith('fire', [['B2', 'dark', 'exhausted']], V36), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(s, 'B2')).to.equal(null);
				expect(s.rift).to.equal(1);
				expect(only(s, 'Rift Moved')[0]).to.include({ cause: 'shatter', from: 0, to: 1 });
			});

			it('lets a Wild push the Rift toward its user instead, spending the die and no Rune', () => {
				const s = lightWith('wild', [], V36);
				expect(legalActions(s).filter(a => a.type === 'push')).to.deep.equal([{ type: 'push', dieId: 0 }]);
				const next = applyAction(s, { type: 'push', dieId: 0 });
				expect(next.rift).to.equal(1);
				expect(next.supply.light).to.equal(12);
				expect(only(next, 'Rift Pushed')).to.deep.equal([{ player: 'light', dieId: 0, face: 'wild' }]);
				expect(only(next, 'Rift Moved')[0]).to.include({ cause: 'push', from: 0, to: 1 });
			});

			it('allows the push only with a Wild, only when the option is on, and wins on reaching the end', () => {
				expect(validateAction(lightWith('fire', [], V36), { type: 'push', dieId: 0 })).to.match(/Only a Wild/);
				expect(validateAction(lightWith('wild'), { type: 'push', dieId: 0 })).to.match(/cannot push/);
				expect(legalActions(lightWith('wild')).some(a => a.type === 'push')).to.equal(false);
				const twoSteps = applyAction(lightWith('wild', [], { ...V36, wildPush: 2 }), { type: 'push', dieId: 0 });
				expect(twoSteps.rift).to.equal(2);
				const s = crystalsAt({ step: 0, dice: [{ face: 'wild', owner: 'light' }, { face: 'fire', owner: 'dark' }], rift: 3, options: V36 });
				expect(applyAction(s, { type: 'push', dieId: 0 })).to.include({ phase: 'game-over', winner: 'light', winReason: 'rift-break' });
			});
		});

		describe('v3.6: Forge, and pulses into your Crystals move the Rift', () => {
			it('Forges your Charged Rune with a die: it becomes your Crystal at once and pulses', () => {
				const s = applyAction(lightWith('fire', [['A1', 'light', 'active'], ['B1', 'light', 'exhausted']], { forge: true }), {
					type: 'target',
					dieId: 0,
					target: at('A1'),
				});
				expect(only(s, 'Rune Targeted')[0].effect).to.equal('forge');
				expect(only(s, 'Rune Crystallized')).to.deep.equal([{ player: 'light', owner: 'light', position: at('A1'), returned: false, forged: true }]);
				expect(crystalAt(s, 'A1')).to.equal('light');
				expect(rune(s, 'A1')).to.equal(null);
				expect(s.lost.light).to.equal(0);
				expect(s.supply.light).to.equal(12);
				expect(only(s, 'Pulse Fired')[0].position).to.deep.equal(at('A1'));
				expect(rune(s, 'B1')!.state).to.equal('active');
				expect(s.lastEffects.find(e => e.kind === 'forged')?.position).to.deep.equal(at('A1'));
				expect(logOf(s.lastEvents)[0].text).to.equal(`Light evolves ${sq('A1')} with Fire. Evolved ${sq('B1')}.`);
				// v3.5 still Detonates.
				const burst = applyAction(lightWith('fire', [['A1', 'light', 'active']]), { type: 'target', dieId: 0, target: at('A1') });
				expect(only(burst, 'Rune Targeted')[0].effect).to.equal('detonate');
			});

			it("moves the Rift one step toward the pulser per Crystal of theirs its rays reach, after the pulse's effects", () => {
				// From A1: east through B1 and C1 (2), south through A2 (1); the Dark Crystal on B2 only blocks.
				const pieces: Piece[] = [['B1', 'light', 'crystal'], ['C1', 'light', 'crystal'], ['A2', 'light', 'crystal'], ['B2', 'dark', 'crystal']];
				const s = applyAction(lightWith('fire', pieces, { crystalRift: 1, connectRunes: true }), { type: 'place', dieId: 0, target: at('A1') });
				expect(s.rift).to.equal(3);
				expect(only(s, 'Rift Moved')).to.deep.equal([{ player: 'light', from: 0, to: 3, position: at('A1'), cause: 'crystal' }]);
				expect(logOf(s.lastEvents)[0].text).to.equal(`Light casts a Gem on ${sq('A1')} with Fire, resonant. Connect: Force Light 3.`);
				// Without conduction a ray stops on the first Crystal, which still counts if it is yours.
				expect(applyAction(lightWith('fire', pieces, { crystalRift: 1, connectRunes: true, conduction: false }), { type: 'place', dieId: 0, target: at('A1') }).rift).to.equal(2);
				// v3.6 default: a Rune's pulse doesn't Connect; only a Crystal's does.
				expect(applyAction(lightWith('fire', pieces, { crystalRift: 1 }), { type: 'place', dieId: 0, target: at('A1') }).rift).to.equal(0);
				// Capped, one pulse moves it at most that far.
				expect(applyAction(lightWith('fire', pieces, { crystalRift: 1, connectRunes: true, crystalRiftCap: 1 }), { type: 'place', dieId: 0, target: at('A1') }).rift).to.equal(1);
				// Off (v3.5): nothing.
				expect(applyAction(lightWith('fire', pieces), { type: 'place', dieId: 0, target: at('A1') }).rift).to.equal(0);
			});

			it("doesn't count the Crystal a pulse makes, and can win the game", () => {
				// Light Forges A1; its pulse fuses B1 (Charged) into a Crystal, which doesn't move the Rift, and reaches A2, which does.
				const s = applyAction(
					lightWith('fire', [['A1', 'light', 'active'], ['B1', 'light', 'active'], ['A2', 'light', 'crystal']], { forge: true, crystalRift: 1 }),
					{ type: 'target', dieId: 0, target: at('A1') }
				);
				expect(crystalAt(s, 'B1')).to.equal('light');
				expect(s.rift).to.equal(1);
				const win = crystalsAt({
					step: 0,
					dice: [{ face: 'fire', owner: 'light' }, { face: 'fire', owner: 'dark' }],
					pieces: [['B1', 'light', 'crystal']],
					rift: 3,
					options: { crystalRift: 1, connectRunes: true },
				});
				expect(applyAction(win, { type: 'place', dieId: 0, target: at('A1') })).to.include({ phase: 'game-over', winner: 'light', winReason: 'rift-break' });
			});
		});

		describe('v3.6: Build, Crystal pulses and cracking', () => {
			const BUILD: Partial<Options> = { build: true, queenPulse: true, crackCrystals: true, crystalRift: 1 };
			/** Light holds dice 0 and 2 (both unused); Dark's are spent. */
			const pair = (a: Face, b: Face, pieces: Piece[] = [], options: Partial<Options> = BUILD) =>
				crystalsAt({ step: 0, dice: [{ face: a, owner: 'light' }, SPENT, { face: b, owner: 'light' }, SPENT], pieces, options });
			const build = (target: string) => ({ type: 'build' as const, dieIds: [0, 2] as [number, number], target: at(target) });

			it("Builds your Crystal with a matching pair on an empty square of that element, using a Rune and both dice", () => {
				const s = pair('earth', 'wild', [['D3', 'light', 'active']]);
				expect(legalActions(s).filter(a => a.type === 'build').map(a => (a.type === 'build' ? coordName(a.target) : ''))).to.deep.equal(['C3', 'C4', 'D4'].map(sq));
				const next = applyAction(s, build('C3'));
				expect(crystalAt(next, 'C3')).to.equal('light');
				expect(next.supply.light).to.equal(11);
				expect(only(next, 'Crystal Built')).to.deep.equal([{ player: 'light', dieIds: [0, 2], element: 'earth', position: at('C3') }]);
				expect(only(next, 'Pulse Fired')[0]).to.include({ queen: true });
				expect(next.round).to.equal(2, 'both dice are spent, so the turn passes and the round ends');
				expect(logOf(next.lastEvents)[0].text).to.equal(`Light builds an Atom on ${sq('C3')} with an Earth pair. Evolved ${sq('D3')}.`);
			});

			it('needs a pair, an empty square of its element, a Rune in supply, and the option', () => {
				expect(validateAction(pair('earth', 'water'), build('C3'))).to.match(/two of an element/);
				expect(validateAction(pair('earth', 'earth'), build('A1'))).to.match(/not Earth/);
				expect(validateAction(pair('earth', 'earth', [['C3', 'dark', 'exhausted']]), build('C3'))).to.match(/empty square/);
				expect(validateAction(pair('earth', 'earth', [], {}), build('C3'))).to.match(/no Build/);
				expect(legalActions(pair('earth', 'earth', [], {})).some(a => a.type === 'build')).to.equal(false);
			});

			it("fires a Crystal's pulse on every ray: it charges your Runes, attacks theirs and cracks their Crystals, + and × alike", () => {
				const pieces: Piece[] = [
					['D3', 'dark', 'active'], // east (+): drained
					['B2', 'light', 'exhausted'], // north-west (×): charged
					['C2', 'dark', 'crystal'], // north (+): cracked into a Drained Rune
					['B3', 'light', 'active'], // west (+): evolves
					['D4', 'light', 'crystal'], // south-east (×): Connect, Rift 1
				];
				const s = applyAction(pair('earth', 'earth', pieces), build('C3'));
				expect(rune(s, 'D3')).to.deep.equal({ owner: 'dark', state: 'exhausted' });
				expect(rune(s, 'B2')).to.deep.equal({ owner: 'light', state: 'active' });
				expect(crystalAt(s, 'C2')).to.equal(null);
				expect(rune(s, 'C2')).to.deep.equal({ owner: 'dark', state: 'exhausted' });
				expect(only(s, 'Crystal Cracked')).to.deep.equal([{ player: 'light', owner: 'dark', position: at('C2') }]);
				expect(crystalAt(s, 'B3')).to.equal('light');
				expect(s.rift).to.equal(1);
				// Without Crystal pulses, + only charges and × only attacks, and a + ray just stops at an enemy Crystal.
				const plain = applyAction(pair('earth', 'earth', pieces, { ...BUILD, queenPulse: false }), build('C3'));
				expect(rune(plain, 'D3')!.state).to.equal('active');
				expect(rune(plain, 'B2')!.state).to.equal('exhausted');
				expect(crystalAt(plain, 'C2')).to.equal('dark');
				expect(crystalAt(plain, 'B3')).to.equal('light');
			});

			it("lets a Rune's Spike crack an enemy Crystal; its Charges are still blocked, and without the option Crystals only block", () => {
				const pieces: Piece[] = [['B2', 'dark', 'crystal'], ['B1', 'dark', 'crystal']];
				const s = applyAction(lightWith('fire', pieces, { crackCrystals: true }), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(s, 'B2')).to.deep.equal({ owner: 'dark', state: 'exhausted' });
				expect(crystalAt(s, 'B1')).to.equal('dark');
				const off = applyAction(lightWith('fire', pieces), { type: 'place', dieId: 0, target: at('A1') });
				expect(crystalAt(off, 'B2')).to.equal('dark');
			});
		});

		describe('v3.7: the tier ladder (Rune → Gem → Atom)', () => {
			const L: Partial<Options> = { ladder: true, strikeRift: 1, runePulse: true, forge: true, queenPulse: true, crackCrystals: true, build: true, wildAny: true };
			// Engine names: a Rune is an Exhausted Rune, a Gem a Charged (active) one, an Atom a Crystal.

			it("fires a Rune's pulse from a plain Cast: four + rays that only charge", () => {
				const pieces: Piece[] = [['B1', 'light', 'exhausted'], ['A2', 'light', 'active'], ['B2', 'dark', 'active']];
				const s = applyAction(lightWith('water', pieces, L), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(s, 'A1')).to.deep.equal({ owner: 'light', state: 'exhausted' });
				const pulse = only(s, 'Pulse Fired')[0];
				expect(pulse.shape).to.equal('rune');
				expect(pulse.rays!.every(r => r.direction.row === 0 || r.direction.col === 0)).to.equal(true);
				expect(rune(s, 'B1')!.state).to.equal('active', 'Rune → Gem');
				expect(crystalAt(s, 'A2')).to.equal('light', 'Gem → Atom');
				expect(rune(s, 'B2')!.state).to.equal('active', 'a Rune never attacks');
				expect(s.rift).to.equal(0);
			});

			it("fires a Gem's pulse from a resonant Cast: + charges, × knocks down a tier and moves the Rift 1 each", () => {
				const pieces: Piece[] = [['B2', 'dark', 'active'], ['A2', 'light', 'exhausted']];
				const s = applyAction(lightWith('fire', pieces, L), { type: 'place', dieId: 0, target: at('A1') });
				expect(only(s, 'Pulse Fired')[0].shape).to.equal('gem');
				expect(rune(s, 'B2')).to.deep.equal({ owner: 'dark', state: 'exhausted' }, 'Gem → Rune');
				expect(rune(s, 'A2')!.state).to.equal('active');
				expect(s.rift).to.equal(1);
				expect(only(s, 'Rift Moved')[0]).to.include({ cause: 'strike', from: 0, to: 1 });
				// A Rune knocked down is destroyed (and lost), for the same Rift step.
				const broke = applyAction(lightWith('fire', [['B2', 'dark', 'exhausted']], L), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(broke, 'B2')).to.equal(null);
				expect(broke.lost.dark).to.equal(1);
				expect(broke.rift).to.equal(1);
			});

			it("fires an Atom's pulse on every ray, knocking an enemy Atom down to a Gem", () => {
				const s = crystalsAt({
					step: 0,
					dice: [{ face: 'earth', owner: 'light' }, SPENT, { face: 'earth', owner: 'light' }, SPENT],
					pieces: [['C2', 'dark', 'crystal'], ['D3', 'dark', 'active'], ['B2', 'light', 'exhausted']],
					options: L,
				});
				const next = applyAction(s, { type: 'build', dieIds: [0, 2], target: at('C3') });
				expect(only(next, 'Pulse Fired')[0]).to.include({ shape: 'atom', queen: true });
				expect(crystalAt(next, 'C2')).to.equal(null);
				expect(rune(next, 'C2')).to.deep.equal({ owner: 'dark', state: 'active' }, 'Atom → Gem');
				expect(rune(next, 'D3')!.state).to.equal('exhausted', 'a + ray attacks too');
				expect(rune(next, 'B2')!.state).to.equal('active', 'a × ray charges too');
				expect(next.rift).to.equal(2);
			});

			it('lets a die charge your pieces up a tier and strike theirs down one, Atoms included', () => {
				const charge = applyAction(lightWith('fire', [['A1', 'light', 'exhausted']], L), { type: 'target', dieId: 0, target: at('A1') });
				expect(rune(charge, 'A1')!.state).to.equal('active');
				expect(only(charge, 'Pulse Fired')[0].shape).to.equal('gem');
				const evolve = applyAction(lightWith('fire', [['A1', 'light', 'active']], L), { type: 'target', dieId: 0, target: at('A1') });
				expect(crystalAt(evolve, 'A1')).to.equal('light');
				expect(only(evolve, 'Pulse Fired')[0].shape).to.equal('atom');
				const strike = applyAction(lightWith('water', [['C1', 'dark', 'active']], L), { type: 'target', dieId: 0, target: at('C1') });
				expect(rune(strike, 'C1')!.state).to.equal('exhausted');
				expect(strike.rift).to.equal(1);
				const crack = applyAction(lightWith('water', [['C1', 'dark', 'crystal']], L), { type: 'target', dieId: 0, target: at('C1') });
				expect(only(crack, 'Rune Targeted')[0].effect).to.equal('crack');
				expect(rune(crack, 'C1')).to.deep.equal({ owner: 'dark', state: 'active' });
				expect(crack.rift).to.equal(1);
				expect(validateAction(lightWith('water', [['C1', 'light', 'crystal']], L), { type: 'target', dieId: 0, target: at('C1') })).to.match(/top tier/);
			});
		});

		describe('v3.7: Alignment (four Atoms in a line win)', () => {
			const A: Partial<Options> = { ladder: true, strikeRift: 1, forge: true, queenPulse: true, build: true, wildAny: true, alignmentWin: true };

			it('wins at once when a Build completes a row of four Atoms', () => {
				const s = crystalsAt({
					step: 0,
					dice: [{ face: 'water', owner: 'light' }, SPENT, { face: 'water', owner: 'light' }, SPENT],
					pieces: [['A1', 'light', 'crystal'], ['B1', 'light', 'crystal'], ['C1', 'light', 'crystal']],
					options: A,
				});
				const next = applyAction(s, { type: 'build', dieIds: [0, 2], target: at('D1') });
				expect(next).to.include({ phase: 'game-over', winner: 'light', winReason: 'alignment' });
				expect(only(next, 'Game Ended')[0].line).to.deep.equal(['A1', 'B1', 'C1', 'D1'].map(at));
				expect(logOf(next.lastEvents).at(-1)!.text).to.equal(`Light lines up four Atoms, ${sq('A1')} to ${sq('D1')}, and wins by Atommate.`);
			});

			it('counts the long diagonals too, completed by an Evolve', () => {
				const pieces: Piece[] = [['A1', 'light', 'crystal'], ['B2', 'light', 'crystal'], ['C3', 'light', 'crystal'], ['D4', 'light', 'active']];
				const next = applyAction(lightWith('earth', pieces, A), { type: 'target', dieId: 0, target: at('D4') });
				expect(next).to.include({ phase: 'game-over', winner: 'light', winReason: 'alignment' });
			});

			it('needs the option, and four of the same side', () => {
				const pieces: Piece[] = [['A1', 'light', 'crystal'], ['B2', 'light', 'crystal'], ['C3', 'light', 'crystal'], ['D4', 'light', 'active']];
				const off = applyAction(lightWith('earth', pieces, { ...A, alignmentWin: false }), { type: 'target', dieId: 0, target: at('D4') });
				expect(off.phase).to.not.equal('game-over');
				const mixed: Piece[] = [['A1', 'light', 'crystal'], ['B2', 'dark', 'crystal'], ['C3', 'light', 'crystal'], ['D4', 'light', 'active']];
				const none = applyAction(lightWith('earth', mixed, A), { type: 'target', dieId: 0, target: at('D4') });
				expect(none.winReason).to.not.equal('alignment');
			});
		});

		describe('v3.8: the tiers (everything pulses + and ×; attacks only reach a lower tier)', () => {
			const V8: Partial<Options> = { ...PRESETS['v3.8'], startCrystals: 'none' };
			/** Light to act with a pair: dice 0 and 2. */
			const lightPair = (a: Face, b: Face, pieces: Piece[] = []) =>
				crystalsAt({ step: 0, dice: [{ face: a, owner: 'light' }, SPENT, { face: b, owner: 'light' }, SPENT], pieces, options: V8 });

			it("Casts a Rune with one die, even a matching one, and a Rune's pulse only charges along +", () => {
				const pieces: Piece[] = [['B1', 'light', 'exhausted'], ['A2', 'light', 'active'], ['B2', 'dark', 'exhausted']];
				const s = applyAction(lightWith('fire', pieces, V8), { type: 'place', dieId: 0, target: at('A1') });
				expect(rune(s, 'A1')).to.deep.equal({ owner: 'light', state: 'exhausted' });
				expect(only(s, 'Rune Placed')[0].resonant).to.equal(undefined);
				const pulses = only(s, 'Pulse Fired');
				expect(pulses).to.have.length(1, 'pieces a pulse changes never pulse in turn');
				expect(pulses[0].shape).to.equal('rune');
				expect(rune(s, 'B1')!.state).to.equal('active', 'Rune → Gem');
				expect(crystalAt(s, 'A2')).to.equal('light', 'Gem → Atom');
				expect(rune(s, 'B2')).to.deep.equal({ owner: 'dark', state: 'exhausted' }, 'a Rune attacks nothing');
				expect(s.rift).to.equal(0);
				expect(logOf(s.lastEvents)[0].text).to.equal(`Light casts a Rune on ${sq('A1')} with Fire. Evolved ${sq('B1')}; Evolved ${sq('A2')}.`);
			});

			it("Casts a Gem with a pair on its element's squares; a Gem's × breaks Runes but not Gems", () => {
				// B2 is a Fire square, for a Fire pair (a Fire and a Wild): C2 is beside it, A1 and C3 on its diagonals.
				const pieces: Piece[] = [['C2', 'light', 'exhausted'], ['C3', 'dark', 'exhausted'], ['A1', 'dark', 'active']];
				const s = applyAction(lightPair('fire', 'wild', pieces), { type: 'build', dieIds: [0, 2], target: at('B2') });
				expect(rune(s, 'B2')).to.deep.equal({ owner: 'light', state: 'active' });
				expect(crystalAt(s, 'B2')).to.equal(null);
				expect(only(s, 'Rune Placed')[0]).to.include({ dieId: 0, pairDieId: 2, element: 'fire', state: 'active' });
				expect(s.supply.light).to.equal(8);
				expect(only(s, 'Pulse Fired')[0].shape).to.equal('gem');
				expect(rune(s, 'C2')!.state).to.equal('active', '+ evolves your Rune');
				expect(rune(s, 'C3')).to.equal(null, '× breaks their Rune');
				expect(s.lost.dark).to.equal(1);
				expect(rune(s, 'A1')).to.deep.equal({ owner: 'dark', state: 'active' }, 'a Gem cannot attack a Gem');
				expect(s.rift).to.equal(1);
				expect(logOf(s.lastEvents)[0].text).to.equal(`Light casts a Gem on ${sq('B2')} with a Fire pair. Evolved ${sq('C2')}; Broke ${sq('C3')}; Force Light 1.`);
				expect(validateAction(lightPair('fire', 'water'), { type: 'build', dieIds: [0, 2], target: at('C3') })).to.match(/pair/);
				expect(validateAction(lightPair('fire', 'wild'), { type: 'build', dieIds: [0, 2], target: at('C3') })).to.match(/not Fire/);
				const wilds = applyAction(lightPair('wild', 'wild'), { type: 'build', dieIds: [0, 2], target: at('A1') });
				expect(logOf(wilds.lastEvents)[0].text).to.equal(`Light casts a Gem on ${sq('A1')} with two Wilds.`);
			});

			it('Evolves your piece a tier with a die, then it pulses from its new tier', () => {
				// B2 (Fire) is in the middle: A1, C1, A3 and C3 are its diagonals; B1, A2, C2 and B3 its sides.
				const pieces: Piece[] = [
					['B2', 'light', 'active'],
					['A1', 'dark', 'active'],
					['C1', 'dark', 'crystal'],
					['C3', 'dark', 'exhausted'],
					['B1', 'light', 'exhausted'],
					['A2', 'dark', 'active'],
				];
				const s = applyAction(lightWith('fire', pieces, V8), { type: 'target', dieId: 0, target: at('B2') });
				expect(crystalAt(s, 'B2')).to.equal('light', 'Gem → Atom');
				const pulse = only(s, 'Pulse Fired')[0];
				expect(pulse.shape).to.equal('atom');
				expect(pulse.queen).to.equal(undefined, 'an Atom follows + and × like everything else');
				expect(rune(s, 'A1')).to.deep.equal({ owner: 'dark', state: 'exhausted' }, 'an Atom knocks a Gem down');
				expect(crystalAt(s, 'C1')).to.equal('dark', 'but never an Atom');
				expect(rune(s, 'C3')).to.equal(null, 'and breaks a Rune');
				expect(rune(s, 'B1')!.state).to.equal('active', '+ evolves your Rune');
				expect(rune(s, 'A2')).to.deep.equal({ owner: 'dark', state: 'active' }, '+ never attacks');
				expect(s.rift).to.equal(2);
				expect(logOf(s.lastEvents)[0].text).to.match(new RegExp(`^Light evolves ${sq('B2')} with Fire\\. `));
				// A Rune evolved to a Gem attacks as a Gem: their Rune, not their Gem.
				const gem = applyAction(lightWith('fire', [['B2', 'light', 'exhausted'], ['A1', 'dark', 'active'], ['C3', 'dark', 'exhausted']], V8), { type: 'target', dieId: 0, target: at('B2') });
				expect(rune(gem, 'B2')).to.deep.equal({ owner: 'light', state: 'active' });
				expect(rune(gem, 'A1')!.state).to.equal('active');
				expect(rune(gem, 'C3')).to.equal(null);
				expect(gem.rift).to.equal(1);
			});

			it('Attacks any enemy piece with one matching die, for 1 Force and no pulse', () => {
				const atom = applyAction(lightWith('water', [['C1', 'dark', 'crystal']], V8), { type: 'target', dieId: 0, target: at('C1') });
				expect(rune(atom, 'C1')).to.deep.equal({ owner: 'dark', state: 'active' }, 'Atom → Gem');
				expect(atom.rift).to.equal(1);
				expect(only(atom, 'Pulse Fired')).to.have.length(0);
				expect(logOf(atom.lastEvents)[0].text).to.equal(`Light attacks ${sq('C1')} with Water. Devolved ${sq('C1')}; Force Light 1.`);
				const broke = applyAction(lightWith('wild', [['A1', 'dark', 'exhausted']], V8), { type: 'target', dieId: 0, target: at('A1') });
				expect(rune(broke, 'A1')).to.equal(null);
				expect(broke.lost.dark).to.equal(1);
				expect(logOf(broke.lastEvents)[0].text).to.equal(`Light attacks ${sq('A1')} with Wild. Broke ${sq('A1')}; Force Light 1.`);
				expect(validateAction(lightWith('fire', [['C1', 'dark', 'crystal']], V8), { type: 'target', dieId: 0, target: at('C1') })).to.match(/Water squares|Fire squares/);
			});

			it('has no Warp, no Atoms by Build, no Wild push, and your Atom is top tier', () => {
				const s = lightPair('wild', 'fire', [['A1', 'light', 'crystal']]);
				const actions = legalActions(s);
				expect(actions.some(a => a.type === 'transmute' || a.type === 'push')).to.equal(false);
				expect(actions.filter(a => a.type === 'build')).to.have.length(3, 'a Gem Cast on every empty Fire square');
				expect(validateAction(s, { type: 'transmute', dieIds: [0, 2], target: at('A1') })).to.match(/no Warp/);
				expect(validateAction(s, { type: 'target', dieId: 0, target: at('A1') })).to.match(/top tier/);
				const built = applyAction(s, { type: 'build', dieIds: [0, 2], target: at('B1') });
				expect(crystalAt(built, 'B1')).to.equal(null);
				expect(rune(built, 'B1')!.state).to.equal('active');
			});
		});

		describe('v3.8: every die plays on its own element, and a player with no move Passes for Force', () => {
			const V8: Partial<Options> = { ...PRESETS['v3.8'], startCrystals: 'none' };
			/** Water: C1, D1, C2 and D2. */
			const WATER_ATOMS: Piece[] = [['C1', 'light', 'crystal'], ['D1', 'light', 'crystal'], ['C2', 'light', 'crystal'], ['D2', 'light', 'crystal']];

			it("Casts only on the die's own element's squares, and a Wild anywhere", () => {
				const water = lightWith('water', [], V8);
				const casts = legalActions(water).filter(a => a.type === 'place');
				expect(casts.map(a => (a.type === 'place' ? coordName(a.target) : ''))).to.have.members(['C1', 'D1', 'C2', 'D2'].map(sq));
				expect(validateAction(water, { type: 'place', dieId: 0, target: at('A1') })).to.match(/only Cast on Water squares/);
				expect(legalActions(lightWith('wild', [], V8)).filter(a => a.type === 'place')).to.have.length(16);
				expect(validateAction(lightWith('water', [], { ...V8, castOnElement: false }), { type: 'place', dieId: 0, target: at('A1') })).to.equal(null);
			});

			it('Passes every die held when there is no move at all, for 1 Force each', () => {
				// Every Water square holds Light's own Atom: no Cast, no Evolve, no Attack, no Gem for two Waters.
				const s = crystalsAt({ step: 0, dice: [{ face: 'water', owner: 'light' }, SPENT, { face: 'water', owner: 'light' }, SPENT], pieces: WATER_ATOMS, options: V8 });
				expect(legalActions(s)).to.deep.equal([{ type: 'pass', dieId: 0 }]);
				const next = applyAction(s, { type: 'pass', dieId: 0 });
				expect(only(next, 'Dice Passed')[0]).to.deep.equal({ player: 'light', dieIds: [0, 2], faces: ['water', 'water'], auto: false });
				expect(only(next, 'Rift Moved')[0]).to.include({ cause: 'pass', from: 0, to: 2 });
				expect(next.rift).to.equal(2);
				expect(logOf(next.lastEvents)[0].text).to.equal('Light has no move and passes 2 dice (Water, Water). Force Light 2.');
				// With a move left there is no Pass.
				expect(validateAction(lightWith('fire', [], V8), { type: 'pass', dieId: 0 })).to.match(/no move at all/);
			});

			it("Passes by itself when a player's turn comes with no move, and can win by Forcebreak", () => {
				// Dark Casts; then Light's only die, a Water, has nowhere to go.
				const dice: DieSpec[] = [{ ...SPENT, owner: 'light' }, { face: 'fire', owner: 'dark' }, { face: 'water', owner: 'light' }, SPENT];
				const next = applyAction(crystalsAt({ step: 1, dice, pieces: WATER_ATOMS, options: V8 }), { type: 'place', dieId: 1, target: at('A1') });
				expect(only(next, 'Dice Passed')[0]).to.include({ player: 'light', auto: true });
				expect(next.rift).to.equal(1);
				const win = applyAction(crystalsAt({ step: 1, dice, pieces: WATER_ATOMS, options: V8, rift: 7 }), { type: 'place', dieId: 1, target: at('A1') });
				expect(win).to.include({ phase: 'game-over', winner: 'light', winReason: 'rift-break' });
			});
		});

		describe('v3.6: a Wild counts as any element', () => {
			it('resonates wherever it is Cast: the Rune enters Charged and pulses', () => {
				const s = applyAction(lightWith('wild', [['B1', 'light', 'exhausted']], { wildAny: true }), { type: 'place', dieId: 0, target: at('C3') });
				expect(rune(s, 'C3')).to.deep.equal({ owner: 'light', state: 'active' });
				expect(only(s, 'Rune Placed')[0]).to.include({ wild: true, resonant: true, element: 'earth' });
				expect(only(s, 'Pulse Fired')).to.have.length(1);
				expect(logOf(s.lastEvents)[0].text).to.equal(`Light casts a Gem on ${sq('C3')} with Wild, resonant.`);
			});

			it('pairs with another Wild for any square: Build on any empty square, Warp any of your Crystals', () => {
				const holding = (options: Partial<Options>) =>
					crystalsAt({
						step: 0,
						dice: [{ face: 'wild', owner: 'light' }, SPENT, { face: 'wild', owner: 'light' }, SPENT],
						pieces: [['A1', 'light', 'crystal'], ['D4', 'light', 'crystal'], ['B2', 'dark', 'active']],
						options,
					});
				const s = holding({ build: true, wildAny: true });
				const pairs = legalActions(s).filter(a => a.type === 'build' || a.type === 'transmute');
				expect(pairs.filter(a => a.type === 'build')).to.have.length(13);
				expect(pairs.filter(a => a.type === 'transmute').map(a => coordName(a.target))).to.deep.equal(['A1', 'D4'].map(sq));
				const built = applyAction(s, { type: 'build', dieIds: [0, 2], target: at('C1') });
				expect(crystalAt(built, 'C1')).to.equal('light');
				expect(only(built, 'Crystal Built')[0].element).to.equal('water');
				// v3.5: two Wilds are no pair.
				expect(legalActions(holding({ build: true })).some(a => a.type === 'build' || a.type === 'transmute')).to.equal(false);
				expect(validateAction(holding({ build: true }), { type: 'build', dieIds: [0, 2], target: at('C1') })).to.match(/element and a Wild/);
			});
		});

		describe('the end', () => {
			/** Dark's last action of a round (a Wild placed on D4). */
			const endOfRound = (pieces: Piece[] = [], options: Partial<Options> = {}, supply = { light: 5, dark: 5 }, round = 1) => {
				const s = crystalsAt({ step: 3, dice: [{ ...SPENT, owner: 'light' }, SPENT, { ...SPENT, owner: 'light' }, { face: 'wild', owner: 'dark' }], pieces, options, round });
				s.supply = { ...supply };
				return s;
			};
			const placeD4 = { type: 'place' as const, dieId: 3, target: at('D4') };

			it('ends on Crystals when a supply is empty at the end of the round; ties are draws whatever the Rift', () => {
				const won = endOfRound([['A1', 'light', 'crystal'], ['B1', 'light', 'crystal'], ['C1', 'dark', 'crystal']], {}, { light: 0, dark: 4 });
				won.rift = -3;
				const end = applyAction(won, placeD4);
				expect(end).to.include({ winner: 'light', winReason: 'crystals' });
				expect(only(end, 'Game Ended')[0]).to.include({ ending: 'supply' });
				expect(only(end, 'Game Ended')[0].crystals).to.deep.equal({ light: 2, dark: 1 });
				const tie = endOfRound([['A1', 'light', 'crystal'], ['C1', 'dark', 'crystal']], {}, { light: 0, dark: 4 });
				tie.rift = 3;
				expect(applyAction(tie, placeD4).winner).to.equal('draw');
			});

			it('plays on when crystallizing refilled an empty supply before the check (crystalReturnsRune)', () => {
				const lightLast = (options: Partial<Options>) => {
					const s = crystalsAt({
						step: 2,
						dice: [{ ...SPENT, owner: 'light' }, SPENT, { face: 'fire', owner: 'light' }, SPENT],
						pieces: [['A1', 'light', 'exhausted'], ['B1', 'light', 'active']],
						options,
					});
					s.supply.light = 0;
					return applyAction(s, { type: 'target', dieId: 2, target: at('A1') });
				};
				const refilled = lightLast({ crystalReturnsRune: true });
				expect(refilled.supply.light).to.equal(1);
				expect(refilled).to.include({ phase: 'draft', round: 2 });
				expect(lightLast({})).to.include({ phase: 'game-over', winReason: 'crystals' });
			});

			it('ends after the round cap and on a full board, each only when set', () => {
				expect(only(applyAction(endOfRound([], {}, undefined, 12), placeD4), 'Game Ended')[0]).to.include({ ending: 'round-cap' });
				expect(applyAction(endOfRound([], { roundCap: 0 }, undefined, 12), placeD4).round).to.equal(13);
				const names = ['A1', 'B1', 'C1', 'D1', 'A2', 'B2', 'C2', 'D2', 'A3', 'B3', 'C3', 'D3', 'A4', 'B4', 'C4'];
				const crystals = names.map((name, i): Piece => [name, i % 2 ? 'dark' : 'light', 'crystal']);
				expect(only(applyAction(endOfRound(crystals), placeD4), 'Game Ended')[0]).to.include({ ending: 'full-board' });
				expect(applyAction(endOfRound(crystals, { fullBoardEnds: false }), placeD4).phase).to.equal('draft');
			});

			it('knows when a side could never act again', () => {
				const s = crystalsAt({ step: 0, dice: [{ face: 'fire', owner: 'light' }] });
				s.supply.light = 0;
				expect(canEverAct(s, 'light')).to.equal(false);
				s.board[0][0].crystal = 'light';
				expect(canEverAct(s, 'light')).to.equal(true);
			});
		});

		it('logs the new actions', () => {
			const pieces: Piece[] = [['A1', 'light', 'exhausted'], ['B1', 'light', 'active'], ['B2', 'dark', 'exhausted']];
			const s = applyAction(lightWith('fire', pieces), { type: 'target', dieId: 0, target: at('A1') });
			expect(logOf(s.lastEvents)[0].text).to.equal(`Light evolves ${sq('A1')} with Fire. Evolved ${sq('B1')}; Broke ${sq('B2')}; Force Light 1.`);
			const t = crystalsAt({ step: 0, dice: [{ face: 'fire', owner: 'light' }, SPENT, { face: 'fire', owner: 'light' }, SPENT], pieces: [['A2', 'light', 'crystal']] });
			const done = applyAction(t, { type: 'transmute', dieIds: [0, 2], target: at('A2') });
			expect(logOf(done.lastEvents)[0].text).to.equal(`Light warps the Atom at ${sq('A2')} with a Fire pair. Force Light 2.`);
		});

		it('plays whole games to an end under each option', () => {
			const variants: Partial<Options>[] = [
				{},
				V35,
				{ conduction: false },
				{ directShatter: false },
				{ crystalReturnsRune: true, roundCap: 0 },
				{ startCrystals: 'mirrored', leadRule: 'alternate' },
				{ fullBoardEnds: false },
			];
			for (let seed = 0; seed < 18; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed, variants[seed % variants.length]);
				for (let i = 0; i < 1500 && s.phase !== 'game-over'; i++) s = applyAction(s, chooseBotAction(s, rng));
				expect(s.phase, `seed ${seed}`).to.equal('game-over');
			}
		});
	});

	describe('event sourcing', () => {
		/** The state without the per-action fields, which describe a step rather than the position. */
		const position = (s: State) => ({ ...s, lastEvents: [], lastEffects: [] });

		it('rebuilds every state by folding its events, and whole games by replay', () => {
			const variants: Partial<Options>[] = [
				{},
				PRESETS['v1.2'],
				{ ...PRESETS['v1.3'], layout: 'random', riftPush: 'either' },
				{ ...PRESETS['v2.0'], layout: 'quadrants' },
				{ ...PRESETS['v2.0'], layout: 'random', draftOrder: 'snake' },
				{ conduction: false, directShatter: false, crystalReturnsRune: true },
				{ startCrystals: 'mirrored', leadRule: 'alternate', roundCap: 0, fullBoardEnds: false },
				PRESETS['v1.3'],
			];
			for (let seed = 0; seed < 40; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed, variants[seed % variants.length]);
				const stream = [...s.lastEvents];
				expect(position(replay(stream))).to.deep.equal(position(s));
				for (let i = 0; i < 500 && s.phase !== 'game-over'; i++) {
					const actions = legalActions(s);
					const action = seed % 2 ? chooseBotAction(s, rng) : actions[Math.floor(rng() * actions.length)];
					const next = applyAction(s, action);
					const folded = next.lastEvents.reduce(evolve, s);
					expect(position(folded), `seed ${seed} step ${i}`).to.deep.equal(position(next));
					expect(folded.lastEvents.slice(-next.lastEvents.length)).to.deep.equal(next.lastEvents);
					stream.push(...next.lastEvents);
					s = next;
				}
				expect(position(replay(stream)), `seed ${seed}`).to.deep.equal(position(s));
			}
		});

		it('leaves the state it folds onto untouched', () => {
			const s = createGame(3);
			const before = JSON.stringify(s);
			evolve(s, { type: 'Rift Moved', payload: { player: 'light', from: 0, to: 1, cause: 'push' } });
			expect(JSON.stringify(s)).to.equal(before);
		});

		it('projects the log from events, one line per decision with its effects', () => {
			const s = inscribing({
				step: 1,
				dice: [{ face: 'water', owner: 'dark', used: true }, { face: 'fire', owner: 'light' }],
				runes: [['A1', 'dark', 'active'], ['C1', 'dark', 'exhausted'], ['A2', 'light', 'exhausted']],
			});
			const next = applyAction(s, { type: 'place', dieId: 1, target: at('B2') });
			const lines = logOf(next.lastEvents).map(l => l.text);
			expect(lines[0]).to.equal(`Light casts a Rune on ${sq('B2')} with Fire. Devolved ${sq('A1')}; Broke ${sq('C1')}; Force Light 1; Evolved ${sq('A2')}.`);
			expect(lines[1]).to.match(/^Cycle 2: Dark leads\. Rolled \w+, \w+, \w+, \w+\.$/);
			expect(logOf(createGame(1, PRESETS['v2.0']).lastEvents)[0].text).to.match(/^Cycle 1: Light leads\. Rolled/);
		});
	});
});
