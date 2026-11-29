import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAUSTIC_GLSL, WATER_GLSL, WATER_OUTPUT, WaterUniforms } from './abyss-water';
import { bevelSlab, flatBand, loftPrism, offsetPoly, Poly, ProfilePoint, revolve } from './environment-geometry';
import { brushedTexture, stoneTextures } from './environment-noise';
import { EnvContext } from './environment-shared';

/** The deck's top, below the console's (the play area's, at y = 0). */
export const DECK_Y = -1;
/** Where the glass floor ends, at the station's rim. */
export const GLASS_RADIUS = 30;

/** The station's shared materials: hull steel, plating and the two running-light colors. */
export class StationMaterials {
    readonly hull: THREE.MeshStandardMaterial;
    readonly hullDark: THREE.MeshStandardMaterial;
    readonly plating: THREE.MeshStandardMaterial;
    readonly deck: THREE.MeshStandardMaterial;
    readonly cyan: THREE.MeshStandardMaterial;
    readonly amber: THREE.MeshStandardMaterial;
    private readonly baseCyan = 1.15;
    private readonly cyanColor = new THREE.Color('#46e2ff');

    constructor(ctx: EnvContext, lite: boolean) {
        const brushed = ctx.track(brushedTexture(ctx.field, 256, [0.3, 0.52]));
        brushed.repeat.set(1 / 4, 1 / 0.6);
        this.hull = ctx.track(new THREE.MeshStandardMaterial({ color: '#3b4c58', metalness: 0.85, roughness: 1, roughnessMap: brushed, fog: false }));
        this.hullDark = ctx.track(new THREE.MeshStandardMaterial({ color: '#141d24', metalness: 0.7, roughness: 0.6, fog: false }));
        const plates = (stones: number, base: [number, number, number], seed: number, span: number) => {
            const t = stoneTextures(ctx.field, { size: lite ? 256 : 512, stones, base, rough: [0.26, 0.5], mottle: 0.45, seamDepth: 0.55, bond: false, seed });
            for (const tex of [t.albedo, t.packed]) {
                tex.repeat.set(1 / span, 1 / span);
                tex.offset.set(0.5, 0.5);
                ctx.track(tex);
            }
            return ctx.track(
                new THREE.MeshStandardMaterial({
                    color: '#d6e8f2',
                    map: t.albedo,
                    roughness: 1,
                    roughnessMap: t.packed,
                    bumpMap: t.packed,
                    bumpScale: 1.2,
                    metalness: 0.72,
                    fog: false,
                })
            );
        };
        // Deck plates around the table; larger, darker plates on the deck.
        this.plating = plates(2, [30, 38, 45], 31, 6);
        this.deck = plates(3, [22, 28, 34], 37, 7.5);
        this.cyan = ctx.track(new THREE.MeshStandardMaterial({ color: '#06232b', emissive: this.cyanColor, emissiveIntensity: this.baseCyan, fog: false }));
        this.amber = ctx.track(new THREE.MeshStandardMaterial({ color: '#2a1806', emissive: '#ffae45', emissiveIntensity: 1.4, fog: false }));
    }

    /** A surge tints and brightens the cyan running lights for a moment. */
    setSurge(level: number, color: THREE.Color): void {
        this.cyan.emissive.copy(this.cyanColor).lerp(color, Math.min(1, level));
        this.cyan.emissiveIntensity = this.baseCyan + level * 2.5;
    }
}

/** Revolved part around (x, z), as plain geometry (groups cleared) for merging. */
function turned(profile: ProfilePoint[], segments: number, x: number, z: number, closed = false): THREE.BufferGeometry {
    const geo = revolve(profile, segments, closed);
    geo.clearGroups();
    geo.translate(x, 0, z);
    return geo;
}

