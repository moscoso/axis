import { Axis, PlayerSide } from 'axis-models';
import { knockText, pullText, tierLadder, driftText, seedSource, seedTiers } from '../../moves';
import { HACK_COLOR, SEED_COLOR, GROW_COLOR, FORCE_COLOR, HEAL_COLOR, NUKE_COLOR, WARP_COLOR, CHIP_COLOR } from '../world/mark-colors';

/**
 * Words and summaries for the 3D HUD, derived only from engine state and
 * events: the pieces are Runes, Spars, Cores and Atoms, healthy or chipped; the
 * actions are Seed (a new piece), Grow (any climb), Hack (a chip or a
 * knock-down), Warp, Nuke and Pull, each in its color from `mark-colors.ts`; the tug-of-war track is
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
    const warp = Axis.warpsSquares(s) && face !== 'wild' ? ' · Warp other squares' : '';
    if (Axis.seeds(s)) return `Seed an empty square · Grow yours · Hack theirs ${on}${warp} · pair: Nuke`;
    if (s.options.energy) return `Grow on an empty square or yours · Hack theirs ${on} · pair: Nuke`;
    if (!s.options.seedOnElement) return `Seed a Rune anywhere · Grow yours or Hack theirs ${on} · pair: Seed a Spar`;
    return `Seed a Rune, Grow yours or Hack theirs ${on} · pair: Seed a Spar`;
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
 * empty one is Seeded, your piece Grown and theirs Hacked. The last
 * lines say how waves work, what moves the Force and how to win.
 */
