import { Meridian, PlayerSide } from 'axis-models';
import { FACE_ICON } from '../../meridian-die/meridian-die';
import { ACTION_COLOR } from '../world/mark-colors';

/** Words and summaries for the 3D HUD, derived only from engine state and events. */

export const ICON = FACE_ICON;

/** A face's color as a CSS value, for `--el`. The Wild is a pale gold, neither side's color. */
export const faceColor = (face: Meridian.Face): string => (face === 'wild' ? 'var(--color-wild, #e9dcb8)' : `var(--color-${face})`);

/** A side's color as a CSS value. */
const sideColor = (side: PlayerSide): string => `var(--color-${side})`;

const article = (name: string): string => (/^[AEIOU]/.test(name) ? 'an' : 'a');

const WIN_REASON: Record<Meridian.WinReason, string> = {
    'rift-break': 'Rift Break',
    'crux-lock': 'Crux Lock',
    dominion: 'Dominion',
    attrition: 'Attrition',
    crystals: 'Crystals',
};

const { faceName, sideName, coordName, laneText } = Meridian;

/** v3.5: what a die does to the Rune it is used on, as the summary's verb. */
const TARGET_VERB: Record<Meridian.TargetEffect, string> = {
    activate: 'Activates',
    detonate: 'Detonates',
    strike: 'Strikes',
    shatter: 'Shatters',
};

/** A Crux dial as players say it: "Light 2", "Dark 1" or "neutral". */
const dialText = (dial: number): string => (dial === 0 ? 'neutral' : laneText(dial));

/** Whether `player` may push the Rift with a die showing `face` (lines map). */
const canPushRift = (s: Meridian.State, player: PlayerSide, face: Meridian.Face): boolean =>
    !Meridian.isRegions(s) &&
    !Meridian.isElement(face) &&
    (s.options.riftPush === 'either' || (s.options.riftPush === 'own' && face === player));

/** One line on what a die does for `player` under the current rules, for lists of dice. */
export function dieBrief(s: Meridian.State, face: Meridian.Face, player: PlayerSide): string {
    if (Meridian.isCrystals(s)) {
        return Meridian.isElement(face)
            ? `Resonates on ${faceName(face)} squares (Charged, pulses), or acts on a Rune there.`
            : 'Any empty square (Exhausted, no pulse), or any Rune.';
    }
    if (Meridian.isRegions(s)) {
        return Meridian.isElement(face)
            ? `Place a Rune. Resonates on ${faceName(face)} squares.`
            : `Move a lane 1 step toward ${sideName(face as PlayerSide)}.`;
    }
    if (Meridian.isElement(face)) {
        const wild = s.options.wildCrux && Meridian.cruxHolder(s, face) === player;
        return wild ? 'Place anywhere: you hold its Crux.' : `Place in the ${faceName(face)} row or column.`;
    }
    const push = canPushRift(s, player, face) ? ', or push the Rift' : '';
    return face === player ? `Aim: charge one of your Runes${push}.` : `Aim: drain a ${sideName(face as PlayerSide)} Rune${push}.`;
}

/** What the selected die does for `player`, one short sentence per line. */
export function dieDetail(s: Meridian.State, face: Meridian.Face, player: PlayerSide, canOverride: boolean): string[] {
    if (Meridian.isCrystals(s)) return crystalDieDetail(s, face);
    if (Meridian.isRegions(s)) {
        if (Meridian.isElement(face)) {
            const name = faceName(face);
            return [
                'Place a Rune on any empty square. Its pulse: + charges yours, × wears down theirs.',
                `On ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name} square it resonates: enters Active and can shatter.`,
                "Elsewhere it enters Exhausted and can't shatter.",
            ];
        }
        const toward = sideName(face as PlayerSide);
        const claim = `A lane that reaches an end is claimed and locks. Claim ${s.options.claimsToWin} to win.`;
        return face === player
            ? [`Moves one unclaimed lane 1 step toward ${toward}.`, claim]
            : [`Moves one unclaimed lane 1 step toward ${toward}, whoever uses it. Pick the lane where it hurts least.`, claim];
    }
    const lines: string[] = [];
    if (Meridian.isElement(face)) {
        const wild = s.options.wildCrux && Meridian.cruxHolder(s, face) === player;
        lines.push(
            wild
                ? `You hold the ${faceName(face)} Crux: place on any empty square.`
                : `Place a Rune on an empty square in the ${faceName(face)} row or column.`
        );
        const enters = s.options.runesEnter === 'active' ? 'Active' : 'Exhausted';
        lines.push(`It enters ${enters} and pulses: + charges your Runes, × exhausts theirs or shatters Exhausted ones.`);
        if (canOverride) lines.push('Override: exhaust one of your Active Runes to place on any empty square.');
        return lines;
    }
    if (face === player) {
        lines.push(
            s.options.overflowTo === 'crux'
                ? 'Aim: charge one of your Exhausted Runes to Active.'
                : 'Aim: charge one of your Runes. An Active one overflows and moves the Rift toward you.'
        );
    } else {
        lines.push(`Aim: drain one of ${sideName(face as PlayerSide)}'s Runes: Active → Exhausted, Exhausted → Shatter.`);
    }
    if (canPushRift(s, player, face)) lines.push('Or push the Rift 1 step toward you.');
    return lines;
}

