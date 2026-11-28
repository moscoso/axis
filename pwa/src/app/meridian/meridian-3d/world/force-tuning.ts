import { ease, Ease } from './tween';

/**
 * The Force track's look and feel, in one place: the debug panel edits it,
 * `localStorage` keeps it, and the track reads it every frame (and rebuilds
 * its housing when a size changes). Nothing here touches the game.
 */
export interface ForceTuning {
    /** The marble's radius, in world units. */
    marbleRadius: number;
    /** How high the marble's centre floats over the housing's top. */
    hoverHeight: number;
    /** The brightness of the marble's core. */
    coreIntensity: number;
    /** How fast the marble's inner energy turns. */
    swirlSpeed: number;
    /** 0: a milky, nearly opaque marble; 1: clear glass with energy inside. */
    transparency: number;
    /** The marble's surface: 0 polished, 1 frosted. */
    roughness: number;
    /** How strongly the veins show inside the marble. */
    veinIntensity: number;
    /** The channel's half-width. */
    trackWidth: number;
    /** How deep the channel is cut into the housing. */
    trackDepth: number;
    /** Half the channel's length: the notches spread evenly along it. */
    trackLength: number;
    /** The gold trim's width. */
    trimThickness: number;
    /** How much the marble and the channel glow (and so how much they bloom). */
    glow: number;
    /** Energy motes running down the lit channel; 0 turns them off. */
    particles: number;
    /** Seconds to move one notch; longer moves take a little longer. */
    moveSeconds: number;
    moveEasing: ForceEasing;
    /** The status label's scale. */
    labelSize: number;
    /** Pixels between the track and the status label. */
    labelOffset: number;
    /** Light's energy. */
    lightColor: string;
    /** Dark's energy. */
    darkColor: string;
}

export type ForceEasing = 'settle' | 'smooth' | 'snappy' | 'spring';

/** A damped spring from rest: it speeds up, overshoots by about 5% near the end, and settles. */
const spring = (t: number) => 1 - Math.exp(-4.3 * t) * (Math.cos(4.5 * t) + (4.3 / 4.5) * Math.sin(4.5 * t));
const SPRING_END = spring(1);

export const FORCE_EASINGS: Record<ForceEasing, Ease> = {
    /** Speeds up from rest and lands with a restrained overshoot. */
    settle: t => spring(t) - (SPRING_END - 1) * t ** 4,
    smooth: ease.inOutCubic,
    snappy: ease.outCubic,
    spring: ease.outElastic,
};

export const FORCE_TUNING_DEFAULTS: Readonly<ForceTuning> = {
    marbleRadius: 0.2,
    hoverHeight: 0.13,
    coreIntensity: 1,
    swirlSpeed: 0.55,
    transparency: 0.6,
    roughness: 0.12,
    veinIntensity: 0.85,
    trackWidth: 0.2,
    trackDepth: 0.16,
    trackLength: 2.6,
    trimThickness: 0.03,
    glow: 1,
    particles: 1,
    moveSeconds: 0.38,
    moveEasing: 'settle',
    labelSize: 1,
    labelOffset: 14,
    lightColor: '#ffc978',
    darkColor: '#9a7bff',
};

/** Each number's range and step, for the debug panel. */
export const FORCE_TUNING_RANGES: Partial<Record<keyof ForceTuning, { min: number; max: number; step: number; label: string }>> = {
    marbleRadius: { min: 0.12, max: 0.3, step: 0.005, label: 'Marble radius' },
    hoverHeight: { min: 0, max: 0.4, step: 0.01, label: 'Hover height' },
    coreIntensity: { min: 0, max: 3, step: 0.05, label: 'Core intensity' },
    swirlSpeed: { min: 0, max: 2, step: 0.05, label: 'Swirl speed' },
    transparency: { min: 0, max: 1, step: 0.02, label: 'Transparency' },
    roughness: { min: 0, max: 1, step: 0.02, label: 'Roughness' },
    veinIntensity: { min: 0, max: 2, step: 0.05, label: 'Vein intensity' },
    trackWidth: { min: 0.14, max: 0.3, step: 0.005, label: 'Track width' },
    trackDepth: { min: 0.04, max: 0.24, step: 0.01, label: 'Track depth' },
    trackLength: { min: 1.6, max: 3.2, step: 0.05, label: 'Notch spacing (length)' },
    trimThickness: { min: 0.01, max: 0.08, step: 0.005, label: 'Gold trim' },
    glow: { min: 0, max: 2.5, step: 0.05, label: 'Glow (bloom)' },
    particles: { min: 0, max: 3, step: 0.1, label: 'Particle density' },
    moveSeconds: { min: 0.15, max: 1, step: 0.01, label: 'Move duration (s)' },
    labelSize: { min: 0.7, max: 1.6, step: 0.05, label: 'Label size' },
    labelOffset: { min: 0, max: 60, step: 1, label: 'Label offset (px)' },
};

