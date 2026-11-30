import * as THREE from 'three';
import { cellKey } from '../../moves';
import { Axis, PlayerSide } from 'axis-models';
import { ATOM_CORE_Y } from './atom-view';
import { cellX, cellZ, RUNE_Y } from './layout';

/** The broken signal's two channels, split apart like a bad video feed, and the white of its scanlines. */
const SPLIT = { red: new THREE.Color('#ff3355'), cyan: new THREE.Color('#33f0ff'), white: new THREE.Color('#f4fbff') };
/** How far apart the two channels sit (scene units), at rest and at the peak of a hit. */
const SPLIT_REST = 0.035;
const SPLIT_HIT = 0.09;
/** The share of the lattice's edges a corrupted piece keeps: the rest are gone, a damaged mesh. */
const KEEP_EDGES = 0.55;
/** Pixel shards around each corrupted piece. */
const SHARDS = 7;

/** Where the corruption wraps each tier: the shell's centre height and its size (x and z, then y). */
const WRAP: Record<Axis.Tier, { y: number; r: number; h: number }> = {
    rune: { y: RUNE_Y + 0.02, r: 0.5, h: 0.17 },
    gem: { y: RUNE_Y + 0.24, r: 0.47, h: 0.42 },
    core: { y: RUNE_Y + 0.46, r: 0.4, h: 0.4 },
    atom: { y: ATOM_CORE_Y, r: 0.47, h: 0.47 },
};

interface Slot {
    group: THREE.Group;
    red: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
    cyan: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
    /** Dead pixels and tear lines over the piece, always facing the camera. */
    noise: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    shards: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
    cracked: boolean;
    owner: PlayerSide | null;
    tier: Axis.Tier | null;
    /** 0…1: how much of the corruption shows (it fades in on a crack and out on a heal). */
    shown: number;
    /** Extra glitch from a fresh hit, decaying. */
    spike: number;
    seed: number;
}

/**
 * The glitch: a low-poly lattice that wraps the piece. Its horizontal slices
 * jump sideways now and then, its vertices shiver, bright scanlines roll up
 * it, and it flickers, all in stepped time, like a broken digital signal.
 */