/** Collects geometry by material and merges each into one mesh. */
class Batch {
    private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
    add(geo: THREE.BufferGeometry, material: THREE.Material): void {
        const g = geo.index ? geo.toNonIndexed() : geo;
        if (g !== geo) geo.dispose();
        g.clearGroups();
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
        this.parts.set(material, [...(this.parts.get(material) ?? []), g]);
    }
    build(ctx: EnvContext, group: THREE.Group, shadows = true): void {
        for (const [material, geos] of this.parts) {
            const merged = ctx.track(mergeGeometries(geos, false));
            for (const g of geos) g.dispose();
            const mesh = new THREE.Mesh(merged, material);
            mesh.receiveShadow = shadows;
            group.add(mesh);
        }
        this.parts.clear();
    }
}

/**
 * The observation deck: the console the play area stands on (plated steel
 * with a cyan line around its top and an amber running light beneath), the
 * deck around it, and the glass floor beyond, framed by radial struts, that
 * looks down into the abyss.
 */
export class Station {
    readonly group = new THREE.Group();
    readonly materials: StationMaterials;
    /** The sunlight rippling over the console and the deck. */
    private readonly caustics: THREE.Mesh[] = [];

    constructor(ctx: EnvContext, water: WaterUniforms, outline: [number, number][], centre: THREE.Vector2, lite: boolean) {
        const m = (this.materials = new StationMaterials(ctx, lite));
        const batch = new Batch();
        const top: Poly = outline.map(([x, z]) => new THREE.Vector2(x, z));

        // The console: its top face is exactly the play area's outline at y = 0.
        const slab = new THREE.Mesh(ctx.track(bevelSlab(top, 0, 0.6, 0.07, 0.04)), [m.plating, m.hull]);
        slab.receiveShadow = true;
        slab.castShadow = false;
        this.group.add(slab);
        batch.add(flatBand(offsetPoly(top, -0.16), offsetPoly(top, -0.21), 0.004), m.cyan);
        const recess = offsetPoly(top, -0.08);
        batch.add(loftPrism(recess, -0.6, recess, -0.7, { top: false }), m.hullDark);
        batch.add(bevelSlab(offsetPoly(top, -0.03), -0.7, 0.05, 0.008, 0.008), m.amber);
        // A skirt that flares down to the deck.
        batch.add(loftPrism(offsetPoly(top, -0.22), -0.75, offsetPoly(top, 0.25), DECK_Y, { top: false }), m.hull);

        // The deck around the console, with a cyan line along its edge.
        const deck = offsetPoly(top, 1.8);
        const deckSlab = new THREE.Mesh(ctx.track(bevelSlab(deck, DECK_Y, 0.55, 0.06, 0.04)), [m.deck, m.hull]);
        deckSlab.receiveShadow = true;
        this.group.add(deckSlab);
        batch.add(flatBand(offsetPoly(deck, -0.14), offsetPoly(deck, -0.2), DECK_Y + 0.004), m.cyan);
        // Amber running lights along the deck's edge.
        for (let i = 0; i < deck.length; i++) {
            const a = deck[i];
            const b = deck[(i + 1) % deck.length];
            const len = a.distanceTo(b);
            const n = Math.max(1, Math.round(len / 2.2));
            const out = new THREE.Vector2(b.y - a.y, a.x - b.x).normalize();
            for (let k = 0; k < n; k++) {
                const p = new THREE.Vector2().lerpVectors(a, b, (k + 0.5) / n);
                const lamp = new THREE.BoxGeometry(0.34, 0.08, 0.04);
                lamp.rotateY(-Math.atan2(b.y - a.y, b.x - a.x));
                const o = this.outward(out, 0.065);
                lamp.translate(p.x + o.x, DECK_Y - 0.22, p.y + o.y);
                batch.add(lamp, m.amber);
            }
        }

        // The struts that frame the glass: radial beams and two rings, a cyan line on the inner ring.
        const strutTop = DECK_Y + 0.02;
        const spokes = 16;
        for (let k = 0; k < spokes; k++) {
            const a = (k / spokes) * Math.PI * 2 + Math.PI / spokes;
            const r0 = 5;
            const r1 = GLASS_RADIUS;
            const beam = new THREE.BoxGeometry(r1 - r0, 0.5, 0.42);
            beam.translate((r0 + r1) / 2, strutTop - 0.25, 0);
            beam.rotateY(-a);
            beam.translate(centre.x, 0, centre.y);
            batch.add(beam, m.hull);
        }
        for (const R of [17, GLASS_RADIUS]) {
            batch.add(
                turned(
                    [
                        { r: R - 0.25, y: strutTop - 0.55 },
                        { r: R + 0.25, y: strutTop - 0.55 },
                        { r: R + 0.25, y: strutTop },
                        { r: R - 0.25, y: strutTop },
                    ],
                    96,
                    centre.x,
                    centre.y,
                    true
                ),
                m.hull
            );
        }
        batch.add(turned([{ r: 17.07, y: strutTop + 0.003 }, { r: 16.93, y: strutTop + 0.003 }], 96, centre.x, centre.y), m.cyan);
        // An amber lamp where each spoke meets the inner ring.
        for (let k = 0; k < spokes; k++) {
            const a = (k / spokes) * Math.PI * 2 + Math.PI / spokes;
            const lamp = new THREE.BoxGeometry(0.18, 0.06, 0.18);
            lamp.translate(centre.x + Math.cos(a) * 17, strutTop + 0.03, centre.y + Math.sin(a) * 17);
            batch.add(lamp, m.amber);
        }
        // The rim: a low wall where the glass ends.
        batch.add(
            turned(
                [
                    { r: GLASS_RADIUS - 0.3, y: strutTop - 1 },
                    { r: GLASS_RADIUS + 1.4, y: strutTop - 1 },
                    { r: GLASS_RADIUS + 1.4, y: strutTop + 1.6 },
                    { r: GLASS_RADIUS - 0.3, y: strutTop + 1.6 },
                ],
                96,
                centre.x,
                centre.y,
                true
            ),
            m.hull
        );
        // Facing in, toward the deck.
        batch.add(turned([{ r: GLASS_RADIUS - 0.31, y: strutTop + 1.05 }, { r: GLASS_RADIUS - 0.31, y: strutTop + 0.9 }], 96, centre.x, centre.y), m.amber);
        batch.build(ctx, this.group);

        this.addCaustics(ctx, water, top, deck);

        // The glass floor, a faint sheen over the drop.
        const glass = new THREE.Mesh(ctx.track(new THREE.RingGeometry(4, GLASS_RADIUS, 128, 1)), glassMaterial(ctx));
        glass.rotation.x = -Math.PI / 2;
        glass.position.set(centre.x, DECK_Y - 0.04, centre.y);
        glass.renderOrder = 5;
        this.group.add(glass);
    }

