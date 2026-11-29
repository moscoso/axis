import * as THREE from 'three';
import { CITY_DEFAULTS, SunkenCity } from './abyss-city';
import { BubbleColumn, Bubbles, FishSchools, Jellies, JellySpec, Manta, Plankton, Whale } from './abyss-life';
import { CoralDome, DECK_Y, HoloTable, JellyTank, Station } from './abyss-station';
import { LightShafts, Seabed, WaterDome, waterUniforms, WaterUniforms } from './abyss-water';
import type { WorldEnvironment } from './environment';
import { rng } from './environment-noise';
import { outlineBounds, PLATFORM_DEFAULTS } from './environment-platform';
import { EnvContext } from './environment-shared';

const SEA_FLOOR = -72;

/**
 * The Abyss theme's surroundings: an observation deck in a deep-sea station.
 * The play area stands on a plated steel console; around it a narrow deck,
 * then a glass floor framed by struts that looks straight down into the
 * abyss (the camera looks down at the table, so the deep is what it sees
 * past the deck): a sunken city of lit towers, saucer decks and domes on the
 * sea floor, shafts of sunlight slanting down, schools of fish, a manta
 * beneath the glass and a whale far below, jellyfish and rising bubbles. On
 * the deck: a jellyfish tank, a dome of glowing coral and a sonar table.
 *
 * Same contract as the celestial environment: the world adds `group`, sets
 * `background` and `fog`, calls `tick` each frame and reports match progress
 * (the city glows brighter toward the end) and major events (a surge runs
 * through the station's lights and the city's rims).
 */
export class AbyssEnvironment implements WorldEnvironment {
    readonly group = new THREE.Group();
    readonly background = new THREE.Color('#010a12');
    /** Nothing inside the station fogs; the water outside fades in its own shaders. */
    readonly fog = new THREE.Fog('#04283a', 900, 1000);

    private readonly ctx: EnvContext;
    private readonly water: WaterUniforms;
    private readonly station: Station;
    private readonly fish: FishSchools;
    private readonly manta: Manta;
    private readonly whale: Whale;
    private readonly bubbles: Bubbles;
    private readonly plankton: Plankton;
    private readonly holo: HoloTable;
    private readonly coral: CoralDome;
    private readonly shafts: LightShafts;

    private progress = 0;
    private progressGoal = 0;
    private surgeLevel = 0;
    private readonly surgeColor = new THREE.Color('#ffffff');