export function dieDetail(s: Axis.State, face: Axis.Face): DetailLine[] {
    const o = s.options;
    if (o.energy) return energyDetail(s, face);
    const split = o.waves === 'split';
    // What a Seed, Grow or Warp sends: the whole wave, or (split waves) only + rays.
    const waves = split ? 'Its + rays lift yours beside it.' : 'It waves.';
    const line = (color: string, label: string, text: string): DetailLine => ({ label, color, text });
    // " on Fire", or "" for a Wild, which goes anywhere.
    const on = Axis.isElement(face) ? ` on ${faceName(face)}` : '';
    const where = on || ' anywhere';
    // A Spar needs both of the dice in hand, as a pair.
    const held = s.dice.filter(d => d.owner === s.turn && !d.used);
    const pair = held.length === 2 ? Axis.pairOf(held[0].face, held[1].face) : null;
    const element = o.seedOnElement;
    const sparWhere = !element || pair === 'any' ? 'any empty square' : `an empty ${pair ? faceName(pair) : ''} square`;
    const spar =
        held.length !== 2 || !o.sparSeed
            ? []
            : pair
              ? [line(SEED_COLOR, 'Seed', `a Spar with both dice as a pair, on ${sparWhere}. ${waves}`)]
              : [plain("Your two dice don't pair, so they can't Seed a Spar (two of an element, or one with a Wild).")];
    const runeWhere = !element || !on ? 'any empty square' : `an empty${on.replace(' on', '')} square`;
    // A Warp: this die moves your Atom on its element beside it, where it waves.
    const warp = [line(WARP_COLOR, 'Warp', `your Atom${where} to an empty square beside it${o.wrapWaves ? ' (round the edges)' : ''}: ${split ? 'its + rays lift yours where it lands' : 'it waves where it lands'}.`)];
    // A Nuke: this die and a second of the Atom's element (a Wild stands in).
    const second = face === 'wild' ? 'with any second die of the Atom\'s element, or another Wild' : `with a second ${faceName(face)} die or a Wild`;
    const nuke = [line(NUKE_COLOR, 'Nuke', `${second}, your Atom${where}: it is sacrificed for 1 Force and 1 more for each ${o.chips ? 'healthy ' : ''}piece of yours beside it. Its × rays blast theirs.`)];
    // What this die would Pull right now, or why it can't.
    const why = Axis.whyNoPull(s, s.turn, face);
    const now = Axis.pullOf(s, s.turn, face);
    const nowText = why ? ` Now: ${why}` : now ? ` Now: +${now.force}${face === 'wild' && now.element ? ` (${faceName(now.element)})` : ''}.` : '';
    const hack = split
        ? `from your own piece${where} (an Atom too): its × rays Hack theirs they reach, of its tier or lower, down a tier (a Rune is voided); your piece stays as it is.`
        : o.chips && o.dieHack === 'chip'
            ? `any piece of theirs${where}: a healthy one chips; a chipped one is hacked down a tier (a Rune is voided).`
            : `any piece of theirs${where} one tier down: ${tierLadder(o).split(' → ').reverse().join(' → ')}, and a Rune is voided.`;
    const cross =
        o.waveReach === 'equal'
            ? '× hacks theirs of its tier or lower down a tier; a higher one stands'
            : o.waveReach === 'any'
              ? o.chips
                  ? '× hits theirs of any tier: a higher tier hacks a healthy lower one at once, anything else chips it, and a chipped piece is hacked'
                  : '× hacks theirs of any tier down a tier'
              : "× hacks theirs of a lower tier only (a Rune's × does nothing)";
    const lines: DetailLine[] = [
        line(SEED_COLOR, 'Seed', `a Rune on ${runeWhere}. ${waves}`),
        ...spar,
        line(GROW_COLOR, 'Grow', `your ${o.chips ? 'healthy ' : ''}piece${where} one tier up (${tierLadder(o)}), then ${split ? 'its + rays lift yours beside it' : 'it waves as its new tier'}.`),
        line(HACK_COLOR, 'Hack', hack),
        ...warp,
        ...nuke,
        plain(
            `${split ? 'Rays (+ from a Seed, Grow or Warp; × from a Hack)' : 'Wave'}: + grows your ${o.chips ? 'healthy pieces and heals your chipped ones' : 'pieces'}; ${cross}.${o.conduction ? ` Rays pass through your ${o.chippedConduct || !o.chips ? '' : 'healthy '}Atoms.` : ''}${o.wrapWaves ? ' Rays wrap round the edges.' : ''}`
        ),
        plain(`Force: ${forceMovers(o)} move it (${knockText(o)}). ${o.forceTarget} on your side wins (Forcebreak).`),
        plain(`Pull: ${pullText(o)}${nowText}`),
        ...(o.drift === 'none' ? [] : [plain(`Drift: at each cycle's end the board draws the Force ${driftText(o)}.`)]),
        ...(o.nukeStep === 'off' ? [] : [plain(`Broken step: Nuking one of your Atoms breaks a step off your side of the Force for good (never below 4); the Atom gives ${o.growByTier ? 3 : o.nukeStep === 'plus' ? 4 : 2} Force.`)]),
        ...(o.growByTier ? [plain('Grow by tier: Growing a Rune just raises it; a Spar also sends + rays; a Core + and × rays; an Atom goes nova on all eight squares around it (yours rise, theirs drop) and stays. A Nuke of any of your pieces goes nova too, then the piece goes, for its tier\'s Force: a Rune 1, a Spar 2, a Core 3, an Atom 3 and a broken step.')] : []),
        ...(o.atomsPull ? [plain('Atoms pull: a ray that would lift your piece but reaches your Atom pulls the Force 1 toward you instead, once for each Atom.')] : []),
        ...(o.wrapAtomsOnly && o.wrapWaves ? [plain("Only an Atom's waves wrap round the board's edges; every other wave stops at them.")] : []),
        ...(o.directHack ? [] : [plain("No die targets their pieces: you strike with your pieces' rays.")]),
        ...(o.wildHack === 'full' ? [] : [plain(o.wildHack === 'off' ? "A Wild can't Hack: it Seeds, Grows and Pulls; only an element strikes." : "A Wild's Hack sends no × rays: it drops its target alone.")]),
        ...(o.orbit === 'off' ? [] : [plain(o.orbit === 'ring' ? "Orbit: at each cycle's end the outer ring of squares turns one square clockwise with its pieces; it can complete an Atommate." : "Orbit: at each cycle's end every piece on the outer ring moves one square clockwise, onto the next square's element; it can complete an Atommate.")]),
    ];
    if (o.atommate) lines.push(plain(`Atommate: four of your ${o.atommateHealthy ? 'healthy ' : ''}Atoms in a row, column or long diagonal win.`));
    return lines;
}

/**
 * v3.15's lines for the selected die: the square decides, an empty one or
 * yours Grows (+ rays) and theirs Hacks (× rays); a pair Nukes any piece of
 * yours by its tier. v3.16: an empty one is Seeded instead, a piece by the
 * allies around it.
 */
