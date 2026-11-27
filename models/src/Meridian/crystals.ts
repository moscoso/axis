import { PlayerSide } from '../Player/Player';
import { inBounds } from './board';
import { cellAt, dieById, draws, emit, faceName, riftSign } from './core';
import { PulseRay, TargetEffect } from './events';
import { Action, Cell, CrystalEnding, Die, Element, ELEMENTS, Face, isElement, Options, Position, State } from './types';

/**
 * Rules draft v3.5: Crystals and the Rift, on the regions map.
 *
 * - Dice show the four elements and two Wilds. The square a die is used on
 *   decides the action: on an empty square it Inscribes (a matching element
 *   resonates: the Rune enters Charged and pulses; anything else enters
 *   Exhausted silently); on an existing Rune (its square's element, or any Rune
 *   with a Wild) it Activates, Detonates, Strikes or Shatters it.
 * - A pulse sends eight rays. Orthogonal rays charge your Runes, and a Charged
 *   Rune charged again crystallizes into a Crystal you own; diagonal rays
 *   exhaust enemy Runes and shatter Exhausted ones. Rays pass through your own
 *   Crystals (with `conduction`) and stop at anything else.
 * - A pair of dice (same element, or one element and a Wild) Transmutes your
 *   Crystal on that element's square to move the Rift.
 * - Shatters move the Rift: by `shatterRift` from a pulse, by
 *   `directShatterRift` with a die (v3.6: 0, so only a pulse moves it). With
 *   `wildPush`, a Wild die can instead push the Rift toward its user.
 * - With `wildAny` (v3.6), a Wild counts as any element: it resonates wherever
 *   it is Cast, and two Wilds pair for any square (Build or Warp).
 * - With `forge` (v3.6), a die on your own Charged Rune Evolves it: it becomes
 *   your Crystal at once and pulses from there, instead of Detonating.
 * - With `build` (v3.6), a matching pair on an empty square of its element
 *   Builds your Crystal there at once (it uses a Rune) and it pulses.
 * - With `queenPulse` (v3.6), a pulse fired from a Crystal (Build, or a
 *   Rune Evolved by a die) acts on every ray: + and × both charge your Runes
 *   and attack theirs. With `crackCrystals`, an attacking ray (a Rune's ×, or
 *   any ray of a Crystal's pulse) that reaches an enemy Crystal cracks it back
 *   into a Drained Rune of theirs and stops there.
 * - With `ladder` (v3.7), pieces climb a tier ladder: a Rune (Exhausted)
 *   charged becomes a Gem (Charged), a Gem charged becomes an Atom (Crystal).
 *   Attacks knock a piece down a tier (a Rune is destroyed; a die can strike an
 *   enemy Atom too), each moving the Rift `strikeRift` toward the attacker. A
 *   Rune's pulse (with `runePulse`, any Cast pulses) only charges along +; a
 *   Gem's charges along + and attacks along ×; an Atom's does both everywhere.
 * - With `alignmentWin` (v3.7), four of a side's Atoms in a full row, column
 *   or long diagonal win at once ("Alignment"), checked after every action.
 * - With `tiers` (v3.8, on the ladder), every piece pulses alike: + rays
 *   charge your pieces a tier, × rays attack enemy pieces of a lower tier
 *   only (a Rune's × does nothing; a Gem's knocks Runes; an Atom's knocks
 *   Gems and Runes). One die Casts a Rune (it pulses as a Rune) and a pair
 *   Casts a Gem on any empty square (it pulses as a Gem); there is no Build of
 *   Atoms and no Warp. A die on your own Rune or Gem evolves it a tier and it
 *   pulses from there; your Atom is top tier. A die on any enemy piece knocks
 *   it down a tier. Pieces a pulse changes never pulse in turn.
 * - With `castOnElement` (v3.8), a die Casts only on its own element's
 *   squares (a Wild anywhere), and a pair's Gem only on the pair's element's
 *   squares (two Wilds anywhere).
 * - With `passForce` (v3.8), a player with no move at all Passes: every die
 *   they hold is spent, and the Force (the Rift) moves `passForce` a die
 *   toward them.
 * - With `crystalRift` (v3.6, "Connect"), a pulse fired from a Crystal (or,
 *   with `connectRunes`, any pulse): every one of the pulser's own Crystals that a
 *   pulse's rays reach (passing through it, or stopping on it without
 *   conduction) moves the Rift that many steps toward the pulser, after the
 *   pulse's other effects (at most `crystalRiftCap` steps a pulse, when set).
 *   Crystals the pulse itself makes don't count.
 * - The Rift ends the game at once at ±`riftTarget`; otherwise the most
 *   Crystals wins when a supply runs out (or the board fills, or the round cap
 *   is reached, or nobody could ever act again).
 *
 * Internal names keep the v3.5 draft's words; v3.6 renames them for players:
 * Inscribe → Cast, Activate → Charge, Detonate → Burst, Strike → Drain,
 * Shatter → Break, Crystallize → Evolve (by a pulse, or by a die: the
 * 'forge' effect), Transmute → Warp; orthogonal rays are Charges and diagonal
 * rays Spikes; the Rune state 'active' is Charged and 'exhausted' Drained; a
 * pulse reaching your Crystals to move the Rift is a Connect.
 */

