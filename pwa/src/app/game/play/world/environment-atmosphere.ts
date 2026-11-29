import * as THREE from 'three';
import { rng } from './environment-noise';
import { EnvContext, envShader, FOG_PARS_FRAG, OUTPUT_FRAG } from './environment-shared';

// ─── Clouds ────────────────────────────────────────────────────────────────

export interface CloudLayerOptions {
    /** Height of the layer. */
    y: number;
    /** Half the size of the (square) layer. */
    size: number;
    /** Noise tiles per world unit: smaller is broader. */
    scale: number;
    /** Noise level where cloud begins, and how soft its edge is. */
    coverage: number;
    softness: number;
    opacity: number;
    /** The layer fades out between these distances from its centre. */
    inner: number;
    outer: number;
    /** Drift in noise tiles per second. */
    wind: [number, number];
    shadow: THREE.ColorRepresentation;
    light: THREE.ColorRepresentation;
    /** Warm light from the monument on the cloud tops. */
    warm: number;
    /** How dark the platform's shadow falls on this layer, 0…1. */
    platformShadow: number;
    /** Lowest quality level that still draws this layer. */
    minQuality: number;
}

export const CLOUD_DEFAULTS: CloudLayerOptions[] = [
    // The deep cloud sea far below.
    {
        y: -34,
        size: 150,
        scale: 0.011,
        coverage: 0.36,
        softness: 0.38,
        opacity: 0.9,
        inner: 70,
        outer: 145,
        wind: [0.0009, 0.0004],
        shadow: '#0a0b26',
        light: '#33275f',
        warm: 0.5,
        platformShadow: 0,
        minQuality: 0,
    },
    // Broken banks in the middle distance.
    {
        y: -17,
        size: 80,
        scale: 0.02,
        coverage: 0.48,
        softness: 0.3,
        opacity: 0.65,
        inner: 30,
        outer: 75,
        wind: [-0.0016, 0.0007],
        shadow: '#0d0e2c',
        light: '#3b2c6b',
        warm: 0.7,
        platformShadow: 0.5,
        minQuality: 2,
    },
    // Wisps passing just beneath the platform.
    {
        y: -6.5,
        size: 34,
        scale: 0.05,
        coverage: 0.5,
        softness: 0.28,
        opacity: 0.55,
        inner: 11,
        outer: 26,
        wind: [0.004, 0.0012],
        shadow: '#0f1030',
        light: '#463a80',
        warm: 0.3,
        platformShadow: 0.65,
        minQuality: 1,
    },
];

const CLOUD_VERT = /* glsl */ `
#include <fog_pars_vertex>
varying vec3 vWorld;
void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`;

