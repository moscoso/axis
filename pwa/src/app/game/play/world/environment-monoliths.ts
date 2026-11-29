import * as THREE from 'three';
import { rockGeometry } from './environment-geometry';
import { rng } from './environment-noise';
import { EnvContext } from './environment-shared';

// ─── Monoliths ─────────────────────────────────────────────────────────────

/** A monolith shape: its front outline (x, y from the base) and thickness. */
export interface MonolithVariant {
    outline: [number, number][];
    depth: number;
    /** A faint golden seam down the front face, between these heights (from the base). */
    inlay?: [number, number];
}

/** Tall, narrow slabs with angled tops; all start at y = 0. */
export const MONOLITH_VARIANTS: MonolithVariant[] = [
    // A single slanted top.
    { outline: [[-1, 0], [1, 0], [1, 24.4], [-1, 26]], depth: 1.2, inlay: [8, 23.2] },
    // An off-centre peak.
    { outline: [[-0.7, 0], [0.7, 0], [0.7, 17.8], [0.15, 20], [-0.7, 19]], depth: 0.9 },
    // A broad slab with a stepped notch.
    { outline: [[-1.5, 0], [1.5, 0], [1.5, 30], [0.2, 28.7], [0.2, 28.1], [-1.5, 26.6]], depth: 1.5, inlay: [12, 26.8] },
    // A short shard.
    { outline: [[-0.5, 0], [0.5, 0], [0.5, 14], [-0.5, 13.2]], depth: 0.7 },
];

/** Where one monolith stands: the height of its highest point, its variant and pose. */
export interface MonolithSlot {
    x: number;
    z: number;
    top: number;
    variant: number;
    scale: number;
    yaw: number;
    /** Lean in radians (about z). */
    lean?: number;
}

/** Flanking the board left and right at varied depths, never directly behind it. */
export const MONOLITH_SLOTS: MonolithSlot[] = [
    // Left: near, mid, far.
    { x: -11.8, z: -5.5, top: -4.4, variant: 0, scale: 0.75, yaw: 0.25, lean: 0.03 },
    { x: -12.4, z: 1.2, top: -6.2, variant: 3, scale: 1, yaw: 0.45 },
    { x: -20, z: -11.6, top: -8.3, variant: 0, scale: 1.25, yaw: -0.2, lean: -0.02 },
    { x: -17, z: -18, top: -10.7, variant: 1, scale: 1.1, yaw: 0.35 },
    { x: -14.8, z: -31, top: -19.5, variant: 2, scale: 1.2, yaw: -0.15, lean: 0.025 },
    { x: -11.5, z: -44, top: -27.4, variant: 1, scale: 1.4, yaw: 0.2 },
    { x: -26, z: -36, top: -21, variant: 0, scale: 1.5, yaw: -0.35, lean: -0.03 },
    // Right.
    { x: 14.8, z: -4.7, top: -4.8, variant: 1, scale: 0.8, yaw: -0.3, lean: -0.03 },
    { x: 14, z: 1.8, top: -5.6, variant: 3, scale: 1.1, yaw: -0.45 },
    { x: 23.6, z: -11.8, top: -10.2, variant: 3, scale: 1.7, yaw: 0.4 },
    { x: 20, z: -19, top: -12.4, variant: 2, scale: 1.1, yaw: 0.2, lean: 0.02 },
    { x: 17.8, z: -32.8, top: -20.3, variant: 0, scale: 1.3, yaw: -0.1 },
    { x: 14.7, z: -47, top: -29.8, variant: 2, scale: 1.5, yaw: 0.15, lean: 0.03 },
    { x: 29, z: -34, top: -22, variant: 1, scale: 1.6, yaw: 0.3 },
];

function variantGeometry(v: MonolithVariant): THREE.BufferGeometry {
    const shape = new THREE.Shape(v.outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: v.depth,
        bevelEnabled: true,
        bevelThickness: 0.09,
        bevelSize: 0.09,
        bevelSegments: 2,
        curveSegments: 1,
    });
    geo.translate(0, 0, -v.depth / 2);
    return geo;
}

/** Layer 2: floating obsidian monoliths, drifting and turning very slowly. */
export class Monoliths {
    readonly group = new THREE.Group();
    private readonly meshes: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>[] = [];
    private readonly entries: { meshes: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>[]; index: number; slot: MonolithSlot; base: THREE.Vector3; phase: number; period: number }[] = [];
    /** The golden seams' material: brightens a little with the monument. */
    readonly inlay: THREE.MeshBasicMaterial;
    private readonly m = new THREE.Matrix4();
    private readonly q = new THREE.Quaternion();
    private readonly e = new THREE.Euler();
    private readonly p = new THREE.Vector3();
    private readonly s = new THREE.Vector3();

