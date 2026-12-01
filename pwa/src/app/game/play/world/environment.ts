import * as THREE from 'three';
import { CLOUD_DEFAULTS, CloudLayerOptions, CloudLayers, MOTE_DEFAULTS, MoteOptions, Motes } from './environment-atmosphere';
import { Debris, DEBRIS_DEFAULTS, DebrisOptions, MONOLITH_SLOTS, MonolithSlot, Monoliths } from './environment-monoliths';
import { Monument, MONUMENT_DEFAULTS, MonumentOptions } from './environment-monument';
import { outlineBounds, Platform, PLATFORM_DEFAULTS, PlatformOptions } from './environment-platform';
import { OrbitalRings, RING_DEFAULTS, RingOptions } from './environment-rings';
import { EnvContext } from './environment-shared';
import { SKY_DEFAULTS, SkyDome, SkyOptions } from './environment-sky';
import { Mountain, MountainOptions, TEMPLE_DEFAULTS, TempleOptions, TempleRuins } from './environment-temple';

/** What the world needs of its surroundings, whichever theme draws them. */
export interface WorldEnvironment {
    readonly group: THREE.Group;
    readonly background: THREE.Color | THREE.Texture;
    readonly fog: THREE.Fog | THREE.FogExp2;
    /** Slow ambient motion. With `reducedMotion` the scene holds still. */
    tick(dt: number, reducedMotion: boolean): void;
    /** How close the match is to its end, 0…1. */
    setProgress(progress: number): void;
    /** A major event (a claim, a shatter, the win) sends energy through the surroundings. `strength` is 0…1. */
    surge(color: THREE.ColorRepresentation, strength?: number): void;
    /** 2 = full, 1 = lighter (phones), 0 = minimal (slow GPUs, no bloom). */
    setQuality(level: number): void;
    dispose(): void;
}

/** Everything about the environment that can be tuned; each part falls back to its defaults. */
export interface EnvironmentOptions {
    seed?: number;
    /** Smaller generated textures, for phones. Defaults to true on small screens. */
    lite?: boolean;
    /** Clear colour behind the sky dome. */
    background?: THREE.ColorRepresentation;
    /** The atmosphere: what distant layers fade into. */
    fogColor?: THREE.ColorRepresentation;
    /** Fog begins this far beyond the play area's centre (measured from the camera), and reaches full over `fogRange`. */
    fogStart?: number;
    fogRange?: number;
    /** Where the world's key light comes from (for the platform's shadow on the clouds). */
    keyLight?: THREE.Vector3;
    sky?: Partial<SkyOptions>;
    platform?: Partial<PlatformOptions>;
    rings?: RingOptions[];
    monument?: Partial<MonumentOptions>;
    monoliths?: MonolithSlot[];
    clouds?: CloudLayerOptions[];
    debris?: Partial<DebrisOptions>;
    motes?: Partial<MoteOptions>;
    /** The monoliths', the monument's and the debris's stone (sRGB 0–255): near-black obsidian by default. */
    stone?: [number, number, number];
    /** The orbital rings' body metal (dark by default). */
    ringMetal?: THREE.ColorRepresentation;
    /** Floating temple ruins round the platform (the Sanctum's). */
    temple?: Partial<TempleOptions>;
    /** A mountain under the monument's beam, its peak at the beam's foot (with `monument.tower` false). */
    mountain?: Omit<MountainOptions, 'peak'>;
}

/**
 * Everything around the play area: a celestial megastructure in a cosmic void.
 * Five layers, back to front: the sky and its nebula; floating obsidian
 * monoliths; the energy monument behind Dark's side; two orbital rings; and
 * the stone platform the play area stands on. Clouds, debris and motes drift
 * between them.
 *
 * The world adds `group` to its scene, sets `background` and `fog`, calls
 * `tick` every frame, and reports match progress and major events.
 *
 * Coordinates: the board is centred on the origin; the whole play area
 * (board, Force track, racks, dice tray, supplies) stands on the platform's top
 * at y = 0, within x −5.6…7.0, z −4.9…4.9. Dark's side is −z (far from the
 * camera), Light's is +z (near). The platform's prow reaches z 7.3 so the
 * portrait dice tray (below Light's rack, to z ≈ 6.5) stands on it too.
 *
 * Ambient motion runs on the environment's own clock, which stops while
 * motion is reduced; the fog follows the camera's distance so it never
 * touches the play area.
 */