    /** Sunlight from the surface far above, rippling over the console's top and the deck. */
    private addCaustics(ctx: EnvContext, water: WaterUniforms, top: Poly, deck: Poly): void {
        // Shapes are drawn in (x, −z): they are turned to lie flat.
        const shape = (poly: Poly) => new THREE.Shape(poly.map(p => new THREE.Vector2(p.x, -p.y)));
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: water,
                vertexShader: /* glsl */ `
                    varying vec3 vWorld;
                    void main() {
                        vec4 w = modelMatrix * vec4(position, 1.0);
                        vWorld = w.xyz;
                        gl_Position = projectionMatrix * viewMatrix * w;
                    }
                `,
                fragmentShader: /* glsl */ `
                    ${WATER_GLSL}
                    ${CAUSTIC_GLSL}
                    varying vec3 vWorld;
                    void main() {
                        float c = caustic(vWorld.xz * 1.0, uTime * 0.45);
                        // Brighter and dimmer patches drift across, as the surface far above moves.
                        float drift = 0.45 + 0.55 * wNoise(vWorld.xz * 0.09 + vec2(uTime * 0.03, -uTime * 0.02));
                        gl_FragColor = vec4(uSurface * c * drift * 0.085, 1.0);
                        ${WATER_OUTPUT}
                    }
                `,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -2,
                polygonOffsetUnits: -2,
                fog: false,
            })
        );
        const onConsole = ctx.track(new THREE.ShapeGeometry(shape(offsetPoly(top, -0.24))));
        onConsole.rotateX(-Math.PI / 2);
        onConsole.translate(0, 0.002, 0);
        const ring = shape(offsetPoly(deck, -0.22));
        ring.holes.push(new THREE.Path(offsetPoly(top, 0.3).map(p => new THREE.Vector2(p.x, -p.y))));
        const onDeck = ctx.track(new THREE.ShapeGeometry(ring));
        onDeck.rotateX(-Math.PI / 2);
        onDeck.translate(0, DECK_Y + 0.002, 0);
        for (const geo of [onConsole, onDeck]) {
            const mesh = new THREE.Mesh(geo, material);
            mesh.renderOrder = 1;
            this.caustics.push(mesh);
            this.group.add(mesh);
        }
    }

    /** The caustics go at the lowest quality (slow GPUs): they cover most of the screen. */
    setQuality(level: number): void {
        for (const mesh of this.caustics) mesh.visible = level > 0;
    }

    private outward(out: THREE.Vector2, d: number): THREE.Vector2 {
        return out.clone().multiplyScalar(d);
    }
}

