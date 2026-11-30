import { Axis, Position } from 'axis-models';
import { Mark, useMark } from './play/world/mark-colors';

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
 * order it offers them and prefers them on a square (a tap on your Rune
 * Evolves it before it Warps). A draft pick isn't here: it has a place of its own.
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
        brief: o =>
            `One die on its element: your ${o.cracks ? 'healthy ' : ''}piece up a tier (${tierLadder(o)}). Then it pulses.${o.cracks ? ' (Only a + ray heals a crack.)' : ''}`,
    },
    pulse: {
        action: 'pulse',
        name: 'Pulse',
        short: 'Pulse',
        verb: 'Pulse',
        icon: 'radar',
        mark: 'pulse',
        pick: 'pick your lit Atom.',
        brief: o => `One die on its element (or a Wild): your ${o.cracks ? 'healthy ' : ''}Atom fires its pulse, and stays.`,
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
            o.cracks && o.dieAttack === 'crack'
                ? `One die on its element: cracks their healthy piece, or breaks a cracked one a tier down (${knockText(o)}).`
                : `One die: their piece one tier down, on its element (a Rune breaks; ${knockText(o)}).`,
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
        name: 'Cast a Spar',
        short: 'Spar',
        verb: 'Cast Spar',
        icon: 'hexagon',
        mark: 'cast-gem',
        pick: 'pick a lit empty square (both dice).',
        brief: o => `Both dice as a pair: a Spar on an empty square${o.castOnElement ? ' of their element' : ''}. It pulses.`,
    },
    nuke: {
        action: 'nuke',
        name: 'Nuke',
        short: 'Nuke',
        verb: 'Nuke',
        icon: 'flare',
        mark: 'nuke',
        pick: 'pick your lit Atom (both dice).',
        brief: o => nukeText(o),
    },
    shift: {
        action: 'shift',
        name: 'Shift',
        short: 'Shift',
        verb: 'Shift',
        icon: 'open_with',
        mark: 'shift',
        pick: 'pick your lit piece, then where it goes.',
        brief: o => shiftText(o),
    },
    warp: {
        action: 'warp',
        name: 'Warp',
        short: 'Warp',
        verb: 'Warp',
        icon: 'cyclone',
        mark: 'warp',
        pick: 'pick your lit piece.',
        brief: o =>
            o.warpAnyTier
                ? `One die on its element sacrifices your piece for Force: a Rune 1, a Spar 2${o.tiers === 4 ? ', a Core 3' : ''}, an Atom ${o.warpForce}.`
                : `One die on its element sacrifices your Atom, cracked or not, for ${o.warpForce} Force.`,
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
        brief: o => pullText(o),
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
    /** Its square, or null for a Pull (a Shift's: the piece it moves). */
    target: Position | null;
    /** A Shift's destination. */
    to: Position | null;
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
    const to = action.type === 'shift' ? action.to : null;
    let mark: Mark = MOVE_UI[kind].mark;
    // A die on a piece is marked by the piece's tier: an Evolve from a Rune, an Attack on an Atom (a Crack when it only cracks it).
    if (action.type === 'evolve' || action.type === 'attack') {
        const piece = s.board[action.target.row][action.target.col].piece;
        if (!piece) return null;
        // A climb that makes an Atom wears the ◆ (from a Core, or a Spar with three tiers).
        const makesAtom = action.type === 'evolve' && Axis.tierUp(s.options, piece.tier) === 'atom';
        mark = action.type === 'attack' && Axis.hitOutcome(s.options, null, piece) === 'crack' ? 'crack' : makesAtom ? 'evolve-core' : useMark(action.type, piece.tier);
    }
    return { action, kind, mark, dice, target, to, id: moveId(action) };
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
    return `${move.kind}:${move.target ? cellKey(move.target) : '-'}:${move.to ? cellKey(move.to) : '-'}:${faces.join('+')}`;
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

/** How far a Pull with this move's dice moves the Force for the player to act, and (one die) the element it counts. */
export function pullOfMove(s: Axis.State, move: Move): { force: number; element?: Axis.Element } {
    const pulls = move.dice.map(id => s.dice.find(d => d.id === id)).map(d => (d ? Axis.pullOf(s, s.turn, d.face) : null));
    return { force: pulls.reduce((sum, p) => sum + (p?.force ?? 0), 0), element: move.dice.length === 1 ? pulls[0]?.element : undefined };
}

/** How far a Pull with this move's dice moves the Force. */
export const pullForce = (s: Axis.State, move: Move): number => pullOfMove(s, move).force;

/** How the Force moves for knock-downs under `o`: "1 Force a Break", or "no Force". */
export function knockText(o: Axis.Options): string {
    if (o.attackForce <= 0) return 'no Force';
    if (o.knockForce === 'per-pulse') return `${o.attackForce} Force a pulse that breaks, none for a die`;
    return `${o.attackForce} Force a Break${o.knockForce === 'pulses' ? ' by a pulse' : ''}`;
}

/** The square a move is made on: its target, or a Shift's destination. */
export const moveSquare = (move: Move): Position | null => (move.kind === 'shift' ? move.to : move.target);

/** What a Shift does under `o`, in a line. */
export function shiftText(o: Axis.Options): string {
    const dice = o.shiftDice === 'wilds' ? 'Two Wilds' : o.shiftDice === 'pair' ? 'A pair (two of an element, one with a Wild, or two Wilds)' : 'An element and a Wild (or two Wilds)';
    return `${dice}: your ${o.cracks ? 'healthy ' : ''}piece on that element moves one square beside it, onto an empty square${o.shiftSwap ? ' or swapping with yours' : ''}. No pulse, no Force.`;
}

/** What a Nuke does under `o`, in a line. */
export function nukeText(o: Axis.Options): string {
    const DICE: Record<Axis.Options['nukeDice'], string> = {
        single: 'One die of its element (or a Wild)',
        doubles: o.nukeWild ? 'Two dice of its element (a Wild may stand in)' : 'Two identical dice of its element',
        flexible: 'Any two dice, one of its element (or a Wild)',
        enhanced: 'One die of its element (or a Wild); doubles add the blast',
    };
    const dice = DICE[o.nukeDice];
    const force =
        o.nukeStrength === 'flat'
            ? `${o.nukeForce} Force`
            : `1 Force, and 1 more for each ${o.cracks ? 'healthy ' : ''}piece of yours beside it${o.nukeCracks ? ', which cracks' : ''}`;
    return `${dice}: sacrifice your ${o.cracks ? 'healthy ' : ''}Atom for ${force}.${o.nukeBlast ? " Its × rays blast theirs, for no Force." : ''}`;
}

/** What a Pull does under `o`, in a line. */
export function pullText(o: Axis.Options): string {
    const once = o.pullLimit === 'cycle' ? ' Once a cycle.' : '';
    if (o.pull === 'flat') return `Each die pulls the Force ${o.pullForce} toward you${o.pullBoth ? ': one die, or both at once' : ''}.${once}`;
    const count = o.pull === 'population' ? 'your pieces on its element' : 'your pieces on its element, less theirs';
    const healthy = o.pullHealthyOnly ? ' (healthy ones)' : '';
    const cap = o.pullCap < 4 ? `, ${o.pullCap} at most` : '';
    const dice =
        o.pullDice === 'wild'
            ? `Only a Wild Pulls, ${o.wildPull === 'one' ? 'a flat 1' : 'on your best element'}`
            : o.pullDice === 'elemental'
              ? 'An elemental die (not a Wild) Pulls'
              : o.wildPull === 'one'
                ? 'One die Pulls (a Wild a flat 1)'
                : 'One die Pulls (a Wild on your best element)';
    return `${dice}: the Force moves by ${count}${healthy}${cap}. None when that is 0.${once}`;
}

/** What a move does in a few words: "Evolve B2 · Rune → Spar", "Cast a Spar on C1", "Pull · +2 Force". */
export function moveTitle(s: Axis.State, move: Move): string {
    const at = move.target ? Axis.coordName(move.target) : '';
    switch (move.kind) {
        case 'pull': {
            const { force, element } = pullOfMove(s, move);
            const wild = !!element && move.dice.length === 1 && s.dice.find(d => d.id === move.dice[0])?.face === 'wild';
            return `${force > 0 ? `Pull · +${force} Force` : 'Pull'}${wild ? ` · Wild → ${Axis.faceName(element!)}` : ''}`;
        }
        case 'rune':
            return `Cast a Rune on ${at}`;
        case 'gem':
            return `Cast a Spar on ${at}`;
        case 'nuke':
            return `Nuke ${at} · +${move.target ? Axis.nukeForceOf(s, s.turn, move.target) : 0} Force`;
        case 'shift':
            return `Shift ${at} → ${move.to ? Axis.coordName(move.to) : ''}`;
        case 'warp': {
            const piece = move.target ? s.board[move.target.row][move.target.col].piece : null;
            return `Warp ${at} · +${Axis.warpForceOf(s.options, piece?.tier ?? 'atom')} Force`;
        }
        default:
            return `${MOVE_UI[move.kind].name} ${at} · ${moveResult(s, move)}`.replace(/ · $/, '');
    }
}

/**
 * What an Evolve or Attack does to its piece: "Rune → Spar", "Rune breaks",
 * "Spar cracks", or a cracked Atom's "Atom → Spar, still cracked". Empty for
 * any other move.
 */
export function moveResult(s: Axis.State, move: Move): string {
    const piece = move.target ? s.board[move.target.row][move.target.col].piece : null;
    if (!piece || (move.kind !== 'attack' && move.kind !== 'evolve')) return '';
    if (move.mark === 'crack') return `${TIER_NAME[piece.tier]} cracks`;
    const change = tierChange(s.options, move.kind, piece.tier);
    const stays = move.kind === 'attack' && piece.cracked && piece.tier !== 'rune' && s.options.cracksPersist;
    return `${change}${stays ? ', still cracked' : ''}`;
}

/** The tiers a piece climbs under `o`: "Rune → Spar → Core → Atom". */
export const tierLadder = (o: Axis.Options): string => (o.tiers === 4 ? 'Rune → Spar → Core → Atom' : 'Rune → Spar → Atom');

/** A piece of `tier` Evolved or Attacked (knocked down) under `options`: "Spar → Core", "Atom → Core", "Rune breaks". */
export function tierChange(options: Axis.Options, use: 'evolve' | 'attack', tier: Axis.Tier): string {
    const to = use === 'evolve' ? Axis.tierUp(options, tier) : Axis.tierDown(options, tier);
    if (!to) return use === 'attack' ? `${TIER_NAME[tier]} breaks` : '';
    return `${TIER_NAME[tier]} → ${TIER_NAME[to]}`;
}

const TIER_NAME = Axis.TIER_NAME;
