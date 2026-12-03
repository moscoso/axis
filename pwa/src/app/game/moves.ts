import { Axis, Position } from 'axis-models';
import { Mark, useMark } from './play/world/mark-colors';

export const cellKey = (p: Position): number => p.row * 4 + p.col;

/** Everything the HUD says and shows for one kind of move. */
export interface MoveUi {
    /** The engine action it makes. */
    action: Axis.Action['type'];
    /** Its name, for lists and prompts ("Seed"). */
    name: string;
    /** Its short name, for chips ("Seed"). */
    short: string;
    /** The action button's verb ("Seed"). */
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
 * order it offers them and prefers them on a square. A pick isn't here: it
 * has a place of its own.
 */
const MOVE_TABLE = {
    /** A new piece on an empty square (only there, so it is never in another move's way). */
    seed: {
        action: 'seed',
        name: 'Seed',
        short: 'Seed',
        verb: 'Seed',
        icon: 'psychiatry',
        mark: 'seed-rune',
        pick: 'pick a lit empty square.',
        brief: () => seedText(),
    },
    grow: {
        action: 'grow',
        name: 'Grow',
        short: 'Grow',
        verb: 'Grow',
        icon: 'keyboard_double_arrow_up',
        mark: 'grow-rune',
        pick: 'pick a lit square.',
        brief: o => growText(o),
    },
    /** Your piece's quadrant turns, and the piece acts from where it lands (a half turn with a second Spin or a Wild). */
    spin: {
        action: 'spin',
        name: 'Spin',
        short: 'Spin',
        verb: 'Spin',
        icon: 'rotate_right',
        mark: 'spin',
        pick: 'pick your lit piece: its quadrant turns.',
        brief: () => spinText(),
    },
    nuke: {
        action: 'nuke',
        name: 'Nuke',
        short: 'Nuke',
        verb: 'Nuke',
        icon: 'flare',
        mark: 'nuke',
        pick: 'pick your lit piece (both dice).',
        brief: o => nukeText(o),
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

/** The kind of move each engine action is (a pick pick is none). */
const KIND_OF = Object.fromEntries(Object.entries(MOVE_UI).map(([kind, ui]) => [ui.action, kind])) as Partial<Record<Axis.Action['type'], MoveKind>>;

/** One legal move in the act phase, with what the HUD needs to offer it. */
export interface Move {
    action: Axis.Action;
    kind: MoveKind;
    /** Its mark (`mark-colors.ts`): what it does to its square. A Seed is named by the piece it makes, a Grow by the piece it lifts. */
    mark: Mark;
    /** The dice it spends, by id. */
    dice: number[];
    /** Its square, or null for a Pull. */
    target: Position | null;
    /** Equal for equal actions. */
    id: string;
}

export const moveId = (a: Axis.Action): string => JSON.stringify(a);

/** `action` as a `Move` (with what the HUD needs to offer it), or null for a pick. */
export function toMove(s: Axis.State, action: Axis.Action): Move | null {
    const kind = KIND_OF[action.type];
    if (!kind) return null;
    const dice = 'dieIds' in action ? [...action.dieIds] : 'dieId' in action ? [action.dieId] : [];
    const target = ('target' in action ? action.target : null) ?? null;
    let mark: Mark = MOVE_UI[kind].mark;
    // A Seed is marked by the piece it would make, from the allies around it.
    if (action.type === 'seed') mark = `seed-${Axis.seedOf(s, s.turn, action.target).tier}`;
    // A Grow is marked by the piece's tier: from a Rune, …, a Core's wears the ◆ (it makes an Atom), an Atom's warps.
    if (action.type === 'grow') {
        const piece = s.board[action.target.row][action.target.col].piece;
        if (!piece) return null;
        mark = piece.tier === 'core' ? 'grow-core' : useMark('grow', piece.tier);
    }
    // A double Spin turns the quadrant a half turn.
    if (action.type === 'spin' && action.dieIds.length === 2) mark = 'spin-half';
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

/** Equal for moves that differ only in which of two same-faced dice they spend (two Air dice Seed the same Rune). */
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

/** How far a Pull with this move's dice moves the Force for the player to act, and (one die) the element it counts. Spending a piece (`pull: piece`), by that piece's tier. */
export function pullOfMove(s: Axis.State, move: Move): { force: number; element?: Axis.Element } {
    if (move.target && Axis.pullsPieces(s)) {
        const piece = s.board[move.target.row][move.target.col].piece;
        return { force: piece ? Axis.PIECE_PULL[piece.tier] : 0 };
    }
    const pulls = move.dice.map(id => s.dice.find(d => d.id === id)).map(d => (d ? Axis.pullOf(s, s.turn, d.face) : null));
    return { force: pulls.reduce((sum, p) => sum + (p?.force ?? 0), 0), element: move.dice.length === 1 ? pulls[0]?.element : undefined };
}

/** How far a Pull with this move's dice moves the Force. */
export const pullForce = (s: Axis.State, move: Move): number => pullOfMove(s, move).force;

/** The square a move is made on (none for a Pull). */
export const moveSquare = (move: Move): Position | null => move.target;

/** What a Seed does, in a line: a new piece whose tier is set by your pieces around it, drawing energy in. */
export function seedText(): string {
    return `One die on an empty square of its element: a new piece, its tier by ${SEED_SOURCE} (${SEED_TIERS}). It draws energy in: no rays, no Force.`;
}

/** Whose energy a Seed draws on: your pieces around it, and your Atoms across an edge (only Atoms warp). */
export const SEED_SOURCE = 'your pieces on the eight squares around it, any element, and your Atoms across the edges';

/** The tiers a Seed makes. */
export const SEED_TIERS = '0–1 a Rune, 2 a Spar, 3 a Core, 4+ an Atom';

/** What a Seed counts, in a few words: "3 allies". */
export function seedCountText(made: { allies: readonly unknown[] }): string {
    const n = made.allies.length;
    return `${n} ${n === 1 ? 'ally' : 'allies'}`;
}

/** What a Grow does, in a line: more as the piece's tier rises (`conduct: pass`: the Cores a ray passes stay Cores). */
export function growText(o: Pick<Axis.Options, 'conduct'> = { conduct: 'rise' }): string {
    const through = o.conduct === 'pass' ? 'Your Cores and Atoms pass rays on' : 'Your Cores and Atoms pass rays on, and a + ray lifts your Core to an Atom as it passes';
    return `One die on your piece of its element: it rises a tier and sends rays by the tier it was. A Rune + rays (yours beside it rise); a Spar or a Core + and × rays (theirs on the diagonals drop); an Atom stays one, and its rays warp through the edges. ${through}; a ray at your Atom pulls the Force 1.`;
}

/** What a Nuke does, in a line, under these rules (`nuke: atom`: only your Atoms). */
export function nukeText(o: Pick<Axis.Options, 'nuke'> = { nuke: 'any' }): string {
    return o.nuke === 'atom'
        ? 'Both dice, a pair of its element (a Wild stands in for either): your Atom goes nova, then it is gone, for 2 Force and a broken step off your side of the track. Only Atoms can be Nuked.'
        : 'Both dice, a pair of its element (a Wild stands in for either): any piece of yours goes nova, then it is gone, for Force by its tier (a Rune 0, a Spar 1, a Core 2, an Atom 2 and a broken step).';
}

/** What a Spin does, in a line. */
export function spinText(): string {
    return "A Spin die on any of your pieces: its quadrant turns a quarter turn clockwise, squares and pieces together, and your piece acts from where it lands, by its tier, without rising. With a second Spin or a Wild, both at once: a half turn. It never Nukes, and Pulls 1.";
}

/** What a Pull does, in a line (`pull: piece`: it spends a piece). */
export function pullText(o: Pick<Axis.Options, 'pull'> = { pull: 'count' }): string {
    if (o.pull === 'piece') {
        return "One die on your piece of its element (a Wild or a Spin, any square) takes it off the board: the Force moves by its tier, a Rune 1, a Spar 2, a Core 3. An Atom can't be Pulled. Only Pulls move the Force: no Nukes, and Atoms don't pull.";
    }
    return `One die Pulls: the Force moves by your pieces on its element, ${PULL_CAP} at most (none when that is 0). A Wild counts your best element, 1 at the least; a Spin Pulls 1.`;
}

/** The most a Pull moves the Force. */
const PULL_CAP = 4;

/** What a move does in a few words: "Grow B2 · Rune → Spar", "Seed a Core on C1", "Pull · +2 Force". */
export function moveTitle(s: Axis.State, move: Move): string {
    const at = move.target ? Axis.coordName(move.target) : '';
    switch (move.kind) {
        case 'pull': {
            const { force, element } = pullOfMove(s, move);
            // Spending a piece: which, and what it gives.
            if (move.target) return `Pull ${at} · the ${TIER_NAME[s.board[move.target.row][move.target.col].piece?.tier ?? 'rune']} · +${force} Force`;
            const wild = !!element && move.dice.length === 1 && s.dice.find(d => d.id === move.dice[0])?.face === 'wild';
            return `${force > 0 ? `Pull · +${force} Force` : 'Pull'}${wild ? ` · Wild → ${Axis.faceName(element!)}` : ''}`;
        }
        case 'seed': {
            const made = Axis.seedOf(s, s.turn, move.target!);
            return `Seed ${/^[aeiou]/i.test(made.tier) ? 'an' : 'a'} ${TIER_NAME[made.tier]} on ${at} · ${seedCountText(made)}`;
        }
        case 'nuke':
            return `Nuke ${at} · +${move.target ? Axis.nukeForceOf(s, move.target) : 0} Force`;
        case 'grow':
            return `Grow ${at} · ${moveResult(s, move)}`.replace(/ · $/, '');
        case 'spin': {
            const { to, tier } = spinLanding(s, move);
            return `Spin ${at} · ${move.dice.length === 2 ? 'a half turn' : 'a quarter turn'} · the ${TIER_NAME[tier]} acts from ${Axis.coordName(to)}`;
        }
    }
}

/** Where a Spin's piece lands, and its tier: the square its quadrant's turn carries it to. */
export function spinLanding(s: Axis.State, move: Move): { to: Position; tier: Axis.Tier } {
    const at = move.target!;
    const squares = Axis.quadrantOf(at);
    const i = squares.findIndex(p => p.row === at.row && p.col === at.col);
    return { to: squares[(i + move.dice.length) % 4], tier: s.board[at.row][at.col].piece?.tier ?? 'rune' };
}

/** What a Grow does: "Rune → Spar · + rays", "Spar → Core · + and × rays", "Core → Atom · + and × rays", "+ and × rays, warping". Empty for any other move. */
export function moveResult(s: Axis.State, move: Move): string {
    const piece = move.target ? s.board[move.target.row][move.target.col].piece : null;
    if (!piece || move.kind !== 'grow') return '';
    if (piece.tier === 'atom') return '+ and × rays, warping';
    return `${tierChange('grow', piece.tier)} · ${piece.tier === 'rune' ? '+ rays' : '+ and × rays'}`;
}

/** The tiers a piece climbs. */
export const TIER_LADDER = 'Rune → Spar → Core → Atom';

/** A piece of `tier` Grown, or dropped a tier: "Spar → Core", "Atom → Core", "Rune voided". */
export function tierChange(use: 'grow' | 'hack', tier: Axis.Tier): string {
    const i = Axis.TIERS.indexOf(tier) + (use === 'grow' ? 1 : -1);
    const to = Axis.TIERS[i];
    if (!to) return use === 'hack' ? `${TIER_NAME[tier]} voided` : '';
    return `${TIER_NAME[tier]} → ${TIER_NAME[to]}`;
}

const TIER_NAME = Axis.TIER_NAME;