    constructor(ctx: EnvContext, variants = MONOLITH_VARIANTS, slots = MONOLITH_SLOTS) {
        const random = rng(77);
        this.inlay = ctx.track(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb04a').multiplyScalar(0.55) }));
        variants.forEach((v, vi) => {
            const mine = slots.filter(s => s.variant === vi);
            if (!mine.length) return;
            const height = Math.max(...v.outline.map(([, y]) => y));
            const meshes: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>[] = [new THREE.InstancedMesh(ctx.track(variantGeometry(v)), ctx.obsidian, mine.length)];
            if (v.inlay) {
                const [from, to] = v.inlay;
                const seam = new THREE.BoxGeometry(0.07, to - from, 0.02);
                seam.translate(0, (from + to) / 2, v.depth / 2 + 0.095);
                meshes.push(new THREE.InstancedMesh(ctx.track(seam), this.inlay, mine.length));
            }
            mine.forEach((slot, index) => {
                const base = new THREE.Vector3(slot.x, slot.top - height * slot.scale, slot.z);
                this.entries.push({ meshes, index, slot, base, phase: random() * Math.PI * 2, period: 26 + random() * 22 });
            });
            this.meshes.push(...meshes);
            this.group.add(...meshes);
        });
        this.update(0);
        for (const mesh of this.meshes) mesh.computeBoundingSphere();
    }

    /** Sets every monolith's pose for ambient time `t`. */
    update(t: number): void {
        for (const en of this.entries) {
            const w = (t / en.period) * Math.PI * 2 + en.phase;
            this.p.copy(en.base).setY(en.base.y + Math.sin(w) * 0.28);
            this.e.set(Math.sin(w * 0.7) * 0.006, en.slot.yaw + Math.sin(w * 0.5 + 1) * 0.05, (en.slot.lean ?? 0) + Math.cos(w * 0.6) * 0.006);
            this.q.setFromEuler(this.e);
            this.s.setScalar(en.slot.scale);
            this.m.compose(this.p, this.q, this.s);
            for (const mesh of en.meshes) mesh.setMatrixAt(en.index, this.m);
        }
        for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
    }
}

// ─── Debris ────────────────────────────────────────────────────────────────

export interface DebrisOptions {
    count: number;
    /** Ring of space around the platform centre they orbit in. */
    inner: number;
    outer: number;
    bottom: number;
    top: number;
    /** Keep this x half-width clear behind the board (the monument's sightline). */
    corridor: number;
    seed: number;
}

export const DEBRIS_DEFAULTS: DebrisOptions = { count: 72, inner: 8.5, outer: 30, bottom: -15, top: -1.2, corridor: 5.5, seed: 314 };

/** Shards of obsidian drifting round the platform in a slow belt, tumbling. */
export class Debris {
    readonly mesh: THREE.InstancedMesh;
    private readonly data: Float32Array;
    private readonly count: number;
    private readonly centre: THREE.Vector2;
    private readonly m = new THREE.Matrix4();
    private readonly q = new THREE.Quaternion();
    private readonly axis = new THREE.Vector3();
    private readonly p = new THREE.Vector3();
    private readonly s = new THREE.Vector3();
    private static readonly STRIDE = 12;

    constructor(ctx: EnvContext, o: DebrisOptions, centre: THREE.Vector2) {
        const random = rng(o.seed);
        this.centre = centre.clone();
        this.count = o.count;
        this.mesh = new THREE.InstancedMesh(ctx.track(rockGeometry(random, 0, 0.55)), ctx.obsidian, o.count);
        this.data = new Float32Array(o.count * Debris.STRIDE);
        for (let i = 0; i < o.count; i++) {
            let angle = 0;
            let radius = 0;
            for (let tries = 0; tries < 20; tries++) {
                angle = random() * Math.PI * 2;
                radius = o.inner + Math.pow(random(), 0.8) * (o.outer - o.inner);
                const x = Math.cos(angle) * radius;
                const z = Math.sin(angle) * radius;
                // Keep the sightline to the monument clear.
                if (!(Math.abs(x) < o.corridor && z < -7)) break;
            }
            const far = (radius - o.inner) / (o.outer - o.inner);
            const size = random() < 0.1 ? 0.45 + random() * 0.45 + far * 0.4 : 0.07 + random() * 0.26 + far * 0.2;
            const y = o.top - Math.pow(random(), 0.7) * (o.top - o.bottom) * (0.4 + far * 0.6);
            const ax = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
            const d = this.data;
            const k = i * Debris.STRIDE;
            d[k] = angle;
            d[k + 1] = radius;
            d[k + 2] = y;
            d[k + 3] = size;
            d[k + 4] = (0.004 + random() * 0.008) * (radius < 14 ? 1.3 : 1);
            d[k + 5] = random() * Math.PI * 2;
            d[k + 6] = 0.03 + random() * 0.12;
            d[k + 7] = ax.x;
            d[k + 8] = ax.y;
            d[k + 9] = ax.z;
            d[k + 10] = random() * Math.PI * 2;
            d[k + 11] = 0.6 + random() * 0.8;
        }
        this.update(0);
        this.mesh.computeBoundingSphere();
        // The belt moves, so its bounds would go stale: just always draw it.
        this.mesh.frustumCulled = false;
    }

    update(t: number): void {
        const d = this.data;
        for (let i = 0; i < this.count; i++) {
            const k = i * Debris.STRIDE;
            const a = d[k] + d[k + 4] * t;
            const bob = Math.sin(t * 0.21 + d[k + 5]) * 0.25;
            this.p.set(this.centre.x + Math.cos(a) * d[k + 1], d[k + 2] + bob, this.centre.y + Math.sin(a) * d[k + 1]);
            this.axis.set(d[k + 7], d[k + 8], d[k + 9]);
            this.q.setFromAxisAngle(this.axis, d[k + 10] + d[k + 6] * t);
            this.s.set(d[k + 3], d[k + 3] * d[k + 11], d[k + 3] * 0.9);
            this.m.compose(this.p, this.q, this.s);
            this.mesh.setMatrixAt(i, this.m);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
    }

    setQuality(level: number): void {
        this.mesh.count = Math.round(this.count * (level >= 2 ? 1 : level === 1 ? 0.6 : 0.3));
    }
}
