import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { cellAt, dieById, draws, emit, faceName, forceSign } from './core';
import { DieUse, WaveRay } from './events';
import { Action, Cell, Die, Element, ELEMENTS, Ending, Face, isElement, Position, State, Tier } from './types';

/**
 * Rules draft v3.20: the moves with dice, their waves, the Pull and the
 * board's helpers. (`rules.ts` runs the cycle around them.)
 *
 * - The faces: Fire, Water, Earth, Air, Wild and Spin. An element die plays
 *   only on its element's squares, a Wild anywhere. One die Seeds an empty
 *   square (`seedOf`) or Grows your own piece; a pair of a piece's element
 *   Nukes it; any die can Pull instead. No die targets their pieces.
 * - A Spin die plays on any of your pieces: its quadrant turns a quarter
 *   turn clockwise, each square with its piece and element, and then your
 *   piece acts from where it lands, by its tier, without rising. A Spin with
 *   a second Spin or a Wild turns it a half turn. A Spin never Nukes.
 * - A Pull moves the Force toward you by your pieces on the die's element;
 *   a Wild counts your best element (1 at the least), and a Spin Pulls 1.
 * - A Grow lifts your piece a tier (an Atom stays one) and sends rays by the
 *   tier it Grew from, the tier ladder: a Rune + rays; a Spar and a Core +
 *   and × rays; an Atom + and × rays that warp.
 * - A ray reaches the square beside its source. Your Cores and Atoms conduct
 *   it: it passes through them to the next square, and a + ray lifts the
 *   Core to an Atom as it passes (with `conduct: 'pass'`, the Core stays).
 *   + rays lift your pieces a tier (a lifting ray at your Atom pulls the
 *   Force 1); × rays drop theirs a tier, any tier (a Rune is Void). A wave changes each piece at most once,
 *   and pieces it changes never wave in turn.
 * - Warp: only an Atom's rays pass through the board's edges, coming back in
 *   at the other side; and only your Atoms count across an edge for a Seed.
 * - A Nuke goes nova from its piece (all eight squares around, yours rising
 *   and theirs dropping), which is then gone, for Force by its tier; an
 *   Atom's nova warps, and an Atom Nuke breaks a step off your side of the
 *   Force track.
 * - The Force wins at once at your Force target (Forcebreak), and so do
 *   four of a side's Atoms in a line (Atommate). Otherwise the most Atoms
 *   wins after the last cycle.
 */

/** An action that uses dice on the board. */
export type DiceAction = Extract<Action, { type: 'seed' | 'grow' | 'nuke' | 'spin' }>;

/** The eight directions: the four beside first (+ rays), then the four diagonals (× rays). */
const DIRECTIONS: ReadonlyArray<{ row: number; col: number }> = [
	{ row: -1, col: 0 },
	{ row: 0, col: 1 },
	{ row: 1, col: 0 },
	{ row: 0, col: -1 },
	{ row: -1, col: -1 },
	{ row: -1, col: 1 },
	{ row: 1, col: 1 },
	{ row: 1, col: -1 },
];

/** The tier a Grow lifts a piece to: Rune → Spar → Core → Atom. None above an Atom. */
export function tierUp(tier: Tier): Tier | null {
	if (tier === 'rune') return 'spar';
	if (tier === 'spar') return 'core';
	return tier === 'core' ? 'atom' : null;
}

/** The tier a Hack knocks a piece down to: Atom → Core → Spar → Rune. A Rune has none, so it is Void. */
export function tierDown(tier: Tier): Tier | null {
	if (tier === 'atom') return 'core';
	if (tier === 'core') return 'spar';
	return tier === 'spar' ? 'rune' : null;
}

export const isEmptySquare = (cell: Cell): boolean => !cell.piece;

/** Whether `cell` holds `side`'s Atom. */
export const hasAtomOf = (cell: Cell, side: PlayerSide): boolean => cell.piece?.tier === 'atom' && cell.piece.owner === side;