/** A v3.5 action that uses dice. */
export type CrystalAction = Extract<Action, { type: 'place' | 'target' | 'transmute' | 'build' | 'push' }>;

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

/** The faces a die can roll to look for any possible use (Wild once is enough). */
const ANY_FACE: Face[] = ['fire', 'water', 'earth', 'air', 'wild'];

/** True in v3.5: the regions map with Crystals and the Rift. */
export const isCrystals = (state: Pick<State, 'options'>): boolean => state.options.map === 'regions' && state.options.crystals;

export const isEmptySquare = (cell: Cell): boolean => !cell.rune && !cell.crystal;

/** The ten lines of four on the board: four rows, four columns and the two long diagonals. */
export const LINES: ReadonlyArray<ReadonlyArray<Position>> = [
	...[0, 1, 2, 3].map(row => [0, 1, 2, 3].map(col => ({ row, col }))),
	...[0, 1, 2, 3].map(col => [0, 1, 2, 3].map(row => ({ row, col }))),
	[0, 1, 2, 3].map(i => ({ row: i, col: i })),
	[0, 1, 2, 3].map(i => ({ row: i, col: 3 - i })),
];

/** v3.7: a line of four of `side`'s Atoms (Crystals), if they have one ("Alignment"). */
export function alignmentOf(state: State, side: PlayerSide): Position[] | null {
	const line = LINES.find(l => l.every(p => state.board[p.row][p.col].crystal === side));
	return line ? line.map(p => ({ ...p })) : null;
}

/** A square's piece tier: 0 empty, 1 a Rune (Exhausted), 2 a Gem (Charged), 3 an Atom (Crystal). */
export const tierOf = (cell: Cell): number => (cell.crystal ? 3 : !cell.rune ? 0 : cell.rune.state === 'active' ? 2 : 1);

/** Crystals each side owns on the board. */
export function crystalCount(state: State): Record<PlayerSide, number> {
	const count = { light: 0, dark: 0 };
	for (const cell of state.board.flat()) if (cell.crystal) count[cell.crystal]++;
	return count;
}

/** Whether a die showing `face` may be used on the Rune on `cell`: a Wild, or the square's own element. */
export const matchesSquare = (face: Face, cell: Cell): boolean => face === 'wild' || face === cell.region;

