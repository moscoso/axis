import { Meridian, PlayerSide } from 'axis-models';
import { ACTION_COLOR } from '../world/mark-colors';

/**
 * Words and summaries for the 3D HUD, derived only from engine state and
 * events. They speak the players' names: the pieces are Runes, Gems and Atoms
 * (the engine's Exhausted Runes, Charged Runes and Crystals); the actions are
 * Cast, Evolve (any climb), Attack (any knock-down), Warp and Pass, each in
 * its color from `mark-colors.ts`. The tug-of-war track (the engine's Rift)
 * is the Force.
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
    'rift-break': 'Forcebreak',
    crystals: 'Atoms',
    alignment: 'Atommate',
};

const { faceName, sideName, coordName, laneText } = Meridian;

/** What a die does to the piece it is used on, as the summary's verb. Every climb is an Evolve, every knock-down an Attack. */
const TARGET_VERB: Record<Meridian.TargetEffect, string> = {
    activate: 'Evolves',
    forge: 'Evolves',
    crack: 'Attacks',
    strike: 'Attacks',
    shatter: 'Attacks',
};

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
    const line = (kind: keyof typeof ACTION_COLOR, label: string, text: string): DetailLine => ({ label, color: ACTION_COLOR[kind], text });
    // " on Fire", or "" for a Wild, which goes anywhere.
    const on = Meridian.isElement(face) ? ` on ${faceName(face)}` : '';
    const where = on || ' anywhere';
    // A Gem needs both of the dice in hand, as a pair.
    const held = s.dice.filter(d => d.owner === s.turn && !d.used);
    const pair = held.length === 2 ? Meridian.pairOf(s, held[0].face, held[1].face) : null;
    const element = o.castOnElement;
    const gemWhere = !element || pair === 'any' ? 'any empty square' : `an empty ${pair ? faceName(pair) : ''} square`;
    const gem =
        held.length !== 2
            ? []
            : pair
              ? [line('resonate', 'Cast', `a Gem with both dice as a pair, on ${gemWhere}. It pulses.`)]
              : [plain("Your two dice don't pair, so they can't Cast a Gem (two of an element, or one with a Wild).")];
    const runeWhere = !element || !on ? 'any empty square' : `an empty${on.replace(' on', '')} square`;
    const pass = o.passForce > 0 ? [plain(`Pass: with no move at all, every die you hold is spent for ${o.passForce} Force each.`)] : [];
    const lines: DetailLine[] = [
        line('inscribe', 'Cast', `a Rune on ${runeWhere}. It pulses.`),
        ...gem,
        line('activate', 'Evolve', `your Rune or Gem${where} one tier up, then it pulses as its new tier.`),
        line('strike', 'Attack', `any piece of theirs${where} one tier down: Atom → Gem → Rune, and a Rune breaks.`),
        plain(`Pulse: + evolves your pieces; × attacks theirs of a lower tier only (a Rune's × does nothing).${o.conduction ? ' Rays pass through your Atoms.' : ''}`),
        plain(`Force: ${forceMovers(o)} move it, ${o.strikeRift} a knock-down. ${o.riftTarget} on your side wins (Forcebreak).`),
        ...pass,
    ];
    if (o.alignmentWin) lines.push(plain('Atommate: four of your Atoms in a row, column or long diagonal win.'));
    return lines;
}

/** What moves the Force under these options: "only attacks", "attacks and Warps", "attacks, Warps and Passes"… */
function forceMovers(o: Meridian.Options): string {
    const others = [o.transmuteRift > 0 ? 'Warps' : '', o.passForce > 0 ? 'Passes' : ''].filter(Boolean);
    if (!others.length) return 'only attacks';
    return others.length === 1 ? `attacks and ${others[0]}` : `attacks, ${others[0]} and ${others[1]}`;
}

/** What a Warp with the dice in hand does, for the panel (`any`: two Wilds, any Atom). */
export function transmuteText(s: Meridian.State, element: Meridian.Element | 'any'): string {
    const name = element === 'any' ? '' : faceName(element);
    const which = element === 'any' ? 'any Atom of yours' : `your Atom on ${article(name)} ${name} square`;
    return `Both dice sacrifice ${which}: the Force moves ${s.options.transmuteRift} toward you.`;
}

