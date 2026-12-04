import * as THREE from 'three';
import { cellKey } from '../../moves';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Axis, PlayerSide, Position } from 'axis-models';
import { CELL, cellX, cellZ, TILE_TOP } from './layout';
import { RUNE_GLOW } from './piece-textures';
import type { RuneKit } from './rune-view';
import { Animator, ease } from './tween';

/**
 * The Atoms: owned pieces that stay on the board until Hacked or Warped.
 *
 * Each is an atom floating over a metal ring set into its tile: a glowing
 * nucleus (a cluster of particles) inside three elliptical orbits, their
 * planes leaning the same way at thirds of a turn round the vertical, like
 * the classic atom symbol, so between them they reach out every way. An
 * electron glides round each orbit, lighting the ring behind it like a comet's
 * tail. The atom turns slowly (the sides opposite ways) and bobs. Light's is
 * gold, Dark's violet.
 *
 * Every part is an InstancedMesh per side (nucleus, orbits, electrons, ring,
 * contact shadow, pool of light, and an invisible sphere for picking),
 * rebuilt each frame from at most 16 slots with no allocations. Per-instance
 * attributes drive each atom's light (`aGlow` on the nucleus, `aOrbit` on the
 * orbits: light, electron position, break-up and a seed), so a wave passing
 * through one can light it up on its own.
 */

const MAX = 16;
const ORBITS = 3;
const SIDES: readonly PlayerSide[] = ['light', 'dark'];

/** The atom's proportions. */
const ATOM = {
    /** Semi-axes of each orbit: along its long axis (level) and across it. */
    a: 0.37,
    b: 0.24,
    /** Each orbit's plane leans this far (radians) from level, about its long axis. */
    lean: 1.1,
    /** Thickness (radius) of an orbit's ring. */
    tube: 0.012,
    /** How far the nucleus' particles sit from its centre, and their radius. */
    cluster: 0.064,
    particle: 0.052,
    electron: 0.03,
    /** Radius of the invisible sphere that catches the pointer. */
    pick: 0.42,
};
/** Height of the nucleus above the tile, at rest. */
const HOVER = 0.52;
/** Where effects should aim to reach a Atom: its heart (the nucleus). */
export const ATOM_CORE_Y = TILE_TOP + HOVER;
/** The atom's turn about the vertical (radians per second); the sides turn opposite ways. */
const SPIN: Record<PlayerSide, number> = { light: 0.32, dark: -0.28 };
/** Electron laps per second; the three keep pace, a third of a lap apart. */
const ORBIT_RATE = 0.42;
/** The atom's axis leans this little (radians) and slowly circles, so it sways as it turns. */
const TILT = 0.06;
const PRECESS = 0.4;
const BOB = 0.025;
/** Light of each part at rest (emissive intensity, or the electrons' brightness). */
const NUCLEUS_LIGHT: Record<PlayerSide, number> = { light: 1.25, dark: 1.4 };
const ORBIT_LIGHT: Record<PlayerSide, number> = { light: 0.8, dark: 1.0 };
const ELECTRON_LIGHT: Record<PlayerSide, number> = { light: 2.0, dark: 2.4 };
const ELECTRON_COLOR: Record<PlayerSide, string> = { light: '#e2e7f0', dark: '#b9a2ff' };
/** Above this, light (flares, waves) rises at under half the rate in the atom's own parts. */
const KNEE = 1.6;

/** Each orbit's turn in the atom's frame: leaned about its long axis, then a third of a turn round from the last. */
const ORBIT_TURN: THREE.Quaternion[] = Array.from({ length: ORBITS }, (_, k) =>
    new THREE.Quaternion()
        .setFromAxisAngle(new THREE.Vector3(0, 1, 0), (k * Math.PI * 2) / ORBITS)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ATOM.lean))
);
/** Each orbit's ellipse in the atom's frame: a point at angle φ is U cos φ + V sin φ. */
const ORBIT_U = ORBIT_TURN.map(q => new THREE.Vector3(ATOM.a, 0, 0).applyQuaternion(q));
const ORBIT_V = ORBIT_TURN.map(q => new THREE.Vector3(0, 0, ATOM.b).applyQuaternion(q));

