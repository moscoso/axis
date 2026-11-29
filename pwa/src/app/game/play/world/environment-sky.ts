import * as THREE from 'three';
import { rng } from './environment-noise';
import { EnvContext, OUTPUT_FRAG } from './environment-shared';

export interface SkyOptions {
    /** Toward the void below (most of what the tilted camera sees). */
    nadir: THREE.ColorRepresentation;
    /** Around the horizon. */
    horizon: THREE.ColorRepresentation;
    zenith: THREE.ColorRepresentation;
    /** Nebula tints: the dense cores and the thin veils. */
    nebulaCore: THREE.ColorRepresentation;
    nebulaVeil: THREE.ColorRepresentation;
    nebula: number;
    /** A broad warm wash around the monument's direction. */
    warm: THREE.ColorRepresentation;
    warmAmount: number;
    stars: number;
}

export const SKY_DEFAULTS: SkyOptions = {
    nadir: '#020309',
    horizon: '#15163d',
    zenith: '#0a0c22',
    nebulaCore: '#4b2a8c',
    nebulaVeil: '#1a2a6e',
    nebula: 0.55,
    warm: '#c08a48',
    warmAmount: 0.12,
    stars: 760,
};

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
    gl_Position = p.xyww;
}
`;

const SKY_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uNadir;
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uNebCore;
uniform vec3 uNebVeil;
uniform vec3 uWarm;
uniform vec3 uWarmDir;
uniform float uNebula;
uniform float uWarmAmt;
uniform float uTime;
varying vec3 vDir;
void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uNadir, uHorizon, pow(smoothstep(-1.0, 0.04, h), 1.7));
    col = mix(col, uZenith, smoothstep(0.04, 0.8, h));
    // Stereographic projection from the zenith: smooth everywhere the camera looks.
    vec2 p = d.xz / (1.02 - h);
    vec2 drift = vec2(uTime * 0.0003, uTime * 0.0001);
    float n1 = texture2D(uNoise, p * 0.42 + drift).r;
    float n2 = texture2D(uNoise, p * 1.35 - drift * 1.7 + 0.21).g;
    float veil = texture2D(uNoise, p * 0.8 + 0.53).b;
    float neb = smoothstep(0.42, 0.95, n1 * 0.68 + n2 * 0.32);
    vec3 nebCol = mix(uNebVeil, uNebCore, smoothstep(0.35, 0.85, n2 * 0.6 + n1 * 0.4));
    float band = 0.35 + 0.65 * smoothstep(-0.95, -0.15, h);
    col += nebCol * neb * uNebula * band;
    col += uNebVeil * smoothstep(0.3, 0.7, n1) * 0.05 * band;
    // Dark dust lanes.
    col *= 0.7 + 0.3 * smoothstep(0.2, 0.62, veil);
    float w = max(0.0, dot(d, uWarmDir));
    col += uWarm * uWarmAmt * (pow(w, 14.0) * 0.75 + pow(w, 4.0) * 0.25);
    gl_FragColor = vec4(col, 1.0);
    ${OUTPUT_FRAG}
}
`;

const STAR_VERT = /* glsl */ `
attribute vec3 aColor;
attribute vec2 aStar;
uniform float uTime;
uniform float uPixel;
varying vec3 vColor;
void main() {
    vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0);
    gl_Position = p.xyww;
    float twinkle = 0.78 + 0.22 * sin(uTime * (0.25 + aStar.y * 0.6) + aStar.y * 50.0);
    vColor = aColor * twinkle;
    gl_PointSize = aStar.x * uPixel;
}
`;

const STAR_FRAG = /* glsl */ `
varying vec3 vColor;
void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = 1.0 - smoothstep(0.0, 1.0, d);
    gl_FragColor = vec4(vColor * a * a, 1.0);
    ${OUTPUT_FRAG}
}
`;

/** Layer 1: the sky dome (gradient and nebula, drawn at infinity) and the stars. */
export class SkyDome {
    readonly group = new THREE.Group();
    readonly uniforms: Record<string, THREE.IUniform>;
    private readonly stars: THREE.Points;
    private readonly starUniforms: Record<string, THREE.IUniform>;
    private starCount = 0;
    /** The camera seen at the last render (for the camera-aware fog). */
    camera: THREE.Camera | null = null;

    constructor(ctx: EnvContext, o: SkyOptions, warmDir: THREE.Vector3) {
        this.uniforms = {
            uNoise: { value: ctx.noise },
            uNadir: { value: new THREE.Color(o.nadir) },
            uHorizon: { value: new THREE.Color(o.horizon) },
            uZenith: { value: new THREE.Color(o.zenith) },
            uNebCore: { value: new THREE.Color(o.nebulaCore) },
            uNebVeil: { value: new THREE.Color(o.nebulaVeil) },
            uWarm: { value: new THREE.Color(o.warm) },
            uWarmDir: { value: warmDir.clone().normalize() },
            uNebula: { value: o.nebula },
            uWarmAmt: { value: o.warmAmount },
            uTime: ctx.time,
        };
        const dome = new THREE.Mesh(
            ctx.track(new THREE.SphereGeometry(1, 48, 24)),
            ctx.track(
                new THREE.ShaderMaterial({
                    uniforms: this.uniforms,
                    vertexShader: SKY_VERT,
                    fragmentShader: SKY_FRAG,
                    side: THREE.BackSide,
                    depthWrite: false,
                })
            )
        );
        dome.frustumCulled = false;
        // Drawn after every other opaque object, so only the uncovered pixels are shaded.
        dome.renderOrder = 1000;
        dome.onBeforeRender = (renderer, _scene, camera) => {
            this.camera = camera;
            this.starUniforms['uPixel'].value = renderer.getPixelRatio();
        };

        this.starUniforms = { uTime: ctx.time, uPixel: { value: 1 } };
        this.stars = new THREE.Points(
            ctx.track(starGeometry(o.stars)),
            ctx.track(
                new THREE.ShaderMaterial({
                    uniforms: this.starUniforms,
                    vertexShader: STAR_VERT,
                    fragmentShader: STAR_FRAG,
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                })
            )
        );
        this.stars.frustumCulled = false;
        this.stars.renderOrder = -100;
        this.starCount = o.stars;
        this.group.add(dome, this.stars);
    }

    setQuality(level: number): void {
        this.stars.geometry.setDrawRange(0, Math.round(this.starCount * (level >= 2 ? 1 : level === 1 ? 0.7 : 0.45)));
    }
}

/** Stars on the unit sphere, mostly below the horizon (where the camera looks). */
function starGeometry(count: number): THREE.BufferGeometry {
    const random = rng(4242);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const star = new Float32Array(count * 2);
    const tints = ['#ffffff', '#c9d6ff', '#b19cff', '#ffe6c0', '#9fc4ff'].map(c => new THREE.Color(c));
    for (let i = 0; i < count; i++) {
        const y = i % 7 === 0 ? random() * 0.6 : -(0.08 + random() * 0.9);
        const a = random() * Math.PI * 2;
        const r = Math.sqrt(1 - y * y);
        pos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
        const bright = random() < 0.06 ? 0.75 + random() * 0.35 : 0.12 + random() * 0.3;
        const c = tints[Math.floor(random() * tints.length)];
        col.set([c.r * bright, c.g * bright, c.b * bright], i * 3);
        star.set([1.2 + random() * 1.8 + (bright > 0.7 ? 1.2 : 0), random()], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aStar', new THREE.BufferAttribute(star, 2));
    return g;
}
