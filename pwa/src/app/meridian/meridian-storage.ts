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
