import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Meridian, PlayerSide, Position } from 'axis-models';
import { darkMetalMaterial, lightMetalMaterial } from './board-kit';
import { cellX, cellZ, TILE_TOP } from './layout';
import { RUNE_GLOW } from './piece-textures';
import type { RuneKit } from './rune-view';
import { Animator, ease } from './tween';

/**
 * v3.5's Crystals: owned pieces that stand on the board until Transmuted.
 *
 * Light grows a calm cluster of hexagonal quartz points in pale gold-ivory on
 * a gold hexagonal socket; Dark a splayed crown of sharp obsidian shards with
 * violet light on an octagonal violet-metal socket. So the sides differ in
 * silhouette as well as color, and both read as taller, rarer things than the
 * flat Runes beside them.
 *
 * Every part is an InstancedMesh per side (body, socket, contact shadow and
 * the pool of light on the tile), rebuilt each frame from at most 16 slots
 * with no allocations. A per-instance `aGlow` drives each Crystal's inner
 * light, which brightens toward its heart and along its facets' edges, so a
 * pulse passing through one can light it up on its own.
 */

const MAX = 16;
const SIDES: readonly PlayerSide[] = ['light', 'dark'];
/** The socket's top; the crystal body is planted a little into it. */
const SOCKET_H = 0.07;
/** Crystals are drawn this much larger than their modelled size: tall enough to read as rarer than Runes. */
const SCALE = 1.35;
const BODY_Y = SOCKET_H - 0.015;
/** Height of the tallest point, for the inner-light gradient and for aiming effects. */
const BODY_TOP: Record<PlayerSide, number> = { light: 0.58 * SCALE, dark: 0.6 * SCALE };
/** Where effects should aim to reach a Crystal: about a third of the way up. */
export const CRYSTAL_CORE_Y = TILE_TOP + 0.3;

interface Slot {
    key: number;
    owner: PlayerSide;
    x: number;
    z: number;
    yaw: number;
    /** 0…1 (overshooting while it grows). */
    grow: number;
    lift: number;
    /** Transient light, decaying in `tick`. */
    flare: number;
    /** Light driven by a running tween. */
    pulse: number;
    /** A tremble, 0…1, driven by a tween. */
    shake: number;
    /** True while a tween owns `grow` and `lift`; snaps leave it alone. */
    animating: boolean;
    /**
     * Bumped by every animation that takes the Crystal over, so one that was
     * cancelled and superseded doesn't reset the pose its successor set.
     */
    anim: number;
    phase: number;
}

interface SideParts {
    body: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    socket: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    contact: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    pool: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    glow: THREE.InstancedBufferAttribute;
    /** All four, for loops. */
    meshes: THREE.InstancedMesh[];
    /** Instances written this frame. */
    count: number;
    /** The square (row * 4 + col) each instance stands on, for picking. */
    keys: Int8Array;
}

// ─── Geometry ───────────────────────────────────────────────────────────────

/** Adds a triangle wound so its normal points along `outward`. */
function tri(out: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, outward: THREE.Vector3): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.dot(outward) < 0) [b, c] = [c, b];
    out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

/**
 * One crystal point: a `sides`-gon prism from below the socket up to `body`,
 * narrowing by `taper`, capped by a pyramid of height `tip`. Flat-shaded.
 */
function point(sides: number, r: number, body: number, tip: number, taper = 0.92, phase = 0): THREE.BufferGeometry {
    const ring = (y: number, rr: number) =>
        Array.from({ length: sides }, (_, i) => {
            const a = phase + (i / sides) * Math.PI * 2;
            return new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
        });
    const bottom = ring(-0.08, r * 0.96);
    const top = ring(body, r * taper);
    const apex = new THREE.Vector3(0, body + tip, 0);
    const pos: number[] = [];
    const outward = new THREE.Vector3();
    for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        outward.addVectors(bottom[i], bottom[j]).setY(0);
        tri(pos, bottom[i], bottom[j], top[j], outward);
        tri(pos, bottom[i], top[j], top[i], outward);
        outward.addVectors(top[i], top[j]).setY(0.2);
        tri(pos, top[i], top[j], apex, outward);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
}

