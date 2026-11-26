import * as THREE from 'three';
import type { Meridian, PlayerSide } from 'axis-models';
import { RUNE_H, RUNE_Y, SLAB_HALF, TILE_TOP } from './layout';
import { DARK_RUNE, darkRuneGeometry, flatPlane, LIGHT_RUNE, lightRuneGeometry } from './piece-geometry';
import { contactTexture, disposeMaps, poolTexture, RUNE_GLOW, runeFaceMaps, runeSideMaps, SurfaceMaps } from './piece-textures';
import { Animator, ease } from './tween';

/**
 * The turn about y that `SupplyStack` (world.ts) gives each side's coins. The
 * Dark geometry is pre-turned by the opposite amount, so a coin turned by this
 * shows its octagon square to the camera. Use it for any mesh of the kit.
 */
export const RUNE_YAW: Record<PlayerSide, number> = { light: 0, dark: Math.PI / 6 };

/** How far a piece's centre sits above RUNE_Y so its lowest point (half its height down) rests on the tile. */
const REST: Record<PlayerSide, number> = {
    light: LIGHT_RUNE.dome - RUNE_H / 2,
    dark: DARK_RUNE.table - RUNE_H / 2,
};
/** Emissive intensity of the face engraving and the waist seam at full glow. */
const FACE_LIGHT: Record<PlayerSide, number> = { light: 2.4, dark: 2.4 };
const SEAM_LIGHT: Record<PlayerSide, number> = { light: 2, dark: 2.6 };
/** The kit's own (shared) seam: the dormant glimmer of coins in the supply. */
const SEAM_DORMANT = 0.25;
/** Light spilled on the tile under an Active Rune. */
const POOL_OPACITY: Record<PlayerSide, number> = { light: 0.32, dark: 0.4 };
/**
 * An Exhausted Rune's band is tarnished: darker, rougher, its glaze dulled.
 * Values at glow 0; glow 1 restores the polished kit material.
 */
const TARNISH = { color: 0.55, roughness: 2.1, clearcoat: 0.25 };
/** An Active Rune floats this far above its tile; an Exhausted one rests on it. */
const ACTIVE_LIFT = 0.014;

/**
 * Shared geometry, materials and maps for Rune tokens, built once per world.
 *
 * Light is a round ivory piece in a gold bezel, domed on both faces; Dark an
 * octagonal obsidian gem with faceted crowns and a metal girdle. Each is
 * two-sided: group 1 (top) is the Active face, group 2 (bottom) the Exhausted
 * face, so a token or a supply coin turns over to change state (rotation.x 0
 * or π). `materials[side]` is [band, Active face, Exhausted face].
 */
export class RuneKit {
    readonly geometry: Record<PlayerSide, THREE.BufferGeometry>;
    readonly materials: Record<PlayerSide, THREE.MeshPhysicalMaterial[]>;
    /** Turn to give a mesh of `geometry[side]` about y (see RUNE_YAW). */
    readonly yaw = RUNE_YAW;
    readonly decal = flatPlane();
    readonly contactMaterial: THREE.MeshBasicMaterial;
    readonly poolTexture = poolTexture();
    private readonly maps: SurfaceMaps[] = [];

    constructor() {
        this.geometry = { light: lightRuneGeometry(), dark: darkRuneGeometry(RUNE_YAW.dark) };
        this.materials = { light: this.build('light'), dark: this.build('dark') };
        this.contactMaterial = new THREE.MeshBasicMaterial({
            map: contactTexture(),
            color: '#000000',
            transparent: true,
            opacity: 0.75,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
        });
    }

