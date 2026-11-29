import * as THREE from 'three';

/**
 * Small procedural geometry builders for the celestial environment. Polygons
 * are lists of world (x, z) points; all builders produce flat-shaded facets
 * (crisp stone and metal edges) with world-unit UVs.
 */

export type Poly = THREE.Vector2[];

/** A rectangle in the xz plane with its corners cut by `c` (an elongated octagon). */
export function chamferRect(minX: number, maxX: number, minZ: number, maxZ: number, c: number): Poly {
    const V = (x: number, z: number) => new THREE.Vector2(x, z);
    return [
        V(minX + c, maxZ),
        V(maxX - c, maxZ),
        V(maxX, maxZ - c),
        V(maxX, minZ + c),
        V(maxX - c, minZ),
        V(minX + c, minZ),
        V(minX, minZ + c),
        V(minX, maxZ - c),
    ];
}

/** Scales a polygon about its centroid (separately in x and z). */
export function scalePoly(poly: Poly, sx: number, sz = sx): Poly {
    const c = poly.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(poly.length);
    return poly.map(p => new THREE.Vector2(c.x + (p.x - c.x) * sx, c.y + (p.y - c.y) * sz));
}

/** Grows (positive) or shrinks (negative) a convex polygon by `d`, keeping its edges parallel. */
export function offsetPoly(poly: Poly, d: number): Poly {
    const n = poly.length;
    const area = poly.reduce((s, p, i) => s + p.x * poly[(i + 1) % n].y - poly[(i + 1) % n].x * p.y, 0);
    const sign = area > 0 ? 1 : -1;
    return poly.map((p, i) => {
        const prev = poly[(i + n - 1) % n];
        const next = poly[(i + 1) % n];
        const e0 = new THREE.Vector2().subVectors(p, prev).normalize();
        const e1 = new THREE.Vector2().subVectors(next, p).normalize();
        // Outward normals of the two edges meeting at p.
        const n0 = new THREE.Vector2(e0.y, -e0.x).multiplyScalar(sign);
        const n1 = new THREE.Vector2(e1.y, -e1.x).multiplyScalar(sign);
        const bis = n0.clone().add(n1).normalize();
        const k = d / Math.max(0.2, bis.dot(n0));
        return p.clone().addScaledVector(bis, k);
    });
}

class Builder {
    readonly pos: number[] = [];
    readonly nrm: number[] = [];
    readonly uv: number[] = [];

    /** Adds a triangle, flipping it if needed so it faces `outward`. */
    tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ua: number[], ub: number[], uc: number[], outward: THREE.Vector3): void {
        const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
        if (n.lengthSq() < 1e-12) return;
        if (n.dot(outward) < 0) {
            [b, c] = [c, b];
            [ub, uc] = [uc, ub];
            n.negate();
        }
        n.normalize();
        for (const [p, t] of [
            [a, ua],
            [b, ub],
            [c, uc],
        ] as [THREE.Vector3, number[]][]) {
            this.pos.push(p.x, p.y, p.z);
            this.nrm.push(n.x, n.y, n.z);
            this.uv.push(t[0], t[1]);
        }
    }

    get count(): number {
        return this.pos.length / 3;
    }

    build(groups?: { start: number; count: number; material: number }[]): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
        for (const gr of groups ?? []) g.addGroup(gr.start, gr.count, gr.material);
        g.computeBoundingSphere();
        return g;
    }
}

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

function capTriangles(b: Builder, poly: Poly, y: number, facing: THREE.Vector3): void {
    const contour = poly.map(p => new THREE.Vector2(p.x, p.y));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [i, j, k] of tris) {
        const v = [poly[i], poly[j], poly[k]];
        b.tri(
            new THREE.Vector3(v[0].x, y, v[0].y),
            new THREE.Vector3(v[1].x, y, v[1].y),
            new THREE.Vector3(v[2].x, y, v[2].y),
            [v[0].x, v[0].y],
            [v[1].x, v[1].y],
            [v[2].x, v[2].y],
            facing
        );
    }
}

/**
 * A prism lofted between two convex polygons with the same number of points:
 * `top` at `yTop` and `bottom` at `yBottom`. Groups: 0 = sides, 1 = caps.
 */