function glitchMaterial(color: THREE.Color, seed: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uGlitch: { value: 1 },
            uOpacity: { value: 0 },
            uSeed: { value: seed },
            uColor: { value: color.clone() },
            uWhite: { value: SPLIT.white.clone() },
        },
        vertexShader: /* glsl */ `
            uniform float uTime;
            uniform float uGlitch;
            uniform float uSeed;
            varying float vRoll;
            float hash(float n) { return fract(sin(n) * 43758.5453123); }
            void main() {
                vec3 p = position;
                // Stepped time: the signal breaks in bursts, not smoothly.
                float tick = floor(uTime * 11.0);
                float slice = floor((p.y + 1.0) * 5.0);
                float r = hash(tick * 7.13 + slice * 3.7 + uSeed);
                // Now and then a slice jumps sideways.
                p.x += (r > 0.78 ? (hash(r * 91.7) - 0.5) * 0.5 : 0.0) * uGlitch;
                p.z += (r > 0.9 ? (hash(r * 37.1) - 0.5) * 0.3 : 0.0) * uGlitch;
                // Every vertex shivers a little.
                p += normalize(p + 1e-4) * (hash(tick + uSeed + dot(p, vec3(13.1, 7.7, 3.3))) - 0.5) * 0.1 * uGlitch;
                vRoll = fract(p.y * 2.5 - uTime * 0.9);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uOpacity;
            uniform float uSeed;
            uniform vec3 uColor;
            uniform vec3 uWhite;
            varying float vRoll;
            float hash(float n) { return fract(sin(n) * 43758.5453123); }
            void main() {
                // A bright scanline rolls up the lattice; the rest stays dim.
                float scan = smoothstep(0.0, 0.08, vRoll) * (1.0 - smoothstep(0.12, 0.3, vRoll));
                // A hard flicker, a few frames in each second.
                float flick = hash(floor(uTime * 24.0) + uSeed) > 0.86 ? 0.25 : 1.0;
                vec3 color = mix(uColor, uWhite, scan * 0.8);
                gl_FragColor = vec4(color, uOpacity * (0.45 + 0.55 * scan) * flick);
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
    });
}

/**
 * Static over the piece: blocks of dead pixels in the two channels and white,
 * horizontal tears, all re-rolled a dozen times a second, inside a soft
 * rounded mask so it sits on the piece. A billboard: it faces the camera
 * without knowing where it is.
 */
function staticMaterial(seed: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        uniforms: {
            uTime: { value: 0 },
            uOpacity: { value: 0 },
            uGlitch: { value: 1 },
            uSeed: { value: seed },
            uSize: { value: new THREE.Vector2(1, 1) },
            uRed: { value: SPLIT.red.clone() },
            uCyan: { value: SPLIT.cyan.clone() },
            uWhite: { value: SPLIT.white.clone() },
        },
        vertexShader: /* glsl */ `
            uniform vec2 uSize;
            varying vec2 vUv;
            void main() {
                vUv = uv;
                vec4 centre = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
                centre.xy += position.xy * uSize;
                // Just in front of its own piece, so nearer pieces still hide it.
                centre.z += 0.45;
                gl_Position = projectionMatrix * centre;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uOpacity;
            uniform float uGlitch;
            uniform float uSeed;
            uniform vec3 uRed;
            uniform vec3 uCyan;
            uniform vec3 uWhite;
            varying vec2 vUv;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
            void main() {
                float tick = floor(uTime * 12.0) + uSeed;
                vec2 uv = vUv;
                // A tear: a band of rows slides sideways for a moment.
                float row = floor(uv.y * 18.0);
                float tear = hash(vec2(row, tick)) > 0.9 ? (hash(vec2(row, tick + 3.0)) - 0.5) * 0.35 * uGlitch : 0.0;
                uv.x += tear;
                // Blocks of dead pixels, re-rolled every tick.
                vec2 block = floor(uv * vec2(11.0, 14.0));
                float n = hash(block + tick * 0.37);
                float threshold = 0.84 - 0.12 * min(uGlitch, 2.0);
                if (n < threshold) discard;
                float pick = hash(block * 1.7 + tick);
                vec3 color = pick < 0.4 ? uRed : pick < 0.8 ? uCyan : uWhite;
                // A soft rounded mask keeps the static on the piece.
                vec2 c = vUv - 0.5;
                float mask = 1.0 - smoothstep(0.32, 0.5, length(c * vec2(1.0, 1.15)));
                gl_FragColor = vec4(color, uOpacity * mask * (0.55 + 0.45 * hash(block + tick * 2.1)));
            }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
    });
}

