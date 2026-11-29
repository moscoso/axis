import * as THREE from 'three';

/**
 * Geometry for the Runes, the dice and their furniture, built by hand so each
 * piece gets crisp bevels, material groups and UVs laid out for the painted
 * surfaces in `piece-textures.ts`.
 */

type V3 = readonly [number, number, number];
type V2 = readonly [number, number];

/** Collects non-indexed triangles into material groups, in order. */
class Builder {
    private readonly positions: number[] = [];
    private readonly normals: number[] = [];
    private readonly uvs: number[] = [];
    private readonly groups: { start: number; count: number; materialIndex: number }[] = [];

    group(materialIndex: number): void {
        const start = this.positions.length / 3;
        const last = this.groups[this.groups.length - 1];
        if (last) last.count = start - last.start;
        this.groups.push({ start, count: 0, materialIndex });
    }

    tri(p: [V3, V3, V3], n: [V3, V3, V3], uv: [V2, V2, V2]): void {
        for (let i = 0; i < 3; i++) {
            this.positions.push(...p[i]);
            this.normals.push(...n[i]);
            this.uvs.push(...uv[i]);
        }
    }

    /** A flat triangle, wound so its normal points along `outward`. */
    flat(p: [V3, V3, V3], uv: [V2, V2, V2], outward: V3): void {
        const a = new THREE.Vector3(...p[0]);
        const n = new THREE.Vector3(...p[1]).sub(a).cross(new THREE.Vector3(...p[2]).sub(a)).normalize();
        if (n.dot(new THREE.Vector3(...outward)) < 0) {
            p = [p[0], p[2], p[1]];
            uv = [uv[0], uv[2], uv[1]];
            n.negate();
        }
        const nn: V3 = [n.x, n.y, n.z];
        this.tri(p, [nn, nn, nn], uv);
    }

    build(): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
        const last = this.groups[this.groups.length - 1];
        if (last) last.count = this.positions.length / 3 - last.start;
        for (const gr of this.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
        g.computeBoundingBox();
        g.computeBoundingSphere();
        return g;
    }
}

export interface ProfilePoint {
    r: number;
    y: number;
    /** Texture v at this point (side strips). */
    v?: number;
    /** Hard edge: the segments either side keep their own normals. */
    crease?: boolean;
}

/**
 * Sweeps `profile` (listed so the surface is on its left: up the outside,
 * inward across a top) around the y axis. `uv` maps a vertex to texture
 * coordinates; by default u runs around and v comes from the profile.
 */
function sweep(b: Builder, profile: ProfilePoint[], segments: number, uv?: (x: number, y: number, z: number) => V2): void {
    const segNormal = (i: number): V2 => {
        const a = profile[i];
        const c = profile[i + 1];
        const dr = c.r - a.r;
        const dy = c.y - a.y;
        const len = Math.hypot(dr, dy) || 1;
        return [dy / len, -dr / len];
    };
    const pointNormal = (i: number, seg: number): V2 => {
        const own = segNormal(seg);
        if (profile[i].crease) return own;
        const other = i === seg ? seg - 1 : seg + 1;
        if (other < 0 || other >= profile.length - 1) return own;
        const o = segNormal(other);
        const x = own[0] + o[0];
        const y = own[1] + o[1];
        const len = Math.hypot(x, y) || 1;
        return [x / len, y / len];
    };
    for (let j = 0; j < profile.length - 1; j++) {
        const p0 = profile[j];
        const p1 = profile[j + 1];
        const n0 = pointNormal(j, j);
        const n1 = pointNormal(j + 1, j);
        for (let i = 0; i < segments; i++) {
            const t0 = (i / segments) * Math.PI * 2;
            const t1 = ((i + 1) / segments) * Math.PI * 2;
            const vert = (p: ProfilePoint, n: V2, t: number, u: number): [V3, V3, V2] => {
                const s = Math.sin(t);
                const c = Math.cos(t);
                const pos: V3 = [p.r * s, p.y, p.r * c];
                return [pos, [n[0] * s, n[1], n[0] * c], uv ? uv(pos[0], pos[1], pos[2]) : [u, p.v ?? 0]];
            };
            const a = vert(p0, n0, t0, i / segments);
            const bb = vert(p0, n0, t1, (i + 1) / segments);
            const c = vert(p1, n1, t1, (i + 1) / segments);
            const d = vert(p1, n1, t0, i / segments);
            if (p0.r > 1e-6) b.tri([a[0], bb[0], c[0]], [a[1], bb[1], c[1]], [a[2], bb[2], c[2]]);
            if (p1.r > 1e-6) b.tri([a[0], c[0], d[0]], [a[1], c[1], d[1]], [a[2], c[2], d[2]]);
        }
    }
}

