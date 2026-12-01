import { readJson, writeJson } from './storage';
import { Axis, PlayerSide } from 'axis-models';

/**
 * Playtest bookkeeping for AXIS, kept in the browser's local storage:
 * named rule sets, the last setup, and a record of every finished game (its
 * rules, seed and moves, so it can be replayed exactly, plus the numbers
 * worth comparing). Everything here is plain data; the controller owns the
 * signals and calls these to read and write.
 */

/** A named, saved set of options. */
export interface RuleSet {
    name: string;
    options: Axis.Options;
    savedAt: string;
}

/** How often each kind of move and effect happened in a game. The names are the CSV's columns. */
export interface PlaytestCounts {
    /** Healthy pieces chipped (by a die or a wave). */
    chips?: number;
    /** Chipped pieces healed by a + ray. */
    heals?: number;
    /** Actions passed over: a player with dice but no move. */
    passes?: number;
    /** The Force moved by Pulls, in all. */
    pullForce?: number;
    nukes?: number;
    shifts?: number;
    /** Atoms Waved with a die. */
    waves?: number;
    /** The Force Nukes gave, in all. */
    nukeForce?: number;
    /** Every Seed: a new piece on an empty square (v3.15: a Grow there). */
    seeds: number;
    /** Spars Seeded with a pair (also counted in `seeds`). */
    sparSeeds: number;
    /** Runes Grew to Spars by a die. */
    runeGrowsByDie: number;
    /** Spars Grew to Atoms by a die. */
    sparGrowsByDie: number;
    /** Spars Grew to Atoms by a wave. */
    sparGrowsByRay: number;
    /** Spars Hacked down to Runes by a die. */
    sparHacksByDie: number;
    /** Runes broken by a die. */
    runeBreaksByDie: number;
    /** Runes broken by a wave. */
    runeBreaksByRay: number;
    /** Atoms Hacked down to Spars. */
    atomHacks: number;
    warps: number;
    /** Dice spent on a Pull. */
    pulls: number;
}

/** One finished game. */
export interface PlaytestRecord {
    /** Unique per game; a game finished again after an undo replaces its record. */
    id: string;
    playedAt: string;
    finishedAt: string;
    /** The rule set it was played under: a saved set's name, a preset, or 'custom'. */
    rules: string;
    options: Axis.Options;
    seed: number;
    mode: 'bot' | 'local';
    /** Bot games: the side the human played. */
    humanSide: PlayerSide | null;
    winner: PlayerSide | 'draw';
    reason: Axis.WinReason;
    /** Games decided by Atoms: what ended them. */
    ending: Axis.Ending | null;
    cycles: number;
    firstLead: PlayerSide;
    atoms: Record<PlayerSide, number>;
    force: number;
    lost: Record<PlayerSide, number>;
    counts: PlaytestCounts;
    /** Every action in order: with `seed` and `options` it rebuilds the game. */
    actions: Axis.Action[];
    note: string;
}

/** One rule set's results, for the Playtests table. */
export interface PlaytestSummary {
    rules: string;
    games: number;
    light: number;
    dark: number;
    draws: number;
    /** Games won by each of the three ways to win. */
    forcebreak: number;
    atoms: number;
    atommate: number;
    /** Bot games the human won, of bot games played. */
    humanWins: number;
    botGames: number;
    avgCycles: number;
    firstLeadWins: number;
}

export const STORAGE = {
    ruleSets: 'axis.rulesets',
    setup: 'axis.setup',
    playtests: 'axis.playtests',
} as const;

/** Old records are dropped past this many, so storage stays small. */
const MAX_RECORDS = 500;

/** Options saved before v3.11, which had no territory Pulls: their rules are v3.10's. */
export const isBeforeV311 = (options: object): boolean => !('pull' in options);

/**
 * Saved options, from this build or an earlier one, as a valid rule set: an
 * option keeps its saved value (when it is of the right type) and otherwise
 * takes its default, and options that no longer exist are dropped, so setups
 * and rule sets saved under earlier drafts still load. Options from before
 * v3.11 take v3.10's rules for what they don't say, so their games replay.
 */
