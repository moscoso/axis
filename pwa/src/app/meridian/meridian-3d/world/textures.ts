import * as THREE from 'three';
import type { Meridian, PlayerSide } from 'axis-models';
import { ACTION_COLOR } from './mark-colors';

/** The 2D palette from `styles.scss`, as numbers for three.js. */
export const PALETTE = {
    fire: '#ff6a3d',
    water: '#6abeff',
    earth: '#6ed26a',
    air: '#f2e36a',
    light: '#f5efe0',
    dark: '#b19cff',
    /** v3.5's Wild (yin-yang): pale gold, so it reads as neither side's color. */
    wild: '#e9dcb8',
    bg0: '#050810',
    bg1: '#0b1020',
    bg2: '#141a33',
} as const;

export const faceColor = (f: Meridian.Face): THREE.Color => new THREE.Color(PALETTE[f]);

/**
 * Effect colors shared by the preview markers and the live effects. A charge
 * (+ rays) and an attack (× rays, every knock-down) wear their actions' colors
 * from `mark-colors.ts`; Overflow and Override are v1.x's own.
 */
export const FX_COLOR = {
    charge: ACTION_COLOR.activate,
    overflow: '#ffd25a',
    strike: ACTION_COLOR.strike,
    shatter: ACTION_COLOR.shatter,
    override: '#c78bff',
} as const;

function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

// ─── Glyphs ─────────────────────────────────────────────────────────────────
// Procedural outlines of the faces, in a [-1, 1] box with y pointing down.

type GlyphPainter = (ctx: CanvasRenderingContext2D) => void;

const GLYPHS: Record<Meridian.Face, GlyphPainter> = {
    fire: ctx => {
        ctx.beginPath();
        ctx.moveTo(0, 0.92);
        ctx.bezierCurveTo(-0.55, 0.92, -0.75, 0.5, -0.66, 0.15);
        ctx.bezierCurveTo(-0.56, -0.2, -0.24, -0.36, -0.2, -0.8);
        ctx.bezierCurveTo(0.15, -0.58, 0.28, -0.32, 0.22, -0.08);
        ctx.bezierCurveTo(0.36, -0.2, 0.42, -0.36, 0.4, -0.5);
        ctx.bezierCurveTo(0.72, -0.2, 0.78, 0.3, 0.62, 0.56);
        ctx.bezierCurveTo(0.5, 0.8, 0.26, 0.92, 0, 0.92);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 0.8);
        ctx.bezierCurveTo(-0.26, 0.8, -0.32, 0.55, -0.2, 0.36);
        ctx.bezierCurveTo(-0.1, 0.22, 0, 0.16, 0.02, 0.02);
        ctx.bezierCurveTo(0.2, 0.2, 0.3, 0.46, 0.25, 0.6);
        ctx.bezierCurveTo(0.2, 0.74, 0.12, 0.8, 0, 0.8);
        ctx.stroke();
    },
    water: ctx => {
        ctx.beginPath();
        ctx.moveTo(0, -0.9);
        ctx.bezierCurveTo(0.18, -0.58, 0.66, -0.12, 0.66, 0.3);
        ctx.bezierCurveTo(0.66, 0.68, 0.36, 0.92, 0, 0.92);
        ctx.bezierCurveTo(-0.36, 0.92, -0.66, 0.68, -0.66, 0.3);
        ctx.bezierCurveTo(-0.66, -0.12, -0.18, -0.58, 0, -0.9);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0.3, 0.38, Math.PI * 0.55, Math.PI * 0.95);
        ctx.stroke();
    },
    earth: ctx => {
        ctx.beginPath();
        ctx.moveTo(-0.92, 0.62);
        ctx.lineTo(-0.36, -0.22);
        ctx.lineTo(-0.02, 0.28);
        ctx.lineTo(0.32, -0.58);
        ctx.lineTo(0.92, 0.62);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0.14, -0.12);
        ctx.lineTo(0.32, -0.26);
        ctx.lineTo(0.5, -0.12);
        ctx.stroke();
    },
    air: ctx => {
        ctx.beginPath();
        ctx.moveTo(-0.86, -0.38);
        ctx.lineTo(0.3, -0.38);
        ctx.bezierCurveTo(0.62, -0.38, 0.68, -0.8, 0.38, -0.82);
        ctx.bezierCurveTo(0.24, -0.82, 0.18, -0.72, 0.18, -0.64);
        ctx.moveTo(-0.86, 0.02);
        ctx.lineTo(0.56, 0.02);
        ctx.bezierCurveTo(0.9, 0.02, 0.94, -0.42, 0.64, -0.44);
        ctx.moveTo(-0.86, 0.42);
        ctx.lineTo(0.22, 0.42);
        ctx.bezierCurveTo(0.54, 0.42, 0.6, 0.84, 0.3, 0.86);
        ctx.bezierCurveTo(0.16, 0.86, 0.1, 0.76, 0.1, 0.68);
        ctx.stroke();
    },
    light: ctx => {
        ctx.beginPath();
        ctx.arc(0, 0, 0.34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            ctx.moveTo(Math.cos(a) * 0.58, Math.sin(a) * 0.58);
            ctx.lineTo(Math.cos(a) * 0.86, Math.sin(a) * 0.86);
        }
        ctx.stroke();
    },
    dark: ctx => {
        // A crescent: the big circle's arc outside the small one, and the small one's arc inside the big one.
        const r1 = 0.74;
        const [cx, cy, r2] = [0.36, -0.3, 0.62];
        ctx.save();
        ctx.beginPath();
        ctx.rect(-2, -2, 4, 4);
        ctx.arc(cx, cy, r2, 0, Math.PI * 2);
        ctx.clip('evenodd');
        ctx.beginPath();
        ctx.arc(0, 0, r1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, r1, 0, Math.PI * 2);
        ctx.clip();
        ctx.beginPath();
        ctx.arc(cx, cy, r2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    },
    // Yin-yang: the outer circle, the S-curve and the two eyes.
    wild: ctx => {
        ctx.beginPath();
        ctx.arc(0, 0, 0.86, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -0.43, 0.43, Math.PI / 2, -Math.PI / 2, true);
        ctx.arc(0, 0.43, 0.43, -Math.PI / 2, Math.PI / 2, false);
        ctx.stroke();
        for (const y of [-0.43, 0.43]) {
            ctx.beginPath();
            ctx.arc(0, y, 0.12, 0, Math.PI * 2);
            ctx.stroke();
        }
    },
};

