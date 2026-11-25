import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RIFT_HALF, RIFT_X } from './layout';
import { glowTexture, labelTexture, PALETTE } from './textures';
import { Animator, ease } from './tween';

const ORB_Y = 0.52;
const LIGHT = new THREE.Color(PALETTE.light);
const DARK = new THREE.Color(PALETTE.dark);
const NEUTRAL = new THREE.Color('#ffffff');

/**
 * The Rift: a channel along the board's left edge from Dark's end (far) to
 * Light's end (near), with an orb that slides one notch per Overflow or
 * Shatter and an energy trail back to the centre.
 */
export class RiftView {
    readonly group = new THREE.Group();
    private readonly notches = new THREE.Group();
    private readonly orb: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
    private readonly orbGlow: THREE.Sprite;
    private readonly orbLight: THREE.PointLight;
    private readonly ghost: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
    private readonly fill: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
    private readonly ends: Record<'light' | 'dark', { crystal: THREE.Mesh; mat: THREE.MeshStandardMaterial; light: THREE.PointLight }>;
    private target = 0;
    private value = 0;
    private time = 0;
    private flash = 0;

    constructor() {
        const channel = new THREE.Mesh(
            new RoundedBoxGeometry(0.56, 0.26, RIFT_HALF * 2 + 0.7, 3, 0.08),
            new THREE.MeshStandardMaterial({ color: '#0b1029', metalness: 0.6, roughness: 0.4 })
        );
        channel.position.set(RIFT_X, 0.13, 0);
        channel.receiveShadow = true;
        channel.castShadow = true;
        this.group.add(channel, this.notches);

        this.fill = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.03, 1),
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 })
        );
        this.fill.position.set(RIFT_X, 0.275, 0);
        this.group.add(this.fill);

        this.orb = new THREE.Mesh(
            new THREE.SphereGeometry(0.19, 32, 16),
            new THREE.MeshStandardMaterial({ color: '#8a8fa8', emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.2 })
        );
        this.orbGlow = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
        );
        this.orbGlow.scale.setScalar(0.8);
        this.orbLight = new THREE.PointLight('#ffffff', 2, 2.6, 1.6);
        this.orb.add(this.orbGlow, this.orbLight);
        this.orb.position.set(RIFT_X, ORB_Y, 0);
        this.group.add(this.orb);

        this.ghost = new THREE.Mesh(
            new THREE.SphereGeometry(0.2, 20, 10),
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, wireframe: true, depthWrite: false })
        );
        this.ghost.visible = false;
        this.group.add(this.ghost);

        const end = (side: 'light' | 'dark') => {
            const color = side === 'light' ? LIGHT : DARK;
            const mat = new THREE.MeshStandardMaterial({
                color: side === 'light' ? '#a89e88' : '#2a1a5c',
                emissive: color,
                emissiveIntensity: 0.4,
                metalness: side === 'dark' ? 0.7 : 0.2,
                roughness: 0.2,
                flatShading: true,
            });
            const crystal = new THREE.Mesh(
                side === 'light' ? new THREE.IcosahedronGeometry(0.24, 0) : new THREE.OctahedronGeometry(0.26, 0),
                mat
            );
            const z = (side === 'light' ? 1 : -1) * (RIFT_HALF + 0.55);
            crystal.position.set(RIFT_X, 0.55, z);
            crystal.castShadow = true;
            const light = new THREE.PointLight(color, 1, 2.5, 1.6);
            light.position.set(RIFT_X, 0.7, z);
            this.group.add(crystal, light);
            return { crystal, mat, light };
        };
        this.ends = { light: end('light'), dark: end('dark') };
    }

    zFor(value: number): number {
        return (value / this.target) * RIFT_HALF;
    }

    /** Where energy should fly to reach the orb. */
    orbPosition(): THREE.Vector3 {
        return this.orb.position.clone();
    }

    setTarget(target: number): void {
        if (target === this.target) return;
        this.target = target;
        for (const child of [...this.notches.children]) {
            this.notches.remove(child);
            if (child instanceof THREE.Mesh) {
                child.geometry.dispose();
                const material = child.material as THREE.MeshBasicMaterial;
                material.map?.dispose();
                material.dispose();
            }
        }
        const geo = new THREE.BoxGeometry(0.34, 0.03, 0.05);
        for (let v = -target; v <= target; v++) {
            const color = v === 0 ? NEUTRAL : v > 0 ? LIGHT : DARK;
            const mat = new THREE.MeshBasicMaterial({
                color: color.clone().multiplyScalar(v === 0 ? 1.2 : 0.55),
            });
            const notch = new THREE.Mesh(geo, mat);
            notch.position.set(RIFT_X, 0.265, this.zFor(v));
            if (Math.abs(v) === target) notch.scale.set(1.4, 1, 1.6);
            this.notches.add(notch);
        }
        const label = (text: string, side: 'light' | 'dark', z: number) => {
            const map = labelTexture(text, side === 'light' ? PALETTE.light : PALETTE.dark, 80);
            const aspect = (map.userData as { aspect: number }).aspect;
            const mesh = new THREE.Mesh(
                new THREE.PlaneGeometry(0.34 * aspect, 0.34),
                new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
            );
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set(RIFT_X, 0.02, z);
            this.notches.add(mesh);
        };
        label(`DARK ${target}`, 'dark', -(RIFT_HALF + 1.5));
        label(`LIGHT ${target}`, 'light', RIFT_HALF + 1.05);
        this.setValue(this.value);
    }

    setValue(value: number): void {
        this.value = value;
        this.orb.position.z = this.zFor(value);
        this.updateFill();
    }

    async moveTo(value: number, animator: Animator): Promise<void> {
        const from = this.value;
        this.value = value;
        const done = await animator.tween(0.45, k => {
            this.orb.position.z = this.zFor(from + (value - from) * k);
            this.updateFill();
        }, ease.outBack);
        if (done) this.flash = 1;
    }

    setPreview(value: number | null): void {
        this.ghost.visible = value !== null;
        if (value !== null) this.ghost.position.set(RIFT_X, ORB_Y, this.zFor(value));
    }

    private updateFill(): void {
        const z = this.orb.position.z;
        const len = Math.abs(z);
        this.fill.visible = len > 0.01;
        this.fill.scale.z = Math.max(0.001, len);
        this.fill.position.z = z / 2;
        this.fill.material.color.copy(z > 0 ? LIGHT : DARK).multiplyScalar(1.8);
    }

    tick(dt: number, reducedMotion: boolean): void {
        this.time += dt;
        this.flash = Math.max(0, this.flash - dt * 2);
        const lean = this.orb.position.z / RIFT_HALF;
        const color = NEUTRAL.clone().lerp(lean > 0 ? LIGHT : DARK, Math.min(1, Math.abs(lean) * 1.5));
        this.orb.material.emissive.copy(color);
        this.orb.material.emissiveIntensity = 0.55 + this.flash * 2.5;
        this.orbGlow.material.color.copy(color).multiplyScalar(0.25 + this.flash * 1.5);
        this.orbLight.color.copy(color);
        if (!reducedMotion) this.orb.position.y = ORB_Y + Math.sin(this.time * 2.2) * 0.04;
        for (const side of ['light', 'dark'] as const) {
            const toward = side === 'light' ? Math.max(0, lean) : Math.max(0, -lean);
            const e = this.ends[side];
            e.mat.emissiveIntensity = 0.12 + toward * 2;
            e.light.intensity = 0.6 + toward * 6;
            if (!reducedMotion) e.crystal.rotation.y += dt * (0.4 + toward * 2);
        }
    }
}
