import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bevelSlab, flatBand, loftPrism, offsetPoly, Poly, scalePoly } from './environment-geometry';
import { brushedTexture, stoneTextures } from './environment-noise';
import { marbleMaps } from './board-textures';
import { EnvContext } from './environment-shared';

export interface PlatformOptions {
    /** The top face's outline at y = 0: a convex polygon of world (x, z) points. */
    outline: [number, number][];
    /** Size of one flagstone on the top. */
    flagstone: number;
    /** Where the gold emblem sits on the top (x, z). */
    emblem: [number, number];
    /** Tints the stone (multiplies its texture). */
    stone: THREE.ColorRepresentation;
    gold: THREE.ColorRepresentation;
    /** Polished white marble on top (the Sanctum) instead of dark flagstones, with gold rings inlaid around the board. */
    marble?: boolean;
}

export const PLATFORM_DEFAULTS: PlatformOptions = {
    // Covers the play area in both layouts (x −5.6…7.0, z −4.9…4.9, and the
    // portrait dice tray below Light's rack) with a margin, pointing a prow at Light.
    outline: [
        [-4.85, -5.45],
        [6.25, -5.45],
        [7.5, -4.2],
        [7.5, 4.45],
        [3.75, 7.3],
        [-2.35, 7.3],
        [-6.1, 4.45],
        [-6.1, -4.2],
    ],
    flagstone: 3,
    // Between the portrait dice tray (to z 6.5) and the inlay along the prow.
    emblem: [0.7, 6.77],
    stone: '#ffffff',
    gold: '#b48a48',
};

