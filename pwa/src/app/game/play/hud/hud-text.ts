import { Axis, PlayerSide } from 'axis-models';
import { pullText, SEED_SOURCE, SEED_TIERS, TIER_LADDER } from '../../moves';
import { HACK_COLOR, SEED_COLOR, GROW_COLOR, FORCE_COLOR, NUKE_COLOR, NOVA_COLOR, SPIN_COLOR } from '../world/mark-colors';

/**
 * Words and summaries for the 3D HUD, derived only from engine state and
 * events: the pieces are Runes, Spars, Cores and Atoms; the moves are Seed
 * (a new piece), Grow (a climb, and the rays its tier sends), Nuke and Pull,
 * each in its color from `mark-colors.ts`; the tug-of-war track is the Force.
 */

/** The Material symbol for each die face, and for each side (their sigils). The Wild is drawn by `HudFace`. */
export const ICON: Record<Axis.Face | PlayerSide, string> = {
    fire: 'local_fire_department',
    water: 'water_drop',
    earth: 'landscape',
    air: 'air',
    wild: 'contrast',
    spin: 'rotate_right',
    light: 'light_mode',
    dark: 'dark_mode',
};

/** A face's color as a CSS value, for `--el`. The Wild is a pale gold, neither side's color; the Spin, a turn's brass. */
export const faceColor = (face: Axis.Face): string =>
    face === 'wild' ? 'var(--color-wild, #e9dcb8)' : face === 'spin' ? `var(--color-spin, ${SPIN_COLOR})` : `var(--color-${face})`;

/** A side's color as a CSS value. */
const sideColor = (side: PlayerSide): string => `var(--color-${side})`;

const WIN_REASON: Record<Axis.WinReason, string> = {
    forcebreak: 'Forcebreak',
    atoms: 'Atoms',
    atommate: 'Atommate',
};

const { faceName, sideName, coordName, forceText } = Axis;

const TIER_NAME = Axis.TIER_NAME;

/** One line on what a die does, for lists of dice. */
export function dieBrief(s: Axis.State, face: Axis.Face): string {
    const pieces = Axis.pullsPieces(s);
    if (face === 'spin') return `Spin your piece’s quadrant · ${pieces ? 'Pull a piece of yours' : 'Pull 1'} · with a Spin or a Wild: a half turn`;
    const on = Axis.isElement(face) ? `on ${faceName(face)}` : 'anywhere';
    return pieces ? `Seed an empty square · Grow or Pull yours ${on}` : `Seed an empty square · Grow yours ${on} · Pull · pair: Nuke`;
}

/** One line of the selected die's detail: an action's name in its color, then what it does. */
export interface DetailLine {
    label?: string;
    color?: string;
    text: string;
}

const plain = (text: string): DetailLine => ({ text });

/**
 * What the selected die does, one line per move. The square decides: an
 * empty one is Seeded and your piece Grown (by its tier); no die goes on
 * theirs. The last lines say how rays work, what moves the Force and how to
 * win.
 */