    private build(side: PlayerSide): THREE.MeshPhysicalMaterial[] {
        const band = runeSideMaps(side);
        const active = runeFaceMaps(side, 'active');
        const exhausted = runeFaceMaps(side, 'exhausted');
        this.maps.push(band, active, exhausted);
        const dark = side === 'dark';
        const surface = (maps: SurfaceMaps, glow: boolean) =>
            new THREE.MeshPhysicalMaterial({
                map: maps.map,
                normalMap: maps.normalMap,
                roughnessMap: maps.orm,
                metalnessMap: maps.orm,
                clearcoatMap: maps.orm,
                roughness: 1,
                metalness: 1,
                clearcoat: 1,
                clearcoatRoughness: dark ? 0.05 : 0.14,
                emissive: glow ? RUNE_GLOW[side] : '#000000',
                emissiveMap: glow ? maps.emissiveMap : null,
                emissiveIntensity: glow ? FACE_LIGHT[side] : 0,
                ...(dark ? { iridescence: 0.3, iridescenceMap: maps.orm, iridescenceIOR: 1.35, iridescenceThicknessRange: [160, 420] as [number, number] } : {}),
            });
        // The shared materials dress the supply coins: their light is held back.
        // Tokens clone them and drive their own light in `tick`.
        const bandMaterial = surface(band, true);
        bandMaterial.emissiveIntensity = SEAM_DORMANT;
        const activeFace = surface(active, true);
        activeFace.emissiveIntensity = FACE_LIGHT[side] * 0.4;
        return [bandMaterial, activeFace, surface(exhausted, false)];
    }

    dispose(): void {
        for (const side of ['light', 'dark'] as const) {
            this.geometry[side].dispose();
            this.materials[side].forEach(m => m.dispose());
        }
        this.maps.forEach(disposeMaps);
        this.decal.dispose();
        this.contactMaterial.map?.dispose();
        this.contactMaterial.dispose();
        this.poolTexture.dispose();
    }
}

/**
 * One Rune on the board (or flying to it, or a ghost previewing a placement).
 *
 * Active: the face engraving and the waist seam carry the side's inner light,
 * breathing slowly, with a pool of that light on the tile, and the piece rides
 * a hair above its tile. Exhausted: turned over to its matte face, engraving
 * dark, resting on the tile. Charging and exhausting turn it over with an
 * anticipation, an impact and a short settle.
 */
export class RuneToken {
    readonly group = new THREE.Group();
    /** Turns over (rotation.x) and hops; holds the coin. */
    readonly body = new THREE.Group();
    state: Meridian.RuneState;
    private readonly coin: THREE.Mesh;
    /** Per-token copies (the band and the Active face), so each token's light is its own. */
    private readonly band: THREE.MeshPhysicalMaterial;
    private readonly face: THREE.MeshPhysicalMaterial;
    private readonly owned: THREE.Material[] = [];
    private readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
    private readonly contact: THREE.Mesh | null = null;
    /** 0 Exhausted … 1 Active: the steady inner light. */
    private glow: number;
    /** Transient light (a charge landing, an overflow), decaying in `tick`. */
    private flare = 0;
    /** Light from `burst`, driven by its tween. */
    private pulse = 0;
    /** Extra seam light while a charge gathers. */
    private kindle = 0;
    /** A landing squash, decaying in `tick`. */
    private squash = 0;
    private lift: number;
    private animating = false;
    private last = -1;
    /** Reduced motion, as last passed to `tick`. */
    private still = false;
    private readonly phase = Math.random() * Math.PI * 2;

