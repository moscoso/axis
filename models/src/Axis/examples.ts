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

/** A piece in an example: where, whose, its tier, and `'chipped'` when it is chipped. */
export type PieceSpec = [square: Square, owner: PlayerSide, tier: Tier, chipped?: 'chipped'];

export type RuleTopic = 'seed' | 'grow' | 'hack' | 'cycle' | 'nuke' | 'pull' | 'warp' | 'swap' | 'storm' | 'win';

/** The topics in the order the rules are read. */
export const RULE_TOPICS: { id: RuleTopic; title: string }[] = [
	{ id: 'seed', title: 'Seed' },
	{ id: 'grow', title: 'Grow +' },
	{ id: 'hack', title: 'Hack ×' },
	{ id: 'cycle', title: 'Your two dice' },
	{ id: 'nuke', title: 'Nuke' },
	{ id: 'pull', title: 'Pull' },
	{ id: 'warp', title: 'Warp (variants G, H)' },
	{ id: 'swap', title: 'Swap (an option)' },
	{ id: 'storm', title: 'Storms (an option)' },
	{ id: 'win', title: 'Winning' },
];

/** The move an example makes: a die (or both, for a Spar or a Nuke) on a square, or a Pull (with both dice when `both`). */
export type ExampleMove = { type: 'seed' | 'seed-spar' | 'grow' | 'hack' | 'nuke' | 'storm' | 'warp-square'; on: Square } | { type: 'warp' | 'swap'; on: Square; to: Square } | { type: 'pull'; both?: boolean };

