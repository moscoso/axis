import * as THREE from 'three';
import { Meridian, PlayerSide } from 'axis-models';
import { buildHousing, CoreUniforms, endPlate, gateMaterial, laneCore, SIDE_GLOW, sideLabel, Slot, TRACK_TOP } from './axis-parts';
import { channelMaterial, goldMaterial, roundedShape, slab } from './board-kit';
import { glyphMask } from './board-textures';
import { AXIS_HALF, AXIS_X, LANE_GAP } from './layout';
import { rectLoop, ribbonGeometry, ribbonMaterial, RibbonUniforms } from './territory-outline';
import { faceColor, glowTexture, PALETTE } from './textures';
import { Animator, ease } from './tween';

const SLOT_HW = 0.095;
const SLOT_HL = AXIS_HALF + 0.17;
const HOUSING_HALF_X = LANE_GAP * 2 + 0.08;
const HOUSING_HALF_Z = AXIS_HALF + 0.88;
/** The plates at each end, and where the element medallions and side labels sit on them. */
const PLATE_Z0 = SLOT_HL + 0.09;
const PLATE_Z1 = HOUSING_HALF_Z - 0.1;
const MEDALLION_Z = PLATE_Z0 + 0.17;
const LABEL_Z = PLATE_Z1 - 0.12;
/** The slider's crystal centre at rest. */
const GEM_Y = TRACK_TOP + 0.29;
const SIDES = ['light', 'dark'] as const;

type Ribbon = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial & { uniforms: RibbonUniforms }>;

interface Lane {
    element: Meridian.Element;
    x: number;
    color: THREE.Color;
    /** The raycast target for picking this lane (invisible, generous). */
    pick: THREE.Mesh;
    core: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial & { uniforms: CoreUniforms }>;
    rim: Ribbon;
    slider: THREE.Group;
    gem: THREE.Group;
    gemMat: THREE.MeshStandardMaterial;
    coreMat: THREE.MeshBasicMaterial;
    glow: THREE.Sprite;
    clamps: THREE.Mesh[];
    lock: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
    impact: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
    ghost: THREE.Group;
    ghostMat: THREE.MeshBasicMaterial;
    gates: Record<PlayerSide, THREE.MeshStandardMaterial>;
    medallions: Record<PlayerSide, THREE.MeshStandardMaterial>;
    value: number;
    claim: PlayerSide | null;
    /** The slider's shown position along the lane, and its transient motion. */
    z: number;
    offset: number;
    lift: number;
    tilt: number;
    squash: number;
    /** 0–1: energy held in the crystal (arrival, anticipation). */
    charge: number;
    flash: number;
    impactK: number;
    /** 0–1: the claim lock closing. */
    lockK: number;
    pickK: number;
    preview: number | null;
    phase: number;
}

/**
 * The Axis (regions map): four recessed metal channels set into an obsidian
 * housing beside the board, one per element, each running from Dark's end
 * (far, violet plate) to Light's end (near, pale gold plate). A luminous
 * crystal slider rides each channel from the axis line; the lean between them
 * glows in the leaning side's color, and a lane that reaches a gate locks there
 * and becomes the claimer's.
 */
export class AxisView {
    readonly group = new THREE.Group();
    private readonly lanes: Lane[];
    private readonly ticks = new THREE.Group();
    private readonly time = { value: 0 };
    private length = 0;
    private pickable = new Set<Meridian.Element>();
    private hovered: Meridian.Element | null = null;
    private readonly pickColor = new THREE.Color('#ffffff');
    private reduced = false;
    private readonly lean = new THREE.Color();
    private readonly tmp = new THREE.Color();

