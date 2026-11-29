import * as THREE from 'three';
import { TILE_TOP } from './layout';
import { Animator, ease } from './tween';

interface Item {
    /** Returns false when finished. */
    update(dt: number): boolean;
    dispose(): void;
}

const GRAVITY = -9.5;

/**
 * Short-lived effects: pulse rings, charge beams, strikes, motes that carry
 * energy to the Force track, spark bursts and shatter fragments. Everything here is
 * decoration; `clear` drops it all when an animation is cancelled.
 */
export class Fx {
    readonly group = new THREE.Group();
    private items: Item[] = [];
    private readonly planeGeo = new THREE.PlaneGeometry(1, 1);
    private readonly boxGeo = new THREE.BoxGeometry(1, 1, 1);
    private readonly shardGeo = new THREE.TetrahedronGeometry(0.11, 0);

    constructor(
        private readonly glow: THREE.Texture,
        private readonly ring: THREE.Texture
    ) {}

    tick(dt: number): void {
        if (!this.items.length) return;
        const alive: Item[] = [];
        for (const item of this.items) {
            if (item.update(dt)) alive.push(item);
            else item.dispose();
        }
        this.items = alive;
    }

    clear(): void {
        for (const item of this.items) item.dispose();
        this.items = [];
    }

    private additive(color: THREE.ColorRepresentation, map?: THREE.Texture, boost = 1): THREE.MeshBasicMaterial {
        return new THREE.MeshBasicMaterial({
            color: new THREE.Color(color).multiplyScalar(boost),
            ...(map ? { map } : {}),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
    }

    /** A flat ring expanding from `at` to `radius`. */
    async ringWave(at: THREE.Vector3, color: THREE.ColorRepresentation, radius: number, animator: Animator, seconds = 0.55): Promise<void> {
        const mat = this.additive(color, this.ring, 2.2);
        const mesh = new THREE.Mesh(this.planeGeo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.copy(at).setY(TILE_TOP + 0.03);
        mesh.renderOrder = 3;
        this.group.add(mesh);
        try {
            await animator.tween(seconds, (k, t) => {
                mesh.scale.setScalar(0.3 + radius * 2 * k);
                mat.opacity = 1 - t * t;
            });
        } finally {
            this.group.remove(mesh);
            mat.dispose();
        }
    }

    /** A glowing bar that shoots from `from` to `to`, then fades. */
    async beam(
        from: THREE.Vector3,
        to: THREE.Vector3,
        color: THREE.ColorRepresentation,
        animator: Animator,
        opts: { width?: number; seconds?: number; y?: number } = {}
    ): Promise<void> {
        const width = opts.width ?? 0.09;
        const y = opts.y ?? TILE_TOP + 0.22;
        const a = from.clone().setY(y);
        const b = to.clone().setY(y);
        const dir = b.clone().sub(a);
        const length = dir.length();
        const mat = this.additive(color, undefined, 2.8);
        const mesh = new THREE.Mesh(this.boxGeo, mat);
        mesh.rotation.y = Math.atan2(-dir.z, dir.x);
        mesh.renderOrder = 3;
        this.group.add(mesh);
        try {
            await animator.tween(opts.seconds ?? 0.32, (k, t) => {
                const head = Math.min(1, k * 1.6);
                const tail = Math.max(0, (t - 0.45) / 0.55);
                const len = Math.max(0.001, (head - tail) * length);
                mesh.scale.set(len, width, width);
                const mid = (head + tail) / 2;
                mesh.position.copy(a).addScaledVector(dir, mid);
                mat.opacity = 1 - tail * 0.6;
            }, ease.linear);
        } finally {
            this.group.remove(mesh);
            mat.dispose();
        }
    }

    /**
     * A pulse ray (v3.5): a bright head with a short comet tail that travels
     * from `from` to `to` at a steady speed, then fades where it stopped.
     * Resolves when the head arrives (true) or the animation is cancelled
     * (false); `onHead` gets the head's progress, 0…1, every frame.
     */
    async ray(
        from: THREE.Vector3,
        to: THREE.Vector3,
        color: THREE.ColorRepresentation,
        animator: Animator,
        opts: { seconds: number; width?: number; y?: number; strength?: number; fade?: number; trail?: number; onHead?: (k: number) => void }
    ): Promise<boolean> {
        const width = opts.width ?? 0.08;
        const strength = opts.strength ?? 1;
        const a = from.clone().setY(opts.y ?? TILE_TOP + 0.24);
        const dir = to.clone().setY(a.y).sub(a);
        const length = Math.max(0.001, dir.length());
        const trail = Math.min(1, (opts.trail ?? 0.9) / length);
        const mat = this.additive(color, undefined, 2.6 * strength);
        const bar = new THREE.Mesh(this.boxGeo, mat);
        bar.rotation.y = Math.atan2(-dir.z, dir.x);
        bar.renderOrder = 3;
        const headMat = new THREE.SpriteMaterial({
            map: this.glow,
            color: new THREE.Color(color).multiplyScalar(2.4 * strength),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const head = new THREE.Sprite(headMat);
        const headSize = 0.42 * Math.max(0.6, strength);
        head.scale.setScalar(headSize);
        head.renderOrder = 4;
        this.group.add(bar, head);
        const span = (tail: number, front: number) => {
            bar.scale.set(Math.max(0.001, (front - tail) * length), width, width);
            bar.position.copy(a).addScaledVector(dir, (front + tail) / 2);
        };
        const remove = () => {
            this.group.remove(bar, head);
            mat.dispose();
            headMat.dispose();
        };
        const arrived = await animator.tween(
            opts.seconds,
            k => {
                span(Math.max(0, k - trail), k);
                head.position.copy(a).addScaledVector(dir, k);
                opts.onHead?.(k);
            },
            ease.linear
        );
        if (!arrived) {
            remove();
            return false;
        }
        // Where it stopped, the tail catches up and the light fades.
        const fade = opts.fade ?? 0.25;
        const tail0 = Math.max(0, 1 - trail);
        let age = 0;
        this.items.push({
            update: dt => {
                age += dt;
                const t = Math.min(1, age / fade);
                span(tail0 + (1 - tail0) * t, 1);
                mat.opacity = 1 - t;
                headMat.opacity = 1 - t;
                head.scale.setScalar(headSize * (1 + 0.6 * t));
                return t < 1;
            },
            dispose: remove,
        });
        return true;
    }

    /** An × slash at `at`: the mark of a diagonal hit. */
    async cross(at: THREE.Vector3, color: THREE.ColorRepresentation, animator: Animator, size = 0.7): Promise<void> {
        const mat = this.additive(color, undefined, 3);
        const bars = [Math.PI / 4, -Math.PI / 4].map(r => {
            const m = new THREE.Mesh(this.boxGeo, mat);
            m.rotation.y = r;
            m.position.copy(at).setY(TILE_TOP + 0.3);
            m.renderOrder = 3;
            this.group.add(m);
            return m;
        });
        try {
            await animator.tween(0.36, (k, t) => {
                for (const m of bars) m.scale.set(size * Math.min(1, k * 1.8), 0.05, 0.07);
                mat.opacity = t < 0.5 ? 1 : 1 - (t - 0.5) * 2;
            }, ease.linear);
        } finally {
            for (const m of bars) this.group.remove(m);
            mat.dispose();
        }
    }

    /** A spark of energy flying on an arc from `from` to `to`, trailing glitter. */
    async mote(from: THREE.Vector3, to: THREE.Vector3, color: THREE.ColorRepresentation, animator: Animator, seconds = 0.5): Promise<void> {
        const mat = new THREE.SpriteMaterial({
            map: this.glow,
            color: new THREE.Color(color).multiplyScalar(2.5),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.scale.setScalar(0.6);
        this.group.add(sprite);
        const mid = from.clone().lerp(to, 0.5);
        mid.y = Math.max(from.y, to.y) + 1.6;
        const p = new THREE.Vector3();
        let trail = 0;
        try {
            await animator.tween(seconds, (k, t) => {
                const u = 1 - k;
                p.set(0, 0, 0)
                    .addScaledVector(from, u * u)
                    .addScaledVector(mid, 2 * u * k)
                    .addScaledVector(to, k * k);
                sprite.position.copy(p);
                trail += 1;
                if (trail % 3 === 0 && t < 0.95) this.sparks(p, color, 3, 0.6, 0.35);
            }, ease.inOutCubic);
        } finally {
            this.group.remove(sprite);
            mat.dispose();
        }
    }

    /** A soft flash of light at `at`. */
    flash(at: THREE.Vector3, color: THREE.ColorRepresentation, size = 1.6, seconds = 0.45): void {
        const mat = new THREE.SpriteMaterial({
            map: this.glow,
            color: new THREE.Color(color).multiplyScalar(2.5),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.position.copy(at);
        this.group.add(sprite);
        let age = 0;
        this.items.push({
            update: dt => {
                age += dt;
                const t = Math.min(1, age / seconds);
                sprite.scale.setScalar(size * (0.4 + 0.6 * Math.sqrt(t)));
                mat.opacity = 1 - t;
                return t < 1;
            },
            dispose: () => {
                this.group.remove(sprite);
                mat.dispose();
            },
        });
    }

    /** A burst of glowing particles; with `toward`, they spray mostly that way (a ray glancing off a wall). */
    sparks(at: THREE.Vector3, color: THREE.ColorRepresentation, count = 18, speed = 2.2, life = 0.7, toward?: THREE.Vector3): void {
        const positions = new Float32Array(count * 3);
        const velocity: THREE.Vector3[] = [];
        for (let i = 0; i < count; i++) {
            positions.set([at.x, at.y, at.z], i * 3);
            const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).normalize();
            if (toward) v.addScaledVector(toward, 1.6).normalize();
            v.multiplyScalar(speed * (0.4 + Math.random() * 0.8));
            velocity.push(v);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
            map: this.glow,
            color: new THREE.Color(color).multiplyScalar(2),
            size: 0.16,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const points = new THREE.Points(geo, mat);
        this.group.add(points);
        let age = 0;
        this.items.push({
            update: dt => {
                age += dt;
                const attr = geo.getAttribute('position') as THREE.BufferAttribute;
                for (let i = 0; i < count; i++) {
                    const v = velocity[i];
                    v.y += GRAVITY * 0.35 * dt;
                    attr.setXYZ(i, attr.getX(i) + v.x * dt, Math.max(TILE_TOP, attr.getY(i) + v.y * dt), attr.getZ(i) + v.z * dt);
                }
                attr.needsUpdate = true;
                mat.opacity = Math.max(0, 1 - age / life);
                return age < life;
            },
            dispose: () => {
                this.group.remove(points);
                geo.dispose();
                mat.dispose();
            },
        });
    }

    /** Breaks a Rune into tumbling shards that bounce on the board and fade. */
    shatter(at: THREE.Vector3, materials: THREE.Material[], color: THREE.ColorRepresentation): void {
        const shards: { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3 }[] = [];
        const mats = materials.map(m => {
            const c = m.clone();
            c.transparent = true;
            return c;
        });
        for (let i = 0; i < 16; i++) {
            const mesh = new THREE.Mesh(this.shardGeo, mats[i % mats.length]);
            mesh.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.5, Math.random() * 0.1, (Math.random() - 0.5) * 0.5));
            mesh.scale.setScalar(0.6 + Math.random() * 0.9);
            mesh.castShadow = true;
            const out = mesh.position.clone().sub(at).setY(0).normalize();
            const v = out.multiplyScalar(1.2 + Math.random() * 1.8).setY(2 + Math.random() * 2.5);
            const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(18);
            shards.push({ mesh, v, spin });
            this.group.add(mesh);
        }
        this.flash(at.clone().setY(at.y + 0.2), color, 2.4, 0.5);
        this.sparks(at, color, 26, 3, 0.8);
        let age = 0;
        const life = 1.2;
        this.items.push({
            update: dt => {
                age += dt;
                for (const s of shards) {
                    s.v.y += GRAVITY * dt;
                    s.mesh.position.addScaledVector(s.v, dt);
                    if (s.mesh.position.y < TILE_TOP + 0.05) {
                        s.mesh.position.y = TILE_TOP + 0.05;
                        s.v.y *= -0.35;
                        s.v.x *= 0.6;
                        s.v.z *= 0.6;
                        s.spin.multiplyScalar(0.6);
                    }
                    s.mesh.rotation.x += s.spin.x * dt;
                    s.mesh.rotation.y += s.spin.y * dt;
                    s.mesh.rotation.z += s.spin.z * dt;
                }
                const fade = Math.max(0, Math.min(1, (life - age) / 0.45));
                for (const m of mats) m.opacity = fade;
                return age < life;
            },
            dispose: () => {
                for (const s of shards) this.group.remove(s.mesh);
                for (const m of mats) m.dispose();
            },
        });
    }
}
