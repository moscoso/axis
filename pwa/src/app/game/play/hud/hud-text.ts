import { Axis, PlayerSide } from 'axis-models';
import { knockText, pullText, tierLadder } from '../../moves';
import { ATTACK_COLOR, CAST_COLOR, EVOLVE_COLOR, FORCE_COLOR, HEAL_COLOR, NUKE_COLOR, SHIFT_COLOR, WARP_COLOR, CRACK_COLOR } from '../world/mark-colors';

/**
 * Words and summaries for the 3D HUD, derived only from engine state and
 * events: the pieces are Runes, Spars, Cores and Atoms, healthy or cracked; the
 * actions are Cast, Evolve (any climb), Attack (a crack or a knock-down), Warp
 * and Pull, each in its color from `mark-colors.ts`; the tug-of-war track is
 * the Force.
 */

/** The Material symbol for each die face, and for each side (their sigils). The Wild is drawn by `HudFace`. */
export const ICON: Record<Axis.Face | PlayerSide, string> = {
    fire: 'local_fire_department',
    water: 'water_drop',
    earth: 'landscape',
    air: 'air',
    wild: 'contrast',
    light: 'light_mode',
    dark: 'dark_mode',
};

/** A face's color as a CSS value, for `--el`. The Wild is a pale gold, neither side's color. */
export const faceColor = (face: Axis.Face): string => (face === 'wild' ? 'var(--color-wild, #e9dcb8)' : `var(--color-${face})`);

/** A side's color as a CSS value. */
const sideColor = (side: PlayerSide): string => `var(--color-${side})`;

const WIN_REASON: Record<Axis.WinReason, string> = {
    forcebreak: 'Forcebreak',
    atoms: 'Atoms',
    atommate: 'Atommate',
};

const { faceName, sideName, coordName, forceText } = Axis;


const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

const TIER_NAME = Axis.TIER_NAME;

/** One line on what a die does, for lists of dice. */
export function dieBrief(s: Axis.State, face: Axis.Face): string {
    const on = Axis.isElement(face) ? `on ${faceName(face)}` : 'anywhere';
    if (!s.options.castOnElement) return `Cast a Rune anywhere · Evolve yours or Attack theirs ${on} · pair: Cast a Spar`;
    return `Cast a Rune, Evolve yours or Attack theirs ${on} · pair: Cast a Spar`;
}

/** One line of the selected die's detail: an action's name in its color, then what it does. */
export interface DetailLine {
    label?: string;
    color?: string;
    text: string;
}

const plain = (text: string): DetailLine => ({ text });

/**
 * What the selected die does, one line per action. The square decides: an
 * empty one is Cast on, your piece is Evolved and theirs Attacked. The last
 * lines say how pulses work, what moves the Force and how to win.
 */