/**
 * v3.5: what the selected die does. The square decides: an empty one is
 * Inscribed, a Rune is Activated, Detonated, Struck or Shattered by what it
 * is, and a pulse charges along + and attacks along ×.
 */
function crystalDieDetail(s: Meridian.State, face: Meridian.Face): string[] {
    const o = s.options;
    const shatter = o.directShatter ? ' · theirs Exhausted: Shatter' : '';
    const runes = `yours Exhausted: Activate · yours Charged: Detonate (lost, still pulses) · theirs Charged: Strike${shatter}.`;
    const through = o.conduction ? ' Rays pass through your Crystals.' : '';
    const pulse = `Pulse: + charges your Runes (a Charged one crystallizes), × attacks theirs.${through}`;
    if (!Meridian.isElement(face)) {
        return ['Any empty square: the Rune enters Exhausted (a Wild never resonates), no pulse.', `Any Rune: ${runes}`, pulse];
    }
    const name = faceName(face);
    return [
        `Empty square: on ${name} it resonates (Charged, pulses); elsewhere Exhausted, no pulse.`,
        `A Rune on ${article(name)} ${name} square: ${runes}`,
        pulse,
    ];
}

/** v3.5: what a Transmutation with the dice in hand does, for the panel. */
export function transmuteText(s: Meridian.State, element: Meridian.Element): string {
    const name = faceName(element);
    return `Spend both dice to sacrifice one of your Crystals on ${article(name)} ${name} square: the Rift moves ${s.options.transmuteRift} toward you, you lose that Crystal, and your second action is skipped.`;
}

