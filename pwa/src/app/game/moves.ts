import { Axis, Position } from 'axis-models';
import { Mark, MARKS, useMark } from './play/world/mark-colors';

export const cellKey = (p: Position): number => p.row * 4 + p.col;

/** Everything the HUD says and shows for one kind of move. */
export interface MoveUi {
    /** The engine action it makes. */
    action: Axis.Action['type'];
    /** Its name, for lists and prompts ("Cast a Rune"). */
    name: string;
    /** Its short name, for chips ("Rune"). */
    short: string;
    /** The action button's verb ("Cast Rune"). */
    verb: string;
    /** Its Material symbol. */
    icon: string;
    /** Its mark (`mark-colors.ts`), for its color before its target is known. */
    mark: Mark;
    /** What to pick once it is named. */
    pick: string;
    /** What it does, in a line, under these rules. */
    brief: (o: Axis.Options) => string;
}

/**
 * The moves the HUD offers, each with everything it says and shows, in the
 * order it offers them and prefers them on a square (a tap on your Atom
 * Strikes before it Warps). A draft pick isn't here: it has a place of its own.
 */
const MOVE_TABLE = {
    evolve: {
        action: 'evolve',
        name: 'Evolve',
        short: 'Evolve',
        verb: 'Evolve',
        icon: 'keyboard_double_arrow_up',
        mark: 'evolve-rune',
        pick: 'pick your lit piece.',
        brief: () => 'One die: your Rune → Gem or Gem → Atom, on its element. Then it pulses.',
    },
    attack: {
        action: 'attack',
        name: 'Attack',
        short: 'Attack',
        verb: 'Attack',
        icon: 'swords',
        mark: 'attack-gem',
        pick: 'pick their lit piece.',
        brief: o =>
            o.damage === 'toughness'
                ? `One die: a hit on their piece, on its element (a Rune breaks; a Gem drops after ${Axis.toughness('toughness', 'gem')} hits, an Atom after ${Axis.toughness('toughness', 'atom')}). ${o.attackForce} Force a hit.`
                : `One die: their piece one tier down, on its element (a Rune breaks). ${o.attackForce} Force each.`,
    },
    rune: {
        action: 'cast-rune',
        name: 'Cast a Rune',
        short: 'Rune',
        verb: 'Cast Rune',
        icon: 'radio_button_unchecked',
        mark: 'cast-rune',
        pick: 'pick a lit empty square.',
        brief: o => `One die: a Rune on an empty square${o.castOnElement ? ' of its element' : ''}. It pulses.`,
    },
    gem: {
        action: 'cast-gem',
        name: 'Cast a Gem',
        short: 'Gem',
        verb: 'Cast Gem',
        icon: 'hexagon',
        mark: 'cast-gem',
        pick: 'pick a lit empty square (both dice).',
        brief: o => `Both dice as a pair: a Gem on an empty square${o.castOnElement ? ' of their element' : ''}. It pulses.`,
    },
    strike: {
        action: 'strike',
        name: 'Strike',
        short: 'Strike',
        verb: 'Strike',
        icon: 'bolt',
        mark: 'strike',
        pick: 'pick your lit Atom.',
        brief: o =>
            `One die on its element: your Atom fires its × rays and stays. They ${o.damage === 'toughness' ? 'hit every piece of theirs they reach' : 'knock down the Gems and Runes of theirs they reach'}, ${o.attackForce} Force a hit.`,
    },
    warp: {
        action: 'warp',
        name: 'Warp',
        short: 'Warp',
        verb: 'Warp',
        icon: 'cyclone',
        mark: 'warp',
        pick: 'pick your lit Atom.',
        brief: o => `One die on its element sacrifices your Atom for ${o.warpForce} Force.`,
    },
    pull: {
        action: 'pull',
        name: 'Pull',
        short: 'Pull',
        verb: 'Pull',
        // An arrow coming toward you: the Force pulled your way.
        icon: 'call_received',
        mark: 'pull',
        pick: 'confirm it.',
        brief: o => `Each die pulls the Force ${o.pullForce} toward you, a Wild no further: one die, or both at once.`,
    },
} satisfies Record<string, MoveUi>;

/** The moves the HUD names first, before their targets (see `MOVE_UI`). */
export type MoveKind = keyof typeof MOVE_TABLE;

export const MOVE_UI: Record<MoveKind, MoveUi> = MOVE_TABLE;

/** The order moves are offered in, and the order a square's moves are preferred in. */
export const MOVE_KINDS = Object.keys(MOVE_UI) as MoveKind[];

