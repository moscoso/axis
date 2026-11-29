import { Meridian, PlayerSide } from 'axis-models';
import { ATTACK_COLOR, CAST_COLOR, EVOLVE_COLOR, FORCE_COLOR, WARP_COLOR, CRACK_COLOR } from '../world/mark-colors';

/**
 * Words and summaries for the 3D HUD, derived only from engine state and
 * events: the pieces are Runes, Gems and Atoms; the actions are Cast, Evolve
 * (any climb), Attack (any knock-down), Warp and Pull, each in its color from
 * `mark-colors.ts`; the tug-of-war track is the Force.
 */

/** The Material symbol for each die face, and for each side (their sigils). The Wild is drawn by `HudFace`. */
export const ICON: Record<Meridian.Face | PlayerSide, string> = {
    fire: 'local_fire_department',
    water: 'water_drop',
    earth: 'landscape',
    air: 'air',
    wild: 'contrast',
    light: 'light_mode',
    dark: 'dark_mode',
};

/** A face's color as a CSS value, for `--el`. The Wild is a pale gold, neither side's color. */
export const faceColor = (face: Meridian.Face): string => (face === 'wild' ? 'var(--color-wild, #e9dcb8)' : `var(--color-${face})`);

/** A side's color as a CSS value. */
const sideColor = (side: PlayerSide): string => `var(--color-${side})`;

const article = (name: string): string => (/^[AEIOU]/.test(name) ? 'an' : 'a');

const WIN_REASON: Record<Meridian.WinReason, string> = {
    forcebreak: 'Forcebreak',
    atoms: 'Atoms',
    atommate: 'Atommate',
};

const { faceName, sideName, coordName, forceText } = Meridian;

/** What a die does to the piece it is used on, as the summary's verb. */
const USE_VERB: Record<Meridian.DieUse, string> = {
    evolve: 'Evolves',
    attack: 'Attacks',
    strike: 'Strikes from',
};

const TIER_NAME: Record<Meridian.Tier, string> = { rune: 'Rune', gem: 'Gem', atom: 'Atom' };