export interface RuleExample {
	id: string;
	topic: RuleTopic;
	/**
	 * The rule as players read it. An option's name in braces, such as
	 * `{forceTarget}` or `{hackForce}`, stands for its value.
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
	/** The move ends the cycle (Dark holds no die), so what a cycle's end does follows it. */
	endsCycle?: boolean;
	/** What Light's other dice already did this cycle (for the once-a-cycle rule). */
	spent?: ('seed' | 'grow' | 'hack' | 'pull')[];
	/** After the move: every piece on the board, the Force, the win if it ends the game, and any square whose element it changed (a Warp). */
	after: { pieces: PieceSpec[]; force?: number; winner?: PlayerSide; reason?: WinReason; elements?: [Square, Element][] };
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
 * move (unless `endsCycle`). It is set up by hand, so it is not a position a
 * game's events replay to.
 */
export function exampleState(example: RuleExample, base: Options = DEFAULT_OPTIONS): State {
	const s = createGame(1, { ...exampleOptions(example, base), startAtoms: 'none', firstLead: 'light', pickOrder: 'snake' });
	for (const cell of s.board.flat()) {
		cell.element = EXAMPLE_ELEMENTS[cell.position.row][cell.position.col];
		cell.piece = null;
	}
	for (const [square, owner, tier, chipped] of example.pieces) {
		const { row, col } = squareOf(square);
		s.board[row][col].piece = { owner, tier, ...(chipped ? { chipped: true } : {}) };
	}
	const faces: { face: Face; owner: PlayerSide; used: boolean; use?: 'seed' | 'grow' | 'hack'; pulled?: boolean }[] = [
		...example.dice.map(face => ({ face, owner: 'light' as const, used: false })),
		{ face: 'wild', owner: 'dark', used: !!example.endsCycle },
		...(example.spent ?? []).map(use => ({ face: 'wild' as const, owner: 'light' as const, used: true, ...(use === 'pull' ? { pulled: true } : { use }) })),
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

/** The example's move as an engine action on {@link exampleState}: die 0, or dice 0 and 1 (a Spar Seed, a Nuke). */
export function exampleAction(example: RuleExample): Action {
	const move = example.move;
	if (move.type === 'pull') return { type: 'pull', dieIds: move.both ? [0, 1] : [0] };
	const target = squareOf(move.on);
	if (move.type === 'warp' || move.type === 'swap') return { type: move.type, dieId: 0, target, to: squareOf(move.to) };
	if (move.type === 'seed-spar' || move.type === 'nuke' || move.type === 'storm') return { type: move.type, dieIds: [0, 1], target };
	return { type: move.type, dieId: 0, target };
}

/** Every piece on a board as the examples write them, in a fixed order. */
export const piecesOf = (state: State): PieceSpec[] =>
	state.board
		.flat()
		.filter(cell => cell.piece)
		.map((cell): PieceSpec => {
			const { owner, tier, chipped } = cell.piece!;
			return chipped ? [coordName(cell.position), owner, tier, 'chipped'] : [coordName(cell.position), owner, tier];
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
		after.winReason === (expected.reason ?? null) &&
		(expected.elements ?? []).every(([square, element]) => after.board[squareOf(square).row][squareOf(square).col].element === element);
	return { before, after, holds };
}

export const RULE_EXAMPLES: RuleExample[] = [
	// ─── Seed ───────────────────────────────────────────────────────────────
	{
		id: 'seed-rune',
		topic: 'seed',
		rule: 'A die on an empty square of its element Seeds a new piece there. With none or one of your pieces on the eight squares around it, a Rune.',
		pieces: [['A4', 'light', 'rune']],
		dice: ['fire'],
		move: { type: 'seed', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['A4', 'light', 'rune'],
			],
		},
	},
	{
		id: 'seed-tier',
		topic: 'seed',
		rule: 'Each of your pieces on the eight squares around it counts, any tier, any element: two make a Spar, three a Core. Theirs give nothing.',
		pieces: [
			['A4', 'light', 'rune'],
			['B4', 'light', 'spar'],
			['C2', 'light', 'atom'],
			['C3', 'dark', 'core'],
		],
		dice: ['fire'],
		move: { type: 'seed', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'core'],
				['A4', 'light', 'rune'],
				['B4', 'light', 'spar'],
				['C2', 'light', 'atom'],
				['C3', 'dark', 'core'],
			],
		},
	},
	{
		id: 'seed-atom',
		topic: 'seed',
		rule: 'Four or more make an Atom. A Seed draws energy in: it sends no rays, the Force stays put, and the pieces around it stay as they are.',
		pieces: [
			['A4', 'light', 'rune'],
			['B4', 'light', 'rune'],
			['A3', 'light', 'rune'],
			['A2', 'light', 'rune'],
			['B2', 'dark', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'seed', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'atom'],
				['A4', 'light', 'rune'],
				['B4', 'light', 'rune'],
				['A3', 'light', 'rune'],
				['A2', 'light', 'rune'],
				['B2', 'dark', 'rune'],
			],
		},
	},
	{
		id: 'seed-wild',
		topic: 'seed',
		rule: 'A Wild counts as any element, so it Seeds any empty square.',
		pieces: [],
		dice: ['wild'],
		move: { type: 'seed', on: 'C2' },
		after: { pieces: [['C2', 'light', 'rune']] },
	},
	{
		id: 'seed-edges',
		topic: 'seed',
		rule: "Round the board's edges, as rays go: a corner has eight squares around it too, across the edges.",
		pieces: [
			['D4', 'light', 'rune'],
			['A1', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'seed', on: 'A4' },
		after: {
			pieces: [
				['A4', 'light', 'spar'],
				['D4', 'light', 'rune'],
				['A1', 'light', 'rune'],
			],
		},
	},
	{
		id: 'seed-contested',
		topic: 'seed',
		rule: 'With variant F (contested), each of their pieces around it takes one away: three of yours and one of theirs make a Spar.',
		options: { seedCount: 'difference' },
		pieces: [
			['A4', 'light', 'rune'],
			['B4', 'light', 'rune'],
			['A3', 'light', 'rune'],
			['C3', 'dark', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'seed', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'spar'],
				['A4', 'light', 'rune'],
				['B4', 'light', 'rune'],
				['A3', 'light', 'rune'],
				['C3', 'dark', 'rune'],
			],
		},
	},

