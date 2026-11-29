import * as THREE from 'three';

/**
 * Procedural noise and the textures built from it, for the celestial
 * environment. Everything is seeded so the scene looks the same every time.
 */

export type Rng = () => number;

/** A small, fast seeded random generator (mulberry32), returning 0…1. */
export function rng(seed: number): Rng {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Tileable 2D gradient noise with a power-of-two `period`, roughly −0.7…0.7. */
function gradientNoise(period: number, random: Rng): (x: number, y: number) => number {
    const gx = new Float32Array(period * period);
    const gy = new Float32Array(period * period);
    for (let i = 0; i < period * period; i++) {
        const a = random() * Math.PI * 2;
        gx[i] = Math.cos(a);
        gy[i] = Math.sin(a);
    }
    const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const mask = period - 1;
    return (x, y) => {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const fx = x - xi;
        const fy = y - yi;
        const x0 = xi & mask;
        const y0 = yi & mask;
        const x1 = (x0 + 1) & mask;
        const y1 = (y0 + 1) & mask;
        const k00 = y0 * period + x0;
        const k10 = y0 * period + x1;
        const k01 = y1 * period + x0;
        const k11 = y1 * period + x1;
        const n00 = gx[k00] * fx + gy[k00] * fy;
        const n10 = gx[k10] * (fx - 1) + gy[k10] * fy;
        const n01 = gx[k01] * fx + gy[k01] * (fy - 1);
        const n11 = gx[k11] * (fx - 1) + gy[k11] * (fy - 1);
        const u = fade(fx);
        const v = fade(fy);
        const a = n00 + (n10 - n00) * u;
        const b = n01 + (n11 - n01) * u;
        return a + (b - a) * v;
    };
}

/** Tileable fBm over a `size`² grid, normalised to 0…1. `ridged` folds it into sharp veins. */
function fbm(size: number, basePeriod: number, octaves: number, random: Rng, ridged = false): Float32Array {
    const layers = Array.from({ length: octaves }, (_, o) => gradientNoise(basePeriod << o, random));
    const out = new Float32Array(size * size);
    let min = Infinity;
    let max = -Infinity;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let sum = 0;
            let amp = 1;
            for (let o = 0; o < octaves; o++) {
                const p = basePeriod << o;
                let n = layers[o]((x / size) * p, (y / size) * p);
                if (ridged) n = 0.7 - Math.abs(n);
                sum += n * amp;
                amp *= 0.5;
            }
            out[y * size + x] = sum;
            if (sum < min) min = sum;
            if (sum > max) max = sum;
        }
    }
    const range = max - min || 1;
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - min) / range;
    return out;
}

/**
 * Four tileable noise channels: r = broad fBm, g = medium fBm, b = ridged veins,
 * a = fine grain. Shared by the sky, clouds, stone and beam.
 */
export interface NoiseField {
    size: number;
    channels: [Float32Array, Float32Array, Float32Array, Float32Array];
}

export function makeNoiseField(size = 256, seed = 1971): NoiseField {
    const random = rng(seed);
    return {
        size,
        channels: [fbm(size, 4, 5, random), fbm(size, 8, 3, random), fbm(size, 4, 4, random, true), fbm(size, 16, 3, random)],
    };
}

