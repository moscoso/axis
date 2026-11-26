import { Meridian, PlayerSide } from 'axis-models';
import { FACE_ICON } from '../../meridian-die/meridian-die';

/** Words and summaries for the 3D HUD, derived only from engine state and events. */

export const ICON = FACE_ICON;

/** A face's color as a CSS value, for `--el`. */
export const faceColor = (face: Meridian.Face): string => `var(--color-${face})`;

const WIN_REASON: Record<Meridian.WinReason, string> = {
    'rift-break': 'Rift Break',
    'crux-lock': 'Crux Lock',
    dominion: 'Dominion',
    attrition: 'Attrition',
};

const { faceName, sideName, coordName, laneText } = Meridian;

/** A Crux dial as players say it: "Light 2", "Dark 1" or "neutral". */
const dialText = (dial: number): string => (dial === 0 ? 'neutral' : laneText(dial));

/** Whether `player` may push the Rift with a die showing `face` (lines map). */
const canPushRift = (s: Meridian.State, player: PlayerSide, face: Meridian.Face): boolean =>
    !Meridian.isRegions(s) &&
    !Meridian.isElement(face) &&
    (s.options.riftPush === 'either' || (s.options.riftPush === 'own' && face === player));

/** One line on what a die does for `player` under the current rules, for lists of dice. */
export function dieBrief(s: Meridian.State, face: Meridian.Face, player: PlayerSide): string {
    if (Meridian.isRegions(s)) {
        return Meridian.isElement(face)
            ? `Place a Rune. Resonates on ${faceName(face)} squares.`
            : `Move a lane 1 step toward ${sideName(face)}.`;
    }
    if (Meridian.isElement(face)) {
        const wild = s.options.wildCrux && Meridian.cruxHolder(s, face) === player;
        return wild ? 'Place anywhere: you hold its Crux.' : `Place in the ${faceName(face)} row or column.`;
    }
    const push = canPushRift(s, player, face) ? ', or push the Rift' : '';
    return face === player ? `Aim: charge one of your Runes${push}.` : `Aim: drain a ${sideName(face)} Rune${push}.`;
}

/** What the selected die does for `player`, one short sentence per line. */
export function dieDetail(s: Meridian.State, face: Meridian.Face, player: PlayerSide, canOverride: boolean): string[] {
    if (Meridian.isRegions(s)) {
        if (Meridian.isElement(face)) {
            const name = faceName(face);
            return [
                'Place a Rune on any empty square. Its pulse: + charges yours, × wears down theirs.',
                `On ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name} square it resonates: enters Active and can shatter.`,
                "Elsewhere it enters Exhausted and can't shatter.",
            ];
        }
        const toward = sideName(face);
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
        lines.push(`Aim: drain one of ${sideName(face)}'s Runes: Active → Exhausted, Exhausted → Shatter.`);
    }
    if (canPushRift(s, player, face)) lines.push('Or push the Rift 1 step toward you.');
    return lines;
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
 * (a new game's opening roll).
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
                const { player: who, position, element, resonant, state } = e.payload;
                decide(who, `Places ${faceName(element)} at ${coordName(position)}`);
                if (resonant === true) chips.push({ text: 'Resonates · enters Active', color: faceColor(element), strong: true });
                else if (resonant === false) chips.push({ text: 'Not resonant · enters Exhausted' });
                else chips.push({ text: `Enters ${state === 'active' ? 'Active' : 'Exhausted'}` });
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
                if (e.payload.cause !== 'rally') chips.push({ text: `Charges ${coordName(e.payload.position)}` });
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
                chips.push({ text: e.payload.cause === 'override' ? `Override exhausts ${where}` : `Exhausts ${where}` });
                break;
            }
            case 'Rune Shattered':
                chips.push({ text: `Shatters ${coordName(e.payload.position)}`, strong: true });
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
                const { winner, reason } = e.payload;
                const text = winner === 'draw' ? 'The game is a draw' : `${sideName(winner)} wins by ${WIN_REASON[reason]}`;
                chips.push({ text, color: winner === 'draw' ? undefined : faceColor(winner), strong: true });
                break;
            }
            default:
                break;
        }
    }
    return action ? { player, action, chips } : null;
}
