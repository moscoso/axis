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
    /** The rules draft it was saved under (from v3.20; an earlier one's options read differently now). */
    draft?: string;
}

/** How often each kind of move and effect happened in a game. The names are the CSV's columns. */
export interface PlaytestCounts {
    /** New pieces on empty squares. */
    seeds: number;
    /** Atoms Seeded (also counted in `seeds`). */
    atomSeeds: number;
    /** Dice spent on a Grow. */
    grows: number;
    /** Atoms Grown: each fired rays that warp. */
    atomGrows: number;
    /** Pieces a ray lifted a tier. */
    raisedByRays: number;
    /** Their pieces a ray dropped a tier (not Void). */
    hacks: number;
    /** Runes dropped out of the game. */
    voids: number;
    /** Atoms dropped to Cores. */
    atomHacks: number;
    /** Dice spent on a Pull. */
    pulls: number;
    /** The Force moved by Pulls, in all. */
    pullForce: number;
    /** Atoms a ray reached that pulled the Force 1. */
    atomPulls: number;
    nukes: number;
    /** The Force Nukes gave, in all. */
    nukeForce: number;
    /** Steps an Atom Nuke broke off the track. */
    brokenSteps: number;
    /** Actions passed over: a player with dice but no move. */
    passes: number;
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
    /** The rules draft it was played under (from v3.20): only this draft's engine replays it. */
    draft?: string;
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

/**
 * Where games and rule sets saved under drafts before v3.21 are set aside
 * (the git tags `v3.17-final` to `v3.20-final` play them; each save from
 * v3.20 on names its draft). Those set aside earlier stay under
 * `axis.playtests.before-v3.18`, `before-v3.19` and `before-v3.20`.
 */
const ARCHIVE = {
    ruleSets: 'axis.rulesets.before-v3.21',
    playtests: 'axis.playtests.before-v3.21',
} as const;

/** Old records are dropped past this many, so storage stays small. */
const MAX_RECORDS = 500;

/** Saved options as a valid rule set: an option keeps its saved value when it is valid, and otherwise takes its default. */
export function withDefaults(options: Partial<Axis.Options> | undefined): Axis.Options {
    return Axis.normalizeOptions({ ...Axis.DEFAULT_OPTIONS, ...options });
}

export function keepRecent(records: PlaytestRecord[]): PlaytestRecord[] {
    return records.length > MAX_RECORDS ? records.slice(records.length - MAX_RECORDS) : records;
}

/** Saved under an earlier draft (anything saved before v3.20 has no stamp): this engine plays its moves and options differently. */
export const isEarlierDraft = (saved: { draft?: unknown }): boolean => saved.draft !== Axis.CURRENT_DRAFT;

/**
 * The entries saved under `key` from this draft. Those from earlier drafts
 * can't be replayed by this engine: they are moved, once, to `archive`, so
 * nothing is lost.
 */
function readCurrent<T extends { draft?: unknown }>(key: string, archive: string): T[] {
    const saved = readJson<T[]>(key, []);
    const earlier = saved.filter(isEarlierDraft);
    if (!earlier.length) return saved;
    writeJson(archive, [...readJson<T[]>(archive, []), ...earlier]);
    const current = saved.filter(r => !isEarlierDraft(r));
    writeJson(key, current);
    return current;
}

/** Every saved game from this draft, oldest first. */
export function readPlaytests(): PlaytestRecord[] {
    return readCurrent<PlaytestRecord>(STORAGE.playtests, ARCHIVE.playtests);
}

/** Every saved rule set from this draft. */
export function readRuleSets(): RuleSet[] {
    return readCurrent<RuleSet>(STORAGE.ruleSets, ARCHIVE.ruleSets).map(r => ({ ...r, options: withDefaults(r.options) }));
}

/** Tallies a game's moves and effects from its events. */
export function countEvents(events: Axis.GameEvent[]): PlaytestCounts {
    const c: PlaytestCounts = {
        seeds: 0,
        atomSeeds: 0,
        grows: 0,
        atomGrows: 0,
        raisedByRays: 0,
        hacks: 0,
        voids: 0,
        atomHacks: 0,
        pulls: 0,
        pullForce: 0,
        atomPulls: 0,
        nukes: 0,
        nukeForce: 0,
        brokenSteps: 0,
        passes: 0,
    };
    for (const e of events) {
        switch (e.type) {
            case 'Piece Seeded':
                c.seeds++;
                if (e.payload.tier === 'atom') c.atomSeeds++;
                break;
            case 'Die Used':
                c.grows++;
                if (e.payload.tier === 'atom') c.atomGrows++;
                break;
            case 'Piece Grown':
                if (e.payload.cause === 'wave') c.raisedByRays++;
                break;
            case 'Piece Hacked':
                if (e.payload.to === null) c.voids++;
                else c.hacks++;
                if (e.payload.from === 'atom') c.atomHacks++;
                break;
            case 'Dice Pulled':
                c.pulls += e.payload.dieIds.length;
                c.pullForce += e.payload.force;
                break;
            case 'Atom Pulled':
                c.atomPulls++;
                break;
            case 'Atom Nuked':
                c.nukes++;
                c.nukeForce += e.payload.force;
                break;
            case 'Force Step Broken':
                c.brokenSteps++;
                break;
            case 'Turn Passed':
                c.passes++;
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
