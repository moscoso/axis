import * as THREE from 'three';
import type { PlayerSide } from 'axis-models';
import { darkMetalMaterial, goldMaterial, lightMetalMaterial } from './board-kit';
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
import { buildHelix, Helix } from './force-helix';
import { FORCE_EASINGS, FORCE_GEOMETRY_KEYS, forceTuning, ForceTuning } from './force-tuning';
import { FORCE_X } from './layout';
import { glowTexture } from './textures';
import { Animator } from './tween';
import { rectLoop, ribbonGeometry, ribbonMaterial, RibbonUniforms } from './territory-outline';

const SIDES = ['light', 'dark'] as const;

/** What the world does as the marble moves: a tick for each notch it crosses, an impact as it lands. */
export interface ForceMoveHooks {
    cross?(value: number): void;
    land?(value: number): void;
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
            this.emblems[side].group.position.set(cx, TRACK_TOP + 0.24, side === 'light' ? z0 + 0.3 : -(z1 - 0.3));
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
            const scale = v === 0 ? 1.55 : Math.abs(v) === this.target ? 1.45 : 1;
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
        const helix = buildHelix(
            { cx, half: this.half, target: this.target, width: this.tuning.helixWidth, rise: this.tuning.stairRise, lightColor: this.tuning.lightColor, darkColor: this.tuning.darkColor },
            this.time
        );
        this.helix = helix;
        this.core = null;
        this.built.add(helix.group);
        const outline = new THREE.Mesh(ribbonGeometry([rectLoop(cx, 0, helix.halfWidth, helix.end + 0.55)], { inset: -0.04, radius: 0.3, halfWidth: 0.06, y: 0.07 }), this.dropMat);
        outline.renderOrder = 6;
        outline.visible = false;
        this.dropOutline = outline;
        this.built.add(outline);
        for (const side of SIDES) this.emblems[side].group.position.set(cx, 0.24, side === 'light' ? helix.end + 0.3 : -(helix.end + 0.3));
        // A soft glow pad under every step's number (lit from 0 to the marble), drawn beneath the number so it never crosses it.
        const count = this.target * 2 + 1;
        const pad = new THREE.CircleGeometry(0.16, 32);
        pad.rotateX(-Math.PI / 2);
        const seatMat = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true });
        seatMat.userData['own'] = true;
        this.seats = new THREE.InstancedMesh(pad, seatMat, count);
        this.seats.renderOrder = 2;
        const m = new THREE.Matrix4();
        for (let i = 0; i < count; i++) {
            const v = i - this.target;
            const z = this.zFor(v);
            const scale = v === 0 ? 1.4 : Math.abs(v) === this.target ? 1.3 : 1;
            // Centred on the step's number (which sits a touch toward the camera).
            m.makeScale(scale, 1, scale).setPosition(cx, helix.stepTop(z) + 0.002, z + 0.013);
            this.seats.setMatrixAt(i, m);
            this.seats.setColorAt(i, this.seatColor.setRGB(0, 0, 0));
        }
        this.seatFlash = new Float32Array(count);
        this.built.add(this.seats);
        this.z = this.zFor(this.value);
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
        this.build();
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
     * Moves the marble to `to`, notch by notch: it pulses, speeds up, crosses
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
            const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time.value * 4.5);
            this.ghost.scale.setScalar(r * (wins ? 1.08 + pulse * 0.06 : 1));
            this.ghost.position.set(FORCE_X, this.restY(gz), gz);
            const g = this.ghostMat.uniforms;
            g.uTime.value = this.time.value;
            g.uRim.value.set(mover === 'light' ? t.lightColor : t.darkColor).multiplyScalar(wins ? 2.4 : 1.7);
            g.uVeinA.value.copy(this.palettes[mover].veinA);
            g.uVeinB.value.copy(this.palettes[mover].veinB);
            g.uCoreColor.value.copy(this.palettes[mover].core);
            g.uOpacity.value = 0.75 + pulse * 0.25;
            // Its seat glows, so the landing notch reads even under the label.
            this.lightSeat(this.preview, 0.5 + pulse * 0.5);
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
        this.dropMat.dispose();
        this.unsubscribe();
    }
}
