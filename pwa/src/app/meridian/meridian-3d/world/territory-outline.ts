import * as THREE from 'three';
import { CELL } from './layout';

/**
 * Continuous lit outlines: one closed loop around each 4-connected group of
 * squares, inset and rounded at every corner (convex and concave), drawn as a
 * flat ribbon with a thin bright core and a soft halo. The same ribbon draws
 * the board's lit trim and the Axis lanes' pick rims.
 *
 * Loops are lists of corners in world (x, z), wound so that the inside lies
 * to the left of each edge in (x, z), i.e. along (−dz, dx).
 */
export type Loop = THREE.Vector2[];

/** Grid corner (i, j), i = column line 0–4, j = row line 0–4, in world (x, z). */
const corner = (i: number, j: number) => new THREE.Vector2((i - 2) * CELL, (j - 2) * CELL);

/** The outline of each 4-connected group of squares for which `inside(row, col)` holds. */
export function cellLoops(inside: (row: number, col: number) => boolean): Loop[] {
    const seen = new Set<number>();
    const loops: Loop[] = [];
    const isIn = (r: number, c: number) => r >= 0 && r < 4 && c >= 0 && c < 4 && inside(r, c);
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
            if (!isIn(r, c) || seen.has(r * 4 + c)) continue;
            // Flood the group.
            const group: [number, number][] = [];
            const stack: [number, number][] = [[r, c]];
            seen.add(r * 4 + c);
            while (stack.length) {
                const [cr, cc] = stack.pop()!;
                group.push([cr, cc]);
                for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                    const nr = cr + dr;
                    const nc = cc + dc;
                    if (isIn(nr, nc) && !seen.has(nr * 4 + nc)) {
                        seen.add(nr * 4 + nc);
                        stack.push([nr, nc]);
                    }
                }
            }
            const member = new Set(group.map(([gr, gc]) => gr * 4 + gc));
            const has = (gr: number, gc: number) => gr >= 0 && gr < 4 && gc >= 0 && gc < 4 && member.has(gr * 4 + gc);
            // Boundary edges, start corner → end corner, keyed by start (i + j * 5).
            const next = new Map<number, number>();
            const add = (i0: number, j0: number, i1: number, j1: number) => next.set(i0 + j0 * 5, i1 + j1 * 5);
            for (const [gr, gc] of group) {
                if (!has(gr - 1, gc)) add(gc, gr, gc + 1, gr);
                if (!has(gr, gc + 1)) add(gc + 1, gr, gc + 1, gr + 1);
                if (!has(gr + 1, gc)) add(gc + 1, gr + 1, gc, gr + 1);
                if (!has(gr, gc - 1)) add(gc, gr + 1, gc, gr);
            }
            // A group of at most four squares has no holes or pinches: one loop.
            const start = next.keys().next().value as number;
            const ring: number[] = [];
            let at = start;
            do {
                ring.push(at);
                at = next.get(at)!;
            } while (at !== start && ring.length <= 40);
            // Keep only the corners where the direction turns.
            const pts = ring.map(k => [k % 5, Math.floor(k / 5)]);
            const loop: Loop = [];
            for (let k = 0; k < pts.length; k++) {
                const [pi, pj] = pts[(k - 1 + pts.length) % pts.length];
                const [ci, cj] = pts[k];
                const [ni, nj] = pts[(k + 1) % pts.length];
                if ((ci - pi) * (nj - cj) - (cj - pj) * (ni - ci) !== 0) loop.push(corner(ci, cj));
            }
            loops.push(loop);
        }
    }
    return loops;
}

/** An axis-aligned rectangle as a loop (inside on the left, like `cellLoops`). */
export function rectLoop(cx: number, cz: number, halfX: number, halfZ: number): Loop {
    return [
        new THREE.Vector2(cx - halfX, cz - halfZ),
        new THREE.Vector2(cx + halfX, cz - halfZ),
        new THREE.Vector2(cx + halfX, cz + halfZ),
        new THREE.Vector2(cx - halfX, cz + halfZ),
    ];
}

export interface RibbonOptions {
    /** How far the line sits inside the loop (negative: outside). */
    inset: number;
    /** Corner radius after the inset. */
    radius: number;
    /** Half the ribbon's width, halo included. */
    halfWidth: number;
    y: number;
    /** Arc segments per rounded corner. */
    segments?: number;
}

/**
 * A flat ribbon along each loop, inset and with rounded corners. Attributes:
 * `aDist` (distance along the loop) and `aSide` (−1 outer edge … +1 inner).
 */
