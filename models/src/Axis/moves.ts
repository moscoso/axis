import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { cellAt, dieById, draws, emit, faceName, forceSign } from './core';
import { DieUse, WaveRay } from './events';
import { Action, Cell, Die, Element, ELEMENTS, Ending, Face, isElement, Position, State, Tier } from './types';

/**
 * Rules draft v3.18: the moves with dice, their waves, the Pull and the
 * board's helpers. (`rules.ts` runs the cycle around them.)
 *
 * - A die plays only on its element's squares, a Wild anywhere. One die
 *   Seeds an empty square (`seedOf`) or Grows your own piece; a pair of a
 *   piece's element Nukes it; any die can Pull instead. No die targets their
 *   pieces.
 * - A Grow lifts your piece a tier and acts by the tier it Grew from: a Rune
 *   just rises; a Spar sends its + rays; a Core its + and × rays; an Atom
 *   (which stays one) goes nova. A Wild's Grow drops none of theirs.
 * - A ray reaches only the square beside its source (round the edges, by
 *   `wrap`). + rays lift your pieces a tier (an Atom can't rise: a lifting
 *   ray that reaches your Atom pulls the Force 1 instead); × rays drop
 *   theirs a tier, any tier (a Rune is Void). A nova reaches all eight
 *   squares around, lifting yours and dropping theirs. A wave changes each
 *   piece at most once, and pieces it changes never wave in turn.
 * - A Nuke goes nova from its piece, which is then gone, for Force by its
 *   tier; an Atom's also breaks a step off your side of the Force track.
 * - The Force wins at once at your Force target (Forcebreak), and so do
 *   four of a side's Atoms in a line (Atommate). Otherwise the most Atoms
 *   wins after the last cycle.
 */

/** An action that uses dice on the board. */
export type DiceAction = Extract<Action, { type: 'seed' | 'grow' | 'nuke' }>;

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
export const nukeable = (player: PlayerSide, cell: Cell): boolean => cell.piece?.owner === player;

/** Whether two dice showing `a` and `b` Nuke a piece on `cell`: a pair of its element (two of it, it and a Wild, or two Wilds). */
export const nukeFits = (a: Face, b: Face, cell: Cell): boolean => pairFits(pairOf(a, b), cell);

/** Whether rays wrap round the board's edges: every wave with `wrap: 'all'`, only an Atom's (`atomWave`) with `wrap: 'atoms'`. */
const wraps = (state: Pick<State, 'options'>, atomWave: boolean): boolean => state.options.wrap === 'all' || (state.options.wrap === 'atoms' && atomWave);

/** One step from `p` in `direction`: round to the other edge when `wrap`, otherwise null off the board. */
function stepFrom(p: Position, direction: { row: number; col: number }, wrap: boolean): Position | null {
	const next = { row: p.row + direction.row, col: p.col + direction.col };
	if (!wrap) return inBounds(next) ? next : null;
	return { row: (next.row + 4) % 4, col: (next.col + 4) % 4 };
}

/** The eight squares around `position`, round the edges unless `wrap` is `none` (fewer at an edge then). A Seed counts these. */
export function aroundOf(state: Pick<State, 'options'>, position: Position): Position[] {
	const wrap = state.options.wrap !== 'none';
	return DIRECTIONS.flatMap(d => stepFrom(position, d, wrap) ?? []);
}

/** The tier a Seed drawing on `allies` pieces makes: none or one, a Rune; two, a Spar; three, a Core; four or more, an Atom. */
export function seedTier(allies: number): Tier {
	if (allies >= 4) return 'atom';
	if (allies === 3) return 'core';
	return allies === 2 ? 'spar' : 'rune';
}

/** What a Seed by `player` on `position` would make: its tier, and the allies it draws on, `player`'s pieces of any tier and element on the eight squares around (`aroundOf`). */
export function seedOf(state: State, player: PlayerSide, position: Position): { tier: Tier; allies: Position[] } {
	const allies = aroundOf(state, position).filter(p => state.board[p.row][p.col].piece?.owner === player);
	return { tier: seedTier(allies.length), allies };
}

/** The outer ring, clockwise as either side sees it: A1 A2 A3 A4 B4 C4 D4 D3 D2 D1 C1 B1 (rows as the board is stored, Dark's side first). */
export const RING: Position[] = [
	{ row: 3, col: 0 }, { row: 2, col: 0 }, { row: 1, col: 0 }, { row: 0, col: 0 },
	{ row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 3 }, { row: 1, col: 3 },
	{ row: 2, col: 3 }, { row: 3, col: 3 }, { row: 3, col: 2 }, { row: 3, col: 1 },
];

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

/** The Force a Nuke gives for each tier: a Rune 1, a Spar 2, a Core 3, an Atom 3 (and a broken step). */
const NUKE_FORCE: Record<Tier, number> = { rune: 1, spar: 2, core: 3, atom: 3 };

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

/** Every board action `player` could take with `dice` (a Nuke needs two of them). Pulls are added by `playsFor`. */
export function diceActions(state: State, player: PlayerSide, dice: Die[]): DiceAction[] {
	const out: DiceAction[] = [];
	const cells = state.board.flat();
	for (const die of dice) {
		for (const cell of cells) {
			if (isEmptySquare(cell) && matchesSquare(die.face, cell)) out.push({ type: 'seed', dieId: die.id, target: cell.position });
		}
		for (const cell of cells) {
			for (const use of dieUses(player, die.face, cell)) out.push({ type: use, dieId: die.id, target: cell.position });
		}
	}
	if (dice.length === 2) {
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		for (const cell of cells) {
			if (nukeable(player, cell) && nukeFits(dice[0].face, dice[1].face, cell)) out.push({ type: 'nuke', dieIds, target: cell.position });
		}
	}
	return out;
}