/** What `player` using a die showing `face` on `cell`'s Rune would do, or null when it can't be used there. */
export function targetEffect(state: State, player: PlayerSide, face: Face, cell: Cell): TargetEffect | null {
	const rune = cell.rune;
	if (!matchesSquare(face, cell)) return null;
	// v3.7: a die knocks an enemy Atom down to a Gem; your own Atom is already top tier.
	if (state.options.ladder && cell.crystal && cell.crystal !== player) return 'crack';
	if (!rune) return null;
	if (rune.owner === player) return rune.state === 'exhausted' ? 'activate' : state.options.forge || state.options.ladder ? 'forge' : 'detonate';
	if (rune.state === 'active') return 'strike';
	return state.options.directShatter ? 'shatter' : null;
}

/** The element a pair of dice Transmutes (two of an element, or an element and a Wild), or null. */
export function pairElement(a: Face, b: Face): Element | null {
	if (isElement(a) && (b === a || b === 'wild')) return a;
	if (isElement(b) && a === 'wild') return b;
	return null;
}

/**
 * What a pair of dice fits: an element (two of it, or it and a Wild), `any`
 * (two Wilds, when `wildAny` makes a Wild any element), or null (no pair).
 */
export function pairOf(state: Pick<State, 'options'>, a: Face, b: Face): Element | 'any' | null {
	if (a === 'wild' && b === 'wild') return state.options.wildAny ? 'any' : null;
	return pairElement(a, b);
}

/** Whether a pair that fits `pair` can be used on `cell` (its square's element, or any square for two Wilds). */
export const pairFits = (pair: Element | 'any' | null, cell: Cell): boolean => pair !== null && (pair === 'any' || cell.region === pair);

/** Whether a die showing `face` resonates when Cast on `cell`: its own element, or (with `wildAny`) a Wild anywhere. */
export const resonatesOn = (state: Pick<State, 'options'>, face: Face, cell: Cell): boolean =>
	face === 'wild' ? state.options.wildAny : face === cell.region;

/** Whether a die showing `face` may Cast on `cell`: anywhere, or (v3.8 `castOnElement`) only on its own element's squares (a Wild anywhere). */
const castFits = (state: Pick<State, 'options'>, face: Face, cell: Cell): boolean => !state.options.castOnElement || matchesSquare(face, cell);

/** Every v3.5 action `player` could take with `dice` (Transmute needs both of their dice). */
export function crystalActions(state: State, player: PlayerSide, dice: Die[]): CrystalAction[] {
	const out: CrystalAction[] = [];
	const cells = state.board.flat();
	for (const die of dice) {
		if (state.supply[player] > 0) {
			for (const cell of cells) {
				if (isEmptySquare(cell) && castFits(state, die.face, cell)) out.push({ type: 'place', dieId: die.id, target: cell.position });
			}
		}
		for (const cell of cells) {
			if (targetEffect(state, player, die.face, cell)) out.push({ type: 'target', dieId: die.id, target: cell.position });
		}
		if (die.face === 'wild' && state.options.wildPush > 0) out.push({ type: 'push', dieId: die.id });
	}
	if (dice.length === 2) {
		const pair = pairOf(state, dice[0].face, dice[1].face);
		const dieIds: [number, number] = [dice[0].id, dice[1].id];
		for (const cell of cells) {
			// v3.8: a pair Casts a Gem on any empty square, and nothing Warps.
			if (state.options.tiers) {
				if (pair && state.options.build && state.supply[player] > 0 && isEmptySquare(cell) && (!state.options.castOnElement || pairFits(pair, cell))) {
					out.push({ type: 'build', dieIds, target: cell.position });
				}
				continue;
			}
			if (!pairFits(pair, cell)) continue;
			if (cell.crystal === player) out.push({ type: 'transmute', dieIds, target: cell.position });
			else if (state.options.build && state.supply[player] > 0 && isEmptySquare(cell)) out.push({ type: 'build', dieIds, target: cell.position });
		}
	}
	return out;
}