/** What Casting a Gem with the pair in hand does, for the panel (`any`: two Wilds). */
export function gemText(s: Meridian.State, element: Meridian.Element | 'any'): string {
    const where = !s.options.castOnElement || element === 'any' ? 'any empty square' : `an empty ${faceName(element)} square`;
    return `Both dice as a pair Cast a Gem on ${where}, and it pulses. Tap a marked square.`;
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
 * picks, Passes and the end of the game. Null when no decision is in it (a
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
    const strike = (text: string, strong = false) => chips.push({ text, color: ACTION_COLOR.strike, strong });
    for (const e of events) {
        if (action && (e.type === 'Turn Started' || e.type === 'Round Started')) break;
        switch (e.type) {
            case 'Die Drafted': {
                const { player: who, face, forced } = e.payload;
                if (!action) decide(who, `Drafts ${faceName(face)}`);
                else if (forced) chips.push({ text: `${sideName(who)} takes the last die, ${faceName(face)}`, color: faceColor(face) });
                break;
            }
            case 'Rune Placed': {
                const { player: who, position, element, wild, pairDieId } = e.payload;
                if (pairDieId !== undefined) {
                    // A pair Casts a Gem.
                    decide(who, `Casts a Gem on ${coordName(position)}`);
                    chips.push({ text: `${wild ? 'Two Wilds' : `${faceName(element)} pair`} · both dice · pulses`, color: ACTION_COLOR.resonate, strong: true });
                    break;
                }
                // One die always Casts a Rune.
                decide(who, `Casts ${wild ? 'a Wild' : faceName(element)} on ${coordName(position)}`);
                chips.push({ text: 'Rune · pulses', color: ACTION_COLOR.inscribe });
                break;
            }
            case 'Rune Targeted': {
                const { player: who, face, position, effect } = e.payload;
                decide(who, `${TARGET_VERB[effect]} ${coordName(position)} with ${faceName(face)}`);
                break;
            }
            case 'Rune Crystallized': {
                const { position, forged } = e.payload;
                chips.push({ text: forged ? 'Gem → Atom · pulses' : `${coordName(position)} evolves: Gem → Atom`, color: ACTION_COLOR.forge, strong: true });
                break;
            }
            case 'Crystal Transmuted': {
                const { player: who, element, position } = e.payload;
                decide(who, `Warps the Atom on ${coordName(position)}`);
                chips.push({ text: `${faceName(element)} pair · both dice`, color: ACTION_COLOR.transmute });
                break;
            }
            case 'Crystal Cracked': {
                // A die's Attack on an Atom names its square already; a ray's says where it hit.
                const { position } = e.payload;
                const direct = events.some(x => x.type === 'Rune Targeted' && x.payload.effect === 'crack' && x.payload.position.row === position.row && x.payload.position.col === position.col);
                strike(direct ? 'Atom → Gem' : `Attacks ${coordName(position)} · Atom → Gem`, true);
                break;
            }
            case 'Pulse Fired': {
                // How the rays ran through Atoms.
                const rays = e.payload.rays ?? [];
                const through = rays.reduce((n, r) => n + (r.end === 'edge' ? r.path.length : Math.max(0, r.path.length - 1)), 0);
                const blocked = rays.filter(r => r.end === 'blocked').length;
                if (through) chips.push({ text: `Passes through ${through} Atom${through === 1 ? '' : 's'}`, color: sideColor(e.payload.player) });
                if (blocked) chips.push({ text: `${blocked} ray${blocked === 1 ? '' : 's'} blocked by an Atom` });
                break;
            }
            case 'Dice Passed': {
                // No move at all, so every die held is spent for Force.
                const { player: who, faces } = e.payload;
                const dice = faces.length === 1 ? `the ${faceName(faces[0])} die` : `${faces.length} dice`;
                if (!action) decide(who, `Passes ${dice}: no move`);
                else chips.push({ text: `${sideName(who)} has no move: passes ${dice}`, color: ACTION_COLOR.push });
                break;
            }
            case 'Rune Charged': {
                // An Evolve with a die is the action itself, so its chip only says the result.
                const { cause, position } = e.payload;
                chips.push({ text: cause === 'direct' ? 'Rune → Gem · pulses' : `Evolves ${coordName(position)} · Rune → Gem`, color: ACTION_COLOR.activate });
                break;
            }
            case 'Rune Exhausted': {
                const { cause, position } = e.payload;
                strike(cause === 'direct' ? 'Gem → Rune' : `Attacks ${coordName(position)} · Gem → Rune`);
                break;
            }
            case 'Rune Shattered': {
                const { cause, position } = e.payload;
                strike(cause === 'direct' ? 'The Rune breaks' : `Attacks ${coordName(position)} · the Rune breaks`, true);
                break;
            }
            case 'Rift Moved':
                chips.push({ text: `Force → ${laneText(e.payload.to)}`, color: ACTION_COLOR.push });
                break;
            case 'Game Ended': {
                const { winner, reason, crystals: count } = e.payload;
                const tally = reason === 'crystals' && count ? ` ${count.light}–${count.dark}` : '';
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