/** The ten lines of four on the board: four rows, four columns and the two long diagonals. */
export const LINES: ReadonlyArray<ReadonlyArray<Position>> = [
	...[0, 1, 2, 3].map(row => [0, 1, 2, 3].map(col => ({ row, col }))),
	...[0, 1, 2, 3].map(col => [0, 1, 2, 3].map(row => ({ row, col }))),
	[0, 1, 2, 3].map(i => ({ row: i, col: i })),
	[0, 1, 2, 3].map(i => ({ row: i, col: 3 - i })),
];

/** A line of four of `side`'s Atoms, if they have one (Atommate). */
export function atommateOf(state: State, side: PlayerSide): Position[] | null {
	const line = LINES.find(l => l.every(p => hasAtomOf(state.board[p.row][p.col], side)));
	return line ? line.map(p => ({ ...p })) : null;
}

/** Each side's pieces on the board, by tier. */
export function pieceCount(state: State): Record<PlayerSide, Record<Tier, number>> {
	const count = { light: { rune: 0, spar: 0, core: 0, atom: 0 }, dark: { rune: 0, spar: 0, core: 0, atom: 0 } };
	for (const cell of state.board.flat()) if (cell.piece) count[cell.piece.owner][cell.piece.tier]++;
	return count;
}

/** Atoms each side owns on the board. */
export function atomCount(state: State): Record<PlayerSide, number> {
	const count = pieceCount(state);
	return { light: count.light.atom, dark: count.dark.atom };
}

/** Whether a die showing `face` may be used on `cell`: a Wild, or the square's own element. */
export const matchesSquare = (face: Face, cell: Cell): boolean => face === 'wild' || face === cell.element;

/** Every use of a die showing `face` on `cell`'s piece for `player`: a Grow of their own piece on its element (a Wild on any). No die targets their pieces. */
export function dieUses(player: PlayerSide, face: Face, cell: Cell): DieUse[] {
	return cell.piece?.owner === player && matchesSquare(face, cell) ? ['grow'] : [];
}

/** Whether `player` could Nuke the piece on `cell`: any piece of theirs. */
export const nukeable = (state: Pick<State, 'options'>, player: PlayerSide, cell: Cell): boolean =>
	!pullsPieces(state) && cell.piece?.owner === player && (state.options.nuke !== 'atom' || cell.piece.tier === 'atom');

/** The Force a Pull that spends a piece gives (`pull: piece`): a Rune 1, a Spar 2, a Core 3. An Atom can't be Pulled. */
export const PIECE_PULL: Record<Tier, number> = { rune: 1, spar: 2, core: 3, atom: 0 };

/** Whether a Pull spends a piece in these rules (`pull: piece`): then Pulls alone move the Force (no Nukes, no Atoms pulling). */
export const pullsPieces = (state: Pick<State, 'options'>): boolean => state.options.pull === 'piece';

/**
 * Whether a die showing `face` can Pull `player`'s piece on `cell` off the
 * board (`pull: piece`): their own Rune, Spar or Core, on the die's element
 * (a Wild or a Spin, any square).
 */
export const piecePullable = (player: PlayerSide, face: Face, cell: Cell): boolean =>
	cell.piece?.owner === player && cell.piece.tier !== 'atom' && (face === 'spin' || matchesSquare(face, cell));

/** Whether two dice showing `a` and `b` Nuke a piece on `cell`: a pair of its element (two of it, it and a Wild, or two Wilds). */
export const nukeFits = (a: Face, b: Face, cell: Cell): boolean => pairFits(pairOf(a, b), cell);

/** One step from `p` in `direction`: through the edge to the other side when it may `warp`, otherwise null off the board. */
function stepFrom(p: Position, direction: { row: number; col: number }, warp: boolean): Position | null {
	const next = { row: p.row + direction.row, col: p.col + direction.col };
	if (!warp) return inBounds(next) ? next : null;
	return { row: (next.row + 4) % 4, col: (next.col + 4) % 4 };
}

/**
 * The squares around `position` that `player`'s pieces count from for a
 * Seed: the eight beside it on the board, and across an edge (warping) the
 * squares that hold `player`'s Atom.
 */