/** The glass floor: almost clear, catching a cyan sheen toward grazing angles, with fine seams. */
function glassMaterial(ctx: EnvContext): THREE.ShaderMaterial {
    return ctx.track(
        new THREE.ShaderMaterial({
            uniforms: { uTint: { value: new THREE.Color('#8fe6ff') } },
            vertexShader: /* glsl */ `
                varying vec3 vWorld;
                void main() {
                    vec4 w = modelMatrix * vec4(position, 1.0);
                    vWorld = w.xyz;
                    gl_Position = projectionMatrix * viewMatrix * w;
                }
            `,
            fragmentShader: /* glsl */ `
                uniform vec3 uTint;
                varying vec3 vWorld;
                void main() {
                    vec3 dir = normalize(vWorld - cameraPosition);
                    float fres = pow(1.0 - abs(dir.y), 4.0);
                    // A faint, slow sheen moving across the panes.
                    float sheen = 0.5 + 0.5 * sin(dot(vWorld.xz, vec2(0.11, 0.07)));
                    float a = 0.03 + fres * 0.35 + sheen * 0.025;
                    gl_FragColor = vec4(uTint * (0.3 + fres), a);
                    ${WATER_OUTPUT}
                }
            `,
            transparent: true,
            depthWrite: false,
            fog: false,
        })
    );
}

/** A soft fresnel shell: glass that shows mostly at its edges. */
function shellMaterial(ctx: EnvContext, tint: string, strength: number): THREE.ShaderMaterial {
    return ctx.track(
        new THREE.ShaderMaterial({
            uniforms: { uTint: { value: new THREE.Color(tint) }, uStrength: { value: strength } },
            vertexShader: /* glsl */ `
                varying vec3 vWorld;
                varying vec3 vNormal;
                varying float vH;
                void main() {
                    vec4 w = modelMatrix * vec4(position, 1.0);
                    vWorld = w.xyz;
                    vNormal = normalize(mat3(modelMatrix) * normal);
                    vH = uv.y;
                    gl_Position = projectionMatrix * viewMatrix * w;
                }
            `,
            fragmentShader: /* glsl */ `
                uniform vec3 uTint;
                uniform float uStrength;
                varying vec3 vWorld;
                varying vec3 vNormal;
                varying float vH;
                void main() {
                    vec3 v = normalize(cameraPosition - vWorld);
                    float fres = pow(1.0 - abs(dot(normalize(vNormal), v)), 2.5);
                    float a = (0.06 + fres * 0.55) * uStrength;
                    gl_FragColor = vec4(uTint * (0.4 + fres * 1.4), a);
                    ${WATER_OUTPUT}
                }
            `,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            fog: false,
        })
    );
}

