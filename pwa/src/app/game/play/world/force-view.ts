import * as THREE from 'three';
import { Axis, PlayerSide } from 'axis-models';
import { darkMetalMaterial, goldMaterial, lightMetalMaterial, stoneMaterial } from './board-kit';
import {
    buildHousing,
    CoreMesh,
    endPlate,
    engravingTexture,
    housingHalfX,
    housingHalfZ,
    moonGeometry,
    sideLabel,
    sunDiscGeometry,
    sunGeometry,
    trackCore,
    TRACK_TOP,
} from './force-parts';
import { MarbleMaterial, marbleMaterial, marbleMesh, MarblePalette, NEUTRAL_PALETTE, palette } from './force-marble';
import { buildHelix, Helix, HelixSize, helixStep, lastStep } from './force-helix';
import { FORCE_EASINGS, FORCE_GEOMETRY_KEYS, forceTuning, ForceTuning } from './force-tuning';
import { FORCE_X } from './layout';
import { glowTexture } from './textures';
import { worldTheme } from './theme';
import { Animator, ease } from './tween';
import { rectLoop, ribbonGeometry, ribbonMaterial, RibbonUniforms } from './territory-outline';

const SIDES = ['light', 'dark'] as const;

/** What the world does as the marble moves: a tick for each notch it crosses, an impact as it lands. */
export interface ForceMoveHooks {
    cross?(value: number): void;
    land?(value: number): void;
}

/** A piece of a broken step: where it was torn from, where it floats, how it turns. */
interface Shard {
    object: THREE.Object3D;
    from: THREE.Vector3;
    rest: THREE.Vector3;
    spin: THREE.Vector3;
    phase: number;
}

/** A broken step's wreck: its shards, floating in space beside the track where it was torn off. */
interface Wreck {
    side: PlayerSide;
    v: number;
    group: THREE.Group;
    shards: Shard[];
    /** 0 torn off … 1 settled where it floats. */
    burst: number;
    glow: THREE.MeshBasicMaterial;
    disposables: { dispose(): void }[];
}

interface Emblem {
    group: THREE.Group;
    material: THREE.MeshStandardMaterial;
    light: THREE.PointLight;
    glow: THREE.Sprite;
    /** 0…1 flare after a side takes the lead or wins. */
    flare: number;
}

/**
 * The Force track along the board's left edge, in one of two styles
 * (`trackStyle`). The helix (`force-helix.ts`): a stair of numbered steps
 * inside a double helix pinched into an hourglass, the strands crossing under
 * 0 and lit from 0 to the marble, which climbs the steps toward a crown. The
 * channel: an obsidian housing with a glass marble in a deep channel over a
 * seat for every value, numbered on the housing, the channel lit from 0 to
 * the marble. Either way Dark's Moon stands at the far end and Light's Sun
 * at the near end, the marble moves a notch at a time (brighter as it nears
 * a Forcebreak), and a ghost marble shows where a previewed move would take
 * it.
 *
 * The look comes from `forceTuning`; the track rebuilds its housing when a
 * size changes. It shows the engine's value: `setValue` snaps to it, and
 * `moveTo` animates a move the engine has already made.
 */
export class ForceView {
    readonly group = new THREE.Group();
    private readonly built = new THREE.Group();
    private core: CoreMesh | null = null;
    /** The helix style's parts, while it is the style built. */
    private helix: Helix | null = null;
    private seats: THREE.InstancedMesh | null = null;
    private readonly time = { value: 0 };
    private tuning: ForceTuning = { ...forceTuning.value };

    private readonly marble: THREE.Mesh<THREE.SphereGeometry, MarbleMaterial>;
    private readonly marbleMat: MarbleMaterial;
    private readonly halo: THREE.Sprite;
    private readonly marbleLight: THREE.PointLight;
    private readonly ghost: THREE.Mesh<THREE.SphereGeometry, MarbleMaterial>;
    private readonly ghostMat: MarbleMaterial;
    private readonly emblems: Record<PlayerSide, Emblem>;

    private target = 8;
    /** Steps broken off each side's end (the broken step): they are gone from the track, and float beside it as wrecks. */
    private broken: Record<PlayerSide, number> = { light: 0, dark: 0 };
    private wrecks: Wreck[] = [];
    /** Where each emblem belongs (at its side's last step); it glides there when a step breaks. */
    private readonly emblemGoal: Record<PlayerSide, number> = { light: 0, dark: 0 };
    /** While a step breaks, the build leaves the emblems where they are, to glide in. */
    private gliding = false;
    /** Whether the Force decides who leads (the lead rule), so the world can say when a side seizes it. */
    leadByForce = true;
    private value = 0;
    /** The marble's z, which leads `value` while it moves. */
    private z = 0;
    private lift = 0;
    private flash = 0;
    private zeroFlash = 0;
    private victory = 0;
    private preview: number | null = null;
    private previewSide: PlayerSide | null = null;
    private seatFlash = new Float32Array(0);
    private readonly lean = new THREE.Color();
    private readonly leanGoal = new THREE.Color();
    private readonly palettes: Record<PlayerSide, MarblePalette>;
    private readonly mixed = palette('#000', '#000', '#000', '#000');
    private readonly scratch = new THREE.Color();
    private readonly seatColor = new THREE.Color();
    private readonly unsubscribe: () => void;