    constructor() {
        const xs = Meridian.ELEMENTS.map((_, i) => AXIS_X + (i - 1.5) * LANE_GAP);
        const slots: Slot[] = xs.map(x => ({ x, halfW: SLOT_HW, halfL: SLOT_HL }));
        this.group.add(buildHousing(AXIS_X, HOUSING_HALF_X, HOUSING_HALF_Z, slots));

        // Light's plate near, Dark's far, each with its sun or moon and name.
        const plateHalfX = HOUSING_HALF_X - 0.11;
        const light = endPlate(AXIS_X, plateHalfX, 'light', PLATE_Z0, PLATE_Z1);
        const dark = endPlate(AXIS_X, plateHalfX, 'dark', -PLATE_Z0, -PLATE_Z1);
        const lightLabel = sideLabel('light', 'LIGHT', 0.95);
        lightLabel.position.set(AXIS_X, TRACK_TOP + 0.014, LABEL_Z);
        const darkLabel = sideLabel('dark', 'DARK', 0.95);
        darkLabel.position.set(AXIS_X, TRACK_TOP + 0.014, -LABEL_Z);

        // The axis line: a gold bar across every lane, lit faintly.
        const axisLine = new THREE.Mesh(
            new THREE.BoxGeometry(HOUSING_HALF_X * 2 - 0.16, 0.012, 0.026),
            new THREE.MeshStandardMaterial({ color: '#d9b26a', metalness: 1, roughness: 0.35, emissive: '#ffcf87', emissiveIntensity: 0.45 })
        );
        axisLine.position.set(AXIS_X, TRACK_TOP + 0.006, 0);
        this.group.add(light, dark, lightLabel, darkLabel, axisLine, this.ticks);

        const glow = glowTexture();
        const gemGeo = new THREE.OctahedronGeometry(0.125, 0);
        this.lanes = Meridian.ELEMENTS.map((element, i) => this.buildLane(element, xs[i], gemGeo, glow));

        // Gold rims around the medallions, all eight in one draw.
        const rims = new THREE.InstancedMesh(new THREE.RingGeometry(0.115, 0.135, 40), goldMaterial(), xs.length * 2);
        const m = new THREE.Matrix4();
        const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
        const one = new THREE.Vector3(1, 1, 1);
        xs.forEach((x, i) => {
            for (const [j, z] of [MEDALLION_Z, -MEDALLION_Z].entries()) rims.setMatrixAt(i * 2 + j, m.compose(new THREE.Vector3(x, TRACK_TOP + 0.015, z), flat, one));
        });
        rims.instanceMatrix.needsUpdate = true;
        this.group.add(rims);
        this.group.visible = false;
    }