export function dieDetail(s: Axis.State, face: Axis.Face): DetailLine[] {
    const o = s.options;
    const line = (color: string, label: string, text: string): DetailLine => ({ label, color, text });
    const where = Axis.isElement(face) ? ` on ${faceName(face)}` : ' anywhere';
    const why = Axis.whyNoPull(s, s.turn, face);
    const now = Axis.pullOf(s, s.turn, face);
    const nowText = why ? ` Now: ${why}` : now ? ` Now: +${now.force}${face === 'wild' && now.element ? ` (${faceName(now.element)})` : ''}.` : '';
    const second = face === 'wild' ? "with any second die of the piece's element, or another Wild" : `with a second ${faceName(face)} die or a Wild`;
    const conduct = o.conduct === 'rise' ? ' (a + ray lifts your Core to an Atom as it passes)' : '';
    // Spending pieces, Pulls alone move the Force: no Nukes, and Atoms don't pull.
    const pieces = Axis.pullsPieces(s);
    const forceLine = plain(`Force: ${pieces ? 'only Pulls move it' : 'Pulls, Atoms pulling and Nukes move it'}. ${o.forceTarget} on your side wins (Forcebreak).`);
    const spin = line(
        SPIN_COLOR,
        'Spin',
        face === 'spin'
            ? 'any piece of yours: its quadrant turns a quarter turn clockwise, squares and pieces together, and the piece acts from where it lands, by its tier, without rising. With a second Spin or a Wild (both at once, your first dice of the cycle): a half turn.'
            : 'with a Spin die (both at once, your first dice of the cycle): any piece of yours turns its quadrant a half turn, and acts from where it lands.'
    );
    if (face === 'spin') {
        return [
            spin,
            plain('A Spin never Nukes, and it Seeds and Grows nothing. It can complete an Atommate.'),
            plain(`Pull: ${pullText(o)}${nowText}`),
            forceLine,
            plain('Atommate: four of your Atoms in a row, column or long diagonal win.'),
        ];
    }
    return [
        line(SEED_COLOR, 'Seed', `an empty square${where} takes a new piece, its tier by ${SEED_SOURCE}: ${SEED_TIERS}. It draws energy in: no rays, no Force.`),
        line(GROW_COLOR, 'Grow', `your piece${where} rises a tier (${TIER_LADDER}), and sends rays by the tier it was: a Rune + rays (yours beside it rise); a Spar or a Core + and × rays (theirs on the diagonals drop, a Rune is Void).`),
        line(NOVA_COLOR, 'Warp', `Grow your Atom${where}: it stays, and sends + and × rays that warp: off one edge, in at the other.`),
        ...(pieces
            ? []
            : [
                  line(
                      NUKE_COLOR,
                      'Nuke',
                      o.nuke === 'atom'
                ? `${second}: your Atom${where} goes nova, then it is gone, for 2 Force and a broken step off your side of the track (never below 4). Only Atoms can be Nuked.`
                          : `${second}: any piece of yours${where} goes nova, then it is gone, for Force by its tier (a Rune 0, a Spar 1, a Core 2, an Atom 2 and a broken step off your side of the track, never below 4).`
                  ),
              ]),
        ...(face === 'wild' ? [spin] : []),
        plain(`No die goes on their pieces: you strike with your pieces' rays. Your Cores and Atoms pass rays on to the next square${conduct}. Only an Atom's rays warp.`),
        ...(pieces || o.atomPull === 'off' ? [] : [plain('Atoms pull: a lifting ray at your Atom pulls the Force 1 toward you as it passes through, once for each Atom.')]),
        plain(`Pull: ${pullText(o)}${nowText}`),
        forceLine,
        ...(o.orbit === 'off' ? [] : [plain("Orbit: at each cycle's end the outer ring of squares turns one square clockwise with its pieces; it can complete an Atommate.")]),
        plain('Atommate: four of your Atoms in a row, column or long diagonal win.'),
    ];
}

export interface MoveChip {
    text: string;
    /** CSS color for an action, element or side, if the chip belongs to one. */
    color?: string;
    strong?: boolean;
}

/** One decision and what it caused, from the engine's own events. */
export interface MoveSummary {
    player: PlayerSide | null;
    action: string;
    chips: MoveChip[];
}

/**
 * Summarizes the first decision in `events` (a `State.lastEvents`): what was
 * done and every consequence through to the next decision, including forced
 * picks and the end of the game. Null when no decision is in it (a
 * new game's opening roll).
 */
