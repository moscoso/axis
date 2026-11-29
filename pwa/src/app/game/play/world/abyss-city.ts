import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WATER_GLSL, WATER_OUTPUT, WaterUniforms } from './abyss-water';
import { ProfilePoint, revolve } from './environment-geometry';
import { EnvContext } from './environment-shared';

/** What a band of a building is: lit walls, a glowing rim, a dark roof, a beacon. */
const WALL = 0;
const RIM = 1;
const ROOF = 2;
const BEACON = 3;

/** One building part: `profile` revolved, its bands marked by kind, standing at (x, z). */
function part(profile: ProfilePoint[], segments: number, x: number, z: number, seed: number): THREE.BufferGeometry {
    const reach = Math.max(...profile.map(p => p.r));
    // u runs in world units around the widest ring, so the windows keep one size.
    const geo = revolve(profile, segments, false, Math.PI * 2 * reach);
    const n = geo.getAttribute('position').count;
    const kind = new Float32Array(n);
    for (const g of geo.groups) kind.fill(g.materialIndex ?? 0, g.start, g.start + g.count);
    geo.clearGroups();
    geo.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n).fill(seed), 1));
    geo.translate(x, 0, z);
    return geo;
}

export interface CityOptions {
    /** The sea floor's height. */
    floor: number;
    /** The highest a roof may reach (below the deck). */
    ceiling: number;
    towers: number;
    domes: number;
    spires: number;
    /** Rings of buildings between these distances from the centre. */
    near: number;
    far: number;
    segments: number;
}

export const CITY_DEFAULTS: CityOptions = { floor: -72, ceiling: -13, towers: 64, domes: 11, spires: 26, near: 15, far: 190, segments: 16 };

/**
 * The sunken city below the station: towers ringed with lit saucer decks,
 * needle spires and broad domes on the sea floor, their windows lit in cyan
 * and amber. One merged mesh; windows are drawn in the shader, so they keep
 * one size on every building, and they fade to an even glow far away
 * instead of shimmering.
 */
export class SunkenCity {
    readonly mesh: THREE.Mesh;

