/**
 * A set of look-and-feel values that the debug panel edits live and
 * `localStorage` keeps: the Force track's, the action button's. Values are
 * checked against a schema (numbers clamped to their ranges, colors as
 * `#rrggbb`, choices from their list), so a stale or hand-edited export can
 * never break the page. Nothing here touches the game.
 */

export interface NumberSpec {
    min: number;
    max: number;
    step: number;
    label: string;
}

export interface TuningSchema<T> {
    /** Each number's range and step, and its label. */
    numbers: Partial<Record<keyof T, NumberSpec>>;
    /** Color values (`#rrggbb`), with their labels. */
    colors?: Partial<Record<keyof T, string>>;
    /** Values from a fixed list, with their labels. */
    choices?: Partial<Record<keyof T, { label: string; options: readonly string[] }>>;
    /** Values never restored from storage (they start at their default every visit). */
    transient?: ReadonlyArray<keyof T>;
}

type Listener<T> = (value: T, changed: ReadonlyArray<keyof T>) => void;

export class TuningStore<T extends object> {
    private current: T;
    private readonly listeners = new Set<Listener<T>>();

    constructor(
        private readonly storageKey: string,
        readonly defaults: Readonly<T>,
        readonly schema: TuningSchema<T>
    ) {
        this.current = { ...defaults, ...this.load() };
    }

    get value(): Readonly<T> {
        return this.current;
    }

    /** Changes some values and keeps them. */
    set(patch: Partial<T>): void {
        const clean = this.sanitize(patch as Partial<Record<keyof T, unknown>>);
        const changed = (Object.keys(clean) as (keyof T)[]).filter(k => clean[k] !== this.current[k]);
        if (!changed.length) return;
        this.current = { ...this.current, ...clean };
        this.save();
        for (const listener of this.listeners) listener(this.current, changed);
    }

    reset(): void {
        this.set({ ...this.defaults });
        try {
            localStorage.removeItem(this.storageKey);
        } catch {
            // Storage unavailable: nothing to clear.
        }
    }

    /** Every value, as JSON. */
    export(): string {
        return JSON.stringify(this.current, null, 2);
    }

    /** Takes values from JSON; unknown keys and wrong types are ignored. Returns false if it isn't JSON. */
    import(json: string): boolean {
        let parsed: unknown;
        try {
            parsed = JSON.parse(json);
        } catch {
            return false;
        }
        if (!parsed || typeof parsed !== 'object') return false;
        this.set(parsed as Partial<T>);
        return true;
    }

    subscribe(listener: Listener<T>): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    /** Keeps only known keys with the right types: numbers clamped to their ranges, colors as #rrggbb, choices from their lists. */
    private sanitize(input: Partial<Record<keyof T, unknown>>): Partial<T> {
        const out: Partial<Record<keyof T, unknown>> = {};
        for (const k of Object.keys(this.defaults) as (keyof T)[]) {
            const v = input[k];
            const d = this.defaults[k];
            if (v === undefined) continue;
            if (typeof d === 'number' && typeof v === 'number' && Number.isFinite(v)) {
                const r = this.schema.numbers[k];
                out[k] = r ? Math.min(r.max, Math.max(r.min, v)) : v;
            } else if (this.schema.colors?.[k] && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) {
                out[k] = v;
            } else if (this.schema.choices?.[k] && typeof v === 'string' && this.schema.choices[k]!.options.includes(v)) {
                out[k] = v;
            } else if (typeof d === 'boolean' && typeof v === 'boolean') {
                out[k] = v;
            }
        }
        return out as Partial<T>;
    }

    private load(): Partial<T> {
        try {
            const raw = localStorage.getItem(this.storageKey);
            const saved: Partial<T> = raw ? this.sanitize(JSON.parse(raw)) : {};
            for (const k of this.schema.transient ?? []) delete saved[k];
            return saved;
        } catch {
            return {};
        }
    }

    private save(): void {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(this.current));
        } catch {
            // Storage full or blocked: the tuning still applies for this visit.
        }
    }
}
