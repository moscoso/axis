import type { Meridian } from 'axis-models';
import {
    Bake,
    bakeLater,
    coarse,
    Fbm,
    grid,
    hash3,
    mix,
    paint,
    rgb,
    smoothstep,
    surfaceBuffers,
    SurfaceMaps,
    surfaceMaps,
    tint,
    Voronoi,
    voronoiSample,
    wrappedMask,
} from './board-textures';

/**
 * Procedural surfaces for the four elemental territories (regions map). Each
 * set tiles every `TERRITORY_SPAN` world units and is sampled in world space,
 * so a territory's pattern runs on unbroken across its tiles.
 *
 * All four stay dark so the Runes read first; each carries its element in hue
 * and in one restrained glowing pattern (the data map's red channel), which
 * the tile shader animates:
 * - Fire: volcanic obsidian plates split by faint molten fissures
 * - Water: deep blue crystal facets over a network of caustic light
 * - Earth: dark jade clouded with hexagonal mineral crystals and veins
 * - Air: smoky golden stone engraved with fine gold-leaf swirls
 *
 * They bake in the background in small slices (`prepareTerritories`), so the
 * page never stalls; the board shows plain basalt until a set is ready.
 */
export const TERRITORY_SPAN = 2.4;

const SIZE = 512;
const G = 128;
const ready = new Map<Meridian.Element, SurfaceMaps>();
const pending = new Map<Meridian.Element, Promise<SurfaceMaps>>();

/** The element's maps if they have baked, else null. */
export function territoryMaps(element: Meridian.Element): SurfaceMaps | null {
    return ready.get(element) ?? null;
}

/** Resolves with the element's maps, baking them in the background if needed. */
export function whenTerritory(element: Meridian.Element): Promise<SurfaceMaps> {
    let p = pending.get(element);
    if (!p) {
        p = bakeLater(BAKES[element]()).then(maps => {
            ready.set(element, maps);
            return maps;
        });
        pending.set(element, p);
    }
    return p;
}

/** Starts baking all four territories. */
export function prepareTerritories(): void {
    for (const element of ['fire', 'water', 'earth', 'air'] as const) whenTerritory(element).catch(e => console.error(`Meridian 3D: could not make the ${element} territory.`, e));
}

