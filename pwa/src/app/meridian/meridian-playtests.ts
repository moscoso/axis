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

/** How often each kind of move and effect happened in a game. */
export interface PlaytestCounts {
    casts: number;
    resonantCasts: number;
    /** v3.8: Gems Cast with a pair (also counted in `casts`). */
    gemCasts: number;
    charges: number;
    evolvesByDie: number;
    evolvesByRay: number;
    bursts: number;
    drains: number;
    breaksByDie: number;
    breaksBySpike: number;
    builds: number;
    warps: number;
    wildPushes: number;
    cracks: number;
    connectSteps: number;
    skipped: number;
    /** v3.8: dice spent by Passing with no move (each is Force). */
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
    /** Games decided by Crystals: what ended them. */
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
    /** Games won by four Atoms in a line (v3.7). */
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
 * Saved options brought up to date: any option added since they were saved
 * takes the current default, except v3.8's rules (`tiers`, `castOnElement`,
 * `passForce`), which take their "off" values so custom rules saved before
 * they existed keep meaning what they did. Options that match a preset are
 * that preset.
 */
export function withDefaults(options: Partial<Meridian.Options> | undefined): Meridian.Options {
    if (!options) return { ...Meridian.DEFAULT_OPTIONS };
    // Options saved as a preset (whatever its layout and draft order) stay that preset, with any rule it has gained since.
    const keys = (Object.keys(options) as (keyof Meridian.Options)[]).filter(k => k !== 'layout' && k !== 'draftOrder');
    const preset = Object.values(Meridian.PRESETS).find(p => keys.every(k => p[k] === options[k]));
    if (preset) return { ...preset, ...options };
    return { ...Meridian.DEFAULT_OPTIONS, ...BEFORE_V38, ...options };
}

/** v3.8's rules, off: what custom options saved before they existed meant. */
const BEFORE_V38: Partial<Meridian.Options> = { tiers: false, castOnElement: false, passForce: 0 };

export function keepRecent(records: PlaytestRecord[]): PlaytestRecord[] {
    return records.length > MAX_RECORDS ? records.slice(records.length - MAX_RECORDS) : records;
}

/** Tallies a game's moves and effects from its events. */
export function countEvents(events: Meridian.MeridianEvent[]): PlaytestCounts {
    const c: PlaytestCounts = {
        casts: 0,
        resonantCasts: 0,
        gemCasts: 0,
        charges: 0,
        evolvesByDie: 0,
        evolvesByRay: 0,
        bursts: 0,
        drains: 0,
        breaksByDie: 0,
        breaksBySpike: 0,
        builds: 0,
        warps: 0,
        wildPushes: 0,
        cracks: 0,
        connectSteps: 0,
        skipped: 0,
        passedDice: 0,
    };
    for (const e of events) {
        switch (e.type) {
            case 'Rune Placed':
                c.casts++;
                if (e.payload.resonant) c.resonantCasts++;
                if (e.payload.pairDieId !== undefined) c.gemCasts++;
                break;
            case 'Rune Targeted': {
                const effect = e.payload.effect;
                if (effect === 'activate') c.charges++;
                else if (effect === 'forge') c.evolvesByDie++;
                else if (effect === 'detonate') c.bursts++;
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
            case 'Crystal Built':
                c.builds++;
                break;
            case 'Crystal Transmuted':
                c.warps++;
                break;
            case 'Rift Pushed':
                if (e.payload.face === 'wild') c.wildPushes++;
                break;
            case 'Crystal Cracked':
                c.cracks++;
                break;
            case 'Rift Moved':
                if (e.payload.cause === 'crystal') c.connectSteps += Math.abs(e.payload.to - e.payload.from);
                break;
            case 'Die Skipped':
                c.skipped++;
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
