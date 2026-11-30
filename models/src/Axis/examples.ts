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

/** A piece in an example: where, whose, its tier, and `'cracked'` when it is cracked. */
export type PieceSpec = [square: Square, owner: PlayerSide, tier: Tier, cracked?: 'cracked'];

export type RuleTopic = 'cast' | 'evolve' | 'attack' | 'pulse' | 'nuke' | 'pull' | 'win';

/** The topics in the order the rules are read. */
export const RULE_TOPICS: { id: RuleTopic; title: string }[] = [
	{ id: 'cast', title: 'Cast' },
	{ id: 'evolve', title: 'Evolve' },
	{ id: 'attack', title: 'Attack and cracks' },
	{ id: 'pulse', title: 'Pulses' },
	{ id: 'nuke', title: 'Warp and Nuke' },
	{ id: 'pull', title: 'Pull' },
	{ id: 'win', title: 'Winning' },
];

/** The move an example makes: a die (or both, for a Gem or a Nuke) on a square, or a Pull (with both dice when `both`). */
export type ExampleMove = { type: 'cast-rune' | 'cast-gem' | 'evolve' | 'attack' | 'nuke'; on: Square } | { type: 'warp'; on: Square; to: Square } | { type: 'pull'; both?: boolean };

export interface RuleExample {
	id: string;
	topic: RuleTopic;
	/**
	 * The rule as players read it. An option's name in braces, such as
	 * `{forceTarget}` or `{attackForce}`, stands for its value.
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
	for (const [square, owner, tier, cracked] of example.pieces) {
		const { row, col } = squareOf(square);
		s.board[row][col].piece = { owner, tier, ...(cracked ? { cracked: true } : {}) };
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

/** The example's move as an engine action on {@link exampleState}: die 0, or dice 0 and 1 (a Spar Cast, a Nuke). */
export function exampleAction(example: RuleExample): Action {
	const move = example.move;
	if (move.type === 'pull') return { type: 'pull', dieIds: move.both ? [0, 1] : [0] };
	const target = squareOf(move.on);
	if (move.type === 'warp') return { type: 'warp', dieId: 0, target, to: squareOf(move.to) };
	if (move.type === 'cast-gem' || move.type === 'nuke') return { type: move.type, dieIds: [0, 1], target };
	return { type: move.type, dieId: 0, target };
}

/** Every piece on a board as the examples write them, in a fixed order. */
export const piecesOf = (state: State): PieceSpec[] =>
	state.board
		.flat()
		.filter(cell => cell.piece)
		.map((cell): PieceSpec => {
			const { owner, tier, cracked } = cell.piece!;
			return cracked ? [coordName(cell.position), owner, tier, 'cracked'] : [coordName(cell.position), owner, tier];
		})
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
		rule: 'One die Casts a Rune on an empty square of its own element. Every piece starts as a Rune.',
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

	// ─── Evolve ─────────────────────────────────────────────────────────────
	{
		id: 'evolve-rune',
		topic: 'evolve',
		rule: 'A die on your own Rune Evolves it into a Spar. Every piece climbs Rune, Spar, Core, Atom.',
		pieces: [['B3', 'light', 'rune']],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: { pieces: [['B3', 'light', 'gem']] },
	},
	{
		id: 'evolve-spar',
		topic: 'evolve',
		rule: 'A die on your own Spar Evolves it into a Core.',
		pieces: [['B3', 'light', 'gem']],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: { pieces: [['B3', 'light', 'core']] },
	},
	{
		id: 'evolve-core',
		topic: 'evolve',
		rule: 'A die on your own Core Evolves it into an Atom. Atoms only come this way, or from a + ray.',
		pieces: [['B3', 'light', 'core']],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: { pieces: [['B3', 'light', 'atom']] },
	},

	// ─── Attack ─────────────────────────────────────────────────────────────
	{
		id: 'attack-tier',
		topic: 'attack',
		rule: 'A die on an enemy piece on its element knocks it down a tier, for {attackForce} Force toward you.',
		pieces: [['C3', 'dark', 'gem']],
		dice: ['water'],
		move: { type: 'attack', on: 'C3' },
		after: { pieces: [['C3', 'dark', 'rune']], force: 1 },
	},
	{
		id: 'attack-atom',
		topic: 'attack',
		rule: 'Even an Atom: one hit knocks it down to a Core.',
		pieces: [['C3', 'dark', 'atom']],
		dice: ['water'],
		move: { type: 'attack', on: 'C3' },
		after: { pieces: [['C3', 'dark', 'core']], force: 1 },
	},
	{
		id: 'attack-rune',
		topic: 'attack',
		rule: 'Nothing is below a Rune: a Rune knocked down is out of the game.',
		pieces: [['C3', 'dark', 'rune']],
		dice: ['wild'],
		move: { type: 'attack', on: 'C3' },
		after: { pieces: [], force: 1 },
	},

