import { PlayerSide } from '../Player/Player';
import { mulberry32 } from '../Utility/rng';
import { buildBoard, inBounds, inElementLines, openCells, PINWHEEL, randomCruxes } from './board';
import { EffectCause, effectsOf, MeridianEvent, MeridianEventPayload, MeridianEventType } from './events';
import {
	Action,
	Cell,
	DEFAULT_OPTIONS,
	Die,
	EffectKind,
	Element,
	Face,
	FACES,
	isElement,
	Options,
	Position,
	State,
	WinReason,
} from './types';

/** Any action except drafting: what a player does with a die they hold. */
export type InscribeAction = Exclude<Action, { type: 'draft' }>;

const DICE_PER_ROUND = 4;

export const opponent = (p: PlayerSide): PlayerSide => (p === 'light' ? 'dark' : 'light');

/** +1 for Light, −1 for Dark: the direction a side pushes the Rift. */
export const riftSign = (p: PlayerSide): number => (p === 'light' ? 1 : -1);

export const sideName = (p: PlayerSide): string => (p === 'light' ? 'Light' : 'Dark');
export const faceName = (f: Face): string => f.charAt(0).toUpperCase() + f.slice(1);

/** Board coordinate as players read it: columns A–D, rows 1–4. */
export const coordName = (p: Position): string => `${'ABCD'.charAt(p.col)}${p.row + 1}`;

export function draftOrder(state: Pick<State, 'lead' | 'options'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return state.options.draftOrder === 'snake' ? [lead, other, other, lead] : [lead, other, lead, other];
}

/** Inscribing runs opposite to the draft: the lead picks first but inscribes second. */
export function inscribeOrder(state: Pick<State, 'lead'>): PlayerSide[] {
	const lead = state.lead;
	const other = opponent(lead);
	return [other, lead, other, lead];
}

export function createGame(seed: number, options: Partial<Options> = {}): State {
	const opts: Options = { ...DEFAULT_OPTIONS, ...options };
	let cursor = 0;
	let cruxes = PINWHEEL;
	if (opts.layout === 'random') {
		cruxes = randomCruxes(draws(seed, cursor, 6));
		cursor += 6;
	}
	const state: State = {
		board: buildBoard(cruxes),
		cruxes,
		round: 0,
		lead: 'light',
		phase: 'draft',
		dice: [],
		turn: 'light',
		step: 0,
		supply: { light: opts.supply, dark: opts.supply },
		rift: 0,
		cruxDials: { fire: 0, water: 0, earth: 0, air: 0 },
		rngSeed: seed,
		rngCursor: cursor,
		options: opts,
		winner: null,
		winReason: null,
		lastEvents: [],
		lastEffects: [],
		log: [],
	};
	emit(state, 'Game Started', { seed, options: { ...opts }, cruxes: cruxes.map(c => ({ ...c, position: { ...c.position } })) });
	startRound(state, 1, 'light');
	return state;
}

export const cellAt = (state: State, p: Position): Cell | undefined =>
	inBounds(p) ? state.board[p.row][p.col] : undefined;

export const heldDice = (state: State, player: PlayerSide): Die[] =>
	state.dice.filter(d => d.owner === player && !d.used);

export function countRunes(state: State): Record<PlayerSide, { active: number; exhausted: number }> {
	const counts = { light: { active: 0, exhausted: 0 }, dark: { active: 0, exhausted: 0 } };
	for (const cell of openCells(state.board)) {
		if (cell.rune) counts[cell.rune.owner][cell.rune.state]++;
	}
	return counts;
}

/** The side a Crux's dial leans toward, or null while it is neutral. */
export function cruxHolder(state: State, element: Element): PlayerSide | null {
	const dial = state.cruxDials[element];
	return dial > 0 ? 'light' : dial < 0 ? 'dark' : null;
}

export const heldCruxes = (state: State, side: PlayerSide): Element[] =>
	state.cruxes.map(c => c.element).filter(el => cruxHolder(state, el) === side);

