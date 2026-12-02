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
 * order it offers them and prefers them on a square (a tap on your Rune
 * Grows it before it Warps). A pick pick isn't here: it has a place of its own.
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
        brief: o => seedText(o),
    },
    grow: {
        action: 'grow',
        name: 'Grow',
        short: 'Grow',
        verb: 'Grow',
        icon: 'keyboard_double_arrow_up',
        mark: 'grow-rune',
        pick: 'pick a lit square.',
        brief: o =>
            o.energy && o.seed
                ? `One die on its element${onceText(o)}: your piece rises a tier (${tierLadder(o)}; an Atom stays). ${waveText(o)}`
                : o.energy
                ? `One die on its element${onceText(o)}: an empty square takes a Rune, your piece rises a tier (${tierLadder(o)}; an Atom stays). ${waveText(o)}`
                : `One die on its element: your ${o.chips ? 'healthy ' : ''}piece up a tier (${tierLadder(o)}). ${waveText(o)}${o.chips ? ' (Only a + ray heals a chip.)' : ''}`,
    },
    warp: {
        action: 'warp',
        name: 'Warp',
        short: 'Warp',
        verb: 'Warp',
        icon: 'cyclone',
        mark: 'warp',
        pick: 'pick your lit Atom, then where it goes.',
        brief: o => warpText(o),
    },
    hack: {
        action: 'hack',
        name: 'Hack',
        short: 'Hack',
        verb: 'Hack',
        icon: 'swords',
        mark: 'hack-spar',
        pick: 'pick a lit piece.',
        brief: o =>
            o.energy
                ? `One die on its element${onceText(o)}: their piece down a tier (a Rune is voided). Then its × rays drop theirs on the diagonals${o.rayReach === 'beside' ? '' : ' along their lines'}.`
                : o.waves === 'split'
                ? `One die on your own piece of its element (an Atom too): its × rays Hack the enemy pieces they reach, of its tier or lower, down a tier (a Rune is voided). Your piece stays as it is.`
                : o.chips && o.dieHack === 'chip'
                ? `One die on its element: chips their healthy piece, or hacks a chipped one down a tier (${knockText(o)}).`
                : `One die on its element: their piece down a tier (a Rune is voided; ${knockText(o)}).`,
    },
    /** A die on a square of another element turns it to the die's (with `warpSquares`). */
    warpSquare: {
        action: 'warp-square',
        name: 'Warp',
        short: 'Warp',
        verb: 'Warp',
        icon: 'autorenew',
        mark: 'warp-square',
        pick: 'pick a lit square.',
        brief: o => warpSquareText(o),
    },
    /** A pair Seeds a Spar (with `sparSeed`, before v3.15). */
    spar: {
        action: 'seed-spar',
        name: 'Seed a Spar',
        short: 'Spar',
        verb: 'Seed Spar',
        icon: 'hexagon',
        mark: 'seed-spar',
        pick: 'pick a lit empty square (both dice).',
        brief: o => `Both dice as a pair: a Spar on an empty square${o.seedOnElement ? ' of their element' : ''}. ${waveText(o)}`,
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
    /** Its mark (`mark-colors.ts`): what it does to its square. A die on a piece is named by that piece's tier. */
    mark: Mark;
    /** The dice it spends, by id. */
    dice: number[];
    /** Its square, or null for a Pull (a Warp's: the Atom it moves). */
    target: Position | null;
    /** Where a Warp lands. */
    to: Position | null;
    /** Equal for equal actions. */
    id: string;
}

export const moveId = (a: Axis.Action): string => JSON.stringify(a);