	// ─── Pulses ─────────────────────────────────────────────────────────────
	{
		id: 'pulse-plus',
		topic: 'pulse',
		rule: 'A piece you Evolve pulses as its new tier. Its + rays lift each of your pieces beside it a tier, up to an Atom.',
		pieces: [
			['B3', 'light', 'gem'],
			['A3', 'light', 'rune'],
			['B4', 'light', 'gem'],
		],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'core'],
				['A3', 'light', 'gem'],
				['B4', 'light', 'core'],
			],
		},
	},
	{
		id: 'pulse-plus-cast',
		topic: 'pulse',
		rule: 'What you Cast pulses too: even a Rune\'s + rays lift your pieces beside it.',
		pieces: [
			['A3', 'light', 'rune'],
			['B4', 'light', 'core'],
		],
		dice: ['fire'],
		move: { type: 'cast-rune', on: 'B3' },
		after: {
			pieces: [
				['A3', 'light', 'gem'],
				['B3', 'light', 'rune'],
				['B4', 'light', 'atom'],
			],
		},
	},
	{
		id: 'pulse-rune-cross',
		topic: 'pulse',
		rule: "A Rune's × rays reach only enemy Runes, and knock them out. A higher tier stands.",
		pieces: [
			['A4', 'dark', 'atom'],
			['C2', 'dark', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'cast-rune', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['A4', 'dark', 'atom'],
			],
			force: 1,
		},
	},
	{
		id: 'pulse-cross',
		topic: 'pulse',
		rule: 'Its × rays knock each enemy piece of its tier or lower down a tier, for {attackForce} Force each. A higher tier stands.',
		pieces: [
			['B3', 'light', 'rune'],
			['C2', 'dark', 'rune'],
			['A4', 'dark', 'gem'],
			['C4', 'dark', 'core'],
		],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'gem'],
				['A4', 'dark', 'rune'],
				['C4', 'dark', 'core'],
			],
			force: 2,
		},
	},
	{
		id: 'pulse-atom',
		topic: 'pulse',
		rule: "An Atom's × rays reach every enemy piece, knocking each down a tier.",
		pieces: [
			['B3', 'light', 'core'],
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
				['C4', 'dark', 'core'],
			],
			force: 3,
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
			['B3', 'light', 'gem'],
			['C3', 'light', 'atom'],
			['D3', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'evolve', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'core'],
				['C3', 'light', 'atom'],
				['D3', 'light', 'gem'],
			],
		},
	},
	{
		id: 'pulse-wrap',
		topic: 'pulse',
		rule: "Rays wrap around the board's edges: a ray leaving one side comes back in at the other.",
		pieces: [
			['A3', 'light', 'rune'],
			['D3', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'evolve', on: 'A3' },
		after: {
			pieces: [
				['A3', 'light', 'gem'],
				['D3', 'light', 'gem'],
			],
		},
	},

	// ─── Nuke ───────────────────────────────────────────────────────────────
	{
		id: 'warp',
		topic: 'nuke',
		rule: 'One die of its element, or a Wild, Warps your Atom to an empty square beside it, and it waves where it lands.',
		pieces: [
			['C3', 'light', 'atom'],
			['D4', 'light', 'rune'],
			['C2', 'dark', 'gem'],
		],
		dice: ['water'],
		move: { type: 'warp', on: 'C3', to: 'D3' },
		after: {
			pieces: [
				['D3', 'light', 'atom'],
				['D4', 'light', 'gem'],
				['C2', 'dark', 'rune'],
			],
			force: 1,
		},
	},
	{
		id: 'warp-wrap',
		topic: 'nuke',
		rule: "An Atom Warps round the board's edges: off one side, it comes in on the other.",
		pieces: [['D3', 'light', 'atom']],
		dice: ['water'],
		move: { type: 'warp', on: 'D3', to: 'A3' },
		after: { pieces: [['A3', 'light', 'atom']] },
	},
	{
		id: 'nuke-alone',
		topic: 'nuke',
		rule: 'A pair of its element (a Wild may stand in for either die) Nukes your Atom: it is gone, for 1 Force.',
		pieces: [['C3', 'light', 'atom']],
		dice: ['water', 'wild'],
		move: { type: 'nuke', on: 'C3' },
		after: { pieces: [], force: 1 },
	},
	{
		id: 'nuke-formation',
		topic: 'nuke',
		rule: 'Each piece of yours beside the Atom adds 1 Force: a full reactor gives 5.',
		pieces: [
			['C3', 'light', 'atom'],
			['B3', 'light', 'rune'],
			['D3', 'light', 'gem'],
			['C4', 'light', 'rune'],
			['C2', 'light', 'atom'],
		],
		dice: ['water', 'water'],
		move: { type: 'nuke', on: 'C3' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['D3', 'light', 'gem'],
				['C4', 'light', 'rune'],
				['C2', 'light', 'atom'],
			],
			force: 5,
		},
	},
	{
		id: 'nuke-enemy',
		topic: 'nuke',
		rule: 'An enemy piece beside the Atom gives no energy, and stays as it is.',
		pieces: [
			['C3', 'light', 'atom'],
			['D3', 'dark', 'gem'],
		],
		dice: ['water', 'water'],
		move: { type: 'nuke', on: 'C3' },
		after: {
			pieces: [['D3', 'dark', 'gem']],
			force: 1,
		},
	},
	{
		id: 'nuke-blast',
		topic: 'nuke',
		rule: "The Atom's × rays blast the enemy as it goes: each piece they reach drops a tier, a Rune is gone. What they break gives no Force.",
		pieces: [
			['C3', 'light', 'atom'],
			['B4', 'dark', 'gem'],
			['D2', 'dark', 'atom'],
			['B2', 'dark', 'rune'],
		],
		dice: ['water', 'wild'],
		move: { type: 'nuke', on: 'C3' },
		after: {
			pieces: [
				['B4', 'dark', 'rune'],
				['D2', 'dark', 'core'],
			],
			force: 1,
		},
	},

	// ─── Pull ───────────────────────────────────────────────────────────────
	{
		id: 'pull',
		topic: 'pull',
		rule: "Instead of using a die on the board, Pull: the Force moves toward you by your pieces on the die's element, less theirs (here 3 against 1). Once a cycle.",
		pieces: [
			['B3', 'light', 'rune'],
			['A4', 'light', 'gem'],
			['B4', 'light', 'atom'],
			['A3', 'dark', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'pull' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['A4', 'light', 'gem'],
				['B4', 'light', 'atom'],
				['A3', 'dark', 'rune'],
			],
			force: 2,
		},
	},
	{
		id: 'pull-wild',
		topic: 'pull',
		rule: 'A Wild Pulls a flat 1, whatever the board: an elemental die is the one that counts your territory.',
		pieces: [
			['B3', 'light', 'rune'],
			['C3', 'light', 'rune'],
			['D3', 'light', 'rune'],
			['C4', 'light', 'gem'],
			['C2', 'dark', 'rune'],
		],
		dice: ['wild'],
		move: { type: 'pull' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['C3', 'light', 'rune'],
				['D3', 'light', 'rune'],
				['C4', 'light', 'gem'],
				['C2', 'dark', 'rune'],
			],
			force: 1,
		},
	},

	// ─── Winning ────────────────────────────────────────────────────────────
	{
		id: 'forcebreak',
		topic: 'win',
		rule: 'Forcebreak: the Force reaching {forceTarget} on your side wins at once.',
		pieces: [['C3', 'dark', 'rune']],
		dice: ['water'],
		force: 8,
		move: { type: 'attack', on: 'C3' },
		after: { pieces: [], force: 9, winner: 'light', reason: 'forcebreak' },
	},
	{
		id: 'atommate',
		topic: 'win',
		rule: 'Atommate: four of your Atoms in a row, a column or a long diagonal win at once.',
		pieces: [
			['A4', 'light', 'atom'],
			['B4', 'light', 'atom'],
			['C4', 'light', 'atom'],
			['D4', 'light', 'core'],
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
