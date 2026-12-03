import { buildBoard } from './board';
import { GameEvent } from './events';
import { RING } from './moves';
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
			const { seed, options, elements, atoms, runes, rngCursor, players } = e.payload;
			Object.assign(s, emptyState(), { lastEvents: s.lastEvents, lastEffects: s.lastEffects });
			s.phase = 'pick';
			s.players = players ? { ...players } : null;
			s.options = { ...options };
			s.board = buildBoard(elements);
			for (const a of atoms) s.board[a.position.row][a.position.col].piece = { owner: a.owner, tier: 'atom' };
			for (const r of runes) s.board[r.position.row][r.position.col].piece = { owner: r.owner, tier: 'rune' };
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
		case 'Die Picked':
			die(s, e.payload.dieId).owner = e.payload.player;
			return;
		case 'Piece Seeded': {
			const { player, dieId, position, tier } = e.payload;
			Object.assign(die(s, dieId), { used: true, use: 'seed' });
			s.board[position.row][position.col].piece = { owner: player, tier };
			return;
		}
		case 'Force Step Broken':
			s.broken[e.payload.player]++;
			return;
		case 'Ring Orbited': {
			// Every square on the ring moves one on, clockwise, with its element and its piece.
			const pieces = RING.map(p => s.board[p.row][p.col].piece);
			const elements = RING.map(p => s.board[p.row][p.col].element);
			RING.forEach((p, i) => {
				const from = (i + RING.length - 1) % RING.length;
				s.board[p.row][p.col].piece = pieces[from];
				s.board[p.row][p.col].element = elements[from];
			});
			return;
		}
		case 'Quadrant Spun': {
			// The quadrant's four squares turn clockwise, each with its element and its piece.
			const { squares, turns, dieIds } = e.payload;
			const pieces = squares.map(p => s.board[p.row][p.col].piece);
			const elements = squares.map(p => s.board[p.row][p.col].element);
			squares.forEach((p, i) => {
				const from = (i + 4 - turns) % 4;
				s.board[p.row][p.col].piece = pieces[from];
				s.board[p.row][p.col].element = elements[from];
			});
			for (const id of dieIds) Object.assign(die(s, id), { used: true, use: 'spin' });
			return;
		}
		case 'Die Used':
			Object.assign(die(s, e.payload.dieId), { used: true, use: e.payload.use });
			return;
		case 'Dice Pulled':
			for (const id of e.payload.dieIds) Object.assign(die(s, id), { used: true, pulled: true, ...(e.payload.tier ? { pulledTier: e.payload.tier } : {}) });
			// Pulling a piece spends it: it leaves the board (its die keeps its tier, for the rest of the cycle).
			if (e.payload.position) s.board[e.payload.position.row][e.payload.position.col].piece = null;
			return;
		case 'Piece Grown':
			piece(s, e.payload.position).tier = e.payload.to;
			return;
		case 'Piece Hacked':
			if (e.payload.to) piece(s, e.payload.position).tier = e.payload.to;
			else {
				// A Rune has no tier below it: it breaks and is out of the game.
				s.board[e.payload.position.row][e.payload.position.col].piece = null;
				s.lost[e.payload.owner]++;
			}
			return;
		case 'Atom Nuked':
			for (const id of e.payload.dieIds) die(s, id).used = true;
			s.board[e.payload.position.row][e.payload.position.col].piece = null;
			return;
		case 'Atom Pulled':
			// Its Force follows as a Force Moved.
			return;
		case 'Force Moved':
			s.force = e.payload.to;
			return;
		case 'Game Ended':
			s.phase = 'game-over';
			s.winner = e.payload.winner;
			s.winReason = e.payload.reason;
			return;
		case 'Wave Fired':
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
		lost: { light: 0, dark: 0 },
		broken: { light: 0, dark: 0 },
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
		lost: { ...state.lost },
		broken: { ...(state.broken ?? { light: 0, dark: 0 }) },
		lastEvents: [],
		lastEffects: [],
	};
}

const die = (s: State, id: number) => s.dice.find(d => d.id === id)!;
const piece = (s: State, p: Position): Piece => s.board[p.row][p.col].piece!;
