import { PlayerSide } from '../Player/Player';
import { applyAction, coordName, createGame, validateAction } from './rules';
import { Action, DEFAULT_OPTIONS, Element, Face, Options, Position, State, Tier, WinReason } from './types';

/**
 * The rules by example: one small position and one move for each rule, with
 * what must be true afterwards. The same examples are checked against the
 * engine by `examples.spec.ts` and played by the client's rules codex, so a
 * rule that changes fails a test here and names the entry that went stale.
 *
 * Squares are named as players read them (A1 is Light's bottom left). Light
 * always makes the move.
 */

/** A square as players name it: "B3". */
export type Square = string;

export type PieceSpec = [square: Square, owner: PlayerSide, tier: Tier];

export type RuleTopic = 'cast' | 'evolve' | 'attack' | 'pulse' | 'warp' | 'pull' | 'win';

/** The topics in the order the rules are read. */
export const RULE_TOPICS: { id: RuleTopic; title: string }[] = [
	{ id: 'cast', title: 'Cast' },
	{ id: 'evolve', title: 'Evolve' },
	{ id: 'attack', title: 'Attack' },
	{ id: 'pulse', title: 'Pulses' },
	{ id: 'warp', title: 'Warp' },
	{ id: 'pull', title: 'Pull' },
	{ id: 'win', title: 'Winning' },
];

/** The move an example makes: a die or a pair on a square, or a Pull (with both dice when `both`). */
export type ExampleMove = { type: 'cast-rune' | 'cast-gem' | 'evolve' | 'attack' | 'warp'; on: Square } | { type: 'pull'; both?: boolean };

export interface RuleExample {
	id: string;
	topic: RuleTopic;
	/**
	 * The rule as players read it. `{forceTarget}`, `{attackForce}`,
	 * `{warpForce}` and `{pullForce}` stand for those options' values.
	 */
	rule: string;
	/** Options this example needs, on top of the defaults. */
	options?: Partial<Options>;
	/** The pieces on the board before the move. */
	pieces: PieceSpec[];
	/** The dice Light holds: one, or two for a pair. */
	dice: Face[];
	/** The Force before the move (0 when left out). */
	force?: number;
	move: ExampleMove;
	/** After the move: every piece on the board, the Force, and the win if it ends the game. */
	after: { pieces: PieceSpec[]; force?: number; winner?: PlayerSide; reason?: WinReason };
}

/**
 * The examples' board: Fire A4 B4 A3 B3 · Water C4 D4 C3 D3 · Air A2 B2 A1 B1 ·
 * Earth C2 D2 C1 D1 (rows from Dark's side, as the board is stored).
 */
export const EXAMPLE_ELEMENTS: Element[][] = [
	['fire', 'fire', 'water', 'water'],
	['fire', 'fire', 'water', 'water'],
	['air', 'air', 'earth', 'earth'],
	['air', 'air', 'earth', 'earth'],
];

/** The position of a square named as players read it: "A1" is Light's bottom left. */
export const squareOf = (name: Square): Position => ({ row: 4 - Number(name[1]), col: 'ABCD'.indexOf(name[0].toUpperCase()) });

/** An example's options: the standard rules (or `base`, another setup to try it under), plus its own. */
export const exampleOptions = (example: RuleExample, base: Options = DEFAULT_OPTIONS): Options => ({ ...base, ...example.options });

/** An example's rule with its option values filled in. */
export function ruleText(example: RuleExample): string {
	const options = exampleOptions(example) as unknown as Record<string, unknown>;
	return example.rule.replace(/\{(\w+)\}/g, (whole, key: string) => (key in options ? String(options[key]) : whole));
}

/**
 * The position an example starts from: cycle 1, Light to act with the
 * example's dice. Dark holds one Wild, so the cycle goes on to Dark after the
 * move. It is set up by hand, so it is not a position a game's events replay to.
 */
export function exampleState(example: RuleExample, base: Options = DEFAULT_OPTIONS): State {
	const s = createGame(1, { ...exampleOptions(example, base), startAtoms: 'none', firstLead: 'light', draftOrder: 'snake' });
	for (const cell of s.board.flat()) {
		cell.element = EXAMPLE_ELEMENTS[cell.position.row][cell.position.col];
		cell.piece = null;
	}
	for (const [square, owner, tier] of example.pieces) {
		const { row, col } = squareOf(square);
		s.board[row][col].piece = { owner, tier };
	}
	const faces: { face: Face; owner: PlayerSide; used: boolean }[] = [
		...example.dice.map(face => ({ face, owner: 'light' as const, used: false })),
		{ face: 'wild', owner: 'dark', used: false },
	];
	while (faces.length < 4) faces.push({ face: 'wild', owner: 'dark', used: true });
	s.dice = faces.map((d, id) => ({ id, ...d }));
	s.phase = 'act';
	s.lead = 'light';
	s.turn = 'light';
	s.step = 0;
	s.cycle = 1;
	s.force = example.force ?? 0;
	s.lastEvents = [];
	s.lastEffects = [];
	return s;
}

