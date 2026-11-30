import * as THREE from 'three';
import type { PlayerSide } from 'axis-models';
import { RUNE_H, RUNE_Y, SLAB_HALF, TILE_TOP } from './layout';
import { DARK_RUNE, darkRuneGeometry, flatPlane, sparShardGeometry, LIGHT_RUNE, lightRuneGeometry } from './piece-geometry';
import { contactTexture, disposeMaps, haloTexture, poolTexture, RUNE_GLOW, runeFaceMaps, runeSideMaps, SurfaceMaps } from './piece-textures';
import { Animator, ease } from './tween';

/**
 * The turn about y each side's Rune discs take. The Dark geometry is
 * pre-turned by the opposite amount, so a disc turned by this shows its
 * octagon square to the camera. Use it for any mesh of the kit.
 */
export const RUNE_YAW: Record<PlayerSide, number> = { light: 0, dark: Math.PI / 6 };

/** How far a disc's centre sits above RUNE_Y so its lowest point (half its height down) rests on the tile. */
const REST: Record<PlayerSide, number> = {
    light: LIGHT_RUNE.dome - RUNE_H / 2,
    dark: DARK_RUNE.table - RUNE_H / 2,
};
/** Emissive intensity of the kit's lit face. */
const FACE_LIGHT: Record<PlayerSide, number> = { light: 2.4, dark: 2.4 };
/** Emissive intensity of a disc's waist seam while a charge gathers in it. */
const SEAM_LIGHT: Record<PlayerSide, number> = { light: 2, dark: 2.6 };
/** The kit's own (shared) seam: a dormant glimmer. */
const SEAM_DORMANT = 0.25;
/** A Rune on the board shows the lit face and keeps a soft glimmer in its seam (a Rune has one look: no lit and unlit states any more). */
const SEAM_IDLE = SEAM_DORMANT;
/** The lit face's resting glow on a Rune. */
const FACE_REST = 0.4;
/** How much brighter a Rune's face grows (emissive intensity, a share of FACE_LIGHT) as a charge gathers in it. */
const FACE_KINDLE = 0.5;
/** Light spilled on the tile under a Spar. */
const POOL_OPACITY: Record<PlayerSide, number> = { light: 0.5, dark: 0.62 };
/**
 * The ring of light on the tile under a Spar: its strength and its size. Its
 * eight gaps lie on the board's axes and diagonals, the eight ways a Spar's
 * wave runs.
 */
const HALO_OPACITY: Record<PlayerSide, number> = { light: 0.5, dark: 0.75 };
const HALO_SCALE: Record<PlayerSide, number> = { light: 1.12, dark: 1.12 };
/**
 * The Spar floats with its girdle this far above where a Rune's centre rests
 * (about 0.55 over the tile, so its lower point clears it), bobbing by `BOB`.
 */
const SPAR_LIFT = 0.46;
const BOB = 0.032;
/**
 * The Spar's shard spins about its own axis (radians per second; the sides
 * turn opposite ways), and that axis leans a little (`TILT`) and slowly
 * circles (`PRECESS`), so it sways as it spins.
 */
const SPIN: Record<PlayerSide, number> = { light: 1.0, dark: -0.8 };
const TILT = 0.06;
const PRECESS = 0.4;
const UP = new THREE.Vector3(0, 1, 0);
const tmpAxis = new THREE.Vector3();
const tmpLean = new THREE.Quaternion();
const tmpSpin = new THREE.Quaternion();
/** The Spar's inner light (emissive intensity) at full glow; Light's glow color is brighter, so it runs lower. */
const SPAR_LIGHT: Record<PlayerSide, number> = { light: 0.45, dark: 0.55 };
/** Ghost previews are see-through. */
const GHOST_OPACITY = 0.5;
/** The Core: its heart's light, its cage's opacity, and how fast the cage turns (radians a second). */
const CORE_LIGHT: Record<PlayerSide, number> = { light: 0.55, dark: 0.85 };
const CAGE_OPACITY = 0.9;
const CAGE_SPIN: Record<PlayerSide, number> = { light: 0.55, dark: -0.45 };

