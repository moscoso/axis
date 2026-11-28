import { Meridian, PlayerSide } from 'axis-models';

/**
 * Playtest bookkeeping for Meridian, kept in the browser's local storage:
 * named rule sets, the last setup, and a record of every finished game (its
 * rules, seed and moves, so it can be replayed exactly, plus the numbers
 * worth comparing). Everything here is plain data; the controller owns the
 * signals and calls these to read and write.
 */

/** A named, saved set of options. */
export interface RuleSet {
    name: string;
    options: Meridian.Options;
    savedAt: string;
}

/**
 * How often each kind of move and effect happened in a game. The names are
 * the CSV's columns, kept from earlier builds so exports stay comparable;
 * records saved by those builds may have other counts, or lack some of these.
 */
export interface PlaytestCounts {
    /** Every Cast, a Rune or a Gem. */
    casts: number;
    /** Gems Cast with a pair (also counted in `casts`). */
    gemCasts: number;
    /** Runes Evolved to Gems by a die. */
    charges: number;
    /** Gems Evolved to Atoms by a die. */
    evolvesByDie: number;
    /** Gems Evolved to Atoms by a pulse. */
    evolvesByRay: number;
    /** Gems Attacked down to Runes by a die. */
    drains: number;
    /** Runes broken by a die. */
    breaksByDie: number;
    /** Runes broken by a pulse. */
    breaksBySpike: number;
    /** Atoms knocked down to Gems, by a die or a pulse. */
    cracks: number;
    warps: number;
    /** Dice spent by Passing with no move (each is Force). */
    passedDice: number;
}

/** One finished game. */
export interface PlaytestRecord {
    /** Unique per game; a game finished again after an undo replaces its record. */
    id: string;
    playedAt: string;
    finishedAt: string;
    /** The rule set it was played under: a saved set's name, a preset, or 'custom'. */
    rules: string;
    options: Meridian.Options;
    seed: number;
    mode: 'bot' | 'local';
    /** Bot games: the side the human played. */
    humanSide: PlayerSide | null;
    winner: PlayerSide | 'draw';
    reason: Meridian.WinReason;
    /** Games decided by Atoms: what ended them. */
    ending: Meridian.CrystalEnding | null;
    rounds: number;
    firstLead: PlayerSide;
    crystals: Record<PlayerSide, number>;
    rift: number;
    lost: Record<PlayerSide, number>;
    supply: Record<PlayerSide, number>;
    counts: PlaytestCounts;
    /** Every action in order: with `seed` and `options` it rebuilds the game. */
    actions: Meridian.Action[];
    note: string;
}

/** One rule set's results, for the Playtests table. */
export interface PlaytestSummary {
    rules: string;
    games: number;
    light: number;
    dark: number;
    draws: number;
    rift: number;
    crystals: number;
    /** Games won by four Atoms in a line (Atommate). */
    alignment: number;
    /** Bot games the human won, of bot games played. */
    humanWins: number;
    botGames: number;
    avgRounds: number;
    firstLeadWins: number;
}

export const STORAGE = {
    ruleSets: 'axis.meridian.rulesets',
    setup: 'axis.meridian.setup',
    playtests: 'axis.meridian.playtests',
} as const;

/** Old records are dropped past this many, so storage stays small. */
const MAX_RECORDS = 500;

export function readJson<T>(key: string, fallback: T): T {
    try {
        const raw = localStorage.getItem(key);
        return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
        return fallback;
    }
}

export function writeJson(key: string, value: unknown): void {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Private mode or full storage: this just isn't remembered.
    }
}

/**
 * Saved options, from this build or an earlier one, as a valid rule set: an
 * option keeps its saved value (when it is of the right type) and otherwise
 * takes its default, and options that no longer exist are dropped, so setups
 * and rule sets saved under earlier drafts still load.
 */
export function withDefaults(options: Partial<Meridian.Options> | undefined): Meridian.Options {
    const defaults = Meridian.DEFAULT_OPTIONS;
    const old = (options ?? {}) as Record<string, unknown>;
    const keys = (Object.keys(defaults) as (keyof Meridian.Options)[]).filter(k => typeof old[k] === typeof defaults[k]);
    const saved = Object.fromEntries(keys.map(k => [k, old[k]])) as Partial<Meridian.Options>;
    // Options saved as a preset (whatever its layout and draft order) stay that preset, with any rule it has gained since.
    const rules = keys.filter(k => k !== 'layout' && k !== 'draftOrder');
    const preset = Object.values(Meridian.PRESETS).find(p => rules.every(k => p[k] === saved[k]));
    return { ...(preset ?? defaults), ...saved };
}

export function keepRecent(records: PlaytestRecord[]): PlaytestRecord[] {
    return records.length > MAX_RECORDS ? records.slice(records.length - MAX_RECORDS) : records;
}

/** Tallies a game's moves and effects from its events. */
export function countEvents(events: Meridian.MeridianEvent[]): PlaytestCounts {
    const c: PlaytestCounts = {
        casts: 0,
        gemCasts: 0,
        charges: 0,
        evolvesByDie: 0,
        evolvesByRay: 0,
        drains: 0,
        breaksByDie: 0,
        breaksBySpike: 0,
        cracks: 0,
        warps: 0,
        passedDice: 0,
    };
    for (const e of events) {
        switch (e.type) {
            case 'Rune Placed':
                c.casts++;
                if (e.payload.pairDieId !== undefined) c.gemCasts++;
                break;
            case 'Rune Targeted': {
                const effect = e.payload.effect;
                if (effect === 'activate') c.charges++;
                else if (effect === 'forge') c.evolvesByDie++;
                else if (effect === 'strike') c.drains++;
                else if (effect === 'shatter') c.breaksByDie++;
                break;
            }
            case 'Rune Crystallized':
                if (!e.payload.forged) c.evolvesByRay++;
                break;
            case 'Rune Shattered':
                if (e.payload.cause === 'pulse') c.breaksBySpike++;
                break;
            case 'Crystal Transmuted':
                c.warps++;
                break;
            case 'Crystal Cracked':
                c.cracks++;
                break;
            case 'Dice Passed':
                c.passedDice += e.payload.dieIds.length;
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
                rift: games.filter(g => g.reason === 'rift-break').length,
                crystals: games.filter(g => g.reason === 'crystals').length,
                alignment: games.filter(g => g.reason === 'alignment').length,
                humanWins: bot.filter(g => g.winner === g.humanSide).length,
                botGames: bot.length,
                avgRounds: games.reduce((n, g) => n + g.rounds, 0) / games.length,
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
    const optionKeys = Object.keys(Meridian.DEFAULT_OPTIONS) as (keyof Meridian.Options)[];
    const countKeys = Object.keys(countEvents([])) as (keyof PlaytestCounts)[];
    const head = [
        'id', 'playedAt', 'finishedAt', 'rules', 'mode', 'humanSide', 'seed', 'winner', 'reason', 'ending', 'rounds', 'firstLead',
        'crystalsLight', 'crystalsDark', 'rift', 'lostLight', 'lostDark', 'supplyLight', 'supplyDark', 'actions',
        ...countKeys, 'note', ...optionKeys.map(k => `opt.${k}`),
    ];
    const rows = records.map(r => [
        r.id, r.playedAt, r.finishedAt, r.rules, r.mode, r.humanSide, r.seed, r.winner, r.reason, r.ending, r.rounds, r.firstLead,
        r.crystals.light, r.crystals.dark, r.rift, r.lost.light, r.lost.dark, r.supply.light, r.supply.dark, r.actions.length,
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