/** One line on what a die does, for lists of dice. */
export function dieBrief(s: Meridian.State, face: Meridian.Face): string {
    const on = Meridian.isElement(face) ? `on ${faceName(face)}` : 'anywhere';
    if (!s.options.castOnElement) return `Cast a Rune anywhere · Evolve yours or Attack theirs ${on} · pair: Cast a Gem`;
    return `Cast a Rune, Evolve yours or Attack theirs ${on} · pair: Cast a Gem`;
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
export function dieDetail(s: Meridian.State, face: Meridian.Face): DetailLine[] {
    const o = s.options;
    const line = (color: string, label: string, text: string): DetailLine => ({ label, color, text });
    // " on Fire", or "" for a Wild, which goes anywhere.
    const on = Meridian.isElement(face) ? ` on ${faceName(face)}` : '';
    const where = on || ' anywhere';
    // A Gem needs both of the dice in hand, as a pair.
    const held = s.dice.filter(d => d.owner === s.turn && !d.used);
    const pair = held.length === 2 ? Meridian.pairOf(held[0].face, held[1].face) : null;
    const element = o.castOnElement;
    const gemWhere = !element || pair === 'any' ? 'any empty square' : `an empty ${pair ? faceName(pair) : ''} square`;
    const gem =
        held.length !== 2
            ? []
            : pair
              ? [line(CAST_COLOR, 'Cast', `a Gem with both dice as a pair, on ${gemWhere}. It pulses.`)]
              : [plain("Your two dice don't pair, so they can't Cast a Gem (two of an element, or one with a Wild).")];
    const runeWhere = !element || !on ? 'any empty square' : `an empty${on.replace(' on', '')} square`;
    const warp = o.warpForce > 0 ? [line(WARP_COLOR, 'Warp', `your Atom${where}: it is sacrificed for ${o.warpForce} Force.`)] : [];
    const strike = o.strike
        ? [line(ATTACK_COLOR, 'Strike', `your Atom${where}: it fires its × rays, as an Atom's pulse, and stays. Only when a ray would hit.`)]
        : [];
    const pull = [plain(`Pull: instead, this die pulls the Force ${Meridian.pullForceOf(o, 1)} toward you (both your dice at once: ${Meridian.pullForceOf(o, 2)}).`)];
    const lines: DetailLine[] = [
        line(CAST_COLOR, 'Cast', `a Rune on ${runeWhere}. It pulses.`),
        ...gem,
        line(EVOLVE_COLOR, 'Evolve', `your Rune or Gem${where} one tier up, then it pulses as its new tier.`),
        o.damage === 'toughness'
            ? line(ATTACK_COLOR, 'Attack', `any piece of theirs${where}: a hit for ${o.dieDamage ?? 1}. A Rune breaks; a Gem drops a tier after ${Meridian.toughness('toughness', 'gem')} hits, an Atom after ${Meridian.toughness('toughness', 'atom')} (cracks show how many it has taken).`)
            : line(ATTACK_COLOR, 'Attack', `any piece of theirs${where} one tier down: Atom → Gem → Rune, and a Rune breaks.`),
        ...strike,
        ...warp,
        plain(
            `Pulse: + evolves your pieces; ${o.damage === 'toughness' ? '× hits every piece of theirs it reaches, from any tier: a higher tier knocks a lower one down at once, anything else cracks it' : "× attacks theirs of a lower tier only (a Rune's × does nothing)"}.${o.conduction ? ' Rays pass through your Atoms.' : ''}${o.wrapPulses ? ' Rays wrap round the edges.' : ''}`
        ),
        plain(`Force: ${forceMovers(o)} move it, ${o.attackForce} a ${o.damage === 'toughness' ? 'hit' : 'knock-down'}. ${o.forceTarget} on your side wins (Forcebreak).`),
        ...pull,
    ];
    if (o.atommate) lines.push(plain('Atommate: four of your Atoms in a row, column or long diagonal win.'));
    return lines;
}

/** What moves the Force under these options: "attacks and Pulls", "attacks, Warps and Pulls"… */
function forceMovers(o: Meridian.Options): string {
    const others = [o.warpForce > 0 ? 'Warps' : '', o.pullForce > 0 ? 'Pulls' : ''].filter(Boolean);
    if (!others.length) return 'only attacks';
    return others.length === 1 ? `attacks and ${others[0]}` : `attacks, ${others[0]} and ${others[1]}`;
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
export function summarize(events: readonly Meridian.MeridianEvent[] | undefined): MoveSummary | null {
    if (!events) return null;
    let player: PlayerSide | null = null;
    let action = '';
    const chips: MoveChip[] = [];
    const decide = (who: PlayerSide, text: string) => {
        player = who;
        action = text;
    };
    const attack = (text: string, strong = false) => chips.push({ text, color: ATTACK_COLOR, strong });
    for (const e of events) {
        if (action && (e.type === 'Turn Started' || e.type === 'Cycle Started')) break;
        switch (e.type) {
            case 'Die Drafted': {
                const { player: who, face, forced } = e.payload;
                if (!action) decide(who, `Drafts ${faceName(face)}`);
                else if (forced) chips.push({ text: `${sideName(who)} takes the last die, ${faceName(face)}`, color: faceColor(face) });
                break;
            }
            case 'Piece Cast': {
                const { player: who, position, element, wild, tier } = e.payload;
                if (tier === 'gem') {
                    // A pair Casts a Gem.
                    decide(who, `Casts a Gem on ${coordName(position)}`);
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
                decide(who, `${USE_VERB[use]} ${coordName(position)} with ${faceName(face)}`);
                break;
            }
            case 'Piece Evolved': {
                // An Evolve with a die is the action itself, so its chip only says the result.
                const { cause, position, to } = e.payload;
                if (to === 'atom') chips.push({ text: cause === 'direct' ? 'Gem → Atom · pulses' : `${coordName(position)} evolves: Gem → Atom`, color: EVOLVE_COLOR, strong: true });
                else chips.push({ text: cause === 'direct' ? 'Rune → Gem · pulses' : `Evolves ${coordName(position)} · Rune → Gem`, color: EVOLVE_COLOR });
                break;
            }
            case 'Piece Attacked': {
                // A die's Attack names its square already; a ray's says where it hit.
                const { cause, position, from, to } = e.payload;
                const result = to ? `${TIER_NAME[from]} → ${TIER_NAME[to]}` : `the ${TIER_NAME[from]} breaks`;
                attack(cause === 'direct' ? result.charAt(0).toUpperCase() + result.slice(1) : `Attacks ${coordName(position)} · ${result}`, from !== 'gem');
                break;
            }
            case 'Piece Cracked': {
                // A hit short of a knock-down: how many it has taken, of how many.
                const { cause, position, tier, cracks, toughness } = e.payload;
                const text = `${TIER_NAME[tier]} cracks · ${cracks} of ${toughness}`;
                chips.push({ text: cause === 'direct' ? text : `Cracks ${coordName(position)} · ${cracks} of ${toughness}`, color: CRACK_COLOR });
                break;
            }
            case 'Atom Warped': {
                const { player: who, face, position } = e.payload;
                decide(who, `Warps the Atom on ${coordName(position)}`);
                chips.push({ text: `${faceName(face)} die`, color: WARP_COLOR });
                break;
            }
            case 'Pulse Fired': {
                // How the rays ran through Atoms.
                const rays = e.payload.rays ?? [];
                const through = rays.reduce((n, r) => n + Meridian.atomsPassed(r), 0);
                const blocked = rays.filter(r => r.end === 'blocked').length;
                if (through) chips.push({ text: `Passes through ${through} Atom${through === 1 ? '' : 's'}`, color: sideColor(e.payload.player) });
                if (blocked) chips.push({ text: `${blocked} ray${blocked === 1 ? '' : 's'} blocked by an Atom` });
                break;
            }
            case 'Dice Pulled': {
                const { player: who, faces, force } = e.payload;
                decide(who, `Pulls +${force} with ${faces.map(faceName).join(' and ')}`);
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