/**
 * The Spar's surface, the floating shard's recipe: a deep, saturated body
 * (amber for Light, violet for Dark) with a mirror finish, iridescent "fire",
 * and large flat facets that each keep a shade of their own (`aFacet`), as
 * light bounces inside a real gem, so bright and dark facets sweep past as it
 * spins. Its inner light also varies by facet and is strongest along faces
 * seen edge-on. The material's `emissiveIntensity` scales that light, so each
 * Spar drives its own.
 */
function sparShardMaterial(side: PlayerSide, environment: THREE.Texture | null): THREE.MeshPhysicalMaterial {
    const light = side === 'light';
    const material = new THREE.MeshPhysicalMaterial({
        color: light ? '#a9b2c1' : '#6a34f0',
        emissive: light ? '#c8d0de' : '#9466ff',
        emissiveIntensity: 0,
        roughness: 0.03,
        metalness: 0.15,
        ior: 1.9,
        specularIntensity: 1,
        clearcoat: light ? 0.6 : 1,
        clearcoatRoughness: 0.02,
        iridescence: 0.45,
        iridescenceIOR: 1.6,
        iridescenceThicknessMinimum: 140,
        iridescenceThicknessMaximum: 520,
        envMap: environment,
        envMapIntensity: light ? 1.0 : 1.3,
        flatShading: true,
    });
    const edgeLight = light ? '0.8' : '0.65';
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float aFacet;\nvarying float vFacet;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacet = aFacet;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vFacet;')
            .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.3, 1.45, vFacet);')
            .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                {
                    float edge = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.0);
                    totalEmissiveRadiance *= (0.55 + ${edgeLight} * edge) * mix(0.35, 1.7, vFacet * vFacet);
                }`
            );
    };
    material.customProgramCacheKey = () => `axis-gem-shard-${side}`;
    return material;
}

/**
 * Shared geometry, materials and maps for Rune tokens, built once per world.
 *
 * A token is a Rune (tier 1), a Spar (tier 2) or a Core (tier 3). The Rune is a flat engraved
 * disc. Light's is a round ivory piece in a gold bezel, domed on both faces;
 * Dark's an octagonal obsidian gem with faceted crowns and a metal girdle.
 * Each disc is two-sided: group 1 (top) is the lit face, group 2 (bottom) the
 * plain one; tokens lie lit face up. `materials[side]` is [band, lit face,
 * plain face]. The Spar is a floating crystal shard (`shardGeometry`), each with
 * its own material from `sparMaterial`.
 */
export class RuneKit {
    readonly geometry: Record<PlayerSide, THREE.BufferGeometry>;
    readonly materials: Record<PlayerSide, THREE.MeshPhysicalMaterial[]>;
    /** Turn to give a mesh of `geometry[side]` about y (see RUNE_YAW). */
    readonly yaw = RUNE_YAW;
    readonly decal = flatPlane();
    readonly contactMaterial: THREE.MeshBasicMaterial;
    readonly poolTexture = poolTexture();
    readonly haloTexture = haloTexture();
    /** The Spar's shard; morph target 0 draws its points in. */
    readonly shardGeometry = sparShardGeometry();
    /** The Core's heart, and the wire cage round it (an icosahedron's edges). */
    readonly coreHeartGeometry = new THREE.SphereGeometry(0.115, 32, 20);
    readonly coreCageGeometry = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.3, 0));
    private readonly maps: SurfaceMaps[] = [];
    private environment: THREE.Texture | null = null;
    private readonly gems = new Set<THREE.MeshPhysicalMaterial>();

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

    /**
     * Gives the Spars their own reflections of `environment` (the scene's is
     * dimmed for everything else), which is most of what makes them shine.
     */
    setEnvironment(environment: THREE.Texture | null): void {
        this.environment = environment;
        for (const material of this.gems) {
            material.envMap = environment;
            material.needsUpdate = true;
        }
    }

    /** A new material for one Spar's shard, so each drives its own light. Hand it back with `release`. */
    sparMaterial(side: PlayerSide): THREE.MeshPhysicalMaterial {
        const material = sparShardMaterial(side, this.environment);
        this.gems.add(material);
        return material;
    }

    release(material: THREE.MeshPhysicalMaterial): void {
        this.gems.delete(material);
        material.dispose();
    }

    private build(side: PlayerSide): THREE.MeshPhysicalMaterial[] {
        const band = runeSideMaps(side);
        const lit = runeFaceMaps(side, 'spar');
        const plain = runeFaceMaps(side, 'rune');
        this.maps.push(band, lit, plain);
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
                ...(dark ? { iridescence: 0.3, iridescenceMap: maps.orm, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 160, iridescenceThicknessMaximum: 420 } : {}),
            });
        // The shared materials hold their light back; tokens clone them and drive their own light in `tick`.
        const bandMaterial = surface(band, true);
        bandMaterial.emissiveIntensity = SEAM_DORMANT;
        const litFace = surface(lit, true);
        litFace.emissiveIntensity = FACE_LIGHT[side] * 0.4;
        return [bandMaterial, litFace, surface(plain, false)];
    }

    dispose(): void {
        for (const side of ['light', 'dark'] as const) {
            this.geometry[side].dispose();
            this.materials[side].forEach(m => m.dispose());
        }
        this.maps.forEach(disposeMaps);
        this.decal.dispose();
        this.shardGeometry.dispose();
        this.coreHeartGeometry.dispose();
        this.coreCageGeometry.dispose();
        this.gems.forEach(m => m.dispose());
        this.gems.clear();
        this.contactMaterial.map?.dispose();
        this.contactMaterial.dispose();
        this.poolTexture.dispose();
        this.haloTexture.dispose();
    }
}

/** Sets a material's opacity, making it transparent only while it needs to be. */
function setFade(material: THREE.Material, fade: number, ghost: boolean): void {
    const transparent = ghost || fade < 0.999;
    if (material.transparent !== transparent) {
        material.transparent = transparent;
        material.needsUpdate = true;
    }
    material.opacity = (ghost ? GHOST_OPACITY : 1) * fade;
}

/**
 * One Rune or Spar on the board (or flying to it, or a ghost previewing a
 * placement).
 *
 * Rune: the engraved disc, plain face up, resting flat and still on the tile
 * with its lit face up and a soft glow. Spar: a tall, double-pointed six-sided
 * crystal floating upright over its tile, spinning on a slightly leaning,
 * slowly circling axis and bobbing, its inner light breathing, over a pool of
 * that light ringed by a broken circle whose eight gaps mark the ways its
 * wave runs.
 *
 * Charging, the disc lifts, light gathers in it, and it draws into the heart
 * of the light as the shard grows out of it, its points extending, ending in a
 * small flare. Struck, the shard jolts, its points draw in as its light dims,
 * and it drops back into a disc with a dull settle.
 */
/** The tiers a token shows: a Rune, a Spar or a Core. An Atom is drawn by `atom-view.ts`. */
export type StoneTier = 'rune' | 'spar' | 'core';

export class RuneToken {
    readonly group = new THREE.Group();
    /** Bobs and squashes; holds the disc (the Rune) and the shard (the Spar). */
    readonly body = new THREE.Group();
    tier: StoneTier;
    private readonly coin: THREE.Mesh;
    /** Holds the shard where it floats; animations kick and drop it. */
    private readonly shard = new THREE.Group();
    /** The Core: a glowing heart in a wire cage, floating where the shard does. */
    private readonly core = new THREE.Group();
    private readonly heart: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    private readonly cage: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    /** The Core's size (0 gone … 1) and opacity. */
    private coreSize: number;
    private coreFade = 1;
    /** The shard itself, spinning on its leaning axis inside `shard`. */
    private readonly shardMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    /** How far the shard has turned on its own axis. */
    private spin = Math.random() * Math.PI * 2;
    /** Per-token copies, so each token's light (and fade) is its own. */
    private readonly band: THREE.MeshPhysicalMaterial;
    private readonly face: THREE.MeshPhysicalMaterial;
    private readonly spar: THREE.MeshPhysicalMaterial;
    private readonly owned: THREE.Material[] = [];
    private readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
    private readonly contact: THREE.Mesh | null = null;
    private readonly halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
    /** 0 Rune … 1 Spar: the steady inner light. */
    private glow: number;
    /** Transient light (a charge landing), decaying in `tick`. */
    private flare = 0;
    /** Light from `burst`, driven by its tween. */
    private wave = 0;
    /** Light gathering in the disc while it charges. */
    private kindle = 0;
    /** A landing squash, decaying in `tick`. */
    private squash = 0;
    /** The disc's and the shard's sizes (0 gone … 1), and how far the shard's points reach (0 drawn in … 1). */
    private discSize: number;
    private shardSize: number;
    private reach: number;
    /** Opacity of the disc and the shard (a reduced-motion crossfade). */
    private discFade = 1;
    private shardFade = 1;
    private animating = false;
    private last = -1;
    /** Reduced motion, as last passed to `tick`. */
    private still = false;
    private readonly phase = Math.random() * Math.PI * 2;

    constructor(
        readonly kit: RuneKit,
        readonly owner: PlayerSide,
        tier: StoneTier,
        private readonly ghost = false
    ) {
        this.tier = tier;
        const shared = kit.materials[owner];
        this.band = shared[0].clone();
        // A Rune has one look: the lit face (sun or crescent), glowing softly, brighter as a charge gathers in it.
        this.face = shared[1].clone();
        this.face.emissiveIntensity = FACE_LIGHT[owner] * FACE_REST;
        this.spar = kit.sparMaterial(owner);
        this.owned.push(this.band, this.face);
        const heartMaterial = new THREE.MeshStandardMaterial({ color: RUNE_GLOW[owner], emissive: RUNE_GLOW[owner], emissiveIntensity: CORE_LIGHT[owner], roughness: 0.25, metalness: 0.35 });
        const cageMaterial = new THREE.LineBasicMaterial({ color: RUNE_GLOW[owner], transparent: true, opacity: CAGE_OPACITY, toneMapped: false });
        this.owned.push(heartMaterial, cageMaterial);
        this.heart = new THREE.Mesh(kit.coreHeartGeometry, heartMaterial);
        this.heart.castShadow = !ghost;
        this.cage = new THREE.LineSegments(kit.coreCageGeometry, cageMaterial);
        this.core.add(this.heart, this.cage);
        if (ghost) {
            for (const m of [this.band, this.face, this.spar, heartMaterial]) {
                m.transparent = true;
                m.opacity = GHOST_OPACITY;
                m.depthWrite = false;
            }
        }
        // Tokens lie with group 2 up; both faces wear the lit face, so either side shows it.
        this.coin = new THREE.Mesh(kit.geometry[owner], [this.band, this.face, this.face]);
        this.coin.rotation.set(Math.PI, kit.yaw[owner], 0);
        this.coin.castShadow = !ghost;
        this.coin.receiveShadow = !ghost;
        this.shardMesh = new THREE.Mesh(kit.shardGeometry, this.spar);
        this.shardMesh.castShadow = !ghost;
        this.shardMesh.receiveShadow = !ghost;
        this.shard.add(this.shardMesh);
        this.body.add(this.coin, this.shard, this.core);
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
            const haloMaterial = new THREE.MeshBasicMaterial({
                map: kit.haloTexture,
                color: RUNE_GLOW[owner],
                transparent: true,
                opacity: 0,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -4,
                polygonOffsetUnits: -4,
            });
            this.owned.push(haloMaterial);
            this.halo = new THREE.Mesh(kit.decal, haloMaterial);
            this.halo.scale.setScalar(HALO_SCALE[owner]);
            this.halo.renderOrder = 3;
            this.group.add(this.contact, this.pool, this.halo);
        }

        const gem = tier === 'spar';
        const core = tier === 'core';
        this.glow = gem || core ? 1 : 0;
        this.discSize = gem || core ? 0 : 1;
        this.shardSize = gem ? 1 : 0;
        this.coreSize = core ? 1 : 0;
        this.reach = gem ? 1 : 0;
        this.pose();
        this.group.position.y = RUNE_Y;
    }

    /** Snaps to the current tier's resting pose. */
    private pose(): void {
        const gem = this.tier === 'spar';
        const core = this.tier === 'core';
        this.body.position.y = REST[this.owner];
        this.body.scale.setScalar(1);
        this.coin.position.y = 0;
        this.shard.position.y = SPAR_LIFT;
        this.shard.rotation.set(0, 0, 0);
        this.core.position.y = SPAR_LIFT;
        this.core.rotation.set(0, 0, 0);
        this.discSize = gem || core ? 0 : 1;
        this.shardSize = gem ? 1 : 0;
        this.coreSize = core ? 1 : 0;
        this.reach = gem ? 1 : 0;
        this.discFade = 1;
        this.shardFade = 1;
        this.coreFade = 1;
        this.glow = gem || core ? 1 : 0;
        this.kindle = 0;
        this.apply();
    }

    /** Shows the disc and the shard at their sizes, reach and fades. */
    private apply(): void {
        this.coin.visible = this.discSize > 0.002 && this.discFade > 0.002;
        this.coin.scale.setScalar(Math.max(0.002, this.discSize));
        this.shard.visible = this.shardSize > 0.002 && this.shardFade > 0.002;
        this.shard.scale.setScalar(Math.max(0.002, this.shardSize));
        this.shardMesh.morphTargetInfluences![0] = 1 - this.reach;
        setFade(this.band, this.discFade, this.ghost);
        setFade(this.face, this.discFade, this.ghost);
        setFade(this.spar, this.shardFade, this.ghost);
        this.core.visible = this.coreSize > 0.002 && this.coreFade > 0.002;
        this.core.scale.setScalar(Math.max(0.002, this.coreSize));
        setFade(this.heart.material, this.coreFade, this.ghost);
        this.cage.material.opacity = (this.ghost ? GHOST_OPACITY : CAGE_OPACITY) * this.coreFade;
    }

    /**
     * Changes the token to `tier`. Charging (Rune → Spar): the disc settles,
     * lifts as light gathers in it, and blooms into the shard, ending with a
     * small flare. Struck (Spar → Rune): the shard jolts, draws its points in as
     * its light dims, and drops back into a disc with a dull settle.
     */
    async flipTo(tier: StoneTier, animator: Animator): Promise<void> {
        if (tier === this.tier) return;
        if (tier === 'core' || this.tier === 'core') return this.flipCore(tier, animator);
        this.tier = tier;
        const glow0 = this.glow;
        this.animating = true;
        if (this.still) {
            // Reduced motion: no lift or drop; the disc and the shard crossfade where they rest.
            const gem = tier === 'spar';
            const fade0 = gem ? this.shardFade * this.shardSize : this.discFade * this.discSize;
            this.body.position.y = REST[this.owner];
            this.body.scale.setScalar(1);
            this.coin.position.y = 0;
            this.shard.position.y = SPAR_LIFT;
            this.discSize = this.shardSize = this.reach = 1;
            const done = await animator.tween(0.3, (_k, t) => {
                const f = fade0 + (1 - fade0) * t;
                this.shardFade = gem ? f : 1 - f;
                this.discFade = 1 - this.shardFade;
                this.glow = gem ? glow0 + (1 - glow0) * t : glow0 * (1 - t);
                this.apply();
            }, ease.linear);
            if (done && gem) this.flare = 0.4;
            return this.settle();
        }
        if (tier === 'spar') {
            const shard0 = this.shardSize;
            // Gather: the disc settles into the tile as its seam kindles.
            const gathered = await animator.tween(0.13, k => {
                this.body.scale.set(1 + 0.05 * k, 1 - 0.14 * k, 1 + 0.05 * k);
                this.body.position.y = REST[this.owner] - 0.01 * k;
                this.kindle = 0.8 * k;
            }, ease.outQuad);
            if (!gathered) return this.settle();
            // Lift: it springs off the tile, light gathering in it and under it.
            const rose = await animator.tween(0.24, (k, t) => {
                const stretch = Math.max(0, 1 - t * 2.5);
                this.body.scale.set(1 - 0.04 * stretch, 1 + 0.1 * stretch, 1 - 0.04 * stretch);
                this.body.position.y = REST[this.owner] - 0.01 * (1 - t);
                this.coin.position.y = SPAR_LIFT * k;
                this.coin.rotation.z = 0.06 * Math.sin(t * Math.PI);
                this.kindle = 0.8 + 0.8 * t;
                this.glow = glow0 + (0.35 - glow0) * t;
                this.apply();
            }, ease.outCubic);
            if (!rose) return this.settle();
            // Bloom: the disc draws into the heart of the light as the shard grows out of it, its points extending.
            this.shard.position.y = SPAR_LIFT;
            const bloomed = await animator.tween(0.42, (_k, t) => {
                this.body.scale.setScalar(1);
                this.discSize = 1 - ease.inQuad(Math.min(1, t / 0.5));
                this.shardSize = shard0 + (1 - shard0) * ease.outBack(Math.min(1, t / 0.5));
                this.reach = ease.outCubic(THREE.MathUtils.clamp((t - 0.25) / 0.75, 0, 1));
                this.kindle = 1.6 * (1 - t);
                this.glow = 0.35 + 0.65 * t;
                this.flare = 0.5 * Math.sin(t * Math.PI);
                this.apply();
            }, ease.linear);
            if (!bloomed) return this.settle();
            this.flare = 0.9;
            this.squash = 0.6;
        } else {
            const disc0 = this.discSize;
            // Struck: the shard jolts, knocked down and askew, its light guttering.
            const struck = await animator.tween(0.12, (_k, t) => {
                const kick = Math.sin(t * Math.PI);
                this.shard.rotation.set(0.12 * kick, 0, -0.22 * kick);
                this.shard.position.y = SPAR_LIFT - 0.025 * t;
                this.glow = glow0 * (1 - 0.4 * t);
                this.flare = 0;
                this.apply();
            }, ease.linear);
            if (!struck) return this.settle();
            // Its points draw in as its light dims.
            const drew = await animator.tween(0.2, (k, t) => {
                this.shard.rotation.set(0, 0, 0.05 * Math.sin(t * Math.PI * 2) * (1 - t));
                this.reach = 1 - k;
                this.shardSize = 1 - 0.3 * k;
                this.shard.position.y = SPAR_LIFT - 0.025 - 0.03 * k;
                this.glow = glow0 * 0.6 * (1 - t);
                this.apply();
            }, ease.inOutCubic);
            if (!drew) return this.settle();
            // It drops, dulling into the disc, which lands flat on the tile.
            const from = SPAR_LIFT - 0.055;
            const fell = await animator.tween(0.24, (k, t) => {
                this.shardSize = 0.7 * (1 - Math.min(1, t * 2.5));
                this.discSize = disc0 + (1 - disc0) * (0.25 + 0.75 * ease.outCubic(Math.min(1, t * 1.4)));
                this.coin.position.y = from * (1 - k);
                this.shard.position.y = from * (1 - k);
                this.glow = 0;
                this.apply();
            }, ease.inQuad);
            if (!fell) return this.settle();
            this.flare = 0;
            this.squash = 0.7;
        }
        this.settle();
    }

    /**
     * Spar ↔ Core. Charged, the shard spins up and draws into a light that
     * swells into the Core, its cage opening round it. Struck, the cage jolts
     * askew and folds in, and the shard drops back out of the dimmed light.
     */
    private async flipCore(tier: StoneTier, animator: Animator): Promise<void> {
        const up = tier === 'core';
        this.tier = tier;
        this.animating = true;
        const glow0 = this.glow;
        const shard0 = this.shardSize;
        const core0 = this.coreSize;
        this.discSize = 0;
        this.shard.position.y = SPAR_LIFT;
        this.core.position.y = SPAR_LIFT;
        const done = await animator.tween(up ? 0.5 : 0.4, (_k, t) => {
            if (up) {
                this.shardSize = shard0 * (1 - ease.inQuad(Math.min(1, t / 0.6)));
                this.reach = Math.max(0, 1 - t * 1.6);
                this.coreSize = core0 + (1 - core0) * ease.outBack(THREE.MathUtils.clamp((t - 0.3) / 0.7, 0, 1));
                this.flare = 0.9 * Math.sin(t * Math.PI);
                if (!this.still) this.spin += 0.3 * t;
                this.glow = 1;
            } else {
                const kick = this.still ? 0 : Math.sin(Math.min(1, t * 3) * Math.PI);
                this.core.rotation.set(0.18 * kick, 0, -0.28 * kick);
                this.coreSize = core0 * (1 - ease.inQuad(t));
                this.shardSize = shard0 + (1 - shard0) * ease.outCubic(THREE.MathUtils.clamp((t - 0.35) / 0.65, 0, 1));
                this.reach = this.shardSize;
                this.glow = glow0 * (0.5 + 0.5 * t);
            }
            this.apply();
        }, ease.linear);
        if (done) {
            this.flare = up ? 0.8 : 0;
            this.squash = up ? 0.5 : 0.6;
        }
        this.settle();
    }

    private settle(): void {
        this.animating = false;
        this.coin.rotation.z = 0;
        this.pose();
    }

    /** Snaps to a tier with no animation. */
    setTier(tier: StoneTier): void {
        if (tier === this.tier && this.animating) return;
        if (tier !== this.tier) {
            this.flare = 0;
            this.squash = 0;
        }
        this.tier = tier;
        this.animating = false;
        this.coin.rotation.z = 0;
        this.pose();
    }

    /** A brief surge of the inner light (a Spar growing into an Atom, the win). */
    async burst(animator: Animator, amount = 1.5): Promise<void> {
        await animator.tween(0.45, (_k, t) => (this.wave = amount * Math.sin(t * Math.PI) * (this.tier === 'rune' ? 0.6 : 1)), ease.linear);
        this.wave = 0;
    }

    tick(time: number, reducedMotion: boolean): void {
        const dt = this.last < 0 ? 0 : THREE.MathUtils.clamp(time - this.last, 0, 0.1);
        this.last = time;
        this.still = reducedMotion;
        this.flare = Math.max(0, this.flare - dt * 2.4);
        this.squash = Math.max(0, this.squash - dt * 7);
        const breathe = reducedMotion ? 1 : 1 + 0.12 * Math.sin(time * 1.5 + this.phase);
        // The shard spins on its leaning, slowly circling axis (only a Spar; it stops with reduced motion).
        if (!reducedMotion) this.spin += dt * SPIN[this.owner] * this.glow;
        const lean = reducedMotion ? 0 : TILT * this.glow;
        const circle = this.phase + time * PRECESS;
        tmpLean.setFromAxisAngle(tmpAxis.set(Math.cos(circle), 0, Math.sin(circle)), lean);
        this.shardMesh.quaternion.multiplyQuaternions(tmpLean, tmpSpin.setFromAxisAngle(UP, this.spin));
        const light = this.glow * breathe + this.flare + this.wave;
        // Strong light rises more gently in the shard itself, so a burst doesn't blow it out to a blob.
        this.spar.emissiveIntensity = SPAR_LIGHT[this.owner] * (light > 1.6 ? 1.6 + (light - 1.6) * 0.45 : light);
        // The Core's cage turns slowly, rocking on a leaning axis; its heart breathes, swelling with a flare or a burst.
        if (!reducedMotion) {
            this.cage.rotation.y += dt * CAGE_SPIN[this.owner];
            this.cage.rotation.x = 0.4 * Math.sin(time * 0.35 + this.phase);
        }
        this.heart.material.emissiveIntensity = CORE_LIGHT[this.owner] * (0.55 + 0.45 * light);
        this.heart.scale.setScalar(1 + (reducedMotion ? 0 : 0.07 * Math.sin(time * 2.1 + this.phase)) + 0.18 * (this.flare + this.wave));
        // The disc keeps its lit face and soft seam; both brighten while a charge gathers (or a burst runs through it).
        const charge = this.kindle + this.wave * (1 - this.shardSize);
        this.band.emissiveIntensity = SEAM_LIGHT[this.owner] * charge + SEAM_IDLE;
        this.face.emissiveIntensity = FACE_LIGHT[this.owner] * (FACE_REST + FACE_KINDLE * charge);
        if (!this.animating) {
            const s = Math.sin(this.squash * Math.PI) * this.squash;
            this.body.scale.set(1 + 0.04 * s, 1 - 0.1 * s, 1 + 0.04 * s);
            // Only a Spar bobs; a Rune lies still.
            const bob = reducedMotion ? 0 : BOB * this.glow * Math.sin(time * 1.15 + this.phase);
            this.body.position.y = REST[this.owner] + bob - 0.006 * s;
        }
        if (this.pool && this.contact && this.halo) {
            // Decals lie on the tile under the token, and only while it is over the board.
            const p = this.group.position;
            const near = Math.abs(p.x) < SLAB_HALF && Math.abs(p.z) < SLAB_HALF ? Math.max(0, 1 - Math.abs(p.y - RUNE_Y) / 0.3) : 0;
            const y = (TILE_TOP + 0.004 - p.y) / Math.max(0.01, this.group.scale.y);
            this.pool.position.y = y + 0.001;
            this.contact.position.y = y;
            this.halo.position.y = y + 0.002;
            this.contact.visible = near > 0.01;
            // A floating piece's shadow is smaller and softer.
            const lifted = this.shardSize >= this.discSize ? this.shard.position.y : this.coin.position.y;
            const hover = Math.max(0, this.body.position.y - REST[this.owner] + lifted);
            this.contact.scale.setScalar((this.owner === 'light' ? 0.92 : 0.98) * (0.6 + 0.4 * near) * Math.max(0.55, 1 - 2.5 * hover));
            // Every piece lights its cell: a Rune softly, a Spar fully, a Core more than that.
            const presence = (0.55 + 0.45 * this.glow) * (1 + 0.2 * this.coreSize);
            const spill = presence * breathe + 0.6 * (this.flare + this.wave);
            this.pool.material.opacity = POOL_OPACITY[this.owner] * near * Math.min(2.5, spill);
            this.pool.visible = this.pool.material.opacity > 0.002;
            this.halo.material.opacity = HALO_OPACITY[this.owner] * near * Math.min(2, presence * breathe + 0.5 * (this.flare + this.wave));
            this.halo.visible = this.halo.material.opacity > 0.002;
        }
    }

    dispose(): void {
        this.owned.forEach(m => m.dispose());
        this.kit.release(this.spar);
    }
}