/** Strokes `face`'s glyph centred at (cx, cy), `size` px across. */
export function drawGlyph(
    ctx: CanvasRenderingContext2D,
    face: Meridian.Face,
    cx: number,
    cy: number,
    size: number,
    color: string,
    lineWidth: number,
    glow = 0
): void {
    ctx.save();
    ctx.translate(cx, cy);
    const s = size / 2;
    ctx.scale(s, s);
    ctx.lineWidth = lineWidth / s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    if (glow) {
        ctx.shadowColor = color;
        ctx.shadowBlur = glow;
    }
    GLYPHS[face](ctx);
    ctx.restore();
}

// ─── Dice ───────────────────────────────────────────────────────────────────

export interface FaceTextures {
    map: THREE.Texture;
    emissiveMap: THREE.Texture;
}

/** A die face: dark tile tinted with the element, glowing border and glyph. */
export function dieFaceTextures(face: Meridian.Face): FaceTextures {
    const S = 256;
    const color = PALETTE[face];
    const [c, ctx] = canvas(S);
    ctx.fillStyle = PALETTE.bg1;
    ctx.fillRect(0, 0, S, S);
    const tint = ctx.createRadialGradient(S / 2, S / 2, S * 0.1, S / 2, S / 2, S * 0.7);
    tint.addColorStop(0, color + '55');
    tint.addColorStop(1, color + '14');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, S, S);
    roundRect(ctx, 14, 14, S - 28, S - 28, 34);
    ctx.lineWidth = 8;
    ctx.strokeStyle = color;
    ctx.stroke();
    drawGlyph(ctx, face, S / 2, S / 2, S * 0.56, color, 15, 18);

    const [e, ex] = canvas(S);
    ex.fillStyle = '#000';
    ex.fillRect(0, 0, S, S);
    roundRect(ex, 14, 14, S - 28, S - 28, 34);
    ex.lineWidth = 5;
    ex.strokeStyle = color + 'aa';
    ex.stroke();
    drawGlyph(ex, face, S / 2, S / 2, S * 0.56, color, 13, 10);
    return { map: toTexture(c), emissiveMap: toTexture(e) };
}

// ─── Runes ──────────────────────────────────────────────────────────────────

/** Deterministic crack lines so every Exhausted Rune of a side looks alike. */
function cracks(ctx: CanvasRenderingContext2D, S: number, color: string): void {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
        let x = S / 2 + (rnd() - 0.5) * S * 0.2;
        let y = S / 2 + (rnd() - 0.5) * S * 0.2;
        const a0 = (i / 6) * Math.PI * 2 + rnd() * 0.6;
        ctx.lineWidth = 3 + rnd() * 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 5; k++) {
            const a = a0 + (rnd() - 0.5) * 0.9;
            const len = S * (0.06 + rnd() * 0.06);
            x += Math.cos(a) * len;
            y += Math.sin(a) * len;
            ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
    ctx.restore();
}

