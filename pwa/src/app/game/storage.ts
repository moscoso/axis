/**
 * What the page remembers between visits, in this browser's localStorage.
 * Blocked or full storage (private browsing, say) just forgets: reads give
 * the fallback and writes do nothing.
 */
export function readText(key: string): string | null {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

export function writeText(key: string, value: string): void {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Not remembered.
    }
}

export function readJson<T>(key: string, fallback: T): T {
    const raw = readText(key);
    if (!raw) return fallback;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
}

export function writeJson(key: string, value: unknown): void {
    writeText(key, JSON.stringify(value));
}

/** Keys saved under the game's code name (Meridian), and where they live now. */
const RENAMED: Record<string, string> = {
    'axis.meridian.setup': 'axis.setup',
    'axis.meridian.rulesets': 'axis.rulesets',
    'axis.meridian.playtests': 'axis.playtests',
    'axis.meridian.player': 'axis.player',
    'axis.meridian.theme': 'axis.theme',
    'axis.meridian.sound': 'axis.sound',
    'axis.meridian.log': 'axis.log',
    'axis.meridian.view': 'axis.view',
    'meridian.force-tuning.v1': 'axis.force-tuning.v1',
    'meridian.action-button.v1': 'axis.action-button.v1',
};

/**
 * Moves what was saved under an old key to its new one (unless the new one
 * already has something), then drops the old key. Run once at startup, before
 * the page reads anything.
 */
export function migrateStorage(): void {
    for (const [from, to] of Object.entries(RENAMED)) {
        const value = readText(from);
        if (value === null) continue;
        if (readText(to) === null) writeText(to, value);
        try {
            localStorage.removeItem(from);
        } catch {
            // Blocked storage: nothing to move anyway.
        }
    }
}
