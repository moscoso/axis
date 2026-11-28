import * as THREE from 'three';
import { buildHousing, CoreUniforms, endPlate, gateMaterial, laneCore, SIDE_GLOW, sideLabel, TRACK_TOP } from './axis-parts';
import { channelMaterial, goldMaterial, roundedShape, slab } from './board-kit';
import { RIFT_HALF, RIFT_X } from './layout';
import { glowTexture } from './textures';
import { Animator, ease } from './tween';

const ORB_Y = TRACK_TOP + 0.24;
const SLOT_HW = 0.11;
const SLOT_HL = RIFT_HALF + 0.17;
const HOUSING_HALF_X = 0.42;
const HOUSING_HALF_Z = RIFT_HALF + 1.02;
const PLATE_Z0 = SLOT_HL + 0.09;
const PLATE_Z1 = HOUSING_HALF_Z - 0.1;
const NEUTRAL = new THREE.Color('#aab3e0');
const SIDES = ['light', 'dark'] as const;

/**
 * The Force track (the engine's Rift): one recessed channel in an obsidian
 * housing along the board's left edge, from Dark's end (far, violet plate) to
 * Light's end (near, pale gold plate). A crystal orb slides a notch per step
 * the Force moves (an Attack, a Warp, a Pass), with the lean glowing behind it.
 */
export class RiftView {
    readonly group = new THREE.Group();
    private readonly ticks = new THREE.Group();
    private readonly labels = new THREE.Group();
    private readonly time = { value: 0 };
    private readonly carriage = new THREE.Group();
    private readonly orb: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshStandardMaterial>;
    private readonly orbCore: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
    private readonly orbGlow: THREE.Sprite;
    private readonly orbLight: THREE.PointLight;
    private readonly ghost: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshBasicMaterial>;
    private readonly core: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial & { uniforms: CoreUniforms }>;
    private readonly gates: Record<'light' | 'dark', THREE.MeshStandardMaterial>;
    private readonly ends: Record<'light' | 'dark', { crystal: THREE.Mesh; mat: THREE.MeshStandardMaterial; light: THREE.PointLight }>;
    private target = 0;
    private value = 0;
    private z = 0;
    private lift = 0;
    private preview: number | null = null;
    private flash = 0;
    private readonly color = new THREE.Color();

