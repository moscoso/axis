import * as THREE from 'three';
import type { Axis } from 'axis-models';
import { drawGlyph } from './textures';

// ─── Tileable procedural noise ──────────────────────────────────────────────
// Everything here wraps, so the generated maps tile seamlessly in world space.
// Periods are powers of two so wrapping is a bit mask.

/** A 32-bit integer hash of a lattice point, in [0, 1). */
export function hash3(x: number, y: number, s: number): number {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul((s | 0) + 0x632be5ab, 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

/** Tileable fractal value noise over [0, 1)², about [0, 1]. `period` (a power of two) is the base octave's cell count. */
export class Fbm {
    private readonly tables: Float32Array[] = [];
    private readonly periods: number[] = [];
    private readonly amps: number[] = [];

    constructor(period: number, seed: number, octaves = 4) {
        let amp = 0.5;
        let norm = 0;
        for (let o = 0; o < octaves; o++) {
            const p = period << o;
            const t = new Float32Array(p * p);
            for (let y = 0; y < p; y++) for (let x = 0; x < p; x++) t[y * p + x] = hash3(x, y, seed + o * 31);
            this.tables.push(t);
            this.periods.push(p);
            this.amps.push(amp);
            norm += amp;
            amp *= 0.5;
        }
        for (let o = 0; o < octaves; o++) this.amps[o] /= norm;
    }

    sample(u: number, v: number): number {
        let sum = 0;
        for (let o = 0; o < this.tables.length; o++) {
            const p = this.periods[o];
            const t = this.tables[o];
            const m = p - 1;
            const x = u * p;
            const y = v * p;
            const xi = Math.floor(x);
            const yi = Math.floor(y);
            const fx = x - xi;
            const fy = y - yi;
            const ux = fx * fx * (3 - 2 * fx);
            const uy = fy * fy * (3 - 2 * fy);
            const x0 = xi & m;
            const x1 = (xi + 1) & m;
            const y0 = (yi & m) * p;
            const y1 = ((yi + 1) & m) * p;
            const a = t[y0 + x0];
            const b = t[y0 + x1];
            const c = t[y1 + x0];
            const d = t[y1 + x1];
            sum += this.amps[o] * (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy);
        }
        return sum;
    }
}

/** Samples `fn` on a coarse wrapping G×G grid, for smooth low-frequency fields. Read it back with `grid`. */
export function coarse(G: number, fn: (u: number, v: number) => number): Float32Array {
    const out = new Float32Array(G * G);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) out[y * G + x] = fn(x / G, y / G);
    return out;
}

/** Bilinear, wrapping read of a `coarse` grid at (u, v) in [0, 1). */
export function grid(g: Float32Array, G: number, u: number, v: number): number {
    const x = u * G;
    const y = v * G;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const m = G - 1;
    const x0 = xi & m;
    const x1 = (xi + 1) & m;
    const y0 = (yi & m) * G;
    const y1 = ((yi + 1) & m) * G;
    const a = g[y0 + x0];
    const b = g[y0 + x1];
    const c = g[y1 + x0];
    const d = g[y1 + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export interface VoronoiSample {
    /** Distance to the nearest cell edge, in cell units. */
    edge: number;
    /** The nearest cell's id (stable across wraps). */
    id: number;
    /** The nearest feature point, in cell units (unwrapped). */
    px: number;
    py: number;
}

export const voronoiSample = (): VoronoiSample => ({ edge: 0, id: 0, px: 0, py: 0 });

/** A tileable Voronoi diagram of `n`×`n` jittered cells over [0, 1)²; `n` is a power of two. */
export class Voronoi {
    private readonly ox: Float32Array;
    private readonly oy: Float32Array;

    constructor(
        readonly n: number,
        seed: number,
        jitter = 0.85
    ) {
        this.ox = new Float32Array(n * n);
        this.oy = new Float32Array(n * n);
        for (let i = 0; i < n * n; i++) {
            this.ox[i] = 0.5 + (hash3(i % n, Math.floor(i / n), seed) - 0.5) * jitter;
            this.oy[i] = 0.5 + (hash3(i % n, Math.floor(i / n), seed + 101) - 0.5) * jitter;
        }
    }

    /** Samples at (u, v) (any value wraps). Writes into and returns `out`. */
    sample(u: number, v: number, out: VoronoiSample): VoronoiSample {
        const n = this.n;
        const m = n - 1;
        const x = u * n;
        const y = v * n;
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        const fx = x - ix;
        const fy = y - iy;
        let md = 9;
        let mrx = 0;
        let mry = 0;
        let mid = 0;
        let mi = 0;
        let mj = 0;
        for (let j = -1; j <= 1; j++) {
            const row = ((iy + j) & m) * n;
            for (let i = -1; i <= 1; i++) {
                const c = row + ((ix + i) & m);
                const rx = i + this.ox[c] - fx;
                const ry = j + this.oy[c] - fy;
                const d = rx * rx + ry * ry;
                if (d < md) {
                    md = d;
                    mrx = rx;
                    mry = ry;
                    mid = c;
                    mi = i;
                    mj = j;
                }
            }
        }
        let me = 9;
        for (let j = mj - 1; j <= mj + 1; j++) {
            const row = ((iy + j) & m) * n;
            for (let i = mi - 1; i <= mi + 1; i++) {
                const c = row + ((ix + i) & m);
                if (c === mid && i === mi && j === mj) continue;
                const rx = i + this.ox[c] - fx;
                const ry = j + this.oy[c] - fy;
                const dx = rx - mrx;
                const dy = ry - mry;
                const len2 = dx * dx + dy * dy;
                if (len2 < 1e-6) continue;
                const e = ((mrx + rx) * 0.5 * dx + (mry + ry) * 0.5 * dy) / Math.sqrt(len2);
                if (e < me) me = e;
            }
        }
        out.edge = me;
        out.id = mid;
        out.px = ix + mi + this.ox[mid];
        out.py = iy + mj + this.oy[mid];
        return out;
    }
}

export const smoothstep = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// ─── Baking in the background ───────────────────────────────────────────────

/** A texture bake that yields now and then so it can run in slices between frames. */
export type Bake<T> = Generator<void, T, void>;

const jobs: { gen: Bake<unknown>; resolve: (value: unknown) => void; reject: (error: unknown) => void }[] = [];
let pumping = false;
/** Slices run as message tasks: unlike timers they are not clamped or throttled, and frames still render between them. */
let channel: MessageChannel | null = null;

function pump(): void {
    pumping = false;
    const start = performance.now();
    while (jobs.length && performance.now() - start < 8) {
        const job = jobs[0];
        try {
            const step = job.gen.next();
            if (step.done) {
                jobs.shift();
                job.resolve(step.value);
            }
        } catch (e) {
            jobs.shift();
            job.reject(e);
        }
    }
    if (jobs.length) schedule();
}

function schedule(): void {
    if (pumping) return;
    pumping = true;
    if (!channel) {
        channel = new MessageChannel();
        channel.port1.onmessage = pump;
    }
    channel.port2.postMessage(0);
}

/** Runs `gen` in slices of a few milliseconds between frames. */
export function bakeLater<T>(gen: Bake<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        jobs.push({ gen, resolve: resolve as (value: unknown) => void, reject });
        schedule();
    });
}

/** Runs `gen` to completion now. */
export function bakeNow<T>(gen: Bake<T>): T {
    let step = gen.next();
    while (!step.done) step = gen.next();
    return step.value;
}

// ─── Map assembly ───────────────────────────────────────────────────────────

/** The three maps every procedural surface here produces. */
export interface SurfaceMaps {
    /** Base color (sRGB). */
    albedo: THREE.Texture;
    /** R = glow mask (custom shaders), G = roughness, B = metalness. */
    data: THREE.Texture;
    /** Tangent-space normal map. */
    normal: THREE.Texture;
}

/** Per-pixel buffers a generator fills in, all `size`² long. Colors are 0–1 sRGB. */
export interface SurfaceBuffers {
    size: number;
    r: Float32Array;
    g: Float32Array;
    b: Float32Array;
    glow: Float32Array;
    rough: Float32Array;
    metal: Float32Array;
    height: Float32Array;
}

export function surfaceBuffers(size: number): SurfaceBuffers {
    const n = size * size;
    return {
        size,
        r: new Float32Array(n),
        g: new Float32Array(n),
        b: new Float32Array(n),
        glow: new Float32Array(n),
        rough: new Float32Array(n),
        metal: new Float32Array(n),
        height: new Float32Array(n),
    };
}

function dataTexture(bytes: Uint8Array, size: number, srgb: boolean): THREE.DataTexture {
    const t = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
}

const byte = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

/** Packs the buffers into textures; `bump` scales the height field's slopes into the normal map. */
export function* surfaceMaps(buf: SurfaceBuffers, bump: number): Bake<SurfaceMaps> {
    const { size } = buf;
    const n = size * size;
    const albedo = new Uint8Array(n * 4);
    const data = new Uint8Array(n * 4);
    const normal = new Uint8Array(n * 4);
    const h = buf.height;
    const k = bump * size;
    for (let y = 0; y < size; y++) {
        const up = ((y + 1) % size) * size;
        const down = ((y - 1 + size) % size) * size;
        const row = y * size;
        for (let x = 0; x < size; x++) {
            const i = row + x;
            const o = i * 4;
            albedo[o] = byte(buf.r[i]);
            albedo[o + 1] = byte(buf.g[i]);
            albedo[o + 2] = byte(buf.b[i]);
            albedo[o + 3] = 255;
            data[o] = byte(buf.glow[i]);
            data[o + 1] = byte(buf.rough[i]);
            data[o + 2] = byte(buf.metal[i]);
            data[o + 3] = 255;
            const dx = (h[row + ((x + 1) % size)] - h[row + ((x - 1 + size) % size)]) * 0.5 * k;
            const dy = (h[up + x] - h[down + x]) * 0.5 * k;
            const len = Math.sqrt(dx * dx + dy * dy + 1);
            normal[o] = byte((-dx / len) * 0.5 + 0.5);
            normal[o + 1] = byte((-dy / len) * 0.5 + 0.5);
            normal[o + 2] = byte((1 / len) * 0.5 + 0.5);
            normal[o + 3] = 255;
        }
        if ((y & 63) === 63) yield;
    }
    return { albedo: dataTexture(albedo, size, true), data: dataTexture(data, size, false), normal: dataTexture(normal, size, false) };
}

/** A 0–1 sRGB triple from a hex color. */
export function rgb(hex: string): [number, number, number] {
    const v = parseInt(hex.slice(1), 16);
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

/** Writes the mix of two sRGB colors at `t` into the buffers' pixel `i`. */
export function paint(buf: SurfaceBuffers, i: number, a: [number, number, number], b: [number, number, number], t: number): void {
    buf.r[i] = a[0] + (b[0] - a[0]) * t;
    buf.g[i] = a[1] + (b[1] - a[1]) * t;
    buf.b[i] = a[2] + (b[2] - a[2]) * t;
}

/** Blends an sRGB color over pixel `i` by `t`. */
export function tint(buf: SurfaceBuffers, i: number, c: [number, number, number], t: number): void {
    if (t <= 0) return;
    buf.r[i] += (c[0] - buf.r[i]) * t;
    buf.g[i] += (c[1] - buf.g[i]) * t;
    buf.b[i] += (c[2] - buf.b[i]) * t;
}

/** Draws vector art into a grayscale mask (`draw` is called nine times, offset so the art wraps). */
export function wrappedMask(size: number, draw: (ctx: CanvasRenderingContext2D) => void, blur = 0): Float32Array {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    if (blur) ctx.filter = `blur(${blur}px)`;
    for (const oy of [-size, 0, size]) {
        for (const ox of [-size, 0, size]) {
            ctx.save();
            ctx.translate(ox, oy);
            draw(ctx);
            ctx.restore();
        }
    }
    const px = ctx.getImageData(0, 0, size, size).data;
    const out = new Float32Array(size * size);
    for (let i = 0; i < out.length; i++) out[i] = px[i * 4] / 255;
    return out;
}

// ─── Shared surfaces ────────────────────────────────────────────────────────

let obsidian: SurfaceMaps | null = null;

/**
 * The foundation stone: near-black obsidian with a faint violet cast, glassy
 * but not mirror-like, with soft conchoidal ripples and a few hairline
 * scratches.
 */
export function obsidianMaps(): SurfaceMaps {
    return (obsidian ??= bakeNow(obsidianBake()));
}

function* obsidianBake(): Bake<SurfaceMaps> {
    const S = 512;
    const buf = surfaceBuffers(S);
    const dark = rgb('#07080e');
    const light = rgb('#151628');
    const sheen = rgb('#1e1a3a');
    const scratchTone = rgb('#2a2c3c');
    const scratches = wrappedMask(S, ctx => {
        ctx.strokeStyle = '#fff';
        ctx.lineCap = 'round';
        for (let i = 0; i < 26; i++) {
            const x = hash3(i, 1, 900) * S;
            const y = hash3(i, 2, 900) * S;
            const a = hash3(i, 3, 900) * Math.PI;
            const len = 20 + hash3(i, 4, 900) * 90;
            ctx.globalAlpha = 0.25 + hash3(i, 5, 900) * 0.5;
            ctx.lineWidth = 0.6 + hash3(i, 6, 900);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.quadraticCurveTo(x + Math.cos(a + 0.2) * len * 0.5, y + Math.sin(a + 0.2) * len * 0.5, x + Math.cos(a) * len, y + Math.sin(a) * len);
            ctx.stroke();
        }
    });
    const base = new Fbm(4, 11, 3);
    const warp = new Fbm(2, 17, 4);
    const G = 128;
    const n0 = coarse(G, (u, v) => base.sample(u, v));
    const w0 = coarse(G, (u, v) => {
        const n = base.sample(u, v);
        return warp.sample(u + n * 0.35, v - n * 0.25);
    });
    const fine = new Fbm(32, 23, 3);
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const i = y * S + x;
            const u = x / S;
            const v = y / S;
            const f = fine.sample(u, v);
            const n = grid(n0, G, u, v) * 0.85 + f * 0.15;
            const w = grid(w0, G, u, v);
            const ripple = Math.sin((w * 9 + n * 4) * Math.PI);
            paint(buf, i, dark, light, smoothstep(0.35, 0.8, n) * 0.6);
            tint(buf, i, sheen, smoothstep(0.55, 0.85, w) * 0.35);
            const s = scratches[i];
            tint(buf, i, scratchTone, s * 0.35);
            buf.rough[i] = 0.24 + 0.2 * f + s * 0.25;
            buf.metal[i] = 0.12;
            buf.height[i] = ripple * 0.004 + n * 0.01 - s * 0.006;
        }
        if ((y & 63) === 63) yield;
    }
    return yield* surfaceMaps(buf, 1);
}