function energyDetail(s: Axis.State, face: Axis.Face): DetailLine[] {
    const o = s.options;
    const line = (color: string, label: string, text: string): DetailLine => ({ label, color, text });
    const where = Axis.isElement(face) ? ` on ${faceName(face)}` : ' anywhere';
    const done = (move: Axis.LimitedMove) => (Axis.whyMoveClosed(s, s.turn, move) ? ' (done this cycle)' : '');
    const seeding = Axis.seeds(s);
    const why = Axis.whyNoPull(s, s.turn, face);
    const now = Axis.pullOf(s, s.turn, face);
    const nowText = why ? ` Now: ${why}` : now ? ` Now: +${now.force}${face === 'wild' && now.element ? ` (${faceName(now.element)})` : ''}.` : '';
    const second = face === 'wild' ? "with any second die of the piece's element, or another Wild" : `with a second ${faceName(face)} die or a Wild`;
    const reach = o.rayReach === 'beside' ? `the squares beside it${o.wrapWaves ? ', round the edges' : ''}` : 'along their lines';
    const lines: DetailLine[] = [
        ...(seeding ? [line(SEED_COLOR, `Seed${done('seed')}`, `an empty square${where} takes a new piece, its tier by ${seedSource(o)}: ${seedTiers(o)}. It draws energy in: no rays, no Force.`)] : []),
        seeding
            ? line(GROW_COLOR, `Grow +${done('grow')}`, `your piece${where} rises a tier (${tierLadder(o)}; an Atom stays). Then + rays lift yours, ${reach}.`)
            : line(GROW_COLOR, `Grow +${done('grow')}`, `an empty square${where} takes a Rune; your piece${where} rises a tier (${tierLadder(o)}; an Atom stays). Then + rays lift yours, ${reach}.`),
        line(HACK_COLOR, `Hack ×${done('hack')}`, `their piece${where} drops a tier (a Rune is voided). Then × rays drop theirs on the diagonals, any tier.`),
        ...(Axis.warpsSquares(s) && face !== 'wild'
            ? [line(WARP_COLOR, `Warp ↻${done('warp')}`, `a square of another element takes ${faceName(face)}, whatever stands there${o.warpSquares === 'not-theirs' ? ' (never one their piece stands on)' : ''}. No rays, no Force.`)]
            : []),
        line(NUKE_COLOR, 'Nuke', `${second}: any piece of yours${where} is sacrificed for Force by its tier, a Rune 1 … an Atom 4. Its × rays blast theirs.`),
        plain(
            o.moveLimit === 'each'
                ? `Once a cycle: one ${seeding ? 'Seed, one ' : ''}Grow, one Hack and one Pull, so your two dice do two different things.`
                : `Each die does what you like: ${seeding ? 'Seed, ' : ''}Grow, Hack${o.pullLimit === 'die' ? ' or Pull' : ''}, the same twice if you want${o.pullLimit === 'die' ? '' : ' (one Pull a cycle)'}.`
        ),
        plain(`Force: ${forceMovers(o)} move it. ${o.forceTarget} on your side wins (Forcebreak).`),
        plain(`Pull: ${pullText(o)}${nowText}`),
        ...(o.drift === 'none' ? [] : [plain(`Drift: at each cycle's end the board draws the Force ${driftText(o)}.`)]),
        ...(o.nukeStep === 'off' ? [] : [plain(`Broken step: Nuking one of your Atoms breaks a step off your side of the Force for good (never below 4); the Atom gives ${o.growByTier ? 3 : o.nukeStep === 'plus' ? 4 : 2} Force.`)]),
        ...(o.growByTier ? [plain('Grow by tier: Growing a Rune just raises it; a Spar also sends + rays; a Core + and × rays; an Atom goes nova on all eight squares around it (yours rise, theirs drop) and stays. A Nuke of any of your pieces goes nova too, then the piece goes, for its tier\'s Force: a Rune 1, a Spar 2, a Core 3, an Atom 3 and a broken step.')] : []),
        ...(o.atomsPull ? [plain('Atoms pull: a ray that would lift your piece but reaches your Atom pulls the Force 1 toward you instead, once for each Atom.')] : []),
        ...(o.wrapAtomsOnly && o.wrapWaves ? [plain("Only an Atom's waves wrap round the board's edges; every other wave stops at them.")] : []),
        ...(o.directHack ? [] : [plain("No die targets their pieces: you strike with your pieces' rays.")]),
        ...(o.wildHack === 'full' ? [] : [plain(o.wildHack === 'off' ? "A Wild can't Hack: it Seeds, Grows and Pulls; only an element strikes." : "A Wild's Hack sends no × rays: it drops its target alone.")]),
        ...(o.orbit === 'off' ? [] : [plain(o.orbit === 'ring' ? "Orbit: at each cycle's end the outer ring of squares turns one square clockwise with its pieces; it can complete an Atommate." : "Orbit: at each cycle's end every piece on the outer ring moves one square clockwise, onto the next square's element; it can complete an Atommate.")]),
    ];
    if (o.atommate) lines.push(plain(`Atommate: four of your Atoms in a row, column or long diagonal win.`));
    return lines;
}

