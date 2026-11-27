import { Meridian, PlayerSide } from 'axis-models';
import { FACE_ICON } from '../../meridian-die/meridian-die';
import { ACTION_COLOR } from '../world/mark-colors';

/**
 * Words and summaries for the 3D HUD, derived only from engine state and
 * events. They speak the v3.7 names in every rule set: the pieces are Runes,
 * Gems and Atoms (the engine's Exhausted Runes, Charged Runes and Crystals);
 * the actions are Cast, Charge, Evolve, Strike (any knock-down), Burst, Build,
 * Warp and Push, each in its color from `mark-colors.ts`.
 */

export const ICON = FACE_ICON;

/** A face's color as a CSS value, for `--el`. The Wild is a pale gold, neither side's color. */
export const faceColor = (face: Meridian.Face): string => (face === 'wild' ? 'var(--color-wild, #e9dcb8)' : `var(--color-${face})`);

/** A side's color as a CSS value. */
const sideColor = (side: PlayerSide): string => `var(--color-${side})`;

const article = (name: string): string => (/^[AEIOU]/.test(name) ? 'an' : 'a');

/** A Rune state as its tier's piece. */
const piece = (state: Meridian.RuneState): string => (state === 'active' ? 'Gem' : 'Rune');

const WIN_REASON: Record<Meridian.WinReason, string> = {
    'rift-break': 'Rift Break',
    'crux-lock': 'Crux Lock',
    dominion: 'Dominion',
    attrition: 'Attrition',
    crystals: 'Atoms',
    alignment: 'Alignment',
};

const { faceName, sideName, coordName, laneText } = Meridian;

/** v3.5+: what a die does to the piece it is used on, as the summary's verb. Every knock-down is a Strike. */
const TARGET_VERB: Record<Meridian.TargetEffect, string> = {
    activate: 'Charges',
    detonate: 'Bursts',
    forge: 'Evolves',
    crack: 'Strikes',
    strike: 'Strikes',
    shatter: 'Strikes',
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
        const o = s.options;
        const acts = `Charge, ${o.forge || o.ladder ? 'Evolve' : 'Burst'} or Strike`;
        const pair = o.build ? ' · pair: Build or Warp' : ' · pair: Warp';
        if (Meridian.isElement(face)) {
            const name = faceName(face);
            return `Cast a Gem on ${name} (a Rune elsewhere) · ${acts} on ${name}${pair}`;
        }
        const push = o.wildPush > 0 ? ` · or Push ${o.wildPush}` : '';
        return `Cast a ${o.wildAny ? 'Gem' : 'Rune'} anywhere · ${acts} anywhere${push}${pair}`;
    }
    if (Meridian.isRegions(s)) {
        return Meridian.isElement(face)
            ? `Cast. Resonates on ${faceName(face)} squares.`
            : `Move a lane 1 step toward ${sideName(face as PlayerSide)}.`;
    }
    if (Meridian.isElement(face)) {
        const wild = s.options.wildCrux && Meridian.cruxHolder(s, face) === player;
        return wild ? 'Cast anywhere: you hold its Crux.' : `Cast in the ${faceName(face)} row or column.`;
    }
    const push = canPushRift(s, player, face) ? ', or push the Rift' : '';
    return face === player ? `Aim: charge one of your pieces${push}.` : `Aim: strike a ${sideName(face as PlayerSide)} piece${push}.`;
}

/** One line of the selected die's detail: an action's name in its color, then what it does. */
export interface DetailLine {
    label?: string;
    color?: string;
    text: string;
}

const plain = (text: string): DetailLine => ({ text });