let marble: SurfaceMaps | null = null;

/**
 * The Sanctum's stone: polished white marble, softly clouded in grey-blue,
 * with meandering veins (a few broad and blue-grey, many fine and faint, a
 * rare warm one). The polish is a near mirror, broken only along the veins.
 * Smaller on phones.
 */
export function marbleMaps(): SurfaceMaps {
    const small = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
    return (marble ??= bakeNow(marbleBake(small ? 512 : 1024)));
}

function* marbleBake(S: number): Bake<SurfaceMaps> {
    const buf = surfaceBuffers(S);
    const white = rgb('#f2f3f6');
    const cloud = rgb('#d3d9e4');
    const vein = rgb('#8592ab');
    const deep = rgb('#56627e');
    const warm = rgb('#cdb88f');
    // Veins are the contour lines of a warped noise field (warping it is what makes them meander).
    const G = 256;
    const warpA = new Fbm(2, 41, 4);
    const warpB = new Fbm(2, 43, 4);
    const field = new Fbm(2, 47, 5);
    const fineField = new Fbm(4, 49, 4);
    const fade = new Fbm(4, 53, 3);
    const mottle = new Fbm(4, 59, 4);
    const grain = new Fbm(64, 61, 2);
    // Fine wobble, sampled per pixel: it breaks the veins' smooth curves into ragged, natural ones.
    const wobble = new Fbm(16, 71, 4);
    const thick = new Fbm(8, 73, 3);
    const F = coarse(G, (u, v) => field.sample(u + 0.6 * (warpA.sample(u, v) - 0.5), v + 0.6 * (warpB.sample(u, v) - 0.5)));
    const F2 = coarse(G, (u, v) => fineField.sample(u + 0.35 * (warpB.sample(u + 0.3, v) - 0.5), v + 0.35 * (warpA.sample(u, v + 0.7) - 0.5)));
    const FD = coarse(G, (u, v) => fade.sample(u, v));
    const M = coarse(G, (u, v) => mottle.sample(u, v));
    const line = (x: number, bands: number, width: number) => {
        const c = x * bands;
        const d = Math.abs(c - Math.round(c));
        return 1 - smoothstep(0, width, d);
    };
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const i = y * S + x;
            const u = x / S;
            const v = y / S;
            const fd = grid(FD, G, u, v);
            const m = grid(M, G, u, v);
            const g = grain.sample(u, v);
            // Broad veins come and go along their length; fine ones are everywhere, faint.
            const wb = wobble.sample(u, v) - 0.5;
            const f = grid(F, G, u, v) + wb * 0.022;
            const th = thick.sample(u, v);
            const broad = line(f, 6, (0.003 + 0.02 * fd) * (0.4 + 1.2 * th)) * smoothstep(0.4, 0.66, fd);
            // A soft haze either side of a broad vein, as the color bleeds into the stone.
            const halo = line(f, 6, 0.06) * smoothstep(0.35, 0.66, fd);
            const fine = line(grid(F2, G, u, v) + wb * 0.012, 17, 0.004 + 0.012 * th) * (0.15 + 0.35 * smoothstep(0.3, 0.7, m));
            const amber = line(grid(F2, G, u + 0.5, v), 5, 0.007) * smoothstep(0.64, 0.76, fd);
            paint(buf, i, white, cloud, smoothstep(0.35, 0.85, m) * 0.6 + g * 0.06);
            tint(buf, i, cloud, halo * 0.35);
            tint(buf, i, vein, fine * 0.22);
            tint(buf, i, vein, broad * 0.34);
            tint(buf, i, deep, broad * broad * broad * 0.12);
            tint(buf, i, warm, amber * 0.3);
            buf.rough[i] = 0.07 + 0.05 * g + broad * 0.16 + fine * 0.05;
            buf.metal[i] = 0;
            buf.height[i] = -broad * 0.0016 - fine * 0.0004 + g * 0.0003;
        }
        if ((y & 63) === 63) yield;
    }
    return yield* surfaceMaps(buf, 1);
}

