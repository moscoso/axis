import * as THREE from 'three';
import { TILE_TOP } from './layout';

/** One projected ray: where it runs, how strongly to draw it, and whether it ends against a wall. */
export interface RayLine {
    from: THREE.Vector3;
    to: THREE.Vector3;
    color: THREE.ColorRepresentation;
    /** 0…1: how much the ray matters (it acts, conducts or is blocked). */
    strength: number;
    /** Ends against an enemy Atom: drawn with a bar across its end. */
    wall: boolean;
    /** Ends in an arrowhead: energy flowing toward `to` (a Seed's allies, drawn in). */
    arrow?: boolean;
}

/** A wave has eight rays, each a line and maybe a wall bar; a Seed's eight allies' lines may wrap (two legs) and end in a head of two strokes. */
const MAX = 40;
const Y = TILE_TOP + 0.22;

/**
 * The hovered move's wave, drawn as fine straight paths at the height the
 * live rays travel: through the source's own Atoms and up to the square each
 * ray stops on, with a bar where an enemy Atom blocks one. A Seed's are the
 * other way round: from each ally in to its square, with an arrowhead.
 * One instanced mesh; rebuilt only when the preview changes.
 */
export class RayPreview {
    readonly group = new THREE.Group();
    private readonly mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
    private time = 0;
    private readonly m = new THREE.Matrix4();
    private readonly q = new THREE.Quaternion();
    private readonly s = new THREE.Vector3();
    private readonly p = new THREE.Vector3();
    private readonly up = new THREE.Vector3(0, 1, 0);
    private readonly c = new THREE.Color();

    constructor() {
        const material = new THREE.MeshBasicMaterial({
            color: '#ffffff',
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, MAX);
        this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
        this.mesh.count = 0;
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 3;
        this.group.add(this.mesh);
    }

    set(lines: readonly RayLine[] | null): void {
        let n = 0;
        for (const line of lines ?? []) {
            if (n + 2 > MAX) break;
            const dx = line.to.x - line.from.x;
            const dz = line.to.z - line.from.z;
            const length = Math.hypot(dx, dz);
            if (length < 0.01) continue;
            const angle = Math.atan2(-dz, dx);
            this.q.setFromAxisAngle(this.up, angle);
            this.c.set(line.color).multiplyScalar(0.6 + 1.6 * line.strength);
            this.p.set((line.from.x + line.to.x) / 2, Y, (line.from.z + line.to.z) / 2);
            this.s.set(length, 0.014, 0.022 + 0.012 * line.strength);
            this.mesh.setMatrixAt(n, this.m.compose(this.p, this.q, this.s));
            this.mesh.setColorAt(n++, this.c);
            if (line.arrow) {
                // A head of two short strokes, swept back from the tip.
                for (const turn of [0.6, -0.6]) {
                    if (n >= MAX) break;
                    const back = angle + Math.PI + turn;
                    this.q.setFromAxisAngle(this.up, back);
                    this.p.set(line.to.x + Math.cos(back) * 0.09, Y, line.to.z - Math.sin(back) * 0.09);
                    this.s.set(0.2, 0.014, 0.03 + 0.012 * line.strength);
                    this.mesh.setMatrixAt(n, this.m.compose(this.p, this.q, this.s));
                    this.mesh.setColorAt(n++, this.c);
                }
            }
            if (line.wall) {
                this.q.setFromAxisAngle(this.up, angle + Math.PI / 2);
                this.p.set(line.to.x, Y, line.to.z);
                this.s.set(0.46, 0.03, 0.05);
                this.mesh.setMatrixAt(n, this.m.compose(this.p, this.q, this.s));
                this.mesh.setColorAt(n++, this.c.multiplyScalar(1.3));
            }
        }
        this.mesh.count = n;
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }

    tick(dt: number, reducedMotion: boolean): void {
        if (!this.mesh.count) return;
        if (!reducedMotion) this.time += dt;
        this.mesh.material.opacity = 0.42 + (reducedMotion ? 0.08 : 0.14 * Math.sin(this.time * 4.5));
    }

    dispose(): void {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.mesh.dispose();
    }
}