/** What moves the Force under these options: "Hacks, Nukes and Pulls", "Nukes and Pulls"… */
function forceMovers(o: Axis.Options): string {
    const movers = [o.hackForce > 0 ? 'Hacks' : '', 'Nukes', o.pull !== 'flat' || o.pullForce > 0 ? 'Pulls' : '', o.drift !== 'none' ? 'the drift' : ''].filter(Boolean);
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
    const hack = (text: string, strong = false) => chips.push({ text, color: HACK_COLOR, strong });
    // The tier a die was used on, for the Grow that follows it.
    let usedTier: Axis.Tier | null = null;
    for (const [i, e] of events.entries()) {
        if (action && (e.type === 'Turn Started' || e.type === 'Cycle Started')) break;
        const next = events[i + 1];
        switch (e.type) {
            case 'Die Picked': {
                const { player: who, face, forced } = e.payload;
                if (!action) decide(who, `Picks ${faceName(face)}`);
                else if (forced) chips.push({ text: `${sideName(who)} takes ${faceName(face)}, no choice left`, color: faceColor(face) });
                break;
            }
            case 'Piece Seeded': {
                const { player: who, position, element, wild, tier, grow, allies, enemies, pairDieId } = e.payload;
                // v3.15: a Grow on an empty square.
                if (grow) {
                    decide(who, `Grows a Rune on ${coordName(position)} with ${wild ? 'a Wild' : faceName(element)}`);
                    chips.push({ text: 'Rune · + rays', color: GROW_COLOR });
                    break;
                }
                // v3.16: the piece the allies around it make, drawing their energy in.
                if (allies) {
                    const n = allies.length;
                    decide(who, `Seeds ${/^[aeiou]/i.test(tier) ? 'an' : 'a'} ${TIER_NAME[tier]} on ${coordName(position)} with ${wild ? 'a Wild' : faceName(element)}`);
                    const against = enemies ? `, ${enemies.length} against` : '';
                    chips.push({ text: `${n} ${n === 1 ? 'ally' : 'allies'} draw${n === 1 ? 's' : ''} in${against} · no rays`, color: SEED_COLOR, strong: tier === 'core' || tier === 'atom' });
                    break;
                }
                if (pairDieId !== undefined) {
                    // A pair Seeds a Spar.
                    decide(who, `Seeds a Spar on ${coordName(position)}`);
                    chips.push({ text: `${wild ? 'Two Wilds' : `${faceName(element)} pair`} · both dice · waves`, color: SEED_COLOR, strong: true });
                    break;
                }
                // Before v3.15 one die Seeds a Rune.
                decide(who, `Seeds ${wild ? 'a Wild' : faceName(element)} on ${coordName(position)}`);
                chips.push({ text: 'Rune · waves', color: SEED_COLOR });
                break;
            }
            case 'Die Used': {
                const { player: who, face, position, use } = e.payload;
                usedTier = e.payload.tier;
                decide(who, `${capitalize(Axis.DIE_USE_VERB[use])} ${coordName(position)} with ${faceName(face)}`);
                // v3.15: an Atom can't rise, so a Grow on it only sends + rays.
                if (use === 'grow' && usedTier === 'atom') chips.push({ text: next?.type === 'Wave Fired' && next.payload.nova ? 'Atom · nova, all eight around' : 'Atom · + rays', color: GROW_COLOR });
                break;
            }
            case 'Piece Grown': {
                // An Grow with a die is the action itself, so its chip only says the result.
                const { cause, position, to } = e.payload;
                if (to === 'atom') chips.push({ text: cause === 'direct' ? `${TIER_NAME[usedTier ?? 'core']} → Atom · waves` : `${coordName(position)} grows into an Atom`, color: GROW_COLOR, strong: true });
                else {
                    const change = `${TIER_NAME[to === 'core' ? 'spar' : 'rune']} → ${TIER_NAME[to]}`;
                    chips.push({ text: cause === 'direct' ? `${change} · waves` : `Grows ${coordName(position)} · ${change}`, color: GROW_COLOR });
                }
                break;
            }
            case 'Piece Hacked': {
                // A die's Hack names its square already; a ray's says where it hit.
                const { cause, position, from, to, chipped } = e.payload;
                const result = to ? `${TIER_NAME[from]} → ${TIER_NAME[to]}${chipped ? ', still chipped' : ''}` : `the ${TIER_NAME[from]} is voided`;
                if (cause === 'fusion') chips.push({ text: `${coordName(position)} feeds it · ${result}`, color: SEED_COLOR });
                else hack(cause === 'direct' ? result.charAt(0).toUpperCase() + result.slice(1) : `Hacks ${coordName(position)} · ${result}`, from !== 'spar');
                break;
            }
            case 'Piece Chipped': {
                // A hit that chips a healthy piece: the next one breaks it.
                const { cause, position, tier } = e.payload;
                chips.push({ text: cause === 'direct' ? `${TIER_NAME[tier]} chips` : `Chips ${coordName(position)} · ${TIER_NAME[tier]}`, color: CHIP_COLOR });
                break;
            }
            case 'Piece Healed': {
                const { position, tier } = e.payload;
                chips.push({ text: `Heals ${coordName(position)} · ${TIER_NAME[tier]}`, color: HEAL_COLOR });
                break;
            }
            case 'Storm Raged': {
                const { player: who, faces, element } = e.payload;
                decide(who, `Raises a ${faceName(element)} Storm with ${faces[0] === 'wild' ? 'two Wilds' : `two ${faceName(faces[0])} dice`}`);
                break;
            }
            case 'Atom Pulled':
                chips.push({ text: `↗ ${coordName(e.payload.position)} pulls`, color: FORCE_COLOR });
                break;
            case 'Ring Orbited':
                chips.push({ text: `The ring turns · ${e.payload.moves.length} moved` });
                break;
            case 'Force Step Broken':
                chips.push({ text: `Breaks a Force step · wins at ${e.payload.target}`, color: NUKE_COLOR, strong: true });
                break;
            case 'Pieces Swapped': {
                const { player: who, face, from, to, tier, other } = e.payload;
                if (!other) decide(who, `Moves the ${TIER_NAME[tier]} from ${coordName(from)} to ${coordName(to)} with ${faceName(face)}`);
                else {
                    decide(who, `Swaps the ${TIER_NAME[tier]} on ${coordName(from)} with ${faceName(face)}`);
                    chips.push({ text: `${other.owner === who ? 'Its' : `${sideName(other.owner)}'s`} ${TIER_NAME[other.tier]} goes to ${coordName(from)}`, color: sideColor(other.owner) });
                }
                break;
            }
            case 'Square Warped': {
                const { player: who, face, position, from, to } = e.payload;
                decide(who, `Warps ${coordName(position)} with ${faceName(face)}`);
                chips.push({ text: `${faceName(from)} → ${faceName(to)}`, color: WARP_COLOR, strong: true });
                break;
            }
            case 'Atom Warped': {
                const { player: who, face, from, to } = e.payload;
                decide(who, `Warps ${coordName(from)} → ${coordName(to)}`);
                chips.push({ text: `${faceName(face)} die · waves`, color: WARP_COLOR });
                break;
            }
            case 'Atom Nuked': {
                const { player: who, faces, position, force, tier } = e.payload;
                decide(who, `Nukes the ${TIER_NAME[tier ?? 'atom']} on ${coordName(position)}`);
                const dice = faces.length === 1 ? faceName(faces[0]) : faces[0] === faces[1] ? `two ${faceName(faces[0])} dice` : faces.map(faceName).join(' + ');
                chips.push({ text: `+${force} Force · ${dice}`, color: NUKE_COLOR, strong: true });
                break;
            }
            case 'Energy Drained':
                chips.push({ text: `Drains ${coordName(e.payload.position)}${e.payload.chipped ? ' · chips' : ''}`, color: NUKE_COLOR });
                break;
            case 'Turn Passed':
                chips.push({ text: `${sideName(e.payload.player)} has no move and passes`, color: sideColor(e.payload.player) });
                break;
            case 'Wave Fired': {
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
                chips.push({ text: `${e.payload.cause === 'drift' ? 'Drift' : 'Force'} → ${forceText(e.payload.to)}`, color: FORCE_COLOR });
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