let hull: SurfaceMaps | null = null;

/**
 * The station theme's housing: brushed blue-grey hull steel, its streaks
 * running one way, with soft mottling and a few bright scuffs.
 */
export function hullMaps(): SurfaceMaps {
    return (hull ??= bakeNow(hullBake()));
}

function* hullBake(): Bake<SurfaceMaps> {
    const S = 512;
    const buf = surfaceBuffers(S);
    const dark = rgb('#1b262f');
    const light = rgb('#3a4a56');
    const scuffTone = rgb('#6d808c');
    const scuffs = wrappedMask(S, ctx => {
        ctx.strokeStyle = '#fff';
        ctx.lineCap = 'round';
        for (let i = 0; i < 18; i++) {
            const x = hash3(i, 1, 940) * S;
            const y = hash3(i, 2, 940) * S;
            const a = (hash3(i, 3, 940) - 0.5) * 0.5;
            const len = 14 + hash3(i, 4, 940) * 60;
            ctx.globalAlpha = 0.2 + hash3(i, 5, 940) * 0.45;
            ctx.lineWidth = 0.6 + hash3(i, 6, 940) * 0.8;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
            ctx.stroke();
        }
    });
    const base = new Fbm(4, 71, 3);
    // Periodic noise read at a multiple of v stays seamless: streaks that run along u.
    const streaks = new Fbm(8, 73, 2);
    const fine = new Fbm(64, 79, 1);
    const G = 128;
    const n0 = coarse(G, (u, v) => base.sample(u, v));
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const i = y * S + x;
            const u = x / S;
            const v = y / S;
            const n = grid(n0, G, u, v);
            const streak = streaks.sample(u, (v * 24) % 1) * 0.65 + fine.sample(u, (v * 6) % 1) * 0.35;
            const s = scuffs[i];
            paint(buf, i, dark, light, smoothstep(0.25, 0.85, n) * 0.55 + streak * 0.3);
            tint(buf, i, scuffTone, s * 0.4);
            buf.rough[i] = 0.3 + 0.22 * streak + 0.1 * n - s * 0.08;
            buf.metal[i] = 0.88;
            buf.height[i] = streak * 0.003 + n * 0.006 - s * 0.003;
        }
        if ((y & 63) === 63) yield;
    }
    return yield* surfaceMaps(buf, 1);
}