/** What the selected die does for `player`: one short line per thing it can do. */
export function dieDetail(s: Meridian.State, face: Meridian.Face, player: PlayerSide, canOverride: boolean): DetailLine[] {
    if (Meridian.isCrystals(s)) return crystalDieDetail(s, face);
    if (Meridian.isRegions(s)) {
        if (Meridian.isElement(face)) {
            const name = faceName(face);
            return [
                plain('Cast on any empty square. Its pulse: + charges yours, × strikes theirs.'),
                plain(`On ${article(name)} ${name} square it resonates: a Gem, whose × can break Runes.`),
                plain("Elsewhere it enters as a Rune, which can't break Runes."),
            ];
        }
        const toward = sideName(face as PlayerSide);
        const claim = `A lane that reaches an end is claimed and locks. Claim ${s.options.claimsToWin} to win.`;
        return face === player
            ? [plain(`Moves one unclaimed lane 1 step toward ${toward}.`), plain(claim)]
            : [plain(`Moves one unclaimed lane 1 step toward ${toward}, whoever uses it. Pick the lane where it hurts least.`), plain(claim)];
    }
    const lines: DetailLine[] = [];
    if (Meridian.isElement(face)) {
        const wild = s.options.wildCrux && Meridian.cruxHolder(s, face) === player;
        lines.push(
            plain(wild ? `You hold the ${faceName(face)} Crux: cast on any empty square.` : `Cast on an empty square in the ${faceName(face)} row or column.`)
        );
        lines.push(plain(`It enters as a ${piece(s.options.runesEnter)} and pulses: + charges yours, × strikes theirs (a Rune breaks).`));
        if (canOverride) lines.push(plain('Override: drop one of your Gems to a Rune to cast on any empty square.'));
        return lines;
    }
    if (face === player) {
        lines.push(
            plain(
                s.options.overflowTo === 'crux'
                    ? 'Aim: charge one of your Runes into a Gem.'
                    : 'Aim: charge one of your pieces. A Gem overflows and moves the Rift toward you.'
            )
        );
    } else {
        lines.push(plain(`Aim: strike one of ${sideName(face as PlayerSide)}'s pieces: Gem → Rune, a Rune breaks.`));
    }
    if (canPushRift(s, player, face)) lines.push(plain('Or push the Rift 1 step toward you.'));
    return lines;
}

/**
 * v3.5+: what the selected die does, one line per action. The square decides:
 * an empty one is Cast on, and a piece is Charged, Evolved (or Burst) or
 * Struck by what it is. The last lines say how pulses work and what moves the Rift.
 */
function crystalDieDetail(s: Meridian.State, face: Meridian.Face): DetailLine[] {
    const o = s.options;
    const name = Meridian.isElement(face) ? faceName(face) : null;
    const on = name ? ` on ${name}` : '';
    const line = (kind: keyof typeof ACTION_COLOR, label: string, text: string): DetailLine => ({ label, color: ACTION_COLOR[kind], text });
    const runePulse = o.ladder && o.runePulse ? 'pulses, + charges only' : 'no pulse';
    const lines: DetailLine[] = [];

    if (name) lines.push(line('inscribe', 'Cast', `a Gem on an empty ${name} square (it pulses); a Rune elsewhere (${runePulse}).`));
    else if (o.wildAny) lines.push(line('inscribe', 'Cast', 'a Gem on any empty square: a Wild is any element (it pulses).'));
    else lines.push(line('inscribe', 'Cast', `a Rune on any empty square (${runePulse}).`));

    lines.push(line('activate', 'Charge', `your Rune${on} → Gem (it pulses).`));
    if (o.forge || o.ladder) lines.push(line('forge', 'Evolve', `your Gem${on} → Atom (it pulses on all 8 rays).`));
    else lines.push(line('detonate', 'Burst', `your Gem${on}: it is lost, and pulses.`));

    const knocks = ['Gem → Rune', ...(o.directShatter ? ['a Rune breaks'] : []), ...(o.ladder ? ['Atom → Gem'] : [])];
    const breakRift = !o.ladder && o.directShatter && o.directShatterRift > 0 ? ` A break moves the Rift ${o.directShatterRift}.` : '';
    lines.push(line('strike', 'Strike', `their piece${on}, one tier down: ${knocks.join(', ')}.${breakRift}`));
    if (!name && o.wildPush > 0) lines.push(line('push', 'Push', `the Rift ${o.wildPush} toward you instead.`));

    const through = o.conduction ? ' Rays pass through your Atoms.' : '';
    if (o.ladder) {
        lines.push(plain(`Pulse: a Rune's + charges · a Gem's + charges, × strikes · an Atom's 8 rays do both.${through}`));
    } else {
        const queen = o.queenPulse ? " An Atom's pulse does both on all 8 rays." : '';
        const crack = o.crackCrystals ? ' × knocks an Atom to a Rune.' : '';
        lines.push(plain(`Pulse: + charges yours a tier up, × strikes theirs.${queen}${crack}${through}`));
    }
    if (o.ladder) {
        if (o.strikeRift > 0) lines.push(plain(`Rift: every knock-down, by die or ray, moves it ${o.strikeRift} toward you.`));
    } else {
        lines.push(plain(`Rift: a × ray that breaks a Rune moves it ${o.shatterRift} toward you.`));
    }
    if (o.crystalRift > 0) {
        const cap = o.crystalRiftCap > 0 ? `, at most ${o.crystalRiftCap} a pulse` : '';
        const from = o.connectRunes ? 'a pulse' : "an Atom's pulse";
        lines.push(plain(`Connect: each of your Atoms ${from} reaches moves the Rift ${o.crystalRift}${cap}.`));
    }
    return lines;
}