/** Sizes that change the housing's geometry, which is rebuilt when one changes. */
export const FORCE_GEOMETRY_KEYS: ReadonlyArray<keyof ForceTuning> = ['trackWidth', 'trackDepth', 'trackLength', 'trimThickness'];

/** The debug panel's animation previews: the track alone plays them, and the game is never touched. */
export type ForceDemo = 'one' | 'two' | 'cross' | 'seize' | 'victory';

const STORAGE_KEY = 'meridian.force-tuning.v1';

type Listener = (tuning: ForceTuning, changed: ReadonlyArray<keyof ForceTuning>) => void;
type DemoListener = (demo: ForceDemo) => void;

/** The tuning in force, shared by the track and the debug panel. */
class ForceTuningStore {
    private current: ForceTuning;
    private readonly listeners = new Set<Listener>();
    private readonly demoListeners = new Set<DemoListener>();

    constructor() {
        this.current = { ...FORCE_TUNING_DEFAULTS, ...this.load() };
    }

    get value(): Readonly<ForceTuning> {
        return this.current;
    }

    /** Changes some values and keeps them. */
    set(patch: Partial<ForceTuning>): void {
        const changed = (Object.keys(patch) as (keyof ForceTuning)[]).filter(k => patch[k] !== undefined && patch[k] !== this.current[k]);
        if (!changed.length) return;
        this.current = { ...this.current, ...sanitize(patch) };
        this.save();
        for (const listener of this.listeners) listener(this.current, changed);
    }

    reset(): void {
        this.set({ ...FORCE_TUNING_DEFAULTS });
        try {
            localStorage.removeItem(STORAGE_KEY);
        } catch {
            // Storage unavailable: nothing to clear.
        }
    }

    /** The values that differ from the defaults, as JSON. */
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
        this.set(sanitize(parsed as Partial<ForceTuning>));
        return true;
    }

    subscribe(listener: Listener): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    /** Asks the track to play an animation preview. */
    demo(demo: ForceDemo): void {
        for (const listener of this.demoListeners) listener(demo);
    }

    onDemo(listener: DemoListener): () => void {
        this.demoListeners.add(listener);
        return () => this.demoListeners.delete(listener);
    }

    private load(): Partial<ForceTuning> {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return raw ? sanitize(JSON.parse(raw)) : {};
        } catch {
            return {};
        }
    }

    private save(): void {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current));
        } catch {
            // Storage full or blocked: the tuning still applies for this visit.
        }
    }
}

/** Keeps only known keys with the right types, numbers clamped to their ranges. */
function sanitize(input: Partial<Record<keyof ForceTuning, unknown>>): Partial<ForceTuning> {
    const out: Partial<Record<keyof ForceTuning, unknown>> = {};
    for (const k of Object.keys(FORCE_TUNING_DEFAULTS) as (keyof ForceTuning)[]) {
        const v = input[k];
        const d = FORCE_TUNING_DEFAULTS[k];
        if (typeof d === 'number' && typeof v === 'number' && Number.isFinite(v)) {
            const r = FORCE_TUNING_RANGES[k];
            out[k] = r ? Math.min(r.max, Math.max(r.min, v)) : v;
        } else if (k === 'moveEasing' && typeof v === 'string' && v in FORCE_EASINGS) {
            out[k] = v;
        } else if ((k === 'lightColor' || k === 'darkColor') && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) {
            out[k] = v;
        }
    }
    return out as Partial<ForceTuning>;
}

export const forceTuning = new ForceTuningStore();