/** The kind of move each engine action is (a draft pick is none). */
const KIND_OF = Object.fromEntries(Object.entries(MOVE_UI).map(([kind, ui]) => [ui.action, kind])) as Partial<Record<Axis.Action['type'], MoveKind>>;

/** One legal move in the act phase, with what the HUD needs to offer it. */
export interface Move {
    action: Axis.Action;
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

export const moveId = (a: Axis.Action): string => JSON.stringify(a);

/** `action` as a `Move` (with what the HUD needs to offer it), or null for a draft pick. */
export function toMove(s: Axis.State, action: Axis.Action): Move | null {
    const kind = KIND_OF[action.type];
    if (!kind) return null;
    const dice = 'dieIds' in action ? [...action.dieIds] : 'dieId' in action ? [action.dieId] : [];
    const target = 'target' in action ? action.target : null;
    let mark: Mark = MOVE_UI[kind].mark;
    // A die on a piece is marked by the piece's tier: an Evolve from a Rune, an Attack on an Atom.
    if (action.type === 'evolve' || action.type === 'attack') {
        const piece = s.board[action.target.row][action.target.col].piece;
        if (!piece) return null;
        mark = useMark(action.type, piece.tier);
    }
    return { action, kind, mark, dice, target, id: moveId(action) };
}

/**
 * Which of two moves on the same square a tap makes first: the earlier kind
 * (`MOVE_KINDS`), then the one that keeps a Wild in hand, then the lower die.
 */
export function compareMoves(s: Axis.State, a: Move, b: Move): number {
    const wilds = (m: Move) => m.dice.filter(id => s.dice.find(d => d.id === id)?.face === 'wild').length;
    return MOVE_KINDS.indexOf(a.kind) - MOVE_KINDS.indexOf(b.kind) || wilds(a) - wilds(b) || a.dice.length - b.dice.length || a.dice[0] - b.dice[0];
}

/** Whether `move` fits the dice chosen: any move with none chosen, one die's own moves, or a pair's. */
export function fitsDice(move: Move, chosen: readonly number[]): boolean {
    if (chosen.length === 0) return true;
    return move.dice.length === chosen.length && chosen.every(id => move.dice.includes(id));
}

/** Equal for moves that differ only in which of two same-faced dice they spend (two Air dice Cast the same Rune). */
export function faceKey(s: Axis.State, move: Move): string {
    const faces = move.dice.map(id => s.dice.find(d => d.id === id)?.face ?? '').sort();
    return `${move.kind}:${move.target ? cellKey(move.target) : '-'}:${faces.join('+')}`;
}

/** `moves` without the ones `faceKey` makes the same as an earlier one. */
export function distinctMoves(s: Axis.State, moves: readonly Move[]): Move[] {
    const seen = new Set<string>();
    return moves.filter(m => {
        const k = faceKey(s, m);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

/** The dice a move spends, by name: "the Fire die", "the Fire and Wild dice", "both dice". */
export function diceText(s: Axis.State, move: Move): string {
    const faces = move.dice.map(id => s.dice.find(d => d.id === id)?.face).filter((f): f is Axis.Face => !!f);
    if (faces.length === 1) return `the ${Axis.faceName(faces[0])} die`;
    if (faces.length === 2 && faces[0] === faces[1]) return `both ${Axis.faceName(faces[0])} dice`;
    return `the ${faces.map(Axis.faceName).join(' and ')} dice`;
}

/** How far a Pull with this move's dice moves the Force: `pullForce` for each. */
export function pullForce(s: Axis.State, move: Move): number {
    return Axis.pullForceOf(s.options, move.dice.length);
}

/** What a move does in a few words: "Evolve B2 · Rune → Gem", "Cast a Gem on C1", "Pull · +2 Force". */
export function moveTitle(s: Axis.State, move: Move): string {
    const at = move.target ? Axis.coordName(move.target) : '';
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
            return `${MOVE_UI[move.kind].name} ${at} · ${moveResult(s, move)}`.replace(/ · $/, '');
    }
}

/**
 * What an Evolve or Attack does to its piece: "Rune → Gem", "Rune breaks", or
 * (with toughness, a hit short of a knock-down) "Crack 1 of 2". Empty for
 * any other move.
 */
export function moveResult(s: Axis.State, move: Move): string {
    const piece = move.target ? s.board[move.target.row][move.target.col].piece : null;
    if (move.kind === 'attack' && piece) {
        const { damage, dieDamage } = s.options;
        const taken = (piece.cracks ?? 0) + Axis.hitDamage(damage, null, piece.tier, dieDamage ?? 1);
        const toughness = Axis.toughness(damage, piece.tier);
        if (taken < toughness) return `Crack ${taken} of ${toughness}`;
    }
    return MARKS[move.mark].result ?? '';
}