/** Leans `g` by `tilt` toward the angle `toward` (about y) and moves its foot to (x, z). */
function place(g: THREE.BufferGeometry, tilt: number, toward: number, x: number, z: number, yaw = 0): THREE.BufferGeometry {
    const axis = new THREE.Vector3(Math.sin(toward), 0, -Math.cos(toward));
    const m = new THREE.Matrix4()
        .makeTranslation(x, 0, z)
        .multiply(new THREE.Matrix4().makeRotationAxis(axis, tilt))
        .multiply(new THREE.Matrix4().makeRotationY(yaw));
    g.applyMatrix4(m);
    return g;
}

/** Light: an upright cluster of hexagonal quartz points, one tall and three smaller leaning out. */
function lightBody(): THREE.BufferGeometry {
    const parts = [
        place(point(6, 0.115, 0.36, 0.19, 0.94, 0.2), 0.03, 0.5, 0, 0),
        place(point(6, 0.075, 0.2, 0.12, 0.92, 0.5), 0.42, 0.3, 0.1, 0.04),
        place(point(6, 0.064, 0.14, 0.1, 0.92, 0.1), 0.48, 2.5, -0.09, 0.07),
        place(point(6, 0.052, 0.09, 0.08, 0.9, 0.7), 0.5, 4.3, 0.01, -0.1),
    ];
    const merged = mergeGeometries(parts)!;
    parts.forEach(p => p.dispose());
    return merged.scale(SCALE, SCALE, SCALE);
}

/** Dark: a sharp square obsidian spike in a splayed crown of triangular shards. */
function darkBody(): THREE.BufferGeometry {
    const parts = [
        place(point(4, 0.125, 0.22, 0.38, 0.8, Math.PI / 4), 0.06, 1.2, 0, 0),
        place(point(3, 0.08, 0.1, 0.24, 0.75, 0.3), 0.62, 0.4, 0.09, -0.05),
        place(point(3, 0.075, 0.08, 0.22, 0.75, 1.1), 0.66, 2.5, -0.08, -0.06),
        place(point(3, 0.07, 0.07, 0.2, 0.75, 2.0), 0.6, 4.6, 0.0, 0.1),
    ];
    const merged = mergeGeometries(parts)!;
    parts.forEach(p => p.dispose());
    return merged.scale(SCALE, SCALE, SCALE);
}

/** A beveled metal socket: hexagonal for Light, octagonal for Dark. */
function socketGeometry(side: PlayerSide): THREE.BufferGeometry {
    const sides = side === 'light' ? 6 : 8;
    const g = new THREE.CylinderGeometry(0.25, 0.29, SOCKET_H, sides, 1);
    g.translate(0, SOCKET_H / 2, 0);
    return g;
}

// ─── Materials ──────────────────────────────────────────────────────────────

/**
 * The crystal's surface with an inner light: emissive scaled per instance by
 * `aGlow`, strongest near the heart (low in the body) and along facet edges
 * seen at a grazing angle.
 */
