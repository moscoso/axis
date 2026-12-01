import * as THREE from 'three';

/** A theme's reflected sky: its zenith, horizon and ground, and a sun. */
export interface SkyRoomOptions {
    zenith: string;
    horizon: string;
    ground: string;
    sun: string;
    sunIntensity: number;
}

/**
 * A scene to bake the reflection environment from (in place of the neutral
 * studio): a sky gradient from the zenith to a bright horizon and down to the
 * ground's glow, with a warm sun toward the key light. Polished marble and
 * gold then reflect a sky, which is most of what makes them read as marble
 * and gold. Release it once baked.
 */
export class SkyRoom extends THREE.Scene {
    constructor(o: SkyRoomOptions, sunDirection: THREE.Vector3) {
        super();
        const geo = new THREE.SphereGeometry(50, 64, 32);
        const zenith = new THREE.Color(o.zenith);
        const horizon = new THREE.Color(o.horizon);
        const ground = new THREE.Color(o.ground);
        const c = new THREE.Color();
        const colors: number[] = [];
        const pos = geo.attributes['position'];
        for (let i = 0; i < pos.count; i++) {
            const h = pos.getY(i) / 50;
            if (h >= 0) c.copy(horizon).lerp(zenith, Math.pow(h, 0.55));
            else c.copy(horizon).lerp(ground, Math.pow(-h, 0.45));
            colors.push(c.r, c.g, c.b);
        }
        geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        this.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
        // The sun, and a softer glow around it.
        const at = sunDirection.clone().normalize().multiplyScalar(40);
        // Broad and not too bright: a small hot sun glints off gold edges hard enough to bloom.
        const sun = new THREE.Mesh(new THREE.SphereGeometry(3.6, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(o.sun).multiplyScalar(o.sunIntensity) }));
        sun.position.copy(at);
        const glow = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(o.sun).multiplyScalar(o.sunIntensity * 0.12) }));
        glow.position.copy(at.multiplyScalar(1.05));
        this.add(sun, glow);
    }

    release(): void {
        this.traverse(o => {
            if (!(o instanceof THREE.Mesh)) return;
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
        });
    }
}