interface Slot {
    key: number;
    owner: PlayerSide;
    x: number;
    z: number;
    yaw: number;
    /** 0…1 (overshooting while it grows). */
    grow: number;
    /** 0…1 as it comes apart (a Nuke), driven by a tween. */
    burst: number;
    /** Offset from the hover height, driven by tweens. */
    lift: number;
    /** The atom's turn about the vertical, accumulated in `tick`. */
    spin: number;
    /** Electron laps, accumulated in `tick`. */
    orbit: number;
    /** Extra speed (turn and electrons), driven by tweens or decaying in `tick`. */
    whirl: number;
    /** Transient light, decaying in `tick`. */
    flare: number;
    /** Light driven by a running tween. */
    wave: number;
    /** A tremble, 0…1, driven by a tween. */
    shake: number;
    /** True while a tween owns `grow`, `burst` and `lift`; snaps leave it alone. */
    animating: boolean;
    /**
     * Bumped by every animation that takes the Atom over, so one that was
     * cancelled and superseded doesn't reset the pose its successor set.
     */
    anim: number;
    phase: number;
}

interface SideParts {
    nucleus: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    orbits: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    electrons: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    /** The broken circle round its cell, as under a Spar. */
    halo: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    contact: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    pool: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    /** Invisible: what the pointer hits. */
    proxy: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    /** Per atom: the nucleus' light. */
    glow: THREE.InstancedBufferAttribute;
    /** Per orbit: light, electron position (laps, 0…1), break-up (0…1), seed. */
    orbitData: THREE.InstancedBufferAttribute;
    /** Meshes with one instance per atom, and with one per orbit. */
    perAtom: THREE.InstancedMesh[];
    perOrbit: THREE.InstancedMesh[];
    /** Instances written this frame. */
    count: number;
    /** The square (`cellKey`) each instance stands on, for picking. */
    keys: Int8Array;
}

// ─── Geometry ───────────────────────────────────────────────────────────────

/**
 * The nucleus: twelve particles packed round a centre (on an icosahedron's
 * corners), overlapping into one bumpy cluster. `aFacet` shades them
 * alternately bright and dim, as protons and neutrons.
 */
function nucleusGeometry(): THREE.BufferGeometry {
    const corners = new THREE.IcosahedronGeometry(ATOM.cluster, 0);
    const at = corners.getAttribute('position');
    const seen: THREE.Vector3[] = [];
    for (let i = 0; i < at.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(at, i);
        if (!seen.some(s => s.distanceToSquared(v) < 1e-8)) seen.push(v);
    }
    corners.dispose();
    const parts = seen.map(v => new THREE.SphereGeometry(ATOM.particle, 12, 8).translate(v.x, v.y, v.z));
    const geometry = mergeGeometries(parts)!;
    parts.forEach(p => p.dispose());
    const per = geometry.getAttribute('position').count / seen.length;
    const shade = new Float32Array(per * seen.length);
    for (let i = 0; i < seen.length; i++) shade.fill(i % 2 ? 0.35 : 1, i * per, (i + 1) * per);
    geometry.setAttribute('aFacet', new THREE.BufferAttribute(shade, 1));
    return geometry;
}

/**
 * One orbit: a thin tube round an ellipse in the xz plane (`a` along x, `b`
 * along z). `aArc` runs 0…1 round it, in step with the angle φ of the point
 * (a cos φ, 0, b sin φ), so an electron at a lap's fraction p sits at arc p.
 */