export class CelestialEnvironment implements WorldEnvironment {
    readonly group = new THREE.Group();
    readonly background: THREE.Color | THREE.Texture;
    readonly fog: THREE.Fog | THREE.FogExp2;

    private readonly ctx: EnvContext;
    private readonly sky: SkyDome;
    private readonly clouds: CloudLayers;
    private readonly platform: Platform;
    private readonly rings: OrbitalRings;
    private readonly monument: Monument;
    private readonly monoliths: Monoliths;
    private readonly debris: Debris;
    private readonly motes: Motes;
    private readonly temple: TempleRuins | null;

    /** The play area's centre, where the camera looks. */
    private readonly focus: THREE.Vector3;
    private readonly fogStart: number;
    private readonly fogRange: number;
    private progress = 0;
    private progressGoal = 0;
    private surgeLevel = 0;
    private surgeAge = 99;
    private readonly surgeColor = new THREE.Color('#ffb54d');
    private readonly trimGlow = new THREE.Color();
    private readonly trimBase = new THREE.Color('#a06a22');

    constructor(options: EnvironmentOptions = {}) {
        const ctx = (this.ctx = new EnvContext(options.seed, options.stone));
        const platformOptions = { ...PLATFORM_DEFAULTS, ...options.platform };
        const [minX, maxX, minZ, maxZ] = outlineBounds(platformOptions.outline);
        // The play area's centre: the platform's middle in x, the board's in z (the prow reaches further toward Light).
        const centre = new THREE.Vector2((minX + maxX) / 2, 0);
        this.focus = new THREE.Vector3(centre.x, 0, centre.y);
        const monumentOptions = { ...MONUMENT_DEFAULTS, ...options.monument };
        const fogColor = new THREE.Color(options.fogColor ?? '#0c0e2a');
        this.fogStart = options.fogStart ?? 6;
        this.fogRange = options.fogRange ?? 62;
        this.background = new THREE.Color(options.background ?? '#03040b');
        this.fog = new THREE.Fog(fogColor, 26, 26 + this.fogRange);

        const monumentAt = new THREE.Vector3(monumentOptions.x, monumentOptions.tip, monumentOptions.z);
        this.sky = new SkyDome(ctx, { ...SKY_DEFAULTS, ...options.sky }, monumentAt.clone().sub(this.focus));
        const lite = options.lite ?? (typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600);
        this.platform = new Platform(ctx, platformOptions, lite);
        this.rings = new OrbitalRings(ctx, options.rings ?? RING_DEFAULTS, centre, options.ringMetal);
        this.monument = new Monument(ctx, monumentOptions);
        this.monoliths = new Monoliths(ctx, undefined, options.monoliths ?? MONOLITH_SLOTS);
        this.debris = new Debris(ctx, { ...DEBRIS_DEFAULTS, ...options.debris }, centre);
        const footprint = new THREE.Vector4((minX + maxX) / 2, (minZ + maxZ) / 2, (maxX - minX) / 2 + 1, (maxZ - minZ) / 2 + 1);
        const light = (options.keyLight ?? new THREE.Vector3(-5, 12, 7)).clone().negate();
        this.clouds = new CloudLayers(ctx, options.clouds ?? CLOUD_DEFAULTS, monumentAt, footprint, light, centre);
        this.motes = new Motes(ctx, { ...MOTE_DEFAULTS, ...options.motes }, centre);
        this.temple = options.temple ? new TempleRuins(ctx, { ...TEMPLE_DEFAULTS, ...options.temple }) : null;
        if (this.temple) this.group.add(this.temple.group);
        if (options.mountain) this.group.add(new Mountain(ctx, { ...options.mountain, peak: monumentAt.clone() }).group);

        this.group.name = 'celestial-environment';
        this.group.add(
            this.sky.group,
            this.clouds.group,
            this.monoliths.group,
            this.debris.mesh,
            this.monument.group,
            this.rings.group,
            this.platform.group,
            this.motes.points
        );
    }