	// ─── Grow + ─────────────────────────────────────────────────────────────
	{
		id: 'grow-piece',
		topic: 'grow',
		rule: 'A die on your own piece Grows it a tier: Rune, Spar, Core, Atom. (An empty square is Seeded, not Grown.)',
		pieces: [['B3', 'light', 'spar']],
		dice: ['fire'],
		move: { type: 'grow', on: 'B3' },
		after: { pieces: [['B3', 'light', 'core']] },
	},
	{
		id: 'grow-plus',
		topic: 'grow',
		rule: 'Then its + rays lift each of your pieces beside it a tier, up to an Atom. Theirs stand, and so does anything on a diagonal.',
		pieces: [
			['B3', 'light', 'spar'],
			['A3', 'light', 'rune'],
			['B4', 'light', 'core'],
			['C3', 'dark', 'rune'],
			['A4', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'core'],
				['A3', 'light', 'spar'],
				['B4', 'light', 'atom'],
				['C3', 'dark', 'rune'],
				['A4', 'light', 'rune'],
			],
		},
	},
	{
		id: 'grow-atom',
		topic: 'grow',
		rule: 'An Atom is the top tier: a die on it just sends its + rays.',
		pieces: [
			['B3', 'light', 'atom'],
			['A3', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'atom'],
				['A3', 'light', 'spar'],
			],
		},
	},
	{
		id: 'rays-beside',
		topic: 'grow',
		rule: "A ray reaches only the square beside it, never further; round the board's edges, so off one side it comes in at the other.",
		pieces: [
			['A3', 'light', 'rune'],
			['C3', 'light', 'rune'],
			['D3', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'A3' },
		after: {
			pieces: [
				['A3', 'light', 'spar'],
				['C3', 'light', 'rune'],
				['D3', 'light', 'spar'],
			],
		},
	},

	// ─── Hack × ─────────────────────────────────────────────────────────────
	{
		id: 'hack-tier',
		topic: 'hack',
		rule: 'A die on their piece on its element Hacks it down a tier.',
		pieces: [['C3', 'dark', 'spar']],
		dice: ['water'],
		move: { type: 'hack', on: 'C3' },
		after: { pieces: [['C3', 'dark', 'rune']] },
	},
	{
		id: 'hack-atom',
		topic: 'hack',
		rule: 'Even an Atom: one Hack drops it to a Core.',
		pieces: [['C3', 'dark', 'atom']],
		dice: ['water'],
		move: { type: 'hack', on: 'C3' },
		after: { pieces: [['C3', 'dark', 'core']] },
	},
	{
		id: 'hack-rune',
		topic: 'hack',
		rule: 'Nothing is below a Rune: a Rune Hacked is Void, out of the game.',
		pieces: [['C3', 'dark', 'rune']],
		dice: ['wild'],
		move: { type: 'hack', on: 'C3' },
		after: { pieces: [] },
	},
	{
		id: 'hack-wild',
		topic: 'hack',
		rule: "A Wild Hacks anywhere, but its target alone: a Wild's Hack sends no × rays.",
		pieces: [
			['C3', 'dark', 'spar'],
			['B4', 'dark', 'atom'],
			['D2', 'dark', 'rune'],
		],
		dice: ['wild'],
		move: { type: 'hack', on: 'C3' },
		after: {
			pieces: [
				['B4', 'dark', 'atom'],
				['C3', 'dark', 'rune'],
				['D2', 'dark', 'rune'],
			],
		},
	},
	{
		id: 'hack-cross',
		topic: 'hack',
		rule: 'Then × rays go out from its square: each of their pieces on the diagonals drops a tier, whatever its tier. Yours stand.',
		pieces: [
			['C3', 'dark', 'spar'],
			['B4', 'dark', 'atom'],
			['D2', 'dark', 'rune'],
			['B2', 'light', 'rune'],
		],
		dice: ['water'],
		move: { type: 'hack', on: 'C3' },
		after: {
			pieces: [
				['C3', 'dark', 'rune'],
				['B4', 'dark', 'core'],
				['B2', 'light', 'rune'],
			],
		},
	},

	// ─── Once a cycle ───────────────────────────────────────────────────────
	{
		id: 'twice',
		topic: 'cycle',
		rule: 'Each die does what you like with it: Grown already, your other die can Grow again (or Hack, or Pull).',
		spent: ['grow'],
		pieces: [['C3', 'light', 'rune']],
		dice: ['water'],
		move: { type: 'grow', on: 'C3' },
		after: { pieces: [['C3', 'light', 'spar']] },
	},

	// ─── Nuke ───────────────────────────────────────────────────────────────
	{
		id: 'nuke-tier',
		topic: 'nuke',
		rule: 'Both dice, a pair of its element (a Wild may stand in for either), Nuke any piece of yours: it is gone, for Force by its tier. A Rune 1, a Spar 2, a Core 3.',
		pieces: [['C3', 'light', 'core']],
		dice: ['water', 'wild'],
		move: { type: 'nuke', on: 'C3' },
		after: { pieces: [], force: 3 },
	},
	{
		id: 'nuke-atom',
		topic: 'nuke',
		rule: 'An Atom gives the most: 4.',
		pieces: [['C3', 'light', 'atom']],
		dice: ['water', 'water'],
		move: { type: 'nuke', on: 'C3' },
		after: { pieces: [], force: 4 },
	},
	{
		id: 'nuke-blast',
		topic: 'nuke',
		rule: 'Its × rays blast their pieces on the diagonals as it goes, each a tier down. What they Hack gives no Force.',
		pieces: [
			['C3', 'light', 'spar'],
			['B4', 'dark', 'atom'],
			['D2', 'dark', 'rune'],
			['B2', 'light', 'rune'],
		],
		dice: ['water', 'wild'],
		move: { type: 'nuke', on: 'C3' },
		after: {
			pieces: [
				['B4', 'dark', 'core'],
				['B2', 'light', 'rune'],
			],
			force: 2,
		},
	},

	// ─── Pull ───────────────────────────────────────────────────────────────
	{
		id: 'pull',
		topic: 'pull',
		rule: "Instead of using a die on the board, Pull: the Force moves toward you by your pieces on the die's element (here 2), whatever their tiers, {pullCap} at most.",
		pieces: [
			['B3', 'light', 'rune'],
			['A4', 'light', 'spar'],
			['A3', 'dark', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'pull' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['A4', 'light', 'spar'],
				['A3', 'dark', 'rune'],
			],
			force: 2,
		},
	},
	{
		id: 'drift',
		topic: 'pull',
		rule: "With the drift (v3.16, and variant I), at each cycle's end the board draws the Force 1 toward the side with more Atoms: no one's move, nothing to spend.",
		options: { drift: 'atom-lead', orbit: 'off' },
		pieces: [
			['C3', 'light', 'atom'],
			['C2', 'dark', 'rune'],
		],
		dice: ['air'],
		endsCycle: true,
		move: { type: 'seed', on: 'A1' },
		after: {
			pieces: [
				['C3', 'light', 'atom'],
				['C2', 'dark', 'rune'],
				['A1', 'light', 'rune'],
			],
			force: 1,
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
			['C4', 'light', 'spar'],
			['C2', 'dark', 'rune'],
		],
		dice: ['wild'],
		move: { type: 'pull' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['C3', 'light', 'rune'],
				['D3', 'light', 'rune'],
				['C4', 'light', 'spar'],
				['C2', 'dark', 'rune'],
			],
			force: 1,
		},
	},

	// ─── Warp ───────────────────────────────────────────────────────────────
	{
		id: 'warp',
		topic: 'warp',
		rule: "With Warp (variant G), a die on a square of another element turns it to the die's element. Whatever stands there stays as it is, theirs too: no rays, no Force. A Wild matches every square, so it never Warps.",
		options: { warpSquares: 'any' },
		pieces: [['C3', 'dark', 'spar']],
		dice: ['fire'],
		move: { type: 'warp-square', on: 'C3' },
		after: { pieces: [['C3', 'dark', 'spar']], elements: [['C3', 'fire']] },
	},

	// ─── Fusion, Orbit and Storms (options) ────────────────────────────────
	{
		id: 'seed-fusion',
		topic: 'seed',
		rule: "With Fusion Seed (an option), your pieces around a Seed feed it as before, and those on a square of another element than the Seed's pay for it, a tier each: a Rune pays with itself. Those on its element feed it free.",
		options: { fusion: true },
		pieces: [
			['A4', 'light', 'spar'],
			['C3', 'light', 'spar'],
			['A2', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'seed', on: 'B3' },
		after: {
			pieces: [
				['A4', 'light', 'spar'],
				['B3', 'light', 'core'],
				['C3', 'light', 'rune'],
			],
		},
	},
	{
		id: 'orbit',
		topic: 'cycle',
		rule: "At each cycle's end the outer ring turns one square clockwise (Orbit): its twelve squares move on together, each carrying its piece and its element; the four in the centre stay. A piece keeps its element; the board's pattern of elements turns.",
		pieces: [
			['A1', 'light', 'rune'],
			['B1', 'dark', 'core'],
			['B2', 'light', 'spar'],
		],
		dice: ['wild'],
		endsCycle: true,
		move: { type: 'pull' },
		after: {
			pieces: [
				['A1', 'dark', 'core'],
				['A2', 'light', 'rune'],
				['B2', 'light', 'spar'],
			],
			force: 1,
			// Where the turn carries a square across an element's border: A2's Air to A3, B4's Fire to C4, D3's Water to D2, C1's Earth to B1.
			elements: [
				['A3', 'air'],
				['C4', 'fire'],
				['D2', 'water'],
				['B1', 'earth'],
			],
		},
	},
	{
		id: 'storm',
		topic: 'storm',
		rule: "With Storms (an option), doubles (two dice of one element, or two Wilds) raise a Storm on that element, named by one of its squares: on every square of it your pieces Grow a tier and theirs are Hacked a tier. No rays, no Force. Storms take the Nuke's place.",
		options: { storms: true },
		pieces: [
			['A4', 'light', 'rune'],
			['B4', 'dark', 'core'],
			['A3', 'dark', 'rune'],
			['C3', 'light', 'spar'],
		],
		dice: ['fire', 'fire'],
		move: { type: 'storm', on: 'A4' },
		after: {
			pieces: [
				['A4', 'light', 'spar'],
				['B4', 'dark', 'spar'],
				['C3', 'light', 'spar'],
			],
		},
	},

	// ─── Swap ───────────────────────────────────────────────────────────────
	{
		id: 'swap',
		topic: 'swap',
		rule: "With Swap (an option), a die moves your piece to one of the eight squares around it of the die's element (a Wild: any of them). On an empty square it steps there; a piece there trades places with it, theirs too. Both then rest until the next cycle. No rays, no Force.",
		options: { swap: 'any' },
		pieces: [['B3', 'light', 'rune'], ['C3', 'dark', 'atom']],
		dice: ['water'],
		move: { type: 'swap', on: 'B3', to: 'C3' },
		after: { pieces: [['B3', 'dark', 'atom'], ['C3', 'light', 'rune']] },
	},

	// ─── Winning ────────────────────────────────────────────────────────────
	{
		id: 'forcebreak',
		topic: 'win',
		rule: 'Forcebreak: the Force reaching {forceTarget} on your side wins at once.',
		pieces: [
			['B3', 'light', 'rune'],
			['A4', 'light', 'spar'],
		],
		dice: ['fire'],
		force: 6,
		move: { type: 'pull' },
		after: {
			pieces: [
				['B3', 'light', 'rune'],
				['A4', 'light', 'spar'],
			],
			force: 8,
			winner: 'light',
			reason: 'forcebreak',
		},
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
		move: { type: 'grow', on: 'D4' },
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