/** Why an action is illegal for `player` holding `held`, or null when it is legal. */
export function validateDiceAction(state: State, player: PlayerSide, held: Die[], action: Action): string | null {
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
		case 'nuke': {
			const ids: number[] = Array.isArray(action.dieIds) ? action.dieIds : [];
			const [a, b] = ids.map(own);
			if (ids.length !== 2 || !a || !b || a.id === b.id) return 'A Nuke takes both of your dice.';
			const cell = cellAt(state, action.target);
			if (!cell || !nukeable(player, cell)) return 'Nuke one of your own pieces.';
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
			// Your piece rises a tier (an Atom stays one), then acts by the tier it Grew from.
			const die = dieById(s, action.dieId);
			const tier = cell.piece!.tier;
			emit(s, 'Die Used', { player, dieId: die.id, face: die.face, position, use: 'grow', tier });
			if (tier !== 'atom') emit(s, 'Piece Grown', { player, position, to: tierUp(tier) as Exclude<Tier, 'rune'>, cause: 'direct' });
			// A Wild's Grow drops none of theirs.
			const gentle = die.face === 'wild';
			if (tier === 'spar') fireWave(s, player, position, 'plus', false);
			else if (tier === 'core') fireWave(s, player, position, gentle ? 'plus' : 'all', false);
			else if (tier === 'atom') fireWave(s, player, position, gentle ? 'nova-mine' : 'nova', true);
			return;
		}
		case 'nuke': {
			// Everything reads the board as it stands before the Nuke: its Force, and where its nova reaches.
			const dice = action.dieIds.map(id => dieById(s, id));
			const { tier } = cell.piece!;
			const force = nukeForceOf(s, position);
			const blast = traceWave(s, player, position, 'nova', wraps(s, tier === 'atom'));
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

/** What a wave sends: + rays only (`plus`), + and × rays (`all`), or a nova on all eight squares, dropping theirs (`nova`) or not (`nova-mine`, a Wild's). */
type WaveKind = 'plus' | 'all' | 'nova' | 'nova-mine';

/**
 * Sends a wave from `source` for `player`, as the tier of the piece there
 * (see `traceWave`). `atomWave`: an Atom's wave, which wraps round the edges
 * even with `wrap: 'atoms'`.
 */
function fireWave(s: State, player: PlayerSide, source: Position, kind: WaveKind, atomWave: boolean): void {
	const { rays, hits, tier, pulls } = traceWave(s, player, source, kind, wraps(s, atomWave));
	emit(s, 'Wave Fired', { player, position: { ...source }, rays, tier, ...(kind === 'nova' || kind === 'nova-mine' ? { nova: true as const } : {}) });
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
 * them at once: pieces a wave changes never wave in turn. Each ray reaches
 * only the square beside its source, round the edges with `wrap`. A + ray
 * lifts your piece a tier; your Atom can't rise, so it pulls the Force
 * instead. A × ray drops their piece a tier. A nova sends all eight rays
 * both ways: yours rise and (unless `nova-mine`) theirs drop.
 */
function traceWave(s: State, player: PlayerSide, source: Position, kind: WaveKind, wrap: boolean) {
	const rays: WaveRay[] = [];
	const hits: { cell: Cell; use: 'grow' | 'hack' }[] = [];
	const pulls: Position[] = [];
	const tier = cellAt(s, source)!.piece!.tier;
	const nova = kind === 'nova' || kind === 'nova-mine';
	for (const direction of DIRECTIONS) {
		const orthogonal = direction.row === 0 || direction.col === 0;
		if (!orthogonal && kind === 'plus') continue;
		const p = stepFrom(source, direction, wrap);
		if (!p) {
			rays.push({ direction: { ...direction }, path: [], end: 'edge' });
			continue;
		}
		const cell = s.board[p.row][p.col];
		const target = cell.piece;
		// A + ray (or a nova's) lifts; a × ray (or a nova's, but a Wild's) drops.
		const lifts = nova || orthogonal;
		const drops = kind === 'nova' || (!nova && !orthogonal);
		let use: 'grow' | 'hack' | null = null;
		if (target?.owner === player) use = lifts && target.tier !== 'atom' ? 'grow' : null;
		else if (target && drops) use = 'hack';
		// A lifting ray that reaches your Atom: it pulls the Force instead.
		if (lifts && target?.owner === player && target.tier === 'atom') pulls.push({ ...p });
		let end: WaveRay['end'];
		if (!target) end = 'empty';
		else if (use) {
			end = 'effect';
			hits.push({ cell, use });
		}
		// An Atom no ray can change stops it.
		else if (target.tier === 'atom') end = 'blocked';
		else end = 'unaffected';
		rays.push({ direction: { ...direction }, path: [p], end });
	}
	return { rays, hits, tier, pulls };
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
 * four squares, wherever Orbit carries them); a Wild Pulls a flat 1 and
 * counts none. Null when an element's die would Pull 0.
 */
export function pullOf(state: State, player: PlayerSide, face: Face): { force: number; element?: Element } | null {
	if (!isElement(face)) return { force: 1 };
	const force = territory(state)[face][player];
	return force > 0 ? { force, element: face } : null;
}

/** `player` Pulls with `die`: the Force moves toward them by its Pull. */
export function pullDie(s: State, player: PlayerSide, die: Die): void {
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