export function aroundOf(state: Pick<State, 'board'>, player: PlayerSide, position: Position): Position[] {
	return DIRECTIONS.flatMap(d => {
		const inside = stepFrom(position, d, false);
		if (inside) return [inside];
		const across = stepFrom(position, d, true)!;
		return hasAtomOf(state.board[across.row][across.col], player) ? [across] : [];
	});
}

/** The tier a Seed drawing on `allies` pieces makes: none or one, a Rune; two, a Spar; three, a Core; four or more, an Atom. */
export function seedTier(allies: number): Tier {
	if (allies >= 4) return 'atom';
	if (allies === 3) return 'core';
	return allies === 2 ? 'spar' : 'rune';
}

/** What a Seed by `player` on `position` would make: its tier, and the allies it draws on, `player`'s pieces of any tier and element on the eight squares around, and their Atoms across an edge (`aroundOf`). */
export function seedOf(state: State, player: PlayerSide, position: Position): { tier: Tier; allies: Position[] } {
	const allies = aroundOf(state, player, position).filter(p => state.board[p.row][p.col].piece?.owner === player);
	return { tier: seedTier(allies.length), allies };
}

/** The outer ring, clockwise as either side sees it: A1 A2 A3 A4 B4 C4 D4 D3 D2 D1 C1 B1 (rows as the board is stored, Dark's side first). */
export const RING: Position[] = [
	{ row: 3, col: 0 }, { row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 },
	{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 3 }, { row: 1, col: 3 },
	{ row: 2, col: 3 }, { row: 3, col: 3 }, { row: 3, col: 2 }, { row: 3, col: 1 },
];

/** The four quadrants, each its four squares clockwise from its top left (as the board is stored; clockwise as either side sees it). */
export const QUADRANTS: Position[][] = [
	[0, 0],
	[0, 2],
	[2, 0],
	[2, 2],
].map(([r, c]) => [
	{ row: r, col: c },
	{ row: r, col: c + 1 },
	{ row: r + 1, col: c + 1 },
	{ row: r + 1, col: c },
]);

/** The quadrant holding `position`: its four squares, clockwise from its top left. */
export const quadrantOf = (position: Position): Position[] => QUADRANTS[(position.row >> 1) * 2 + (position.col >> 1)];

/** Where each piece goes when its quadrant turns `turns` quarter turns clockwise. */
export function spinMoves(state: Pick<State, 'board'>, squares: Position[], turns: number): { from: Position; to: Position }[] {
	return squares.flatMap((from, i) => (state.board[from.row][from.col].piece ? [{ from: { ...from }, to: { ...squares[(i + turns) % 4] } }] : []));
}

/** Whether two dice make a double Spin: a Spin with a second Spin or a Wild. */
export const spinPair = (a: Face, b: Face): boolean => (a === 'spin' && (b === 'spin' || b === 'wild')) || (b === 'spin' && a === 'wild');

/** Where each piece on the ring goes when it turns (Orbit): one square on, clockwise. */
export function orbitMoves(state: State): { from: Position; to: Position }[] {
	return RING.flatMap((from, i) => (state.board[from.row][from.col].piece ? [{ from: { ...from }, to: { ...RING[(i + 1) % RING.length] } }] : []));
}

/** The lowest the broken steps take a side's Force target. */
export const NUKE_STEP_FLOOR = 4;

/** Where `side` wins by Forcebreak: `forceTarget`, less the steps their Atom Nukes broke, never below 4 (or the target, if lower). */
export function forceTargetOf(state: Pick<State, 'options' | 'broken'>, side: PlayerSide): number {
	const target = state.options.forceTarget;
	return Math.max(Math.min(NUKE_STEP_FLOOR, target), target - (state.broken?.[side] ?? 0));
}

/** The Force a Nuke gives for each tier: a Rune 0, a Spar 1, a Core 2, an Atom 2 (and a broken step). Its nova goes out whatever the tier. */
const NUKE_FORCE: Record<Tier, number> = { rune: 0, spar: 1, core: 2, atom: 2 };