    private buildLane(element: Meridian.Element, x: number, gemGeo: THREE.OctahedronGeometry, glowTex: THREE.Texture): Lane {
        const color = faceColor(element);
        const pick = new THREE.Mesh(new THREE.BoxGeometry(LANE_GAP, 0.7, SLOT_HL * 2 + 0.3), new THREE.MeshBasicMaterial({ visible: false }));
        pick.position.set(x, TRACK_TOP, 0);
        pick.userData = { element };

        const core = laneCore(x, SLOT_HL - 0.04, PALETTE[element], this.time);
        const rim = new THREE.Mesh(
            ribbonGeometry([rectLoop(x, 0, SLOT_HW, SLOT_HL)], { inset: -0.03, radius: SLOT_HW + 0.03, halfWidth: 0.03, y: TRACK_TOP + 0.003, segments: 10 }),
            ribbonMaterial('#ffffff', 0, 0.3, 0.2)
        );
        rim.renderOrder = 3;
        rim.visible = false;

        // The slider: a gunmetal carriage spanning the slot, and the crystal floating above it.
        const slider = new THREE.Group();
        const carriage = new THREE.Mesh(slab(roundedShape(0, 0, SLOT_HW + 0.045, 0.065, 0.035), -0.012, 0.03, 0.01), channelMaterial());
        carriage.castShadow = true;
        const collar = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 8, 24), goldMaterial());
        collar.rotation.x = -Math.PI / 2;
        collar.position.y = 0.036;
        const clampGeo = new THREE.BoxGeometry(0.045, 0.05, 0.1);
        const clamps = [-1, 1].map(s => {
            const clamp = new THREE.Mesh(clampGeo, goldMaterial());
            clamp.position.set(s * (SLOT_HW + 0.16), 0.03, 0);
            clamp.visible = false;
            return clamp;
        });
        const gem = new THREE.Group();
        const gemMat = new THREE.MeshStandardMaterial({
            color: color.clone().multiplyScalar(0.35),
            emissive: color,
            emissiveIntensity: 0.55,
            metalness: 0.2,
            roughness: 0.08,
            flatShading: true,
            transparent: true,
            opacity: 0.94,
        });
        const crystal = new THREE.Mesh(gemGeo, gemMat);
        crystal.scale.set(1, 1.8, 1);
        crystal.castShadow = true;
        const coreMat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.3) });
        const inner = new THREE.Mesh(gemGeo, coreMat);
        inner.scale.set(0.42, 0.42 * 1.8, 0.42);
        const glowSprite = new THREE.Sprite(
            new THREE.SpriteMaterial({ map: glowTex, color: color.clone().multiplyScalar(0.4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
        );
        glowSprite.scale.setScalar(0.55);
        gem.add(crystal, inner, glowSprite);
        gem.position.y = GEM_Y - TRACK_TOP;
        const lock = new THREE.Mesh(
            new THREE.TorusGeometry(0.1, 0.014, 8, 32),
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })
        );
        lock.rotation.x = -Math.PI / 2;
        lock.position.y = 0.05;
        const impact = new THREE.Mesh(
            new THREE.RingGeometry(0.1, 0.13, 32),
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
        );
        impact.rotation.x = -Math.PI / 2;
        impact.position.y = 0.01;
        slider.add(carriage, collar, ...clamps, gem, lock, impact);
        slider.position.set(x, TRACK_TOP, 0);

        // The ghost: where the hovered move would leave the slider.
        const ghostMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, wireframe: true });
        const ghost = new THREE.Group();
        const ghostGem = new THREE.Mesh(gemGeo, ghostMat);
        ghostGem.scale.set(1.05, 1.9, 1.05);
        ghostGem.position.y = GEM_Y - TRACK_TOP;
        const ghostRing = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.095, 32), ghostMat);
        ghostRing.rotation.x = -Math.PI / 2;
        ghostRing.position.y = 0.012;
        ghost.add(ghostGem, ghostRing);
        ghost.visible = false;

        // Gates at the claim thresholds, and the element's medallion on each end plate.
        const gateGeo = new THREE.BoxGeometry(SLOT_HW * 2 + 0.07, 0.016, 0.03);
        const gates = { light: gateMaterial('light'), dark: gateMaterial('dark') };
        const medallionGeo = new THREE.CircleGeometry(0.115, 40);
        const medallions = {} as Record<PlayerSide, THREE.MeshStandardMaterial>;
        for (const side of ['light', 'dark'] as const) {
            const z = side === 'light' ? 1 : -1;
            const gate = new THREE.Mesh(gateGeo, gates[side]);
            gate.position.set(x, TRACK_TOP + 0.008, z * AXIS_HALF);
            const mat = new THREE.MeshStandardMaterial({
                color: side === 'light' ? '#2a2112' : '#0b0816',
                emissive: color,
                emissiveMap: glyphMask(element),
                emissiveIntensity: 0.6,
                metalness: 0.5,
                roughness: 0.4,
            });
            medallions[side] = mat;
            const medallion = new THREE.Mesh(medallionGeo, mat);
            medallion.rotation.x = -Math.PI / 2;
            medallion.position.set(x, TRACK_TOP + 0.014, z * MEDALLION_Z);
            this.group.add(gate, medallion);
        }

        this.group.add(pick, core, rim, slider, ghost);
        return {
            element,
            x,
            color,
            pick,
            core,
            rim,
            slider,
            gem,
            gemMat,
            coreMat,
            glow: glowSprite,
            clamps,
            lock,
            impact,
            ghost,
            ghostMat,
            gates,
            medallions,
            value: 0,
            claim: null,
            z: 0,
            offset: 0,
            lift: 0,
            tilt: 0,
            squash: 0,
            charge: 0,
            flash: 0,
            impactK: 0,
            lockK: 0,
            pickK: 0,
            preview: null,
            phase: Math.random() * Math.PI * 2,
        };
    }

    zFor(value: number): number {
        return this.length ? (value / this.length) * AXIS_HALF : 0;
    }

    /** Rebuilds the step ticks for lanes of `length` steps each way. */
    setLength(length: number): void {
        if (length === this.length) return;
        this.length = length;
        for (const child of [...this.ticks.children]) {
            this.ticks.remove(child);
            if (child instanceof THREE.InstancedMesh) {
                child.geometry.dispose();
                child.dispose();
            }
        }
        const steps: number[] = [];
        for (let v = -length + 1; v < length; v++) if (v !== 0) steps.push(v);
        const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.01, 0.016), goldMaterial(), Math.max(1, steps.length * this.lanes.length * 2));
        const m = new THREE.Matrix4();
        let n = 0;
        for (const lane of this.lanes) {
            for (const v of steps) {
                for (const s of [-1, 1]) {
                    m.makeTranslation(lane.x + s * (SLOT_HW + 0.038), TRACK_TOP + 0.004, this.zFor(v));
                    ticks.setMatrixAt(n++, m);
                }
            }
        }
        ticks.count = n;
        ticks.instanceMatrix.needsUpdate = true;
        this.ticks.add(ticks);
        for (const lane of this.lanes) this.snapLane(lane);
    }

    /** Shows every lane's value and claim with no animation. */
    setLanes(values: Record<Meridian.Element, number>, claims: Record<Meridian.Element, PlayerSide | null>): void {
        for (const lane of this.lanes) {
            lane.value = values[lane.element];
            lane.claim = claims[lane.element];
            this.snapLane(lane);
        }
    }

    private snapLane(lane: Lane): void {
        lane.z = this.zFor(lane.value);
        lane.offset = 0;
        lane.lift = 0;
        lane.tilt = 0;
        lane.squash = 0;
        lane.charge = 0;
        lane.lockK = lane.claim ? 1 : 0;
    }

    /** Where energy flying to a lane should land: its crystal. */
    markerPosition(element: Meridian.Element): THREE.Vector3 {
        const lane = this.lane(element);
        return new THREE.Vector3(lane.x, GEM_Y + lane.lift, lane.z + lane.offset);
    }

    /** The middle of the axis line. */
    centerPosition(): THREE.Vector3 {
        return new THREE.Vector3(AXIS_X, GEM_Y, 0);
    }

    claimCount(side: PlayerSide): number {
        return this.lanes.filter(l => l.claim === side).length;
    }

    /**
     * One lane step, with weight: the crystal takes in the arriving energy and
     * draws back, slides with a lean against its travel, then overshoots and
     * rings down onto its new notch.
     */
    async moveTo(element: Meridian.Element, value: number, animator: Animator): Promise<void> {
        const lane = this.lane(element);
        const from = lane.z;
        const to = this.zFor(value);
        lane.value = value;
        const dir = Math.sign(to - from);
        if (!dir) {
            lane.flash = 1;
            return;
        }
        const still = this.reduced;
        const back = still ? 0 : 0.055;
        let ok = await animator.tween(
            0.16,
            k => {
                lane.charge = k;
                lane.squash = still ? 0 : k;
                lane.offset = -dir * back * k;
            },
            ease.outQuad
        );
        if (!ok) return;
        ok = await animator.tween(
            0.2 + 0.11 * Math.abs(to - from),
            (k, t) => {
                lane.z = from + (to - from) * k;
                lane.offset = -dir * back * Math.max(0, 1 - t * 3);
                lane.squash = Math.max(0, 1 - t * 4);
                lane.charge = 1 - t * 0.35;
                if (!still) {
                    lane.lift = Math.sin(t * Math.PI) * 0.07;
                    lane.tilt = -dir * Math.sin(t * Math.PI) * 0.28;
                }
            },
            ease.inOutCubic
        );
        if (!ok) return;
        lane.z = to;
        lane.lift = 0;
        lane.flash = 1;
        lane.impactK = 1;
        await animator.tween(
            0.32,
            (_k, t) => {
                const ring = Math.exp(-t * 5) * Math.sin(t * Math.PI * 2.4);
                lane.offset = still ? 0 : dir * 0.05 * ring;
                lane.tilt = still ? 0 : dir * 0.22 * ring;
                lane.charge = 0.65 * (1 - t);
            },
            ease.linear
        );
        lane.offset = 0;
        lane.tilt = 0;
        lane.charge = 0;
    }

    /** The lock-in: clamps close on the crystal, it takes the claimer's light, and the channel fills with it. */
    async claim(element: Meridian.Element, side: PlayerSide, animator: Animator): Promise<void> {
        const lane = this.lane(element);
        lane.claim = side;
        lane.lockK = 0;
        lane.flash = 1;
        const done = await animator.tween(
            0.7,
            (k, t) => {
                lane.lockK = k;
                lane.charge = Math.sin(t * Math.PI);
            },
            ease.outCubic
        );
        lane.lockK = 1;
        lane.charge = 0;
        if (done) lane.flash = 1;
    }

    /** Lanes the selected Light/Dark die can move, lit in `color`; `hovered` brighter. */
    setPickable(pickable: Set<Meridian.Element>, color: string, hovered: Meridian.Element | null): void {
        this.pickable = pickable;
        this.pickColor.set(color);
        this.hovered = hovered;
    }

    /** Ghost sliders where the hovered move would leave each changed lane, with chevrons running there. */
    setPreview(changes: { element: Meridian.Element; value: number }[] | null): void {
        for (const lane of this.lanes) lane.preview = null;
        for (const change of changes ?? []) this.lane(change.element).preview = change.value;
    }

    pickables(): THREE.Object3D[] {
        return this.lanes.map(l => l.pick);
    }

    private lane(element: Meridian.Element): Lane {
        return this.lanes.find(l => l.element === element)!;
    }

    tick(dt: number, reducedMotion: boolean): void {
        this.reduced = reducedMotion;
        if (!reducedMotion) this.time.value += dt;
        const t = this.time.value;
        const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(t * 4);
        for (const lane of this.lanes) {
            lane.flash = Math.max(0, lane.flash - dt * 1.8);
            lane.impactK = Math.max(0, lane.impactK - dt * 2.6);
            const pick = this.pickable.has(lane.element) ? (this.hovered === lane.element ? 1 : 0.28 + 0.14 * pulse) : 0;
            lane.pickK += (pick - lane.pickK) * Math.min(1, dt * 10);
            const claim = lane.claim;
            const z = lane.z + lane.offset;

            // Pick rim around the slot.
            lane.rim.visible = lane.pickK > 0.01;
            const rim = lane.rim.material.uniforms;
            rim.uColor.value.copy(this.pickColor);
            rim.uIntensity.value = lane.pickK * 0.9;
            rim.uEnergy.value = this.hovered === lane.element ? 0.6 : 0;
            rim.uTime.value = t;

            // The slider.
            const bob = reducedMotion || claim ? 0 : Math.sin(t * 1.8 + lane.phase) * 0.018;
            lane.slider.position.set(lane.x, TRACK_TOP, z);
            lane.gem.position.y = GEM_Y - TRACK_TOP + lane.lift + bob - (claim ? 0.03 * lane.lockK : 0);
            if (!reducedMotion && !claim) lane.gem.rotation.y += dt * 0.6;
            lane.gem.rotation.x = lane.tilt;
            const sq = lane.squash * 0.12;
            lane.gem.scale.set(1 + sq, 1 - sq * 1.4, 1 + sq);
            const lock = lane.lockK;
            lane.gemMat.emissive.copy(lane.color);
            if (claim) lane.gemMat.emissive.lerp(SIDE_GLOW[claim], 0.22 * lock);
            lane.gemMat.emissiveIntensity = 0.5 + lane.charge * 1.4 + lane.flash * 1.1 + lane.pickK * 0.25 + lock * 0.15;
            this.tmp.copy(lane.color);
            if (claim) this.tmp.lerp(SIDE_GLOW[claim], 0.3 * lock);
            lane.coreMat.color.copy(this.tmp).multiplyScalar(1.1 + lane.charge * 1.6 + lane.flash * 1.2 + lock * 0.15);
            lane.glow.material.color.copy(this.tmp).multiplyScalar(0.3 + lane.charge * 0.7 + lane.flash * 0.8 + lock * 0.25);
            lane.glow.scale.setScalar(0.5 + lane.charge * 0.25 + lane.flash * 0.2);
            for (let i = 0; i < lane.clamps.length; i++) {
                const clamp = lane.clamps[i];
                clamp.visible = !!claim;
                clamp.position.x = (i ? 1 : -1) * (SLOT_HW + 0.16 - 0.095 * lock);
            }
            lane.lock.material.opacity = claim ? lock * 0.95 : 0;
            lane.lock.visible = !!claim;
            if (claim) lane.lock.material.color.copy(SIDE_GLOW[claim]).multiplyScalar(1.6);
            lane.lock.scale.setScalar(claim ? 1.8 - 0.8 * lock : 1);
            lane.impact.material.opacity = lane.impactK * 0.8;
            lane.impact.visible = lane.impactK > 0.005;
            lane.impact.material.color.copy(this.tmp).multiplyScalar(1.4);
            lane.impact.scale.setScalar(1 + (1 - lane.impactK) * 1.6);

            // The channel's energy.
            const leanSide: PlayerSide = z >= 0 ? 'light' : 'dark';
            this.lean.copy(SIDE_GLOW[leanSide]);
            const core = lane.core.material.uniforms;
            core.uValueZ.value = z;
            core.uLean.value.copy(this.lean);
            core.uClaim.value = claim ? lock : 0;
            if (claim) core.uClaimColor.value.copy(SIDE_GLOW[claim]);
            core.uFlash.value = lane.flash;
            core.uPick.value = lane.pickK;
            core.uPickColor.value.copy(this.pickColor);
            core.uPreview.value = lane.preview === null ? 0 : 1;
            core.uPreviewZ.value = lane.preview === null ? z : this.zFor(lane.preview);

            // The ghost.
            lane.ghost.visible = lane.preview !== null;
            if (lane.preview !== null) {
                lane.ghost.position.set(lane.x, TRACK_TOP, this.zFor(lane.preview));
                lane.ghostMat.color.copy(this.pickColor);
                lane.ghostMat.opacity = 0.35 + 0.3 * pulse;
            }

            // Gates warm as the slider nears them; the claimer's medallion and gate shine.
            const reach = this.length ? Math.abs(z) / AXIS_HALF : 0;
            for (const side of SIDES) {
                const toward = (side === 'light') === z >= 0 ? reach * reach : 0;
                const owned = claim === side ? lock : 0;
                lane.gates[side].emissiveIntensity = 0.3 + toward * 0.9 + owned * 1.4;
                lane.medallions[side].emissiveIntensity = 0.55 + owned * 1.3 + lane.pickK * 0.25;
            }
        }
    }
}