/** `action` as a `Move` (with what the HUD needs to offer it), or null for a pick pick. */
export function toMove(s: Axis.State, action: Axis.Action): Move | null {
    const kind = KIND_OF[action.type];
    if (!kind) return null;
    const dice = 'dieIds' in action ? [...action.dieIds] : 'dieId' in action ? [action.dieId] : [];
    const target = 'target' in action ? action.target : null;
    const to = action.type === 'warp' ? action.to : null;
    let mark: Mark = MOVE_UI[kind].mark;
    // v3.16: a Seed is marked by the piece it would make, from the allies around it.
    if (action.type === 'seed' && Axis.seeds(s)) mark = `seed-${Axis.seedOf(s, s.turn, action.target).tier}`;
    // A die on a piece is marked by the piece's tier: a Grow from a Rune, a Hack on an Atom (a Chip when it only chips it).
    if (action.type === 'grow' || action.type === 'hack') {
        const piece = s.board[action.target.row][action.target.col].piece;
        // v3.15: a Grow on an empty square makes a Rune.
        if (!piece) return action.type === 'grow' && s.options.energy ? { action, kind, mark: 'grow-new', dice, target, to, id: moveId(action) } : null;
        // A climb that makes an Atom wears the ◆ (from a Core, or a Spar with three tiers).
        const makesAtom = action.type === 'grow' && Axis.tierUp(s.options, piece.tier) === 'atom';
        // With split waves a Hack is sent from your own piece, which stays as it is.
        if (action.type === 'hack' && s.options.waves === 'split') mark = 'hack-from';
        else mark = action.type === 'hack' && Axis.hitOutcome(s.options, null, piece) === 'chip' ? 'chip' : makesAtom ? 'grow-core' : useMark(action.type, piece.tier);
    }
    return { action, kind, mark, dice, target, to, id: moveId(action) };
}

/** How many squares the Warps among `moves` land on: more than one, and the player chooses. */
export const warpWays = (moves: readonly Move[]): number => new Set(moves.filter(m => m.kind === 'warp' && m.to).map(m => cellKey(m.to!))).size;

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

/** How the Force moves for Hacks under `o`: "1 Force a Hack", or "no Force". */
export function knockText(o: Axis.Options): string {
    if (o.hackForce <= 0) return 'no Force';
    if (o.knockForce === 'per-wave') return `${o.hackForce} Force a wave that hacks, none for a die`;
    return `${o.hackForce} Force a Hack${o.knockForce === 'waves' ? ' by a wave' : ''}`;
}

/** The square a move is made on: its target, or where a Warp lands. */
export const moveSquare = (move: Move): Position | null => (move.kind === 'warp' ? move.to : move.target);

/** What a Warp (a square to the die's element, with `warpSquares`) does under `o`, in a line. */
export function warpSquareText(o: Axis.Options): string {
    const theirs = o.warpSquares === 'not-theirs' ? ' (never one their piece stands on)' : '';
    return `One elemental die${onceText(o)} on a square of another element${theirs}: it takes the die's element, whatever stands there. A Wild matches every square, so it never Warps. No rays, no Force.`;
}

/** What a Warp does under `o`, in a line. */
export function warpText(o: Axis.Options): string {
    const wave = o.waves === 'split' ? 'and its + rays lift yours beside it there' : 'and waves there';
    return `One die of its element (or a Wild): your Atom moves to an empty square beside it${o.wrapWaves ? ', round the edges' : ''}, ${wave}.`;
}

/** ", once a cycle" when Seeds, Grows and Hacks are each once a cycle (`moveLimit: each`), otherwise nothing. */
const onceText = (o: Axis.Options): string => (o.moveLimit === 'each' ? ', once a cycle' : '');

/**
 * What a Seed does under `o`, in a line. v3.16: a new piece whose tier is set
 * by your pieces on the eight squares around it (contested, less theirs),
 * drawing energy in (no rays, no Force). Before v3.15: a Rune, which waves.
 */
export function seedText(o: Axis.Options): string {
    if (!(o.energy && o.seed)) return `One die: a Rune on an empty square${o.seedOnElement ? ' of its element' : ''}. ${waveText(o)}`;
    return `One die on an empty square of its element${onceText(o)}: a new piece, its tier by ${seedSource(o)} (${seedTiers(o)}). It draws energy in: no rays, no Force.`;
}