/** Bilinear, wrapped lookup; `u`, `v` in tiles (1 = the whole field, whose size is a power of two). */
export function sampleNoise(field: NoiseField, channel: number, u: number, v: number): number {
    const s = field.size;
    const mask = s - 1;
    const data = field.channels[channel];
    const x = u * s - 0.5;
    const y = v * s - 0.5;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const x0 = xi & mask;
    const y0 = yi & mask;
    const x1 = (x0 + 1) & mask;
    const y1 = (y0 + 1) & mask;
    const a = data[y0 * s + x0];
    const b = data[y0 * s + x1];
    const c = data[y1 * s + x0];
    const d = data[y1 * s + x1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

function dataTexture(data: Uint8Array, size: number, srgb: boolean): THREE.DataTexture {
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
}

/** The noise field as a repeating RGBA data texture. */
export function noiseTexture(field: NoiseField): THREE.DataTexture {
    const n = field.size * field.size;
    const data = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
        for (let c = 0; c < 4; c++) data[i * 4 + c] = Math.round(field.channels[c][i] * 255);
    }
    return dataTexture(data, field.size, false);
}

export interface StoneOptions {
    /** Texture size in pixels (a power of two). */
    size: number;
    /** Flagstones along each side of one texture tile; 0 for none. */
    stones: number;
    /** Base albedo (sRGB, 0…255). */
    base: [number, number, number];
    /** Roughness range. */
    rough: [number, number];
    /** How strongly the broad noise varies the albedo, 0…1. */
    mottle: number;
    /** How dark the seams between stones are, 0…1. */
    seamDepth: number;
    /** Offset every other row of stones by half a stone (running bond). */
    bond: boolean;
    /** False for joints between blocks only (no horizontal seams), for walls. */
    courses?: boolean;
    seed: number;
}

/**
 * Tileable dark stone: an sRGB albedo, and a packed map whose r is height (for
 * `bumpMap`), g roughness and b metalness (for `roughnessMap`/`metalnessMap`).
 */
export function stoneTextures(field: NoiseField, o: StoneOptions): { albedo: THREE.DataTexture; packed: THREE.DataTexture } {
    const S = o.size;
    const albedo = new Uint8Array(S * S * 4);
    const packed = new Uint8Array(S * S * 4);
    const random = rng(o.seed);
    const tone = Array.from({ length: Math.max(1, o.stones * o.stones) }, () => 0.86 + random() * 0.28);
    const seam = o.stones > 0 ? S / o.stones : 0;
    for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
            const u = x / S;
            const v = y / S;
            const broad = sampleNoise(field, 0, u, v);
            const medium = sampleNoise(field, 1, u * 2, v * 2);
            const vein = sampleNoise(field, 2, u * 2, v * 2);
            const grain = sampleNoise(field, 3, u * 4, v * 4);
            let k = 1 + (broad - 0.5) * 0.5 * o.mottle + (grain - 0.5) * 0.22;
            let h = 0.55 + (grain - 0.5) * 0.35 + (medium - 0.5) * 0.2;
            let r = o.rough[0] + (o.rough[1] - o.rough[0]) * (0.25 + 0.75 * medium * 0.6 + grain * 0.3);
            let metal = 0.04;
            // Faint mineral veins: glossier and a touch lighter.
            const veinMask = Math.max(0, (vein - 0.8) / 0.2);
            k += veinMask * 0.35;
            r -= veinMask * 0.25;
            metal += veinMask * 0.2;
            // Flagstones: per-stone tone, a dark seam and a slight bevel towards it.
            if (seam > 0) {
                const sy = Math.floor(y / seam);
                const bx = o.bond && sy % 2 === 1 ? (x + seam / 2) % S : x;
                const sx = Math.floor(bx / seam);
                k *= tone[(sy % o.stones) * o.stones + (sx % o.stones)];
                const dx = Math.min(bx % seam, seam - (bx % seam));
                const dy = o.courses === false ? Infinity : Math.min(y % seam, seam - (y % seam));
                const edge = Math.min(dx, dy);
                if (edge < 1.6) {
                    k *= 1 - o.seamDepth;
                    h = 0.1;
                    r = 0.92;
                } else if (edge < 5) {
                    h -= (5 - edge) * 0.06;
                    k *= 1 - o.seamDepth * 0.25 * (5 - edge) / 5;
                }
            }
            const i = (y * S + x) * 4;
            albedo[i] = Math.min(255, o.base[0] * k);
            albedo[i + 1] = Math.min(255, o.base[1] * k);
            albedo[i + 2] = Math.min(255, o.base[2] * k);
            albedo[i + 3] = 255;
            packed[i] = Math.max(0, Math.min(255, h * 255));
            packed[i + 1] = Math.max(0, Math.min(255, r * 255));
            packed[i + 2] = Math.max(0, Math.min(255, metal * 255));
            packed[i + 3] = 255;
        }
    }
    return { albedo: dataTexture(albedo, S, true), packed: dataTexture(packed, S, false) };
}

/** Brushed metal: fine streaks along u, packed like `stoneTextures` (r height, g roughness, b metalness). */
export function brushedTexture(field: NoiseField, size = 256, rough: [number, number] = [0.28, 0.5]): THREE.DataTexture {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            // Stretch the noise along u so it reads as streaks.
            const streak = sampleNoise(field, 3, x / size / 16, (y / size) * 4) * 0.7 + sampleNoise(field, 1, x / size / 4, y / size) * 0.3;
            const i = (y * size + x) * 4;
            data[i] = streak * 255;
            data[i + 1] = (rough[0] + (rough[1] - rough[0]) * streak) * 255;
            data[i + 2] = 255;
            data[i + 3] = 255;
        }
    }
    return dataTexture(data, size, false);
}

/** A soft radial glow, squashed horizontally by `aspect` (< 1 makes it tall). */
export function softGlowTexture(size = 256, aspect = 1, falloff = 2.2): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = ((x + 0.5) / size - 0.5) * 2 / aspect;
            const dy = ((y + 0.5) / size - 0.5) * 2;
            const d = Math.min(1, Math.hypot(dx, dy));
            const a = Math.pow(1 - d, falloff) * (1 - d * d);
            const i = (y * size + x) * 4;
            img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
            img.data[i + 3] = Math.round(a * 255);
        }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