    constructor(ctx: EnvContext, water: WaterUniforms, o: CityOptions, centre: THREE.Vector2, random: () => number) {
        const parts: THREE.BufferGeometry[] = [];
        const placed: { x: number; z: number; r: number }[] = [];
        /** A free spot between `near` and `far` (weighted toward the near rings, which the glass shows). */
        const spot = (radius: number): { x: number; z: number } | null => {
            for (let tries = 0; tries < 30; tries++) {
                const t = Math.pow(random(), 1.7);
                const d = o.near + (o.far - o.near) * t;
                const a = random() * Math.PI * 2;
                const x = centre.x + Math.cos(a) * d;
                const z = centre.y + Math.sin(a) * d;
                if (placed.every(p => Math.hypot(p.x - x, p.z - z) > p.r + radius + 3)) {
                    placed.push({ x, z, r: radius });
                    return { x, z };
                }
            }
            return null;
        };
        const seg = o.segments;
        const y0 = o.floor;

        for (let i = 0; i < o.domes; i++) {
            const d = 9 + random() * 14;
            const at = spot(d + 1);
            if (!at) continue;
            const squash = 0.55 + random() * 0.3;
            const profile: ProfilePoint[] = [
                { r: d + 0.8, y: y0, m: RIM },
                { r: d + 0.8, y: y0 + 1.1, m: WALL },
            ];
            const steps = 9;
            for (let k = 0; k <= steps; k++) {
                const a = (k / steps) * (Math.PI / 2);
                profile.push({ r: Math.max(0.01, d * Math.cos(a)), y: y0 + 1.1 + d * squash * Math.sin(a), m: k < 3 ? WALL : k === steps - 1 ? BEACON : ROOF });
            }
            parts.push(part(profile, seg + 8, at.x, at.z, random()));
        }

        for (let i = 0; i < o.towers; i++) {
            const R = 1.4 + random() * 3.4;
            const at = spot(R + 2);
            if (!at) continue;
            // Nearer towers rise higher toward the glass.
            const dist = Math.hypot(at.x - centre.x, at.z - centre.y);
            const reach = THREE.MathUtils.clamp(1 - (dist - o.near) / (o.far - o.near), 0, 1);
            const top = Math.min(o.ceiling, y0 + 18 + random() * 22 + reach * 26);
            const taper = 0.55 + random() * 0.35;
            const seed = random();
            parts.push(
                part(
                    [
                        { r: 0.01, y: y0, m: ROOF },
                        { r: R * 1.3, y: y0, m: WALL },
                        { r: R, y: y0 + 4, m: WALL },
                        { r: R * taper, y: top - 2.5, m: ROOF },
                        { r: R * taper * 0.45, y: top, m: BEACON },
                        { r: 0.01, y: top + 1.2, m: ROOF },
                    ],
                    seg,
                    at.x,
                    at.z,
                    seed
                )
            );
            // Lit saucer decks around the shaft.
            const decks = random() < 0.25 ? 0 : 1 + Math.floor(random() * 2.6);
            for (let k = 0; k < decks; k++) {
                const ys = y0 + 10 + (top - y0 - 16) * ((k + 0.4 + random() * 0.4) / decks);
                const at01 = (ys - y0 - 4) / Math.max(1, top - 2.5 - y0 - 4);
                const rIn = R * (1 - (1 - taper) * THREE.MathUtils.clamp(at01, 0, 1)) * 0.9;
                const S = rIn + 2.5 + random() * 5;
                parts.push(
                    part(
                        [
                            { r: rIn, y: ys - 1.5, m: ROOF },
                            { r: S, y: ys - 0.35, m: RIM },
                            { r: S, y: ys + 0.3, m: ROOF },
                            { r: S * 0.72, y: ys + 0.95, m: WALL },
                            { r: rIn, y: ys + 1.3, m: ROOF },
                        ],
                        seg,
                        at.x,
                        at.z,
                        seed
                    )
                );
            }
        }

        for (let i = 0; i < o.spires; i++) {
            const at = spot(1.2);
            if (!at) continue;
            const top = Math.min(o.ceiling - 2, y0 + 25 + random() * 30);
            parts.push(
                part(
                    [
                        { r: 0.01, y: y0, m: ROOF },
                        { r: 1.1, y: y0, m: WALL },
                        { r: 0.55, y: top - 4, m: WALL },
                        { r: 0.18, y: top, m: BEACON },
                        { r: 0.01, y: top + 0.6, m: ROOF },
                    ],
                    8,
                    at.x,
                    at.z,
                    random()
                )
            );
        }

        const geometry = ctx.track(mergeGeometries(parts, false));
        for (const g of parts) g.dispose();
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: {
                    ...water,
                    uHull: { value: new THREE.Color('#0b2230') },
                    uCyan: { value: new THREE.Color('#3fe4ff') },
                    uAmber: { value: new THREE.Color('#ffb04a') },
                },
                vertexShader: /* glsl */ `
                    attribute float aKind;
                    attribute float aSeed;
                    varying vec3 vWorld;
                    varying vec3 vNormal;
                    varying vec2 vUv;
                    varying float vKind;
                    varying float vSeed;
                    void main() {
                        vec4 w = modelMatrix * vec4(position, 1.0);
                        vWorld = w.xyz;
                        vNormal = normalize(mat3(modelMatrix) * normal);
                        vUv = uv;
                        vKind = aKind;
                        vSeed = aSeed;
                        gl_Position = projectionMatrix * viewMatrix * w;
                    }
                `,
                fragmentShader: /* glsl */ `
                    ${WATER_GLSL}
                    uniform vec3 uHull;
                    uniform vec3 uCyan;
                    uniform vec3 uAmber;
                    varying vec3 vWorld;
                    varying vec3 vNormal;
                    varying vec2 vUv;
                    varying float vKind;
                    varying float vSeed;
                    void main() {
                        vec3 toFrag = vWorld - cameraPosition;
                        float dist = length(toFrag);
                        vec3 dir = toFrag / dist;
                        vec3 n = normalize(vNormal);
                        // Lit from the far surface above, with the water's scatter on the edges.
                        vec3 base = uHull * (0.35 + 0.9 * clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
                        base += uMid * pow(1.0 - abs(dot(n, dir)), 2.5) * 0.55;
                        vec3 light = vec3(0.0);
                        float hue = step(0.7, fract(vSeed * 7.31));
                        if (vKind < 0.5) {
                            // Windows: cells that are lit or not, a few dark floors, a slow flicker.
                            vec2 g = vUv / vec2(1.5, 1.9);
                            vec2 id = floor(g);
                            vec2 f = fract(g);
                            float r = wHash(id + vSeed * 17.0);
                            float on = step(0.6, r) * step(0.2, wHash(vec2(id.y, vSeed * 31.0)));
                            float pane = step(0.18, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.72);
                            vec3 wc = mix(uCyan, uAmber, step(0.74, wHash(id.yx + vSeed)));
                            float tw = 0.75 + 0.25 * sin(uTime * (0.4 + r) + r * 40.0);
                            // Too small to draw cleanly: an even glow instead of a shimmer.
                            float tiny = smoothstep(0.3, 0.7, max(fwidth(g.x), fwidth(g.y)));
                            light = mix(wc * on * pane * tw, mix(uCyan, uAmber, 0.25) * 0.1, tiny);
                        } else if (vKind < 1.5) {
                            light = mix(uCyan, uAmber, hue) * (1.1 + 0.25 * sin(uTime * 1.3 + vSeed * 20.0));
                            light += uSurgeColor * uSurge * 0.8;
                        } else if (vKind > 2.5) {
                            light = mix(uCyan, uAmber, hue) * 2.2 * (0.7 + 0.3 * sin(uTime * 2.0 + vSeed * 9.0));
                        }
                        light *= 0.75 + 0.55 * uGlow;
                        vec3 col = mix(base, waterColor(dir), waterFog(dist)) + light * waterReach(dist);
                        gl_FragColor = vec4(col, 1.0);
                        ${WATER_OUTPUT}
                    }
                `,
                fog: false,
            })
        );
        this.mesh = new THREE.Mesh(geometry, material);
    }
}