export function loftPrism(top: Poly, yTop: number, bottom: Poly, yBottom: number, caps: { top?: boolean; bottom?: boolean } = {}): THREE.BufferGeometry {
    const b = new Builder();
    const n = top.length;
    const center = top.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(n);
    let u = 0;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const t0 = new THREE.Vector3(top[i].x, yTop, top[i].y);
        const t1 = new THREE.Vector3(top[j].x, yTop, top[j].y);
        const b0 = new THREE.Vector3(bottom[i].x, yBottom, bottom[i].y);
        const b1 = new THREE.Vector3(bottom[j].x, yBottom, bottom[j].y);
        const mid = new THREE.Vector2().addVectors(top[i], top[j]).multiplyScalar(0.5);
        const out = new THREE.Vector3(mid.x - center.x, 0, mid.y - center.y).normalize();
        const len = top[i].distanceTo(top[j]);
        b.tri(t0, t1, b1, [u, yTop], [u + len, yTop], [u + len, yBottom], out);
        b.tri(t0, b1, b0, [u, yTop], [u + len, yBottom], [u, yBottom], out);
        u += len;
    }
    const sides = b.count;
    if (caps.top !== false) capTriangles(b, top, yTop, UP);
    if (caps.bottom) capTriangles(b, bottom, yBottom, DOWN);
    return b.build([
        { start: 0, count: sides, material: 0 },
        { start: sides, count: b.count - sides, material: 1 },
    ]);
}

/**
 * A slab whose top face is exactly `poly` at `yTop`: a chamfer of `bevel` down
 * to the walls (grown by `bevel`), walls down to `height`, and a smaller
 * chamfer back in underneath. Groups: 0 = top face, 1 = everything else.
 * `bottom` adds a bottom face.
 */
export function bevelSlab(poly: Poly, yTop: number, height: number, bevel: number, bottomBevel = bevel * 0.6, bottom = false): THREE.BufferGeometry {
    const b = new Builder();
    capTriangles(b, poly, yTop, UP);
    const top = b.count;
    const wall = offsetPoly(poly, bevel);
    const under = offsetPoly(wall, -bottomBevel);
    const yBottom = yTop - height;
    const bands: [Poly, number, Poly, number][] = [
        [poly, yTop, wall, yTop - bevel],
        [wall, yTop - bevel, wall, yBottom + bottomBevel],
        [wall, yBottom + bottomBevel, under, yBottom],
    ];
    const n = poly.length;
    const center = poly.reduce((a, p) => a.add(p), new THREE.Vector2()).divideScalar(n);
    for (const [pa, ya, pb, yb] of bands) {
        if (Math.abs(ya - yb) < 1e-5) continue;
        let u = 0;
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const a0 = new THREE.Vector3(pa[i].x, ya, pa[i].y);
            const a1 = new THREE.Vector3(pa[j].x, ya, pa[j].y);
            const b0 = new THREE.Vector3(pb[i].x, yb, pb[i].y);
            const b1 = new THREE.Vector3(pb[j].x, yb, pb[j].y);
            const mid = new THREE.Vector2().addVectors(pa[i], pa[j]).multiplyScalar(0.5);
            const out = new THREE.Vector3(mid.x - center.x, 0, mid.y - center.y).normalize();
            const len = pb[i].distanceTo(pb[j]);
            b.tri(a0, a1, b1, [u, ya], [u + len, ya], [u + len, yb], out);
            b.tri(a0, b1, b0, [u, ya], [u + len, yb], [u, yb], out);
            u += len;
        }
    }
    if (bottom) capTriangles(b, under, yBottom, DOWN);
    return b.build([
        { start: 0, count: top, material: 0 },
        { start: top, count: b.count - top, material: 1 },
    ]);
}

/** A flat band between two polygons with matching points, facing up, at height `y`. */
export function flatBand(outer: Poly, inner: Poly, y: number): THREE.BufferGeometry {
    const b = new Builder();
    const n = outer.length;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const o0 = new THREE.Vector3(outer[i].x, y, outer[i].y);
        const o1 = new THREE.Vector3(outer[j].x, y, outer[j].y);
        const i0 = new THREE.Vector3(inner[i].x, y, inner[i].y);
        const i1 = new THREE.Vector3(inner[j].x, y, inner[j].y);
        b.tri(o0, o1, i1, [o0.x, o0.z], [o1.x, o1.z], [i1.x, i1.z], UP);
        b.tri(o0, i1, i0, [o0.x, o0.z], [i1.x, i1.z], [i0.x, i0.z], UP);
    }
    return b.build();
}

