import { Meridian, PlayerSide, Position } from 'axis-models';
import { Mark, useMark } from './meridian-3d/world/mark-colors';

export const cellKey = (p: Position): number => p.row * 4 + p.col;

/**
 * The moves the HUD names first, before their targets: Evolve your piece,
 * Attack theirs, Cast a Rune (one die) or a Gem (a pair), Warp your Atom (one
 * die), or Pull the Force (one die). With the Strike option, a die on your
 * Atom can also Strike: it fires its × rays.
 */
export type MoveKind = 'evolve' | 'attack' | 'rune' | 'gem' | 'strike' | 'warp' | 'pull';

/** The order moves are offered in, and the order a square's moves are preferred in (a tap on your Atom Strikes before it Warps). */
export const MOVE_KINDS: readonly MoveKind[] = ['evolve', 'attack', 'rune', 'gem', 'strike', 'warp', 'pull'];

export const MOVE_NAME: Record<MoveKind, string> = {
    evolve: 'Evolve',
    attack: 'Attack',
    rune: 'Cast a Rune',
    gem: 'Cast a Gem',
    strike: 'Strike',
    warp: 'Warp',
    pull: 'Pull',
};

/** Short names, for chips. */
export const MOVE_SHORT: Record<MoveKind, string> = {
    evolve: 'Evolve',
    attack: 'Attack',
    rune: 'Rune',
    gem: 'Gem',
    strike: 'Strike',
    warp: 'Warp',
    pull: 'Pull',
};

/** Material symbols for each move. */
export const MOVE_ICON: Record<MoveKind, string> = {
    evolve: 'keyboard_double_arrow_up',
    attack: 'swords',
    rune: 'radio_button_unchecked',
    gem: 'hexagon',
    strike: 'bolt',
    warp: 'cyclone',
    // An arrow coming toward you: the Force pulled your way.
    pull: 'call_received',
};

/** Each move's mark (`mark-colors.ts`) for its color, before its target is known. */
export const MOVE_MARK: Record<MoveKind, Mark> = {
    evolve: 'evolve-rune',
    attack: 'attack-gem',
    rune: 'cast-rune',
    gem: 'cast-gem',
    strike: 'strike',
    warp: 'warp',
    pull: 'pull',
};

/** One legal move in the act phase, with what the HUD needs to offer it. */
export interface Move {
    action: Meridian.Action;
    kind: MoveKind;
    /** Its mark (`mark-colors.ts`): what it does to its square. A die on a piece is named by that piece's tier. */
    mark: Mark;
    /** The dice it spends, by id. */
    dice: number[];
    /** Its square, or null for a Pull. */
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
        case 'pull':
            return { action, kind: 'pull', mark: 'pull', dice: [...action.dieIds], target: null, id };
        case 'cast-rune':
            return { action, kind: 'rune', mark: 'cast-rune', dice: [action.dieId], target: action.target, id };
        case 'cast-gem':
            return { action, kind: 'gem', mark: 'cast-gem', dice: [...action.dieIds], target: action.target, id };
        case 'warp':
            return { action, kind: 'warp', mark: 'warp', dice: [action.dieId], target: action.target, id };
        case 'strike':
            return { action, kind: 'strike', mark: 'strike', dice: [action.dieId], target: action.target, id };
        case 'evolve':
        case 'attack': {
            const piece = s.board[action.target.row][action.target.col].piece;
            return piece ? { action, kind: action.type, mark: useMark(action.type, piece.tier), dice: [action.dieId], target: action.target, id } : null;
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

/** Whether `move` fits the dice chosen: any move with none chosen, one die's own moves, or a pair's. */
export function fitsDice(move: Move, chosen: readonly number[]): boolean {
    if (chosen.length === 0) return true;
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

/** How far a Pull with this move's dice moves the Force: `pullForce` for each. */
export function pullForce(s: Meridian.State, move: Move): number {
    return Meridian.pullForceOf(s.options, move.dice.length);
}

/** What a move does in a few words: "Evolve B2 · Rune → Gem", "Cast a Gem on C1", "Pull · +2 Force". */
export function moveTitle(s: Meridian.State, move: Move): string {
    const at = move.target ? Meridian.coordName(move.target) : '';
    switch (move.kind) {
        case 'pull': {
            const force = pullForce(s, move);
            return force > 0 ? `Pull · +${force} Force` : 'Pull';
        }
        case 'rune':
            return `Cast a Rune on ${at}`;
        case 'gem':
            return `Cast a Gem on ${at}`;
        case 'warp':
            return `Warp ${at} · +${s.options.warpForce} Force`;
        case 'strike':
            return `Strike from ${at}`;
        default:
            return `${MOVE_NAME[move.kind]} ${at} · ${moveResult(s, move)}`.replace(/ · $/, '');
    }
}

/**
 * What an Evolve or Attack does to its piece: "Rune → Gem", "Rune breaks", or
 * (with toughness, a hit short of a knock-down) "Crack 1 of 2". Empty for
 * any other move.
 */
export function moveResult(s: Meridian.State, move: Move): string {
    const piece = move.target ? s.board[move.target.row][move.target.col].piece : null;
    if (move.kind === 'attack' && piece) {
        const { damage, dieDamage } = s.options;
        const taken = (piece.cracks ?? 0) + Meridian.hitDamage(damage, null, piece.tier, dieDamage ?? 1);
        const toughness = Meridian.toughness(damage, piece.tier);
        if (taken < toughness) return `Crack ${taken} of ${toughness}`;
    }
    return MARK_RESULT[move.mark] ?? '';
}

/** What a piece's Evolve or Attack does to it, when it changes tier. */
export const MARK_RESULT: Partial<Record<Mark, string>> = {
    'evolve-rune': 'Rune → Gem',
    'evolve-gem': 'Gem → Atom',
    'attack-atom': 'Atom → Gem',
    'attack-gem': 'Gem → Rune',
    'attack-rune': 'Rune breaks',
};
