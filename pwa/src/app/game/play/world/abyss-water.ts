import * as THREE from 'three';
import { EnvContext } from './environment-shared';

/**
 * The water around the station, shared by everything outside it. Distance in
 * water fades toward the water's own color along the view (darker straight
 * down, brighter and streaked with sunlight toward the far surface), not
 * toward one fog color, and lights fade more slowly than surfaces, so the
 * sunken city's windows still glimmer through the haze.
 */
export interface WaterUniforms {
    [name: string]: THREE.IUniform;
    uDeep: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uSurface: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uDensity: { value: number };
    uTime: { value: number };
    /** 1 while ambient motion runs, 0 when motion is reduced. */
    uMotion: { value: number };
    /** How brightly the city and the life in the water glow: rises as the match nears its end. */
    uGlow: { value: number };
    /** A surge's color and strength (0 when none). */
    uSurgeColor: { value: THREE.Color };
    uSurge: { value: number };
}

export function waterUniforms(ctx: EnvContext): WaterUniforms {
    return {
        uDeep: { value: new THREE.Color('#010912') },
        uMid: { value: new THREE.Color('#083d52') },
        uSurface: { value: new THREE.Color('#62d8f0') },
        uSunDir: { value: new THREE.Vector3(-0.35, 1, -0.55).normalize() },
        uDensity: { value: 0.0115 },
        uTime: ctx.time,
        uMotion: ctx.motion,
        uGlow: { value: 0 },
        uSurgeColor: { value: new THREE.Color('#ffffff') },
        uSurge: { value: 0 },
    };
}

/** The water's color along a view direction, and how much of a surface `dist` away the water hides. */
export const WATER_GLSL = /* glsl */ `
uniform vec3 uDeep;
uniform vec3 uMid;
uniform vec3 uSurface;
uniform vec3 uSunDir;
uniform float uDensity;
uniform float uTime;
uniform float uMotion;
uniform float uGlow;
uniform vec3 uSurgeColor;
uniform float uSurge;

float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec3 waterColor(vec3 dir) {
    float h = dir.y;
    vec3 c = mix(uDeep, uMid, smoothstep(-1.0, -0.3, h));
    c = mix(c, uSurface, smoothstep(-0.3, 0.9, h));
    // Sunlight from the far surface, in streaks that fan down and drift.
    vec2 hz = dir.xz / max(length(dir.xz), 1e-3);
    float rays = wNoise(hz * 7.0 + vec2(uTime * 0.03, 0.0)) * wNoise(hz * 19.0 - vec2(0.0, uTime * 0.045));
    c += uSurface * smoothstep(0.18, 0.62, rays) * smoothstep(-0.95, -0.25, h) * 0.2;
    c += uSurface * pow(max(dot(dir, uSunDir), 0.0), 5.0) * 0.4;
    return c;
}
float waterFog(float dist) { return 1.0 - exp(-dist * uDensity); }
/** Lights reach further through the water than surfaces do. */
float waterReach(float dist) { return exp(-dist * uDensity * 0.55); }
`;

/** Sunlight through the waves on a surface (needs `WATER_GLSL` first): 0…1, bright on thin wandering lines. */
export const CAUSTIC_GLSL = /* glsl */ `
// The thin edges of two drifting, warped cell layers.
float caustic(vec2 p, float t) {
    float c = 0.0;
    for (int k = 0; k < 2; k++) {
        float s = float(k) * 2.0 - 1.0;
        vec2 q = p * (1.0 + float(k) * 0.6) + vec2(t * 0.3, -t * 0.2) * s;
        q += vec2(wNoise(q * 0.9 + t * 0.2), wNoise(q * 0.9 - t * 0.2 + 5.0)) * 1.1;
        vec2 i = floor(q);
        vec2 f = fract(q);
        float d1 = 8.0;
        float d2 = 8.0;
        for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
                vec2 o = vec2(float(x), float(y));
                vec2 r = o + vec2(wHash(i + o), wHash(i + o + 7.3)) - f;
                float d = dot(r, r);
                if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
            }
        }
        c += 1.0 - smoothstep(0.0, 0.16, sqrt(d2) - sqrt(d1));
    }
    return c * 0.5;
}
`;