/** A soft vertical glow inside a tank: brightest at the floor, fading up. */
function tankWaterMaterial(ctx: EnvContext, tint: string): THREE.ShaderMaterial {
    return ctx.track(
        new THREE.ShaderMaterial({
            uniforms: { uTint: { value: new THREE.Color(tint) }, uTime: ctx.time },
            vertexShader: /* glsl */ `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: /* glsl */ `
                uniform vec3 uTint;
                uniform float uTime;
                varying vec2 vUv;
                void main() {
                    float rise = pow(1.0 - vUv.y, 1.6);
                    float shimmer = 0.85 + 0.15 * sin(vUv.x * 40.0 + vUv.y * 9.0 - uTime * 1.2);
                    gl_FragColor = vec4(uTint * (0.08 + rise * 0.45) * shimmer, 1.0);
                    ${WATER_OUTPUT}
                }
            `,
            transparent: true,
            depthWrite: false,
            side: THREE.BackSide,
            blending: THREE.AdditiveBlending,
            fog: false,
        })
    );
}

/**
 * A tall jellyfish tank on the deck: a steel base and cap with running
 * lights, a glass column, and lit water inside. Its jellyfish are added by
 * the life layer at `inside`.
 */
export class JellyTank {
    readonly group = new THREE.Group();
    /** Where the water inside is: centre, radius and height. */
    readonly inside: { centre: THREE.Vector3; radius: number; height: number };

    constructor(ctx: EnvContext, m: StationMaterials, x: number, z: number, floor: number, radius = 1, height = 2.3) {
        const batch = new Batch();
        const b = floor;
        batch.add(
            turned(
                [
                    { r: 0.01, y: b },
                    { r: radius + 0.35, y: b },
                    { r: radius + 0.35, y: b + 0.45 },
                    { r: radius + 0.12, y: b + 0.62 },
                    { r: 0.01, y: b + 0.62 },
                ],
                40,
                x,
                z
            ),
            m.hull
        );
        batch.add(turned([{ r: radius + 0.36, y: b + 0.22 }, { r: radius + 0.36, y: b + 0.32 }], 40, x, z), m.amber);
        // Open at the top (the camera looks down into it): a rim ring, not a lid.
        const capY = b + 0.62 + height;
        batch.add(
            turned(
                [
                    { r: radius - 0.04, y: capY - 0.05 },
                    { r: radius + 0.26, y: capY - 0.05 },
                    { r: radius + 0.26, y: capY + 0.16 },
                    { r: radius - 0.04, y: capY + 0.16 },
                ],
                40,
                x,
                z,
                true
            ),
            m.hull
        );
        batch.add(turned([{ r: radius + 0.27, y: capY + 0.02 }, { r: radius + 0.27, y: capY + 0.1 }], 40, x, z), m.cyan);
        batch.build(ctx, this.group);

        // A lit floor inside, so the jellyfish show against it from above.
        const floorGlow = new THREE.Mesh(
            ctx.track(new THREE.CircleGeometry(radius - 0.04, 40)),
            ctx.track(new THREE.MeshBasicMaterial({ map: ctx.track(floorGlowTexture()), color: '#2fbfe6', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
        );
        floorGlow.rotation.x = -Math.PI / 2;
        floorGlow.position.set(x, b + 0.64, z);
        floorGlow.renderOrder = 6;
        this.group.add(floorGlow);

        const water = new THREE.Mesh(ctx.track(new THREE.CylinderGeometry(radius - 0.04, radius - 0.04, height, 40, 1, true)), tankWaterMaterial(ctx, '#3fd6ff'));
        water.position.set(x, b + 0.62 + height / 2, z);
        water.renderOrder = 6;
        const glass = new THREE.Mesh(ctx.track(new THREE.CylinderGeometry(radius, radius, height, 40, 1, true)), shellMaterial(ctx, '#9feaff', 1));
        glass.position.copy(water.position);
        glass.renderOrder = 8;
        this.group.add(water, glass);
        this.inside = { centre: new THREE.Vector3(x, b + 0.62 + height / 2, z), radius: radius - 0.2, height: height - 0.6 };
    }
}

/** A soft disc of light, brightest in the middle. */
function floorGlowTexture(): THREE.CanvasTexture {
    return canvasTexture(128, (ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(0.6, 'rgba(255,255,255,0.35)');
        g.addColorStop(1, 'rgba(255,255,255,0.08)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
    });
}

/** A glass dome of glowing coral on a steel base. */
export class CoralDome {
    readonly group = new THREE.Group();
    private readonly coral: THREE.InstancedMesh;

    constructor(ctx: EnvContext, m: StationMaterials, x: number, z: number, floor: number, random: () => number, radius = 1.3) {
        const batch = new Batch();
        batch.add(
            turned(
                [
                    { r: 0.01, y: floor },
                    { r: radius + 0.35, y: floor },
                    { r: radius + 0.35, y: floor + 0.35 },
                    { r: radius + 0.1, y: floor + 0.5 },
                    { r: 0.01, y: floor + 0.5 },
                ],
                40,
                x,
                z
            ),
            m.hull
        );
        batch.add(turned([{ r: radius + 0.36, y: floor + 0.14 }, { r: radius + 0.36, y: floor + 0.22 }], 40, x, z), m.amber);
        batch.build(ctx, this.group);
        const base = floor + 0.5;

        const dome = new THREE.Mesh(ctx.track(new THREE.SphereGeometry(radius, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2)), shellMaterial(ctx, '#b9f0ff', 0.9));
        dome.position.set(x, base, z);
        dome.renderOrder = 8;
        this.group.add(dome);

        // Branches: thin cones fanning up from a few clumps, in violet, pink and cyan.
        const palette = ['#b25cff', '#ff5fb0', '#46e6ff', '#8f7bff', '#ff8a5c'].map(c => new THREE.Color(c));
        const count = 70;
        const cone = ctx.track(new THREE.ConeGeometry(0.06, 0.6, 5));
        cone.translate(0, 0.3, 0);
        this.coral = new THREE.InstancedMesh(cone, ctx.track(new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false })), count);
        const q = new THREE.Quaternion();
        const e = new THREE.Euler();
        const p = new THREE.Vector3();
        const s = new THREE.Vector3();
        const mtx = new THREE.Matrix4();
        const clumps = Array.from({ length: 5 }, () => {
            const a = random() * Math.PI * 2;
            const d = random() * radius * 0.55;
            return { x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
        });
        for (let i = 0; i < count; i++) {
            const c = clumps[i % clumps.length];
            e.set((random() - 0.5) * 1.1, random() * Math.PI * 2, (random() - 0.5) * 1.1);
            q.setFromEuler(e);
            const h = 0.5 + random() * 1.3;
            p.set(c.x + (random() - 0.5) * 0.3, base, c.z + (random() - 0.5) * 0.3);
            s.set(0.7 + random() * 0.8, h, 0.7 + random() * 0.8);
            this.coral.setMatrixAt(i, mtx.compose(p, q, s));
            // Mostly each clump's own hue, with a few strays.
            const hue = palette[(i % clumps.length + (random() < 0.25 ? 1 + Math.floor(random() * 3) : 0)) % palette.length];
            this.coral.setColorAt(i, hue.clone().multiplyScalar(0.55 + random() * 0.45));
        }
        this.coral.instanceMatrix.needsUpdate = true;
        this.coral.frustumCulled = false;
        this.group.add(this.coral);
    }

    dispose(): void {
        this.coral.dispose();
    }
}

/**
 * A holo-table: a pedestal projecting a sonar disc, its sweep turning and its
 * contacts blinking.
 */
export class HoloTable {
    readonly group = new THREE.Group();
    private readonly sweep: THREE.Mesh;
    private readonly material: THREE.MeshBasicMaterial;

    constructor(ctx: EnvContext, m: StationMaterials, x: number, z: number, floor: number, radius = 1.6) {
        const batch = new Batch();
        batch.add(
            turned(
                [
                    { r: 0.01, y: floor },
                    { r: 0.9, y: floor },
                    { r: 0.55, y: floor + 0.35 },
                    { r: 0.4, y: floor + 0.9 },
                    { r: radius * 0.75, y: floor + 1.05 },
                    { r: radius * 0.75, y: floor + 1.15 },
                    { r: 0.01, y: floor + 1.15 },
                ],
                32,
                x,
                z
            ),
            m.hull
        );
        batch.add(turned([{ r: radius * 0.76, y: floor + 1.07 }, { r: radius * 0.76, y: floor + 1.13 }], 32, x, z), m.cyan);
        batch.build(ctx, this.group);

        const map = ctx.track(sonarTexture());
        this.material = ctx.track(new THREE.MeshBasicMaterial({ map, color: '#7febff', transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        const disc = new THREE.Mesh(ctx.track(new THREE.CircleGeometry(radius, 48)), this.material);
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(x, floor + 1.35, z);
        disc.renderOrder = 7;
        const sweepTex = ctx.track(sweepTexture());
        this.sweep = new THREE.Mesh(
            ctx.track(new THREE.CircleGeometry(radius, 48)),
            ctx.track(new THREE.MeshBasicMaterial({ map: sweepTex, color: '#8ff0ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
        );
        this.sweep.rotation.x = -Math.PI / 2;
        this.sweep.position.set(x, floor + 1.36, z);
        this.sweep.renderOrder = 7;
        this.group.add(disc, this.sweep);
    }

    tick(t: number): void {
        this.sweep.rotation.z = -t * 0.9;
        this.material.opacity = 0.75 + 0.15 * Math.sin(t * 3.1);
    }
}

function canvasTexture(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d')!, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

/** Sonar rings, a cross, ticks and a few contacts. */
function sonarTexture(): THREE.CanvasTexture {
    return canvasTexture(512, (ctx, s) => {
        const c = s / 2;
        ctx.strokeStyle = '#fff';
        ctx.fillStyle = '#fff';
        for (let i = 1; i <= 4; i++) {
            ctx.globalAlpha = i === 4 ? 0.9 : 0.45;
            ctx.lineWidth = i === 4 ? 4 : 2;
            ctx.beginPath();
            ctx.arc(c, c, (c - 6) * (i / 4), 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(c, 8);
        ctx.lineTo(c, s - 8);
        ctx.moveTo(8, c);
        ctx.lineTo(s - 8, c);
        ctx.stroke();
        ctx.globalAlpha = 0.7;
        for (let i = 0; i < 72; i++) {
            const a = (i / 72) * Math.PI * 2;
            const r0 = c - 6 - (i % 6 === 0 ? 18 : 9);
            ctx.beginPath();
            ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
            ctx.lineTo(c + Math.cos(a) * (c - 6), c + Math.sin(a) * (c - 6));
            ctx.stroke();
        }
        ctx.globalAlpha = 1;
        for (const [a, d] of [
            [0.7, 0.55],
            [2.4, 0.3],
            [4.1, 0.72],
            [5.3, 0.45],
        ]) {
            ctx.beginPath();
            ctx.arc(c + Math.cos(a) * d * c, c + Math.sin(a) * d * c, 7, 0, Math.PI * 2);
            ctx.fill();
        }
    });
}

/** The sweep: a bright edge with a fading wedge behind it. */
function sweepTexture(): THREE.CanvasTexture {
    return canvasTexture(256, (ctx, s) => {
        const c = s / 2;
        const steps = 48;
        for (let i = 0; i < steps; i++) {
            const a0 = -(i / steps) * 0.9;
            const a1 = -((i + 1) / steps) * 0.9;
            ctx.globalAlpha = Math.pow(1 - i / steps, 2) * 0.7;
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.moveTo(c, c);
            ctx.arc(c, c, c - 3, a1, a0);
            ctx.closePath();
            ctx.fill();
        }
    });
}