/** The profile mirrored below y = 0, listed bottom to top. */
function mirrored(top: ProfilePoint[]): ProfilePoint[] {
    const below = top
        .slice(1)
        .reverse()
        .map(p => ({ ...p, y: -p.y, v: p.v === undefined ? undefined : 1 - p.v }));
    return [...below, ...top];
}

/** Half-height of the Light Rune's bezel and of its domed faces. */
export const LIGHT_RUNE = { radius: 0.41, bezel: 0.08, dome: 0.088, faceRadius: 0.34 };
/** The Dark Rune: an octagonal girdle and a faceted crown up to a flat table. */
export const DARK_RUNE = { radius: 0.43, girdle: 0.045, table: 0.09, tableRadius: 0.27 };

/**
 * The Light Rune: a round ivory piece in a gold bezel, domed on both faces.
 * Groups: 0 the band (gold bevels, ivory wall, seam), 1 the top face (Active),
 * 2 the bottom face (Exhausted). Faces map planar UVs, upright from the camera
 * whichever side is up.
 */
export function lightRuneGeometry(segments = 56): THREE.BufferGeometry {
    const { radius: R, bezel: B, dome: D, faceRadius: rf } = LIGHT_RUNE;
    const rimY = 0.066;
    const arcR = 0.03;
    const top: ProfilePoint[] = [{ r: R, y: 0, v: 0.5 }];
    top.push({ r: R, y: B - arcR, v: 0.7 });
    for (let k = 1; k <= 4; k++) {
        const a = (k / 4) * (Math.PI / 2);
        top.push({ r: R - arcR + arcR * Math.cos(a), y: B - arcR + arcR * Math.sin(a), v: 0.72 + 0.16 * (k / 4) });
    }
    top.push({ r: R - 0.062, y: B, v: 0.95, crease: true });
    top.push({ r: rf + 0.002, y: rimY, v: 1, crease: true });
    const b = new Builder();
    b.group(0);
    sweep(b, mirrored(top), segments);

    const dome: ProfilePoint[] = [];
    const rings = 7;
    for (let k = 0; k <= rings; k++) {
        const r = rf * (1 - k / rings);
        dome.push({ r, y: rimY + (D - rimY) * (1 - (r / rf) ** 2) });
    }
    dome[0].crease = true;
    b.group(1);
    sweep(b, dome, segments, (x, _y, z) => [0.5 + x / (2 * rf), 0.5 - z / (2 * rf)]);
    b.group(2);
    const under = dome
        .slice()
        .reverse()
        .map(p => ({ ...p, y: -p.y }));
    sweep(b, under, segments, (x, _y, z) => [0.5 + x / (2 * rf), 0.5 + z / (2 * rf)]);
    return b.build();
}

/**
 * The Dark Rune: an octagonal metal girdle between two faceted obsidian
 * crowns, each rising to a flat octagonal table turned an eighth of a turn
 * from the girdle, so the crown breaks into sixteen triangular facets.
 * Groups as for the Light Rune. `yaw` pre-turns the geometry so a mesh rotated
 * by +yaw about y shows it square to the camera.
 */
export function darkRuneGeometry(yaw = 0): THREE.BufferGeometry {
    const { radius: Rc, girdle: yg, table: yt, tableRadius: Rt } = DARK_RUNE;
    const g = (i: number, y: number): V3 => {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        return [Rc * Math.cos(a), y, Rc * Math.sin(a)];
    };
    const t = (i: number, y: number): V3 => {
        const a = (i * Math.PI) / 4;
        return [Rt * Math.cos(a), y, Rt * Math.sin(a)];
    };
    const sideV = (y: number) => {
        const s = Math.sign(y);
        const ay = Math.abs(y);
        return 0.5 + s * (ay <= yg ? 0.22 * (ay / yg) : 0.22 + 0.28 * ((ay - yg) / (yt - yg)));
    };
    const sideUv = (p: V3, i: number): V2 => [i / 8, sideV(p[1])];
    const centroid = (p: V3[]): V3 => [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3, (p[0][2] + p[1][2] + p[2][2]) / 3];
    const b = new Builder();
    b.group(0);
    for (let i = 0; i < 8; i++) {
        // Girdle.
        const q: V3[] = [g(i, -yg), g(i + 1, -yg), g(i + 1, yg), g(i, yg)];
        const out: V3 = [(q[0][0] + q[1][0]) / 2, 0, (q[0][2] + q[1][2]) / 2];
        b.flat([q[0], q[1], q[2]], [sideUv(q[0], i), sideUv(q[1], i + 1), sideUv(q[2], i + 1)], out);
        b.flat([q[0], q[2], q[3]], [sideUv(q[0], i), sideUv(q[2], i + 1), sideUv(q[3], i)], out);
        for (const s of [1, -1]) {
            // A facet standing on the girdle edge, its apex on the table corner between…
            const up: V3[] = [g(i, s * yg), g(i + 1, s * yg), t(i + 1, s * yt)];
            b.flat([up[0], up[1], up[2]], [sideUv(up[0], i), sideUv(up[1], i + 1), sideUv(up[2], i + 0.5)], centroid(up));
            // …and one hanging from the table edge, its apex on the girdle corner.
            const down: V3[] = [t(i + 1, s * yt), t(i + 2, s * yt), g(i + 1, s * yg)];
            b.flat([down[0], down[1], down[2]], [sideUv(down[0], i + 0.5), sideUv(down[1], i + 1.5), sideUv(down[2], i + 1)], centroid(down));
        }
    }
    const table = (y: number, sign: number) => {
        const uv = (p: V3): V2 => [0.5 + p[0] / (2 * Rt), 0.5 - (sign * p[2]) / (2 * Rt)];
        const c: V3 = [0, y, 0];
        for (let i = 0; i < 8; i++) {
            const p: [V3, V3, V3] = [c, t(i, y), t(i + 1, y)];
            b.flat(p, [uv(p[0]), uv(p[1]), uv(p[2])], [0, sign, 0]);
        }
    };
    b.group(1);
    table(yt, 1);
    b.group(2);
    table(-yt, -1);
    const geo = b.build();
    if (yaw) geo.rotateY(-yaw);
    return geo;
}

