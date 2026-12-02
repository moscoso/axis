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
			for (const r of runes ?? []) s.board[r.position.row][r.position.col].piece = { owner: r.owner, tier: 'rune' };
			s.rngSeed = seed;
			s.rngCursor = rngCursor;
			return;
		}
		case 'Cycle Started':
			s.cycle = e.payload.cycle;
			s.lead = e.payload.lead;
			// Pieces that Swapped last cycle may move again.
			for (const cell of s.board.flat()) if (cell.piece?.moved) delete cell.piece.moved;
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
			// A v3.15 Grow on an empty square is the cycle's Grow; a v3.16 Seed (it has `allies`) is its Seed.
			const { player, dieId, pairDieId, position, tier, grow, allies } = e.payload;
			Object.assign(die(s, dieId), { used: true, ...(grow ? { use: 'grow' } : allies ? { use: 'seed' } : {}) });
			if (pairDieId !== undefined) die(s, pairDieId).used = true;
			s.board[position.row][position.col].piece = { owner: player, tier };
			return;
		}
		case 'Square Warped': {
			Object.assign(die(s, e.payload.dieId), { used: true, use: 'warp' });
			s.board[e.payload.position.row][e.payload.position.col].element = e.payload.to;
			return;
		}
		case 'Force Step Broken':
			s.broken[e.payload.player]++;
			return;
		case 'Storm Raged':
			for (const id of e.payload.dieIds) Object.assign(die(s, id), { used: true, use: 'storm' });
			return;
		case 'Ring Orbited': {
			// Every piece on the ring moves one square on, clockwise; with `squares`, the squares' elements turn with them.
			const pieces = RING.map(p => s.board[p.row][p.col].piece);
			const elements = RING.map(p => s.board[p.row][p.col].element);
			RING.forEach((p, i) => {
				const from = (i + RING.length - 1) % RING.length;
				s.board[p.row][p.col].piece = pieces[from];
				if (e.payload.squares) s.board[p.row][p.col].element = elements[from];
			});
			return;
		}
		case 'Pieces Swapped': {
			Object.assign(die(s, e.payload.dieId), { used: true, use: 'swap' });
			const { from, to } = e.payload;
			const mover = s.board[from.row][from.col].piece;
			const other = s.board[to.row][to.col].piece;
			s.board[to.row][to.col].piece = mover ? { ...mover, moved: true } : null;
			s.board[from.row][from.col].piece = other ? { ...other, moved: true } : null;
			return;
		}
		case 'Die Used':
			Object.assign(die(s, e.payload.dieId), { used: true, use: e.payload.use });
			return;
		case 'Dice Pulled':
			for (const id of e.payload.dieIds) Object.assign(die(s, id), { used: true, pulled: true });
			return;
		case 'Piece Grown': {
			// A new tier, whole again.
			const p = piece(s, e.payload.position);
			p.tier = e.payload.to;
			delete p.chipped;
			return;
		}
		case 'Piece Healed':
			delete piece(s, e.payload.position).chipped;
			return;
		case 'Piece Chipped':
			piece(s, e.payload.position).chipped = true;
			return;
		case 'Piece Hacked':
			if (e.payload.to) {
				const p = piece(s, e.payload.position);
				p.tier = e.payload.to;
				if (e.payload.chipped) p.chipped = true;
				else delete p.chipped;
			} else {
				// A Rune has no tier below it: it breaks and is out of the game.
				s.board[e.payload.position.row][e.payload.position.col].piece = null;
				s.lost[e.payload.owner]++;
			}
			return;
		case 'Atom Warped': {
			// The Atom moves to the empty square beside it.
			die(s, e.payload.dieId).used = true;
			const { from, to } = e.payload;
			s.board[to.row][to.col].piece = s.board[from.row][from.col].piece;
			s.board[from.row][from.col].piece = null;
			return;
		}
		case 'Atom Nuked':
			for (const id of e.payload.dieIds) die(s, id).used = true;
			s.board[e.payload.position.row][e.payload.position.col].piece = null;
			return;
		case 'Atom Burst':
			s.board[e.payload.position.row][e.payload.position.col].piece = null;
			return;
		case 'Energy Drained':
			if (e.payload.chipped) piece(s, e.payload.position).chipped = true;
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