/** Ends a fragment shader: tone mapping and the output color space. */
const OUTPUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/** Vertex shader for meshes that only need world position and normal. */
const WORLD_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/**
 * The water behind everything: a dome around the camera, in the water's color.
 * It draws after the other opaque surfaces, so it only fills what they leave.
 */
export class WaterDome {
    readonly mesh: THREE.Mesh;

    constructor(ctx: EnvContext, water: WaterUniforms) {
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: water,
                vertexShader: /* glsl */ `
                    varying vec3 vDir;
                    void main() {
                        vDir = position;
                        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                    }
                `,
                fragmentShader: /* glsl */ `
                    ${WATER_GLSL}
                    varying vec3 vDir;
                    void main() {
                        vec3 dir = normalize(vDir);
                        vec3 c = waterColor(dir);
                        // Marine snow far off: faint specks that drift down.
                        vec2 sp = vec2(atan(dir.z, dir.x) * 90.0, dir.y * 160.0 + uTime * 0.6);
                        float speck = step(0.996, wHash(floor(sp)));
                        c += uSurface * speck * 0.12;
                        gl_FragColor = vec4(c, 1.0);
                        ${OUTPUT}
                    }
                `,
                side: THREE.BackSide,
                depthWrite: false,
                fog: false,
            })
        );
        this.mesh = new THREE.Mesh(ctx.track(new THREE.SphereGeometry(1, 48, 24)), material);
        this.mesh.scale.setScalar(480);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 10;
        this.mesh.onBeforeRender = (_r, _s, camera) => {
            this.mesh.position.copy(camera.position);
            this.mesh.updateMatrixWorld();
        };
    }
}

/**
 * The sea floor far below: rippled sand under moving caustics, crossed by the
 * city's lit avenues, with pools of light where they meet.
 */
export class Seabed {
    readonly mesh: THREE.Mesh;

    constructor(ctx: EnvContext, water: WaterUniforms, y: number, radius: number) {
        const geometry = ctx.track(new THREE.CircleGeometry(radius, 96));
        geometry.rotateX(-Math.PI / 2);
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: {
                    ...water,
                    uSand: { value: new THREE.Color('#0d3442') },
                    uCyan: { value: new THREE.Color('#38e1ff') },
                    uAmber: { value: new THREE.Color('#ffb54d') },
                },
                vertexShader: WORLD_VERT,
                fragmentShader: /* glsl */ `
                    ${WATER_GLSL}
                    ${CAUSTIC_GLSL}
                    uniform vec3 uSand;
                    uniform vec3 uCyan;
                    uniform vec3 uAmber;
                    varying vec3 vWorld;
                    void main() {
                        vec3 toFrag = vWorld - cameraPosition;
                        float dist = length(toFrag);
                        vec3 dir = toFrag / dist;
                        vec2 p = vWorld.xz;
                        float ripple = wNoise(p * 0.35) * 0.6 + wNoise(p * 1.3) * 0.4;
                        vec3 c = uSand * (0.55 + 0.6 * ripple);
                        c += uSurface * caustic(p * 0.06, uTime * 0.35) * 0.3;
                        // Avenues on a loose grid, lit in cyan; amber where two cross.
                        vec2 g = abs(fract(p / 46.0 + 0.5) - 0.5) * 46.0;
                        float road = max(1.0 - smoothstep(0.4, 1.6, g.x), 1.0 - smoothstep(0.4, 1.6, g.y));
                        float cross = 1.0 - smoothstep(0.5, 4.0, length(g));
                        float flow = 0.65 + 0.35 * sin(dot(p, vec2(0.08, 0.05)) - uTime * 0.8);
                        vec3 light = uCyan * road * flow * 0.55 + uAmber * cross * 0.5;
                        // A soft glow pools where the city stands thickest.
                        light += uCyan * 0.12 * smoothstep(220.0, 40.0, length(p));
                        light *= 0.6 + 0.6 * uGlow;
                        vec3 col = mix(c, waterColor(dir), waterFog(dist)) + light * waterReach(dist);
                        gl_FragColor = vec4(col, 1.0);
                        ${OUTPUT}
                    }
                `,
                fog: false,
            })
        );
        // Drawn in the usual near-to-far order, so the table hides most of it before its shader runs.
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.y = y;
    }
}

