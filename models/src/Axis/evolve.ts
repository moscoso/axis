import { buildBoard } from './board';
import { GameEvent } from './events';
import { DEFAULT_OPTIONS, Piece, Position, State } from './types';

/**
 * The reducer half of the engine (`applyAction` is the decide half). Every
 * change to an AXIS `State` happens here, one event at a time, so folding a
 * game's events with {@link evolve} rebuilds exactly the state `applyAction`
 * produced. That is what lets the events be the source of truth when the game
 * runs on the event-sourced server.
 */
export function applyEvent(s: State, e: GameEvent): void {
	switch (e.type) {
		case 'Game Started': {
			const { seed, options, elements, atoms, rngCursor, players } = e.payload;
			Object.assign(s, emptyState(), { lastEvents: s.lastEvents, lastEffects: s.lastEffects });
			s.phase = 'draft';
			s.players = players ? { ...players } : null;
			s.options = { ...options };
			s.board = buildBoard(elements);
			for (const a of atoms) s.board[a.position.row][a.position.col].piece = { owner: a.owner, tier: 'atom' };
			s.supply = { light: options.supply, dark: options.supply };
			s.rngSeed = seed;
			s.rngCursor = rngCursor;
			return;
		}
		case 'Cycle Started':
			s.cycle = e.payload.cycle;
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
		case 'Piece Cast': {
			const { player, dieId, pairDieId, position, tier } = e.payload;
			die(s, dieId).used = true;
			if (pairDieId !== undefined) die(s, pairDieId).used = true;
			s.board[position.row][position.col].piece = { owner: player, tier };
			if (s.options.supply > 0) s.supply[player]--;
			return;
		}
		case 'Die Used':
			die(s, e.payload.dieId).used = true;
			return;
		case 'Dice Pulled':
			for (const id of e.payload.dieIds) Object.assign(die(s, id), { used: true, pulled: true });
			return;
		case 'Piece Evolved': {
			// A new tier, whole again.
			const p = piece(s, e.payload.position);
			p.tier = e.payload.to;
			delete p.cracked;
			return;
		}
		case 'Piece Healed':
			delete piece(s, e.payload.position).cracked;
			return;
		case 'Piece Cracked':
			piece(s, e.payload.position).cracked = true;
			return;
		case 'Piece Attacked':
			if (e.payload.to) {
				const p = piece(s, e.payload.position);
				p.tier = e.payload.to;
				if (e.payload.cracked) p.cracked = true;
				else delete p.cracked;
			} else {
				// A Rune has no tier below it: it breaks and is out of the game.
				s.board[e.payload.position.row][e.payload.position.col].piece = null;
				s.lost[e.payload.owner]++;
			}
			return;
		case 'Piece Warped':
			die(s, e.payload.dieId).used = true;
			s.board[e.payload.position.row][e.payload.position.col].piece = null;
			return;
		case 'Atom Nuked':
			for (const id of e.payload.dieIds) die(s, id).used = true;
			s.board[e.payload.position.row][e.payload.position.col].piece = null;
			return;
		case 'Energy Drained':
			if (e.payload.cracked) piece(s, e.payload.position).cracked = true;
			return;
		case 'Piece Shifted': {
			// The piece moves beside it; one of the mover's there (a swap) comes the other way.
			for (const id of e.payload.dieIds) die(s, id).used = true;
			const { from, to } = e.payload;
			const moving = s.board[from.row][from.col].piece;
			s.board[from.row][from.col].piece = s.board[to.row][to.col].piece;
			s.board[to.row][to.col].piece = moving;
			return;
		}
		case 'Force Moved':
			s.force = e.payload.to;
			return;
		case 'Game Ended':
			s.phase = 'game-over';
			s.winner = e.payload.winner;
			s.winReason = e.payload.reason;
			return;
		case 'Pulse Fired':
		case 'Turn Passed':
		case 'Cycle Ended':
			return;
	}
}

/** The state after one event. Pure: `state` is left untouched. */
export function evolve(state: State, event: GameEvent): State {
	const s = cloneState(state);
	s.lastEvents = [...state.lastEvents, event];
	applyEvent(s, event);
	return s;
}

/** Rebuilds a game from its full event stream, starting with Game Started. */
export function replay(events: GameEvent[]): State {
	const s = emptyState();
	for (const e of events) applyEvent(s, e);
	return s;
}

/** A blank state for replay to fold into; Game Started fills it in. */
export function emptyState(): State {
	return {
		board: [],
		cycle: 0,
		lead: 'light',
		phase: 'setup',
		dice: [],
		turn: 'light',
		step: 0,
		supply: { light: 0, dark: 0 },
		lost: { light: 0, dark: 0 },
		force: 0,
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
		board: state.board.map(row => row.map(cell => ({ ...cell, piece: cell.piece ? { ...cell.piece } : null }))),
		dice: state.dice.map(d => ({ ...d })),
		supply: { ...state.supply },
		lost: { ...state.lost },
		lastEvents: [],
		lastEffects: [],
	};
}

const die = (s: State, id: number) => s.dice.find(d => d.id === id)!;
const piece = (s: State, p: Position): Piece => s.board[p.row][p.col].piece!;