function orbitGeometry(segments = 112, sides = 6): THREE.BufferGeometry {
    const { a, b, tube } = ATOM;
    const pos: number[] = [];
    const nor: number[] = [];
    const arc: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= segments; i++) {
        const phi = (i / segments) * Math.PI * 2;
        const cx = a * Math.cos(phi);
        const cz = b * Math.sin(phi);
        // The tangent, and the in-plane normal pointing out of the ellipse.
        let tx = -a * Math.sin(phi);
        let tz = b * Math.cos(phi);
        const len = Math.hypot(tx, tz);
        tx /= len;
        tz /= len;
        const nx = tz;
        const nz = -tx;
        for (let j = 0; j <= sides; j++) {
            const theta = (j / sides) * Math.PI * 2;
            const c = Math.cos(theta);
            const s = Math.sin(theta);
            pos.push(cx + nx * c * tube, s * tube, cz + nz * c * tube);
            nor.push(nx * c, s, nz * c);
            arc.push(i / segments);
        }
    }
    for (let i = 0; i < segments; i++) {
        for (let j = 0; j < sides; j++) {
            const p = i * (sides + 1) + j;
            const q = (i + 1) * (sides + 1) + j;
            index.push(p, p + 1, q, q, p + 1, q + 1);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geometry.setAttribute('aArc', new THREE.Float32BufferAttribute(arc, 1));
    geometry.setIndex(index);
    return geometry;
}

// ─── Materials ──────────────────────────────────────────────────────────────

const glsl = (n: number) => n.toFixed(4);

/**
 * The nucleus: polished particles, alternately bright and dim, with an inner
 * light scaled per instance by `aGlow`, strongest along edges seen edge-on.
 */
function nucleusMaterial(side: PlayerSide): THREE.MeshPhysicalMaterial {
    const light = side === 'light';
    const material = new THREE.MeshPhysicalMaterial({
        color: light ? '#9ba2ae' : '#4f2bc4',
        emissive: RUNE_GLOW[side],
        emissiveIntensity: NUCLEUS_LIGHT[side],
        // Reflections held back (and no clearcoat): the room's light panels mirrored at full strength blow out.
        roughness: light ? 0.3 : 0.18,
        metalness: light ? 0.4 : 0.25,
        iridescence: light ? 0.1 : 0.4,
        iridescenceIOR: 1.5,
        iridescenceThicknessMinimum: 160,
        iridescenceThicknessMaximum: 480,
        envMapIntensity: light ? 0.3 : 0.45,
    });
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float aGlow;\nattribute float aFacet;\nvarying float vGlow;\nvarying float vFacet;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;\nvFacet = aFacet;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vFacet;')
            .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.55, 1.2, vFacet);')
            .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                {
                    float rim = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.0);
                    totalEmissiveRadiance *= vGlow * (0.55 + 0.7 * rim) * mix(0.45, 1.25, vFacet);
                }`
            );
    };
    material.customProgramCacheKey = () => `axis-atom-nucleus-${side}`;
    return material;
}

/**
 * An orbit: polished side metal with a faint inner light that blazes just
 * behind its electron and fades along the ring (a comet's tail). `aOrbit`
 * carries, per instance: light, the electron's place (0…1 round the ring),
 * break-up (0 whole … 1 gone: the ring falls apart into fragments) and a seed.
 */
function orbitMaterial(side: PlayerSide): THREE.MeshStandardMaterial {
    const light = side === 'light';
    const material = new THREE.MeshStandardMaterial({
        color: light ? '#8d949f' : '#6a5ab8',
        metalness: 1,
        roughness: 0.3,
        emissive: RUNE_GLOW[side],
        emissiveIntensity: ORBIT_LIGHT[side],
        envMapIntensity: light ? 0.35 : 0.5,
    });
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float aArc;\nattribute vec4 aOrbit;\nvarying float vArc;\nvarying vec4 vOrbit;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvArc = aArc;\nvOrbit = aOrbit;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vArc;\nvarying vec4 vOrbit;')
            .replace(
                '#include <clipping_planes_fragment>',
                `#include <clipping_planes_fragment>
                if (vOrbit.z > 0.0) {
                    float piece = floor(vArc * 40.0);
                    if (fract(sin(piece * 12.9898 + vOrbit.w * 78.233) * 43758.5453) < vOrbit.z) discard;
                }`
            )
            .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                {
                    float behind = fract(vOrbit.y - vArc);
                    float tail = exp(-behind * 6.0);
                    totalEmissiveRadiance *= vOrbit.x * (${glsl(0.25)} + ${glsl(2.6)} * tail + vOrbit.z);
                }`
            );
    };
    material.customProgramCacheKey = () => `axis-atom-orbit-${side}`;
    return material;
}

// ─── The view ───────────────────────────────────────────────────────────────