/** Why a v3.5 action is illegal for `player` holding `held`, or null when it is legal. */
export function validateCrystalAction(state: State, player: PlayerSide, held: Die[], action: Action): string | null {
	const own = (id: number) => held.find(d => d.id === id);
	switch (action.type) {
		case 'place': {
			if (!own(action.dieId)) return 'You do not hold that die.';
			if (state.supply[player] <= 0) return 'Your supply is empty.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return 'That square is not empty.';
			const face = held.find(d => d.id === action.dieId)!.face;
			if (!castFits(state, face, cell)) return `A ${faceName(face)} die can only Cast on ${faceName(face)} squares.`;
			return action.override ? 'There is no Override in v3.5.' : null;
		}
		case 'target': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			const cell = cellAt(state, action.target);
			if (!cell?.rune && !(state.options.ladder && cell?.crystal && cell.crystal !== player)) {
				if (!cell?.crystal) return 'There is no Rune there.';
				if (state.options.tiers) return 'Your Atom is already the top tier.';
				return state.options.ladder ? 'Your Atom is already top tier: Warp it with a pair.' : 'A single die cannot be used on a Crystal.';
			}
			if (!matchesSquare(die.face, cell)) return `A ${faceName(die.face)} die can only be used on ${faceName(die.face)} squares.`;
			return targetEffect(state, player, die.face, cell) ? null : 'Exhausted enemies can only be shattered by a pulse.';
		}
		case 'transmute': {
			const [a, b] = action.dieIds.map(own);
			if (state.options.tiers) return 'There is no Warp in these rules.';
			if (!a || !b || a.id === b.id) return 'Transmutation needs both of your dice.';
			const pair = pairOf(state, a.face, b.face);
			if (!pair) return state.options.wildAny ? 'Transmutation needs a pair: two of an element, or Wilds.' : 'Transmutation needs two of an element, or an element and a Wild.';
			const cell = cellAt(state, action.target);
			if (cell?.crystal !== player) return 'Transmute one of your own Crystals.';
			return pairFits(pair, cell) ? null : `That Crystal is not on a ${faceName(pair as Element)} square.`;
		}
		case 'build': {
			const [a, b] = action.dieIds.map(own);
			if (!state.options.build) return 'There is no Build in these rules.';
			if (!a || !b || a.id === b.id) return 'Building a Crystal needs both of your dice.';
			const pair = pairOf(state, a.face, b.face);
			if (!pair) return state.options.wildAny ? 'Building needs a pair: two of an element, or Wilds.' : 'Building needs two of an element, or an element and a Wild.';
			if (state.supply[player] <= 0) return 'Your supply is empty.';
			const cell = cellAt(state, action.target);
			if (!cell || !isEmptySquare(cell)) return state.options.tiers ? 'Cast a Gem on an empty square.' : 'Build on an empty square.';
			// v3.8: the pair Casts a Gem, on any empty square (with `castOnElement`, one of its element).
			if (state.options.tiers && !state.options.castOnElement) return null;
			return pairFits(pair, cell) ? null : `That square is not ${faceName(pair as Element)}.`;
		}
		case 'push': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			if (state.options.wildPush <= 0) return 'Wild dice cannot push the Rift in these rules.';
			if (action.element) return 'There are no lanes in v3.5.';
			return die.face === 'wild' ? null : 'Only a Wild die can push the Rift.';
		}
		default:
			return 'That action is not part of v3.5.';
	}
}