    /** Slow ambient motion. With `reducedMotion` the scene holds still. */
    tick(dt: number, reducedMotion: boolean): void {
        const still = reducedMotion;
        const ctx = this.ctx;
        if (!still) ctx.time.value += dt;
        ctx.motion.value = still ? 0 : 1;
        const t = ctx.time.value;

        // The monument brightens gradually as the match nears its end.
        this.progress += (this.progressGoal - this.progress) * Math.min(1, dt * (still ? 6 : 0.5));

        // A surge runs out along the rings, then reaches the monument.
        this.surgeAge += dt;
        this.surgeLevel *= Math.exp(-dt / 1.9);
        if (this.surgeLevel < 0.002) this.surgeLevel = 0;
        const arrived = still ? 1 : THREE.MathUtils.smoothstep(this.surgeAge, 0.7, 1.4);
        const flare = this.surgeLevel * arrived;

        this.rings.surge.value = this.surgeLevel;
        this.rings.surgeAge.value = this.surgeAge;
        this.rings.base.value = 0.68 + 0.3 * this.progress;
        this.rings.tick(dt, still);
        this.monument.apply(this.progress, flare, this.surgeLevel > 0 ? this.surgeColor : null, t);
        if (!still) {
            this.monument.tick(dt);
            this.monoliths.update(t);
            this.debris.update(t);
            this.temple?.update(t);
        }
        this.clouds.surge.value = flare;
        const near = this.surgeLevel * (1 - arrived * 0.6);
        this.trimGlow.copy(this.trimBase).lerp(this.surgeColor, Math.min(1, near));
        this.platform.setGlow(near * 0.35, this.trimGlow);
        this.updateFog(dt);
    }

    /** Keeps the fog off the play area however far the camera stands. */
    private updateFog(dt: number): void {
        const camera = this.sky.camera;
        if (!camera || !(this.fog instanceof THREE.Fog)) return;
        const near = camera.position.distanceTo(this.focus) + this.fogStart;
        this.fog.near += (near - this.fog.near) * Math.min(1, dt * 3);
        this.fog.far = this.fog.near + this.fogRange;
    }

    /** How close the match is to its end, 0…1: the monument brightens with it. */
    setProgress(progress: number): void {
        this.progressGoal = THREE.MathUtils.clamp(progress, 0, 1);
    }

    /** A major event (a claim, a shatter, the win) sends energy into the machinery. `strength` is 0…1. */
    surge(color: THREE.ColorRepresentation, strength = 0.5): void {
        const s = THREE.MathUtils.clamp(strength, 0, 1);
        this.surgeColor.set(color);
        this.surgeLevel = Math.min(1.3, this.surgeLevel * 0.5 + s);
        this.surgeAge = 0;
        this.rings.surgeColor.value.copy(this.surgeColor);
        this.clouds.surgeColor.value.copy(this.surgeColor);
    }

    /** 2 = full, 1 = lighter (phones), 0 = minimal (slow GPUs, no bloom). */
    setQuality(level: number): void {
        this.sky.setQuality(level);
        this.clouds.setQuality(level);
        this.debris.setQuality(level);
        this.motes.setQuality(level);
    }

    dispose(): void {
        this.group.traverse(o => {
            if (o instanceof THREE.InstancedMesh) o.dispose();
        });
        this.ctx.dispose();
        this.group.clear();
    }
}