/** Points-scoring total: Active Runes + 2 per Crux held + Rift steps on your side. */
export function scoreOf(state: State, side: PlayerSide): number {
	return countRunes(state)[side].active + 2 * heldCruxes(state, side).length + Math.max(0, state.rift * riftSign(side));
}

/** True when `player` may place a die of `element` on any empty square (they hold its Crux). */
const isWild = (state: State, player: PlayerSide, element: Element): boolean =>
	state.options.wildCrux && cruxHolder(state, element) === player;

/** Whether `player` may spend a die showing `face` on the Rift. */
const canPush = (state: State, player: PlayerSide, face: Face): boolean =>
	!isElement(face) && (state.options.riftPush === 'either' || (state.options.riftPush === 'own' && face === player));

/** Whether Aim with `face` may target this Rune. Charging your own Active Rune is an Overflow, which only Rift mode allows. */
function canAim(state: State, player: PlayerSide, face: Face, cell: Cell): boolean {
	const rune = cell.rune;
	if (!rune || rune.owner !== face) return false;
	return !(face === player && rune.state === 'active' && state.options.overflowTo === 'crux');
}

/** Every action available to `state.turn` right now. */
export function legalActions(state: State): Action[] {
	if (state.phase === 'draft') {
		return state.dice.filter(d => d.owner === null).map(d => ({ type: 'draft', dieId: d.id }));
	}
	if (state.phase !== 'inscribe') return [];
	const held = heldDice(state, state.turn);
	const actions = inscriptionsFor(state, state.turn, held);
	if (actions.length === 0 && held.length > 0) return [{ type: 'pass', dieId: held[0].id }];
	return actions;
}

/**
 * Every inscription `player` could make with `dice`. Overrides are only listed
 * for squares the die can't already reach, since they would be wasted otherwise.
 */
export function inscriptionsFor(state: State, player: PlayerSide, dice: Die[]): InscribeAction[] {
	const out: InscribeAction[] = [];
	const open = openCells(state.board);
	const empty = open.filter(c => !c.rune);
	const ownActive = open.filter(c => c.rune?.owner === player && c.rune.state === 'active');
	for (const die of dice) {
		const face = die.face;
		if (isElement(face)) {
			if (state.supply[player] <= 0) continue;
			const wild = isWild(state, player, face);
			for (const cell of empty) {
				if (wild || inElementLines(cell, face)) {
					out.push({ type: 'place', dieId: die.id, target: cell.position });
				} else {
					for (const r of ownActive) {
						out.push({ type: 'place', dieId: die.id, target: cell.position, override: r.position });
					}
				}
			}
		} else {
			for (const cell of open) {
				if (canAim(state, player, face, cell)) out.push({ type: 'aim', dieId: die.id, target: cell.position });
			}
			if (canPush(state, player, face)) out.push({ type: 'push', dieId: die.id });
		}
	}
	if (dice.length === 2 && dice[0].face === dice[1].face && rallyFlips(state, player, dice[0].face) > 0) {
		out.push({ type: 'rally', dieIds: [dice[0].id, dice[1].id] });
	}
	return out;
}

/** How many of `player`'s Exhausted Runes a Rally of `face` would flip (0 for non-element faces). */
export function rallyFlips(state: State, player: PlayerSide, face: Face): number {
	if (!isElement(face)) return 0;
	return openCells(state.board).filter(
		c => c.rune?.owner === player && c.rune.state === 'exhausted' && inElementLines(c, face)
	).length;
}

