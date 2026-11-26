import { expect } from 'chai';
import { PlayerSide } from '../Player/Player';
import { inElementLines, openCells } from './board';
import { chooseBotAction } from './bot';
import { effectsOf, MeridianEvent, MeridianEventOf, MeridianEventType } from './events';
import { evolve, replay } from './evolve';
import { logOf } from './log';
import { applyAction, createGame, inscribeOrder, legalActions, validateAction } from './rules';
import { Action, Element, ELEMENTS, Face, Options, Position, PRESETS, RuneState, State } from './types';
import { mulberry32 } from '../Utility/rng';

/** These suites pin the v1.2 rules; the v1.3 suite at the end uses the defaults. */
const game = (seed: number, options: Partial<Options> = {}): State => createGame(seed, { ...PRESETS['v1.2'], ...options });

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

	describe('v2.0 regions (the defaults)', () => {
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
					const s = createGame(7, { layout });
					expect(s.options).to.deep.equal({ ...V20, layout });
					expect(s.cruxes).to.deep.equal([]);
					expect(openCells(s.board)).to.have.length(16);
					for (const el of ELEMENTS) expect(squares(s, el), `${layout} ${el}`).to.have.length(4);
				}
			});

			it('makes each quadrant one element, shuffled from game to game', () => {
				const corners = new Set<string>();
				for (let seed = 0; seed < 20; seed++) {
					const s = createGame(seed, { layout: 'quadrants' });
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
					const s = createGame(seed, { layout: 'pinwheel' });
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
				const s = createGame(5, { layout: 'random' });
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
			expect(logOf(s.lastEvents)[0].text).to.equal('Light places at B2 with Fire, resonant. Shattered C3; Earth Light 1.');
			const pushed = applyAction(darkWith('light'), { type: 'push', dieId: 0, element: 'water' });
			expect(logOf(pushed.lastEvents)[0].text).to.equal('Dark moves Water toward Light with Light. Water Light 1.');
		});

		it('plays whole games to an end, on every layout', () => {
			const reasons = new Set<string>();
			for (let seed = 0; seed < 24; seed++) {
				const rng = mulberry32(seed);
				let s = createGame(seed, { layout: (['quadrants', 'pinwheel', 'random'] as const)[seed % 3] });
				for (let i = 0; i < 500 && s.phase !== 'game-over'; i++) s = applyAction(s, chooseBotAction(s, rng));
				expect(s.phase, `seed ${seed}`).to.equal('game-over');
				reasons.add(s.winReason!);
			}
			expect([...reasons]).to.include('dominion');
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
				{ layout: 'quadrants' },
				{ layout: 'random', draftOrder: 'snake' },
				PRESETS['v1.3'],
			];
			for (let seed = 0; seed < 36; seed++) {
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
			expect(lines[0]).to.equal('Light places at B2 with Fire. Exhausted A1; Shattered C1; Charged A2.');
			expect(lines[1]).to.match(/^Round 2: Dark leads\. Rolled \w+, \w+, \w+, \w+\.$/);
			expect(logOf(createGame(1).lastEvents)[0].text).to.match(/^Round 1: Light leads\. Rolled/);
		});
	});
});