/**
 * The Gem's cut, the "Sims" shard: a six-sided crystal pointed at both ends.
 * The radius of its girdle and the heights of its upper point and its longer
 * lower one.
 */
export const GEM_SHARD = { sides: 6, radius: 0.17, top: 0.27, bottom: 0.43 };

/**
 * The Gem: a double-pointed crystal centred on its girdle, a pyramid of
 * `sides` faces up to one point and a longer one down to the other.
 * Non-indexed and flat-shaded, so every face catches the light on its own;
 * `aFacet` gives each face a fixed shade, alternating light and dark round
 * each point (offset between the two, so no seam lines up). Morph target 0
 * draws both points in to a squat nugget, so a mesh can grow the crystal out
 * of it with `morphTargetInfluences[0]` 1 → 0.
 */
export function gemShardGeometry(cut = GEM_SHARD): THREE.BufferGeometry {
    const { sides: n, radius, top, bottom } = cut;
    const faces = (length: number, girth: number): [V3, V3, V3][] => {
        const girdle: V3[] = Array.from({ length: n }, (_, i) => {
            const a = (i / n) * Math.PI * 2;
            return [Math.cos(a) * radius * girth, 0, Math.sin(a) * radius * girth];
        });
        const up: V3 = [0, top * length, 0];
        const down: V3 = [0, -bottom * length, 0];
        const out: [V3, V3, V3][] = [];
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            out.push([up, girdle[i], girdle[j]], [down, girdle[i], girdle[j]]);
        }
        return out;
    };
    const full = faces(1, 1);
    const nugget = faces(0.35, 0.9);
    // The crystal is convex round its centre, so a face points out when its
    // normal agrees with its centroid. Decided on the full crystal; the nugget
    // keeps the same vertex order.
    const flip = full.map(([a, b, c]) => {
        const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
        const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
        const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        return nx * (a[0] + b[0] + c[0]) + ny * (a[1] + b[1] + c[1]) + nz * (a[2] + b[2] + c[2]) < 0;
    });
    const positions = (list: [V3, V3, V3][]) => list.flatMap(([a, b, c], i) => (flip[i] ? [...a, ...c, ...b] : [...a, ...b, ...c]));
    const shade: number[] = [];
    for (let i = 0; i < n; i++) {
        const up = (i % 2 ? 0.85 : 0.3) + 0.1 * Math.sin(i * 2.3);
        const down = (i % 2 ? 0.2 : 0.7) + 0.1 * Math.cos(i * 1.7);
        shade.push(up, up, up, down, down, down);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions(full), 3));
    geo.setAttribute('aFacet', new THREE.Float32BufferAttribute(shade, 1));
    geo.morphAttributes['position'] = [new THREE.Float32BufferAttribute(positions(nugget), 3)];
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
}

/**
 * A die with chamfered edges and corners. Groups 0–5 are the faces in
 * BoxGeometry order (+X, −X, +Y, −Y, +Z, −Z), each with 0…1 UVs whose +v is
 * the glyph's up; group 6 is every chamfer.
 */
