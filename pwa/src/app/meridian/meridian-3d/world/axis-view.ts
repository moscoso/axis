import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Meridian, PlayerSide } from 'axis-models';
import { AXIS_HALF, AXIS_X, LANE_GAP } from './layout';
import { cruxTopTexture, faceColor, glowTexture, labelTexture, PALETTE } from './textures';
import { Animator, ease } from './tween';

const MARKER_Y = 0.33;
const LIGHT = new THREE.Color(PALETTE.light);
const DARK = new THREE.Color(PALETTE.dark);
const SIDE_GLOW = { light: new THREE.Color('#ffe2b0'), dark: new THREE.Color(PALETTE.dark) } as const;

interface Lane {
    element: Meridian.Element;
    x: number;
    /** The raycast target for picking this lane. */
    channel: THREE.Mesh<RoundedBoxGeometry, THREE.MeshStandardMaterial>;
    inlay: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
    fill: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
    marker: THREE.Group;
    markerTop: THREE.MeshStandardMaterial;
    glow: THREE.Sprite;
    halo: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
    ghost: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
    caps: Record<PlayerSide, THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>>;
    notches: THREE.Group;
    value: number;
    claim: PlayerSide | null;
    flash: number;
    pick: number;
}

/**
 * The Axis (regions map): four element lanes beside the board, each running
 * from Dark's end (far) to Light's end (near) with a marker that starts on the
 * axis line. A lane locks at whichever end its marker reaches, and that side
 * claims the element.
 */
export class AxisView {
    readonly group = new THREE.Group();
    private readonly lanes: Lane[];
    private readonly labels = new THREE.Group();
    private length = 0;
    private time = 0;
    private pickable = new Set<Meridian.Element>();
    private hovered: Meridian.Element | null = null;
    private readonly pickColor = new THREE.Color('#ffffff');