export function withDefaults(options: Partial<Axis.Options> | undefined): Axis.Options {
    const defaults = Axis.DEFAULT_OPTIONS;
    const old = renamed((options ?? {}) as Record<string, unknown>, OLD_OPTIONS);
    if (old['leadRule'] === 'rift') old['leadRule'] = 'force';
    // Values saved before the verb pass (cracks are chips, a break is a Hack, a pulse a wave).
    if (old['dieHack'] === 'crack') old['dieHack'] = 'chip';
    if (old['dieHack'] === 'break') old['dieHack'] = 'hack';
    if (old['knockForce'] === 'pulses') old['knockForce'] = 'waves';
    if (old['knockForce'] === 'per-pulse') old['knockForce'] = 'per-wave';
    // A setup from before v3.9 (it has Pass options) with v3.8's two-dice Warp of 2 takes v3.9's one-die Warp of 3.
    if (('passForce' in old || 'passAnytime' in old) && old['warpForce'] === 2) delete old['warpForce'];
    // A setup from before v3.15 keeps its Seed (a Rune that waves), Warp and rays along their lines.
    if (Object.keys(old).length && !('energy' in old)) Object.assign(old, { energy: false, rayReach: 'line' });
    // A move limit of "one of them" is gone: `normalizeOptions` drops it, and the game plays freely.
    // Orbit was on or off before it had settings: on moved only the pieces.
    if (typeof old['orbit'] === 'boolean') old['orbit'] = old['orbit'] ? 'pieces' : 'off';
    // Whether a Wild could Hack was on or off before it had settings.
    if (typeof old['wildHacks'] === 'boolean') old['wildHack'] = old['wildHacks'] ? 'full' : 'off';
    // A setup from before v3.16 keeps v3.15's Grow on an empty square (no Seed).
    if (Object.keys(old).length && !('seed' in old)) old['seed'] = false;
    const keys = (Object.keys(defaults) as (keyof Axis.Options)[]).filter(k => typeof old[k] === typeof defaults[k]);
    const saved = Object.fromEntries(keys.map(k => [k, old[k]])) as Partial<Axis.Options>;
    // Options saved as a preset (whatever its layout and pick order) stay that preset, with any rule it has gained since.
    const rules = keys.filter(k => k !== 'layout' && k !== 'pickOrder');
    const preset = Object.values(Axis.PRESETS).find(p => rules.every(k => p[k] === saved[k]));
    return Axis.normalizeOptions({ ...(preset ?? defaults), ...saved });
}

export function keepRecent(records: PlaytestRecord[]): PlaytestRecord[] {
    return records.length > MAX_RECORDS ? records.slice(records.length - MAX_RECORDS) : records;
}

// ─── Records saved before the engine took the rulebook's words ──────────────

const OLD_OPTIONS: Record<string, string> = {
    riftTarget: 'forceTarget',
    strikeRift: 'hackForce',
    alignmentWin: 'atommate',
    transmuteRift: 'warpForce',
    startCrystals: 'startAtoms',
    roundCap: 'cycleCap',
    // The verb pass (v3.14): Attack is HACK, a crack a CHIP, a pulse a WAVE, the draft a PICK, the Gem the Spar.
    attackForce: 'hackForce',
    dieAttack: 'dieHack',
    pulseReach: 'waveReach',
    wrapPulses: 'wrapWaves',
    draftOrder: 'pickOrder',
    gemCast: 'sparSeed',
    // The Seed's options under their names from before v3.16.
    castOnElement: 'seedOnElement',
    sparCast: 'sparSeed',
    cracks: 'chips',
    cracksPersist: 'chipsPersist',
    crackedConduct: 'chippedConduct',
};
/** Action types from before the verb pass, and the Seed's from before v3.16. */
const RENAMED_ACTIONS: Record<string, string> = { evolve: 'grow', attack: 'hack', draft: 'pick', 'cast-gem': 'seed-spar', 'cast-rune': 'seed', 'cast-spar': 'seed-spar' };
/** The Seed's counts and options under their names from before v3.16. */
const PRE_SEED_COUNTS: Record<string, string> = { casts: 'seeds', sparCasts: 'sparSeeds' };
const PRE_SEED_OPTIONS: Record<string, string> = { castOnElement: 'seedOnElement', sparCast: 'sparSeed' };
const OLD_FIELDS: Record<string, string> = { rounds: 'cycles', crystals: 'atoms', rift: 'force' };
const OLD_COUNTS: Record<string, string> = {
    charges: 'runeGrowsByDie',
    growsByDie: 'sparGrowsByDie',
    growsByRay: 'sparGrowsByRay',
    drains: 'sparHacksByDie',
    breaksByDie: 'runeBreaksByDie',
    breaksBySpike: 'runeBreaksByRay',
    chips: 'atomHacks',
    passedDice: 'pulls',
};
const OLD_REASONS: Record<string, Axis.WinReason> = { 'rift-break': 'forcebreak', alignment: 'atommate', crystals: 'atoms' };
const OLD_ACTIONS: Record<string, string> = { place: 'seed', build: 'seed-spar', transmute: 'warp' };

