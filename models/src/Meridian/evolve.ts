import { buildBoard } from './board';
import { MeridianEvent } from './events';
import { DEFAULT_OPTIONS, State } from './types';

/**
 * The reducer half of the engine (`applyAction` is the decide half). Every
 * change to a Meridian `State` happens here, one event at a time, so folding a
 * game's events with {@link evolve} rebuilds exactly the state `applyAction`
 * produced. That is what lets the events be the source of truth when the game
 * runs on the event-sourced server.
 */
export function applyEvent(s: State, e: MeridianEvent): void {
	switch (e.type) {
		case 'Game Started': {
			const { seed, options, cruxes, regions, crystals, rngCursor, players } = e.payload;
			Object.assign(s, emptyState(), { lastEvents: s.lastEvents, lastEffects: s.lastEffects });
			s.phase = 'draft';
			s.players = players ? { ...players } : null;
			s.options = { ...options };
			s.cruxes = cruxes.map(c => ({ ...c, position: { ...c.position } }));
			s.board = buildBoard(s.cruxes, regions ?? null);
			for (const c of crystals ?? []) s.board[c.position.row][c.position.col].crystal = c.owner;
			s.supply = { light: options.supply, dark: options.supply };
			s.rngSeed = seed;
			s.rngCursor = rngCursor;
			return;
		}
		case 'Round Started':
			s.round = e.payload.round;
			s.lead = e.payload.lead;
			return;
		case 'Dice Rolled':
			s.dice = e.payload.faces.map((face, id) => ({ id, face, owner: null, used: false }));
			s.rngCursor = e.payload.rngCursor;
			return;
		case 'Turn Started':
			s.turn = e.payload.player;
			s.phase = e.payload.phase;
			s.step = e.payload.step;
			return;
		case 'Die Drafted':
			die(s, e.payload.dieId).owner = e.payload.player;
			return;
		case 'Rune Placed': {
			const { player, dieId, pairDieId, position, state } = e.payload;
			die(s, dieId).used = true;
			if (pairDieId !== undefined) die(s, pairDieId).used = true;
			s.board[position.row][position.col].rune = { owner: player, state };
			s.supply[player]--;
			return;
		}
		case 'Rune Aimed':
		case 'Rift Pushed':
		case 'Lane Pushed':
		case 'Rune Targeted':
		case 'Die Skipped':
			die(s, e.payload.dieId).used = true;
			return;
		case 'Dice Passed':
			for (const id of e.payload.dieIds) die(s, id).used = true;
			return;
		case 'Rallied':
			for (const id of e.payload.dieIds) die(s, id).used = true;
			return;
		case 'Rune Charged':
			rune(s, e.payload.position).state = 'active';
			return;
		case 'Rune Exhausted':
			rune(s, e.payload.position).state = 'exhausted';
			return;
		case 'Rune Shattered':
			s.board[e.payload.position.row][e.payload.position.col].rune = null;
			s.lost[e.payload.owner]++;
			return;
		case 'Rune Detonated':
			s.board[e.payload.position.row][e.payload.position.col].rune = null;
			s.lost[e.payload.player]++;
			return;
		case 'Rune Crystallized': {
			const cell = s.board[e.payload.position.row][e.payload.position.col];
			cell.rune = null;
			cell.crystal = e.payload.owner;
			if (e.payload.returned) s.supply[e.payload.owner]++;
			return;
		}
		case 'Crystal Built': {
			for (const id of e.payload.dieIds) die(s, id).used = true;
			const cell = s.board[e.payload.position.row][e.payload.position.col];
			cell.crystal = e.payload.player;
			s.supply[e.payload.player]--;
			return;
		}
		case 'Crystal Cracked': {
			const cell = s.board[e.payload.position.row][e.payload.position.col];
			cell.crystal = null;
			// v3.7 knocks an Atom down one tier, to a Gem; v3.6 all the way to a Rune.
			cell.rune = { owner: e.payload.owner, state: e.payload.to ?? 'exhausted' };
			return;
		}
		case 'Crystal Transmuted':
			for (const id of e.payload.dieIds) die(s, id).used = true;
			s.board[e.payload.position.row][e.payload.position.col].crystal = null;
			return;
		case 'Crux Charged':
			s.cruxDials[e.payload.element] = e.payload.to;
			return;
		case 'Rift Moved':
			s.rift = e.payload.to;
			return;
		case 'Lane Moved':
			s.lanes[e.payload.element] = e.payload.to;
			return;
		case 'Element Claimed':
			s.claims[e.payload.element] = e.payload.player;
			return;
		case 'Game Ended':
			s.phase = 'game-over';
			s.winner = e.payload.winner;
			s.winReason = e.payload.reason;
			return;
		case 'Pulse Fired':
		case 'Overflow':
		case 'Round Ended':
			return;
	}
}

/** The state after one event. Pure: `state` is left untouched. */
export function evolve(state: State, event: MeridianEvent): State {
	const s = cloneState(state);
	s.lastEvents = [...state.lastEvents, event];
	applyEvent(s, event);
	return s;
}

/** Rebuilds a game from its full event stream, starting with Game Started. */
export function replay(events: MeridianEvent[]): State {
	const s = emptyState();
	for (const e of events) applyEvent(s, e);
	return s;
}

/** A blank state for replay to fold into; Game Started fills it in. */
export function emptyState(): State {
	return {
		board: [],
		cruxes: [],
		round: 0,
		lead: 'light',
		phase: 'setup',
		dice: [],
		turn: 'light',
		step: 0,
		supply: { light: 0, dark: 0 },
		lost: { light: 0, dark: 0 },
		rift: 0,
		cruxDials: { fire: 0, water: 0, earth: 0, air: 0 },
		lanes: { fire: 0, water: 0, earth: 0, air: 0 },
		claims: { fire: null, water: null, earth: null, air: null },
		rngSeed: 0,
		rngCursor: 0,
		options: DEFAULT_OPTIONS,
		players: null,
		winner: null,
		winReason: null,
		lastEvents: [],
		lastEffects: [],
	};
}

export function cloneState(state: State): State {
	return {
		...state,
		board: state.board.map(row => row.map(cell => ({ ...cell, rune: cell.rune ? { ...cell.rune } : null }))),
		dice: state.dice.map(d => ({ ...d })),
		supply: { ...state.supply },
		lost: { ...state.lost },
		cruxDials: { ...state.cruxDials },
		lanes: { ...state.lanes },
		claims: { ...state.claims },
		lastEvents: [],
		lastEffects: [],
	};
}

const die = (s: State, id: number) => s.dice.find(d => d.id === id)!;
const rune = (s: State, p: { row: number; col: number }) => s.board[p.row][p.col].rune!;
