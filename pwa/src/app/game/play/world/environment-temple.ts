import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { marbleMaps } from './board-textures';
import { rng, Rng } from './environment-noise';
import { EnvContext } from './environment-shared';

/*
 * The Sanctum's surroundings, built in code: ruins of a temple floating on
 * islands of marble round the platform (colonnades under a broken lintel,
 * with navy banners hanging between the columns; an arch; broken stumps and
 * fallen drums), and far behind Dark's side a mountain with a gold path
 * spiralling up to the peak the pillar of light rises from.
 *
 * Everything is pale marble with a little gold, and the fog washes it toward
 * the sky with distance. Each island bobs and turns very slowly. A painted
 * backdrop and modelled ruins would go further (see the art direction's
 * notes on art): this is what code alone can do.
 */

export type RuinKind = 'colonnade' | 'arch' | 'stumps';

/** One floating island of ruins: where it floats (its terrace's top), which way it faces, how big. */
export interface RuinSlot {
    x: number;
    y: number;
    z: number;
    /** Turn about the vertical, radians. */
    yaw: number;
    scale: number;
    kind: RuinKind;
    /** Colonnades: how many columns (and banners hang between some of them). */
    columns?: number;
}

export interface TempleOptions {
    ruins: RuinSlot[];
    /** The banners' cloth and their gold. */
    banner: string;
    gold: string;
    /** The marble's tint. */
    stone: string;
}

/** Round the platform: at its sides in the usual view (between the HUD's panels), and behind it for a lower look. */
export const TEMPLE_DEFAULTS: TempleOptions = {
    ruins: [
        { x: -15.5, y: -2.4, z: -1.5, yaw: 0.35, scale: 1.05, kind: 'colonnade', columns: 4 },
        { x: 17.5, y: -2.8, z: -2.5, yaw: -0.4, scale: 1.1, kind: 'colonnade', columns: 5 },
        { x: -21, y: -5.5, z: -15, yaw: 0.75, scale: 1.2, kind: 'arch' },
        { x: 23, y: -6, z: -16, yaw: -0.8, scale: 1.25, kind: 'arch' },
        { x: -13, y: -4.2, z: 9, yaw: -0.3, scale: 0.85, kind: 'stumps' },
        { x: 15, y: -4.6, z: 9.5, yaw: 0.5, scale: 0.9, kind: 'stumps' },
        { x: -6, y: -7.5, z: -24, yaw: 0.1, scale: 1.3, kind: 'colonnade', columns: 6 },
        { x: 9, y: -8, z: -27, yaw: -0.15, scale: 1.2, kind: 'stumps' },
    ],
    banner: '#1d2c6e',
    gold: '#d9ae5c',
    stone: '#eef1f8',
};

/** A column's height and radius (at scale 1). */
const COLUMN_H = 4.2;
const COLUMN_R = 0.27;

export class TempleRuins {
    readonly group = new THREE.Group();
    private readonly islands: { group: THREE.Group; base: THREE.Vector3; yaw: number; phase: number; period: number }[] = [];
    private readonly bannerUniforms = { uTime: { value: 0 } };

    constructor(ctx: EnvContext, o: TempleOptions = TEMPLE_DEFAULTS) {
        const random = rng(4242);
        const maps = marbleMaps();
        const repeat = (t: THREE.Texture) => {
            const c = ctx.track(t.clone());
            c.repeat.set(0.5, 0.5);
            c.needsUpdate = true;
            return c;
        };
        const marble = ctx.track(
            new THREE.MeshStandardMaterial({ color: o.stone, map: repeat(maps.albedo), roughnessMap: repeat(maps.data), roughness: 1.2, metalness: 0, envMapIntensity: 0.7 })
        );
        const rock = ctx.track(new THREE.MeshStandardMaterial({ color: '#b8c1d6', roughness: 0.95, metalness: 0, flatShading: true }));
        const gold = ctx.track(new THREE.MeshStandardMaterial({ color: o.gold, metalness: 1, roughness: 0.35, emissive: '#5a3a10', emissiveIntensity: 0.25 }));
        const banner = this.bannerMaterial(ctx, o);
        this.bannerUniforms.uTime = ctx.time;

        for (const slot of o.ruins) {
            const parts: Record<'marble' | 'rock' | 'gold' | 'banner', THREE.BufferGeometry[]> = { marble: [], rock: [], gold: [], banner: [] };
            const width = slot.kind === 'colonnade' ? ((slot.columns ?? 4) - 1) * 1.55 + 1.6 : slot.kind === 'arch' ? 4.4 : 3.6;
            const depth = slot.kind === 'colonnade' ? 2.2 : 2.6;
            terrace(parts, width, depth, random);
            if (slot.kind === 'colonnade') colonnade(parts, slot.columns ?? 4, random);
            else if (slot.kind === 'arch') arch(parts);
            else stumps(parts, random);
            const group = new THREE.Group();
            const mats = { marble, rock, gold, banner };
            for (const key of Object.keys(parts) as (keyof typeof parts)[]) {
                if (!parts[key].length) continue;
                const geo = ctx.track(mergeGeometries(parts[key].map(g => (g.index ? g.toNonIndexed() : g)), false));
                for (const g of parts[key]) g.dispose();
                const mesh = new THREE.Mesh(geo, mats[key]);
                if (key === 'banner') mesh.renderOrder = 1;
                group.add(mesh);
            }
            group.position.set(slot.x, slot.y, slot.z);
            group.rotation.y = slot.yaw;
            group.scale.setScalar(slot.scale);
            this.group.add(group);
            this.islands.push({ group, base: group.position.clone(), yaw: slot.yaw, phase: random() * Math.PI * 2, period: 38 + random() * 20 });
        }
    }