    /** The outline the track wears as a drop target, and how lit it is (0 none, 1 a target, 2 the die held over it). */
    private readonly dropMat: THREE.ShaderMaterial & { uniforms: RibbonUniforms };
    private dropOutline: THREE.Mesh | null = null;
    private drop = 0;
    private dropGoal = 0;
    private dropSide: PlayerSide = 'light';

    constructor() {
        this.palettes = {
            light: palette('#ffe6bd', this.tuning.lightColor, '#d8912a', '#ffcb7e'),
            dark: palette('#dccfff', this.tuning.darkColor, '#3a28b4', '#a68aff'),
        };
        this.group.add(this.built);

        this.marbleMat = marbleMaterial(false);
        this.marble = marbleMesh(this.marbleMat);
        this.marble.renderOrder = 4;
        this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        this.halo.renderOrder = 3;
        this.marbleLight = new THREE.PointLight('#ffffff', 1, 1.1, 2);
        this.group.add(this.marble, this.halo, this.marbleLight);

        this.ghostMat = marbleMaterial(true);
        this.ghost = marbleMesh(this.ghostMat);
        this.ghost.renderOrder = 5;
        this.ghost.visible = false;
        this.group.add(this.ghost);

        this.emblems = { light: this.emblem('light'), dark: this.emblem('dark') };
        this.lean.copy(NEUTRAL_PALETTE.rim);
        this.dropMat = ribbonMaterial('#ffffff', 0, 0.35, 0.35);
        this.build();
        this.unsubscribe = forceTuning.subscribe((tuning, changed) => this.retune(tuning, changed));
    }

    // ─── Building ───────────────────────────────────────────────────────────

    private get half(): number {
        return this.tuning.trackLength;
    }

    private get floorY(): number {
        return TRACK_TOP - this.tuning.trackDepth;
    }