/** Why `action` is illegal for `state.turn`, or null when it is legal. */
export function validateAction(state: State, action: Action): string | null {
	if (state.phase === 'game-over') return 'The game is over.';
	if (action.type === 'draft') {
		if (state.phase !== 'draft') return 'It is not the draft.';
		const die = state.dice.find(d => d.id === action.dieId);
		return die && die.owner === null ? null : 'That die is not in the pool.';
	}
	if (state.phase !== 'inscribe') return 'It is not time to inscribe.';
	const player = state.turn;
	const held = heldDice(state, player);
	const own = (id: number) => held.find(d => d.id === id);

	switch (action.type) {
		case 'place': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			if (!isElement(die.face)) return 'Only an element die can place a Rune.';
			if (state.supply[player] <= 0) return 'Your supply is empty.';
			const cell = cellAt(state, action.target);
			if (!cell || cell.crux || cell.rune) return 'That square is not empty.';
			if (action.override) {
				const rune = cellAt(state, action.override)?.rune;
				if (!rune || rune.owner !== player || rune.state !== 'active') {
					return 'Override needs one of your Active Runes.';
				}
			} else if (!inElementLines(cell, die.face) && !isWild(state, player, die.face)) {
				return `That square is not in the ${faceName(die.face)} row or column.`;
			}
			return null;
		}
		case 'aim': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			if (isElement(die.face)) return 'Only a Light or Dark die can Aim.';
			const cell = cellAt(state, action.target);
			if (!cell?.rune || cell.rune.owner !== die.face) return `Aim at a ${faceName(die.face)} Rune.`;
			return canAim(state, player, die.face, cell) ? null : 'Aim can only charge your Exhausted Runes.';
		}
		case 'push': {
			const die = own(action.dieId);
			if (!die) return 'You do not hold that die.';
			return canPush(state, player, die.face) ? null : 'That die cannot push the Rift.';
		}
		case 'rally': {
			const [a, b] = action.dieIds.map(own);
			if (!a || !b || a.id === b.id) return 'Rally needs both of your dice.';
			if (a.face !== b.face || !isElement(a.face)) return 'Rally needs two dice of the same element.';
			if (rallyFlips(state, player, a.face) === 0) return 'Rally needs at least one of your Exhausted Runes in its lines.';
			return null;
		}
		case 'pass': {
			if (!own(action.dieId)) return 'You do not hold that die.';
			if (inscriptionsFor(state, player, held).length > 0) return 'You can only skip a die with no legal use.';
			return null;
		}
	}
}

/**
 * Returns the next state. Its `lastEvents` lists everything the action caused,
 * in order, through to the next decision. Throws when the action is illegal
 * (see {@link validateAction}).
 */
export function applyAction(state: State, action: Action): State {
	const error = validateAction(state, action);
	if (error) throw new Error(error);
	const s = cloneState(state);
	const player = s.turn;
	if (action.type === 'draft') {
		draft(s, player, action.dieId);
	} else {
		resolveInscription(s, player, action);
		if (!checkRiftBreak(s, player) && !checkCruxLock(s, player)) {
			s.step++;
			advanceInscribe(s);
		}
	}
	s.lastEffects = effectsOf(s.lastEvents);
	return s;
}

/**
 * The state after `player` uses `die` for `action` right now, ignoring turn
 * order and round flow. For bots weighing a die before drafting it.
 */
export function simulateInscription(state: State, player: PlayerSide, die: Die, action: InscribeAction): State {
	const s = cloneState(state);
	s.dice = s.dice.map(d => (d.id === die.id ? { ...die, owner: player, used: false } : d));
	resolveInscription(s, player, action);
	checkRiftBreak(s, player);
	s.lastEffects = effectsOf(s.lastEvents);
	return s;
}

// ─── Round flow ─────────────────────────────────────────────────────────────

function startRound(s: State, round: number, lead: PlayerSide): void {
	const faces = draws(s.rngSeed, s.rngCursor, DICE_PER_ROUND).map(x => FACES[Math.floor(x * FACES.length)]);
	s.rngCursor += DICE_PER_ROUND;
	s.round = round;
	s.lead = lead;
	s.phase = 'draft';
	s.step = 0;
	s.dice = faces.map((face, id) => ({ id, face, owner: null, used: false }));
	s.turn = draftOrder(s)[0];
	emit(s, 'Round Started', { round, lead });
	emit(s, 'Dice Rolled', { round, faces: [...faces], rngCursor: s.rngCursor });
	log(s, null, `Round ${round}: ${sideName(lead)} leads. Rolled ${faces.map(faceName).join(', ')}.`);
}