/** One cap of a Rune token: the bright Active side or the dim, cracked Exhausted side. */
export function runeFaceTextures(side: PlayerSide, state: Meridian.RuneState): FaceTextures {
    const S = 256;
    const light = side === 'light';
    const active = state === 'active';
    const glyph = light ? '#ffb347' : '#d6c8ff';
    const [c, ctx] = canvas(S);
    const g = ctx.createRadialGradient(S / 2, S * 0.42, S * 0.05, S / 2, S / 2, S * 0.55);
    if (light) {
        g.addColorStop(0, active ? '#efe2c4' : '#8f897d');
        g.addColorStop(1, active ? '#c9b48a' : '#4d4941');
    } else {
        g.addColorStop(0, active ? '#3a2a6e' : '#17122a');
        g.addColorStop(1, active ? '#140c2c' : '#08060f');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S * 0.42, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = active ? glyph : glyph + '55';
    ctx.stroke();
    drawGlyph(ctx, side, S / 2, S / 2, S * 0.5, active ? glyph : glyph + '66', 14, active ? 14 : 0);
    if (!active) cracks(ctx, S, light ? '#2b2822cc' : '#000000cc');

    const [e, ex] = canvas(S);
    ex.fillStyle = '#000';
    ex.fillRect(0, 0, S, S);
    if (active) {
        ex.beginPath();
        ex.arc(S / 2, S / 2, S * 0.42, 0, Math.PI * 2);
        ex.lineWidth = 5;
        ex.strokeStyle = glyph;
        ex.stroke();
        drawGlyph(ex, side, S / 2, S / 2, S * 0.5, glyph, 13, 8);
    } else {
        drawGlyph(ex, side, S / 2, S / 2, S * 0.5, glyph + '30', 12);
    }
    return { map: toTexture(c), emissiveMap: toTexture(e) };
}

// ─── Board dressing ─────────────────────────────────────────────────────────

/** Crux pedestal top: the element glyph etched in its color. */
export function cruxTopTexture(element: Meridian.Element): THREE.Texture {
    const S = 256;
    const color = PALETTE[element];
    const [c, ctx] = canvas(S);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, S, S);
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S * 0.44, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = color;
    ctx.stroke();
    drawGlyph(ctx, element, S / 2, S / 2, S * 0.52, color, 12, 10);
    return toTexture(c);
}

/** White-on-transparent text, for edge coordinates and the Rift ends. */
export function labelTexture(text: string, color = '#ffffff', px = 96, weight = 700): THREE.Texture {
    const font = `${weight} ${px}px Orbitron, Oxanium, system-ui, sans-serif`;
    const [, mctx] = canvas(4);
    mctx.font = font;
    const w = Math.ceil(mctx.measureText(text).width + px * 0.6);
    const h = Math.ceil(px * 1.4);
    const [c, ctx] = canvas(w, h);
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = px * 0.2;
    ctx.fillText(text, w / 2, h / 2);
    const t = toTexture(c);
    t.userData = { aspect: w / h };
    return t;
}

/** A soft round glow, used for halos, motes and sparks. */
export function glowTexture(): THREE.Texture {
    const S = 128;
    const [c, ctx] = canvas(S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return toTexture(c);
}

/** A thin bright ring, for pulses and target markers. */
export function ringTexture(): THREE.Texture {
    const S = 256;
    const [c, ctx] = canvas(S);
    const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.36, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return toTexture(c);
}

/** A glowing rounded-square outline the size of a square, for targets and hover. */
export function frameTexture(): THREE.Texture {
    const S = 256;
    const [c, ctx] = canvas(S);
    ctx.shadowColor = '#fff';
    ctx.shadowBlur = 18;
    roundRect(ctx, 20, 20, S - 40, S - 40, 30);
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    return toTexture(c);
}

export type MarkerKind = Meridian.EffectKind | 'rift';

/**
 * Each effect's chip, in its action's name and color (`mark-colors.ts`): a
 * charge is a Charge, every knock-down a Strike (a Rune it breaks says so),
 * a Gem charged again an Evolve. The Rift's chip wears the Rift gold of Push.
 */
const MARKER: Record<MarkerKind, { text: string; color: string }> = {
    placed: { text: '', color: '#ffffff' },
    charged: { text: '+ Charge', color: ACTION_COLOR.activate },
    overflow: { text: 'Overflow', color: FX_COLOR.overflow },
    exhausted: { text: '× Strike', color: ACTION_COLOR.strike },
    shattered: { text: '× Breaks', color: ACTION_COLOR.shatter },
    override: { text: 'Override', color: FX_COLOR.override },
    crystallized: { text: '◆ Evolve', color: ACTION_COLOR.forge },
    forged: { text: '◆ Evolve', color: ACTION_COLOR.forge },
    built: { text: '◆ Build', color: ACTION_COLOR.build },
    cracked: { text: '× Strike', color: ACTION_COLOR.crack },
    detonated: { text: 'Burst', color: ACTION_COLOR.detonate },
    transmuted: { text: 'Warp', color: ACTION_COLOR.transmute },
    rift: { text: 'Force', color: ACTION_COLOR.push },
};

/** A pill-shaped chip floating over a square in the move preview. */
export function markerTexture(kind: MarkerKind): THREE.Texture {
    const { text, color } = MARKER[kind];
    const px = 44;
    const font = `800 ${px}px Oxanium, Orbitron, system-ui, sans-serif`;
    const [, mctx] = canvas(4);
    mctx.font = font;
    const w = Math.ceil(mctx.measureText(text).width + px * 1.2);
    const h = Math.ceil(px * 1.6);
    const [c, ctx] = canvas(w, h);
    roundRect(ctx, 3, 3, w - 6, h - 6, (h - 6) / 2);
    ctx.fillStyle = 'rgba(8, 10, 22, 0.9)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, w / 2, h / 2 + 2);
    const t = toTexture(c);
    t.userData = { aspect: w / h };
    return t;
}