/** `source` with its old keys renamed; a key already under its new name wins. */
function renamed(source: Record<string, unknown>, names: Record<string, string>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) if (!(key in names)) out[key] = value;
    for (const [key, value] of Object.entries(source)) if (key in names && !(names[key] in out)) out[names[key]] = value;
    return out;
}

/**
 * A record from an earlier build, in today's names. Its old "a die on a
 * piece" actions did not say Grow or Hack, so the game is replayed to
 * find out; actions past a move that no longer replays are left as they were.
 */
function upgradeRecord(saved: Record<string, unknown>): PlaytestRecord {
    const r = renamed(saved, OLD_FIELDS);
    const options = withDefaults(r['options'] as Partial<Axis.Options>);
    const old = (r['actions'] ?? []) as { type: string; target?: { row: number; col: number } }[];
    const actions: unknown[] = [];
    try {
        let s = Axis.createGame(r['seed'] as number, options);
        for (const a of old) {
            const owner = a.target ? s.board[a.target.row]?.[a.target.col]?.piece?.owner : undefined;
            const type = a.type === 'target' ? (owner === s.turn ? 'grow' : 'hack') : (OLD_ACTIONS[a.type] ?? a.type);
            const action = { ...a, type } as Axis.Action;
            s = Axis.applyAction(s, action);
            actions.push(action);
        }
    } catch {
        actions.push(...old.slice(actions.length));
    }
    return {
        ...r,
        options,
        actions,
        reason: OLD_REASONS[r['reason'] as string] ?? r['reason'],
        ending: r['ending'] === 'round-cap' ? 'cycle-cap' : r['ending'],
        counts: renamed((r['counts'] ?? {}) as Record<string, unknown>, OLD_COUNTS),
    } as unknown as PlaytestRecord;
}

/** A Pull saved before v3.10 named one die (`dieId`); it now names its dice (`dieIds`). */
const isOldPull = (a: unknown): boolean => !!a && typeof a === 'object' && (a as { type?: string }).type === 'pull' && 'dieId' in a;
const withPullDice = (r: PlaytestRecord): PlaytestRecord => ({
    ...r,
    actions: r.actions.map(a => (isOldPull(a) ? ({ type: 'pull', dieIds: [(a as unknown as { dieId: number }).dieId] } as Axis.Action) : a)),
});

/** A record's actions, counts and options in today's names (Grow, Hack, Pick, Seed). */
const withNewNames = (r: PlaytestRecord): PlaytestRecord => ({
    ...r,
    actions: r.actions.map(a => {
        const type = RENAMED_ACTIONS[a.type as string];
        return type ? ({ ...a, type } as Axis.Action) : a;
    }),
    counts: renamed((r.counts ?? {}) as unknown as Record<string, unknown>, PRE_SEED_COUNTS) as unknown as PlaytestCounts,
    options: renamed((r.options ?? {}) as unknown as Record<string, unknown>, PRE_SEED_OPTIONS) as unknown as Axis.Options,
});

/** Every saved game, oldest first. Records from earlier builds are brought up to date once and saved back. */
export function readPlaytests(): PlaytestRecord[] {
    const saved = readJson<Record<string, unknown>[]>(STORAGE.playtests, []);
    const isOld = (r: Record<string, unknown>) => 'rounds' in r || 'rift' in r || 'crystals' in r;
    const hasOldPull = (r: Record<string, unknown>) => Array.isArray(r['actions']) && (r['actions'] as unknown[]).some(isOldPull);
    const hasOldNames = (r: Record<string, unknown>) =>
        (Array.isArray(r['actions']) && (r['actions'] as { type?: string }[]).some(a => !!a && typeof a.type === 'string' && a.type in RENAMED_ACTIONS)) ||
        Object.keys((r['counts'] ?? {}) as object).some(k => k in PRE_SEED_COUNTS) ||
        Object.keys((r['options'] ?? {}) as object).some(k => k in PRE_SEED_OPTIONS);
    if (!saved.some(r => isOld(r) || hasOldPull(r) || hasOldNames(r))) return saved as unknown as PlaytestRecord[];
    const records = saved.map(r => withNewNames(withPullDice(isOld(r) ? upgradeRecord(r) : (r as unknown as PlaytestRecord))));
    writeJson(STORAGE.playtests, records);
    return records;
}

