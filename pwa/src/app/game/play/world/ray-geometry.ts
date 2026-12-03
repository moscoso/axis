import * as THREE from 'three';
import { Axis, Position } from 'axis-models';
import { CELL, cellCenter } from './layout';
import { NOVA_COLOR } from './mark-colors';
import { FX_COLOR } from './textures';

/* Where a wave's rays run on the board, for the live rays and the hovered move's preview. */

/** The ray's color: the orthogonal (+) rays Grow, the diagonal (×) rays Hack; a nova's (Grow by tier) do both, every way, in gold. */
/** How many of the source's Cores and Atoms a ray passed through (they conduct it). */
export const conducted = Axis.passedThrough;

export const rayColor = (ray: Axis.WaveRay, nova = false): string => (nova ? NOVA_COLOR : ray.direction.row === 0 || ray.direction.col === 0 ? FX_COLOR.grow : FX_COLOR.hack);

/**
 * Where a ray's light should stop, in world (x, z): short of an enemy Atom's
 * face, on a Rune, at an empty square's centre, or at the board's edge. A ray
 * that wraps is measured as if the board went on past its edges (see
 * `rayLegs`), so its end may lie off the board.
 */
export function rayEnd(source: Position, ray: Axis.WaveRay, out = new THREE.Vector3()): THREE.Vector3 {
    const n = ray.path.length;
    const last = { row: source.row + ray.direction.row * n, col: source.col + ray.direction.col * n };
    out.copy(cellCenter(last));
    const len = Math.hypot(ray.direction.row, ray.direction.col);
    const dx = ray.direction.col / len;
    const dz = ray.direction.row / len;
    if (ray.end === 'edge') {
        // Off the board: run on to the edge of the last square (a stub when nothing conducted it).
        const reach = (CELL / 2) * Math.max(Math.abs(ray.direction.row), Math.abs(ray.direction.col)) * len;
        return out.set(out.x + dx * reach, out.y, out.z + dz * reach);
    }
    const back = ray.end === 'blocked' ? 0.34 : ray.end === 'empty' ? 0 : 0.16;
    return out.set(out.x - dx * back, out.y, out.z - dz * back);
}

/** Half the board's width: the squares' edges on each side of its centre. */
export const BOARD_HALF = 2 * CELL;

/** One straight stretch of a ray, from `start` along the whole ray. A ray that wraps round an edge runs as two or three. */
export interface RayLeg {
    from: THREE.Vector3;
    to: THREE.Vector3;
    start: number;
    length: number;
}

/**
 * A ray as straight stretches on the board. Laid out as if the board went on
 * past its edges, it is cut where it leaves the board and carried in from the
 * opposite edge, a board's width over (on a corner, on both axes at once).
 */
export function rayLegs(source: Position, ray: Axis.WaveRay): RayLeg[] {
    const legs: RayLeg[] = [];
    let from = cellCenter(source);
    let to = rayEnd(source, ray);
    let start = 0;
    const off = (v: THREE.Vector3, axis: 'x' | 'z') => Math.abs(v[axis]) > BOARD_HALF + 1e-6;
    for (let guard = 0; guard < 4; guard++) {
        // Where this stretch first leaves the board, if it does.
        let t = 1;
        let wraps = false;
        for (const axis of ['x', 'z'] as const) {
            const d = to[axis] - from[axis];
            if (!off(to, axis) || d === 0) continue;
            const at = (Math.sign(to[axis]) * BOARD_HALF - from[axis]) / d;
            if (at < t) t = at;
            wraps = true;
        }
        const exit = from.clone().lerp(to, t);
        const length = from.distanceTo(exit);
        legs.push({ from, to: exit, start, length });
        if (!wraps) break;
        start += length;
        const shift = new THREE.Vector3();
        for (const axis of ['x', 'z'] as const) {
            if (off(to, axis) && Math.abs(exit[axis]) >= BOARD_HALF - 1e-6) shift[axis] = -Math.sign(to[axis]) * 4 * CELL;
        }
        from = exit.clone().add(shift);
        to = to.clone().add(shift);
    }
    return legs;
}