    constructor(options: { seed?: number; lite?: boolean } = {}) {
        const ctx = (this.ctx = new EnvContext(options.seed));
        const random = rng(options.seed ?? 2024);
        const lite = options.lite ?? (typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600);
        const outline = PLATFORM_DEFAULTS.outline;
        const [minX, maxX] = outlineBounds(outline);
        const centre = new THREE.Vector2((minX + maxX) / 2, 0);
        const water = (this.water = waterUniforms(ctx));

        const dome = new WaterDome(ctx, water);
        const seabed = new Seabed(ctx, water, SEA_FLOOR, 520);
        this.shafts = new LightShafts(ctx, water, lite ? 9 : 14, centre, random);
        const city = new SunkenCity(
            ctx,
            water,
            lite ? { ...CITY_DEFAULTS, towers: 36, domes: 7, spires: 14, segments: 12 } : CITY_DEFAULTS,
            centre,
            random
        );

        this.station = new Station(ctx, water, outline, centre, lite);
        const m = this.station.materials;
        const tank = new JellyTank(ctx, m, -9.6, 1.9, DECK_Y);
        const tank2 = new JellyTank(ctx, m, 12.2, -6.8, DECK_Y, 0.85, 2);
        this.coral = new CoralDome(ctx, m, -9.5, -3.3, DECK_Y, random);
        this.holo = new HoloTable(ctx, m, 11.8, 3.6, DECK_Y);

        this.fish = new FishSchools(
            ctx,
            water,
            [
                { centre: new THREE.Vector2(0.7, -4), radius: 20, y: -7, count: 70, speed: 0.045, size: 0.9 },
                { centre: new THREE.Vector2(15, 9), radius: 13, y: -13, count: 50, speed: -0.06, size: 0.8 },
                { centre: new THREE.Vector2(-18, -16), radius: 22, y: -20, count: 60, speed: 0.035, size: 1.0 },
                { centre: new THREE.Vector2(8, -32), radius: 16, y: -29, count: 50, speed: -0.04, size: 1.15 },
            ],
            random
        );
        this.manta = new Manta(ctx, water, { centre: new THREE.Vector3(2, -10, -6), rx: 26, rz: 20, speed: 0.045, phase: 1, bob: 1.5 });
        this.manta.mesh.scale.setScalar(1.2);
        this.whale = new Whale(ctx, water, { centre: new THREE.Vector3(0, -46, -10), rx: 75, rz: 55, speed: 0.012, phase: 2.2, bob: 3 });

        const hues = ['#5ff0ff', '#a98bff', '#ff7fd2', '#7fffd4'];
        const jellies: JellySpec[] = [];
        for (const t of [tank, tank2]) {
            const n = t === tank ? 2 : 1;
            for (let i = 0; i < n; i++) {
                const c = t.inside.centre.clone().add(new THREE.Vector3((random() - 0.5) * 0.5, 0.1 + i * 0.5, (random() - 0.5) * 0.5));
                jellies.push({
                    centre: c,
                    size: 0.36 + random() * 0.12,
                    color: hues[(i + (t === tank ? 0 : 1)) % hues.length],
                    drift: new THREE.Vector3(t.inside.radius * 0.45, t.inside.height * 0.1, t.inside.radius * 0.45),
                });
            }
        }
        for (let i = 0; i < (lite ? 5 : 9); i++) {
            const a = random() * Math.PI * 2;
            const r = 13 + random() * 22;
            jellies.push({
                centre: new THREE.Vector3(centre.x + Math.cos(a) * r, -4 - random() * 18, centre.y + Math.sin(a) * r),
                size: 0.5 + random() * 0.6,
                color: hues[i % hues.length],
                drift: new THREE.Vector3(2.5, 1.5, 2.5),
            });
        }
        const life = new Jellies(ctx, water, jellies, random);

        const columns: BubbleColumn[] = [tank, tank2].map(t => ({
            x: t.inside.centre.x,
            z: t.inside.centre.z,
            y0: t.inside.centre.y - t.inside.height / 2 - 0.2,
            y1: t.inside.centre.y + t.inside.height / 2 + 0.2,
            spread: t.inside.radius * 1.2,
            count: 36,
            size: 0.1,
        }));
        for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + random();
            const r = 14 + random() * 16;
            columns.push({ x: centre.x + Math.cos(a) * r, z: centre.y + Math.sin(a) * r, y0: SEA_FLOOR + 30, y1: DECK_Y - 1.5, spread: 1.2, count: 28, size: 0.32 });
        }
        this.bubbles = new Bubbles(ctx, water, columns, random, 1450);
        this.plankton = new Plankton(ctx, water, lite ? 400 : 900, centre, random, 120);

        this.group.name = 'abyss-environment';
        this.group.add(
            dome.mesh,
            seabed.mesh,
            city.mesh,
            this.whale.mesh,
            this.fish.mesh,
            this.manta.mesh,
            this.shafts.mesh,
            this.plankton.points,
            this.station.group,
            tank.group,
            tank2.group,
            this.coral.group,
            this.holo.group,
            life.group,
            this.bubbles.points
        );
    }

    tick(dt: number, reducedMotion: boolean): void {
        const ctx = this.ctx;
        if (!reducedMotion) ctx.time.value += dt;
        ctx.motion.value = reducedMotion ? 0 : 1;
        const t = ctx.time.value;
        this.progress += (this.progressGoal - this.progress) * Math.min(1, dt * (reducedMotion ? 6 : 0.5));
        this.water.uGlow.value = this.progress;
        this.surgeLevel *= Math.exp(-dt / 1.6);
        if (this.surgeLevel < 0.002) this.surgeLevel = 0;
        this.water.uSurge.value = this.surgeLevel;
        this.station.materials.setSurge(this.surgeLevel * 0.6, this.surgeColor);
        this.manta.tick(t);
        this.whale.tick(t);
        this.holo.tick(t);
    }

    setProgress(progress: number): void {
        this.progressGoal = THREE.MathUtils.clamp(progress, 0, 1);
    }

    surge(color: THREE.ColorRepresentation, strength = 0.5): void {
        const s = THREE.MathUtils.clamp(strength, 0, 1);
        this.surgeColor.set(color);
        this.surgeLevel = Math.min(1.3, this.surgeLevel * 0.5 + s);
        this.water.uSurgeColor.value.copy(this.surgeColor);
    }

    setQuality(level: number): void {
        this.fish.setQuality(level);
        this.bubbles.setQuality(level);
        this.plankton.setQuality(level);
        this.shafts.mesh.visible = level > 0;
        this.station.setQuality(level);
    }

    dispose(): void {
        this.fish.mesh.dispose();
        this.coral.dispose();
        this.ctx.dispose();
        this.group.clear();
    }
}