/** The example's move as an engine action on {@link exampleState}: die 0, or dice 0 and 1 as a pair. */
export function exampleAction(example: RuleExample): Action {
	const move = example.move;
	if (move.type === 'pull') return { type: 'pull', dieIds: move.both ? [0, 1] : [0] };
	const target = squareOf(move.on);
	return move.type === 'cast-gem' ? { type: move.type, dieIds: [0, 1], target } : { type: move.type, dieId: 0, target };
}

/** Every piece on a board as the examples write them, in a fixed order. */
export const piecesOf = (state: State): PieceSpec[] =>
	state.board
		.flat()
		.filter(cell => cell.piece)
		.map((cell): PieceSpec => [coordName(cell.position), cell.piece!.owner, cell.piece!.tier])
		.sort();

/**
 * Plays an example through the engine under the standard rules, or under
 * `base`, another setup. `after` is null when its move is not legal there.
 * `holds` says whether it ended as the example expects: false under the
 * standard rules means the example is stale, and false under another setup
 * means that setup changes this rule.
 */
export function playExample(example: RuleExample, base: Options = DEFAULT_OPTIONS): { before: State; after: State | null; holds: boolean } {
	const before = exampleState(example, base);
	const action = exampleAction(example);
	if (validateAction(before, action) !== null) return { before, after: null, holds: false };
	const after = applyAction(before, action);
	const expected = example.after;
	const holds =
		JSON.stringify(piecesOf(after)) === JSON.stringify([...expected.pieces].sort()) &&
		after.force === (expected.force ?? 0) &&
		after.winner === (expected.winner ?? null) &&
		after.winReason === (expected.reason ?? null);
	return { before, after, holds };
}