/** Whose energy a v3.16 Seed draws on under `o`: "your pieces on the eight squares around it, any element, round the edges". */
export const seedSource = (o: Axis.Options): string =>
    `your pieces on the eight squares around it, any element${o.seedCount === 'difference' ? ', less theirs there' : ''}${o.wrapWaves ? ', round the edges' : ''}`;

/** The tiers a v3.16 Seed makes under `o`: "0–1 a Rune, 2 a Spar, 3 a Core, 4+ an Atom". */
export const seedTiers = (o: Axis.Options): string => (o.tiers === 4 ? '0–1 a Rune, 2 a Spar, 3 a Core, 4+ an Atom' : '0–1 a Rune, 2–3 a Spar, 4+ an Atom');

/** What a v3.16 Seed counts, in a few words: "3 allies", or contested "3 allies − 1". */
export function seedCountText(o: Axis.Options, made: { allies: readonly unknown[]; enemies?: readonly unknown[] }): string {
    const n = made.allies.length;
    const against = o.seedCount === 'difference' && made.enemies?.length ? ` − ${made.enemies.length}` : '';
    return `${n} ${n === 1 ? 'ally' : 'allies'}${against}`;
}

/** The wave a Seed (before v3.15) or a Grow sends under `o`: the whole wave, or (split waves, and v3.15) + rays only. */
export function waveText(o: Axis.Options): string {
    return o.energy || o.waves === 'split' ? 'Then its + rays lift your pieces beside it.' : 'Then it waves.';
}

/** What a Nuke does under `o`, in a line. */
export function nukeText(o: Axis.Options): string {
    if (o.energy) return 'Both dice, a pair of its element (a Wild stands in for either): sacrifice any piece of yours for Force by its tier (a Rune 1 … an Atom 4). Its × rays blast theirs, for no Force.';
    const yours = `${o.chips ? 'healthy ' : ''}piece of yours`;
    return `A pair of its element (a Wild stands in for either die): sacrifice your Atom for 1 Force, and 1 more for each ${yours} beside it. Its × rays blast theirs, for no Force.`;
}

/** How far the board's drift moves the Force at a cycle's end, under `o`: "1 toward the side with more Atoms". */
export function driftText(o: Axis.Options): string {
    if (o.drift === 'atom-lead') return '1 toward the side with more Atoms';
    return `toward the side ahead, by the difference in ${o.drift === 'atoms' ? 'Atoms' : 'pieces'}`;
}

