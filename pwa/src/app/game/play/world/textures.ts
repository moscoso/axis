import * as THREE from 'three';
import type { Axis, PlayerSide } from 'axis-models';
import { HACK_COLOR, GROW_COLOR, Mark, MARKS } from './mark-colors';

/** The 2D palette from `styles.scss`, as numbers for three.js. */
export const PALETTE = {
    fire: '#ff6a3d',
    water: '#6abeff',
    earth: '#6ed26a',
    air: '#f2e36a',
    light: '#e9edf3',
    dark: '#b19cff',
    /** v3.5's Wild (yin-yang): pale gold, so it reads as neither side's color. */
    wild: '#e9dcb8',
    /** v3.20's Spin: a turn's brass (`SPIN_COLOR`). */
    spin: '#f0a95e',
    bg0: '#050810',
    bg1: '#0b1020',
    bg2: '#141a33',
} as const;

/**
 * Effect colors shared by the preview markers and the live effects. An Grow
 * (+ rays) and a Hack (× rays, every knock-down) wear their actions' colors
 * from `mark-colors.ts`.
 */
export const FX_COLOR = {
    grow: GROW_COLOR,
    hack: HACK_COLOR,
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
// Procedural outlines of the die faces and of the sides' sun (Light) and moon
// (Dark), in a [-1, 1] box with y pointing down.

type GlyphPainter = (ctx: CanvasRenderingContext2D) => void;

/** A die face or a side. */
export type Glyph = Axis.Face | PlayerSide;

const GLYPHS: Record<Glyph, GlyphPainter> = {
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
    // A turn clockwise: most of a circle, and its arrowhead.
    spin: ctx => spinArrow(ctx, 0.72, 0.3),
};

/** A clockwise arrow round the centre: an arc of radius `r` (in the glyph box) with a head `head` long. */
export function spinArrow(ctx: CanvasRenderingContext2D, r: number, head: number): void {
    const start = -Math.PI / 2 + 0.45;
    const end = start + Math.PI * 1.55;
    ctx.beginPath();
    ctx.arc(0, 0, r, start, end, false);
    ctx.stroke();
    // The head points along the turn (clockwise, y down), its barbs either side of the arc.
    const [x, y] = [r * Math.cos(end), r * Math.sin(end)];
    const [tx, ty] = [-Math.sin(end), Math.cos(end)];
    const [nx, ny] = [Math.cos(end), Math.sin(end)];
    const tip = [x + tx * head * 0.5, y + ty * head * 0.5];
    ctx.beginPath();
    ctx.moveTo(x - tx * head * 0.5 + nx * head * 0.7, y - ty * head * 0.5 + ny * head * 0.7);
    ctx.lineTo(tip[0], tip[1]);
    ctx.lineTo(x - tx * head * 0.5 - nx * head * 0.7, y - ty * head * 0.5 - ny * head * 0.7);
    ctx.stroke();
}

/** Strokes `face`'s glyph centred at (cx, cy), `size` px across. */
export function drawGlyph(
    ctx: CanvasRenderingContext2D,
    face: Glyph,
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

// ─── Board dressing ─────────────────────────────────────────────────────────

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

/** A thin bright ring, for waves and target markers. */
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


/** A pill-shaped chip floating over a square in the move preview: its mark's `chip`, in its color. */
/** A mark's chip: its own words, or `label` instead (a Nuke's "☢ +4"). */
export function markerTexture(mark: Mark, label?: string): THREE.Texture {
    const { color } = MARKS[mark];
    const text = label ?? MARKS[mark].chip;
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