/** The board's Atoms, from each `Cell.piece` of tier `atom`, animated by the world. */
export class AtomView {
    readonly group = new THREE.Group();
    private readonly parts: Record<PlayerSide, SideParts>;
    private readonly slots = new Map<number, Slot>();
    /** Allocation-free iteration in `tick`. */
    private readonly list: Slot[] = [];
    private readonly owned: { dispose(): void }[] = [];
    /** Your Atoms a Nuke could take (they breathe), and the one it would take (it flickers). */
    private highlight: ReadonlySet<number> = new Set();
    private consumed: number | null = null;
    /** Atoms a previewed wave would pass through (they glow steadily). */
    private conduct: ReadonlySet<number> = new Set();
    /** Counts `appear` calls, so a cancelled intro leaves a newer one alone. */
    private intro = 0;
    private time = 0;
    private readonly m = new THREE.Matrix4();
    private readonly p = new THREE.Vector3();
    private readonly center = new THREE.Vector3();
    private readonly e = new THREE.Vector3();
    private readonly q = new THREE.Quaternion();
    private readonly qAtom = new THREE.Quaternion();
    private readonly qTilt = new THREE.Quaternion();
    private readonly qSpin = new THREE.Quaternion();
    private readonly s = new THREE.Vector3();
    private readonly axis = new THREE.Vector3();
    private readonly c = new THREE.Color();
    private readonly electronColor: Record<PlayerSide, THREE.Color> = {
        light: new THREE.Color(ELECTRON_COLOR.light),
        dark: new THREE.Color(ELECTRON_COLOR.dark),
    };
    private static readonly UP = new THREE.Vector3(0, 1, 0);
    private static readonly X = new THREE.Vector3(1, 0, 0);

    constructor(private readonly kit: RuneKit) {
        const nucleusGeo = nucleusGeometry();
        const electronGeo = new THREE.SphereGeometry(ATOM.electron, 10, 8);
        const proxyGeo = new THREE.IcosahedronGeometry(ATOM.pick, 1);
        const proxyMaterial = new THREE.MeshBasicMaterial({ visible: false });
        this.owned.push(nucleusGeo, electronGeo, proxyGeo, proxyMaterial);
        const build = (side: PlayerSide): SideParts => {
            // Each side's geometries carry that side's per-instance attributes.
            const coreGeo = nucleusGeo.clone();
            const glow = new THREE.InstancedBufferAttribute(new Float32Array(MAX).fill(1), 1);
            glow.setUsage(THREE.DynamicDrawUsage);
            coreGeo.setAttribute('aGlow', glow);
            const coreMaterial = nucleusMaterial(side);
            const nucleus = new THREE.InstancedMesh(coreGeo, coreMaterial, MAX);
            nucleus.castShadow = true;

            const ringGeo = orbitGeometry();
            const orbitData = new THREE.InstancedBufferAttribute(new Float32Array(MAX * ORBITS * 4), 4);
            orbitData.setUsage(THREE.DynamicDrawUsage);
            ringGeo.setAttribute('aOrbit', orbitData);
            const ringMaterial = orbitMaterial(side);
            const orbits = new THREE.InstancedMesh(ringGeo, ringMaterial, MAX * ORBITS);
            orbits.castShadow = true;

            const electronMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff' });
            const electrons = new THREE.InstancedMesh(electronGeo, electronMaterial, MAX * ORBITS);
            electrons.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * ORBITS * 3), 3);
            electrons.instanceColor.setUsage(THREE.DynamicDrawUsage);

            const contact = new THREE.InstancedMesh(this.kit.decal, this.kit.contactMaterial, MAX);
            contact.renderOrder = 1;
            const poolMaterial = new THREE.MeshBasicMaterial({
                map: this.kit.poolTexture,
                color: RUNE_GLOW[side],
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -3,
                polygonOffsetUnits: -3,
            });
            const pool = new THREE.InstancedMesh(this.kit.decal, poolMaterial, MAX);
            pool.renderOrder = 2;
            pool.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
            pool.instanceColor.setUsage(THREE.DynamicDrawUsage);
            const haloMaterial = new THREE.MeshBasicMaterial({
                map: this.kit.haloTexture,
                color: RUNE_GLOW[side],
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -4,
                polygonOffsetUnits: -4,
            });
            const halo = new THREE.InstancedMesh(this.kit.decal, haloMaterial, MAX);
            halo.renderOrder = 3;
            halo.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
            halo.instanceColor.setUsage(THREE.DynamicDrawUsage);
            const proxy = new THREE.InstancedMesh(proxyGeo, proxyMaterial, MAX);
            // Never drawn; the raycaster still finds it.
            proxy.visible = false;