    /** The banners' cloth: navy with a gold border, a gold star and a fringe, swaying from the top. */
    private bannerMaterial(ctx: EnvContext, o: TempleOptions): THREE.MeshStandardMaterial {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 512;
        const g = canvas.getContext('2d')!;
        const grad = g.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0, o.banner);
        grad.addColorStop(1, '#0d1540');
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 470);
        // The fringe: a swallowtail cut, edged in gold.
        g.beginPath();
        g.moveTo(0, 470);
        g.lineTo(64, 510);
        g.lineTo(128, 470);
        g.closePath();
        g.fill();
        g.strokeStyle = o.gold;
        g.lineWidth = 5;
        g.strokeRect(10, 10, 108, 450);
        g.lineWidth = 2;
        g.strokeRect(18, 18, 92, 434);
        // An eight-pointed star.
        g.fillStyle = o.gold;
        g.translate(64, 150);
        g.beginPath();
        for (let i = 0; i < 16; i++) {
            const r = i % 2 ? 14 : 40;
            const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
            g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath();
        g.fill();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.beginPath();
        g.arc(64, 300, 10, 0, Math.PI * 2);
        g.fill();
        const map = ctx.track(new THREE.CanvasTexture(canvas));
        map.colorSpace = THREE.SRGBColorSpace;
        const material = ctx.track(new THREE.MeshStandardMaterial({ map, roughness: 0.8, metalness: 0.1, side: THREE.DoubleSide, alphaTest: 0.5, transparent: false }));
        // Alpha from the texture's painted area: the swallowtail's corners are clear.
        material.onBeforeCompile = shader => {
            shader.uniforms['uTime'] = this.bannerUniforms.uTime;
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform float uTime;')
                .replace(
                    '#include <begin_vertex>',
                    `#include <begin_vertex>
                    // Fixed at the top, freer toward the hem: a slow ripple.
                    float hang = 1.0 - uv.y;
                    transformed.z += sin(uTime * 1.1 + position.y * 1.7 + position.x * 0.8) * 0.12 * hang * hang;
                    transformed.x += sin(uTime * 0.7 + position.y * 1.1) * 0.03 * hang;`
                );
        };
        material.customProgramCacheKey = () => 'axis-banner';
        return material;
    }

    /** Each island bobs and turns very slowly. */
    update(t: number): void {
        for (const is of this.islands) {
            const w = (t / is.period) * Math.PI * 2 + is.phase;
            is.group.position.set(is.base.x, is.base.y + Math.sin(w) * 0.35, is.base.z);
            is.group.rotation.y = is.yaw + Math.sin(w * 0.5) * 0.03;
        }
    }
}

// ─── Pieces of the ruins (at scale 1, the terrace's top at y = 0) ───────────────

type Parts = Record<'marble' | 'rock' | 'gold' | 'banner', THREE.BufferGeometry[]>;

const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rz = 0): THREE.BufferGeometry => {
    if (ry) geo.rotateY(ry);
    if (rz) geo.rotateZ(rz);
    return geo.translate(x, y, z);
};

/** Three stepped slabs, the top one's top at y = 0, over a rough rock keel. */
function terrace(parts: Parts, w: number, d: number, random: Rng): void {
    for (let i = 0; i < 3; i++) {
        const grow = (2 - i) * 0.32;
        parts.marble.push(at(new THREE.BoxGeometry(w + grow * 2, 0.24, d + grow * 2), 0, -0.12 - (2 - i) * 0.24, 0));
    }
    parts.gold.push(at(new THREE.BoxGeometry(w + 1.32, 0.05, d + 1.32), 0, -0.74, 0));
    // The keel: an upturned cone of rock, ragged.
    const keel = new THREE.ConeGeometry(Math.max(w, d) * 0.62, 3.8 + random() * 1.6, 9, 4);
    keel.rotateX(Math.PI);
    const p = keel.attributes['position'];
    for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const k = 0.8 + random() * 0.4;
        if (y < 1.8) p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
    }
    keel.computeVertexNormals();
    parts.rock.push(at(keel, 0, -0.78 - keel.parameters.height / 2, 0));
}