/** Applies a validated v3.5 action for `player`, emitting its events. */
export function resolveCrystalAction(s: State, player: PlayerSide, action: CrystalAction): void {
	switch (action.type) {
		case 'place': {
			const die = dieById(s, action.dieId);
			const cell = cellAt(s, action.target)!;
			// v3.8: one die always Casts a Rune; resonance no longer decides the tier.
			const tiers = s.options.tiers;
			const resonant = !tiers && resonatesOn(s, die.face, cell);
			emit(s, 'Rune Placed', {
				player,
				dieId: die.id,
				element: isElement(die.face) ? die.face : cell.region!,
				position: { ...action.target },
				state: resonant ? 'active' : 'exhausted',
				...(tiers ? {} : { resonant }),
				...(die.face === 'wild' ? { wild: true } : {}),
			});
			// A resonant Cast pulses (a Gem's pulse); on the ladder a Rune Cast pulses too, charging only.
			if (resonant || (s.options.ladder && s.options.runePulse)) crystalPulse(s, player, action.target);
			return;
		}
		case 'target': {
			const die = dieById(s, action.dieId);
			const cell = cellAt(s, action.target)!;
			const effect = targetEffect(s, player, die.face, cell)!;
			const owner = (cell.rune?.owner ?? cell.crystal)!;
			const position = { ...action.target };
			const knockRift = s.options.ladder ? s.options.strikeRift : 0;
			emit(s, 'Rune Targeted', { player, dieId: die.id, face: die.face, position, effect });
			if (effect === 'activate') {
				emit(s, 'Rune Charged', { player, position, cause: 'direct' });
				crystalPulse(s, player, position);
			} else if (effect === 'detonate') {
				emit(s, 'Rune Detonated', { player, position });
				crystalPulse(s, player, position);
			} else if (effect === 'forge') {
				emit(s, 'Rune Crystallized', { player, owner: player, position, returned: s.options.crystalReturnsRune, forged: true });
				crystalPulse(s, player, position);
			} else if (effect === 'strike') {
				emit(s, 'Rune Exhausted', { player, owner, position, cause: 'direct' });
				moveRiftBy(s, player, knockRift, position, 'strike');
			} else if (effect === 'crack') {
				emit(s, 'Crystal Cracked', { player, owner, position, to: 'active' });
				moveRiftBy(s, player, knockRift, position, 'strike');
			} else {
				emit(s, 'Rune Shattered', { player, owner, position, cause: 'direct' });
				if (s.options.ladder) moveRiftBy(s, player, knockRift, position, 'strike');
				else moveRiftBy(s, player, s.options.directShatterRift, position, 'shatter');
			}
			return;
		}
		case 'build': {
			const cell = cellAt(s, action.target)!;
			const position = { ...action.target };
			if (s.options.tiers) {
				// v3.8: a pair Casts a Gem, and it pulses as a Gem.
				const [a, b] = action.dieIds.map(id => dieById(s, id));
				const pair = pairOf(s, a.face, b.face);
				emit(s, 'Rune Placed', {
					player,
					dieId: a.id,
					pairDieId: b.id,
					element: pair && pair !== 'any' ? pair : cell.region!,
					position,
					state: 'active',
					...(pair === 'any' ? { wild: true } : {}),
				});
				crystalPulse(s, player, position);
				return;
			}
			emit(s, 'Crystal Built', { player, dieIds: [...action.dieIds], element: cell.region!, position });
			crystalPulse(s, player, position);
			return;
		}
		case 'push': {
			emit(s, 'Rift Pushed', { player, dieId: action.dieId, face: 'wild' });
			moveRiftBy(s, player, s.options.wildPush, undefined, 'push');
			return;
		}
		case 'transmute': {
			const cell = cellAt(s, action.target)!;
			const position = { ...action.target };
			emit(s, 'Crystal Transmuted', { player, dieIds: [...action.dieIds], element: cell.region!, position });
			moveRiftBy(s, player, s.options.transmuteRift, position, 'transmute');
			return;
		}
	}
}

/**
 * Sends a pulse from `source` for `player`: eight rays, each passing through
 * `player`'s Crystals (with conduction) and acting on at most the first square
 * after them. Every ray is read from the board as it stands before any effect,
 * and rays in different directions never share a square, so applying the
 * effects in turn is the same as applying them at once. New Crystals therefore
 * don't conduct the pulse that made them, and charged Runes don't pulse again.
 */