export function chamferedCube(size: number, chamfer: number): THREE.BufferGeometry {
    const h = size / 2;
    const a = h - chamfer;
    const axes: [V3, V3, V3][] = [
        [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
        [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
        [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
        [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    ];
    const b = new Builder();
    axes.forEach(([n, u, v], slot) => {
        b.group(slot);
        const p = (su: number, sv: number): V3 => [n[0] * h + u[0] * su * a + v[0] * sv * a, n[1] * h + u[1] * su * a + v[1] * sv * a, n[2] * h + u[2] * su * a + v[2] * sv * a];
        const uv = (su: number, sv: number): V2 => [(su + 1) / 2, (sv + 1) / 2];
        b.flat([p(-1, -1), p(1, -1), p(1, 1)], [uv(-1, -1), uv(1, -1), uv(1, 1)], n);
        b.flat([p(-1, -1), p(1, 1), p(-1, 1)], [uv(-1, -1), uv(1, 1), uv(-1, 1)], n);
    });
    b.group(6);
    const at = (i: number, j: number, k: number, vi: number, vj: number, vk: number): V3 => {
        const out = [0, 0, 0];
        out[i] = vi;
        out[j] = vj;
        out[k] = vk;
        return [out[0], out[1], out[2]];
    };
    // Twelve edge strips: between the faces on axes i and j, running along k.
    for (const [i, j, k] of [
        [0, 1, 2],
        [0, 2, 1],
        [1, 2, 0],
    ] as const) {
        for (const si of [1, -1]) {
            for (const sj of [1, -1]) {
                const q: V3[] = [at(i, j, k, si * h, sj * a, -a), at(i, j, k, si * h, sj * a, a), at(i, j, k, si * a, sj * h, a), at(i, j, k, si * a, sj * h, -a)];
                const out = at(i, j, k, si, sj, 0);
                b.flat([q[0], q[1], q[2]], [[0, 0], [1, 0], [1, 1]], out);
                b.flat([q[0], q[2], q[3]], [[0, 0], [1, 1], [0, 1]], out);
            }
        }
    }
    // Eight corner triangles.
    for (const sx of [1, -1]) {
        for (const sy of [1, -1]) {
            for (const sz of [1, -1]) {
                b.flat([[sx * h, sy * a, sz * a], [sx * a, sy * h, sz * a], [sx * a, sy * a, sz * h]], [[0, 0], [1, 0], [0.5, 1]], [sx, sy, sz]);
            }
        }
    }
    return b.build();
}

/** A rounded rectangle centred on the origin. */
export function roundedRectShape(w: number, d: number, r: number, path: THREE.Path = new THREE.Shape()): THREE.Path {
    const x = -w / 2;
    const y = -d / 2;
    r = Math.min(r, w / 2, d / 2);
    path.moveTo(x + r, y);
    path.lineTo(x + w - r, y);
    path.quadraticCurveTo(x + w, y, x + w, y + r);
    path.lineTo(x + w, y + d - r);
    path.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
    path.lineTo(x + r, y + d);
    path.quadraticCurveTo(x, y + d, x, y + d - r);
    path.lineTo(x, y + r);
    path.quadraticCurveTo(x, y, x + r, y);
    return path;
}

/**
 * A beveled slab (or, with `hole`, a frame) standing on y = 0, `w` × `d`
 * overall and `height` tall. Groups: 0 the top and bottom, 1 the sides and
 * bevels.
 */
export function beveledSlab(
    w: number,
    d: number,
    height: number,
    opts: { radius?: number; bevel?: number; hole?: { w: number; d: number; radius?: number } } = {}
): THREE.BufferGeometry {
    const bevel = Math.min(opts.bevel ?? 0.02, height / 2 - 0.001);
    const shape = roundedRectShape(w - 2 * bevel, d - 2 * bevel, Math.max(0.001, (opts.radius ?? 0.06) - bevel)) as THREE.Shape;
    if (opts.hole) {
        const hole = roundedRectShape(opts.hole.w + 2 * bevel, opts.hole.d + 2 * bevel, (opts.hole.radius ?? 0.04) + bevel, new THREE.Path());
        // Holes wind the other way.
        const points = hole.getPoints(6).reverse();
        shape.holes.push(new THREE.Path(points));
    }
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: height - 2 * bevel,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
        curveSegments: 6,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, bevel, 0);
    return geo;
}

/** A flat rounded-rectangle outline lying on y = 0, `width` wide. */
export function flatOutline(w: number, d: number, radius: number, width: number): THREE.BufferGeometry {
    const outer = roundedRectShape(w + width, d + width, radius + width / 2) as THREE.Shape;
    const inner = roundedRectShape(w - width, d - width, Math.max(0.001, radius - width / 2), new THREE.Path());
    outer.holes.push(new THREE.Path(inner.getPoints(6).reverse()));
    const geo = new THREE.ShapeGeometry(outer, 6);
    geo.rotateX(-Math.PI / 2);
    return geo;
}

/** A unit plane lying flat (normal +y). */
export function flatPlane(): THREE.PlaneGeometry {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    return geo;
}