/**
 * Shafts of sunlight slanting down through the water outside: long soft
 * bands, each turned to face the camera around its own axis, that sway and
 * breathe. They begin below the deck, so they never cross the station.
 */
export class LightShafts {
    readonly mesh: THREE.Mesh;

    constructor(ctx: EnvContext, water: WaterUniforms, count: number, centre: THREE.Vector2, random: () => number) {
        const pos: number[] = [];
        const side: number[] = [];
        const along: number[] = [];
        const axis: number[] = [];
        const shape: number[] = [];
        const index: number[] = [];
        const sun = (water.uSunDir.value as THREE.Vector3).clone();
        for (let i = 0; i < count; i++) {
            const angle = random() * Math.PI * 2;
            const r = 16 + random() * 70;
            const top = new THREE.Vector3(centre.x + Math.cos(angle) * r, -2, centre.y + Math.sin(angle) * r);
            const length = 60 + random() * 50;
            // Down and away from the sun.
            const down = sun.clone().negate().add(new THREE.Vector3((random() - 0.5) * 0.25, 0, (random() - 0.5) * 0.25)).normalize();
            const width = 2.5 + random() * 6;
            const seed = random() * 100;
            const base = pos.length / 3;
            for (const t of [0, 1]) {
                for (const s of [-1, 1]) {
                    pos.push(top.x, top.y, top.z);
                    side.push(s);
                    along.push(t);
                    axis.push(down.x * length, down.y * length, down.z * length);
                    shape.push(width, seed);
                }
            }
            index.push(base, base + 1, base + 3, base, base + 3, base + 2);
        }
        const geometry = ctx.track(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
        geometry.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
        geometry.setAttribute('aAxis', new THREE.Float32BufferAttribute(axis, 3));
        geometry.setAttribute('aShape', new THREE.Float32BufferAttribute(shape, 2));
        geometry.setIndex(index);
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: water,
                vertexShader: /* glsl */ `
                    attribute float aSide;
                    attribute float aAlong;
                    attribute vec3 aAxis;
                    attribute vec2 aShape;
                    uniform float uTime;
                    varying vec2 vShaft;
                    varying float vSeed;
                    varying float vDist;
                    void main() {
                        vec3 sway = vec3(sin(uTime * 0.11 + aShape.y), 0.0, cos(uTime * 0.09 + aShape.y * 1.7)) * 4.0 * aAlong;
                        vec3 p = position + aAxis * aAlong + sway;
                        vec3 toCam = normalize(cameraPosition - p);
                        vec3 across = normalize(cross(normalize(aAxis), toCam));
                        p += across * aSide * aShape.x * (0.6 + 0.8 * aAlong);
                        vShaft = vec2(aSide, aAlong);
                        vSeed = aShape.y;
                        vDist = distance(cameraPosition, p);
                        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
                    }
                `,
                fragmentShader: /* glsl */ `
                    ${WATER_GLSL}
                    varying vec2 vShaft;
                    varying float vSeed;
                    varying float vDist;
                    void main() {
                        float across = exp(-vShaft.x * vShaft.x * 3.0);
                        float along = smoothstep(0.0, 0.08, vShaft.y) * pow(1.0 - vShaft.y, 1.6);
                        float breathe = 0.65 + 0.35 * sin(uTime * 0.23 + vSeed * 3.1);
                        float a = across * along * breathe * waterReach(vDist) * 0.32;
                        gl_FragColor = vec4(uSurface * a, 1.0);
                        ${OUTPUT}
                    }
                `,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                fog: false,
            })
        );
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 2;
    }
}

export { OUTPUT as WATER_OUTPUT, WORLD_VERT };