/** One edge of a revolved profile: (r, y) points listed counter-clockwise, and its material. */
export interface ProfilePoint {
    r: number;
    y: number;
    /** Material of the edge from this point to the next. */
    m?: number;
}

/**
 * Revolves a closed (or open) cross-section around the y axis: each profile
 * edge becomes a band with its own flat normal, so chamfers stay crisp.
 * uv.x runs 0…`uRepeat` around the ring, uv.y along the profile.
 * Groups follow the edges' materials.
 */
export function revolve(profile: ProfilePoint[], segments: number, closed = true, uRepeat = 1): THREE.BufferGeometry {
    const edges: [ProfilePoint, ProfilePoint, number][] = [];
    let v = 0;
    const count = closed ? profile.length : profile.length - 1;
    for (let i = 0; i < count; i++) {
        const a = profile[i];
        const b = profile[(i + 1) % profile.length];
        edges.push([a, b, v]);
        v += Math.hypot(b.r - a.r, b.y - a.y);
    }
    const materials = [...new Set(edges.map(([a]) => a.m ?? 0))].sort((x, y) => x - y);
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    const geo = new THREE.BufferGeometry();
    for (const m of materials) {
        const start = pos.length / 3;
        for (const [a, b, v0] of edges) {
            if ((a.m ?? 0) !== m) continue;
            const tr = b.r - a.r;
            const ty = b.y - a.y;
            const len = Math.hypot(tr, ty) || 1;
            const nr = ty / len;
            const ny = -tr / len;
            const v1 = v0 + len;
            for (let s = 0; s < segments; s++) {
                const p0 = (s / segments) * Math.PI * 2;
                const p1 = ((s + 1) / segments) * Math.PI * 2;
                const c0 = Math.cos(p0);
                const s0 = Math.sin(p0);
                const c1 = Math.cos(p1);
                const s1 = Math.sin(p1);
                const u0 = (s / segments) * uRepeat;
                const u1 = ((s + 1) / segments) * uRepeat;
                // A0 B0 A1, B0 B1 A1 (front faces outward for a counter-clockwise profile).
                const quad: [number, number, number, number, number, number][] = [
                    [a.r * c0, a.y, a.r * s0, c0, s0, u0],
                    [b.r * c0, b.y, b.r * s0, c0, s0, u0],
                    [a.r * c1, a.y, a.r * s1, c1, s1, u1],
                    [b.r * c0, b.y, b.r * s0, c0, s0, u0],
                    [b.r * c1, b.y, b.r * s1, c1, s1, u1],
                    [a.r * c1, a.y, a.r * s1, c1, s1, u1],
                ];
                const vs = [v0, v1, v0, v1, v1, v0];
                quad.forEach(([x, y, z, c, sn, u], k) => {
                    pos.push(x, y, z);
                    nrm.push(nr * c, ny, nr * sn);
                    uv.push(u, vs[k]);
                });
            }
        }
        geo.addGroup(start, pos.length / 3 - start, m);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    return geo;
}

/**
 * A jagged obsidian shard: an icosahedron stretched along y, its corners pushed
 * in, out and sideways, flat shaded.
 */
export function rockGeometry(random: () => number, detail = 0, roughness = 0.35): THREE.BufferGeometry {
    const base = new THREE.IcosahedronGeometry(1, detail);
    const p = base.getAttribute('position') as THREE.BufferAttribute;
    // Vertices are duplicated per face; move equal positions equally.
    const moved = new Map<string, [number, number, number]>();
    for (let i = 0; i < p.count; i++) {
        const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
        if (!moved.has(k)) {
            const s = 1 - roughness / 2 + random() * roughness;
            const j = roughness * 0.6;
            moved.set(k, [
                (p.getX(i) * s + (random() - 0.5) * j) * 0.7,
                (p.getY(i) * s + (random() - 0.5) * j) * 1.6,
                (p.getZ(i) * s + (random() - 0.5) * j) * 0.85,
            ]);
        }
        const [x, y, z] = moved.get(k)!;
        p.setXYZ(i, x, y, z);
    }
    base.computeVertexNormals();
    return base;
}