    constructor(
        readonly kit: RuneKit,
        readonly owner: PlayerSide,
        state: Meridian.RuneState,
        private readonly ghost = false
    ) {
        this.state = state;
        const shared = kit.materials[owner];
        this.band = shared[0].clone();
        this.face = shared[1].clone();
        this.owned.push(this.band, this.face);
        let materials: THREE.Material[] = [this.band, this.face, shared[2]];
        if (ghost) {
            const exhausted = shared[2].clone();
            this.owned.push(exhausted);
            materials = [this.band, this.face, exhausted];
            for (const m of materials) {
                m.transparent = true;
                m.opacity = 0.5;
                m.depthWrite = false;
            }
        }
        this.coin = new THREE.Mesh(kit.geometry[owner], materials);
        this.coin.rotation.y = kit.yaw[owner];
        this.coin.castShadow = !ghost;
        this.coin.receiveShadow = !ghost;
        this.body.add(this.coin);
        this.group.add(this.body);

        if (!ghost) {
            const poolMaterial = new THREE.MeshBasicMaterial({
                map: kit.poolTexture,
                color: RUNE_GLOW[owner],
                transparent: true,
                opacity: 0,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -3,
                polygonOffsetUnits: -3,
            });
            this.owned.push(poolMaterial);
            this.pool = new THREE.Mesh(kit.decal, poolMaterial);
            this.pool.scale.setScalar(1.15);
            this.pool.renderOrder = 2;
            this.contact = new THREE.Mesh(kit.decal, kit.contactMaterial);
            this.contact.scale.setScalar(owner === 'light' ? 0.92 : 0.98);
            this.contact.renderOrder = 1;
            this.group.add(this.contact, this.pool);
        }

        this.glow = state === 'active' ? 1 : 0;
        this.lift = state === 'active' ? ACTIVE_LIFT : 0;
        this.pose();
        this.group.position.y = RUNE_Y;
    }

    /** Snaps the body to the current state's resting pose. */
    private pose(): void {
        const active = this.state === 'active';
        this.body.rotation.set(active ? 0 : Math.PI, 0, 0);
        this.body.scale.setScalar(1);
        this.body.position.y = REST[this.owner] + this.lift;
        this.glow = active ? 1 : 0;
        this.kindle = 0;
    }

    /**
     * Turns the token over to `state`. Charging: it gathers (sinks, its seam
     * kindling), springs up and over, and lands lit with a flare that settles.
     * Exhausting: struck, it tumbles over low as its light gutters out and lands
     * with a dull settle.
     */
    async flipTo(state: Meridian.RuneState, animator: Animator): Promise<void> {
        if (state === this.state) return;
        this.state = state;
        const rest = REST[this.owner];
        const from = this.body.rotation.x;
        const to = state === 'active' ? 0 : Math.PI;
        const glow0 = this.glow;
        const lift0 = this.lift;
        this.animating = true;
        if (this.still) {
            // Reduced motion: no hop or tumble; the light changes and the face swaps halfway.
            const done = await animator.tween(0.3, (_k, t) => {
                this.glow = state === 'active' ? glow0 + (1 - glow0) * t : glow0 * (1 - t);
                this.body.rotation.x = t < 0.5 ? from : to;
            }, ease.linear);
            if (done && state === 'active') this.flare = 0.4;
            return this.settle();
        }
        if (state === 'active') {
            const gathered = await animator.tween(0.13, k => {
                this.body.position.y = rest + lift0 - 0.012 * k;
                this.body.scale.set(1 + 0.05 * k, 1 - 0.14 * k, 1 + 0.05 * k);
                this.kindle = 0.9 * k;
            }, ease.outQuad);
            if (!gathered) return this.settle();
            const turned = await animator.tween(0.3, (_k, t) => {
                const arc = Math.sin(t * Math.PI);
                this.body.position.y = rest + 0.34 * arc + ACTIVE_LIFT * t;
                this.body.rotation.x = from + (to - from) * ease.inOutCubic(t);
                const stretch = Math.max(0, 1 - t * 3);
                this.body.scale.set(1 - 0.04 * stretch, 1 + 0.1 * stretch, 1 - 0.04 * stretch);
                this.glow = glow0 + (1 - glow0) * ease.inQuad(t);
                this.kindle = 0.9 * (1 - t);
            }, ease.linear);
            if (!turned) return this.settle();
            this.lift = ACTIVE_LIFT;
            this.flare = 0.8;
            this.squash = 1;
        } else {
            const turned = await animator.tween(0.34, (_k, t) => {
                const arc = Math.sin(t * Math.PI);
                this.body.position.y = rest + lift0 * (1 - t) + 0.2 * arc;
                this.body.rotation.x = from + (to - from) * ease.inOutCubic(t);
                this.body.rotation.z = 0.16 * Math.sin(t * Math.PI * 2) * (1 - t);
                this.glow = glow0 * Math.max(0, 1 - t * 2.4);
            }, ease.linear);
            if (!turned) return this.settle();
            this.lift = 0;
            this.flare = 0;
            this.squash = 0.7;
        }
        this.settle();
    }