function crystalMaterial(side: PlayerSide): THREE.MeshPhysicalMaterial {
    const light = side === 'light';
    // Light: honeyed ivory quartz, lit warmly from within. Dark: near-black obsidian with violet in its heart.
    const material = new THREE.MeshPhysicalMaterial({
        color: light ? '#c8ab70' : '#0c0717',
        emissive: light ? '#ffc064' : '#8a62ff',
        emissiveIntensity: light ? 0.5 : 0.62,
        roughness: light ? 0.1 : 0.05,
        metalness: light ? 0 : 0.3,
        ior: 1.55,
        clearcoat: 1,
        clearcoatRoughness: light ? 0.06 : 0.03,
        flatShading: true,
        ...(light ? {} : { iridescence: 0.3, iridescenceIOR: 1.4, iridescenceThicknessRange: [180, 460] as [number, number] }),
    });
    const top = BODY_TOP[side].toFixed(3);
    const edgeLight = light ? '0.7' : '0.45';
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;\nvarying float vCrystalY;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;\nvCrystalY = position.y;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vCrystalY;')
            .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                {
                    float h = clamp(vCrystalY / ${top}, 0.0, 1.0);
                    float edge = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.0);
                    float heart = (1.0 - h) * (1.0 - h) * (1.0 - h);
                    totalEmissiveRadiance *= vGlow * (0.1 + 2.0 * heart + ${edgeLight} * edge);
                }`
            );
    };
    material.customProgramCacheKey = () => `axis-crystal-${side}`;
    return material;
}

// ─── The view ───────────────────────────────────────────────────────────────

/** The board's Crystals, drawn from `Cell.crystal` and animated by the world. */
export class CrystalView {
    readonly group = new THREE.Group();
    private readonly parts: Record<PlayerSide, SideParts>;
    private readonly slots = new Map<number, Slot>();
    /** Allocation-free iteration in `tick`. */
    private readonly list: Slot[] = [];
    private readonly owned: { dispose(): void }[] = [];
    /** Your Crystals a Transmute could take (they breathe), and the one it would take (it flickers). */
    private highlight: ReadonlySet<number> = new Set();
    private consumed: number | null = null;
    /** Crystals a previewed pulse would pass through (they glow steadily). */
    private conduct: ReadonlySet<number> = new Set();
    /** Counts `appear` calls, so a cancelled intro leaves a newer one alone. */
    private intro = 0;
    private time = 0;
    private readonly m = new THREE.Matrix4();
    private readonly p = new THREE.Vector3();
    private readonly q = new THREE.Quaternion();
    private readonly s = new THREE.Vector3();
    private readonly e = new THREE.Euler();
    private readonly c = new THREE.Color();

    constructor(kit: RuneKit) {
        const build = (side: PlayerSide, geometry: THREE.BufferGeometry): SideParts => {
            const glow = new THREE.InstancedBufferAttribute(new Float32Array(MAX).fill(1), 1);
            glow.setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute('aGlow', glow);
            const bodyMaterial = crystalMaterial(side);
            const body = new THREE.InstancedMesh(geometry, bodyMaterial, MAX);
            body.castShadow = true;
            body.receiveShadow = true;
            const socketGeo = socketGeometry(side);
            const socket = new THREE.InstancedMesh(socketGeo, side === 'light' ? lightMetalMaterial() : darkMetalMaterial(), MAX);
            socket.castShadow = true;
            socket.receiveShadow = true;
            const contact = new THREE.InstancedMesh(kit.decal, kit.contactMaterial, MAX);
            contact.renderOrder = 1;
            const poolMaterial = new THREE.MeshBasicMaterial({
                map: kit.poolTexture,
                color: RUNE_GLOW[side],
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -3,
                polygonOffsetUnits: -3,
            });
            const pool = new THREE.InstancedMesh(kit.decal, poolMaterial, MAX);
            pool.renderOrder = 2;
            pool.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
            pool.instanceColor.setUsage(THREE.DynamicDrawUsage);
            for (const mesh of [body, socket, contact, pool]) {
                mesh.count = 0;
                // Instances move every frame, so a cached bounding sphere would cull them wrongly.
                mesh.frustumCulled = false;
                mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
                this.group.add(mesh);
            }
            this.owned.push(geometry, bodyMaterial, socketGeo, poolMaterial);
            return { body, socket, contact, pool, glow, meshes: [body, socket, contact, pool], count: 0, keys: new Int8Array(MAX) };
        };
        this.parts = { light: build('light', lightBody()), dark: build('dark', darkBody()) };
    }

    // ─── State ──────────────────────────────────────────────────────────────

    /** Makes the Crystals match `board`, at rest. Crystals mid-animation keep their pose. */
    setBoard(board: Meridian.Cell[][] | null): void {
        const keep = new Set<number>();
        for (const row of board ?? []) {
            for (const cell of row) {
                if (!cell.crystal) continue;
                const k = cell.position.row * 4 + cell.position.col;
                keep.add(k);
                const slot = this.slots.get(k);
                if (slot && slot.owner !== cell.crystal) this.remove(k);
                this.add(k, cell.crystal);
            }
        }
        for (const k of [...this.slots.keys()]) if (!keep.has(k)) this.remove(k);
        for (const slot of this.list) if (!slot.animating) this.rest(slot);
    }

    /** Adds a Crystal at rest (or returns the one already there). */
    add(key: number, owner: PlayerSide, grow = 1): Slot {
        const existing = this.slots.get(key);
        if (existing) return existing;
        const slot: Slot = {
            key,
            owner,
            x: cellX(key % 4),
            z: cellZ(Math.floor(key / 4)),
            // Golden-angle turns, so neighboring Crystals never look stamped.
            yaw: (key * 2.39996) % (Math.PI * 2),
            grow,
            lift: 0,
            flare: 0,
            pulse: 0,
            shake: 0,
            animating: false,
            anim: 0,
            phase: key * 1.7,
        };
        this.slots.set(key, slot);
        this.list.push(slot);
        return slot;
    }

    remove(key: number): void {
        const slot = this.slots.get(key);
        if (!slot) return;
        this.slots.delete(key);
        this.list.splice(this.list.indexOf(slot), 1);
    }

    /**
     * The square of the Crystal `raycaster` hits first, if any. Crystals stand
     * tall over the squares behind them, so a pointer on one means its square.
     */
    pick(raycaster: THREE.Raycaster): Position | null {
        let best: { distance: number; key: number } | null = null;
        for (const side of SIDES) {
            const parts = this.parts[side];
            if (!parts.body.count) continue;
            // Instances move and come and go, so the cached bounds would be stale.
            parts.body.computeBoundingSphere();
            for (const hit of raycaster.intersectObject(parts.body, false)) {
                if (hit.instanceId === undefined || hit.instanceId >= parts.body.count) continue;
                if (!best || hit.distance < best.distance) best = { distance: hit.distance, key: parts.keys[hit.instanceId] };
                break;
            }
        }
        return best ? { row: Math.floor(best.key / 4), col: best.key % 4 } : null;
    }

    /** The squares (row * 4 + col) holding `side`'s Crystals. */
    keysOf(side: PlayerSide): number[] {
        return this.list.filter(s => s.owner === side).map(s => s.key);
    }

    /** A burst of the Crystal's own light (a pulse passing through it, a hit, the win). */
    energize(key: number, amount = 1.6): void {
        const slot = this.slots.get(key);
        if (slot) slot.flare = Math.max(slot.flare, amount);
    }

    /** Every Crystal of `side` flares at once. */
    celebrate(side: PlayerSide, amount = 2.4): void {
        for (const slot of this.list) if (slot.owner === side) slot.flare = Math.max(slot.flare, amount);
    }

    /** `highlight`: Crystals a Transmute could take; `consumed`: the one the hovered move takes. */
    setTransmute(highlight: ReadonlySet<number>, consumed: number | null): void {
        this.highlight = highlight;
        this.consumed = consumed;
    }

    /** Crystals the hovered move's pulse would pass through. */
    setConduct(keys: ReadonlySet<number>): void {
        this.conduct = keys;
    }

    // ─── Animation ──────────────────────────────────────────────────────────

    /**
     * Hides every Crystal at once, then after `delay` raises them one by one
     * (a new game's starting Crystals). `onEach` fires as each begins to grow.
     */
    async appear(animator: Animator, reducedMotion: boolean, delay: number, onEach?: (key: number, owner: PlayerSide) => void): Promise<void> {
        // A newer intro (a new game started during this one) owns the Crystals from then on.
        const intro = ++this.intro;
        const slots = [...this.list];
        for (const slot of slots) {
            slot.anim++;
            slot.grow = 0;
            slot.animating = true;
        }
        const waited = await animator.wait(delay);
        for (const slot of slots) {
            if (!waited || intro !== this.intro) break;
            if (!this.slots.has(slot.key)) continue;
            onEach?.(slot.key, slot.owner);
            const done = await this.grow(slot.key, animator, reducedMotion);
            if (!done) break;
        }
        if (intro === this.intro) for (const slot of slots) this.rest(slot);
    }

    /**
     * Grows the Crystal on `key` out of the tile: it shoots up past its size,
     * flaring, and settles. Resolves false if cancelled (it is left at rest).
     */
    async grow(key: number, animator: Animator, reducedMotion: boolean): Promise<boolean> {
        const slot = this.slots.get(key);
        if (!slot) return false;
        const token = ++slot.anim;
        slot.animating = true;
        slot.flare = 2.6;
        const done = await animator.tween(
            reducedMotion ? 0.25 : 0.5,
            (k, t) => {
                slot.grow = reducedMotion ? t : k;
                slot.lift = reducedMotion ? 0 : -0.12 * (1 - Math.min(1, t * 1.6));
            },
            reducedMotion ? ease.linear : ease.outBack
        );
        if (slot.anim === token) this.rest(slot);
        return done;
    }

    /**
     * Transmutation: the Crystal trembles as its light swells, then comes
     * apart, rising and shrinking into light. It is gone afterwards.
     * `onBreak` fires at the moment it breaks.
     */
    async dissolve(key: number, animator: Animator, reducedMotion: boolean, onBreak?: () => void): Promise<boolean> {
        const slot = this.slots.get(key);
        if (!slot) return false;
        const token = ++slot.anim;
        slot.animating = true;
        const gathered = await animator.tween(
            0.42,
            (_k, t) => {
                slot.pulse = 3 * t * t;
                slot.shake = reducedMotion ? 0 : t;
                slot.lift = reducedMotion ? 0 : 0.05 * t;
            },
            ease.linear
        );
        if (!gathered) {
            if (slot.anim === token) this.rest(slot);
            return false;
        }
        slot.shake = 0;
        onBreak?.();
        const broke = await animator.tween(
            0.34,
            (k, t) => {
                slot.grow = 1 - k;
                slot.lift = reducedMotion ? 0 : 0.05 + 0.3 * k;
                slot.pulse = 3 * (1 - t);
            },
            ease.inCubic
        );
        // Cancelled (an undo, a new game): the position that follows decides whether it stays.
        if (broke) this.remove(key);
        else if (slot.anim === token) this.rest(slot);
        return broke;
    }

    private rest(slot: Slot): void {
        slot.animating = false;
        slot.grow = 1;
        slot.lift = 0;
        slot.shake = 0;
        slot.pulse = 0;
    }

    // ─── Frame ──────────────────────────────────────────────────────────────

    tick(dt: number, reducedMotion: boolean): void {
        if (!reducedMotion) this.time += dt;
        const t = this.time;
        for (const side of SIDES) this.parts[side].count = 0;
        for (const slot of this.list) {
            slot.flare = Math.max(0, slot.flare - dt * 2.6);
            const parts = this.parts[slot.owner];
            const i = parts.count++;
            if (i < MAX) parts.keys[i] = slot.key;
            if (i >= MAX) continue;

            // Light: a slow breath at rest, plus whatever is happening to it.
            const breathe = reducedMotion ? 1 : 1 + 0.08 * Math.sin(t * 1.3 + slot.phase);
            let glow = breathe + slot.flare + slot.pulse;
            if (this.conduct.has(slot.key)) glow += 0.55 + (reducedMotion ? 0 : 0.15 * Math.sin(t * 5 + slot.phase));
            if (this.highlight.has(slot.key)) glow += 0.5 + (reducedMotion ? 0.3 : 0.5 * (0.5 + 0.5 * Math.sin(t * 3.2)));
            if (this.consumed === slot.key) glow += reducedMotion ? 1.2 : 1 + 0.8 * Math.abs(Math.sin(t * 9));
            parts.glow.setX(i, glow);

            const g = Math.max(0.0001, slot.grow);
            const tremble = slot.shake * 0.05;
            this.e.set(tremble * Math.sin(t * 61 + slot.phase), slot.yaw, tremble * Math.cos(t * 53 + slot.phase));
            this.q.setFromEuler(this.e);
            const y = TILE_TOP + slot.lift;
            this.p.set(slot.x, y + BODY_Y * g, slot.z);
            this.s.setScalar(g);
            parts.body.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
            this.p.set(slot.x, y, slot.z);
            this.s.set(Math.min(1, g * 1.4), Math.min(1, g * 1.4), Math.min(1, g * 1.4));
            this.e.set(0, slot.yaw, 0);
            this.q.setFromEuler(this.e);
            parts.socket.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));

            // Decals on the tile: a soft contact shadow and a pool of the Crystal's light.
            this.q.identity();
            this.p.set(slot.x, TILE_TOP + 0.004, slot.z);
            this.s.set(0.62 * g, 1, 0.62 * g);
            parts.contact.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
            this.p.y = TILE_TOP + 0.005;
            this.s.set(1.25, 1, 1.25);
            parts.pool.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
            parts.pool.setColorAt(i, this.c.setScalar(Math.min(1.2, 0.2 * g * glow)));
        }
        for (const side of SIDES) {
            const parts = this.parts[side];
            const n = Math.min(MAX, parts.count);
            for (const mesh of parts.meshes) {
                mesh.count = n;
                mesh.instanceMatrix.needsUpdate = true;
            }
            parts.glow.needsUpdate = true;
            if (parts.pool.instanceColor) parts.pool.instanceColor.needsUpdate = true;
        }
    }

    dispose(): void {
        for (const side of SIDES) {
            const parts = this.parts[side];
            for (const mesh of parts.meshes) mesh.dispose();
        }
        this.owned.forEach(o => o.dispose());
    }
}