/** Tallies a game's moves and effects from its events. */
export function countEvents(events: Axis.GameEvent[]): PlaytestCounts {
    const c: PlaytestCounts = {
        seeds: 0,
        sparSeeds: 0,
        runeGrowsByDie: 0,
        sparGrowsByDie: 0,
        sparGrowsByRay: 0,
        sparHacksByDie: 0,
        runeBreaksByDie: 0,
        runeBreaksByRay: 0,
        atomHacks: 0,
        warps: 0,
        pulls: 0,
        chips: 0,
        heals: 0,
        passes: 0,
        pullForce: 0,
        nukes: 0,
        nukeForce: 0,
        shifts: 0,
        waves: 0,
    };
    for (const e of events) {
        switch (e.type) {
            case 'Piece Seeded':
                c.seeds++;
                if (e.payload.pairDieId !== undefined) c.sparSeeds++;
                break;
            case 'Piece Grown': {
                const { to, cause } = e.payload;
                if (to === 'atom') c[cause === 'direct' ? 'sparGrowsByDie' : 'sparGrowsByRay']++;
                else if (cause === 'direct') c.runeGrowsByDie++;
                break;
            }
            case 'Piece Hacked': {
                const { from, cause } = e.payload;
                if (from === 'atom') c.atomHacks++;
                else if (from === 'rune') c[cause === 'direct' ? 'runeBreaksByDie' : 'runeBreaksByRay']++;
                else if (cause === 'direct') c.sparHacksByDie++;
                break;
            }
            case 'Atom Warped':
            case 'Square Warped':
                c.warps++;
                break;
            case 'Dice Pulled':
                c.pulls += e.payload.dieIds.length;
                c.pullForce! += e.payload.force;
                break;
            case 'Piece Chipped':
                c.chips!++;
                break;
            case 'Piece Healed':
                c.heals!++;
                break;
            case 'Turn Passed':
                c.passes!++;
                break;
            case 'Atom Nuked':
                c.nukes!++;
                c.nukeForce! += e.payload.force;
                break;
        }
    }
    return c;
}

/** Results per rule set, most played first. */
export function summarizePlaytests(records: PlaytestRecord[]): PlaytestSummary[] {
    const by = new Map<string, PlaytestRecord[]>();
    for (const r of records) by.set(r.rules, [...(by.get(r.rules) ?? []), r]);
    return [...by.entries()]
        .map(([rules, games]) => {
            const bot = games.filter(g => g.mode === 'bot');
            const decided = games.filter(g => g.winner !== 'draw');
            return {
                rules,
                games: games.length,
                light: games.filter(g => g.winner === 'light').length,
                dark: games.filter(g => g.winner === 'dark').length,
                draws: games.filter(g => g.winner === 'draw').length,
                forcebreak: games.filter(g => g.reason === 'forcebreak').length,
                atoms: games.filter(g => g.reason === 'atoms').length,
                atommate: games.filter(g => g.reason === 'atommate').length,
                humanWins: bot.filter(g => g.winner === g.humanSide).length,
                botGames: bot.length,
                avgCycles: games.reduce((n, g) => n + g.cycles, 0) / games.length,
                firstLeadWins: decided.length ? decided.filter(g => g.winner === g.firstLead).length / decided.length : 0,
            };
        })
        .sort((a, b) => b.games - a.games);
}

const csvCell = (v: unknown): string => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per game: the result, the counts, then every option (prefixed `opt.`). */
export function playtestsCsv(records: PlaytestRecord[]): string {
    const optionKeys = Object.keys(Axis.DEFAULT_OPTIONS) as (keyof Axis.Options)[];
    const countKeys = Object.keys(countEvents([])) as (keyof PlaytestCounts)[];
    const head = [
        'id', 'playedAt', 'finishedAt', 'rules', 'mode', 'humanSide', 'seed', 'winner', 'reason', 'ending', 'cycles', 'firstLead',
        'atomsLight', 'atomsDark', 'force', 'lostLight', 'lostDark', 'actions',
        ...countKeys, 'note', ...optionKeys.map(k => `opt.${k}`),
    ];
    const rows = records.map(r => [
        r.id, r.playedAt, r.finishedAt, r.rules, r.mode, r.humanSide, r.seed, r.winner, r.reason, r.ending, r.cycles, r.firstLead,
        r.atoms.light, r.atoms.dark, r.force, r.lost.light, r.lost.dark, r.actions.length,
        ...countKeys.map(k => r.counts[k]), r.note, ...optionKeys.map(k => r.options[k]),
    ]);
    return [head, ...rows].map(row => row.map(csvCell).join(',')).join('\n');
}

/** Hands the browser a file to save. */
export function downloadText(filename: string, text: string, type: string): void {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