const CLOUD_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
uniform float uScale;
uniform float uCoverage;
uniform float uSoftness;
uniform float uOpacity;
uniform float uInner;
uniform float uOuter;
uniform float uWarmAmt;
uniform float uShadowAmt;
uniform float uSurge;
uniform vec2 uWind;
uniform vec2 uCenter;
uniform vec3 uShadowCol;
uniform vec3 uLightCol;
uniform vec3 uWarm;
uniform vec3 uWarmPos;
uniform vec3 uSurgeCol;
uniform vec4 uPlatform;
varying vec3 vWorld;
${FOG_PARS_FRAG}
void main() {
    vec2 q = vWorld.xz;
    vec2 w = uWind * uTime;
    float n1 = texture2D(uNoise, q * uScale + w).r;
    float n2 = texture2D(uNoise, q * uScale * 2.3 - w * 1.6 + 0.31).g;
    float n3 = texture2D(uNoise, q * uScale * 5.3 + w * 2.4 + 0.67).a;
    float n = n1 * 0.62 + n2 * 0.27 + n3 * 0.11;
    float dens = smoothstep(uCoverage, uCoverage + uSoftness, n);
    float edge = 1.0 - smoothstep(uInner, uOuter, length(q - uCenter));
    float a = dens * edge * uOpacity;
    if (a < 0.004) discard;
    // Thick cores catch light on top; thin edges stay in shadow.
    float lit = smoothstep(uCoverage, uCoverage + uSoftness * 2.2, n + (n3 - 0.5) * 0.15);
    vec3 col = mix(uShadowCol, uLightCol, lit);
    vec2 wd = (q - uWarmPos.xz) / vec2(16.0, 22.0);
    float warm = exp(-dot(wd, wd));
    col += uWarm * uWarmAmt * warm * (0.35 + 0.65 * lit);
    col += uSurgeCol * uSurge * (0.25 + 0.75 * warm) * lit * 0.35;
    vec2 sd = (q - uPlatform.xy) / uPlatform.zw;
    col *= 1.0 - uShadowAmt * exp(-dot(sd, sd) * 1.6);
#ifdef USE_FOG
    col = mix(col, fogColor, envFog() * 0.85);
#endif
    gl_FragColor = vec4(col, a);
    ${OUTPUT_FRAG}
}
`;

/**
 * Horizontal cloud layers drifting under the platform: a deep sea far below,
 * broken banks in between and wisps just under the platform.
 */
export class CloudLayers {
    readonly group = new THREE.Group();
    private readonly layers: { mesh: THREE.Mesh; minQuality: number }[] = [];
    readonly surge = { value: 0 };
    readonly surgeColor = { value: new THREE.Color() };

    /**
     * `platform` is the platform's footprint (centre x, centre z, half x, half z);
     * `light` the direction the key light travels, to cast its shadow on each layer.
     */
    constructor(ctx: EnvContext, options: CloudLayerOptions[], warmPos: THREE.Vector3, platform: THREE.Vector4, light: THREE.Vector3, centre: THREE.Vector2) {
        const warm = { value: new THREE.Color('#ffb15e') };
        const warmPosition = { value: warmPos.clone() };
        const dir = light.clone().normalize();
        options.forEach((o, i) => {
            // Where the platform's shadow lands on this layer, softened and grown with depth.
            const t = -o.y / Math.max(0.2, -dir.y);
            const grow = 1 - o.y * 0.025;
            const shadow = new THREE.Vector4(platform.x + dir.x * t, platform.y + dir.z * t, platform.z * grow, platform.w * grow);
            const material = ctx.track(
                envShader({
                    uniforms: {
                        uNoise: { value: ctx.noise },
                        uTime: ctx.time,
                        uScale: { value: o.scale },
                        uCoverage: { value: o.coverage },
                        uSoftness: { value: o.softness },
                        uOpacity: { value: o.opacity },
                        uInner: { value: o.inner },
                        uOuter: { value: o.outer },
                        uWarmAmt: { value: o.warm },
                        uShadowAmt: { value: o.platformShadow },
                        uSurge: this.surge,
                        uWind: { value: new THREE.Vector2(...o.wind) },
                        uCenter: { value: centre.clone() },
                        uShadowCol: { value: new THREE.Color(o.shadow) },
                        uLightCol: { value: new THREE.Color(o.light) },
                        uWarm: warm,
                        uWarmPos: warmPosition,
                        uSurgeCol: this.surgeColor,
                        uPlatform: { value: shadow },
                    },
                    vertexShader: CLOUD_VERT,
                    fragmentShader: CLOUD_FRAG,
                    transparent: true,
                    depthWrite: false,
                })
            );
            const geometry = ctx.track(new THREE.PlaneGeometry(o.size * 2, o.size * 2, 1, 1));
            geometry.rotateX(-Math.PI / 2);
            const mesh = new THREE.Mesh(geometry, material);
            mesh.position.set(centre.x, o.y, centre.y);
            // Back to front: the deepest layer first.
            mesh.renderOrder = -90 + i;
            this.layers.push({ mesh, minQuality: o.minQuality });
            this.group.add(mesh);
        });
    }

    setQuality(level: number): void {
        for (const l of this.layers) l.mesh.visible = level >= l.minQuality;
    }
}

// ─── Rising motes ──────────────────────────────────────────────────────────

export interface MoteOptions {
    count: number;
    /** Keep motes out of this xz rectangle (the play area): minX, maxX, minZ, maxZ. */
    exclude: [number, number, number, number];
    /** Spawn radius around the centre. */
    radius: number;
    /** Height range they rise through. */
    bottom: number;
    top: number;
    warm: THREE.ColorRepresentation;
    cool: THREE.ColorRepresentation;
    brightness: number;
}

export const MOTE_DEFAULTS: MoteOptions = {
    count: 280,
    exclude: [-6.4, 7.8, -5.7, 5.7],
    radius: 22,
    bottom: -12,
    top: 4,
    warm: '#ffcf8a',
    cool: '#9fb2ff',
    brightness: 0.7,
};

const MOTE_VERT = /* glsl */ `
#include <fog_pars_vertex>
attribute vec4 aMote;
uniform float uTime;
uniform float uRange;
uniform float uPixel;
varying float vAlpha;
varying float vWarm;
void main() {
    float t = fract(aMote.x + uTime * aMote.y / uRange);
    vec3 p = position + vec3(sin(uTime * 0.11 + aMote.x * 31.0) * 0.4, t * uRange, cos(uTime * 0.09 + aMote.x * 17.0) * 0.4);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(aMote.z * uPixel * 38.0 / -mvPosition.z, 1.0, 7.0 * uPixel);
    vAlpha = smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.65, 1.0, t));
    vWarm = aMote.w;
    #include <fog_vertex>
}
`;

const MOTE_FRAG = /* glsl */ `
uniform vec3 uWarmCol;
uniform vec3 uCoolCol;
uniform float uBright;
varying float vAlpha;
varying float vWarm;
${FOG_PARS_FRAG}
void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = 1.0 - smoothstep(0.0, 1.0, d);
    vec3 col = mix(uCoolCol, uWarmCol, vWarm) * a * a * vAlpha * uBright * (1.0 - envFog());
    gl_FragColor = vec4(col, 1.0);
    ${OUTPUT_FRAG}
}
`;

/** Fine motes drifting up into the void around the platform (never over the play area). */
export class Motes {
    readonly points: THREE.Points;
    readonly uniforms: Record<string, THREE.IUniform>;
    private readonly count: number;

    constructor(ctx: EnvContext, o: MoteOptions, centre: THREE.Vector2) {
        const random = rng(9001);
        const pos = new Float32Array(o.count * 3);
        const mote = new Float32Array(o.count * 4);
        const [x0, x1, z0, z1] = o.exclude;
        for (let i = 0; i < o.count; i++) {
            let x = 0;
            let z = 0;
            do {
                const a = random() * Math.PI * 2;
                const r = Math.sqrt(0.05 + random() * 0.95) * o.radius;
                x = centre.x + Math.cos(a) * r;
                z = centre.y + Math.sin(a) * r;
            } while (x > x0 && x < x1 && z > z0 && z < z1);
            pos.set([x, o.bottom, z], i * 3);
            mote.set([random(), 0.12 + random() * 0.22, 0.6 + random() * 1.0, random() < 0.6 ? 1 : 0], i * 4);
        }
        const geometry = ctx.track(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geometry.setAttribute('aMote', new THREE.BufferAttribute(mote, 4));
        this.uniforms = {
            uTime: ctx.time,
            uRange: { value: o.top - o.bottom },
            uPixel: { value: 1 },
            uWarmCol: { value: new THREE.Color(o.warm) },
            uCoolCol: { value: new THREE.Color(o.cool) },
            uBright: { value: o.brightness },
        };
        this.points = new THREE.Points(
            geometry,
            ctx.track(
                envShader({
                    uniforms: this.uniforms,
                    vertexShader: MOTE_VERT,
                    fragmentShader: MOTE_FRAG,
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                })
            )
        );
        this.points.frustumCulled = false;
        this.points.renderOrder = -20;
        this.points.onBeforeRender = renderer => {
            this.uniforms['uPixel'].value = renderer.getPixelRatio();
        };
        this.count = o.count;
    }

    setQuality(level: number): void {
        this.points.geometry.setDrawRange(0, Math.round(this.count * (level >= 2 ? 1 : level === 1 ? 0.55 : 0.25)));
    }
}