let basalt: SurfaceMaps | null = null;

/**
 * The tiles before the first game, and each territory's tiles until its
 * surface is ready: deep blue-black basalt with fine grain.
 */
export function basaltMaps(): SurfaceMaps {
    return (basalt ??= bakeNow(basaltBake()));
}

function* basaltBake(): Bake<SurfaceMaps> {
    const S = 512;
    const buf = surfaceBuffers(S);
    const dark = rgb('#0a0d1a');
    const light = rgb('#18203a');
    const base = new Fbm(4, 41, 3);
    const G = 128;
    const n0 = coarse(G, (u, v) => base.sample(u, v));
    const fine = new Fbm(32, 47, 2);
    const grain = new Fbm(128, 43, 1);
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const i = y * S + x;
            const u = x / S;
            const v = y / S;
            const n = grid(n0, G, u, v) * 0.8 + fine.sample(u, v) * 0.2;
            const g = grain.sample(u, v);
            paint(buf, i, dark, light, smoothstep(0.3, 0.75, n) * 0.7 + g * 0.12);
            buf.rough[i] = 0.42 + 0.2 * n + g * 0.1;
            buf.metal[i] = 0.15;
            buf.height[i] = n * 0.02 + g * 0.002;
        }
        if ((y & 63) === 63) yield;
    }
    return yield* surfaceMaps(buf, 1);
}