export const RULE_EXAMPLES: RuleExample[] = [
	// ─── Cast ───────────────────────────────────────────────────────────────
	{
		id: 'cast-rune',
		topic: 'cast',
		rule: 'One die Casts a Rune on an empty square of its own element.',
		pieces: [],
		dice: ['fire'],
		move: { type: 'cast-rune', on: 'B3' },
		after: { pieces: [['B3', 'light', 'rune']] },
	},
	{
		id: 'cast-wild',
		topic: 'cast',
		rule: 'A Wild counts as any element, so it Casts on any empty square.',
		pieces: [],
		dice: ['wild'],
		move: { type: 'cast-rune', on: 'C2' },
		after: { pieces: [['C2', 'light', 'rune']] },
	},
	{
		id: 'cast-gem',
		topic: 'cast',
		rule: "A pair (two dice of one element, or one with a Wild) Casts a Gem on that element's square.",
		pieces: [],
		dice: ['water', 'wild'],
		move: { type: 'cast-gem', on: 'C3' },
		after: { pieces: [['C3', 'light', 'gem']] },
	},

	// ─── Evolve ─────────────────────────────────────────────────────────────
	{
		id: 'evolve-rune',
		topic: 'evolve',
		rule: 'A die on your own Rune Evolves it into a Gem.',
		pieces: [['B3', 'light', 'rune']],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: { pieces: [['B3', 'light', 'gem']] },
	},
	{
		id: 'evolve-gem',
		topic: 'evolve',
		rule: 'A die on your own Gem Evolves it into an Atom. Atoms only come this way, or from a pulse.',
		pieces: [['B3', 'light', 'gem']],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: { pieces: [['B3', 'light', 'atom']] },
	},

	// ─── Attack ─────────────────────────────────────────────────────────────
	{
		id: 'attack-gem',
		topic: 'attack',
		rule: 'A die on an enemy piece Attacks it one tier down, for {attackForce} Force toward you.',
		pieces: [['C3', 'dark', 'gem']],
		dice: ['water'],
		move: { type: 'attack', on: 'C3' },
		after: { pieces: [['C3', 'dark', 'rune']], force: 1 },
	},
	{
		id: 'attack-atom',
		topic: 'attack',
		rule: 'Only a die can knock down an Atom: it drops to a Gem.',
		pieces: [['C3', 'dark', 'atom']],
		dice: ['water'],
		move: { type: 'attack', on: 'C3' },
		after: { pieces: [['C3', 'dark', 'gem']], force: 1 },
	},
	{
		id: 'attack-rune',
		topic: 'attack',
		rule: 'Nothing is below a Rune: Attacked, it breaks and is out of the game.',
		pieces: [['C3', 'dark', 'rune']],
		dice: ['wild'],
		move: { type: 'attack', on: 'C3' },
		after: { pieces: [], force: 1 },
	},

	// ─── Pulses ─────────────────────────────────────────────────────────────
	{
		id: 'pulse-plus',
		topic: 'pulse',
		rule: 'What you Cast pulses. Its + rays Evolve your pieces on the squares beside it.',
		pieces: [
			['A3', 'light', 'rune'],
			['B4', 'light', 'gem'],
		],
		dice: ['fire'],
		move: { type: 'cast-rune', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['A3', 'light', 'gem'],
				['B4', 'light', 'atom'],
			],
		},
	},
	{
		id: 'pulse-cross',
		topic: 'pulse',
		rule: "A piece you Evolve pulses as its new tier. A Gem's × rays break enemy Runes, but can't touch a Gem.",
		pieces: [
			['B3', 'light', 'rune'],
			['C2', 'dark', 'rune'],
			['A4', 'dark', 'gem'],
		],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'gem'],
				['A4', 'dark', 'gem'],
			],
			force: 1,
		},
	},
	{
		id: 'pulse-atom',
		topic: 'pulse',
		rule: "An Atom's × rays knock down Gems and Runes, but never another Atom.",
		pieces: [
			['B3', 'light', 'gem'],
			['A4', 'dark', 'gem'],
			['C4', 'dark', 'atom'],
			['C2', 'dark', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'atom'],
				['A4', 'dark', 'rune'],
				['C4', 'dark', 'atom'],
			],
			force: 2,
		},
	},
	{
		id: 'pulse-reach',
		topic: 'pulse',
		rule: 'A ray reaches only the next square: an empty square stops it.',
		pieces: [['D3', 'light', 'rune']],
		dice: ['fire'],
		move: { type: 'cast-rune', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['D3', 'light', 'rune'],
			],
		},
	},
	{
		id: 'pulse-conduction',
		topic: 'pulse',
		rule: 'Rays pass through your own Atoms and act on the square beyond them.',
		pieces: [
			['C3', 'light', 'atom'],
			['D3', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'cast-rune', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['C3', 'light', 'atom'],
				['D3', 'light', 'gem'],
			],
		},
	},

	{
		id: 'pulse-wrap',
		topic: 'pulse',
		rule: "Rays wrap around the board's edges: a ray leaving one side comes back in at the other.",
		pieces: [['D3', 'light', 'rune']],
		dice: ['fire'],
		move: { type: 'cast-rune', on: 'A3' },
		after: {
			pieces: [
				['A3', 'light', 'rune'],
				['D3', 'light', 'gem'],
			],
		},
	},

	// ─── Warp ───────────────────────────────────────────────────────────────
	{
		id: 'warp',
		topic: 'warp',
		rule: "One die on its element's square sacrifices your Atom there for {warpForce} Force toward you.",
		pieces: [['C3', 'light', 'atom']],
		dice: ['water'],
		move: { type: 'warp', on: 'C3' },
		after: { pieces: [], force: 3 },
	},

	// ─── Pull ───────────────────────────────────────────────────────────────
	{
		id: 'pull',
		topic: 'pull',
		rule: 'Instead of using a die on the board, pull the Force {pullForce} toward you with it.',
		pieces: [['B3', 'light', 'rune']],
		dice: ['fire'],
		move: { type: 'pull' },
		after: { pieces: [['B3', 'light', 'rune']], force: 1 },
	},
	{
		id: 'pull-both',
		topic: 'pull',
		rule: 'Pull with both dice at once: {pullForce} for each, in one action.',
		pieces: [['B3', 'light', 'rune']],
		dice: ['fire', 'water'],
		move: { type: 'pull', both: true },
		after: { pieces: [['B3', 'light', 'rune']], force: 2 },
	},
	{
		id: 'pull-wild',
		topic: 'pull',
		rule: 'A Pull counts dice, not faces: a Wild pulls {pullForce}, like any die.',
		pieces: [['B3', 'light', 'rune']],
		dice: ['wild'],
		move: { type: 'pull' },
		after: { pieces: [['B3', 'light', 'rune']], force: 1 },
	},

	// ─── Winning ────────────────────────────────────────────────────────────
	{
		id: 'forcebreak',
		topic: 'win',
		rule: 'Forcebreak: the Force reaching {forceTarget} on your side wins at once.',
		pieces: [['C3', 'dark', 'rune']],
		dice: ['water'],
		force: 7,
		move: { type: 'attack', on: 'C3' },
		after: { pieces: [], force: 8, winner: 'light', reason: 'forcebreak' },
	},
	{
		id: 'atommate',
		topic: 'win',
		rule: 'Atommate: four of your Atoms in a row, a column or a long diagonal win at once.',
		pieces: [
			['A4', 'light', 'atom'],
			['B4', 'light', 'atom'],
			['C4', 'light', 'atom'],
			['D4', 'light', 'gem'],
		],
		dice: ['water'],
		move: { type: 'evolve', on: 'D4' },
		after: {
			pieces: [
				['A4', 'light', 'atom'],
				['B4', 'light', 'atom'],
				['C4', 'light', 'atom'],
				['D4', 'light', 'atom'],
			],
			winner: 'light',
			reason: 'atommate',
		},
	},
];