/** v3.5+: what a Warp with the dice in hand does, for the panel (`any`: two Wilds, any Atom). */
export function transmuteText(s: Meridian.State, element: Meridian.Element | 'any'): string {
    const name = element === 'any' ? '' : faceName(element);
    const which = element === 'any' ? 'any Atom of yours' : `your Atom on ${article(name)} ${name} square`;
    return `Both dice sacrifice ${which}: the Rift moves ${s.options.transmuteRift} toward you.`;
}

/** v3.6+: what a Build with the dice in hand does, for the panel. */
export function buildText(s: Meridian.State, element: Meridian.Element | 'any'): string {
    const where = element === 'any' ? 'any empty square' : `an empty ${faceName(element)} square`;
    const pulse = s.options.queenPulse || s.options.ladder ? 'it pulses on all 8 rays' : 'it pulses';
    return `Both dice and a Rune from supply make your Atom on ${where} at once; ${pulse}.`;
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
 * picks, skipped dice and the end of the game. Null when no decision is in it
 * (a new game's opening roll). `crystals`: the events are v3.5+'s, where a
 * Cast says whether it pulsed.
 */
export function summarize(events: readonly Meridian.MeridianEvent[] | undefined, crystals = false): MoveSummary | null {
    if (!events) return null;
    let player: PlayerSide | null = null;
    let action = '';
    const chips: MoveChip[] = [];
    const decide = (who: PlayerSide, text: string) => {
        player = who;
        action = text;
    };
    const strike = (text: string, strong = false) => chips.push({ text, color: ACTION_COLOR.strike, strong });
    for (let i = 0; i < events.length; i++) {
        const e = events[i];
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
                decide(who, `Casts ${wild ? 'a Wild' : faceName(element)} on ${coordName(position)}`);
                if (crystals) {
                    const pulsed = events[i + 1]?.type === 'Pulse Fired';
                    if (resonant) chips.push({ text: 'Resonates · Gem · pulses', color: ACTION_COLOR.resonate, strong: true });
                    else chips.push({ text: pulsed ? 'Rune · pulses, + charges only' : 'Rune · no pulse', color: ACTION_COLOR.inscribe });
                } else if (resonant === true) chips.push({ text: 'Resonates · enters as a Gem', color: faceColor(element), strong: true });
                else if (resonant === false) chips.push({ text: 'Not resonant · enters as a Rune' });
                else chips.push({ text: `Enters as a ${piece(state)}` });
                break;
            }
            case 'Rune Targeted': {
                const { player: who, face, position, effect } = e.payload;
                decide(who, `${TARGET_VERB[effect]} ${coordName(position)} with ${faceName(face)}`);
                break;
            }
            case 'Rune Detonated':
                chips.push({ text: 'Gem lost · pulses from the empty square', color: ACTION_COLOR.detonate });
                break;
            case 'Rune Crystallized': {
                const { position, returned, forged } = e.payload;
                const what = forged ? 'Gem → Atom · pulses' : `${coordName(position)} evolves: Gem → Atom`;
                chips.push({ text: `${what}${returned ? ' · Rune back to supply' : ''}`, color: ACTION_COLOR.forge, strong: true });
                break;
            }
            case 'Crystal Transmuted': {
                const { player: who, element, position } = e.payload;
                decide(who, `Warps the Atom on ${coordName(position)}`);
                chips.push({ text: `${faceName(element)} pair · both dice`, color: ACTION_COLOR.transmute });
                break;
            }
            case 'Crystal Built': {
                const { player: who, element, position } = e.payload;
                decide(who, `Builds an Atom on ${coordName(position)}`);
                chips.push({ text: `${faceName(element)} pair · both dice · pulses`, color: ACTION_COLOR.build });
                break;
            }
            case 'Crystal Cracked': {
                // A die's Strike on an Atom (v3.7) names its square already; a ray's says where it hit.
                const { position, to } = e.payload;
                const result = `Atom → ${to === 'active' ? 'Gem' : 'Rune'}`;
                const direct = events.some(x => x.type === 'Rune Targeted' && x.payload.effect === 'crack' && x.payload.position.row === position.row && x.payload.position.col === position.col);
                strike(direct ? result : `Strikes ${coordName(position)} · ${result}`, true);
                break;
            }
            case 'Pulse Fired': {
                // An Atom's pulse (v3.6+) charges and attacks on every ray.
                if (e.payload.queen) chips.push({ text: 'Atom pulse · all 8 rays charge and strike', color: sideColor(e.payload.player) });
                // v3.5+: how the rays ran through Atoms.
                const rays = e.payload.rays ?? [];
                const through = rays.reduce((n, r) => n + (r.end === 'edge' ? r.path.length : Math.max(0, r.path.length - 1)), 0);
                const blocked = rays.filter(r => r.end === 'blocked').length;
                if (through) chips.push({ text: `Passes through ${through} Atom${through === 1 ? '' : 's'}`, color: sideColor(e.payload.player) });
                if (blocked) chips.push({ text: `${blocked} ray${blocked === 1 ? '' : 's'} blocked by an Atom` });
                break;
            }
            case 'Rune Aimed':
                decide(e.payload.player, `Aims ${faceName(e.payload.face)} at ${coordName(e.payload.position)}`);
                break;
            case 'Rift Pushed':
                decide(e.payload.player, e.payload.face === 'wild' ? 'Pushes the Rift with a Wild' : 'Pushes the Rift');
                break;
            case 'Lane Pushed':
                decide(e.payload.player, `Moves ${faceName(e.payload.element)} toward ${sideName(e.payload.face)}`);
                break;
            case 'Rallied': {
                const { player: who, element, flipped } = e.payload;
                decide(who, `Rallies ${faceName(element)}`);
                chips.push({ text: flipped === 1 ? '1 Rune → Gem' : `${flipped} Runes → Gems`, color: faceColor(element) });
                break;
            }
            case 'Die Skipped': {
                const { player: who, face, auto } = e.payload;
                if (!action) decide(who, `Skips the ${faceName(face)} die`);
                else if (auto) chips.push({ text: `${sideName(who)}'s ${faceName(face)} die is skipped` });
                break;
            }
            case 'Rune Charged': {
                // A Charge with a die is the action itself, so its chip only says the result.
                const { cause, position } = e.payload;
                if (cause === 'rally') break;
                chips.push({ text: cause === 'direct' ? 'Rune → Gem · pulses' : `Charges ${coordName(position)} · Rune → Gem`, color: ACTION_COLOR.activate });
                break;
            }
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
                const { cause, position } = e.payload;
                if (cause === 'override') chips.push({ text: `Override: ${coordName(position)} Gem → Rune` });
                else strike(cause === 'direct' ? 'Gem → Rune' : `Strikes ${coordName(position)} · Gem → Rune`);
                break;
            }
            case 'Rune Shattered': {
                const { cause, position } = e.payload;
                strike(cause === 'direct' ? 'The Rune breaks' : `Strikes ${coordName(position)} · the Rune breaks`, true);
                break;
            }
            case 'Rift Moved':
                // v3.6: Connect, a pulse reaching the pulser's own Atoms.
                chips.push({ text: `${e.payload.cause === 'crystal' ? 'Connect → Rift' : 'Rift →'} ${laneText(e.payload.to)}`, strong: e.payload.cause === 'crystal' });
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