function draft(s: State, player: PlayerSide, dieId: number): void {
	const order = draftOrder(s);
	const die = s.dice.find(d => d.id === dieId)!;
	die.owner = player;
	emit(s, 'Die Drafted', { player, dieId, face: die.face, forced: false });
	log(s, player, `${sideName(player)} drafts ${faceName(die.face)}.`);
	s.step++;

	const pool = s.dice.filter(d => d.owner === null);
	if (pool.length === 1) {
		const last = order[s.step];
		pool[0].owner = last;
		s.step++;
		emit(s, 'Die Drafted', { player: last, dieId: pool[0].id, face: pool[0].face, forced: true });
		log(s, last, `${sideName(last)} takes the last die, ${faceName(pool[0].face)}.`);
	}
	if (pool.length <= 1) {
		s.phase = 'inscribe';
		s.step = 0;
		advanceInscribe(s);
	} else {
		s.turn = order[s.step];
	}
}

/** Moves to the next inscription slot, skipping empty slots and dice with no legal use. */
function advanceInscribe(s: State): void {
	const order = inscribeOrder(s);
	while (s.step < order.length) {
		const player = order[s.step];
		const held = heldDice(s, player);
		if (held.length === 0) {
			s.step++;
			continue;
		}
		if (inscriptionsFor(s, player, held).length === 0) {
			resolveInscription(s, player, { type: 'pass', dieId: held[0].id }, true);
			if (checkCruxLock(s, player)) return;
			s.step++;
			continue;
		}
		s.turn = player;
		return;
	}
	endRound(s);
}

function endRound(s: State): void {
	emit(s, 'Round Ended', { round: s.round });
	const full = openCells(s.board).every(c => c.rune !== null);
	const emptySupply = s.supply.light === 0 || s.supply.dark === 0;
	if (full || emptySupply) {
		endByAttrition(s, full ? 'The board is full.' : 'A supply is empty.');
		return;
	}
	startRound(s, s.round + 1, opponent(s.lead));
}

function endByAttrition(s: State, why: string): void {
	const counts = countRunes(s);
	let winner: PlayerSide | 'draw';
	let detail: string;
	let score: Record<PlayerSide, number> | undefined;
	if (s.options.scoring === 'points') {
		score = { light: scoreOf(s, 'light'), dark: scoreOf(s, 'dark') };
		winner = score.light > score.dark ? 'light' : score.dark > score.light ? 'dark' : 'draw';
		detail = `Score: Light ${score.light}, Dark ${score.dark}.`;
	} else {
		const diff = counts.light.active - counts.dark.active;
		winner = diff > 0 ? 'light' : diff < 0 ? 'dark' : s.rift > 0 ? 'light' : s.rift < 0 ? 'dark' : 'draw';
		detail = `Active Runes: Light ${counts.light.active}, Dark ${counts.dark.active}.`;
	}
	endGame(s, winner, 'attrition', score);
	const result = winner === 'draw' ? 'The game is a draw' : `${sideName(winner)} wins by Attrition`;
	log(s, null, `${why} ${detail} ${result}.`);
}

function checkRiftBreak(s: State, player: PlayerSide): boolean {
	if (s.rift * riftSign(player) < s.options.riftTarget) return false;
	endGame(s, player, 'rift-break');
	log(s, player, `The Rift reaches ${s.options.riftTarget} on ${sideName(player)}'s side. ${sideName(player)} wins by Rift Break.`);
	return true;
}

/**
 * Crux Lock is checked right after `actor` acts: if their opponent still holds
 * 3 Cruxes, the opponent wins. So a new hold always gets one answer first.
 */
function checkCruxLock(s: State, actor: PlayerSide): boolean {
	if (!s.options.cruxLock) return false;
	const holder = opponent(actor);
	if (heldCruxes(s, holder).length < 3) return false;
	endGame(s, holder, 'crux-lock');
	log(s, holder, `${sideName(holder)} still holds 3 Cruxes and wins by Crux Lock.`);
	return true;
}