/** A lattice with only some of its edges: the same damage for a given `seed`. */
function brokenLattice(full: THREE.BufferGeometry, seed: number): THREE.BufferGeometry {
    const from = full.getAttribute('position');
    const kept: number[] = [];
    for (let e = 0; e < from.count / 2; e++) {
        if (hash(seed * 31.7 + e * 1.37) > KEEP_EDGES) continue;
        for (const v of [e * 2, e * 2 + 1]) kept.push(from.getX(v), from.getY(v), from.getZ(v));
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
    return out;
}

/**
 * Cracks on the board, as corruption: a cracked piece looks like a broken
 * digital signal, its next hit fatal. A damaged wireframe lattice (half its
 * edges gone) wraps the piece in two channels pulled apart (red and cyan),
 * slices of it jump sideways in bursts, scanlines roll up it, static of dead
 * pixels and tears covers the piece, and pixel shards snap around it. A fresh crack spikes the glitch; a heal fades it away. With
 * reduced motion the lattice holds still, and still shows.
 */
export class CrackView {
    readonly group = new THREE.Group();
    private readonly slots: Slot[] = [];
    private readonly lattices: THREE.BufferGeometry[] = [];
    private readonly noisePlane = new THREE.PlaneGeometry(1, 1);
    private readonly shardGeometry = new THREE.BoxGeometry(0.035, 0.035, 0.035);
    private readonly dummy = new THREE.Object3D();
    private time = 0;

    constructor() {
        // A low-poly sphere's edges, the "digital mesh", each square's with its own edges missing.
        const sphere = new THREE.IcosahedronGeometry(1, 1);
        const full = new THREE.EdgesGeometry(sphere);
        sphere.dispose();
        for (let k = 0; k < 16; k++) {
            const seed = k * 17.31 + 3.7;
            const group = new THREE.Group();
            group.visible = false;
            const lattice = brokenLattice(full, seed);
            this.lattices.push(lattice);
            const red = new THREE.LineSegments(lattice, glitchMaterial(SPLIT.red, seed));
            const cyan = new THREE.LineSegments(lattice, glitchMaterial(SPLIT.cyan, seed + 5.1));
            red.renderOrder = cyan.renderOrder = 6;
            const noise = new THREE.Mesh(this.noisePlane, staticMaterial(seed));
            noise.renderOrder = 7;
            noise.frustumCulled = false;
            const shards = new THREE.InstancedMesh(
                this.shardGeometry,
                new THREE.MeshBasicMaterial({ color: SPLIT.white, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
                SHARDS
            );
            shards.frustumCulled = false;
            for (let i = 0; i < SHARDS; i++) shards.setColorAt(i, i % 3 === 0 ? SPLIT.red : i % 3 === 1 ? SPLIT.cyan : SPLIT.white);
            group.add(red, cyan, noise, shards);
            group.position.set(cellX(k % 4), 0, cellZ(Math.floor(k / 4)));
            this.group.add(group);
            this.slots.push({ group, red, cyan, noise, shards, cracked: false, owner: null, tier: null, shown: 0, spike: 0, seed });
        }
        full.dispose();
    }

    /** Shows a square's piece cracked or whole, at once (no piece: nothing). */
    set(key: number, cracked: boolean, owner: PlayerSide | null = null, tier: Axis.Tier | null = null): void {
        const slot = this.slots[key];
        if (!slot) return;
        const was = slot.cracked;
        slot.cracked = cracked && !!tier;
        slot.owner = owner;
        slot.tier = tier;
        if (slot.cracked && tier) this.wrap(slot, tier);
        // Shown at once, unless a crack or a heal animates it.
        if (slot.cracked !== was) slot.shown = slot.cracked ? 1 : 0;
    }

    /** A healthy piece cracks: the corruption bursts onto it. */
    hit(key: number, owner: PlayerSide, tier: Axis.Tier): void {
        const slot = this.slots[key];
        if (!slot) return;
        const fresh = !slot.cracked;
        this.set(key, true, owner, tier);
        if (fresh) slot.shown = 0.35;
        slot.spike = 1;
    }

    /** A square's piece is whole again (healed, evolved, or gone): the corruption fizzles out. */
    clear(key: number): void {
        const slot = this.slots[key];
        if (!slot) return;
        slot.cracked = false;
        slot.spike = Math.max(slot.spike, 0.6);
    }

    /** Two squares trade their pieces' corruption (a Shift moves a piece; a swap moves both). */
    swap(a: number, b: number): void {
        const sa = this.slots[a];
        const sb = this.slots[b];
        if (!sa || !sb) return;
        const was = { cracked: sa.cracked, owner: sa.owner, tier: sa.tier };
        this.set(a, sb.cracked, sb.owner, sb.tier);
        this.set(b, was.cracked, was.owner, was.tier);
    }

    /** Every square from the engine's board. */
    sync(board: Axis.Cell[][]): void {
        for (const row of board) {
            for (const cell of row) {
                const p = cell.piece;
                this.set(cellKey(cell.position), !!p?.cracked, p?.owner ?? null, p?.tier ?? null);
            }
        }
    }

    tick(dt: number, reducedMotion: boolean): void {
        if (!reducedMotion) this.time += dt;
        for (const slot of this.slots) {
            // Fade toward cracked or whole; a heal fizzles out quickly, a crack bursts on.
            const goal = slot.cracked ? 1 : 0;
            slot.shown += (goal - slot.shown) * Math.min(1, dt * (slot.cracked ? 6 : 9));
            slot.spike = Math.max(0, slot.spike - dt * 1.6);
            const on = slot.shown > 0.01 && !!slot.tier;
            slot.group.visible = on;
            if (!on) continue;
            const glitch = reducedMotion ? 0 : 0.55 + 2.2 * slot.spike;
            const opacity = slot.shown * (0.5 + 0.4 * slot.spike);
            const n = slot.noise.material.uniforms;
            n['uTime'].value = this.time;
            n['uGlitch'].value = reducedMotion ? 0.3 : glitch;
            n['uOpacity'].value = slot.shown * (0.7 + 0.3 * slot.spike);
            for (const line of [slot.red, slot.cyan]) {
                const u = line.material.uniforms;
                u['uTime'].value = this.time;
                u['uGlitch'].value = glitch;
                u['uOpacity'].value = opacity;
            }
            // The two channels pull apart, more on a fresh hit; they wobble in stepped time.
            const step = Math.floor(this.time * 9 + slot.seed);
            const split = (reducedMotion ? SPLIT_REST : SPLIT_REST + (SPLIT_HIT - SPLIT_REST) * slot.spike) * (0.6 + 0.8 * hash(step));
            const wrap = WRAP[slot.tier!];
            slot.red.position.set(-split, wrap.y, split * 0.4);
            slot.cyan.position.set(split, wrap.y, -split * 0.4);
            // Pixel shards snap to new places around the piece, a few times a second.
            const shards = slot.shards;
            shards.material.opacity = opacity;
            for (let i = 0; i < SHARDS; i++) {
                const t = Math.floor(this.time * (reducedMotion ? 0 : 5 + i * 0.7) + i * 13.7 + slot.seed);
                const angle = hash(t * 1.3 + i) * Math.PI * 2;
                const reach = wrap.r * (0.85 + 0.45 * hash(t * 2.1 + i));
                const lift = (hash(t * 3.7 + i) - 0.5) * 2 * wrap.h;
                this.dummy.position.set(Math.cos(angle) * reach, wrap.y + lift, Math.sin(angle) * reach);
                this.dummy.scale.setScalar(0.6 + 1.6 * hash(t * 5.3 + i) * (1 + slot.spike));
                this.dummy.updateMatrix();
                shards.setMatrixAt(i, this.dummy.matrix);
            }
            shards.instanceMatrix.needsUpdate = true;
        }
    }

    dispose(): void {
        for (const g of this.lattices) g.dispose();
        this.noisePlane.dispose();
        this.shardGeometry.dispose();
        for (const slot of this.slots) {
            slot.red.material.dispose();
            slot.cyan.material.dispose();
            slot.noise.material.dispose();
            slot.shards.material.dispose();
            slot.shards.dispose();
        }
    }

    /** Sizes both channels' lattices to wrap a piece of `tier`. */
    private wrap(slot: Slot, tier: Axis.Tier): void {
        const { y, r, h } = WRAP[tier];
        for (const line of [slot.red, slot.cyan]) {
            line.scale.set(r, h, r);
            line.position.y = y;
        }
        slot.noise.position.set(0, y, 0);
        slot.noise.material.uniforms['uSize'].value.set(r * 2.1, Math.max(h * 2.3, r * 1.3));
    }
}

const hash = (n: number): number => {
    const x = Math.sin(n * 12.9898) * 43758.5453;
    return x - Math.floor(x);
};