/** What a Pull does under `o`, in a line. */
export function pullText(o: Axis.Options): string {
    const once = o.pullLimit === 'cycle' ? ' Once a cycle.' : '';
    if (o.pull === 'flat') return `Each die pulls the Force ${o.pullForce} toward you${o.pullBoth ? ': one die, or both at once' : ''}.${once}`;
    const what = o.pullTiers ? 'the tiers of your pieces on its element (a Rune 1 … an Atom 4)' : 'your pieces on its element';
    const count = o.pull === 'population' ? what : `${what}, less theirs`;
    const healthy = o.pullHealthyOnly ? ' (healthy ones)' : '';
    // An element has four squares: a cap of 16 never binds, so it goes unsaid.
    const cap = o.pullCap < 16 ? `, ${o.pullCap} at most` : '';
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

/** What a move does in a few words: "Grow B2 · Rune → Spar", "Seed a Core on C1", "Pull · +2 Force". */
export function moveTitle(s: Axis.State, move: Move): string {
    const at = move.target ? Axis.coordName(move.target) : '';
    switch (move.kind) {
        case 'pull': {
            const { force, element } = pullOfMove(s, move);
            const wild = !!element && move.dice.length === 1 && s.dice.find(d => d.id === move.dice[0])?.face === 'wild';
            return `${force > 0 ? `Pull · +${force} Force` : 'Pull'}${wild ? ` · Wild → ${Axis.faceName(element!)}` : ''}`;
        }
        case 'seed': {
            // v3.16: the piece the allies around it make; before, a Rune.
            const made = Axis.seeds(s) && move.target ? Axis.seedOf(s, s.turn, move.target) : null;
            return made ? `Seed ${/^[aeiou]/i.test(made.tier) ? 'an' : 'a'} ${TIER_NAME[made.tier]} on ${at} · ${seedCountText(s.options, made)}` : `Seed a Rune on ${at}`;
        }
        case 'spar':
            return `Seed a Spar on ${at}`;
        case 'warpSquare':
            return `Warp ${at} · ${moveResult(s, move)}`;
        case 'nuke':
            return `Nuke ${at} · +${move.target ? Axis.nukeForceOf(s, s.turn, move.target) : 0} Force`;
        case 'grow':
            // v3.15: a Grow on an empty square makes a Rune.
            if (move.mark === 'grow-new') return `Grow a Rune on ${at}`;
            return `Grow ${at} · ${moveResult(s, move)}`.replace(/ · $/, '');
        case 'warp':
            return `Warp ${at} → ${move.to ? Axis.coordName(move.to) : ''}`;
        default:
            return `${MOVE_UI[move.kind].name} ${at} · ${moveResult(s, move)}`.replace(/ · $/, '');
    }
}

/**
 * What a Grow or Hack does to its piece: "Rune → Spar", "Rune breaks",
 * "Spar chips", or a chipped Atom's "Atom → Spar, still chipped". Empty for
 * any other move.
 */
export function moveResult(s: Axis.State, move: Move): string {
    // A Warp turns its square to the die's element: "Water → Fire".
    if (move.kind === 'warpSquare' && move.target) {
        const face = s.dice.find(d => d.id === move.dice[0])?.face;
        return face ? `${Axis.faceName(s.board[move.target.row][move.target.col].element)} → ${Axis.faceName(face)}` : '';
    }
    const piece = move.target ? s.board[move.target.row][move.target.col].piece : null;
    if (!piece || (move.kind !== 'hack' && move.kind !== 'grow')) return '';
    if (move.mark === 'hack-from') return `Hacks ${Axis.hackTargets(s, s.turn, move.target!).map(Axis.coordName).join(', ')}`;
    if (move.mark === 'chip') return `${TIER_NAME[piece.tier]} chips`;
    // Grow by tier: an Atom goes nova; a Rune just rises, a Spar also sends + rays, a Core + and ×.
    if (move.mark === 'grow-atom') return s.options.growByTier ? 'goes nova' : '+ rays';
    const change = tierChange(s.options, move.kind, piece.tier);
    if (move.kind === 'grow' && s.options.growByTier && piece.tier !== 'rune') return `${change} · ${piece.tier === 'spar' ? '+ rays' : '+ and × rays'}`;
    const stays = move.kind === 'hack' && piece.chipped && piece.tier !== 'rune' && s.options.chipsPersist;
    return `${change}${stays ? ', still chipped' : ''}`;
}

/** The tiers a piece climbs under `o`: "Rune → Spar → Core → Atom". */
export const tierLadder = (o: Axis.Options): string => (o.tiers === 4 ? 'Rune → Spar → Core → Atom' : 'Rune → Spar → Atom');

/** A piece of `tier` Grew or Hacked (down a tier) under `options`: "Spar → Core", "Atom → Core", "Rune voided". */
export function tierChange(options: Axis.Options, use: 'grow' | 'hack', tier: Axis.Tier): string {
    const to = use === 'grow' ? Axis.tierUp(options, tier) : Axis.tierDown(options, tier);
    if (!to) return use === 'hack' ? `${TIER_NAME[tier]} voided` : '';
    return `${TIER_NAME[tier]} → ${TIER_NAME[to]}`;
}

const TIER_NAME = Axis.TIER_NAME;