export function ribbonGeometry(loops: Loop[], o: RibbonOptions): THREE.BufferGeometry {
    const positions: number[] = [];
    const dist: number[] = [];
    const side: number[] = [];
    const index: number[] = [];
    const seg = o.segments ?? 8;
    const din = new THREE.Vector2();
    const dout = new THREE.Vector2();
    for (const loop of loops) {
        const n = loop.length;
        const path: THREE.Vector2[] = [];
        for (let k = 0; k < n; k++) {
            const prev = loop[(k - 1 + n) % n];
            const p = loop[k];
            const next = loop[(k + 1) % n];
            din.subVectors(p, prev).normalize();
            dout.subVectors(next, p).normalize();
            // Offset both edges inward: the corner moves along the sum of their inward normals.
            const q = new THREE.Vector2(p.x + (-din.y - dout.y) * o.inset, p.y + (din.x + dout.x) * o.inset);
            const r = o.radius;
            const cx = q.x - din.x * r + dout.x * r;
            const cy = q.y - din.y * r + dout.y * r;
            for (let s = 0; s <= seg; s++) {
                const phi = (s / seg) * (Math.PI / 2);
                const c = Math.cos(phi);
                const si = Math.sin(phi);
                path.push(new THREE.Vector2(cx - dout.x * r * c + din.x * r * si, cy - dout.y * r * c + din.y * r * si));
            }
        }
        const base = positions.length / 3;
        const m = path.length;
        let length = 0;
        const t = new THREE.Vector2();
        for (let k = 0; k < m; k++) {
            const p = path[k];
            if (k > 0) length += p.distanceTo(path[k - 1]);
            t.subVectors(path[(k + 1) % m], path[(k - 1 + m) % m]).normalize();
            // Inward normal (−tz, tx).
            const nx = -t.y;
            const nz = t.x;
            positions.push(p.x - nx * o.halfWidth, o.y, p.y - nz * o.halfWidth);
            positions.push(p.x + nx * o.halfWidth, o.y, p.y + nz * o.halfWidth);
            dist.push(length, length);
            side.push(-1, 1);
        }
        // Close the loop with a duplicated first pair so distance runs on unbroken.
        const p0 = path[0];
        length += p0.distanceTo(path[m - 1]);
        t.subVectors(path[1], path[m - 1]).normalize();
        positions.push(p0.x + t.y * o.halfWidth, o.y, p0.y - t.x * o.halfWidth);
        positions.push(p0.x - t.y * o.halfWidth, o.y, p0.y + t.x * o.halfWidth);
        dist.push(length, length);
        side.push(-1, 1);
        for (let k = 0; k < m; k++) {
            const a = base + k * 2;
            const b = a + 2;
            index.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1));
    geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    return geo;
}

const RIBBON_VERT = /* glsl */ `
    attribute float aDist;
    attribute float aSide;
    varying float vDist;
    varying float vSide;
    void main() {
        vDist = aDist;
        vSide = aSide;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const RIBBON_FRAG = /* glsl */ `
    uniform vec3 uColor;
    uniform float uIntensity;
    uniform float uEnergy;
    uniform float uTime;
    uniform float uCore;
    uniform float uHalo;
    uniform float uDash;
    varying float vDist;
    varying float vSide;
    void main() {
        float s = abs(vSide);
        float fw = fwidth(vSide) * 1.2;
        float core = 1.0 - smoothstep(uCore - fw, uCore + fw, s);
        float halo = 1.0 - s;
        halo = halo * halo * halo;
        // Energy runs along the line in bright packets.
        float run = 0.5 + 0.5 * sin(vDist * 6.0 - uTime * 5.0);
        run = run * run * run * run;
        float b = uIntensity * (1.0 + uEnergy * (0.5 + 2.2 * run));
        float dash = uDash > 0.0 ? mix(1.0, step(0.5, fract(vDist * uDash - uTime * 0.8)), 0.85) : 1.0;
        gl_FragColor = vec4(uColor * (core + halo * uHalo) * b * dash, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

export interface RibbonUniforms {
    [name: string]: THREE.IUniform;
    uColor: { value: THREE.Color };
    uIntensity: { value: number };
    uEnergy: { value: number };
    uTime: { value: number };
    uCore: { value: number };
    uHalo: { value: number };
    uDash: { value: number };
}

/** Additive material for `ribbonGeometry`: `core` is the bright line's share of the half-width. */
export function ribbonMaterial(color: THREE.ColorRepresentation, intensity = 1, core = 0.28, halo = 0.35): THREE.ShaderMaterial & { uniforms: RibbonUniforms } {
    const uniforms: RibbonUniforms = {
        uColor: { value: new THREE.Color(color) },
        uIntensity: { value: intensity },
        uEnergy: { value: 0 },
        uTime: { value: 0 },
        uCore: { value: core },
        uHalo: { value: halo },
        uDash: { value: 0 },
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
    });
    return material as THREE.ShaderMaterial & { uniforms: RibbonUniforms };
}
