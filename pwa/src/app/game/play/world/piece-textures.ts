import * as THREE from 'three';
import type { Axis, PlayerSide } from 'axis-models';
import { drawGlyph, PALETTE } from './textures';

/**
 * Canvas-painted PBR surfaces for the Runes, the dice and their tray and racks.
 *
 * Every design is painted once into four layers that share one set of paths:
 * albedo, height (white = proud, black = engraved), ORM (R clearcoat,
 * G roughness, B metalness, so one texture feeds `clearcoatMap`,
 * `roughnessMap` and `metalnessMap`) and an emissive mask. The height layer is
 * blurred and turned into a tangent-space normal map, and its cavities darken
 * the albedo a little, so engravings read as cut into the surface.
 *
 * Painting coordinates: y runs down, the shorter canvas side spans −1…1 and the
 * centre is 0, so a round face of radius 1 fills a square canvas.
 */

type Ctx = CanvasRenderingContext2D;
type Fill = string | ((ctx: Ctx) => string | CanvasGradient);
type Orm = readonly [clearcoat: number, roughness: number, metalness: number];

export interface Layers {
    albedo?: Fill;
    /** 0 (deepest engraving) … 1 (proud). */
    height?: number;
    orm?: Orm;
    emissive?: Fill;
}

export interface SurfaceMaps {
    map: THREE.Texture;
    normalMap: THREE.Texture | null;
    /** R clearcoat, G roughness, B metalness. */
    orm: THREE.Texture;
    emissiveMap: THREE.Texture | null;
}

export function disposeMaps(maps: SurfaceMaps): void {
    maps.map.dispose();
    maps.normalMap?.dispose();
    maps.orm.dispose();
    maps.emissiveMap?.dispose();
}

function makeCanvas(w: number, h = w): [HTMLCanvasElement, Ctx] {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function texture(c: HTMLCanvasElement, srgb: boolean, anisotropy = 8): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
}

const grey = (v: number) => {
    const n = Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255);
    return `rgb(${n},${n},${n})`;
};
const ormStyle = ([c, r, m]: Orm) => `rgb(${Math.round(c * 255)},${Math.round(r * 255)},${Math.round(m * 255)})`;

