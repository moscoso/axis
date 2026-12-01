import * as THREE from 'three';
import { bevelSlab, chamferRect, ProfilePoint, revolve } from './environment-geometry';
import { brushedTexture } from './environment-noise';
import { EnvContext, envShader, FOG_PARS_FRAG, OUTPUT_FRAG } from './environment-shared';

export interface RingOptions {
    radius: number;
    /** Radial width and height of the band's cross-section. */
    width: number;
    height: number;
    /** Centre height, and its offset in z from the platform's centre. */
    y: number;
    z: number;
    /** Tilt about x and z, in radians. */
    tilt: [number, number];
    /** Spin about its own axis, radians per second (the sign sets the direction). */
    speed: number;
    /** Golden engraving dashes around the ring. */
    dashes: number;
    /** Heavy clamps around the ring. */
    nodes: number;
    segments: number;
    /** Offsets this ring's ambient wave in time. */
    phase: number;
}

export const RING_DEFAULTS: RingOptions[] = [
    // Tilted toward the camera, so each reads as a wide ellipse: behind the board at the top, in front of the platform at the bottom.
    { radius: 11.8, width: 0.46, height: 0.22, y: -2.6, z: -3.2, tilt: [-0.28, 0.0], speed: 0.011, dashes: 176, nodes: 6, segments: 200, phase: 0 },
    { radius: 15, width: 0.6, height: 0.28, y: -3.4, z: -3.2, tilt: [-0.25, 0.07], speed: -0.0075, dashes: 224, nodes: 8, segments: 240, phase: 9 },
];

const DASH_VERT = /* glsl */ `
#include <fog_pars_vertex>
varying vec2 vUv;
void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`;

const DASH_FRAG = /* glsl */ `
#define PI 3.14159265
uniform float uDashes;
uniform float uRot;
uniform float uTime;
uniform float uMotion;
uniform float uPhase;
uniform float uBase;
uniform float uSurge;
uniform float uSurgeAge;
uniform vec3 uGold;
uniform vec3 uSurgeCol;
varying vec2 vUv;
${FOG_PARS_FRAG}
void main() {
    float s = vUv.x * uDashes;
    float id = floor(s);
    float f = fract(s);
    float major = 1.0 - step(0.5, mod(id, 6.0));
    float duty = mix(0.5, 0.82, major);
    float aa = fwidth(s) * 1.25 + 0.001;
    float dash = smoothstep(0.0, aa, f) * (1.0 - smoothstep(duty - aa, duty, f));
    float across = 1.0 - smoothstep(0.55, 1.0, abs(vUv.y * 2.0 - 1.0));
    // Angle from the front of the ring (toward the camera, +z): 0 at the front, PI at the back.
    float a = vUv.x * 2.0 * PI - uRot - 0.5 * PI;
    float fromFront = abs(mod(a + PI, 2.0 * PI) - PI);
    // Now and then a wave runs from the monument (back) round to the front.
    float cyc = mod(uTime + uPhase, 19.0);
    float head = cyc / 5.0 * PI;
    float wave = exp(-pow((PI - fromFront - head) / 0.4, 2.0)) * (1.0 - smoothstep(4.0, 5.5, cyc)) * uMotion;
    // A surge runs the other way: from the board out to the back.
    float w = uSurgeAge * 2.6;
    float surgeHead = exp(-pow((fromFront - w) / 0.5, 2.0));
    float trail = step(fromFront, w) * 0.45 * exp(-(w - fromFront) * 0.5);
    float surge = uSurge * mix(0.7, surgeHead + trail, uMotion);
    vec3 col = uGold * (uBase * (1.0 + wave * 1.3) * dash + 0.05 * (1.0 + wave));
    col += mix(uGold, uSurgeCol, 0.8) * surge * (dash * 1.7 + 0.15);
    // Calmer where the ring sweeps close past the camera.
#ifdef USE_FOG
    col *= 0.45 + 0.55 * smoothstep(12.0, 26.0, vFogDepth);
#endif
    col *= across * (1.0 - envFog());
    gl_FragColor = vec4(col, 1.0);
    ${OUTPUT_FRAG}
}
`;

/** One orbital ring: a gunmetal band with gold edges, clamps and a channel of golden dashes. */
class Ring {
    readonly tilt = new THREE.Group();
    readonly spin = new THREE.Group();
    readonly uniforms: Record<string, THREE.IUniform>;

