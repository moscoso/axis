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

/** A piece in an example: where, whose and its tier. */
export type PieceSpec = [square: Square, owner: PlayerSide, tier: Tier];

export type RuleTopic = 'seed' | 'grow' | 'hack' | 'rays' | 'spin' | 'cycle' | 'nuke' | 'pull' | 'win';

/** The topics in the order the rules are read. */
export const RULE_TOPICS: { id: RuleTopic; title: string }[] = [
	{ id: 'seed', title: 'Seed' },
	{ id: 'grow', title: 'Grow +' },
	{ id: 'hack', title: 'Hack ×' },
	{ id: 'rays', title: 'Conduct and warp' },
	{ id: 'spin', title: 'Spin' },
	{ id: 'cycle', title: 'Your two dice' },
	{ id: 'nuke', title: 'Nuke' },
	{ id: 'pull', title: 'Pull' },
	{ id: 'win', title: 'Winning' },
];

/** The move an example makes: a die (or both, for a Nuke or a double Spin) on a square, or a Pull. */
export type ExampleMove = { type: 'seed' | 'grow' | 'nuke'; on: Square } | { type: 'spin'; on: Square; double?: boolean } | { type: 'pull'; on?: Square };

export interface RuleExample {
	id: string;
	topic: RuleTopic;
	/**
	 * The rule as players read it. An option's name in braces, such as
	 * `{forceTarget}`, stands for its value.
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
	/** What Light's other dice already did this cycle. */
	spent?: ('seed' | 'grow' | 'pull')[];
	/**
	 * After the move: every piece on the board, the Force, the steps broken off
	 * Light's side of the track, the win if it ends the game, and any square
	 * whose element it changed (the ring's turn).
	 */
	after: { pieces: PieceSpec[]; force?: number; broken?: number; winner?: PlayerSide; reason?: WinReason; elements?: [Square, Element][] };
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
 * example's dice. Played straight off the roll, they lie in the pool with a
 * Wild for Dark to play next; drafted, Light holds them and Dark holds the
 * Wild. Either way the cycle goes on to Dark after the move (unless
 * `endsCycle`). It is set up by hand, so it is not a position a game's
 * events replay to.
 */
export function exampleState(example: RuleExample, base: Options = DEFAULT_OPTIONS): State {
	const s = createGame(1, exampleOptions(example, base));
	for (const cell of s.board.flat()) {
		cell.element = EXAMPLE_ELEMENTS[cell.position.row][cell.position.col];
		cell.piece = null;
	}
	for (const [square, owner, tier] of example.pieces) {
		const { row, col } = squareOf(square);
		s.board[row][col].piece = { owner, tier };
	}
	const snake = s.options.dice === 'snake';
	const faces: { face: Face; owner: PlayerSide | null; used: boolean; use?: 'seed' | 'grow'; pulled?: boolean }[] = [
		...example.dice.map(face => ({ face, owner: snake ? null : ('light' as const), used: false })),
		{ face: 'wild', owner: snake && !example.endsCycle ? null : 'dark', used: !!example.endsCycle },
		...(example.spent ?? []).map(use => ({ face: 'wild' as const, owner: 'light' as const, used: true, ...(use === 'pull' ? { pulled: true } : { use }) })),
	];
	// The dice left over are out of play: off the roll, set aside (so neither side's count of dice is full).
	while (faces.length < 4) faces.push({ face: 'wild', owner: snake ? null : 'dark', used: true });
	s.dice = faces.map((d, id) => ({ id, ...d }));
	s.phase = 'act';
	s.lead = 'light';
	s.turn = 'light';
	// Straight off the roll, a die Light already played makes this Light's last turn of the snake.
	s.step = snake && example.spent?.length ? 3 : 0;
	s.cycle = 1;
	s.force = example.force ?? 0;
	s.lastEvents = [];
	s.lastEffects = [];
	return s;
}

/** The example's move as an engine action on {@link exampleState}: die 0, or dice 0 and 1 (a Nuke). */
export function exampleAction(example: RuleExample): Action {
	const move = example.move;
	if (move.type === 'pull') return { type: 'pull', dieIds: [0], ...(move.on ? { target: squareOf(move.on) } : {}) };
	const target = squareOf(move.on);
	if (move.type === 'nuke') return { type: 'nuke', dieIds: [0, 1], target };
	if (move.type === 'spin') return { type: 'spin', dieIds: move.double ? [0, 1] : [0], target };
	return { type: move.type, dieId: 0, target };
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
		after.broken.light === (expected.broken ?? 0) &&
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
		rule: "Across the board's edges, only your Atoms count: an Atom warps, so it stands beside a square on the far edge too. Your other pieces there don't.",
		pieces: [
			['D4', 'light', 'atom'],
			['B4', 'light', 'rune'],
			['A1', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'seed', on: 'A4' },
		after: {
			pieces: [
				['A4', 'light', 'spar'],
				['D4', 'light', 'atom'],
				['B4', 'light', 'rune'],
				['A1', 'light', 'rune'],
			],
		},
	},

	// ─── Grow + ─────────────────────────────────────────────────────────────
	{
		id: 'grow-rune',
		topic: 'grow',
		rule: 'A die on your own piece Grows it a tier (Rune, Spar, Core, Atom) and sends rays by the tier it was. A Rune sends + rays: each of your pieces beside it rises a tier. Theirs stand, and so does anything on a diagonal. (An empty square is Seeded, not Grown.)',
		pieces: [
			['B3', 'light', 'rune'],
			['A3', 'light', 'rune'],
			['B4', 'light', 'spar'],
			['C3', 'dark', 'rune'],
			['A4', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'spar'],
				['A3', 'light', 'spar'],
				['B4', 'light', 'core'],
				['C3', 'dark', 'rune'],
				['A4', 'light', 'rune'],
			],
		},
	},
	{
		id: 'rays-beside',
		topic: 'grow',
		rule: "A ray reaches the square beside it, and stops at an empty square or the board's edge.",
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
				['D3', 'light', 'rune'],
			],
		},
	},
	{
		id: 'grow-atom',
		topic: 'grow',
		rule: 'An Atom is the top tier: a die on it fires its + and × rays, and it stays an Atom.',
		pieces: [
			['B3', 'light', 'atom'],
			['A3', 'light', 'rune'],
			['A4', 'light', 'spar'],
			['C3', 'dark', 'rune'],
			['C2', 'dark', 'core'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'atom'],
				['A3', 'light', 'spar'],
				['A4', 'light', 'spar'],
				['C3', 'dark', 'rune'],
				['C2', 'dark', 'spar'],
			],
		},
	},

	// ─── Hack × ─────────────────────────────────────────────────────────────
	{
		id: 'hack-cross',
		topic: 'hack',
		rule: "No die targets their pieces: you strike with your pieces' rays. From a Spar up, a Grow sends × rays too: each of their pieces on the diagonals drops a tier, whatever its tier. Yours there stand.",
		pieces: [
			['C3', 'light', 'spar'],
			['B4', 'dark', 'spar'],
			['B2', 'light', 'rune'],
			['D3', 'light', 'rune'],
		],
		dice: ['water'],
		move: { type: 'grow', on: 'C3' },
		after: {
			pieces: [
				['C3', 'light', 'core'],
				['B4', 'dark', 'rune'],
				['B2', 'light', 'rune'],
				['D3', 'light', 'spar'],
			],
		},
	},
	{
		id: 'hack-atom',
		topic: 'hack',
		rule: 'Even an Atom: a × ray drops it to a Core.',
		pieces: [
			['C3', 'light', 'spar'],
			['D2', 'dark', 'atom'],
		],
		dice: ['water'],
		move: { type: 'grow', on: 'C3' },
		after: {
			pieces: [
				['C3', 'light', 'core'],
				['D2', 'dark', 'core'],
			],
		},
	},
	{
		id: 'hack-rune',
		topic: 'hack',
		rule: 'Nothing is below a Rune: a Rune Hacked is Void, out of the game.',
		pieces: [
			['C3', 'light', 'spar'],
			['D4', 'dark', 'rune'],
		],
		dice: ['water'],
		move: { type: 'grow', on: 'C3' },
		after: { pieces: [['C3', 'light', 'core']] },
	},
	{
		id: 'hack-wild',
		topic: 'hack',
		rule: 'A Wild counts as any element: it Grows your piece on any square, and its rays strike like any die.',
		pieces: [
			['B2', 'light', 'spar'],
			['A1', 'dark', 'spar'],
			['C1', 'dark', 'rune'],
		],
		dice: ['wild'],
		move: { type: 'grow', on: 'B2' },
		after: {
			pieces: [
				['B2', 'light', 'core'],
				['A1', 'dark', 'rune'],
			],
		},
	},

	// ─── Conduct and warp ───────────────────────────────────────────────────
	{
		id: 'conduct',
		topic: 'rays',
		rule: 'Your Cores and Atoms conduct: a ray that reaches one passes through it to the next square, and on through as many as stand in a line. A + ray lifts a Core it passes to an Atom.',
		pieces: [
			['A3', 'light', 'rune'],
			['B3', 'light', 'core'],
			['C3', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'A3' },
		after: {
			pieces: [
				['A3', 'light', 'spar'],
				['B3', 'light', 'atom'],
				['C3', 'light', 'spar'],
			],
		},
	},
	{
		id: 'conduct-cross',
		topic: 'rays',
		rule: '× rays too: your Core on a diagonal passes a × ray on to their piece beyond it. Their pieces never conduct.',
		pieces: [
			['A4', 'light', 'spar'],
			['B3', 'light', 'core'],
			['C2', 'dark', 'core'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'A4' },
		after: {
			pieces: [
				['A4', 'light', 'core'],
				['B3', 'light', 'core'],
				['C2', 'dark', 'spar'],
			],
		},
	},
	{
		id: 'conduct-pass',
		topic: 'rays',
		rule: 'Played with Cores passing rays on (variant B), the ray still reaches the square beyond, but your Core stays a Core.',
		options: { conduct: 'pass' },
		pieces: [
			['A3', 'light', 'rune'],
			['B3', 'light', 'core'],
			['C3', 'light', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'A3' },
		after: {
			pieces: [
				['A3', 'light', 'spar'],
				['B3', 'light', 'core'],
				['C3', 'light', 'spar'],
			],
		},
	},
	{
		id: 'warp',
		topic: 'rays',
		rule: "Only an Atom's rays warp: off one edge of the board, they come back in at the other, so an Atom on the edge still reaches all eight squares around it.",
		pieces: [
			['A3', 'light', 'atom'],
			['D3', 'light', 'rune'],
			['D4', 'dark', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'A3' },
		after: {
			pieces: [
				['A3', 'light', 'atom'],
				['D3', 'light', 'spar'],
			],
		},
	},

	// ─── Spin ───────────────────────────────────────────────────────────────
	{
		id: 'spin',
		topic: 'spin',
		rule: 'A Spin die plays on any of your pieces: its quadrant turns a quarter turn clockwise, each square with its piece and its element. Then your piece acts from where it lands, by its tier, but does not rise. This Rune sends + rays from B4.',
		pieces: [
			['A4', 'light', 'rune'],
			['B3', 'dark', 'spar'],
			['C4', 'light', 'spar'],
		],
		dice: ['spin'],
		move: { type: 'spin', on: 'A4' },
		after: {
			pieces: [
				['B4', 'light', 'rune'],
				['A3', 'dark', 'spar'],
				['C4', 'light', 'core'],
			],
		},
	},
	{
		id: 'spin-double',
		topic: 'spin',
		rule: 'A Spin with a second Spin or a Wild turns it a half turn, both dice at once (only with your first die of the cycle). The Atom and their Rune trade corners, and the Atom\'s × ray Voids it.',
		pieces: [
			['C2', 'light', 'atom'],
			['D1', 'dark', 'rune'],
		],
		dice: ['spin', 'wild'],
		move: { type: 'spin', on: 'C2', double: true },
		after: { pieces: [['D1', 'light', 'atom']] },
	},
	{
		id: 'spin-atommate',
		topic: 'spin',
		rule: 'A Spin can complete a line of four Atoms: Atommate, at once.',
		pieces: [
			['B2', 'light', 'atom'],
			['B1', 'light', 'atom'],
			['C1', 'light', 'atom'],
			['D1', 'light', 'atom'],
		],
		dice: ['spin'],
		move: { type: 'spin', on: 'B2' },
		after: {
			pieces: [
				['A1', 'light', 'atom'],
				['B1', 'light', 'atom'],
				['C1', 'light', 'atom'],
				['D1', 'light', 'atom'],
			],
			force: 3,
			winner: 'light',
			reason: 'atommate',
		},
	},

	// ─── Your two dice ──────────────────────────────────────────────────────
	{
		id: 'twice',
		topic: 'cycle',
		rule: 'Each die does what you like with it: Grown already, your other die can Grow again (or Seed, or Pull).',
		spent: ['grow'],
		endsCycle: true,
		pieces: [['C3', 'light', 'rune']],
		dice: ['water'],
		move: { type: 'grow', on: 'C3' },
		after: { pieces: [['C3', 'light', 'spar']] },
	},
	{
		id: 'orbit',
		topic: 'cycle',
		rule: "With Orbit on (variant C), at each cycle's end the outer ring turns one square clockwise: its twelve squares move on together, each carrying its piece and its element; the four in the centre stay.",
		options: { orbit: 'ring' },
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
			force: 2,
			// Where the turn carries a square across an element's border: A2's Air to A3, B4's Fire to C4, D3's Water to D2, C1's Earth to B1.
			elements: [
				['A3', 'air'],
				['C4', 'fire'],
				['D2', 'water'],
				['B1', 'earth'],
			],
		},
	},

	// ─── Nuke ───────────────────────────────────────────────────────────────
	{
		id: 'nuke-tier',
		topic: 'nuke',
		rule: 'Both dice, a pair of its element (a Wild may stand in for either), Nuke any piece of yours: it is gone, for Force by its tier. A Rune 0, a Spar 1, a Core 2.',
		pieces: [['C3', 'light', 'core']],
		dice: ['water', 'wild'],
		move: { type: 'nuke', on: 'C3' },
		after: { pieces: [], force: 2 },
	},
	{
		id: 'nuke-atom',
		topic: 'nuke',
		rule: 'An Atom gives 2 too, and breaks a step off your side of the Force track for good: you now win a step sooner (never below 4).',
		pieces: [['C3', 'light', 'atom']],
		dice: ['water', 'water'],
		move: { type: 'nuke', on: 'C3' },
		after: { pieces: [], force: 2, broken: 1 },
	},
	{
		id: 'nuke-nova',
		topic: 'nuke',
		rule: 'It goes nova as it goes: your pieces on the eight squares around rise a tier, theirs drop one. What it drops gives no Force.',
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
				['B2', 'light', 'spar'],
			],
			force: 1,
		},
	},

	// ─── Pull ───────────────────────────────────────────────────────────────
	{
		id: 'pull',
		topic: 'pull',
		rule: "Instead of using a die on the board, Pull: the Force moves toward you by your pieces on the die's element (here 2), whatever their tiers, 4 at most.",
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
		id: 'pull-wild',
		topic: 'pull',
		rule: 'A Wild Pulls by your best element, here Water: 3. With no pieces at all it still Pulls 1.',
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
			force: 3,
		},
	},
	{
		id: 'pull-spin',
		topic: 'pull',
		rule: 'A Spin Pulls a flat 1, whatever the board.',
		pieces: [['C2', 'dark', 'core']],
		dice: ['spin'],
		move: { type: 'pull' },
		after: { pieces: [['C2', 'dark', 'core']], force: 1 },
	},
	{
		id: 'atoms-pull',
		topic: 'pull',
		rule: 'Atoms pull: a lifting ray that reaches your own Atom, which can\'t rise, pulls the Force 1 toward you as it passes through, once for each Atom.',
		pieces: [
			['B3', 'light', 'spar'],
			['A3', 'light', 'atom'],
			['C3', 'light', 'atom'],
		],
		dice: ['fire'],
		move: { type: 'grow', on: 'B3' },
		after: {
			pieces: [
				['B3', 'light', 'core'],
				['A3', 'light', 'atom'],
				['C3', 'light', 'atom'],
			],
			force: 2,
		},
	},
	{
		id: 'pull-piece',
		topic: 'pull',
		rule: 'Played with Pulls that spend a piece (variant I), a Pull takes your piece off the board, and the Force moves by its tier: a Rune 1, a Spar 2, a Core 3. An Atom can’t be Pulled, and there are no Nukes.',
		options: { pull: 'piece' },
		pieces: [
			['B3', 'light', 'core'],
			['A4', 'light', 'spar'],
			['A3', 'dark', 'rune'],
		],
		dice: ['fire'],
		move: { type: 'pull', on: 'B3' },
		after: {
			pieces: [
				['A4', 'light', 'spar'],
				['A3', 'dark', 'rune'],
			],
			force: 3,
		},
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
			['C3', 'light', 'rune'],
			['D3', 'light', 'rune'],
		],
		dice: ['water'],
		move: { type: 'seed', on: 'D4' },
		after: {
			pieces: [
				['A4', 'light', 'atom'],
				['B4', 'light', 'atom'],
				['C4', 'light', 'atom'],
				['D4', 'light', 'atom'],
				['C3', 'light', 'rune'],
				['D3', 'light', 'rune'],
			],
			winner: 'light',
			reason: 'atommate',
		},
	},
];