function endGame(s: State, winner: PlayerSide | 'draw', reason: WinReason, score?: Record<PlayerSide, number>): void {
	s.phase = 'game-over';
	s.winner = winner;
	s.winReason = reason;
	const counts = countRunes(s);
	emit(s, 'Game Ended', {
		winner,
		reason,
		rift: s.rift,
		active: { light: counts.light.active, dark: counts.dark.active },
		cruxes: { light: heldCruxes(s, 'light').length, dark: heldCruxes(s, 'dark').length },
		...(score ? { score } : {}),
	});
}

// ─── Effects ────────────────────────────────────────────────────────────────

function resolveInscription(s: State, player: PlayerSide, action: InscribeAction, auto = false): void {
	const who = sideName(player);
	switch (action.type) {
		case 'place': {
			const die = dieById(s, action.dieId);
			die.used = true;
			if (action.override) {
				cellAt(s, action.override)!.rune!.state = 'exhausted';
				emit(s, 'Rune Exhausted', { player, owner: player, position: { ...action.override }, cause: 'override' });
			}
			const state = s.options.runesEnter;
			cellAt(s, action.target)!.rune = { owner: player, state };
			s.supply[player]--;
			emit(s, 'Rune Placed', {
				player,
				dieId: die.id,
				element: die.face as Element,
				position: { ...action.target },
				state,
				...(action.override ? { override: { ...action.override } } : {}),
			});
			const how = action.override ? ` with Override from ${coordName(action.override)}` : '';
			const first = s.lastEvents.length;
			emit(s, 'Pulse Fired', { player, position: { ...action.target } });
			pulse(s, player, action.target);
			log(s, player, `${who} places at ${coordName(action.target)} with ${faceName(die.face)}${how}.${summarize(s, first)}`);
			return;
		}
		case 'aim': {
			const die = dieById(s, action.dieId);
			die.used = true;
			const cell = cellAt(s, action.target)!;
			const first = s.lastEvents.length;
			emit(s, 'Rune Aimed', { player, dieId: die.id, face: die.face as PlayerSide, position: { ...action.target } });
			if (cell.rune!.owner === player) charge(s, player, cell, 'aim');
			else drain(s, player, cell, 'aim');
			log(s, player, `${who} aims ${faceName(die.face)} at ${coordName(action.target)}.${summarize(s, first)}`);
			return;
		}
		case 'push': {
			const die = dieById(s, action.dieId);
			die.used = true;
			emit(s, 'Rift Pushed', { player, dieId: die.id, face: die.face as PlayerSide });
			moveRift(s, player, undefined, 'push');
			log(s, player, `${who} pushes the Rift with ${faceName(die.face)} (Rift ${s.rift}).`);
			return;
		}
		case 'rally': {
			const dice = action.dieIds.map(id => dieById(s, id));
			dice.forEach(d => (d.used = true));
			const element = dice[0].face as Element;
			const flips = openCells(s.board).filter(
				c => c.rune?.owner === player && c.rune.state === 'exhausted' && inElementLines(c, element)
			);
			emit(s, 'Rallied', { player, dieIds: [dice[0].id, dice[1].id], element, flipped: flips.length });
			for (const cell of flips) charge(s, player, cell, 'rally');
			const flipped = flips.length;
			log(s, player, `${who} rallies ${faceName(element)}: ${flipped} Rune${flipped === 1 ? '' : 's'} flip to Active.`);
			return;
		}
		case 'pass': {
			const die = dieById(s, action.dieId);
			die.used = true;
			emit(s, 'Die Skipped', { player, dieId: die.id, face: die.face, auto });
			log(s, player, `${who}'s ${faceName(die.face)} die has no legal use and is skipped.`);
			return;
		}
	}
}

/** + charges your orthogonal neighbors; × wears down enemy diagonal neighbors. */
function pulse(s: State, player: PlayerSide, center: Position): void {
	for (let dr = -1; dr <= 1; dr++) {
		for (let dc = -1; dc <= 1; dc++) {
			if (dr === 0 && dc === 0) continue;
			const cell = cellAt(s, { row: center.row + dr, col: center.col + dc });
			if (!cell?.rune) continue;
			const orthogonal = dr === 0 || dc === 0;
			// The charge travels along a row (dr = 0) or a column; an Overflow carries on along it.
			const line = dr === 0 ? cell.rowElement : cell.colElement;
			if (orthogonal && cell.rune.owner === player) charge(s, player, cell, 'pulse', line);
			else if (!orthogonal && cell.rune.owner !== player) drain(s, player, cell, 'pulse');
		}
	}
}