/** A fluted column on a base, with a capital (or broken off at `h`, with none). */
function column(parts: Parts, x: number, z: number, h = COLUMN_H, capital = true): void {
    const r = COLUMN_R;
    parts.marble.push(at(new THREE.BoxGeometry(r * 2.9, 0.12, r * 2.9), x, 0.06, z));
    parts.marble.push(at(new THREE.CylinderGeometry(r * 1.25, r * 1.35, 0.16, 20), x, 0.2, z));
    parts.gold.push(at(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.04, 20), x, 0.3, z));
    const shaftH = h - (capital ? 0.62 : 0.3);
    const shaft = new THREE.CylinderGeometry(r * 0.88, r, shaftH, 24, 1);
    // Flutes: twelve shallow grooves round the shaft.
    const p = shaft.attributes['position'];
    for (let i = 0; i < p.count; i++) {
        const px = p.getX(i);
        const pz = p.getZ(i);
        const a = Math.atan2(pz, px);
        const k = 1 - 0.06 * Math.pow(Math.abs(Math.cos(a * 6)), 3);
        p.setXYZ(i, px * k, p.getY(i), pz * k);
    }
    shaft.computeVertexNormals();
    parts.marble.push(at(shaft, x, 0.32 + shaftH / 2, z));
    if (!capital) return;
    const top = 0.32 + shaftH;
    parts.gold.push(at(new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.05, 20), x, top + 0.025, z));
    parts.marble.push(at(new THREE.CylinderGeometry(r * 1.35, r * 0.9, 0.18, 20), x, top + 0.14, z));
    parts.marble.push(at(new THREE.BoxGeometry(r * 3, 0.14, r * 3), x, top + 0.3, z));
}

/** Columns in a row under a lintel broken partway, banners hanging between some of them, a fallen drum. */
function colonnade(parts: Parts, n: number, random: Rng): void {
    const spacing = 1.55;
    const x0 = -((n - 1) * spacing) / 2;
    const broken = n > 3 ? n - 1 : -1;
    for (let i = 0; i < n; i++) {
        const x = x0 + i * spacing;
        if (i === broken) column(parts, x, 0, COLUMN_H * (0.45 + random() * 0.2), false);
        else column(parts, x, 0);
    }
    // The lintel: over every column but the broken one, its end ragged.
    const last = broken > 0 ? broken - 1 : n - 1;
    const len = last * spacing + COLUMN_R * 3;
    const lintelX = x0 + (last * spacing) / 2;
    parts.marble.push(at(new THREE.BoxGeometry(len, 0.42, COLUMN_R * 3.2), lintelX, COLUMN_H + 0.21, 0));
    parts.gold.push(at(new THREE.BoxGeometry(len + 0.02, 0.06, COLUMN_R * 3.25), lintelX, COLUMN_H + 0.08, 0));
    parts.marble.push(at(new THREE.BoxGeometry(len + 0.2, 0.16, COLUMN_R * 3.6), lintelX, COLUMN_H + 0.5, 0));
    // Banners in alternate bays, hung from the lintel's front face.
    for (let i = 0; i < last; i += 2) {
        const banner = new THREE.PlaneGeometry(0.86, 2.9, 1, 14);
        parts.banner.push(at(banner, x0 + (i + 0.5) * spacing, COLUMN_H - 1.45, COLUMN_R * 1.7));
    }
    // A drum fallen from the broken column.
    if (broken > 0) parts.marble.push(at(new THREE.CylinderGeometry(COLUMN_R, COLUMN_R, 0.8, 20), x0 + broken * spacing + 0.4, COLUMN_R, 0.75, 0.6, Math.PI / 2));
}

/** A freestanding arch: two piers and a half ring, a gold keystone. */
function arch(parts: Parts): void {
    const span = 1.5;
    const h = 3.4;
    for (const side of [-1, 1]) {
        parts.marble.push(at(new THREE.BoxGeometry(0.7, h, 0.8), side * (span + 0.35), h / 2, 0));
        parts.marble.push(at(new THREE.BoxGeometry(0.9, 0.18, 1), side * (span + 0.35), h + 0.09, 0));
        parts.gold.push(at(new THREE.BoxGeometry(0.92, 0.05, 1.02), side * (span + 0.35), 0.4, 0));
    }
    const ring = new THREE.TorusGeometry(span + 0.35, 0.36, 10, 28, Math.PI);
    parts.marble.push(at(ring, 0, h + 0.18, 0));
    parts.gold.push(at(new THREE.BoxGeometry(0.3, 0.46, 0.84), 0, h + 0.18 + span + 0.35, 0));
}