export function dieDetail(s: Axis.State, face: Axis.Face): DetailLine[] {
    const o = s.options;
    const line = (color: string, label: string, text: string): DetailLine => ({ label, color, text });
    // " on Fire", or "" for a Wild, which goes anywhere.
    const on = Axis.isElement(face) ? ` on ${faceName(face)}` : '';
    const where = on || ' anywhere';
    // A Gem needs both of the dice in hand, as a pair.
    const held = s.dice.filter(d => d.owner === s.turn && !d.used);
    const pair = held.length === 2 ? Axis.pairOf(held[0].face, held[1].face) : null;
    const element = o.castOnElement;
    const gemWhere = !element || pair === 'any' ? 'any empty square' : `an empty ${pair ? faceName(pair) : ''} square`;
    const gem =
        held.length !== 2 || !o.gemCast
            ? []
            : pair
              ? [line(CAST_COLOR, 'Cast', `a Spar with both dice as a pair, on ${gemWhere}. It pulses.`)]
              : [plain("Your two dice don't pair, so they can't Cast a Spar (two of an element, or one with a Wild).")];
    const runeWhere = !element || !on ? 'any empty square' : `an empty${on.replace(' on', '')} square`;
    const warp =
        o.warpForce <= 0
            ? []
            : o.warpAnyTier
              ? [line(WARP_COLOR, 'Warp', `your piece${where}: it is sacrificed for Force (a Rune 1, a Spar 2${o.tiers === 4 ? ', a Core 3' : ''}, an Atom ${o.warpForce}).`)]
              : [line(WARP_COLOR, 'Warp', `your Atom${where}, cracked or not: it is sacrificed for ${o.warpForce} Force.`)];
    // A Nuke: this die alone, or with a second die, by nukeDice.
    const nukeDice: Record<Axis.Options['nukeDice'], string> = {
        single: 'this die',
        doubles: face === 'wild' ? 'two dice of one element' : `this and a second ${faceName(face)} die`,
        flexible: 'this and any second die',
        enhanced: 'this die (with a second of its element, the blast too)',
    };
    const nukeForce = o.nukeStrength === 'flat' ? `${o.nukeForce} Force` : `1 Force and 1 more for each ${o.cracks ? 'healthy ' : ''}piece of yours beside it${o.nukeCracks ? ' (they crack)' : ''}`;
    const nuke =
        o.nuke && (face !== 'wild' || o.nukeWild || o.nukeDice !== 'doubles')
            ? [line(NUKE_COLOR, 'Nuke', `${nukeDice[o.nukeDice]} on your ${o.cracks ? 'healthy ' : ''}Atom${where}: it is sacrificed for ${nukeForce}.${o.nukeBlast ? ' Its × rays blast theirs.' : ''}`)]
            : [];
    // A Shift takes this die and a Wild (or two Wilds), by shiftDice.
    const shift =
        o.shift && (o.shiftDice !== 'wilds' || face === 'wild')
            ? [line(SHIFT_COLOR, 'Shift', `${face === 'wild' ? `with another Wild, any ${o.cracks ? 'healthy ' : ''}piece of yours` : `with a Wild${o.shiftDice === 'pair' ? ` (or a second ${faceName(face)} die)` : ''}, your ${o.cracks ? 'healthy ' : ''}piece${where}`} moves one square onto an empty square. No pulse, no Force.`)]
            : [];
    // What this die would Pull right now, or why it can't.
    const why = Axis.whyNoPull(s, s.turn, face);
    const now = Axis.pullOf(s, s.turn, face);
    const nowText = why ? ` Now: ${why}` : now ? ` Now: +${now.force}${face === 'wild' && now.element ? ` (${faceName(now.element)})` : ''}.` : '';
    const attack =
        o.cracks && o.dieAttack === 'crack'
            ? `any piece of theirs${where}: a healthy one cracks; a cracked one breaks a tier down (a Rune is gone).`
            : `any piece of theirs${where} one tier down: ${tierLadder(o).split(' → ').reverse().join(' → ')}, and a Rune breaks.`;
    const cross =
        o.pulseReach === 'equal'
            ? '× knocks theirs of its tier or lower down a tier; a higher one stands'
            : o.pulseReach === 'any'
              ? o.cracks
                  ? '× hits theirs of any tier: a higher tier breaks a healthy lower one at once, anything else cracks it, and a cracked piece breaks'
                  : '× knocks theirs of any tier down a tier'
              : "× attacks theirs of a lower tier only (a Rune's × does nothing)";
    const lines: DetailLine[] = [
        line(CAST_COLOR, 'Cast', `a Rune on ${runeWhere}. It pulses.`),
        ...gem,
        line(EVOLVE_COLOR, 'Evolve', `your ${o.cracks ? 'healthy ' : ''}piece${where} one tier up (${tierLadder(o)}), then it pulses as its new tier.`),
        line(ATTACK_COLOR, 'Attack', attack),
        ...warp,
        ...nuke,
        ...shift,
        plain(
            `Pulse: + evolves your ${o.cracks ? 'healthy pieces and heals your cracked ones' : 'pieces'}; ${cross}.${o.conduction ? ` Rays pass through your ${o.crackedConduct || !o.cracks ? '' : 'healthy '}Atoms.` : ''}${o.wrapPulses ? ' Rays wrap round the edges.' : ''}`
        ),
        plain(`Force: ${forceMovers(o)} move it (${knockText(o)}). ${o.forceTarget} on your side wins (Forcebreak).`),
        plain(`Pull: ${pullText(o)}${nowText}`),
    ];
    if (o.atommate) lines.push(plain(`Atommate: four of your ${o.atommateHealthy ? 'healthy ' : ''}Atoms in a row, column or long diagonal win.`));
    return lines;
}