/** The Force a Nuke on `position` gives: its piece's tier's (`NUKE_FORCE`); 0 on an empty square. */
export function nukeForceOf(state: State, position: Position): number {
	const piece = state.board[position.row][position.col].piece;
	return piece ? NUKE_FORCE[piece.tier] : 0;
}

/**
 * What a pair of dice fits: an element (two of it, or it and a Wild), `any`
 * (two Wilds), or null (no pair).
 */
export function pairOf(a: Face, b: Face): Element | 'any' | null {
	if (a === 'wild' && b === 'wild') return 'any';
	if (isElement(a) && (b === a || b === 'wild')) return a;
	if (isElement(b) && a === 'wild') return b;
	return null;
}

/** Whether a pair that fits `pair` can be used on `cell` (its square's element, or any square for two Wilds). */
export const pairFits = (pair: Element | 'any' | null, cell: Cell): boolean => pair !== null && (pair === 'any' || cell.element === pair);

/**
 * Every board action `player` could take with `dice`: each die's Seeds,
 * Grows and Spins, and with `pairs` the doubles of any two of them (a Nuke,
 * a double Spin). Pulls are added by `playsFor`.
 */
export function diceActions(state: State, player: PlayerSide, dice: Die[], pairs = dice.length === 2): DiceAction[] {
	const out: DiceAction[] = [];
	const cells = state.board.flat();
	// A Spin plays on any of your pieces, whatever its square.
	const mine = cells.filter(c => c.piece?.owner === player).map(c => c.position);
	for (const die of dice) {
		for (const cell of cells) {
			if (isEmptySquare(cell) && matchesSquare(die.face, cell)) out.push({ type: 'seed', dieId: die.id, target: cell.position });
		}
		for (const cell of cells) {
			for (const use of dieUses(player, die.face, cell)) out.push({ type: use, dieId: die.id, target: cell.position });
		}
		if (die.face === 'spin') for (const p of mine) out.push({ type: 'spin', dieIds: [die.id], target: { ...p } });
	}
	if (!pairs) return out;
	for (let i = 0; i < dice.length; i++) {
		for (let j = i + 1; j < dice.length; j++) {
			const [a, b] = [dice[i], dice[j]];
			const dieIds: [number, number] = [a.id, b.id];
			for (const cell of cells) {
				if (nukeable(state, player, cell) && nukeFits(a.face, b.face, cell)) out.push({ type: 'nuke', dieIds, target: cell.position });
			}
			// The Spin first, so a double Spin names its Spin die first.
			const spinIds: [number, number] = a.face === 'spin' ? dieIds : [b.id, a.id];
			if (spinPair(a.face, b.face)) for (const p of mine) out.push({ type: 'spin', dieIds: spinIds, target: { ...p } });
		}
	}
	return out;
}