let brushed: THREE.Texture | null = null;

/** Roughness streaks for brushed metal (G channel), running along U. */
export function brushedRoughness(): THREE.Texture {
    if (brushed) return brushed;
    const S = 256;
    const bytes = new Uint8Array(S * S * 4);
    const along = new Fbm(4, 61, 1);
    const fine = new Fbm(16, 67, 1);
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const o = (y * S + x) * 4;
            // Stretched noise: slow along U, fast across V.
            const streak = along.sample(x / S, (y * 37) / S) * 0.6 + fine.sample(x / S, (y * 11) / S) * 0.4;
            const g = byte(0.55 + 0.45 * streak);
            bytes[o] = g;
            bytes[o + 1] = g;
            bytes[o + 2] = g;
            bytes[o + 3] = 255;
        }
    }
    brushed = dataTexture(bytes, S, false);
    return brushed;
}

const glyphMasks = new Map<string, THREE.Texture>();

/**
 * A white-on-black glyph for engraving, with an optional ring around it. Read
 * the red channel as the mask.
 */
export function glyphMask(face: Axis.Face, ring = true): THREE.Texture {
    const key = `${face}:${ring}`;
    const cached = glyphMasks.get(key);
    if (cached) return cached;
    const S = 256;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, S, S);
    if (ring) {
        ctx.beginPath();
        ctx.arc(S / 2, S / 2, S * 0.44, 0, Math.PI * 2);
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
    }
    drawGlyph(ctx, face, S / 2, S / 2, S * (ring ? 0.5 : 0.7), '#ffffff', 13, 0);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    t.needsUpdate = true;
    glyphMasks.set(key, t);
    return t;
}