export interface MoveChip {
    text: string;
    /** CSS color for an element or side, if the chip belongs to one. */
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
 * picks, skipped dice and the end of the game. Null when no decision is in it
 * (a new game's opening roll). `crystals`: the events are v3.5's, where Runes
 * are Charged rather than Active and only resonant placements pulse.
 */
export function summarize(events: readonly Meridian.MeridianEvent[] | undefined, crystals = false): MoveSummary | null {
    if (!events) return null;
    const active = crystals ? 'Charged' : 'Active';
    let player: PlayerSide | null = null;
    let action = '';
    const chips: MoveChip[] = [];
    const decide = (who: PlayerSide, text: string) => {
        player = who;
        action = text;
    };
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
                const { player: who, position, element, resonant, state, wild } = e.payload;
                decide(who, `Places ${wild ? 'a Wild' : faceName(element)} at ${coordName(position)}`);
                const silent = crystals ? ', no pulse' : '';
                if (wild) chips.push({ text: `Wild · enters Exhausted${silent}`, color: faceColor('wild') });
                else if (resonant === true) chips.push({ text: `Resonates · enters ${active}${crystals ? ' · pulses' : ''}`, color: faceColor(element), strong: true });
                else if (resonant === false) chips.push({ text: `Not resonant · enters Exhausted${silent}` });
                else chips.push({ text: `Enters ${state === 'active' ? 'Active' : 'Exhausted'}` });
                break;
            }
            case 'Rune Targeted': {
                const { player: who, face, position, effect } = e.payload;
                decide(who, `${TARGET_VERB[effect]} ${coordName(position)} with ${faceName(face)}`);
                break;
            }
            case 'Rune Detonated':
                chips.push({ text: 'Rune lost · pulses from the empty square', color: ACTION_COLOR.detonate });
                break;
            case 'Rune Crystallized': {
                const { owner, position, returned } = e.payload;
                chips.push({ text: `Crystallizes ${coordName(position)}${returned ? ' · Rune back to supply' : ''}`, color: sideColor(owner), strong: true });
                break;
            }
            case 'Crystal Transmuted': {
                const { player: who, element, position } = e.payload;
                decide(who, `Transmutes the Crystal at ${coordName(position)}`);
                chips.push({ text: `${faceName(element)} pair · both dice`, color: faceColor(element) });
                break;
            }
            case 'Pulse Fired': {
                // v3.5: how the rays ran through Crystals.
                const rays = e.payload.rays ?? [];
                const through = rays.reduce((n, r) => n + (r.end === 'edge' ? r.path.length : Math.max(0, r.path.length - 1)), 0);
                const blocked = rays.filter(r => r.end === 'blocked').length;
                if (through) chips.push({ text: `Conducted through ${through} Crystal${through === 1 ? '' : 's'}`, color: sideColor(e.payload.player) });
                if (blocked) chips.push({ text: `${blocked} ray${blocked === 1 ? '' : 's'} blocked by a Crystal` });
                break;
            }
            case 'Rune Aimed':
                decide(e.payload.player, `Aims ${faceName(e.payload.face)} at ${coordName(e.payload.position)}`);
                break;
            case 'Rift Pushed':
                decide(e.payload.player, 'Pushes the Rift');
                break;
            case 'Lane Pushed':
                decide(e.payload.player, `Moves ${faceName(e.payload.element)} toward ${sideName(e.payload.face)}`);
                break;
            case 'Rallied': {
                const { player: who, element, flipped } = e.payload;
                decide(who, `Rallies ${faceName(element)}`);
                chips.push({ text: `${flipped} Rune${flipped === 1 ? '' : 's'} flip${flipped === 1 ? 's' : ''} to Active`, color: faceColor(element) });
                break;
            }
            case 'Die Skipped': {
                const { player: who, face, auto } = e.payload;
                if (!action) decide(who, `Skips the ${faceName(face)} die`);
                else if (auto) chips.push({ text: `${sideName(who)}'s ${faceName(face)} die is skipped` });
                break;
            }
            case 'Rune Charged':
                // A direct charge (v3.5 Activate) is the action itself.
                if (e.payload.cause !== 'rally' && e.payload.cause !== 'direct') chips.push({ text: `Charges ${coordName(e.payload.position)}` });
                break;
            case 'Overflow':
                chips.push({ text: `Overflow at ${coordName(e.payload.position)}` });
                break;
            case 'Crux Charged': {
                const { element, from, to } = e.payload;
                const text = from === to ? `${faceName(element)} Crux already full` : `${faceName(element)} Crux → ${dialText(to)}`;
                chips.push({ text, color: faceColor(element) });
                break;
            }
            case 'Rune Exhausted': {
                const where = coordName(e.payload.position);
                if (e.payload.cause === 'direct') break;
                chips.push({ text: e.payload.cause === 'override' ? `Override exhausts ${where}` : `Exhausts ${where}` });
                break;
            }
            case 'Rune Shattered':
                if (e.payload.cause !== 'direct') chips.push({ text: `Shatters ${coordName(e.payload.position)}`, strong: true });
                break;
            case 'Rift Moved':
                chips.push({ text: `Rift → ${laneText(e.payload.to)}` });
                break;
            case 'Lane Moved':
                chips.push({ text: `${faceName(e.payload.element)} → ${laneText(e.payload.to)}`, color: faceColor(e.payload.element) });
                break;
            case 'Element Claimed':
                chips.push({
                    text: `${sideName(e.payload.player)} claims ${faceName(e.payload.element)}`,
                    color: faceColor(e.payload.element),
                    strong: true,
                });
                break;
            case 'Game Ended': {
                const { winner, reason, crystals: count } = e.payload;
                const tally = reason === 'crystals' && count ? ` ${count.light}–${count.dark}` : '';
                const text = winner === 'draw' ? `The game is a draw${tally}` : `${sideName(winner)} wins by ${WIN_REASON[reason]}${tally}`;
                chips.push({ text, color: winner === 'draw' ? undefined : faceColor(winner), strong: true });
                break;
            }
            default:
                break;
        }
    }
    return action ? { player, action, chips } : null;
}