            const perAtom: THREE.InstancedMesh[] = [nucleus, contact, pool, halo, proxy];
            const perOrbit: THREE.InstancedMesh[] = [orbits, electrons];
            for (const mesh of [...perAtom, ...perOrbit]) {
                mesh.count = 0;
                // Instances move every frame, so a cached bounding sphere would cull them wrongly.
                mesh.frustumCulled = false;
                mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
                this.group.add(mesh);
            }
            this.owned.push(coreGeo, coreMaterial, ringGeo, ringMaterial, electronMaterial, poolMaterial, haloMaterial);
            return { nucleus, orbits, electrons, halo, contact, pool, proxy, glow, orbitData, perAtom, perOrbit, count: 0, keys: new Int8Array(MAX) };
        };
        this.parts = { light: build('light'), dark: build('dark') };
    }

    /**
     * Gives the atoms (and, through the shared kit, the Spars) their own
     * reflections of `environment` (the scene's is dimmed for everything
     * else), which is most of what makes them shine.
     */
    setEnvironment(environment: THREE.Texture | null): void {
        for (const side of SIDES) {
            for (const material of [this.parts[side].nucleus.material, this.parts[side].orbits.material]) {
                material.envMap = environment;
                material.needsUpdate = true;
            }
        }
        this.kit.setEnvironment(environment);
    }

    /**
     * Draws this view's Atoms see-through, as a preview's ghost (a Seed that
     * would make an Atom): its own materials at `opacity`, casting no shadow,
     * and without the contact shade (whose material the kit shares).
     */
    ghostly(opacity = 0.75): void {
        for (const side of SIDES) {
            const parts = this.parts[side];
            for (const mesh of [parts.nucleus, parts.orbits, parts.electrons, parts.pool, parts.halo]) {
                mesh.castShadow = false;
                const material = mesh.material as THREE.Material;
                material.transparent = true;
                material.opacity *= opacity;
                material.depthWrite = false;
                material.needsUpdate = true;
            }
            parts.contact.visible = false;
        }
    }

    // ─── State ──────────────────────────────────────────────────────────────

    /** Makes the Atoms match `board`, at rest. Atoms mid-animation keep their pose. */
    setBoard(board: Axis.Cell[][] | null): void {
        const keep = new Set<number>();
        for (const row of board ?? []) {
            for (const cell of row) {
                if (cell.piece?.tier !== 'atom') continue;
                const { owner } = cell.piece;
                const k = cellKey(cell.position);
                keep.add(k);
                const slot = this.slots.get(k);
                if (slot && slot.owner !== owner) this.remove(k);
                this.add(k, owner);
            }
        }
        for (const k of [...this.slots.keys()]) if (!keep.has(k)) this.remove(k);
        for (const slot of this.list) if (!slot.animating) this.rest(slot);
    }

    /** Adds a Atom at rest (or returns the one already there). */
    add(key: number, owner: PlayerSide, grow = 1): Slot {
        const existing = this.slots.get(key);
        if (existing) return existing;
        const slot: Slot = {
            key,
            owner,
            x: cellX(key % 4),
            z: cellZ(Math.floor(key / 4)),
            // Golden-angle turns, so neighbouring Atoms never move in step.
            yaw: (key * 2.39996) % (Math.PI * 2),
            grow,
            burst: 0,
            lift: 0,
            spin: (key * 2.39996) % (Math.PI * 2),
            orbit: (key * 0.618) % 1,
            whirl: 0,
            flare: 0,
            wave: 0,
            shake: 0,
            animating: false,
            anim: 0,
            phase: key * 1.7,
        };
        this.slots.set(key, slot);
        this.list.push(slot);
        return slot;
    }

    /** Slides Atoms one square each (the ring turning), rekeyed at once. */
    async slide(pairs: [number, number][], animator: Animator, reducedMotion: boolean): Promise<boolean> {
        const moving = pairs.map(([from, to]) => ({ slot: this.slots.get(from), to })).filter((m): m is { slot: Slot; to: number } => !!m.slot);
        for (const { slot } of moving) this.slots.delete(slot.key);
        const paths = moving.map(({ slot, to }) => {
            slot.key = to;
            this.slots.set(to, slot);
            const x1 = cellX(to % 4);
            const z1 = cellZ(Math.floor(to / 4));
            // Round an edge: out past one edge and in from the other, one cell's stride in all.
            const wrapX = Math.abs(x1 - slot.x) > CELL * 1.5 ? -Math.sign(x1 - slot.x) : 0;
            const wrapZ = Math.abs(z1 - slot.z) > CELL * 1.5 ? -Math.sign(z1 - slot.z) : 0;
            return { slot, x0: slot.x, z0: slot.z, x1, z1, wrapX, wrapZ };
        });
        const along = (from: number, to: number, wrap: number, k: number) =>
            wrap ? (k < 0.5 ? from + wrap * CELL * k : to - wrap * CELL * (1 - k)) : from + (to - from) * k;
        const place = (k: number) => {
            for (const p of paths) {
                p.slot.x = along(p.x0, p.x1, p.wrapX, k);
                p.slot.z = along(p.z0, p.z1, p.wrapZ, k);
            }
        };
        if (reducedMotion || !paths.length) {
            place(1);
            return true;
        }
        const done = await animator.tween(0.5, place, ease.inOutCubic);
        place(1);
        return done;
    }

    remove(key: number): void {
        const slot = this.slots.get(key);
        if (!slot) return;
        this.slots.delete(key);
        this.list.splice(this.list.indexOf(slot), 1);
    }

    /**
     * The square of the Atom `raycaster` hits first, if any. Atoms float
     * over the squares behind them, so a pointer anywhere on one (an
     * invisible sphere round it) means its square.
     */
    pick(raycaster: THREE.Raycaster): Position | null {
        let best: { distance: number; key: number } | null = null;
        for (const side of SIDES) {
            const parts = this.parts[side];
            if (!parts.proxy.count) continue;
            // Instances move and come and go, so the cached bounds would be stale.
            parts.proxy.computeBoundingSphere();
            for (const hit of raycaster.intersectObject(parts.proxy, false)) {
                if (hit.instanceId === undefined || hit.instanceId >= parts.proxy.count) continue;
                if (!best || hit.distance < best.distance) best = { distance: hit.distance, key: parts.keys[hit.instanceId] };
                break;
            }
        }
        return best ? { row: Math.floor(best.key / 4), col: best.key % 4 } : null;
    }

    /** The squares (`cellKey`) holding `side`'s Atoms. */
    keysOf(side: PlayerSide): number[] {
        return this.list.filter(s => s.owner === side).map(s => s.key);
    }

    /** A burst of the Atom's own light (a wave passing through it, a hit, the win). */
    energize(key: number, amount = 1.6): void {
        const slot = this.slots.get(key);
        if (!slot) return;
        slot.flare = Math.max(slot.flare, amount);
        // Light passing through sets its electrons racing for a moment.
        slot.whirl = Math.max(slot.whirl, amount * 2.2);
    }

    /** Every Atom of `side` flares at once. */
    celebrate(side: PlayerSide, amount = 2.4): void {
        for (const slot of this.list) {
            if (slot.owner !== side) continue;
            slot.flare = Math.max(slot.flare, amount);
            slot.whirl = Math.max(slot.whirl, amount * 3);
        }
    }

    /** `highlight`: Atoms a Nuke could take; `consumed`: the one the hovered move takes. */
    setNukeTargets(highlight: ReadonlySet<number>, consumed: number | null): void {
        this.highlight = highlight;
        this.consumed = consumed;
    }

    /** Atoms the hovered move's wave would pass through. */
    setConduct(keys: ReadonlySet<number>): void {
        this.conduct = keys;
    }

    // ─── Animation ──────────────────────────────────────────────────────────

    /**
     * Hides every Atom at once, then after `delay` raises them one by one
     * (the Atoms on a board just shown). `onEach` fires as each begins to grow.
     */
    async appear(animator: Animator, reducedMotion: boolean, delay: number, onEach?: (key: number, owner: PlayerSide) => void): Promise<void> {
        // A newer intro (a new game started during this one) owns the Atoms from then on.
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
     * The atom forms over its cell: the nucleus rises and swells, flaring,
     * and the orbits open out round it, electrons racing, then slow to their
     * pace. Resolves false if cancelled (it is left at rest).
     */
    async grow(key: number, animator: Animator, reducedMotion: boolean): Promise<boolean> {
        const slot = this.slots.get(key);
        if (!slot) return false;
        const token = ++slot.anim;
        slot.animating = true;
        slot.burst = 0;
        slot.flare = 2.6;
        const done = await animator.tween(
            reducedMotion ? 0.25 : 0.7,
            (k, t) => {
                slot.grow = reducedMotion ? t : k;
                slot.lift = reducedMotion ? 0 : -0.35 * (1 - ease.outCubic(Math.min(1, t * 1.4)));
                slot.whirl = reducedMotion ? 0 : 12 * (1 - t) * (1 - t);
            },
            reducedMotion ? ease.linear : ease.outBack
        );
        if (slot.anim === token) this.rest(slot);
        return done;
    }

    /**
     * A Nuke: the atom trembles as its light swells and its electrons
     * race, then comes apart: the nucleus collapses into light, the orbits
     * swell and break into fragments, the electrons fly off. It is gone
     * afterwards. `onBreak` fires at the moment it breaks.
     */
    async dissolve(key: number, animator: Animator, reducedMotion: boolean, onBreak?: () => void): Promise<boolean> {
        const slot = this.slots.get(key);
        if (!slot) return false;
        const token = ++slot.anim;
        slot.animating = true;
        const gathered = await animator.tween(
            0.42,
            (_k, t) => {
                slot.wave = 3 * t * t;
                slot.shake = reducedMotion ? 0 : t;
                slot.lift = reducedMotion ? 0 : 0.06 * t;
                slot.whirl = reducedMotion ? 0 : 14 * t * t;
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
            0.4,
            (k, t) => {
                slot.burst = k;
                slot.lift = reducedMotion ? 0 : 0.06 + 0.25 * k;
                slot.wave = 3 * (1 - t);
            },
            ease.outCubic
        );
        // Cancelled (an undo, a new game): the position that follows decides whether it stays.
        if (broke) this.remove(key);
        else if (slot.anim === token) this.rest(slot);
        return broke;
    }

    private rest(slot: Slot): void {
        slot.animating = false;
        slot.grow = 1;
        slot.burst = 0;
        slot.lift = 0;
        slot.shake = 0;
        slot.wave = 0;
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
            if (i >= MAX) continue;
            parts.keys[i] = slot.key;

            // Light: a slow breath at rest, plus whatever is happening to it.
            const breathe = reducedMotion ? 1 : 1 + 0.1 * Math.sin(t * 1.3 + slot.phase);
            let glow = breathe + slot.flare + slot.wave;
            if (this.conduct.has(slot.key)) glow += 0.55 + (reducedMotion ? 0 : 0.15 * Math.sin(t * 5 + slot.phase));
            if (this.highlight.has(slot.key)) glow += 0.5 + (reducedMotion ? 0.3 : 0.5 * (0.5 + 0.5 * Math.sin(t * 3.2)));
            if (this.consumed === slot.key) glow += reducedMotion ? 1.2 : 1 + 0.8 * Math.abs(Math.sin(t * 9));
            // Strong light rises more gently in the atom itself, so a flare doesn't blow it out to a blob.
            const lit = glow > KNEE ? KNEE + (glow - KNEE) * 0.45 : glow;
            parts.glow.setX(i, lit);

            // Motion: the atom turns about its axis, that axis leaning and slowly
            // circling, and bobs; the electrons run their laps. Reduced motion holds it all still.
            if (!reducedMotion) {
                const whirl = slot.animating ? slot.whirl : (slot.whirl = Math.max(0, slot.whirl - dt * 3.5));
                slot.spin += dt * (SPIN[slot.owner] + Math.sign(SPIN[slot.owner]) * whirl * 0.35);
                slot.orbit = (slot.orbit + dt * (ORBIT_RATE + whirl * 0.2)) % 1;
            }
            const g = Math.max(0, slot.grow);
            // The nucleus forms first; the orbits open out after it. Coming apart, the nucleus collapses as the orbits swell.
            const core = Math.max(0.0001, Math.min(1, g * 1.8) * Math.max(1, g) * (1 - slot.burst));
            const shell = Math.max(0.0001, g * g * (1 + 0.6 * slot.burst));
            const tremble = slot.shake * 0.08;
            const lean = slot.yaw + t * PRECESS;
            this.axis.set(Math.cos(lean), 0, Math.sin(lean));
            this.qTilt.setFromAxisAngle(this.axis, TILT + tremble * Math.sin(t * 61 + slot.phase));
            this.qSpin.setFromAxisAngle(AtomView.UP, slot.spin);
            this.qAtom.multiplyQuaternions(this.qTilt, this.qSpin);
            const bob = reducedMotion ? 0 : BOB * Math.sin(t * 1.15 + slot.phase);
            this.center.set(slot.x + tremble * 0.3 * Math.sin(t * 47 + slot.phase), TILE_TOP + HOVER + bob + slot.lift, slot.z);

            // The nucleus tumbles slowly within the turning atom.
            this.q.setFromAxisAngle(AtomView.X, t * 0.5 + slot.phase).premultiply(this.qAtom);
            this.s.setScalar(core);
            parts.nucleus.setMatrixAt(i, this.m.compose(this.center, this.q, this.s));
            this.s.setScalar(Math.max(0.0001, Math.min(1, g * 1.4)));
            parts.proxy.setMatrixAt(i, this.m.compose(this.center, this.qAtom, this.s));

            // The orbits and their electrons.
            const orbitLight = lit * (1 + 0.5 * slot.burst);
            const electronSize = Math.max(0.0001, Math.min(1, g * g) * (1 - slot.burst));
            const reach = shell * (1 + 1.2 * slot.burst);
            const bright = ELECTRON_LIGHT[slot.owner] * Math.min(2.5, lit);
            for (let k = 0; k < ORBITS; k++) {
                const j = i * ORBITS + k;
                const lap = (slot.orbit + k / ORBITS) % 1;
                this.q.multiplyQuaternions(this.qAtom, ORBIT_TURN[k]);
                this.s.setScalar(shell);
                parts.orbits.setMatrixAt(j, this.m.compose(this.center, this.q, this.s));
                parts.orbitData.setXYZW(j, orbitLight, lap, slot.burst, slot.key * 3 + k);
                const phi = lap * Math.PI * 2;
                this.e
                    .copy(ORBIT_U[k])
                    .multiplyScalar(Math.cos(phi))
                    .addScaledVector(ORBIT_V[k], Math.sin(phi))
                    .applyQuaternion(this.qAtom)
                    .multiplyScalar(reach)
                    .add(this.center);
                this.s.setScalar(electronSize);
                parts.electrons.setMatrixAt(j, this.m.compose(this.e, this.qAtom, this.s));
                parts.electrons.setColorAt(j, this.c.copy(this.electronColor[slot.owner]).multiplyScalar(bright));
            }

            // Decals on the tile: a soft contact shadow, a pool of the atom's light
            // that swells as it dips toward it, and the broken circle round its
            // cell (as every piece marks its cell), each fading as it comes apart.
            this.q.identity();
            this.p.set(slot.x, TILE_TOP + 0.004, slot.z);
            this.s.set(0.56 * Math.min(1, g), 1, 0.56 * Math.min(1, g));
            parts.contact.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
            this.p.y = TILE_TOP + 0.005;
            const near = 1 - bob / (BOB * 4);
            this.s.set(1.2 * near, 1, 1.2 * near);
            parts.pool.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
            parts.pool.setColorAt(i, this.c.setScalar(Math.min(1.4, 0.62 * Math.min(1, g) * glow * near * (1 - slot.burst))));
            this.p.y = TILE_TOP + 0.006;
            this.s.set(1.12, 1, 1.12);
            parts.halo.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
            parts.halo.setColorAt(i, this.c.setScalar(Math.min(1.2, 0.7 * Math.min(1, g) * (1 - slot.burst))));
        }
        for (const side of SIDES) {
            const parts = this.parts[side];
            const n = Math.min(MAX, parts.count);
            for (const mesh of parts.perAtom) {
                mesh.count = n;
                mesh.instanceMatrix.needsUpdate = true;
            }
            for (const mesh of parts.perOrbit) {
                mesh.count = n * ORBITS;
                mesh.instanceMatrix.needsUpdate = true;
            }
            parts.glow.needsUpdate = true;
            parts.orbitData.needsUpdate = true;
            if (parts.pool.instanceColor) parts.pool.instanceColor.needsUpdate = true;
            if (parts.halo.instanceColor) parts.halo.instanceColor.needsUpdate = true;
            if (parts.electrons.instanceColor) parts.electrons.instanceColor.needsUpdate = true;
        }
    }

    dispose(): void {
        for (const side of SIDES) {
            const parts = this.parts[side];
            for (const mesh of [...parts.perAtom, ...parts.perOrbit]) mesh.dispose();
        }
        this.owned.forEach(o => o.dispose());
    }
}