export function summarize(events: readonly Axis.GameEvent[] | undefined): MoveSummary | null {
    if (!events) return null;
    let player: PlayerSide | null = null;
    let action = '';
    const chips: MoveChip[] = [];
    const decide = (who: PlayerSide, text: string) => {
        player = who;
        action = text;
    };
    const hack = (text: string, strong = false) => chips.push({ text, color: HACK_COLOR, strong });
    for (const e of events) {
        if (action && (e.type === 'Turn Started' || e.type === 'Cycle Started')) break;
        switch (e.type) {
            case 'Die Picked': {
                const { player: who, face, forced } = e.payload;
                if (!action) decide(who, `Picks ${faceName(face)}`);
                else if (forced) chips.push({ text: `${sideName(who)} takes ${faceName(face)}, no choice left`, color: faceColor(face) });
                break;
            }
            case 'Piece Seeded': {
                // The piece the allies around it make, drawing their energy in.
                const { player: who, position, element, wild, tier, allies } = e.payload;
                const n = allies.length;
                decide(who, `Seeds ${/^[aeiou]/i.test(tier) ? 'an' : 'a'} ${TIER_NAME[tier]} on ${coordName(position)} with ${wild ? 'a Wild' : faceName(element)}`);
                chips.push({ text: `${n} ${n === 1 ? 'ally' : 'allies'} draw${n === 1 ? 's' : ''} in · no rays`, color: SEED_COLOR, strong: tier === 'core' || tier === 'atom' });
                break;
            }
            case 'Die Used': {
                const { player: who, face, position, tier } = e.payload;
                decide(who, `Grows ${coordName(position)} with ${faceName(face)}`);
                // An Atom can't rise: a Grow on it fires rays that warp.
                if (tier === 'atom') chips.push({ text: 'Atom · rays warp', color: NOVA_COLOR });
                break;
            }
            case 'Piece Grown': {
                // A Grow with a die is the action itself, so its chip only says the result, and the rays its tier sends.
                const { cause, position, to } = e.payload;
                const from = Axis.TIERS[Axis.TIERS.indexOf(to) - 1];
                const rays = from === 'core' ? ' · + and × rays' : from === 'spar' ? ' · + rays' : '';
                if (to === 'atom') chips.push({ text: cause === 'direct' ? `Core → Atom${rays}` : `${coordName(position)} grows into an Atom`, color: GROW_COLOR, strong: true });
                else {
                    const change = `${TIER_NAME[from]} → ${TIER_NAME[to]}`;
                    chips.push({ text: cause === 'direct' ? `${change}${rays}` : `Grows ${coordName(position)} · ${change}`, color: GROW_COLOR });
                }
                break;
            }
            case 'Piece Hacked': {
                // A ray's drop says where it hit.
                const { position, from, to } = e.payload;
                const result = to ? `${TIER_NAME[from]} → ${TIER_NAME[to]}` : `the ${TIER_NAME[from]} is voided`;
                hack(`Hacks ${coordName(position)} · ${result}`, from !== 'spar');
                break;
            }
            case 'Atom Pulled':
                chips.push({ text: `↗ ${coordName(e.payload.position)} pulls`, color: FORCE_COLOR });
                break;
            case 'Ring Orbited':
                chips.push({ text: `The ring turns · ${e.payload.moves.length} moved` });
                break;
            case 'Quadrant Spun': {
                const { player: who, faces, squares, turns, to, tier } = e.payload;
                const names = squares.map(coordName).sort();
                decide(who, `Spins ${names[0]}–${names[3]} ${turns === 2 ? 'a half turn' : 'a quarter turn'} with ${faces.map(faceName).join(' and ')}`);
                chips.push({ text: `↻ the ${TIER_NAME[tier]} acts from ${coordName(to)}${tier === 'atom' ? ' · rays warp' : ''}`, color: SPIN_COLOR });
                break;
            }
            case 'Force Step Broken':
                chips.push({ text: `Breaks a Force step · wins at ${e.payload.target}`, color: NUKE_COLOR, strong: true });
                break;
            case 'Atom Nuked': {
                const { player: who, faces, position, force, tier } = e.payload;
                decide(who, `Nukes the ${TIER_NAME[tier ?? 'atom']} on ${coordName(position)}`);
                const dice = faces.length === 1 ? faceName(faces[0]) : faces[0] === faces[1] ? `two ${faceName(faces[0])} dice` : faces.map(faceName).join(' + ');
                chips.push({ text: `+${force} Force · ${dice}`, color: NUKE_COLOR, strong: true });
                break;
            }
            case 'Turn Passed':
                chips.push({ text: `${sideName(e.payload.player)} has no move and passes`, color: sideColor(e.payload.player) });
                break;
            case 'Dice Pulled': {
                const { player: who, faces, force, element, position, tier } = e.payload;
                const from = element && faces.length === 1 && faces[0] === 'wild' ? ` (${faceName(element)})` : '';
                const piece = position && tier ? ` the ${TIER_NAME[tier]} off ${coordName(position)}` : '';
                decide(who, `Pulls${piece} +${force} with ${faces.map(faceName).join(' and ')}${from}`);
                break;
            }
            case 'Force Moved':
                chips.push({ text: `Force → ${forceText(e.payload.to)}`, color: FORCE_COLOR });
                break;
            case 'Game Ended': {
                const { winner, reason, atoms: count } = e.payload;
                const tally = reason === 'atoms' && count ? ` ${count.light}–${count.dark}` : '';
                const text = winner === 'draw' ? `The game is a draw${tally}` : `${sideName(winner)} wins by ${WIN_REASON[reason]}${tally}`;
                chips.push({ text, color: winner === 'draw' ? undefined : sideColor(winner), strong: true });
                break;
            }
            default:
                break;
        }
    }
    return action ? { player, action, chips } : null;
}