    constructor(
        ctx: EnvContext,
        readonly o: RingOptions,
        centre: THREE.Vector2,
        body: THREE.Material,
        gold: THREE.Material,
        shared: { surge: THREE.IUniform; surgeAge: THREE.IUniform; surgeColor: THREE.IUniform; base: THREE.IUniform }
    ) {
        const R = o.radius;
        const W = o.width / 2;
        const H = o.height / 2;
        const ch = Math.min(W, H) * 0.28;
        const cw = o.width * 0.44;
        const cd = o.height * 0.3;
        const profile: ProfilePoint[] = [
            { r: R - W + ch, y: -H, m: 0 },
            { r: R + W - ch, y: -H, m: 0 },
            { r: R + W, y: -H + ch, m: 0 },
            { r: R + W, y: H - ch, m: 1 },
            { r: R + W - ch, y: H, m: 0 },
            { r: R + cw / 2, y: H, m: 0 },
            { r: R + cw / 2, y: H - cd, m: 0 },
            { r: R - cw / 2, y: H - cd, m: 0 },
            { r: R - cw / 2, y: H, m: 0 },
            { r: R - W + ch, y: H, m: 1 },
            { r: R - W, y: H - ch, m: 0 },
            { r: R - W, y: -H + ch, m: 0 },
        ];
        const band = new THREE.Mesh(ctx.track(revolve(profile, o.segments, true, Math.round(R * 2))), [body, gold]);

        this.uniforms = {
            uDashes: { value: o.dashes },
            uRot: { value: 0 },
            uTime: ctx.time,
            uMotion: ctx.motion,
            uPhase: { value: o.phase },
            uBase: shared.base,
            uSurge: shared.surge,
            uSurgeAge: shared.surgeAge,
            uGold: { value: new THREE.Color('#ffb54d') },
            uSurgeCol: shared.surgeColor,
        };
        const strip = revolve(
            [
                { r: R + cw / 2 - 0.01, y: H - cd + 0.004 },
                { r: R - cw / 2 + 0.01, y: H - cd + 0.004 },
            ],
            o.segments,
            false
        );
        const dashes = new THREE.Mesh(
            ctx.track(strip),
            ctx.track(
                envShader({
                    uniforms: this.uniforms,
                    vertexShader: DASH_VERT,
                    fragmentShader: DASH_FRAG,
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                })
            )
        );
        dashes.renderOrder = -10;

        const block = bevelSlab(chamferRect(-W - 0.08, W + 0.08, -0.32, 0.32, 0.1), H + 0.06, o.height + 0.12, 0.03, 0.03, true);
        const nodes = new THREE.InstancedMesh(ctx.track(block), [body, body], o.nodes);
        const m = new THREE.Matrix4();
        for (let i = 0; i < o.nodes; i++) {
            const phi = (i / o.nodes) * Math.PI * 2 + 0.3;
            m.makeRotationY(-phi).setPosition(R * Math.cos(phi), 0, R * Math.sin(phi));
            nodes.setMatrixAt(i, m);
        }
        nodes.computeBoundingSphere();

        this.spin.add(band, dashes, nodes);
        this.tilt.add(this.spin);
        this.tilt.position.set(centre.x, o.y, centre.y + o.z);
        this.tilt.rotation.set(o.tilt[0], 0, o.tilt[1]);
    }

    tick(dt: number): void {
        this.spin.rotation.y += this.o.speed * dt;
        this.uniforms['uRot'].value = this.spin.rotation.y;
    }
}

/** Layer 4: two great orbital rings around the platform, turning slowly in opposite directions. */
export class OrbitalRings {
    readonly group = new THREE.Group();
    readonly surge = { value: 0 };
    readonly surgeAge = { value: 99 };
    readonly surgeColor = { value: new THREE.Color('#ffb54d') };
    /** Base brightness of the dashes. */
    readonly base = { value: 0.7 };
    private readonly rings: Ring[];

    constructor(ctx: EnvContext, options: RingOptions[], centre: THREE.Vector2, metal: THREE.ColorRepresentation = '#1d1d24') {
        // Satin-brushed: dull enough that the key light never glints hard enough to bloom.
        const satin = ctx.track(brushedTexture(ctx.field, 256, [0.5, 0.72]));
        const body = ctx.track(
            new THREE.MeshStandardMaterial({ color: metal, metalness: 0.8, roughness: 1, roughnessMap: satin, envMapIntensity: 1 })
        );
        const gold = ctx.track(
            new THREE.MeshStandardMaterial({
                color: '#a8834a',
                metalness: 1,
                roughness: 1,
                roughnessMap: satin,
                emissive: '#6a4618',
                emissiveIntensity: 0.22,
                envMapIntensity: 1,
            })
        );
        const shared = { surge: this.surge, surgeAge: this.surgeAge, surgeColor: this.surgeColor, base: this.base };
        this.rings = options.map(o => new Ring(ctx, o, centre, body, gold, shared));
        for (const r of this.rings) this.group.add(r.tilt);
    }

    tick(dt: number, still: boolean): void {
        if (!still) for (const r of this.rings) r.tick(dt);
    }
}