/** `line` is the element of the row or column the charge travelled along (pulses only). */
function charge(s: State, player: PlayerSide, cell: Cell, cause: EffectCause, line?: Element): void {
	const position = { ...cell.position };
	if (cell.rune!.state === 'exhausted') {
		cell.rune!.state = 'active';
		emit(s, 'Rune Charged', { player, position, cause });
	} else if (cause !== 'rally') {
		if (s.options.overflowTo === 'crux' && line) {
			emit(s, 'Overflow', { player, position, cause, element: line });
			feedCrux(s, player, line);
		} else {
			emit(s, 'Overflow', { player, position, cause });
			moveRift(s, player, position, 'overflow');
		}
	}
}

/** Turns a Crux dial one step toward `player`, up to the dial's limit. */
function feedCrux(s: State, player: PlayerSide, element: Element): void {
	const from = s.cruxDials[element];
	const limit = s.options.cruxDial;
	const to = Math.max(-limit, Math.min(limit, from + riftSign(player)));
	s.cruxDials[element] = to;
	const crux = s.cruxes.find(c => c.element === element)!;
	emit(s, 'Crux Charged', { player, element, position: { ...crux.position }, from, to });
}

function drain(s: State, player: PlayerSide, cell: Cell, cause: Exclude<EffectCause, 'rally'>): void {
	const position = { ...cell.position };
	const owner = cell.rune!.owner;
	if (cell.rune!.state === 'active') {
		cell.rune!.state = 'exhausted';
		emit(s, 'Rune Exhausted', { player, owner, position, cause });
	} else {
		cell.rune = null;
		emit(s, 'Rune Shattered', { player, owner, position, cause });
		moveRift(s, player, position, 'shatter');
	}
}

/** The Rift always moves one step toward the player who caused it. */
function moveRift(s: State, player: PlayerSide, position: Position | undefined, cause: 'overflow' | 'shatter' | 'push'): void {
	const from = s.rift;
	s.rift += riftSign(player);
	emit(s, 'Rift Moved', { player, from, to: s.rift, ...(position ? { position: { ...position } } : {}), cause });
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function draws(seed: number, cursor: number, count: number): number[] {
	const rng = mulberry32(seed);
	for (let i = 0; i < cursor; i++) rng();
	return Array.from({ length: count }, () => rng());
}

const dieById = (s: State, id: number): Die => s.dice.find(d => d.id === id)!;

function emit<T extends MeridianEventType>(s: State, type: T, payload: MeridianEventPayload<T>): void {
	s.lastEvents.push({ type, payload } as MeridianEvent);
}

const log = (s: State, player: PlayerSide | null, text: string): void => {
	s.log.push({ round: s.round, player, text });
};

const EFFECT_WORDS: Partial<Record<EffectKind, string>> = {
	charged: 'Charged',
	overflow: 'Overflow',
	exhausted: 'Exhausted',
	shattered: 'Shattered',
};

/** " Charged B2; Overflow C1." for the events emitted since index `from`. */
function summarize(s: State, from: number): string {
	const parts = effectsOf(s.lastEvents.slice(from))
		.filter(e => EFFECT_WORDS[e.kind])
		.map(e => `${EFFECT_WORDS[e.kind]} ${coordName(e.position)}`);
	return parts.length ? ` ${parts.join('; ')}.` : '';
}

function cloneState(state: State): State {
	return {
		...state,
		board: state.board.map(row => row.map(cell => ({ ...cell, rune: cell.rune ? { ...cell.rune } : null }))),
		dice: state.dice.map(d => ({ ...d })),
		supply: { ...state.supply },
		cruxDials: { ...state.cruxDials },
		lastEvents: [],
		lastEffects: [],
		log: [...state.log],
	};
}