/** A deterministic random stream, so every load paints the same pieces. */
function rng(seed: number): () => number {
    let s = seed % 2147483647 || 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

type LayerName = 'albedo' | 'height' | 'orm' | 'emissive';
const LAYERS: LayerName[] = ['albedo', 'height', 'orm', 'emissive'];

/** Four aligned canvases painted with the same paths. */
export class Sheet {
    private readonly canvases = {} as Record<LayerName, HTMLCanvasElement>;
    private readonly ctx = {} as Record<LayerName, Ctx>;
    private readonly unit: number;
    private emissiveUsed = false;

    constructor(
        readonly w: number,
        readonly h: number,
        base: { albedo: Fill; orm: Orm; height?: number }
    ) {
        this.unit = Math.min(w, h) / 2;
        for (const name of LAYERS) {
            const [c, ctx] = makeCanvas(w, h);
            this.canvases[name] = c;
            this.ctx[name] = ctx;
        }
        this.fillAll({ albedo: base.albedo, orm: base.orm, height: base.height ?? 0.75, emissive: '#000' });
        this.emissiveUsed = false;
    }

    private begin(ctx: Ctx): void {
        ctx.save();
        ctx.setTransform(this.unit, 0, 0, this.unit, this.w / 2, this.h / 2);
    }

    private styleOf(name: LayerName, layers: Layers, ctx: Ctx): string | CanvasGradient | null {
        switch (name) {
            case 'albedo':
                return layers.albedo === undefined ? null : typeof layers.albedo === 'function' ? layers.albedo(ctx) : layers.albedo;
            case 'height':
                return layers.height === undefined ? null : grey(layers.height);
            case 'orm':
                return layers.orm ? ormStyle(layers.orm) : null;
            case 'emissive':
                return layers.emissive === undefined ? null : typeof layers.emissive === 'function' ? layers.emissive(ctx) : layers.emissive;
        }
    }

    private fillAll(layers: Layers): void {
        for (const name of LAYERS) {
            const ctx = this.ctx[name];
            const style = this.styleOf(name, layers, ctx);
            if (style === null) continue;
            this.begin(ctx);
            ctx.fillStyle = style;
            ctx.fillRect(-this.w / this.unit, -this.h / this.unit, (2 * this.w) / this.unit, (2 * this.h) / this.unit);
            ctx.restore();
        }
    }

    /**
     * Fills (or, with `stroke`, strokes) `path` on every layer named in
     * `layers`. `clip`, when given, limits the paint to its path.
     */
    paint(path: (ctx: Ctx) => void, layers: Layers, opts: { stroke?: number; rule?: CanvasFillRule; clip?: (ctx: Ctx) => void; blur?: number } = {}): void {
        for (const name of LAYERS) {
            const ctx = this.ctx[name];
            const style = this.styleOf(name, layers, ctx);
            if (style === null) continue;
            if (name === 'emissive') this.emissiveUsed = true;
            this.begin(ctx);
            if (opts.clip) {
                ctx.beginPath();
                opts.clip(ctx);
                ctx.clip();
            }
            if (opts.blur && name === 'emissive') {
                ctx.shadowColor = typeof style === 'string' ? style : '#fff';
                ctx.shadowBlur = opts.blur;
            }
            ctx.beginPath();
            path(ctx);
            if (opts.stroke) {
                ctx.lineWidth = opts.stroke;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.strokeStyle = style;
                ctx.stroke();
            } else {
                ctx.fillStyle = style;
                ctx.fill(opts.rule ?? 'nonzero');
            }
            ctx.restore();
        }
    }

    /** Fills the rectangle u0…u1 × v0…v1 in texture space (v up). */
    paintUv(u0: number, v0: number, u1: number, v1: number, layers: Layers): void {
        const X = (u: number) => (u * this.w - this.w / 2) / this.unit;
        const Y = (v: number) => ((1 - v) * this.h - this.h / 2) / this.unit;
        this.paint(ctx => ctx.rect(X(u0), Y(v1), X(u1) - X(u0), Y(v0) - Y(v1)), layers);
    }

    /** Strokes a face glyph from `textures.ts`, `size` across, centred at (x, y). */
    glyph(face: Axis.Face, size: number, lineWidth: number, layers: Layers, x = 0, y = 0, glow = 0): void {
        for (const name of LAYERS) {
            const ctx = this.ctx[name];
            const style = this.styleOf(name, layers, ctx);
            if (style === null || typeof style !== 'string') continue;
            if (name === 'emissive') this.emissiveUsed = true;
            this.begin(ctx);
            drawGlyph(ctx, face, x, y, size, style, lineWidth, name === 'emissive' ? glow : 0);
            ctx.restore();
        }
    }

    /** Soft, low-contrast blotches over the albedo: ceramic glaze or stone grain. */
    mottle(seed: number, count: number, color: string, size = 0.25): void {
        const r = rng(seed);
        const ctx = this.ctx.albedo;
        this.begin(ctx);
        const ext = this.w / this.unit;
        for (let i = 0; i < count; i++) {
            const x = (r() * 2 - 1) * ext;
            const y = (r() * 2 - 1) * (this.h / this.unit);
            const rad = size * (0.3 + r());
            const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
            g.addColorStop(0, color);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
        ctx.restore();
    }

    /**
     * Bakes the sheet into textures. The height layer becomes a normal map
     * (`normalStrength` 0 skips it), and its cavities darken the albedo by up
     * to `cavity`.
     */
    build(opts: { normalStrength?: number; blur?: number; cavity?: number; anisotropy?: number } = {}): SurfaceMaps {
        const { normalStrength = 2.5, blur = 1.5, cavity = 0.35, anisotropy = 8 } = opts;
        let normalMap: THREE.Texture | null = null;
        if (normalStrength > 0) {
            const { w, h } = this;
            const raw = this.ctx.height.getImageData(0, 0, w, h).data;
            const height = new Float32Array(w * h);
            for (let i = 0; i < w * h; i++) height[i] = raw[i * 4] / 255;
            const fine = boxBlur(boxBlur(height, w, h, Math.max(1, Math.round(blur))), w, h, Math.max(1, Math.round(blur)));
            normalMap = texture(normalCanvas(fine, w, h, normalStrength), false, opts.anisotropy ?? anisotropy);
            if (cavity > 0) {
                const wide = boxBlur(boxBlur(fine, w, h, Math.round(4 * blur + 2)), w, h, Math.round(4 * blur + 2));
                const albedo = this.ctx.albedo.getImageData(0, 0, w, h);
                const d = albedo.data;
                for (let i = 0; i < w * h; i++) {
                    const occlusion = 1 - cavity * THREE.MathUtils.clamp((wide[i] - fine[i]) * 4, 0, 1);
                    d[i * 4] *= occlusion;
                    d[i * 4 + 1] *= occlusion;
                    d[i * 4 + 2] *= occlusion;
                }
                this.ctx.albedo.putImageData(albedo, 0, 0);
            }
        }
        return {
            map: texture(this.canvases.albedo, true, anisotropy),
            normalMap,
            orm: texture(this.canvases.orm, false, anisotropy),
            emissiveMap: this.emissiveUsed ? texture(this.canvases.emissive, true, anisotropy) : null,
        };
    }
}

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
    const tmp = new Float32Array(w * h);
    const out = new Float32Array(w * h);
    const span = 2 * r + 1;
    for (let y = 0; y < h; y++) {
        let acc = 0;
        const row = y * w;
        for (let x = -r; x <= r; x++) acc += src[row + THREE.MathUtils.clamp(x, 0, w - 1)];
        for (let x = 0; x < w; x++) {
            tmp[row + x] = acc / span;
            acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
        }
    }
    for (let x = 0; x < w; x++) {
        let acc = 0;
        for (let y = -r; y <= r; y++) acc += tmp[THREE.MathUtils.clamp(y, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) {
            out[y * w + x] = acc / span;
            acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
        }
    }
    return out;
}

/** Tangent-space normals (OpenGL convention: +Y is up the texture) from a height field. */
function normalCanvas(height: Float32Array, w: number, h: number, strength: number): HTMLCanvasElement {
    const [c, ctx] = makeCanvas(w, h);
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const k = strength * (w / 256);
    for (let y = 0; y < h; y++) {
        const up = Math.max(0, y - 1) * w;
        const down = Math.min(h - 1, y + 1) * w;
        for (let x = 0; x < w; x++) {
            const left = height[y * w + Math.max(0, x - 1)];
            const right = height[y * w + Math.min(w - 1, x + 1)];
            const nx = (left - right) * k;
            const ny = (height[down + x] - height[up + x]) * k;
            const len = Math.hypot(nx, ny, 1);
            const i = (y * w + x) * 4;
            d[i] = (nx / len) * 127.5 + 127.5;
            d[i + 1] = (ny / len) * 127.5 + 127.5;
            d[i + 2] = (1 / len) * 127.5 + 127.5;
            d[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    return c;
}

// ─── Shapes ─────────────────────────────────────────────────────────────────

const circle = (r: number, x = 0, y = 0) => (ctx: Ctx) => ctx.arc(x, y, r, 0, Math.PI * 2);

/** A regular polygon centred at (x, y) with a vertex at angle `phase`. */
const polygon = (n: number, r: number, phase = 0, x = 0, y = 0) => (ctx: Ctx) => {
    for (let i = 0; i < n; i++) {
        const a = phase + (i / n) * Math.PI * 2;
        if (i) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
};

const radial = (stops: [number, string][], r = 1, x = 0, y = 0) => (ctx: Ctx) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, color] of stops) g.addColorStop(at, color);
    return g;
};

/** Twelve tapered rays, alternating long and short. */
const sunRays = (inner: number, long: number, short: number, halfWidth: number) => (ctx: Ctx) => {
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
        const outer = i % 2 ? short : long;
        const w = i % 2 ? halfWidth * 0.8 : halfWidth;
        ctx.moveTo(Math.cos(a - w) * inner, Math.sin(a - w) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.lineTo(Math.cos(a + w) * inner, Math.sin(a + w) * inner);
        ctx.closePath();
    }
};

/** The crescent: the big disc minus an offset smaller one (fill with 'evenodd', clipped to the big disc). */
const CRESCENT = { r: 0.5, cx: 0.2, cy: -0.15, r2: 0.43 };
const crescent = (ctx: Ctx) => {
    ctx.arc(0, 0, CRESCENT.r, 0, Math.PI * 2);
    ctx.moveTo(CRESCENT.cx + CRESCENT.r2, CRESCENT.cy);
    ctx.arc(CRESCENT.cx, CRESCENT.cy, CRESCENT.r2, 0, Math.PI * 2);
};

/** Hairline crazing, as in an old glaze. */
function crazing(seed: number) {
    return (ctx: Ctx) => {
        const r = rng(seed);
        for (let i = 0; i < 26; i++) {
            let a = r() * Math.PI * 2;
            let rad = 0.25 + r() * 0.7;
            let x = Math.cos(a) * rad;
            let y = Math.sin(a) * rad;
            ctx.moveTo(x, y);
            const steps = 2 + Math.floor(r() * 4);
            for (let k = 0; k < steps; k++) {
                a += (r() - 0.5) * 1.6;
                rad = 0.06 + r() * 0.12;
                x += Math.cos(a) * rad;
                y += Math.sin(a) * rad;
                ctx.lineTo(x, y);
            }
        }
    };
}

// ─── Runes ──────────────────────────────────────────────────────────────────

/** Light and Dark inner light, as material emissive colors. */
export const RUNE_GLOW: Record<PlayerSide, string> = { light: '#cdd5e3', dark: '#8f6bff' };

/**
 * The face of a Rune. Light: a pearl glaze. Active (Charged) shows a
 * silver-inlaid sun lit warm-white from within; Exhausted an eclipse (a dark disc in a dull
 * ring, its rays ash) on matte, crazed, ash-grey glaze, a clear step darker.
 * Dark: polished obsidian inside a metal octagon. Active shows a luminous
 * violet crescent in a lit violet frame; Exhausted a new moon (an empty dark
 * disc) in a dull grey frame.
 */
export function runeFaceMaps(side: PlayerSide, tier: 'rune' | 'spar'): SurfaceMaps {
    const S = 384;
    const active = tier === 'spar';
    if (side === 'light') {
        const sheet = new Sheet(S, S, {
            albedo: radial(
                active
                    ? [[0, '#d0d3d8'], [0.6, '#bfc3ca'], [1, '#959ca7']]
                    : [[0, '#74777d'], [0.6, '#666a70'], [1, '#52555b']]
            ),
            orm: active ? [1, 0.3, 0] : [0, 0.74, 0],
        });
        sheet.mottle(11, 40, active ? 'rgba(150,160,178,0.07)' : 'rgba(70,74,82,0.09)', 0.3);
        if (active) {
            // Warm light seen through the glaze around the sun.
            sheet.paint(circle(0.95), { emissive: radial([[0, 'rgba(255,255,255,0.12)'], [0.5, 'rgba(255,255,255,0.04)'], [1, 'rgba(255,255,255,0)']], 0.9) });
        } else {
            sheet.paint(crazing(5), { albedo: 'rgba(40,34,26,0.45)', height: 0.62 }, { stroke: 0.007 });
        }
        // The groove where the face meets the silver bezel.
        sheet.paint(circle(0.95), active ? { albedo: '#7d8591', height: 0.12, orm: [0, 0.3, 1], emissive: 'rgba(255,255,255,0.35)' } : { albedo: '#3f4248', height: 0.12, orm: [0, 0.6, 0.3] }, { stroke: 0.045 });
        sheet.paint(circle(0.86), active ? { albedo: '#9ba3ae', height: 0.45, orm: [0, 0.3, 1] } : { albedo: '#4f5258', height: 0.45, orm: [0, 0.6, 0.2] }, { stroke: 0.012 });
        const rays = sunRays(0.38, 0.8, 0.64, 0.1);
        if (active) {
            const silver = { albedo: '#8f97a4', height: 0.2, orm: [0, 0.26, 1] as Orm };
            sheet.paint(rays, { ...silver, emissive: 'rgba(255,255,255,0.48)' }, { blur: 6 });
            sheet.paint(circle(0.29), { ...silver, emissive: 'rgba(255,255,255,0.58)' }, { stroke: 0.05, blur: 5 });
            // The sun's heart keeps a warm-white core, so Light still reads as sunlight.
            sheet.paint(circle(0.2), { albedo: '#e3d6c4', height: 0.35, orm: [0, 0.2, 1], emissive: '#fff' }, { blur: 14 });
        } else {
            // A dormant sun: the same cut, emptied of gold and light, its heart eclipsed.
            sheet.paint(rays, { albedo: '#4e5157', height: 0.3, orm: [0, 0.85, 0] });
            sheet.paint(circle(0.29), { albedo: '#45484e', height: 0.25, orm: [0, 0.6, 0.4] }, { stroke: 0.05 });
            sheet.paint(circle(0.2), { albedo: '#25272b', height: 0.18, orm: [0, 0.9, 0] });
        }
        return sheet.build({ normalStrength: 2.6, blur: 2, cavity: 0.45 });
    }
    const sheet = new Sheet(S, S, {
        albedo: radial(
            active
                ? [[0, '#1e1838'], [0.6, '#0e0b19'], [1, '#08070d']]
                : [[0, '#151319'], [0.7, '#0e0d11'], [1, '#0a090c']]
        ),
        orm: active ? [1, 0.06, 0] : [0, 0.55, 0],
    });
    sheet.mottle(23, 34, active ? 'rgba(120,90,220,0.06)' : 'rgba(130,125,145,0.07)', 0.3);
    if (active) sheet.paint(circle(0.95), { emissive: radial([[0, 'rgba(255,255,255,0.34)'], [0.6, 'rgba(255,255,255,0.1)'], [1, 'rgba(255,255,255,0)']], 0.9) });
    // The metal octagon framing the table (vertices on the table's own corners).
    const rim = polygon(8, 0.93, 0);
    sheet.paint(rim, active ? { albedo: '#cfc6f2', height: 1, orm: [0, 0.18, 1], emissive: 'rgba(255,255,255,0.6)' } : { albedo: '#4a4850', height: 1, orm: [0, 0.6, 0.6] }, { stroke: 0.07 });
    sheet.paint(polygon(8, 0.83, 0), active ? { albedo: '#8f84bf', height: 0.4, orm: [0, 0.25, 1], emissive: 'rgba(255,255,255,0.35)' } : { albedo: '#2e2c33', height: 0.4, orm: [0, 0.6, 0.5] }, { stroke: 0.014 });
    if (active) {
        sheet.paint(crescent, { albedo: '#9784e2', height: 0.22, orm: [0.6, 0.15, 0], emissive: '#fff' }, { rule: 'evenodd', clip: circle(CRESCENT.r), blur: 12 });
        for (const [x, y, r] of [
            [0.36, -0.33, 0.04],
            [0.5, 0.02, 0.028],
            [0.12, -0.52, 0.024],
        ] as const) {
            sheet.paint(circle(r, x, y), { albedo: '#d8ccff', height: 0.3, orm: [0, 0.2, 1], emissive: 'rgba(255,255,255,0.8)' }, { blur: 6 });
        }
    } else {
        // The new moon: an empty disc with a dull rim.
        sheet.paint(circle(CRESCENT.r), { albedo: '#060509', height: 0.2, orm: [0, 0.85, 0] });
        sheet.paint(circle(CRESCENT.r), { albedo: '#433d55', height: 0.35, orm: [0, 0.45, 0.8] }, { stroke: 0.03 });
    }
    return sheet.build({ normalStrength: 2.2, blur: 2, cavity: 0.3 });
}

/**
 * The band around a Rune, painted along the profile (v = 0 bottom, 1 top;
 * u runs around). Light: silver bevels above and below a pearl wall. Dark:
 * obsidian crown facets above and below a metal girdle. Both have a thin seam
 * at the waist that the inner light shines through (the emissive mask).
 */
export function runeSideMaps(side: PlayerSide): SurfaceMaps {
    const W = 16;
    const H = 256;
    const band = (sheet: Sheet, v0: number, v1: number, layers: Layers) => sheet.paintUv(0, v0, 1, v1, layers);
    if (side === 'light') {
        const silver: Layers = { albedo: '#a4abb6', orm: [0, 0.26, 1] };
        const sheet = new Sheet(W, H, { albedo: '#babec6', orm: [0.8, 0.34, 0] });
        band(sheet, 0, 0.3, silver);
        band(sheet, 0.7, 1, silver);
        band(sheet, 0.29, 0.31, { albedo: '#686e78', orm: [0, 0.4, 1] });
        band(sheet, 0.69, 0.71, { albedo: '#686e78', orm: [0, 0.4, 1] });
        band(sheet, 0.48, 0.52, { albedo: '#78808b', orm: [0, 0.3, 1], emissive: '#fff' });
        return sheet.build({ normalStrength: 0, anisotropy: 4 });
    }
    const obsidian: Layers = { albedo: '#0b0a11', orm: [1, 0.05, 0] };
    const sheet = new Sheet(W, H, { albedo: '#b9b1dc', orm: [0, 0.22, 1] });
    band(sheet, 0, 0.28, obsidian);
    band(sheet, 0.72, 1, obsidian);
    band(sheet, 0.28, 0.3, { albedo: '#6d6590', orm: [0, 0.3, 1] });
    band(sheet, 0.7, 0.72, { albedo: '#6d6590', orm: [0, 0.3, 1] });
    band(sheet, 0.475, 0.525, { albedo: '#241d3a', orm: [0, 0.3, 0.6], emissive: '#fff' });
    return sheet.build({ normalStrength: 0, anisotropy: 4 });
}

// ─── Dice ───────────────────────────────────────────────────────────────────

/** Each face's light: the element palette, and the Wild's pale gold. */
export const FACE_GLOW: Record<Axis.Face, string> = {
    fire: PALETTE.fire,
    water: PALETTE.water,
    earth: PALETTE.earth,
    air: PALETTE.air,
    wild: PALETTE.wild,
    spin: PALETTE.spin,
};

/** Relative luminance of a color in linear light, for evening out glow across elements. */
export function luminance(color: THREE.ColorRepresentation): number {
    const c = new THREE.Color(color);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/**
 * A die face: polished black stone in a gold-inlaid frame, the element glyph
 * engraved and filled with the element's enamel, which carries the face's light.
 */
export function dieFaceMaps(face: Axis.Face): SurfaceMaps {
    const S = 320;
    const color = FACE_GLOW[face];
    const enamel = '#' + new THREE.Color(color).multiplyScalar(0.5).getHexString();
    const sheet = new Sheet(S, S, { albedo: radial([[0, '#1b1c2a'], [1, '#0f1019']], 1.3), orm: [0.9, 0.3, 0] });
    sheet.mottle(31 + face.length, 30, 'rgba(110,115,150,0.05)', 0.3);
    // A breath of the element's color around the glyph.
    sheet.paint(ctx => ctx.rect(-1, -1, 2, 2), {
        albedo: radial([[0, hexA(color, 0.12)], [1, hexA(color, 0)]], 0.85),
        emissive: radial([[0, 'rgba(255,255,255,0.07)'], [1, 'rgba(255,255,255,0)']], 0.8),
    });
    const frame = (ctx: Ctx) => roundedRect(ctx, -0.8, -0.8, 1.6, 1.6, 0.14);
    sheet.paint(frame, { albedo: '#c39a4a', height: 0.3, orm: [0, 0.28, 1] }, { stroke: 0.04 });
    for (const [x, y] of [
        [-0.8, -0.8],
        [0.8, -0.8],
        [0.8, 0.8],
        [-0.8, 0.8],
    ] as const) {
        sheet.paint(polygon(4, 0.075, 0, x, y), { albedo: '#c39a4a', height: 0.3, orm: [0, 0.28, 1] });
    }
    if (face === 'wild') {
        // The Wild: a yin-yang with one half inlaid in pale gold enamel (which carries the light)
        // and the other left as polished stone, each holding an eye of the other.
        const R = 0.5;
        const enamelFill: Layers = { albedo: enamel, height: 0.16, orm: [0.4, 0.22, 0], emissive: 'rgba(255,255,255,0.85)' };
        sheet.paint(circle(R), { albedo: '#c39a4a', height: 0.3, orm: [0, 0.28, 1], emissive: 'rgba(255,255,255,0.45)' }, { stroke: 0.05, blur: 6 });
        sheet.paint(yinYang(R), enamelFill, { blur: 8 });
        sheet.paint(circle(R * 0.13, 0, -R / 2), enamelFill, { blur: 6 });
        sheet.paint(circle(R * 0.13, 0, R / 2), { albedo: '#111220', height: 0.5, orm: [0.9, 0.3, 0], emissive: '#000' });
        return sheet.build({ normalStrength: 2.2, blur: 2, cavity: 0.4 });
    }
    sheet.glyph(face, 1.0, 0.13, { albedo: enamel, height: 0.12, orm: [0.4, 0.22, 0] });
    sheet.glyph(face, 1.0, 0.08, { emissive: '#fff' }, 0, 0, 6);
    return sheet.build({ normalStrength: 2.2, blur: 2, cavity: 0.4 });
}

/** The yin half of a yin-yang of radius `r` (y down): the right half, bulging left below the centre and cut away above it. */
const yinYang = (r: number) => (ctx: Ctx) => {
    ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
    ctx.arc(0, r / 2, r / 2, Math.PI / 2, -Math.PI / 2, false);
    ctx.arc(0, -r / 2, r / 2, Math.PI / 2, -Math.PI / 2, true);
    ctx.closePath();
};

function roundedRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

function hexA(color: string, alpha: number): string {
    const c = new THREE.Color(color);
    return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${alpha})`;
}

// ─── Tray and racks ─────────────────────────────────────────────────────────

/**
 * The tray floor, `aspect` wide per unit of depth: dark stone with a faint
 * engraved compass of fine lines whose gold catches light while dice are in play.
 */
export function trayFloorMaps(aspect: number, colors: { floor?: string; lines?: string } = {}): SurfaceMaps {
    const long = 1024;
    const w = aspect >= 1 ? long : Math.round(long * aspect);
    const h = aspect >= 1 ? Math.round(long / aspect) : long;
    const sheet = new Sheet(w, h, { albedo: colors.floor ?? '#0b0c14', orm: [0, 0.82, 0] });
    sheet.mottle(41, 60, 'rgba(90,100,150,0.05)', 0.35);
    const ax = w / Math.min(w, h);
    const ay = h / Math.min(w, h);
    const line: Layers = { albedo: colors.lines ?? '#6a5530', height: 0.3, orm: [0, 0.4, 1], emissive: 'rgba(255,255,255,0.55)' };
    // An inset border and corner ticks.
    sheet.paint(ctx => roundedRect(ctx, -ax + 0.1, -ay + 0.1, 2 * ax - 0.2, 2 * ay - 0.2, 0.08), line, { stroke: 0.012 });
    sheet.paint(ctx => roundedRect(ctx, -ax + 0.16, -ay + 0.16, 2 * ax - 0.32, 2 * ay - 0.32, 0.05), { ...line, emissive: 'rgba(255,255,255,0.25)' }, { stroke: 0.006 });
    // A compass rose at the centre: concentric rings and eight spokes.
    for (const [r, wdt, e] of [
        [0.62, 0.01, 0.5],
        [0.5, 0.006, 0.3],
        [0.2, 0.008, 0.45],
    ] as const) {
        sheet.paint(circle(r), { ...line, emissive: `rgba(255,255,255,${e})` }, { stroke: wdt });
    }
    sheet.paint(ctx => {
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            const r0 = 0.24;
            const r1 = i % 2 ? 0.5 : 0.78;
            ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
            ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
        }
    }, { ...line, emissive: 'rgba(255,255,255,0.35)' }, { stroke: 0.006 });
    return sheet.build({ normalStrength: 1.4, blur: 1, cavity: 0.3, anisotropy: 8 });
}

// ─── Decals ─────────────────────────────────────────────────────────────────

/** A soft round pool (white, alpha falling off), for light spilled on a surface. */
export function poolTexture(): THREE.Texture {
    const S = 128;
    const [c, ctx] = makeCanvas(S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return texture(c, true, 1);
}

/**
 * A glowing ring broken into eight arcs, with a fainter hairline inside it
 * (white, on transparent): the charge around a Spar. The gaps fall on the
 * texture's axes and diagonals, the eight ways a Spar's wave runs. The arcs
 * sit at 0.43 of the texture's width from its centre.
 */
export function haloTexture(): THREE.Texture {
    const S = 256;
    const [c, ctx] = makeCanvas(S);
    ctx.translate(S / 2, S / 2);
    const r = S * 0.43;
    const arcs = 8;
    const gap = 0.26;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255,255,255,1)';
    ctx.shadowBlur = S * 0.04;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = S * 0.016;
    for (let i = 0; i < arcs; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, r, (i / arcs) * Math.PI * 2 + gap / 2, ((i + 1) / arcs) * Math.PI * 2 - gap / 2);
        ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = S * 0.006;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
    ctx.stroke();
    return texture(c, true, 4);
}

/** A dark, soft disc to ground a piece where the shadow map is too coarse. */
export function contactTexture(): THREE.Texture {
    const S = 128;
    const [c, ctx] = makeCanvas(S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.85)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.8, 'rgba(0,0,0,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return texture(c, true, 1);
}

/** A thin ring with fine ticks, for the selected die. */
export function sigilTexture(): THREE.Texture {
    const S = 256;
    const [c, ctx] = makeCanvas(S);
    ctx.translate(S / 2, S / 2);
    ctx.strokeStyle = '#fff';
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 6;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, S * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, S * 0.36, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const r0 = S * (i % 6 ? 0.43 : 0.43);
        const r1 = S * (i % 6 ? 0.46 : 0.49);
        ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    }
    ctx.stroke();
    return texture(c, true, 4);
}