/** Why an action is illegal for `player` with `held` (the dice they may play now; with `pairs`, two at once), or null when it is legal. */
export function validateDiceAction(state: State, player: PlayerSide, held: Die[], action: Action, pairs = held.length === 2): string | null {
	const own = (id: number) => held.find(d => d.id === id);
	switch (action.type) {
		case 'seed': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'Seed an empty square.';
			return matchesSquare(die.face, cell) ? null : `A ${faceName(die.face)} die can only Seed ${faceName(die.face)} squares.`;
		}
		case 'grow': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell) return 'There is no such square.';
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only be used on ${faceName(die.face)} squares.`;
			if (!cell.piece) return 'Seed an empty square; Grow one of your own pieces.';
			return cell.piece.owner === player ? null : 'Grow one of your own pieces.';
		}
		case 'spin': {
			const ids: number[] = Array.isArray(action.dieIds) ? action.dieIds : [];
			const dice = ids.map(own);
			if (!ids.length || ids.length > 2 || dice.some(d => !d) || new Set(ids).size !== ids.length) return 'You do not hold that die.';
			if (ids.length === 1 && dice[0]!.face !== 'spin') return 'Only a Spin die Spins.';
			if (ids.length === 2 && !pairs) return 'A double Spin takes two dice at once: only with your first die of the cycle.';
			if (ids.length === 2 && !spinPair(dice[0]!.face, dice[1]!.face)) return 'A double Spin takes a Spin and a second Spin or a Wild.';
			const cell = cellAt(state, action.target);
			if (!cell) return 'There is no such square.';
			return cell.piece?.owner === player ? null : 'Spin one of your own pieces.';
		}
		case 'nuke': {
			const ids: number[] = Array.isArray(action.dieIds) ? action.dieIds : [];
			const [a, b] = ids.map(own);
			if (ids.length !== 2 || !a || !b || a.id === b.id) return 'A Nuke takes both of your dice.';
			if (!pairs) return 'A Nuke takes two dice at once: only with your first die of the cycle.';
			const cell = cellAt(state, action.target);
			if (pullsPieces(state)) return 'There are no Nukes when a Pull spends a piece.';
			if (!cell || cell.piece?.owner !== player) return 'Nuke one of your own pieces.';
			if (!nukeable(state, player, cell)) return 'Only an Atom can be Nuked.';
			if (nukeFits(a.face, b.face, cell)) return null;
			const pair = pairOf(a.face, b.face);
			return pair ? `That piece is not on a ${faceName(pair as Element)} square.` : "A Nuke needs a pair: two of the piece's element, one with a Wild, or two Wilds.";
		}
		default:
			return 'That is not a move in these rules.';
	}
}

/** Applies a validated action for `player`, emitting its events. */
export function resolveDiceAction(s: State, player: PlayerSide, action: DiceAction): void {
	const position = { ...action.target };
	const cell = cellAt(s, action.target)!;
	switch (action.type) {
		case 'spin': {
			// The quadrant turns, squares and pieces together; then your piece acts from where it lands,
			// by its tier, without rising: a Rune + rays, anything higher + and × rays; an Atom's warp.
			const squares = quadrantOf(position);
			const turns = action.dieIds.length === 2 ? 2 : 1;
			const dice = action.dieIds.map(id => dieById(s, id));
			const tier = cell.piece!.tier;
			const to = { ...squares[(squares.findIndex(p => p.row === position.row && p.col === position.col) + turns) % 4] };
			emit(s, 'Quadrant Spun', {
				player,
				dieIds: dice.map(d => d.id),
				faces: dice.map(d => d.face),
				squares: squares.map(p => ({ ...p })),
				turns,
				moves: spinMoves(s, squares, turns),
				position,
				to,
				tier,
			});
			fireWave(s, player, to, tier, tier === 'rune' ? 'plus' : 'all');
			return;
		}
		case 'seed': {
			// The new piece takes its tier from the allies around it. It draws energy in: no rays, no Force, and the pieces around stay as they are.
			const die = dieById(s, action.dieId);
			const { tier, allies } = seedOf(s, player, position);
			emit(s, 'Piece Seeded', {
				player,
				dieId: die.id,
				element: isElement(die.face) ? die.face : cell.element,
				position,
				tier,
				allies: allies.map(p => ({ ...p })),
				...(die.face === 'wild' ? { wild: true } : {}),
			});
			return;
		}
		case 'grow': {
			// Your piece rises a tier (an Atom stays one), then sends rays by the tier it Grew from:
			// a Rune + rays, anything higher + and × rays; an Atom's warp.
			const die = dieById(s, action.dieId);
			const tier = cell.piece!.tier;
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'grow', tier });
			if (tier !== 'atom') emit(s, 'Piece Grown', { player, position, to: tierUp(tier) as Exclude<Tier, 'rune'>, cause: 'direct' });
			fireWave(s, player, position, tier, tier === 'rune' ? 'plus' : 'all');
			return;
		}
		case 'nuke': {
			// Everything reads the board as it stands before the Nuke: its Force, and where its nova reaches.
			const dice = action.dieIds.map(id => dieById(s, id));
			const { tier } = cell.piece!;
			const force = nukeForceOf(s, position);
			const blast = traceWave(s, player, position, tier, 'nova');
			emit(s, 'Atom Nuked', {
				player,
				dieIds: dice.map(d => d.id),
				faces: dice.map(d => d.face),
				element: cell.element,
				position,
				force,
				...(tier !== 'atom' ? { tier } : {}),
			});
			// Its nova goes out as the piece goes: what it drops moves no Force (the Nuke's own Force is all it gives).
			emit(s, 'Wave Fired', { player, position, rays: blast.rays, tier, blast: true, nova: true });
			applyHits(s, player, blast.hits);
			pullAtoms(s, player, position, blast.pulls);
			moveForce(s, player, force, position, 'nuke');
			// The broken step: an Atom Nuke breaks a step off your side of the track, down to 4 at the least
			// (none when its Force has already won: the Force stands on that step).
			const won = s.force * forceSign(player) >= forceTargetOf(s, player);
			if (tier === 'atom' && !won && forceTargetOf(s, player) > NUKE_STEP_FLOOR) {
				emit(s, 'Force Step Broken', { player, target: forceTargetOf(s, player) - 1 });
			}
			return;
		}
	}
}

/** What a wave sends: + rays only (`plus`, a Rune's), + and × rays (`all`), or a Nuke's nova on all eight squares, lifting yours and dropping theirs (`nova`). */
type WaveKind = 'plus' | 'all' | 'nova';

/** Sends a wave of `kind` from `source` for `player`, from a piece of `tier` (see `traceWave`). */
function fireWave(s: State, player: PlayerSide, source: Position, tier: Tier, kind: WaveKind): void {
	const { rays, hits, pulls } = traceWave(s, player, source, tier, kind);
	emit(s, 'Wave Fired', { player, position: { ...source }, rays, tier });
	applyHits(s, player, hits);
	pullAtoms(s, player, source, pulls);
}

/** Each of `player`'s Atoms the wave reached pulls the Force 1, together. */
function pullAtoms(s: State, player: PlayerSide, source: Position, pulls: Position[]): void {
	if (!pulls.length) return;
	for (const p of pulls) emit(s, 'Atom Pulled', { player, position: { ...p }, from: { ...source } });
	moveForce(s, player, pulls.length, source, 'pull');
}

/** What a wave changes, in turn: your pieces rise a tier, theirs drop one (a Rune is Void). A Hack moves no Force. */
function applyHits(s: State, player: PlayerSide, hits: { cell: Cell; use: 'grow' | 'hack' }[]): void {
	for (const { cell, use } of hits) {
		const position = { ...cell.position };
		const { owner, tier } = cell.piece!;
		if (use === 'grow') emit(s, 'Piece Grown', { player, position, to: tierUp(tier) as Exclude<Tier, 'rune'>, cause: 'wave' });
		else emit(s, 'Piece Hacked', { player, owner, position, from: tier, to: tierDown(tier) as Exclude<Tier, 'atom'> | null, cause: 'wave' });
	}
}

/**
 * A wave's rays and what they would change, read from the board as it stands
 * before any effect, so applying the effects in turn is the same as applying
 * them at once: pieces a wave changes never wave in turn. `tier` is the
 * source's tier before the move: an Atom's rays warp through the board's
 * edges.
 *
 * Each ray reaches the square beside its source. Your Cores and Atoms there
 * conduct it on to the next square, and the next, until it meets anything
 * else (or the edge, or its own source again). A + ray lifts your Rune or
 * Spar a tier, and your Core as it passes (unless `conduct: 'pass'`); at your
 * Atom it pulls the Force 1. A × ray drops their piece a tier. Their pieces
 * never conduct. A nova (a Nuke's) reaches the eight squares around and is
 * not conducted: yours there rise (your Atoms pull) and theirs drop. A wave
 * changes each piece at most once, and each Atom pulls at most once.
 */
function traceWave(s: State, player: PlayerSide, source: Position, tier: Tier, kind: WaveKind) {
	const rays: WaveRay[] = [];
	const hits: { cell: Cell; use: 'grow' | 'hack' }[] = [];
	const pulls: Position[] = [];
	const warp = tier === 'atom';
	const nova = kind === 'nova';
	const riseThrough = s.options.conduct === 'rise';
	const changed = new Set<Cell>();
	const pulled = new Set<Cell>();
	const hit = (cell: Cell, use: 'grow' | 'hack') => {
		changed.add(cell);
		hits.push({ cell, use });
	};
	const pull = (cell: Cell) => {
		// With `atomPull: off`, or when Pulls spend pieces, the ray passes your Atom by.
		if (s.options.atomPull === 'off' || pullsPieces(s) || pulled.has(cell)) return;
		pulled.add(cell);
		pulls.push({ ...cell.position });
	};
	for (const direction of DIRECTIONS) {
		const orthogonal = direction.row === 0 || direction.col === 0;
		if (!orthogonal && kind === 'plus') continue;
		// A + ray (or a nova's) lifts yours; a × ray (or a nova's) drops theirs.
		const lifts = nova || orthogonal;
		const drops = nova || !orthogonal;
		const path: Position[] = [];
		let end: WaveRay['end'] = 'edge';
		let at: Position = source;
		for (;;) {
			const p = stepFrom(at, direction, warp);
			if (!p) break;
			path.push(p);
			const cell = s.board[p.row][p.col];
			const target = cell.piece;
			if (!target) {
				end = 'empty';
				break;
			}
			// Round the board and back to its source: the ray ends there.
			if (p.row === source.row && p.col === source.col) {
				end = 'unaffected';
				break;
			}
			const mine = target.owner === player;
			const conducts = !nova && mine && (target.tier === 'core' || target.tier === 'atom');
			if (conducts) {
				// Your Core or Atom passes the ray on: a + ray pulls at your Atom, and lifts your Core (not with `conduct: 'pass'`).
				if (lifts && target.tier === 'atom') pull(cell);
				if (lifts && target.tier === 'core' && riseThrough && !changed.has(cell)) hit(cell, 'grow');
				at = p;
				continue;
			}
			if (changed.has(cell)) end = 'unaffected';
			else if (mine && lifts && target.tier !== 'atom') {
				hit(cell, 'grow');
				end = 'effect';
			} else if (mine && lifts) {
				// A nova at your Atom: it pulls the Force.
				pull(cell);
				end = 'unaffected';
			} else if (!mine && drops) {
				hit(cell, 'hack');
				end = 'effect';
			}
			// Their Atom stops a ray that can't drop it.
			else end = !mine && target.tier === 'atom' ? 'blocked' : 'unaffected';
			break;
		}
		rays.push({ direction: { ...direction }, path, end });
	}
	return { rays, hits, pulls };
}

/** Each element's pieces, by side: what a Pull counts. */
export function territory(state: State): Record<Element, Record<PlayerSide, number>> {
	const out = Object.fromEntries(ELEMENTS.map(e => [e, { light: 0, dark: 0 }])) as Record<Element, Record<PlayerSide, number>>;
	for (const cell of state.board.flat()) if (cell.piece) out[cell.element][cell.piece.owner]++;
	return out;
}

/**
 * What a Pull with one die showing `face` would do for `player`: how far it
 * moves the Force, and the element it counts. An element's die counts their
 * pieces on its squares, whatever their tiers (4 at most: an element has
 * four squares, wherever the board turns them); a Wild counts their best
 * element, and Pulls at least 1; a Spin Pulls a flat 1. Null when an
 * element's die would Pull 0. With `pull: piece`, the most it could Pull:
 * its best piece's tier (null with no piece it can Pull).
 */
export function pullOf(state: State, player: PlayerSide, face: Face): { force: number; element?: Element } | null {
	if (pullsPieces(state)) {
		const best = Math.max(0, ...state.board.flat().map(c => (piecePullable(player, face, c) ? PIECE_PULL[c.piece!.tier] : 0)));
		return best > 0 ? { force: best } : null;
	}
	if (face === 'spin') return { force: 1 };
	const counts = territory(state);
	// What an element Pulls: your pieces on it (`count`), your lead over theirs (`net`), or half yours, rounded up (`half`).
	const them = player === 'light' ? 'dark' : 'light';
	const rule = state.options.pull;
	const of = (e: Element): number =>
		rule === 'net' ? counts[e][player] - counts[e][them] : rule === 'half' ? Math.ceil(counts[e][player] / 2) : counts[e][player];
	if (face === 'wild') {
		const best = ELEMENTS.reduce((top, e) => (of(e) > of(top) ? e : top), ELEMENTS[0]);
		const force = of(best);
		return force > 0 ? { force, element: best } : { force: 1 };
	}
	const force = of(face);
	return force > 0 ? { force, element: face } : null;
}

/**
 * `player` Pulls with `die`: the Force moves toward them by its Pull. With
 * `pull: piece`, their piece on `target` leaves the board, for its tier.
 */
export function pullDie(s: State, player: PlayerSide, die: Die, target?: Position): void {
	if (target && pullsPieces(s)) {
		const { tier } = s.board[target.row][target.col].piece!;
		const force = PIECE_PULL[tier];
		const position = { ...target };
		emit(s, 'Dice Pulled', { player, dieIds: [die.id], faces: [die.face], force, position, tier });
		moveForce(s, player, force, position, 'pull');
		return;
	}
	const pull = pullOf(s, player, die.face);
	const force = pull?.force ?? 0;
	emit(s, 'Dice Pulled', { player, dieIds: [die.id], faces: [die.face], force, ...(pull?.element ? { element: pull.element } : {}) });
	moveForce(s, player, force, undefined, 'pull');
}

/** Moves the Force `steps` toward `player`, held at its ends. */
function moveForce(s: State, player: PlayerSide, steps: number, position: Position | undefined, cause: 'pull' | 'nuke'): void {
	if (steps <= 0) return;
	// The Force stops at the end of the mover's side: its last step, past any broken off.
	const limit = forceTargetOf(s, player);
	const from = s.force;
	const to = player === 'light' ? Math.min(limit, from + steps) : Math.max(-limit, from - steps);
	if (to === from) return;
	emit(s, 'Force Moved', { player, from, to, ...(position ? { position: { ...position } } : {}), cause });
}

/** Why the game ends at the end of this cycle, or null to play on. */
export function endingOf(s: State): Ending | null {
	return s.cycle >= s.options.cycleCap ? 'cycle-cap' : null;
}

/** Who leads the cycle after `s`: the other side (`alternate`), or the side the Force favors (`force`). An even Force alternates. */
export function nextLead(s: State): PlayerSide {
	if (s.options.leadRule === 'force' && s.force !== 0) return s.force > 0 ? 'light' : 'dark';
	return s.lead === 'light' ? 'dark' : 'light';
}

/**
 * The starting Atoms and Runes, drawn from the game's seed from `cursor` on:
 * Light's Atom on a random square and Dark's opposite it through the centre;
 * Light's Rune on a random empty square and Dark's opposite it. Returns how
 * many draws were used: five, two of them spare, so the deal lines up with
 * the drafts' before it.
 */
export function dealSetup(seed: number, cursor: number): { atoms: { position: Position; owner: PlayerSide }[]; runes: { position: Position; owner: PlayerSide }[]; used: number } {
	const [a, , , d] = draws(seed, cursor, 5);
	const square = (index: number): Position => ({ row: Math.floor(index / 4), col: index % 4 });
	// No square is its own mirror on a 4×4 board.
	const atom = Math.floor(a * 16);
	const free = Array.from({ length: 16 }, (_, i) => i).filter(i => i !== atom && i !== 15 - atom);
	const rune = free[Math.floor(d * free.length)];
	return {
		atoms: [
			{ position: square(atom), owner: 'light' },
			{ position: square(15 - atom), owner: 'dark' },
		],
		runes: [
			{ position: square(rune), owner: 'light' },
			{ position: square(15 - rune), owner: 'dark' },
		],
		used: 5,
	};
}