    constructor() {
        this.group.add(buildHousing(RIFT_X, HOUSING_HALF_X, HOUSING_HALF_Z, [{ x: RIFT_X, halfW: SLOT_HW, halfL: SLOT_HL }]));
        const plateHalfX = HOUSING_HALF_X - 0.1;
        this.group.add(endPlate(RIFT_X, plateHalfX, 'light', PLATE_Z0, PLATE_Z1), endPlate(RIFT_X, plateHalfX, 'dark', -PLATE_Z0, -PLATE_Z1));
        this.core = laneCore(RIFT_X, SLOT_HL - 0.05, NEUTRAL, this.time);
        this.core.scale.x = 1.4;
        this.group.add(this.core, this.ticks, this.labels);

        // The zero line across the channel.
        const zero = new THREE.Mesh(
            new THREE.BoxGeometry(HOUSING_HALF_X * 2 - 0.14, 0.012, 0.03),
            new THREE.MeshStandardMaterial({ color: '#d9b26a', metalness: 1, roughness: 0.35, emissive: '#ffcf87', emissiveIntensity: 0.45 })
        );
        zero.position.set(RIFT_X, TRACK_TOP + 0.006, 0);
        this.group.add(zero);

        // Gates at the Forcebreak thresholds.
        const gateGeo = new THREE.BoxGeometry(SLOT_HW * 2 + 0.08, 0.016, 0.035);
        this.gates = { light: gateMaterial('light'), dark: gateMaterial('dark') };
        for (const side of ['light', 'dark'] as const) {
            const gate = new THREE.Mesh(gateGeo, this.gates[side]);
            gate.position.set(RIFT_X, TRACK_TOP + 0.008, (side === 'light' ? 1 : -1) * RIFT_HALF);
            this.group.add(gate);
        }

        // The orb rides a gunmetal carriage across the slot.
        const carriage = new THREE.Mesh(slab(roundedShape(0, 0, SLOT_HW + 0.05, 0.08, 0.04), -0.012, 0.03, 0.01), channelMaterial());
        carriage.castShadow = true;
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.014, 8, 28), goldMaterial());
        collar.rotation.x = -Math.PI / 2;
        collar.position.y = 0.038;
        const orbGeo = new THREE.IcosahedronGeometry(0.15, 1);
        this.orb = new THREE.Mesh(
            orbGeo,
            new THREE.MeshStandardMaterial({
                color: '#3a3f5c',
                emissive: '#ffffff',
                emissiveIntensity: 0.5,
                metalness: 0.3,
                roughness: 0.1,
                flatShading: true,
                transparent: true,
                opacity: 0.94,
            })
        );
        this.orb.castShadow = true;
        this.orbCore = new THREE.Mesh(orbGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
        this.orbCore.scale.setScalar(0.45);
        this.orbGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        this.orbGlow.scale.setScalar(0.75);
        this.orbLight = new THREE.PointLight('#ffffff', 1.6, 2.4, 1.6);
        this.orb.add(this.orbCore, this.orbGlow, this.orbLight);
        this.orb.position.y = ORB_Y - TRACK_TOP;
        this.carriage.add(carriage, collar, this.orb);
        this.carriage.position.set(RIFT_X, TRACK_TOP, 0);
        this.group.add(this.carriage);

        this.ghost = new THREE.Mesh(
            orbGeo,
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, wireframe: true, depthWrite: false, blending: THREE.AdditiveBlending })
        );
        this.ghost.visible = false;
        this.group.add(this.ghost);

        // Light's sun crystal and Dark's moon crystal stand on their plates.
        const end = (side: 'light' | 'dark') => {
            const color = SIDE_GLOW[side];
            const mat = new THREE.MeshStandardMaterial({
                color: side === 'light' ? '#8f8468' : '#2a1a5c',
                emissive: color,
                emissiveIntensity: 0.4,
                metalness: side === 'dark' ? 0.7 : 0.3,
                roughness: 0.2,
                flatShading: true,
            });
            const crystal = new THREE.Mesh(side === 'light' ? new THREE.IcosahedronGeometry(0.14, 0) : new THREE.OctahedronGeometry(0.16, 0), mat);
            const z = (side === 'light' ? 1 : -1) * (PLATE_Z1 - 0.17);
            crystal.position.set(RIFT_X, TRACK_TOP + 0.2, z);
            crystal.castShadow = true;
            const light = new THREE.PointLight(color, 1, 2.5, 1.6);
            light.position.set(RIFT_X, TRACK_TOP + 0.4, z);
            this.group.add(crystal, light);
            return { crystal, mat, light };
        };
        this.ends = { light: end('light'), dark: end('dark') };
    }

    /** The Force's position as shown (after any move already animated). */
    get current(): number {
        return this.value;
    }

    zFor(value: number): number {
        return this.target ? (value / this.target) * RIFT_HALF : 0;
    }

    /** Where energy should fly to reach the orb. */
    orbPosition(): THREE.Vector3 {
        return new THREE.Vector3(RIFT_X, ORB_Y + this.lift, this.z);
    }

    setTarget(target: number): void {
        if (target === this.target) return;
        this.target = target;
        for (const group of [this.ticks, this.labels]) {
            for (const child of [...group.children]) {
                group.remove(child);
                if (child instanceof THREE.Mesh) {
                    child.geometry.dispose();
                    const material = child.material as THREE.MeshBasicMaterial | THREE.MeshStandardMaterial;
                    if (material !== goldMaterial()) {
                        material.map?.dispose();
                        material.dispose();
                    }
                }
            }
        }
        const tickGeo = new THREE.BoxGeometry(0.04, 0.01, 0.018);
        for (let v = -target + 1; v < target; v++) {
            if (v === 0) continue;
            for (const s of [-1, 1]) {
                const tick = new THREE.Mesh(tickGeo, goldMaterial());
                tick.position.set(RIFT_X + s * (SLOT_HW + 0.045), TRACK_TOP + 0.004, this.zFor(v));
                this.ticks.add(tick);
            }
        }
        const label = (side: 'light' | 'dark', z: number) => {
            const mesh = sideLabel(side, `${side === 'light' ? 'LIGHT' : 'DARK'} ${target}`, 0.7);
            mesh.position.set(RIFT_X, TRACK_TOP + 0.014, z);
            this.labels.add(mesh);
        };
        label('dark', -(PLATE_Z0 + 0.13));
        label('light', PLATE_Z0 + 0.13);
        this.setValue(this.value);
    }

    setValue(value: number): void {
        this.value = value;
        this.z = this.zFor(value);
        this.lift = 0;
    }

    async moveTo(value: number, animator: Animator): Promise<void> {
        const from = this.z;
        const to = this.zFor(value);
        this.value = value;
        const done = await animator.tween(
            0.5,
            (k, t) => {
                this.z = from + (to - from) * k;
                this.lift = Math.sin(t * Math.PI) * 0.08;
            },
            ease.inOutCubic
        );
        this.lift = 0;
        if (done) {
            this.z = to;
            this.flash = 1;
        }
    }

    setPreview(value: number | null): void {
        this.preview = value;
    }

    tick(dt: number, reducedMotion: boolean): void {
        if (!reducedMotion) this.time.value += dt;
        this.flash = Math.max(0, this.flash - dt * 2);
        const lean = this.z / RIFT_HALF;
        const side = lean >= 0 ? 'light' : 'dark';
        this.color.copy(NEUTRAL).lerp(SIDE_GLOW[side], Math.min(1, Math.abs(lean) * 1.5));
        const bob = reducedMotion ? 0 : Math.sin(this.time.value * 2.2) * 0.03;
        this.carriage.position.set(RIFT_X, TRACK_TOP, this.z);
        this.orb.position.y = ORB_Y - TRACK_TOP + this.lift + bob;
        if (!reducedMotion) this.orb.rotation.y += dt * 0.5;
        this.orb.material.emissive.copy(this.color);
        this.orb.material.emissiveIntensity = 0.45 + this.flash * 2;
        this.orbCore.material.color.copy(this.color).multiplyScalar(1.2 + this.flash * 1.5);
        this.orbGlow.material.color.copy(this.color).multiplyScalar(0.25 + this.flash * 1.2);
        this.orbLight.color.copy(this.color);

        const u = this.core.material.uniforms;
        u.uValueZ.value = this.z;
        u.uLean.value.copy(SIDE_GLOW[side]);
        u.uFlash.value = this.flash;
        u.uPreview.value = this.preview === null ? 0 : 1;
        u.uPreviewZ.value = this.preview === null ? this.z : this.zFor(this.preview);
        u.uPickColor.value.copy(this.preview !== null && this.preview < this.value ? SIDE_GLOW.dark : SIDE_GLOW.light);

        this.ghost.visible = this.preview !== null;
        if (this.preview !== null) {
            this.ghost.position.set(RIFT_X, ORB_Y, this.zFor(this.preview));
            this.ghost.material.opacity = 0.3 + (reducedMotion ? 0.1 : 0.15 * Math.sin(this.time.value * 4));
        }

        for (const s of SIDES) {
            const toward = s === 'light' ? Math.max(0, lean) : Math.max(0, -lean);
            const e = this.ends[s];
            e.mat.emissiveIntensity = 0.12 + toward * 2;
            e.light.intensity = 0.6 + toward * 6;
            this.gates[s].emissiveIntensity = 0.3 + toward * toward * 1.2;
            if (!reducedMotion) e.crystal.rotation.y += dt * (0.4 + toward * 2);
        }
    }
}