    private settle(): void {
        this.animating = false;
        this.lift = this.state === 'active' ? ACTIVE_LIFT : 0;
        this.pose();
    }

    /** Snaps to a state with no animation. */
    setState(state: Meridian.RuneState): void {
        if (state === this.state && this.animating) return;
        if (state !== this.state) {
            this.flare = 0;
            this.squash = 0;
        }
        this.state = state;
        this.animating = false;
        this.lift = state === 'active' ? ACTIVE_LIFT : 0;
        this.pose();
    }

    /** A brief surge of the inner light (charge, overflow, the win). */
    async burst(animator: Animator, amount = 1.5): Promise<void> {
        await animator.tween(0.45, (_k, t) => (this.pulse = amount * Math.sin(t * Math.PI) * (this.state === 'active' ? 1 : 0.6)), ease.linear);
        this.pulse = 0;
    }

    tick(time: number, reducedMotion: boolean): void {
        const dt = this.last < 0 ? 0 : THREE.MathUtils.clamp(time - this.last, 0, 0.1);
        this.last = time;
        this.still = reducedMotion;
        this.flare = Math.max(0, this.flare - dt * 2.4);
        this.squash = Math.max(0, this.squash - dt * 7);
        const breathe = reducedMotion ? 1 : 1 + 0.1 * Math.sin(time * 1.7 + this.phase);
        const light = this.glow * breathe + this.flare + this.pulse;
        this.face.emissiveIntensity = FACE_LIGHT[this.owner] * light;
        this.band.emissiveIntensity = SEAM_LIGHT[this.owner] * (light + this.kindle) + SEAM_DORMANT * (1 - this.glow);
        const g = THREE.MathUtils.clamp(this.glow, 0, 1);
        this.band.color.setScalar(TARNISH.color + (1 - TARNISH.color) * g);
        this.band.roughness = TARNISH.roughness + (1 - TARNISH.roughness) * g;
        this.band.clearcoat = TARNISH.clearcoat + (1 - TARNISH.clearcoat) * g;
        if (!this.animating) {
            const s = Math.sin(this.squash * Math.PI) * this.squash;
            this.body.scale.set(1 + 0.04 * s, 1 - 0.1 * s, 1 + 0.04 * s);
            this.body.position.y = REST[this.owner] + this.lift - 0.006 * s;
        }
        if (this.pool && this.contact) {
            // Decals lie on the tile under the token, and only while it is over the board.
            const p = this.group.position;
            const near = Math.abs(p.x) < SLAB_HALF && Math.abs(p.z) < SLAB_HALF ? Math.max(0, 1 - Math.abs(p.y - RUNE_Y) / 0.3) : 0;
            const y = (TILE_TOP + 0.004 - p.y) / Math.max(0.01, this.group.scale.y);
            this.pool.position.y = y + 0.001;
            this.contact.position.y = y;
            this.contact.visible = near > 0.01;
            this.contact.scale.setScalar((this.owner === 'light' ? 0.92 : 0.98) * (0.6 + 0.4 * near));
            this.pool.material.opacity = POOL_OPACITY[this.owner] * near * Math.min(2.5, this.glow * breathe + 0.6 * (this.flare + this.pulse));
            this.pool.visible = this.pool.material.opacity > 0.002;
        }
    }

    dispose(): void {
        this.owned.forEach(m => m.dispose());
    }
}