export function crystalPulse(s: State, player: PlayerSide, source: Position): void {
	const rays: PulseRay[] = [];
	/** charge: your Rune; attack: theirs; crack: their Crystal. */
	const hits: { cell: Cell; kind: 'charge' | 'attack' | 'crack'; owner: PlayerSide; charged: boolean }[] = [];
	const here = cellAt(s, source);
	const fromCrystal = here?.crystal === player;
	const ladder = s.options.ladder;
	const tiers = ladder && s.options.tiers;
	// v3.7: the tier that fires decides the pulse: a Rune only charges, along +
	// (v3.8: its × has no lower tier to reach).
	const fromRune = ladder && !fromCrystal && here?.rune?.owner === player && here.rune.state === 'exhausted';
	/** v3.8: the pulser's tier; its × rays only knock pieces of a lower tier. */
	const tier = here ? tierOf(here) : 0;
	const queen = !tiers && (s.options.queenPulse || ladder) && fromCrystal;
	const shape = !ladder ? undefined : fromCrystal ? 'atom' : fromRune ? 'rune' : 'gem';
	/** The pulser's own Crystals the rays reach, for `crystalRift`. */
	let reached = 0;
	for (const direction of DIRECTIONS) {
		const orthogonal = direction.row === 0 || direction.col === 0;
		if (fromRune && !orthogonal) continue;
		const path: Position[] = [];
		let p = { row: source.row + direction.row, col: source.col + direction.col };
		while (inBounds(p) && s.options.conduction && s.board[p.row][p.col].crystal === player) {
			path.push(p);
			p = { row: p.row + direction.row, col: p.col + direction.col };
		}
		if (!inBounds(p)) {
			reached += path.length;
			rays.push({ direction: { ...direction }, path, end: 'edge' });
			continue;
		}
		reached += path.length;
		const cell = s.board[p.row][p.col];
		path.push(p);
		if (cell.crystal === player) reached++;
		// A Rune's + rays charge and its × rays attack; a Crystal's rays do both.
		const charges = queen || orthogonal;
		const attacks = !fromRune && (queen || !orthogonal);
		let end: PulseRay['end'];
		if (cell.crystal) {
			if (cell.crystal !== player && attacks && (s.options.crackCrystals || ladder) && (!tiers || tier > 3)) {
				end = 'effect';
				hits.push({ cell, kind: 'crack', owner: cell.crystal, charged: false });
			} else end = 'blocked';
		} else if (!cell.rune) end = 'empty';
		else if (cell.rune.owner === player ? charges : attacks && (!tiers || tierOf(cell) < tier)) {
			end = 'effect';
			hits.push({ cell, kind: cell.rune.owner === player ? 'charge' : 'attack', owner: cell.rune.owner, charged: cell.rune.state === 'active' });
		} else end = 'unaffected';
		rays.push({ direction: { ...direction }, path, end });
	}
	emit(s, 'Pulse Fired', { player, position: { ...source }, rays, ...(queen ? { queen: true } : {}), ...(shape ? { shape } : {}) });
	for (const hit of hits) {
		const position = { ...hit.cell.position };
		if (hit.kind === 'crack') {
			// v3.7: an Atom knocked down becomes a Gem, and moves the Rift like any knock-down.
			emit(s, 'Crystal Cracked', { player, owner: hit.owner, position, ...(ladder ? { to: 'active' as const } : {}) });
			if (ladder) moveRiftBy(s, player, s.options.strikeRift, position, 'strike');
		} else if (hit.kind === 'charge') {
			if (!hit.charged) emit(s, 'Rune Charged', { player, position, cause: 'pulse' });
			else emit(s, 'Rune Crystallized', { player, owner: hit.owner, position, returned: s.options.crystalReturnsRune });
		} else if (hit.charged) {
			emit(s, 'Rune Exhausted', { player, owner: hit.owner, position, cause: 'pulse' });
			if (ladder) moveRiftBy(s, player, s.options.strikeRift, position, 'strike');
		} else {
			emit(s, 'Rune Shattered', { player, owner: hit.owner, position, cause: 'pulse' });
			if (ladder) moveRiftBy(s, player, s.options.strikeRift, position, 'strike');
			else moveRiftBy(s, player, s.options.shatterRift, position, 'shatter');
		}
	}
	if (reached > 0 && s.options.crystalRift > 0 && (fromCrystal || s.options.connectRunes)) {
		const cap = s.options.crystalRiftCap > 0 ? s.options.crystalRiftCap : Infinity;
		moveRiftBy(s, player, Math.min(cap, reached * s.options.crystalRift), source, 'crystal');
	}
}