/** What moves the Force under these options: "Breaks, Warps and Pulls", "only Pulls"… */
function forceMovers(o: Axis.Options): string {
    const movers = [o.attackForce > 0 ? 'Breaks' : '', o.warpForce > 0 ? 'Warps' : '', o.nuke ? 'Nukes' : '', o.pull !== 'flat' || o.pullForce > 0 ? 'Pulls' : ''].filter(Boolean);
    if (!movers.length) return 'nothing';
    return movers.length === 1 ? `only ${movers[0]}` : `${movers.slice(0, -1).join(', ')} and ${movers.at(-1)}`;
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
    const attack = (text: string, strong = false) => chips.push({ text, color: ATTACK_COLOR, strong });
    // The tier a die was used on, for the Evolve that follows it.
    let usedTier: Axis.Tier | null = null;
    for (const e of events) {
        if (action && (e.type === 'Turn Started' || e.type === 'Cycle Started')) break;
        switch (e.type) {
            case 'Die Drafted': {
                const { player: who, face, forced } = e.payload;
                if (!action) decide(who, `Drafts ${faceName(face)}`);
                else if (forced) chips.push({ text: `${sideName(who)} takes ${faceName(face)}, no choice left`, color: faceColor(face) });
                break;
            }
            case 'Piece Cast': {
                const { player: who, position, element, wild, tier } = e.payload;
                if (tier === 'gem') {
                    // A pair Casts a Gem.
                    decide(who, `Casts a Spar on ${coordName(position)}`);
                    chips.push({ text: `${wild ? 'Two Wilds' : `${faceName(element)} pair`} · both dice · pulses`, color: CAST_COLOR, strong: true });
                    break;
                }
                // One die always Casts a Rune.
                decide(who, `Casts ${wild ? 'a Wild' : faceName(element)} on ${coordName(position)}`);
                chips.push({ text: 'Rune · pulses', color: CAST_COLOR });
                break;
            }
            case 'Die Used': {
                const { player: who, face, position, use } = e.payload;
                usedTier = e.payload.tier;
                decide(who, `${capitalize(Axis.DIE_USE_VERB[use])} ${coordName(position)} with ${faceName(face)}`);
                break;
            }
            case 'Piece Evolved': {
                // An Evolve with a die is the action itself, so its chip only says the result.
                const { cause, position, to } = e.payload;
                if (to === 'atom') chips.push({ text: cause === 'direct' ? `${TIER_NAME[usedTier ?? 'core']} → Atom · pulses` : `${coordName(position)} evolves into an Atom`, color: EVOLVE_COLOR, strong: true });
                else {
                    const change = `${TIER_NAME[to === 'core' ? 'gem' : 'rune']} → ${TIER_NAME[to]}`;
                    chips.push({ text: cause === 'direct' ? `${change} · pulses` : `Evolves ${coordName(position)} · ${change}`, color: EVOLVE_COLOR });
                }
                break;
            }
            case 'Piece Attacked': {
                // A die's Attack names its square already; a ray's says where it hit.
                const { cause, position, from, to, cracked } = e.payload;
                const result = to ? `${TIER_NAME[from]} → ${TIER_NAME[to]}${cracked ? ', still cracked' : ''}` : `the ${TIER_NAME[from]} breaks`;
                attack(cause === 'direct' ? result.charAt(0).toUpperCase() + result.slice(1) : `Attacks ${coordName(position)} · ${result}`, from !== 'gem');
                break;
            }
            case 'Piece Cracked': {
                // A hit that cracks a healthy piece: the next one breaks it.
                const { cause, position, tier } = e.payload;
                chips.push({ text: cause === 'direct' ? `${TIER_NAME[tier]} cracks` : `Cracks ${coordName(position)} · ${TIER_NAME[tier]}`, color: CRACK_COLOR });
                break;
            }
            case 'Piece Healed': {
                const { position, tier } = e.payload;
                chips.push({ text: `Heals ${coordName(position)} · ${TIER_NAME[tier]}`, color: HEAL_COLOR });
                break;
            }
            case 'Piece Warped': {
                const { player: who, face, position, tier } = e.payload;
                decide(who, `Warps the ${TIER_NAME[tier]} on ${coordName(position)}`);
                chips.push({ text: `${faceName(face)} die`, color: WARP_COLOR });
                break;
            }
            case 'Atom Nuked': {
                const { player: who, faces, position, force } = e.payload;
                decide(who, `Nukes the Atom on ${coordName(position)}`);
                const dice = faces.length === 1 ? faceName(faces[0]) : faces[0] === faces[1] ? `two ${faceName(faces[0])} dice` : faces.map(faceName).join(' + ');
                chips.push({ text: `+${force} Force · ${dice}`, color: NUKE_COLOR, strong: true });
                break;
            }
            case 'Piece Shifted': {
                const { player: who, from, to, tier, faces, swapped } = e.payload;
                decide(who, `Shifts ${coordName(from)} → ${coordName(to)}`);
                chips.push({ text: `${TIER_NAME[tier]} · ${faces.map(faceName).join(' + ')}${swapped ? ` · swaps the ${TIER_NAME[swapped]}` : ''}`, color: SHIFT_COLOR });
                break;
            }
            case 'Energy Drained':
                chips.push({ text: `Drains ${coordName(e.payload.position)}${e.payload.cracked ? ' · cracks' : ''}`, color: NUKE_COLOR });
                break;
            case 'Turn Passed':
                chips.push({ text: `${sideName(e.payload.player)} has no move and passes`, color: sideColor(e.payload.player) });
                break;
            case 'Pulse Fired': {
                // How the rays ran through Atoms.
                const rays = e.payload.rays ?? [];
                const through = rays.reduce((n, r) => n + Axis.atomsPassed(r), 0);
                const blocked = rays.filter(r => r.end === 'blocked').length;
                if (through) chips.push({ text: `Passes through ${through} Atom${through === 1 ? '' : 's'}`, color: sideColor(e.payload.player) });
                if (blocked) chips.push({ text: `${blocked} ray${blocked === 1 ? '' : 's'} blocked by an Atom` });
                break;
            }
            case 'Dice Pulled': {
                const { player: who, faces, force, element } = e.payload;
                const from = element && faces.length === 1 && faces[0] === 'wild' ? ` (${faceName(element)})` : '';
                decide(who, `Pulls +${force} with ${faces.map(faceName).join(' and ')}${from}`);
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