const BAKES: Record<Meridian.Element, () => Bake<SurfaceMaps>> = {
    *fire() {
        const S = SIZE;
        const buf = surfaceBuffers(S);
        const plates = new Voronoi(4, 101, 0.9);
        const fine = new Voronoi(8, 107, 0.9);
        const a = voronoiSample();
        const b = voronoiSample();
        const warpX = new Fbm(4, 111, 3);
        const warpY = new Fbm(4, 113, 3);
        const base = new Fbm(4, 117, 3);
        const heat = new Fbm(4, 119, 3);
        const branch = new Fbm(4, 121, 3);
        const seal = new Fbm(4, 125, 3);
        const detail = new Fbm(32, 123, 2);
        const wx0 = coarse(G, (u, v) => (warpX.sample(u, v) - 0.5) * 0.09);
        const wy0 = coarse(G, (u, v) => (warpY.sample(u, v) - 0.5) * 0.09);
        const n0 = coarse(G, (u, v) => base.sample(u, v));
        yield;
        const hot0 = coarse(G, (u, v) => heat.sample(u, v));
        const br0 = coarse(G, (u, v) => smoothstep(0.52, 0.7, branch.sample(u, v)));
        // Some plate seams stay sealed, so the fissures wander instead of tiling.
        const se0 = coarse(G, (u, v) => smoothstep(0.36, 0.56, seal.sample(u, v)));
        yield;
        const base0 = rgb('#150605');
        const base1 = rgb('#330d08');
        const glass = rgb('#4a1610');
        const scorch = rgb('#090303');
        const fissure = rgb('#7a2008');
        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                const i = y * S + x;
                const u = x / S;
                const v = y / S;
                const wx = grid(wx0, G, u, v);
                const wy = grid(wy0, G, u, v);
                plates.sample(u + wx, v + wy, a);
                const branchy = grid(br0, G, u, v);
                // The finer cracks only branch off in places; skip the second diagram elsewhere.
                if (branchy > 0) fine.sample(u + wx * 1.6, v + wy * 1.6, b);
                const n = grid(n0, G, u, v) * 0.85 + detail.sample(u, v) * 0.15;
                const hot = grid(hot0, G, u, v);
                const open = grid(se0, G, u, v);
                const crack1 = (1 - smoothstep(0.004, 0.024, a.edge)) * open;
                const crack2 = branchy > 0 ? (1 - smoothstep(0.003, 0.02, b.edge)) * branchy : 0;
                const crack = Math.max(crack1, crack2 * 0.7);
                const halo = (1 - smoothstep(0, 0.14, a.edge)) * open;
                paint(buf, i, base0, base1, smoothstep(0.3, 0.75, n));
                tint(buf, i, glass, smoothstep(0.6, 0.85, n) * 0.45);
                tint(buf, i, scorch, halo * 0.5);
                tint(buf, i, fissure, crack);
                buf.glow[i] = Math.min(1, crack1 * (0.35 + 0.65 * hot) + crack2 * 0.5 * hot + halo * 0.1 * hot);
                buf.rough[i] = 0.2 + 0.14 * n + crack * 0.6;
                buf.metal[i] = 0.06;
                // Each plate tilts a little on its own, so it catches the light differently.
                const tx = hash3(a.id, 0, 131) - 0.5;
                const ty = hash3(a.id, 1, 131) - 0.5;
                const plane = ((u + wx) * 4 - a.px) * tx + ((v + wy) * 4 - a.py) * ty;
                buf.height[i] = plane * 0.012 + n * 0.012 - crack * 0.018 - halo * 0.003;
            }
            if ((y & 15) === 15) yield;
        }
        return yield* surfaceMaps(buf, 1.4);
    },

    *water() {
        const S = SIZE;
        const buf = surfaceBuffers(S);
        const facets = new Voronoi(4, 201, 0.95);
        const a = voronoiSample();
        const base = new Fbm(4, 205, 4);
        const flowA = new Fbm(4, 207, 4);
        const flowB = new Fbm(8, 209, 3);
        const n0 = coarse(G, (u, v) => base.sample(u, v));
        // Caustic filaments: ridges of warped noise.
        const c0 = coarse(256, (u, v) => {
            const n = base.sample(u, v);
            const r1 = 1 - Math.abs(2 * flowA.sample(u + n * 0.25, v - n * 0.2) - 1);
            const r2 = 1 - Math.abs(2 * flowB.sample(u - n * 0.15, v + n * 0.3) - 1);
            return Math.min(1, Math.pow(r1, 7) + Math.pow(r2, 10) * 0.6);
        });
        yield;
        const deep0 = rgb('#020a1d');
        const deep1 = rgb('#091c46');
        const depth = rgb('#133c84');
        const rim = rgb('#3a70c4');
        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                const i = y * S + x;
                const u = x / S;
                const v = y / S;
                facets.sample(u, v, a);
                const tx = hash3(a.id, 0, 203) - 0.5;
                const ty = hash3(a.id, 1, 203) - 0.5;
                const shade = hash3(a.id, 2, 203);
                const edge = 1 - smoothstep(0.004, 0.028, a.edge);
                const n = grid(n0, G, u, v);
                const caustic = grid(c0, 256, u, v);
                paint(buf, i, deep0, deep1, shade * 0.7 + n * 0.3);
                tint(buf, i, depth, caustic * 0.16);
                tint(buf, i, rim, edge * 0.14);
                buf.glow[i] = caustic;
                buf.rough[i] = 0.07 + 0.05 * n + edge * 0.4;
                buf.metal[i] = 0.1;
                const plane = (u * 4 - a.px) * tx + (v * 4 - a.py) * ty;
                buf.height[i] = plane * 0.035 - edge * 0.004;
            }
            if ((y & 15) === 15) yield;
        }
        return yield* surfaceMaps(buf, 1);
    },

    *earth() {
        const S = SIZE;
        const buf = surfaceBuffers(S);
        // Hexagonal crystals seen end-on, set into the jade: six facets rising to a point.
        interface Crystal {
            x: number;
            y: number;
            r: number;
            a: number;
        }
        const crystals: Crystal[] = [];
        for (let c = 0; c < 9; c++) {
            const x = hash3(c, 0, 307) * S;
            const y = hash3(c, 1, 307) * S;
            const r = 16 + hash3(c, 2, 307) * 26;
            const a = hash3(c, 3, 307) * Math.PI;
            crystals.push({ x, y, r, a });
            // Some grow a smaller twin.
            if (hash3(c, 4, 307) > 0.5) {
                const d = hash3(c, 5, 307) * Math.PI * 2;
                crystals.push({ x: x + Math.cos(d) * r * 1.35, y: y + Math.sin(d) * r * 1.35, r: r * 0.55, a: a + 0.4 });
            }
        }
        const corner = (c: Crystal, i: number): [number, number] => {
            const a = c.a + (i * Math.PI) / 3;
            return [c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r];
        };
        // Height: each facet falls linearly from the centre to its outer edge.
        const pyramid = wrappedMask(S, ctx => {
            ctx.globalCompositeOperation = 'lighten';
            for (const c of crystals) {
                for (let i = 0; i < 6; i++) {
                    const [x0, y0] = corner(c, i);
                    const [x1, y1] = corner(c, i + 1);
                    const g = ctx.createLinearGradient(c.x, c.y, (x0 + x1) / 2, (y0 + y1) / 2);
                    g.addColorStop(0, '#fff');
                    g.addColorStop(1, '#000');
                    ctx.fillStyle = g;
                    ctx.beginPath();
                    ctx.moveTo(c.x, c.y);
                    ctx.lineTo(x0, y0);
                    ctx.lineTo(x1, y1);
                    ctx.closePath();
                    ctx.fill();
                }
            }
        });
        const cover = wrappedMask(S, ctx => {
            ctx.fillStyle = '#fff';
            for (const c of crystals) {
                ctx.beginPath();
                for (let i = 0; i < 6; i++) {
                    const [x, y] = corner(c, i);
                    if (i) ctx.lineTo(x, y);
                    else ctx.moveTo(x, y);
                }
                ctx.closePath();
                ctx.fill();
            }
        });
        yield;
        const edges = wrappedMask(S, ctx => {
            ctx.strokeStyle = '#fff';
            ctx.lineJoin = 'round';
            for (const c of crystals) {
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                for (let i = 0; i <= 6; i++) {
                    const [x, y] = corner(c, i);
                    if (i) ctx.lineTo(x, y);
                    else ctx.moveTo(x, y);
                }
                ctx.stroke();
                ctx.lineWidth = 0.8;
                ctx.globalAlpha = 0.55;
                ctx.beginPath();
                for (let i = 0; i < 6; i++) {
                    const [x, y] = corner(c, i);
                    ctx.moveTo(c.x, c.y);
                    ctx.lineTo(x, y);
                }
                ctx.stroke();
                ctx.globalAlpha = 1;
            }
            // A few straight mineral veins between them.
            ctx.lineWidth = 1;
            ctx.globalAlpha = 0.4;
            for (let k = 0; k < 5; k++) {
                const x = hash3(k, 0, 331) * S;
                const y = hash3(k, 1, 331) * S;
                const a = hash3(k, 2, 331) * Math.PI;
                const len = 80 + hash3(k, 3, 331) * 160;
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(x + Math.cos(a) * len * 0.5, y + Math.sin(a) * len * 0.5);
                ctx.lineTo(x + Math.cos(a + 0.5) * len * 0.5 + Math.cos(a) * len * 0.5, y + Math.sin(a + 0.5) * len * 0.5 + Math.sin(a) * len * 0.5);
                ctx.stroke();
            }
        });
        // A faint hexagonal lattice etched where minerals grew (12 columns × 7 row pairs, so it tiles).
        const lattice = wrappedMask(S, ctx => {
            const w = S / 12;
            const r = S / 21;
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let row = 0; row < 14; row++) {
                for (let col = 0; col < 12; col++) {
                    const cx = col * w + (row % 2 ? w / 2 : 0);
                    const cy = row * r * 1.5;
                    for (let i = 0; i <= 6; i++) {
                        const a = Math.PI / 6 + (i * Math.PI) / 3;
                        const x = cx + Math.cos(a) * (w / Math.sqrt(3));
                        const y = cy + Math.sin(a) * r;
                        if (i) ctx.lineTo(x, y);
                        else ctx.moveTo(x, y);
                    }
                }
            }
            ctx.stroke();
        });
        const base = new Fbm(4, 311, 3);
        const cloudNoise = new Fbm(2, 313, 4);
        const detail = new Fbm(32, 317, 2);
        const growth = new Fbm(4, 319, 3);
        const n0 = coarse(G, (u, v) => base.sample(u, v));
        const cl0 = coarse(G, (u, v) => {
            const n = base.sample(u, v);
            return smoothstep(0.5, 0.8, cloudNoise.sample(u + n * 0.4, v + n * 0.3));
        });
        const gr0 = coarse(G, (u, v) => smoothstep(0.55, 0.72, growth.sample(u, v)));
        yield;
        const jade0 = rgb('#04150d');
        const jade1 = rgb('#0e3220');
        const cloud = rgb('#1d5c3a');
        const crystalTone = rgb('#1f6644');
        const vein = rgb('#5fbf86');
        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                const i = y * S + x;
                const u = x / S;
                const v = y / S;
                const n = grid(n0, G, u, v) * 0.85 + detail.sample(u, v) * 0.15;
                const clouds = grid(cl0, G, u, v);
                const hex = lattice[i] * grid(gr0, G, u, v);
                const inside = cover[i];
                paint(buf, i, jade0, jade1, smoothstep(0.25, 0.75, n));
                tint(buf, i, cloud, clouds * 0.45);
                tint(buf, i, vein, hex * 0.3);
                tint(buf, i, crystalTone, inside * (0.55 + pyramid[i] * 0.3));
                tint(buf, i, vein, edges[i] * 0.6);
                buf.glow[i] = Math.min(1, edges[i] * 0.55 + hex * 0.35 + inside * pyramid[i] * 0.12 + clouds * 0.04);
                buf.rough[i] = mix(0.3 + n * 0.12, 0.12, inside) + edges[i] * 0.15;
                buf.metal[i] = 0.05 + edges[i] * 0.3;
                buf.height[i] = pyramid[i] * 0.022 + inside * 0.004 + n * 0.008 - hex * 0.003 - edges[i] * 0.001;
            }
            if ((y & 31) === 31) yield;
        }
        return yield* surfaceMaps(buf, 1.2);
    },

    *air() {
        const S = SIZE;
        const buf = surfaceBuffers(S);
        const swirl = (ctx: CanvasRenderingContext2D, k: number, seed: number, scale: number) => {
            const cx = hash3(k, 0, seed) * S;
            const cy = hash3(k, 1, seed) * S;
            const r = (16 + hash3(k, 2, seed) * 26) * scale;
            const turns = 1.3 + hash3(k, 3, seed) * 0.9;
            const dir = hash3(k, 4, seed) > 0.5 ? 1 : -1;
            const a0 = hash3(k, 5, seed) * Math.PI * 2;
            const steps = 64;
            const end = turns * Math.PI * 2;
            ctx.beginPath();
            let lx = cx;
            let ly = cy;
            for (let s = 0; s <= steps; s++) {
                const t = (s / steps) * end;
                const rr = r * Math.pow(t / end, 0.85);
                lx = cx + Math.cos(a0 + dir * t) * rr;
                ly = cy + Math.sin(a0 + dir * t) * rr;
                if (s === 0) ctx.moveTo(lx, ly);
                else ctx.lineTo(lx, ly);
            }
            // The spiral unwinds into a long wind stroke.
            const ta = a0 + dir * end + (dir * Math.PI) / 2;
            const len = r * (2 + hash3(k, 6, seed) * 2.5);
            ctx.bezierCurveTo(
                lx + Math.cos(ta) * len * 0.4,
                ly + Math.sin(ta) * len * 0.4,
                lx + Math.cos(ta - dir * 0.6) * len * 0.8,
                ly + Math.sin(ta - dir * 0.6) * len * 0.8,
                lx + Math.cos(ta - dir * 0.9) * len,
                ly + Math.sin(ta - dir * 0.9) * len
            );
            ctx.stroke();
        };
        const art = (ctx: CanvasRenderingContext2D) => {
            ctx.strokeStyle = '#fff';
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.lineWidth = 2.1;
            for (let k = 0; k < 8; k++) swirl(ctx, k, 401, 1.15);
            // Long, gently waving wind lines between the swirls.
            ctx.lineWidth = 1.1;
            ctx.globalAlpha = 0.6;
            for (let k = 0; k < 9; k++) {
                const x = hash3(k, 0, 411) * S;
                const y = hash3(k, 1, 411) * S;
                const a = (hash3(k, 2, 411) - 0.5) * 0.7;
                const len = 140 + hash3(k, 3, 411) * 180;
                const amp = 6 + hash3(k, 4, 411) * 10;
                const waves = 1 + hash3(k, 5, 411) * 1.5;
                ctx.beginPath();
                for (let s = 0; s <= 40; s++) {
                    const t = s / 40;
                    const along = t * len;
                    const off = Math.sin(t * Math.PI * 2 * waves) * amp * Math.sin(t * Math.PI);
                    const px = x + Math.cos(a) * along - Math.sin(a) * off;
                    const py = y + Math.sin(a) * along + Math.cos(a) * off;
                    if (s) ctx.lineTo(px, py);
                    else ctx.moveTo(px, py);
                }
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        };
        const lines = wrappedMask(S, art);
        yield;
        const halo = wrappedMask(S, art, 3);
        const base = new Fbm(4, 421, 3);
        const warp = new Fbm(2, 423, 3);
        const smoke = new Fbm(4, 427, 4);
        const detail = new Fbm(32, 429, 2);
        const n0 = coarse(G, (u, v) => base.sample(u, v));
        // Smoke: long warped streaks.
        const wisp0 = coarse(256, (u, v) => {
            const n = base.sample(u, v);
            const w = smoke.sample(u + warp.sample(u, v) * 0.6, v + n * 0.3);
            return Math.pow(1 - Math.abs(2 * w - 1), 5);
        });
        yield;
        const stone0 = rgb('#1b150b');
        const stone1 = rgb('#4a3b1e');
        const smokeLight = rgb('#6a5530');
        const smokeDark = rgb('#0e0b06');
        const leaf = rgb('#b08a3c');
        for (let y = 0; y < S; y++) {
            for (let x = 0; x < S; x++) {
                const i = y * S + x;
                const u = x / S;
                const v = y / S;
                const n = grid(n0, G, u, v) * 0.85 + detail.sample(u, v) * 0.15;
                const wisp = grid(wisp0, 256, u, v);
                paint(buf, i, stone0, stone1, smoothstep(0.3, 0.75, n));
                tint(buf, i, smokeLight, wisp * 0.45);
                tint(buf, i, smokeDark, smoothstep(0.55, 0.85, 1 - n) * 0.4);
                const line = lines[i];
                tint(buf, i, leaf, line);
                buf.glow[i] = Math.min(1, line * 0.95 + halo[i] * 0.25);
                buf.rough[i] = mix(0.52 + n * 0.18, 0.26, line);
                buf.metal[i] = mix(0.04, 0.85, line);
                buf.height[i] = n * 0.01 + wisp * 0.002 - halo[i] * 0.01 - line * 0.006;
            }
            if ((y & 31) === 31) yield;
        }
        return yield* surfaceMaps(buf, 1.3);
    },
};