    /** The housing, engravings, seats and energy strip for the current size and target. */
    private build(): void {
        for (const child of [...this.built.children]) {
            this.built.remove(child);
            child.traverse(o => {
                if (!(o instanceof THREE.Mesh)) return;
                o.geometry.dispose();
                const mats = Array.isArray(o.material) ? o.material : [o.material];
                for (const m of mats as THREE.Material[]) {
                    // Shared kit materials stay; this track's own go.
                    if (m.userData['own']) {
                        (m as THREE.MeshStandardMaterial).map?.dispose();
                        m.dispose();
                    }
                }
            });
        }
        if (this.tuning.trackStyle === 'helix') {
            this.buildHelix();
            return;
        }
        this.helix = null;
        const { trackWidth: w, trackDepth: depth, trimThickness: trim } = this.tuning;
        const l = this.half;
        const cx = FORCE_X;
        this.built.add(buildHousing({ cx, w, l, depth, trim }));

        // The end plates, each with its side's name.
        const halfX = housingHalfX(w);
        const halfZ = housingHalfZ(l);
        // The outline it wears as a drop target (a die that can Pull, dragged).
        const outline = new THREE.Mesh(ribbonGeometry([rectLoop(cx, 0, halfX, halfZ)], { inset: -0.06, radius: 0.22, halfWidth: 0.06, y: TRACK_TOP + 0.012 }), this.dropMat);
        outline.renderOrder = 6;
        outline.visible = false;
        this.dropOutline = outline;
        this.built.add(outline);
        const z0 = l + 0.26;
        const z1 = halfZ - 0.1;
        this.built.add(endPlate(cx, halfX - 0.1, 'light', z0, z1), endPlate(cx, halfX - 0.1, 'dark', -z0, -z1));
        // On each plate the name lies on the camera's side of the emblem, which stands up: Light's
        // name beyond its Sun, at the near end; Dark's before its Moon, at the far end.
        for (const side of SIDES) {
            const label = sideLabel(side, side === 'light' ? 'LIGHT' : 'DARK', 0.62);
            (label.material as THREE.Material).userData['own'] = true;
            label.position.set(cx, TRACK_TOP + 0.016, side === 'light' ? z1 - 0.13 : -(z0 + 0.13));
            this.built.add(label);
            const z = (side === 'light' ? z0 + 0.3 : z1 - 0.3) - this.broken[side] * (l / this.target);
            this.emblemGoal[side] = side === 'light' ? z : -z;
            const at = this.emblems[side].group.position;
            at.set(cx, TRACK_TOP + 0.24, this.gliding ? at.z : this.emblemGoal[side]);
        }

        // The engravings: numbers, ticks and marks.
        const { texture, width, depth: plateDepth } = engravingTexture({ w, l, target: this.target, light: this.tuning.lightColor, dark: this.tuning.darkColor });
        const engraving = new THREE.Mesh(
            new THREE.PlaneGeometry(width, plateDepth),
            new THREE.MeshStandardMaterial({
                map: texture,
                emissiveMap: texture,
                emissive: '#ffffff',
                emissiveIntensity: 0.32,
                transparent: true,
                depthWrite: false,
                metalness: 0.7,
                roughness: 0.38,
            })
        );
        (engraving.material as THREE.Material).userData['own'] = true;
        engraving.rotation.x = -Math.PI / 2;
        engraving.position.set(cx, TRACK_TOP + 0.005, 0);
        engraving.renderOrder = 1;
        this.built.add(engraving);

        // A seat on the channel's floor for every value.
        const count = this.target * 2 + 1;
        const ring = new THREE.RingGeometry(0.05, 0.066, 40);
        ring.rotateX(-Math.PI / 2);
        const seatMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: true });
        seatMat.userData['own'] = true;
        this.seats = new THREE.InstancedMesh(ring, seatMat, count);
        this.seats.renderOrder = 2;
        const m = new THREE.Matrix4();
        for (let i = 0; i < count; i++) {
            const v = i - this.target;
            const gone = v > this.target - this.broken.light || v < -(this.target - this.broken.dark);
            const scale = gone ? 0 : v === 0 ? 1.55 : Math.abs(v) === this.target ? 1.45 : 1;
            m.makeScale(scale, 1, scale).setPosition(cx, this.floorY + 0.004, this.zFor(v));
            this.seats.setMatrixAt(i, m);
            this.seats.setColorAt(i, this.seatColor.setRGB(0, 0, 0));
        }
        this.seatFlash = new Float32Array(count);
        this.built.add(this.seats);

        // The energy strip, a little narrower than the floor.
        this.core = trackCore(cx, w * 0.85, l + w * 0.6, this.floorY, this.time);
        (this.core.material as THREE.Material).userData['own'] = true;
        this.built.add(this.core);
        this.z = this.zFor(this.value);
    }

    /** The helix style: the stair in its double helix, the crowns at its ends, a seat on every step. */
    private buildHelix(): void {
        const cx = FORCE_X;
        const helix = buildHelix(this.helixSize(), this.time);
        this.helix = helix;
        this.core = null;
        this.built.add(helix.group);
        const outline = new THREE.Mesh(ribbonGeometry([rectLoop(cx, 0, helix.halfWidth, helix.end + 0.55)], { inset: -0.04, radius: 0.3, halfWidth: 0.06, y: 0.07 + this.plinth }), this.dropMat);
        outline.renderOrder = 6;
        outline.visible = false;
        this.dropOutline = outline;
        this.built.add(outline);
        // Each emblem stands just past its side's last step: in from the end by the steps broken off.
        const spacing = this.half / this.target;
        for (const side of SIDES) {
            const z = helix.end + 0.3 - this.broken[side] * spacing;
            this.emblemGoal[side] = side === 'light' ? z : -z;
            const at = this.emblems[side].group.position;
            at.set(cx, 0.24 + this.plinth, this.gliding ? at.z : this.emblemGoal[side]);
        }
        // A soft glow pad under every step's number (lit from 0 to the marble), drawn beneath the number so it never crosses it.
        const count = this.target * 2 + 1;
        const pad = new THREE.CircleGeometry(0.16, 32);
        pad.rotateX(-Math.PI / 2);
        const seatMat = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true });
        seatMat.userData['own'] = true;
        this.seats = new THREE.InstancedMesh(pad, seatMat, count);
        this.seats.renderOrder = 2;
        const m = new THREE.Matrix4();
        const size = this.helixSize();
        for (let i = 0; i < count; i++) {
            const v = i - this.target;
            const z = this.zFor(v);
            // A broken step has no pad.
            const gone = v > lastStep(size, 'light') || v < lastStep(size, 'dark');
            const scale = gone ? 0 : v === 0 ? 1.4 : Math.abs(v) === this.target ? 1.3 : 1;
            // Centred on the step's number (which sits a touch toward the camera).
            m.makeScale(scale, 1, scale).setPosition(cx, helix.stepTop(z) + 0.002, z + 0.013);
            this.seats.setMatrixAt(i, m);
            this.seats.setColorAt(i, this.seatColor.setRGB(0, 0, 0));
        }
        this.seatFlash = new Float32Array(count);
        this.built.add(this.seats);
        this.z = this.zFor(this.value);
    }

    /** The helix's size and shape as tuned, with the steps broken off each end. */
    /** How high the theme raises the helix on its plinth. */
    private get plinth(): number {
        return worldTheme().table.plinth ?? 0;
    }

    private helixSize(): HelixSize {
        const t = this.tuning;
        return { cx: FORCE_X, half: this.half, target: this.target, width: t.helixWidth, rise: t.stairRise, lightColor: t.lightColor, darkColor: t.darkColor, broken: { ...this.broken }, plinth: this.plinth, metal: worldTheme().table.strands };
    }

    /** Where the marble's centre rests at `z`: on the helix's step there, or over the channel. */
    private restY(z: number): number {
        const t = this.tuning;
        return this.helix ? this.helix.stepTop(z) + t.marbleRadius + 0.03 : TRACK_TOP + t.hoverHeight;
    }

    /** Light's Sun or Dark's Moon, tilted to face the table, with its own glow. */
    private emblem(side: PlayerSide): Emblem {
        const group = new THREE.Group();
        const color = side === 'light' ? this.tuning.lightColor : this.tuning.darkColor;
        const base = side === 'light' ? lightMetalMaterial() : darkMetalMaterial();
        const material = base.clone();
        material.color.set(side === 'light' ? '#8f8a80' : '#4a3896');
        material.emissive.set(color);
        material.emissiveIntensity = 0.2;
        material.metalness = 0.85;
        material.roughness = side === 'light' ? 0.5 : 0.32;
        const shape = new THREE.Mesh(side === 'light' ? sunGeometry(0.2) : moonGeometry(0.21), material);
        shape.castShadow = true;
        group.add(shape);
        if (side === 'light') {
            const disc = new THREE.Mesh(sunDiscGeometry(0.2), material);
            disc.position.z = 0.012;
            group.add(disc);
        }
        // A gold ring stands behind it.
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.012, 8, 48), goldMaterial());
        ring.position.z = -0.03;
        group.add(ring);
        // Leaning back, face up toward the camera.
        group.rotation.set(-1.05, 0, 0);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        glow.scale.setScalar(0.9);
        glow.renderOrder = 3;
        const light = new THREE.PointLight(color, 0.2, 1.6, 1.8);
        light.position.y = 0.25;
        const holder = new THREE.Group();
        holder.add(group, glow, light);
        this.group.add(holder);
        return { group: holder, material, light, glow, flare: 0 };
    }

    private retune(tuning: ForceTuning, changed: ReadonlyArray<keyof ForceTuning>): void {
        this.tuning = { ...tuning };
        if (changed.includes('lightColor')) this.palettes.light.veinA.set(tuning.lightColor);
        if (changed.includes('darkColor')) this.palettes.dark.veinA.set(tuning.darkColor);
        for (const side of SIDES) {
            const color = side === 'light' ? tuning.lightColor : tuning.darkColor;
            this.emblems[side].material.emissive.set(color);
            this.emblems[side].light.color.set(color);
            this.emblems[side].glow.material.color.set(color);
        }
        if (changed.some(k => FORCE_GEOMETRY_KEYS.includes(k) || k === 'lightColor' || k === 'darkColor')) this.build();
    }

    // ─── State ──────────────────────────────────────────────────────────────

    /** The Force as shown (after any move already animated). */
    get current(): number {
        return this.value;
    }

    get forceTarget(): number {
        return this.target;
    }

    zFor(value: number): number {
        return this.target ? (value / this.target) * this.half : 0;
    }

    /** The marble's centre: where energy flies to reach it. */
    orbPosition(out = new THREE.Vector3()): THREE.Vector3 {
        return out.set(FORCE_X, this.restY(this.z) + this.lift, this.z);
    }

    /**
     * Where the track ends on `side`'s side, on its centre line: the far edge
     * of its housing (the outline it wears as a drop target goes all round it).
     * The Pull sockets sit just past it.
     */
    trackEnd(side: PlayerSide, out = new THREE.Vector3()): THREE.Vector3 {
        const outline = this.dropOutline;
        if (!outline) return this.endPosition(side, out);
        if (!outline.geometry.boundingBox) outline.geometry.computeBoundingBox();
        const box = outline.geometry.boundingBox!;
        return out.set(FORCE_X, 0, side === 'light' ? box.max.z : box.min.z);
    }

    /** A side's emblem, for effects at its end. */
    endPosition(side: PlayerSide, out = new THREE.Vector3()): THREE.Vector3 {
        return out.copy(this.emblems[side].group.position);
    }

    /** Where the status label hangs: just outside the housing's left edge, level with the marble. */
    statusAnchor(out: THREE.Vector3): THREE.Vector3 {
        return out.set(FORCE_X - this.halfWidth() - 0.1, TRACK_TOP, this.z);
    }

    /** The far (Dark) end of the housing, above its top. */
    farAnchor(out: THREE.Vector3): THREE.Vector3 {
        return out.set(FORCE_X - this.halfWidth(), TRACK_TOP + 0.1, this.helix ? -(this.helix.end + 0.55) : -housingHalfZ(this.half));
    }

    /** The track's half-width: the helix's lobes with their frame, or the channel's housing. */
    private halfWidth(): number {
        return this.helix ? this.helix.halfWidth : housingHalfX(this.tuning.trackWidth);
    }

    setTarget(target: number): void {
        if (target === this.target || target <= 0) return;
        this.target = target;
        // Wrecks sit at their steps' places, which a new target moves.
        for (const w of this.wrecks) this.dropWreck(w);
        this.wrecks = [];
        this.build();
    }

    // ─── The broken step ────────────────────────────────────────────────────

    /** The engine's broken steps, shown as they stand: steps gone, wrecks floating, emblems at the new ends. */
    setBroken(broken: Record<PlayerSide, number> | undefined): void {
        const next = { light: broken?.light ?? 0, dark: broken?.dark ?? 0 };
        if (next.light !== this.broken.light || next.dark !== this.broken.dark) {
            this.broken = next;
            this.build();
        }
        // A wreck for every broken step, settled where it floats (and none for steps whole again, after an undo).
        const wanted = new Set<number>();
        for (const side of SIDES) for (let i = 0; i < this.broken[side]; i++) wanted.add(side === 'light' ? this.target - i : -(this.target - i));
        for (const w of [...this.wrecks]) {
            if (wanted.has(w.v)) continue;
            this.dropWreck(w);
            this.wrecks.splice(this.wrecks.indexOf(w), 1);
        }
        for (const v of wanted) if (!this.wrecks.some(w => w.v === v)) this.wrecks.push(this.makeWreck(v > 0 ? 'light' : 'dark', v, 1));
    }

    /** The top of a side's last step standing (where a break lands). */
    stepPosition(side: PlayerSide, out = new THREE.Vector3()): THREE.Vector3 {
        const v = lastStep(this.helixSize(), side);
        if (this.helix) {
            const s = helixStep(this.helixSize(), v);
            return out.set(s.x, s.top + 0.02, s.z);
        }
        return out.set(FORCE_X, TRACK_TOP + 0.05, this.zFor(v));
    }

    /**
     * Tears a side's last step off the track: it breaks into shards that fly
     * out and away from the board and settle, floating, beside the track; the
     * side's emblem glides in to its new last step. Resolves false if cancelled.
     */
    async breakStep(side: PlayerSide, animator: Animator, reducedMotion: boolean): Promise<boolean> {
        const v = lastStep(this.helixSize(), side);
        if (Math.abs(v) <= Math.min(Axis.NUKE_STEP_FLOOR, this.target)) return true;
        const wreck = this.makeWreck(side, v, reducedMotion ? 1 : 0);
        this.wrecks.push(wreck);
        this.broken = { ...this.broken, [side]: this.broken[side] + 1 };
        this.gliding = !reducedMotion;
        this.build();
        this.gliding = false;
        if (reducedMotion) return true;
        this.emblems[side].flare = 1;
        return animator.tween(1.5, k => (wreck.burst = k), ease.outCubic);
    }

    /**
     * A wreck of the step at `v`: its block split into slabs and chips of the
     * step's stone, cracks glowing faintly in the side's color, the step's
     * number still on its top slab. Each piece flies from its place in the
     * step to a resting place out past the track's edge, away from the board.
     */
    private makeWreck(side: PlayerSide, v: number, burst: number): Wreck {
        const size = this.helixSize();
        const s = this.helix ? helixStep(size, v) : { width: 0.34, height: 0.1, depth: 0.2, x: FORCE_X, top: TRACK_TOP + 0.05, z: this.zFor(v) };
        const group = new THREE.Group();
        const color = side === 'light' ? this.tuning.lightColor : this.tuning.darkColor;
        const crack = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false });
        const disposables: { dispose(): void }[] = [crack];
        // A steady random for the wreck, so the same step always breaks the same way.
        let seed = (Math.abs(v) * 9301 + (side === 'light' ? 49297 : 233280)) % 233280;
        const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
        const shards: Shard[] = [];
        const outward = new THREE.Vector3(-1, 0, 0);
        const centre = new THREE.Vector3(s.x, s.top, s.z);
        // Each piece flies up and out, past the track's end and a little off its side (away from the
        // board, but not so far that a phone's edge cuts it off), spreading from the step's centre so
        // the wreck reads as a step torn apart.
        const endward = side === 'light' ? 1 : -1;
        const add = (object: THREE.Object3D, from: THREE.Vector3, far: number, steady = false) => {
            const rest = from
                .clone()
                .addScaledVector(outward, this.halfWidth() * 0.15 + 0.2 + far * 0.4 + rand() * 0.25)
                .add(new THREE.Vector3(0, 0.3 + rand() * 0.45, endward * (0.3 + rand() * 0.45) + (rand() - 0.5) * 0.45 + (from.z - centre.z) * 3));
            // The numbered slab only turns about the upright, so it never tips its number away.
            const spin = steady ? new THREE.Vector3(0, (rand() - 0.5) * 0.3, 0) : new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.9);
            if (steady) object.rotation.set((rand() - 0.5) * 0.25, (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.25);
            else object.rotation.set(rand() * 0.6, rand() * Math.PI, rand() * 0.6);
            group.add(object);
            shards.push({ object, from, rest, spin, phase: rand() * Math.PI * 2 });
        };
        // Six slabs, three across and two deep, a little uneven.
        const cols = 3;
        const rows = 2;
        for (let c = 0; c < cols; c++) {
            for (let r = 0; r < rows; r++) {
                const w = (s.width / cols) * (0.78 + rand() * 0.18);
                const d = (s.depth / rows) * (0.78 + rand() * 0.18);
                const h = s.height * (0.45 + rand() * 0.5);
                const geo = new THREE.BoxGeometry(w, h, d);
                const slab = new THREE.Mesh(geo, stoneMaterial());
                slab.castShadow = true;
                const edges = new THREE.EdgesGeometry(geo);
                slab.add(new THREE.LineSegments(edges, crack));
                disposables.push(geo, edges);
                // The number rides on the slab at the front middle, as it did on the step, and that slab keeps
                // nearly level as it floats, so the number still reads.
                const numbered = c === 1 && r === 1;
                if (numbered) slab.add(this.wreckNumber(Math.abs(v), color, w, h, disposables));
                const from = new THREE.Vector3(s.x + ((c + 0.5) / cols - 0.5) * s.width, s.top - h / 2, s.z + ((r + 0.5) / rows - 0.5) * s.depth);
                add(slab, from, numbered ? 0.2 : c / (cols - 1), numbered);
            }
        }
        // And chips, flung further.
        for (let i = 0; i < 7; i++) {
            const geo = new THREE.TetrahedronGeometry(0.03 + rand() * 0.03);
            const chip = new THREE.Mesh(geo, stoneMaterial());
            const edges = new THREE.EdgesGeometry(geo);
            chip.add(new THREE.LineSegments(edges, crack));
            disposables.push(geo, edges);
            add(chip, new THREE.Vector3(s.x + (rand() - 0.5) * s.width, s.top, s.z + (rand() - 0.5) * s.depth), 0.3 + rand() * 0.9);
        }
        // A faint glow in the side's color beneath the pieces, so they read as one broken step, not litter.
        const middle = shards.reduce((sum, p) => sum.add(p.rest), new THREE.Vector3()).divideScalar(shards.length);
        const glowGeo = new THREE.PlaneGeometry(1.5, 1.5);
        glowGeo.rotateX(-Math.PI / 2);
        const glowMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
        disposables.push(glowGeo, glowMat);
        const glow = new THREE.Mesh(glowGeo, glowMat);
        glow.position.set(middle.x, middle.y - 0.25, middle.z);
        glow.renderOrder = 1;
        group.add(glow);
        this.group.add(group);
        const wreck: Wreck = { side, v, group, shards, burst, disposables, glow: glowMat };
        this.placeWreck(wreck, 0);
        return wreck;
    }

    /** The step's number on a shard: faint, in the side's color. */
    private wreckNumber(n: number, color: string, w: number, h: number, disposables: { dispose(): void }[]): THREE.Mesh {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 96;
        const ctx = canvas.getContext('2d')!;
        ctx.font = '700 64px Orbitron, Oxanium, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        ctx.fillText(String(n), 48, 51);
        const map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        const geo = new THREE.PlaneGeometry(Math.max(0.17, w * 1.3), Math.max(0.17, w * 1.3));
        geo.rotateX(-Math.PI / 2);
        const material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.75, depthWrite: false });
        disposables.push(map, geo, material);
        const label = new THREE.Mesh(geo, material);
        label.position.y = h / 2 + 0.004;
        label.renderOrder = 3;
        return label;
    }

    /** A wreck's shards where its burst has taken them, bobbing and turning slowly once settled. */
    private placeWreck(w: Wreck, dt: number): void {
        const k = w.burst;
        w.glow.opacity = k * (0.2 + 0.05 * Math.sin(this.time.value * 0.8 + w.v));
        for (const s of w.shards) {
            s.object.position.lerpVectors(s.from, s.rest, k);
            // Thrown up a little on the way out.
            s.object.position.y += Math.sin(k * Math.PI) * 0.2 + k * Math.sin(this.time.value * 0.7 + s.phase) * 0.035;
            const turn = dt * (0.3 + 6 * (1 - k));
            s.object.rotation.x += s.spin.x * turn;
            s.object.rotation.y += s.spin.y * turn;
            s.object.rotation.z += s.spin.z * turn;
        }
    }

    private dropWreck(w: Wreck): void {
        w.group.removeFromParent();
        for (const d of w.disposables) d.dispose();
    }

    setValue(value: number): void {
        this.value = value;
        this.z = this.zFor(value);
        this.lift = 0;
    }

    /**
     * The track as a drop target while a die that can Pull is dragged: 1
     * outlined in the puller's color, 2 bright (the die is held over it), 0
     * not a target.
     */
    setDropTarget(level: number, side: PlayerSide | null): void {
        this.dropGoal = level;
        if (side) this.dropSide = side;
    }

    /**
     * Where a previewed move would take the Force (null: none): a ghost
     * marble waits there. What it means is said by the status label beside
     * the track (the HUD), not here, so nothing covers the ghost.
     */
    setPreview(value: number | null, side: PlayerSide | null = null): void {
        if (value === this.value) value = null;
        this.preview = value;
        this.previewSide = side;
    }

    // ─── Moving ─────────────────────────────────────────────────────────────

    /**
     * Moves the marble to `to`, notch by notch: it waves, speeds up, crosses
     * each notch (lighting it, and calling `cross`), overshoots a little and
     * settles (calling `land`). Resolves false if cancelled.
     */
    async moveTo(to: number, animator: Animator, hooks: ForceMoveHooks = {}): Promise<boolean> {
        const from = this.value;
        const steps = Math.abs(to - from);
        this.value = to;
        if (!steps) return true;
        const dir = Math.sign(to - from);
        const zFrom = this.z;
        const zTo = this.zFor(to);
        const seconds = Math.min(1.3, this.tuning.moveSeconds * (1 + 0.55 * (steps - 1)));
        this.flash = Math.max(this.flash, 0.6);
        let crossed = 0;
        const done = await animator.tween(
            seconds,
            (k, t) => {
                this.z = zFrom + (zTo - zFrom) * k;
                this.lift = Math.sin(t * Math.PI) * 0.045 * Math.min(2.5, steps);
                while (crossed < steps && k >= (crossed + 1) / steps - 1e-4) {
                    crossed++;
                    const v = from + dir * crossed;
                    this.lightSeat(v, 1);
                    if (v === 0) this.zeroFlash = 1;
                    if (crossed < steps) hooks.cross?.(v);
                }
            },
            FORCE_EASINGS[this.tuning.moveEasing]
        );
        this.lift = 0;
        if (!done) return false;
        this.z = zTo;
        this.flash = 1;
        this.lightSeat(to, 1.6);
        hooks.land?.(to);
        return true;
    }

    /** A side has just taken the lead: its emblem flares. */
    seize(side: PlayerSide): void {
        this.emblems[side].flare = 1;
        this.flash = Math.max(this.flash, 1.2);
    }

    /** The marble has reached a side's end: everything blazes. */
    win(side: PlayerSide): void {
        this.emblems[side].flare = 1.2;
        this.victory = 1;
        this.flash = 1.6;
    }

    private lightSeat(v: number, amount: number): void {
        const i = v + this.target;
        if (i >= 0 && i < this.seatFlash.length) this.seatFlash[i] = Math.max(this.seatFlash[i], amount);
    }

    // ─── Frame ──────────────────────────────────────────────────────────────

    tick(dt: number, reducedMotion: boolean): void {
        const t = this.tuning;
        if (!reducedMotion) this.time.value += dt * (0.6 + t.swirlSpeed);
        this.flash = Math.max(0, this.flash - dt * 1.6);
        this.zeroFlash = Math.max(0, this.zeroFlash - dt * 2.5);
        this.victory = Math.max(0, this.victory - dt * 0.35);

        // How far, and toward whom, the marble leans (it follows the marble while it moves).
        const lean = this.half ? Math.max(-1, Math.min(1, this.z / this.half)) : 0;
        const energy = Math.abs(lean);
        const side: PlayerSide | null = lean > 0.001 ? 'light' : lean < -0.001 ? 'dark' : null;
        // A notch's worth of lean already shows the side's color; it deepens toward the end.
        const k = side ? Math.min(1, 0.6 + energy * 0.8) : 0;
        const pal = side ? this.palettes[side] : NEUTRAL_PALETTE;
        this.mixed.core.copy(NEUTRAL_PALETTE.core).lerp(pal.core, k);
        this.mixed.veinA.copy(NEUTRAL_PALETTE.veinA).lerp(pal.veinA, k);
        this.mixed.veinB.copy(NEUTRAL_PALETTE.veinB).lerp(pal.veinB, k);
        this.mixed.rim.copy(NEUTRAL_PALETTE.rim).lerp(pal.rim, k);
        // The channel's color eases across when the lead changes sides.
        this.leanGoal.set(side === 'dark' ? t.darkColor : side === 'light' ? t.lightColor : '#e9e4ff');
        this.lean.lerp(this.leanGoal, reducedMotion ? 1 : Math.min(1, dt * 5));

        // Each emblem glides to its side's last step (after a step breaks).
        for (const s of SIDES) {
            const at = this.emblems[s].group.position;
            at.z += (this.emblemGoal[s] - at.z) * (reducedMotion ? 1 : Math.min(1, dt * 2.2));
        }
        // The wrecks of broken steps, floating.
        for (const w of this.wrecks) this.placeWreck(w, reducedMotion ? 0 : dt);

        // The marble.
        const r = t.marbleRadius;
        const bob = reducedMotion ? 0 : Math.sin(this.time.value * 1.7) * 0.018;
        const y = this.restY(this.z) + this.lift + bob;
        this.marble.scale.setScalar(r);
        this.marble.position.set(FORCE_X, y, this.z);
        const u = this.marbleMat.uniforms;
        u.uTime.value = this.time.value * t.swirlSpeed * 2;
        u.uCore.value = t.coreIntensity * (0.8 + energy * 1.1 + this.victory);
        u.uVein.value = t.veinIntensity;
        u.uClear.value = t.transparency;
        u.uRough.value = t.roughness;
        u.uGlow.value = t.glow;
        u.uFlash.value = this.flash;
        u.uEnergy.value = energy;
        u.uCoreColor.value.copy(this.mixed.core);
        u.uVeinA.value.copy(this.mixed.veinA);
        u.uVeinB.value.copy(this.mixed.veinB);
        u.uRim.value.copy(this.mixed.rim);
        this.halo.position.copy(this.marble.position);
        this.halo.scale.setScalar(r * (3.4 + energy * 2.2 + this.flash * 1.5));
        this.halo.material.color.copy(this.lean).multiplyScalar((0.18 + energy * 0.3 + this.flash * 0.35) * t.glow);
        // A little of its light on the channel's walls (strong, it would glare off the glass floor).
        this.marbleLight.position.set(FORCE_X, y + r * 0.6, this.z);
        this.marbleLight.color.copy(this.lean);
        this.marbleLight.intensity = (0.22 + energy * 0.6 + this.flash * 0.5) * t.glow;

        // The channel.
        if (this.core) {
            const c = this.core.material.uniforms;
            c.uLight.value.set(t.lightColor);
            c.uDark.value.set(t.darkColor);
            c.uLean.value.copy(this.lean);
            c.uValueZ.value = this.z;
            c.uEnergy.value = Math.min(1, energy + this.victory * 0.5);
            c.uFlash.value = this.flash;
            c.uZeroFlash.value = this.zeroFlash;
            c.uParticles.value = reducedMotion ? 0 : t.particles;
            c.uGlow.value = t.glow;
            c.uPreview.value = this.preview === null ? 0 : 1;
            c.uPreviewZ.value = this.preview === null ? this.z : this.zFor(this.preview);
            const mover = this.previewSide ?? (this.preview !== null && this.preview > this.value ? 'light' : 'dark');
            c.uPickColor.value.set(mover === 'light' ? t.lightColor : t.darkColor);
        }

        // The helix's strands carry the Force's light, as the channel's floor does.
        if (this.helix) {
            const h = this.helix.strands.uniforms;
            h.uLight.value.set(t.lightColor);
            h.uDark.value.set(t.darkColor);
            h.uLean.value.copy(this.lean);
            h.uValueZ.value = this.z;
            h.uEnergy.value = Math.min(1, energy + this.victory * 0.5);
            h.uFlash.value = this.flash;
            h.uGlow.value = t.glow * (1 + 0.12 * this.drop);
            h.uPreview.value = this.preview === null ? 0 : 1;
            h.uPreviewZ.value = this.preview === null ? this.z : this.zFor(this.preview);
            const mover = this.previewSide ?? (this.preview !== null && this.preview > this.value ? 'light' : 'dark');
            h.uPickColor.value.set(mover === 'light' ? t.lightColor : t.darkColor);
        }

        // The seats: dim gold, the lit stretch in the lean's color, crossed ones flashing.
        if (this.seats) {
            const n = this.seatFlash.length;
            for (let i = 0; i < n; i++) {
                const v = i - this.target;
                this.seatFlash[i] = Math.max(0, this.seatFlash[i] - dt * 2.2);
                const vz = this.zFor(v);
                const lit = side && (side === 'light' ? vz >= -0.01 && vz <= this.z + 0.01 : vz <= 0.01 && vz >= this.z - 0.01);
                const end = Math.abs(v) === this.target;
                if (v === 0) this.seatColor.set('#ffe2a6').multiplyScalar(0.85);
                else if (end) this.seatColor.set(v > 0 ? t.lightColor : t.darkColor).multiplyScalar(0.55);
                else this.seatColor.set('#8a6a30').multiplyScalar(0.55);
                if (lit) this.seatColor.lerp(this.scratch.copy(this.lean).multiplyScalar(0.9 + energy), 0.7);
                const f = this.seatFlash[i];
                if (f > 0) this.seatColor.lerp(this.scratch.copy(this.lean).multiplyScalar(1.4 + f), Math.min(1, f));
                this.seats.setColorAt(i, this.seatColor);
            }
            if (this.seats.instanceColor) this.seats.instanceColor.needsUpdate = true;
        }

        // As a drop target: an outline in the puller's color, breathing; bright with the die over it.
        this.drop += (this.dropGoal - this.drop) * Math.min(1, dt * 10);
        if (this.dropOutline) {
            const beat = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time.value * 5);
            const d = this.dropMat.uniforms;
            d.uColor.value.set(this.dropSide === 'light' ? t.lightColor : t.darkColor);
            d.uIntensity.value = Math.min(1, this.drop) * (0.22 + 0.12 * beat) + Math.max(0, this.drop - 1) * 0.36;
            d.uTime.value = this.time.value;
            this.dropOutline.visible = this.drop > 0.01;
        }
        if (this.core) this.core.material.uniforms.uGlow.value = t.glow * (1 + 0.12 * this.drop);

        // The ghost marble at the preview's value.
        this.ghost.visible = this.preview !== null;
        if (this.preview !== null) {
            const gz = this.zFor(this.preview);
            const mover = this.previewSide ?? (this.preview > this.value ? 'light' : 'dark');
            const wins = Math.abs(this.preview) >= this.target;
            const wave = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time.value * 4.5);
            this.ghost.scale.setScalar(r * (wins ? 1.08 + wave * 0.06 : 1));
            this.ghost.position.set(FORCE_X, this.restY(gz), gz);
            const g = this.ghostMat.uniforms;
            g.uTime.value = this.time.value;
            g.uRim.value.set(mover === 'light' ? t.lightColor : t.darkColor).multiplyScalar(wins ? 2.4 : 1.7);
            g.uVeinA.value.copy(this.palettes[mover].veinA);
            g.uVeinB.value.copy(this.palettes[mover].veinB);
            g.uCoreColor.value.copy(this.palettes[mover].core);
            g.uOpacity.value = 0.75 + wave * 0.25;
            // Its seat glows, so the landing notch reads even under the label.
            this.lightSeat(this.preview, 0.5 + wave * 0.5);
        }

        // The emblems: the leading side's glows, more as it nears its end.
        for (const s of SIDES) {
            const e = this.emblems[s];
            e.flare = Math.max(0, e.flare - dt * 0.9);
            const toward = s === 'light' ? Math.max(0, lean) : Math.max(0, -lean);
            const previewWin = this.preview !== null && Math.abs(this.preview) >= this.target && (this.preview > 0 ? 'light' : 'dark') === s;
            const heat = toward * toward + e.flare + (previewWin ? 0.4 : 0);
            e.material.emissiveIntensity = (0.06 + toward * 0.5 + heat * 0.9) * t.glow;
            e.light.intensity = (0.15 + heat * 2.2) * t.glow;
            e.glow.material.opacity = Math.min(1, (0.03 + toward * 0.3 + e.flare * 0.6) * t.glow);
            e.glow.scale.setScalar(0.7 + toward * 0.5 + e.flare * 0.8);
            // The Sun turns; the Moon rocks.
            const face = e.group.children[0];
            if (!reducedMotion) {
                if (s === 'light') face.rotation.z += dt * (0.08 + toward * 0.6 + e.flare);
                else face.rotation.z = Math.sin(this.time.value * 0.6) * (0.12 + toward * 0.2 + e.flare * 0.3);
            }
        }
    }

    dispose(): void {
        for (const w of this.wrecks) this.dropWreck(w);
        this.wrecks = [];
        this.dropMat.dispose();
        this.unsubscribe();
    }
}