/** Broken stumps of a colonnade and fallen drums. */
function stumps(parts: Parts, random: Rng): void {
    const spots: [number, number][] = [
        [-1.1, -0.6],
        [0.4, -0.7],
        [1.3, 0.5],
        [-0.6, 0.7],
    ];
    for (const [x, z] of spots) column(parts, x, z, COLUMN_H * (0.25 + random() * 0.45), false);
    for (let i = 0; i < 3; i++) {
        const drum = new THREE.CylinderGeometry(COLUMN_R, COLUMN_R, 0.5 + random() * 0.4, 20);
        parts.marble.push(at(drum, (random() - 0.5) * 2.6, COLUMN_R, (random() - 0.5) * 1.6, random() * Math.PI, Math.PI / 2));
    }
}

// ─── The mountain ───────────────────────────────────────────────────────────

export interface MountainOptions {
    /** Its peak, where the pillar of light rises (world space). */
    peak: THREE.Vector3;
    height: number;
    radius: number;
    stone: string;
    path: string;
}

/**
 * A faceted peak of pale stone rising out of the clouds far behind Dark's
 * side, a gold path spiralling up it to the summit the pillar of light
 * leaves from.
 */
export class Mountain {
    readonly group = new THREE.Group();

    constructor(ctx: EnvContext, o: MountainOptions) {
        const random = rng(909);
        const stone = ctx.track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0, flatShading: true, vertexColors: true }));
        // The summit and two lower shoulders, merged: a range, not a cone.
        const peaks = [
            { dx: 0, dz: 0, h: o.height, r: o.radius },
            { dx: -o.radius * 0.75, dz: o.radius * 0.15, h: o.height * 0.66, r: o.radius * 0.8 },
            { dx: o.radius * 0.85, dz: -o.radius * 0.1, h: o.height * 0.55, r: o.radius * 0.75 },
        ];
        const geos = peaks.map((pk, n) => {
            const cone = new THREE.ConeGeometry(pk.r, pk.h, 22, 16, true);
            const p = cone.attributes['position'];
            const lumps = Array.from({ length: 8 }, () => ({ a: random() * Math.PI * 2, f: 2 + Math.floor(random() * 6), amp: 0.05 + random() * 0.1 }));
            const colors: number[] = [];
            const c = new THREE.Color();
            for (let i = 0; i < p.count; i++) {
                const x = p.getX(i);
                const y = p.getY(i);
                const z = p.getZ(i);
                const a = Math.atan2(z, x);
                const t = (y + pk.h / 2) / pk.h;
                let k = 1;
                for (const l of lumps) k += l.amp * Math.sin(a * l.f + l.a + t * 5);
                // Ridges and gullies, sharper toward the top; a slumped shoulder below.
                k += 0.18 * Math.pow(Math.abs(Math.sin(a * 3 + n + t * 2)), 4) - 0.08;
                k *= 1 + 0.3 * Math.sin(t * Math.PI * 1.4) * (1 - t);
                k += (random() - 0.5) * 0.08 * (1 - t);
                // The very top a little crooked.
                const lean = t * t * pk.r * 0.08;
                p.setXYZ(i, x * k + lean, y, z * k);
                // Paler toward the summit, as if lit and snowed.
                c.set(o.stone).lerp(new THREE.Color('#eef2fb'), THREE.MathUtils.smoothstep(t, 0.62, 0.95) * 0.8);
                colors.push(c.r, c.g, c.b);
            }
            cone.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
            cone.translate(o.peak.x + pk.dx, o.peak.y - o.height + pk.h / 2, o.peak.z + pk.dz);
            return cone;
        });
        const range = ctx.track(mergeGeometries(geos, false));
        for (const g of geos) g.dispose();
        range.computeVertexNormals();
        this.group.add(new THREE.Mesh(range, stone));
        // The path: a helix hugging the slope, from the clouds to the summit.
        const pts: THREE.Vector3[] = [];
        const turns = 3.2;
        for (let i = 0; i <= 260; i++) {
            const s = i / 260;
            const a = s * turns * Math.PI * 2 + 0.6;
            const y = -o.height * 0.55 * (1 - s);
            const r = o.radius * (-y / o.height) * 1.12 + 0.3;
            pts.push(new THREE.Vector3(o.peak.x + Math.cos(a) * r, o.peak.y + y, o.peak.z + Math.sin(a) * r));
        }
        const path = new THREE.Mesh(
            ctx.track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 520, 0.16, 5, false)),
            ctx.track(new THREE.MeshBasicMaterial({ color: new THREE.Color(o.path).multiplyScalar(1.8) }))
        );
        this.group.add(path);
    }
}