    constructor() {
        const glow = glowTexture();
        this.lanes = Meridian.ELEMENTS.map((element, i) => this.buildLane(element, AXIS_X + (i - 1.5) * LANE_GAP, glow));

        // The axis line itself: one bright bar across all four lanes.
        const width = LANE_GAP * 4 + 0.1;
        const line = new THREE.Mesh(
            new THREE.BoxGeometry(width, 0.02, 0.05),
            new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(1.5) })
        );
        line.position.set(AXIS_X, 0.262, 0);
        this.group.add(line, this.labels);
        this.group.visible = false;
    }

    private buildLane(element: Meridian.Element, x: number, glowTex: THREE.Texture): Lane {
        const color = faceColor(element);
        const channel = new THREE.Mesh(
            new RoundedBoxGeometry(LANE_GAP - 0.07, 0.24, AXIS_HALF * 2 + 0.46, 2, 0.06),
            new THREE.MeshStandardMaterial({ color: '#0b1029', metalness: 0.6, roughness: 0.4, emissive: '#ffffff', emissiveIntensity: 0 })
        );
        channel.position.set(x, 0.12, 0);
        channel.castShadow = true;
        channel.receiveShadow = true;
        channel.userData = { element };

        const inlay = new THREE.Mesh(
            new THREE.BoxGeometry(0.045, 0.012, AXIS_HALF * 2),
            new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(0.55) })
        );
        inlay.position.set(x, 0.246, 0);

        const fill = new THREE.Mesh(
            new THREE.BoxGeometry(0.1, 0.016, 1),
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 })
        );
        fill.position.set(x, 0.252, 0);
        fill.visible = false;

        const side = new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.3, emissive: color, emissiveIntensity: 0.25 });
        const markerTop = new THREE.MeshStandardMaterial({
            color: '#05070f',
            emissive: '#ffffff',
            emissiveMap: cruxTopTexture(element),
            emissiveIntensity: 1.4,
            metalness: 0.2,
            roughness: 0.5,
        });
        const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.15, 0.08, 6), [side, markerTop, side]);
        puck.rotation.y = Math.PI / 6;
        puck.castShadow = true;
        const glow = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: glowTex, color: color.clone().multiplyScalar(0.5), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
        );
        glow.scale.setScalar(0.7);
        const halo = new THREE.Mesh(
            new THREE.TorusGeometry(0.2, 0.022, 8, 40),
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 })
        );
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = -0.03;
        const marker = new THREE.Group();
        marker.add(puck, glow, halo);
        marker.position.set(x, MARKER_Y, 0);

        const ghost = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.15, 0.08, 6),
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, wireframe: true, depthWrite: false })
        );
        ghost.rotation.y = Math.PI / 6;
        ghost.visible = false;

        const cap = (s: PlayerSide) => {
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(LANE_GAP - 0.1, 0.06, 0.1),
                new THREE.MeshStandardMaterial({
                    color: s === 'light' ? '#a89e88' : '#2a1a5c',
                    emissive: s === 'light' ? LIGHT : DARK,
                    emissiveIntensity: 0.15,
                    metalness: 0.4,
                    roughness: 0.3,
                })
            );
            mesh.position.set(x, 0.27, (s === 'light' ? 1 : -1) * (AXIS_HALF + 0.12));
            return mesh;
        };
        const caps = { light: cap('light'), dark: cap('dark') };
        const notches = new THREE.Group();
        this.group.add(channel, inlay, fill, marker, ghost, caps.light, caps.dark, notches);
        return { element, x, channel, inlay, fill, marker, markerTop, glow, halo, ghost, caps, notches, value: 0, claim: null, flash: 0, pick: 0 };
    }

    zFor(value: number): number {
        return this.length ? (value / this.length) * AXIS_HALF : 0;
    }

    /** Rebuilds the notches and end labels for lanes of `length` steps each way. */
    setLength(length: number): void {
        if (length === this.length) return;
        this.length = length;
        const geo = new THREE.BoxGeometry(LANE_GAP - 0.14, 0.018, 0.03);
        for (const lane of this.lanes) {
            disposeChildren(lane.notches);
            for (let v = -length; v <= length; v++) {
                if (v === 0) continue;
                const color = (v > 0 ? LIGHT : DARK).clone().multiplyScalar(Math.abs(v) === length ? 0.9 : 0.45);
                const notch = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
                notch.position.set(lane.x, 0.25, this.zFor(v));
                lane.notches.add(notch);
            }
        }
        disposeChildren(this.labels);
        const label = (text: string, s: PlayerSide, z: number) => {
            const map = labelTexture(text, s === 'light' ? PALETTE.light : PALETTE.dark, 80);
            const aspect = (map.userData as { aspect: number }).aspect;
            const mesh = new THREE.Mesh(
                new THREE.PlaneGeometry(0.3 * aspect, 0.3),
                new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
            );
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set(AXIS_X, 0.02, z);
            this.labels.add(mesh);
        };
        label('DARK', 'dark', -(AXIS_HALF + 0.62));
        label('LIGHT', 'light', AXIS_HALF + 0.62);
        for (const lane of this.lanes) this.place(lane, lane.value);
    }

    /** Shows every lane's value and claim with no animation. */
    setLanes(values: Record<Meridian.Element, number>, claims: Record<Meridian.Element, PlayerSide | null>): void {
        for (const lane of this.lanes) {
            lane.value = values[lane.element];
            lane.claim = claims[lane.element];
            this.place(lane, lane.value);
        }
    }

    /** Where energy flying to a lane should land: its marker. */
    markerPosition(element: Meridian.Element): THREE.Vector3 {
        return this.lane(element).marker.position.clone();
    }

    /** The middle of the axis line. */
    centerPosition(): THREE.Vector3 {
        return new THREE.Vector3(AXIS_X, MARKER_Y, 0);
    }

    claimCount(side: PlayerSide): number {
        return this.lanes.filter(l => l.claim === side).length;
    }

    async moveTo(element: Meridian.Element, value: number, animator: Animator): Promise<void> {
        const lane = this.lane(element);
        const from = lane.value;
        lane.value = value;
        const done = await animator.tween(0.42, k => this.place(lane, from + (value - from) * k), ease.outBack);
        if (done) lane.flash = 1;
    }

    /** The lock-in: the lane takes the claimer's color and its end cap lights up. */
    async claim(element: Meridian.Element, side: PlayerSide, animator: Animator): Promise<void> {
        const lane = this.lane(element);
        lane.claim = side;
        this.place(lane, lane.value);
        const done = await animator.tween(0.7, (_k, t) => (lane.flash = 1 + 2 * Math.sin(t * Math.PI)), ease.linear);
        if (done) lane.flash = 1;
    }

    /** Lanes the selected Light/Dark die can move, lit in `color`; `hovered` brighter. */
    setPickable(pickable: Set<Meridian.Element>, color: string, hovered: Meridian.Element | null): void {
        this.pickable = pickable;
        this.pickColor.set(color);
        this.hovered = hovered;
    }

    /** Ghost markers where the hovered move would leave each changed lane. */
    setPreview(changes: { element: Meridian.Element; value: number }[] | null): void {
        for (const lane of this.lanes) lane.ghost.visible = false;
        for (const change of changes ?? []) {
            const lane = this.lane(change.element);
            lane.ghost.visible = true;
            lane.ghost.position.set(lane.x, MARKER_Y + 0.05, this.zFor(change.value));
        }
    }

    pickables(): THREE.Object3D[] {
        return this.lanes.map(l => l.channel);
    }

    private lane(element: Meridian.Element): Lane {
        return this.lanes.find(l => l.element === element)!;
    }

    private place(lane: Lane, value: number): void {
        const z = this.zFor(value);
        lane.marker.position.z = z;
        const len = Math.abs(z);
        lane.fill.visible = len > 0.01;
        lane.fill.scale.z = Math.max(0.001, len);
        lane.fill.position.z = z / 2;
        lane.fill.material.color.copy(z > 0 ? LIGHT : DARK).multiplyScalar(lane.claim ? 2.2 : 1.6);
        const claimed = lane.claim;
        lane.halo.material.opacity = claimed ? 0.95 : 0;
        if (claimed) lane.halo.material.color.copy(SIDE_GLOW[claimed]).multiplyScalar(1.8);
        for (const s of ['light', 'dark'] as const) lane.caps[s].material.emissiveIntensity = claimed === s ? 2.2 : 0.15;
    }

    tick(dt: number, reducedMotion: boolean): void {
        this.time += dt;
        const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 4);
        for (const lane of this.lanes) {
            lane.flash = Math.max(0, lane.flash - dt * 1.6);
            const pick = this.pickable.has(lane.element) ? (this.hovered === lane.element ? 1 : 0.45 + 0.25 * pulse) : 0;
            lane.pick += (pick - lane.pick) * Math.min(1, dt * 10);
            lane.channel.material.emissive.copy(this.pickColor);
            lane.channel.material.emissiveIntensity = lane.pick * 0.35;
            const base = faceColor(lane.element);
            const bright = 0.55 + lane.pick * 1.2 + lane.flash * 1.5 + (lane.claim ? 0.6 : 0);
            lane.inlay.material.color.copy(base).multiplyScalar(bright);
            lane.markerTop.emissiveIntensity = 1.2 + lane.flash * 2 + (lane.claim ? 0.8 : 0);
            lane.glow.material.color.copy(lane.claim ? SIDE_GLOW[lane.claim] : base).multiplyScalar(0.35 + lane.flash * 0.9 + (lane.claim ? 0.4 : 0));
            if (!reducedMotion && !lane.claim) lane.marker.position.y = MARKER_Y + Math.sin(this.time * 2 + lane.x * 3) * 0.025;
            if (lane.claim) lane.marker.position.y = MARKER_Y;
            lane.ghost.material.opacity = 0.25 + 0.2 * pulse;
        }
    }
}

function disposeChildren(group: THREE.Group): void {
    for (const child of [...group.children]) {
        group.remove(child);
        if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
            const material = child.material as THREE.MeshBasicMaterial;
            material.map?.dispose();
            material.dispose();
        }
    }
}
