import { Meridian, PlayerSide, Position } from 'axis-models';

export const cellKey = (p: Position): number => p.row * 4 + p.col;

/**
 * The moves the HUD names first, before their targets: Evolve your piece,
 * Attack theirs, Cast a Rune (one die) or a Gem (a pair), Warp an Atom (a
 * pair), or Pass (every die held).
 */
export type MoveKind = 'evolve' | 'attack' | 'rune' | 'gem' | 'warp' | 'pass';

/** The order moves are offered in, and the order a square's moves are preferred in. */
export const MOVE_KINDS: readonly MoveKind[] = ['evolve', 'attack', 'rune', 'gem', 'warp', 'pass'];

export const MOVE_NAME: Record<MoveKind, string> = {
    evolve: 'Evolve',
    attack: 'Attack',
    rune: 'Cast a Rune',
    gem: 'Cast a Gem',
    warp: 'Warp',
    pass: 'Pass',
};

/** Short names, for chips. */
export const MOVE_SHORT: Record<MoveKind, string> = {
    evolve: 'Evolve',
    attack: 'Attack',
    rune: 'Rune',
    gem: 'Gem',
    warp: 'Warp',
    pass: 'Pass',
};

/** Material symbols for each move. */
export const MOVE_ICON: Record<MoveKind, string> = {
    evolve: 'keyboard_double_arrow_up',
    attack: 'swords',
    rune: 'radio_button_unchecked',
    gem: 'hexagon',
    warp: 'cyclone',
    pass: 'fast_forward',
};

/** Each move's mark kind (`mark-colors.ts`) for its color, before its target is known. */
export const MOVE_MARK: Record<MoveKind, string> = {
    evolve: 'activate',
    attack: 'strike',
    rune: 'inscribe',
    gem: 'resonate',
    warp: 'transmute',
    pass: 'push',
};

/** One legal move in the act phase, with what the HUD needs to offer it. */
export interface Move {
    action: Meridian.Action;
    kind: MoveKind;
    /**
     * Its mark (a target kind from `mark-colors.ts`): 'inscribe' or 'resonate'
     * on an empty square, the piece's effect ('activate', 'forge', 'strike',
     * 'shatter', 'crack'), 'transmute' on your Atom, or 'push' for a Pass.
     */
    mark: string;
    /** The dice it spends, by id. */
    dice: number[];
    /** Its square, or null for a Pass. */
    target: Position | null;
    /** Equal for equal actions. */
    id: string;
}

export const moveId = (a: Meridian.Action): string => JSON.stringify(a);

/** `action` as a `Move` for `side` (the side to act, unless asked about the other), or null for a draft. */
export function toMove(s: Meridian.State, action: Meridian.Action, side: PlayerSide = s.turn): Move | null {
    const id = moveId(action);
    switch (action.type) {
        case 'draft':
            return null;
        case 'pass':
            return { action, kind: 'pass', mark: 'push', dice: Meridian.heldDice(s, side).map(d => d.id), target: null, id };
        case 'place':
            return { action, kind: 'rune', mark: 'inscribe', dice: [action.dieId], target: action.target, id };
        case 'build':
            return { action, kind: 'gem', mark: 'resonate', dice: [...action.dieIds], target: action.target, id };
        case 'transmute':
            return { action, kind: 'warp', mark: 'transmute', dice: [...action.dieIds], target: action.target, id };
        case 'target': {
            const die = s.dice.find(d => d.id === action.dieId);
            const effect = die ? Meridian.targetEffect(s, side, die.face, s.board[action.target.row][action.target.col]) : null;
            if (!effect) return null;
            const kind: MoveKind = effect === 'activate' || effect === 'forge' ? 'evolve' : 'attack';
            return { action, kind, mark: effect, dice: [action.dieId], target: action.target, id };
        }
    }
}

/**
 * Which of two moves on the same square a tap makes first: the earlier kind
 * (`MOVE_KINDS`), then the one that keeps a Wild in hand, then the lower die.
 */
export function compareMoves(s: Meridian.State, a: Move, b: Move): number {
    const wilds = (m: Move) => m.dice.filter(id => s.dice.find(d => d.id === id)?.face === 'wild').length;
    return MOVE_KINDS.indexOf(a.kind) - MOVE_KINDS.indexOf(b.kind) || wilds(a) - wilds(b) || a.dice.length - b.dice.length || a.dice[0] - b.dice[0];
}

/** Whether `move` fits the dice chosen: any move with none chosen, one die's own moves, or a pair's. Passes always fit. */
export function fitsDice(move: Move, chosen: readonly number[]): boolean {
    if (move.kind === 'pass' || chosen.length === 0) return true;
    return move.dice.length === chosen.length && chosen.every(id => move.dice.includes(id));
}

/** Equal for moves that differ only in which of two same-faced dice they spend (two Air dice Cast the same Rune). */
export function faceKey(s: Meridian.State, move: Move): string {
    const faces = move.dice.map(id => s.dice.find(d => d.id === id)?.face ?? '').sort();
    return `${move.kind}:${move.target ? cellKey(move.target) : '-'}:${faces.join('+')}`;
}

/** `moves` without the ones `faceKey` makes the same as an earlier one. */
export function distinctMoves(s: Meridian.State, moves: readonly Move[]): Move[] {
    const seen = new Set<string>();
    return moves.filter(m => {
        const k = faceKey(s, m);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

/** The dice a move spends, by name: "the Fire die", "the Fire and Wild dice", "both dice". */
export function diceText(s: Meridian.State, move: Move): string {
    const faces = move.dice.map(id => s.dice.find(d => d.id === id)?.face).filter((f): f is Meridian.Face => !!f);
    if (faces.length === 1) return `the ${Meridian.faceName(faces[0])} die`;
    if (faces.length === 2 && faces[0] === faces[1]) return `both ${Meridian.faceName(faces[0])} dice`;
    return `the ${faces.map(Meridian.faceName).join(' and ')} dice`;
}

/** What a move does in a few words: "Evolve B2 · Rune → Gem", "Cast a Gem on C1", "Pass · +2 Force". */
export function moveTitle(s: Meridian.State, move: Move): string {
    const at = move.target ? Meridian.coordName(move.target) : '';
    switch (move.kind) {
        case 'pass': {
            const force = move.dice.length * s.options.passForce;
            return force > 0 ? `Pass · +${force} Force` : 'Pass';
        }
        case 'rune':
            return `Cast a Rune on ${at}`;
        case 'gem':
            return `Cast a Gem on ${at}`;
        case 'warp':
            return `Warp ${at} · +${s.options.transmuteRift} Force`;
        default:
            return `${MOVE_NAME[move.kind]} ${at} · ${MARK_RESULT[move.mark] ?? ''}`.replace(/ · $/, '');
    }
}

/** What a piece's Evolve or Attack does to it. */
const MARK_RESULT: Record<string, string> = {
    activate: 'Rune → Gem',
    forge: 'Gem → Atom',
    strike: 'Gem → Rune',
    shatter: 'Rune breaks',
    crack: 'Atom → Gem',
};