/** The outline's bounding box: minX, maxX, minZ, maxZ. */
export function outlineBounds(outline: [number, number][]): [number, number, number, number] {
    const xs = outline.map(p => p[0]);
    const zs = outline.map(p => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
}

/** Dark flagstones on top, dressed blocks on the walls (Celestial). */
function flagstoneSurfaces(ctx: EnvContext, o: PlatformOptions, lite: boolean): { stoneTop: THREE.Material; stoneSide: THREE.Material } {
    const tile = o.flagstone * 2;
    const topTex = stoneTextures(ctx.field, {
        size: lite ? 256 : 512,
        stones: 2,
        base: [20, 21, 27],
        rough: [0.3, 0.8],
        mottle: 0.9,
        seamDepth: 0.38,
        bond: true,
        seed: 11,
    });
    // Walls: dressed blocks with vertical joints.
    const sideTex = stoneTextures(ctx.field, {
        size: lite ? 128 : 256,
        stones: 2,
        base: [21, 22, 29],
        rough: [0.5, 0.9],
        mottle: 1,
        seamDepth: 0.45,
        bond: false,
        courses: false,
        seed: 12,
    });
    for (const t of [topTex.albedo, topTex.packed]) {
        t.repeat.set(1 / tile, 1 / tile);
        // Centre a seam under the board.
        t.offset.set(0.5, 0.5);
        ctx.track(t);
    }
    for (const t of [sideTex.albedo, sideTex.packed]) {
        t.repeat.set(1 / 3.2, 1 / 3.2);
        ctx.track(t);
    }
    const stoneTop = ctx.track(
        new THREE.MeshStandardMaterial({
            color: o.stone,
            map: topTex.albedo,
            roughnessMap: topTex.packed,
            metalnessMap: topTex.packed,
            bumpMap: topTex.packed,
            bumpScale: 1.4,
            roughness: 1,
            metalness: 1,
        })
    );
    const stoneSide = ctx.track(
        new THREE.MeshStandardMaterial({
            color: o.stone,
            map: sideTex.albedo,
            roughnessMap: sideTex.packed,
            metalnessMap: sideTex.packed,
            bumpMap: sideTex.packed,
            bumpScale: 1.2,
            roughness: 1,
            metalness: 1,
        })
    );
    return { stoneTop, stoneSide };
}

/** Polished white marble, top and walls (the Sanctum): a clear lacquer over it catches the sky. */
function marbleSurfaces(ctx: EnvContext, o: PlatformOptions): { stoneTop: THREE.Material; stoneSide: THREE.Material } {
    const maps = marbleMaps();
    const make = (span: number, normal: number) => {
        const repeat = (t: THREE.Texture) => {
            const c = ctx.track(t.clone());
            c.repeat.set(1 / span, 1 / span);
            c.needsUpdate = true;
            return c;
        };
        return ctx.track(
            new THREE.MeshPhysicalMaterial({
                color: o.stone,
                map: repeat(maps.albedo),
                roughnessMap: repeat(maps.data),
                metalnessMap: repeat(maps.data),
                normalMap: repeat(maps.normal),
                normalScale: new THREE.Vector2(normal, normal),
                roughness: 1,
                metalness: 1,
                clearcoat: 0.4,
                clearcoatRoughness: 0.14,
            })
        );
    };
    return { stoneTop: make(6.5, 0.4), stoneSide: make(4, 0.6) };
}
/**
 * Layer 5's footing: the thick, beveled dark-stone dais everything stands on,
 * stepped down in tiers with one restrained band of brushed gold, tapering to
 * a keel underneath.
 */
export class Platform {
    readonly group = new THREE.Group();
    /** Brushed gold of the trim: its glow rises a little with a surge. */
    readonly trim: THREE.MeshStandardMaterial;
    private readonly baseTrimGlow = 0.16;

    /** `lite` generates smaller stone textures (phones, where the platform covers fewer pixels). */
    constructor(ctx: EnvContext, o: PlatformOptions, lite = false) {
        const top: Poly = o.outline.map(([x, z]) => new THREE.Vector2(x, z));

        const { stoneTop, stoneSide } = o.marble ? marbleSurfaces(ctx, o) : flagstoneSurfaces(ctx, o, lite);
        const brushed = ctx.track(brushedTexture(ctx.field, 256, [0.25, 0.48]));
        brushed.repeat.set(1 / 6, 1 / 0.4);
        this.trim = ctx.track(
            new THREE.MeshStandardMaterial({
                color: o.gold,
                metalness: 1,
                roughness: 1,
                roughnessMap: brushed,
                emissive: '#a06a22',
                emissiveIntensity: this.baseTrimGlow,
            })
        );
        const recess = ctx.track(new THREE.MeshStandardMaterial({ color: '#07070b', roughness: 0.9, metalness: 0.2 }));

        // Pieces are batched by material and merged into one mesh each (one draw call per material).
        const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
        const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
            geo.clearGroups();
            batches.set(mat, [...(batches.get(mat) ?? []), geo]);
        };

        // Top slab: its top face is exactly the outline at y = 0.
        const slab = new THREE.Mesh(ctx.track(bevelSlab(top, 0, 0.62, 0.08, 0.05)), [stoneTop, stoneSide]);
        slab.receiveShadow = true;
        this.group.add(slab);
        // A shadowed recess, then the gold band.
        const recessPoly = offsetPoly(top, -0.1);
        add(loftPrism(recessPoly, -0.62, recessPoly, -0.7, { top: false }), recess);
        const trimPoly = offsetPoly(top, -0.02);
        add(bevelSlab(trimPoly, -0.7, 0.11, 0.015, 0.015), this.trim);
        // Lower tier.
        const tier = offsetPoly(top, -0.42);
        add(bevelSlab(tier, -0.81, 0.95, 0.05, 0.04), stoneSide);
        // Keel: tapering away underneath.
        const keelTop = offsetPoly(tier, -0.2);
        const keelBottom = scalePoly(keelTop, 0.42, 0.36);
        add(loftPrism(keelTop, -1.8, keelBottom, -4.2, { top: false, bottom: true }), stoneSide);

        // A thin gold inlay framing the play area on the top face, and a dark groove inside it.
        add(flatBand(offsetPoly(top, -0.26), offsetPoly(top, -0.31), 0.004), this.trim);
        add(flatBand(offsetPoly(top, -0.5), offsetPoly(top, -0.53), 0.003), recess);
        // An emblem at the prow, toward Light: a gold diamond between two short rules.
        const [px, pz] = o.emblem;
        const diamond = [
            new THREE.Vector2(px, pz - 0.2),
            new THREE.Vector2(px + 0.14, pz),
            new THREE.Vector2(px, pz + 0.2),
            new THREE.Vector2(px - 0.14, pz),
        ];
        add(flatBand(diamond, offsetPoly(diamond, -0.05), 0.004), this.trim);
        add(flatBand(offsetPoly(diamond, -0.085), scalePoly(diamond, 0.02), 0.004), this.trim);
        for (const side of [-1, 1]) {
            const x0 = px + side * 0.28;
            const x1 = px + side * 1.7;
            const rule = [new THREE.Vector2(Math.min(x0, x1), pz - 0.012), new THREE.Vector2(Math.max(x0, x1), pz - 0.012), new THREE.Vector2(Math.max(x0, x1), pz + 0.012), new THREE.Vector2(Math.min(x0, x1), pz + 0.012)];
            add(flatBand(rule, scalePoly(rule, 1, 0.01), 0.004), this.trim);
        }

        // The temple's floor: two gold rings inlaid round the board, between the Force track and the tray.
        if (o.marble) {
            const circle = (r: number): Poly => Array.from({ length: 160 }, (_, i) => new THREE.Vector2(Math.cos((i / 160) * Math.PI * 2) * r, Math.sin((i / 160) * Math.PI * 2) * r));
            for (const [r, w] of [[4.62, 0.035], [4.76, 0.014]] as const) add(flatBand(circle(r + w), circle(r - w), 0.004), this.trim);
        }

        for (const [mat, geos] of batches) {
            const merged = ctx.track(mergeGeometries(geos, false));
            for (const g of geos) g.dispose();
            const mesh = new THREE.Mesh(merged, mat);
            // The inlays lie on the top face, under the pieces' shadows.
            mesh.receiveShadow = true;
            this.group.add(mesh);
        }
    }

    /** Extra glow on the trim (surges), tinted `color`. */
    setGlow(extra: number, color: THREE.Color): void {
        this.trim.emissiveIntensity = this.baseTrimGlow + extra;
        this.trim.emissive.copy(color);
    }
}