/**
 * v3.8: `player` has no move at all and Passes, spending every die in `held`;
 * the Force (the Rift) moves `passForce` a die toward them.
 */
export function passDice(s: State, player: PlayerSide, held: Die[], auto: boolean): void {
	emit(s, 'Dice Passed', { player, dieIds: held.map(d => d.id), faces: held.map(d => d.face), auto });
	moveRiftBy(s, player, held.length * s.options.passForce, undefined, 'pass');
}

/** Moves the Rift `steps` toward `player`, held at the endpoints. */
function moveRiftBy(s: State, player: PlayerSide, steps: number, position: Position | undefined, cause: 'shatter' | 'transmute' | 'push' | 'crystal' | 'strike' | 'pass'): void {
	if (steps <= 0) return;
	const limit = s.options.riftTarget;
	const from = s.rift;
	const to = Math.max(-limit, Math.min(limit, from + steps * riftSign(player)));
	if (to === from) return;
	emit(s, 'Rift Moved', { player, from, to, ...(position ? { position: { ...position } } : {}), cause });
}

/** Whether `side` could ever act again with some roll: any single die (a Wild push included), or a pair on one of their Crystals. */
export function canEverAct(state: State, side: PlayerSide): boolean {
	for (const face of ANY_FACE) {
		if (crystalActions(state, side, [{ id: -1, face, owner: side, used: false }]).length > 0) return true;
	}
	// A pair on one of their Atoms could Warp it (not in v3.8, which has no Warp).
	return !state.options.tiers && state.board.flat().some(c => c.crystal === side && c.region !== null && ELEMENTS.includes(c.region));
}

/** Why the game ends at the end of this round, or null to play on. */
export function crystalEnding(s: State): CrystalEnding | null {
	if (s.supply.light <= 0 || s.supply.dark <= 0) return 'supply';
	if (s.options.fullBoardEnds && s.board.flat().every(c => !isEmptySquare(c))) return 'full-board';
	if (s.options.roundCap > 0 && s.round >= s.options.roundCap) return 'round-cap';
	if (!canEverAct(s, 'light') && !canEverAct(s, 'dark')) return 'deadlock';
	return null;
}

/** Who leads the round after `s`: the side the Rift favors, or (neutral Rift, or the alternate rule) the other side. */
export function nextLead(s: State): PlayerSide {
	if (s.options.leadRule === 'rift' && s.rift !== 0) return s.rift > 0 ? 'light' : 'dark';
	return s.lead === 'light' ? 'dark' : 'light';
}

/**
 * The starting Crystals and round 1's lead, drawn from the game's seed from
 * `cursor` on. Returns how many draws were used.
 */
export function crystalSetup(
	seed: number,
	cursor: number,
	options: Options
): { crystals: { position: Position; owner: PlayerSide }[]; lead: PlayerSide; used: number } {
	const [a, b, c] = draws(seed, cursor, 3);
	const square = (index: number): Position => ({ row: Math.floor(index / 4), col: index % 4 });
	const crystals: { position: Position; owner: PlayerSide }[] = [];
	if (options.startCrystals !== 'none') {
		const first = Math.floor(a * 16);
		// Mirrored: the point opposite through the centre (no square is its own mirror on a 4×4 board).
		const second = options.startCrystals === 'mirrored' ? 15 - first : (first + 1 + Math.floor(b * 15)) % 16;
		crystals.push({ position: square(first), owner: 'light' }, { position: square(second), owner: 'dark' });
	}
	const lead: PlayerSide = options.firstLead === 'random' && c < 0.5 ? 'dark' : 'light';
	return { crystals, lead, used: 3 };
}
