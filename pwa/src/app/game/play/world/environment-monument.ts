import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chamferRect, loftPrism, Poly } from './environment-geometry';
import { softGlowTexture } from './environment-noise';
import { EnvContext, envShader, FOG_PARS_FRAG, OUTPUT_FRAG } from './environment-shared';

export interface MonumentOptions {
    /** Where it stands: behind Dark's side (−z), centred on the board. */
    x: number;
    z: number;
    /** Height of the prongs' tips, where the beam leaves the tower. */
    tip: number;
    /** Size of the tower (1 = prongs about 5 units across at the base). */
    scale: number;
    /** How far the tower reaches down from its tip (it vanishes into the clouds), before scaling. */
    depth: number;
    /** Where the beam fades out above. */
    beamTop: number;
    beam: THREE.ColorRepresentation;
    beamCore: THREE.ColorRepresentation;
    halo: THREE.ColorRepresentation;
    /** Size of the warm halo behind the tower (width, height). */
    haloSize: [number, number];
    /** Whether the obsidian tower stands under the beam (the Sanctum's beam rises from a mountain instead). */
    tower?: boolean;
    /** Scales the glow where the beam leaves the tower and the halo behind it (1 as tuned; less where it would glare). */
    glow?: number;
}

export const MONUMENT_DEFAULTS: MonumentOptions = {
    x: 0.7,
    z: -36,
    tip: -28.5,
    scale: 1.35,
    depth: 50,
    beamTop: 70,
    beam: '#ffb24a',
    beamCore: '#fff1d0',
    halo: '#ffb556',
    haloSize: [20, 30],
};

const BEAM_VERT = /* glsl */ `
#include <fog_pars_vertex>
uniform vec3 uBase;
uniform float uLength;
uniform float uWidth;
varying vec2 vUv;
varying float vY;
void main() {
    vec3 toCam = cameraPosition - uBase;
    vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x));
    vec3 p = uBase + right * position.x * uWidth + vec3(0.0, position.y * uLength, 0.0);
    vUv = vec2(position.x * 2.0, position.y);
    vY = p.y;
    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
}
`;

const BEAM_FRAG = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime;
uniform float uIntensity;
uniform float uTip;
uniform vec3 uColor;
uniform vec3 uCore;
varying vec2 vUv;
varying float vY;
${FOG_PARS_FRAG}
void main() {
    float x = vUv.x;
    float core = exp(-x * x * 110.0);
    float glow = exp(-x * x * 7.0);
    // Energy rising through the beam.
    float f1 = texture2D(uNoise, vec2(x * 0.06 + 0.5, vY * 0.022 - uTime * 0.045)).r;
    float f2 = texture2D(uNoise, vec2(x * 0.12 + 0.2, vY * 0.055 - uTime * 0.1)).g;
    float energy = 0.72 + 0.6 * smoothstep(0.38, 0.85, f1 * 0.6 + f2 * 0.4);
    float above = vY - uTip;
    float profile = above > 0.0
        ? (0.22 + 0.78 * exp(-above / 34.0)) * (1.0 - smoothstep(0.82, 1.0, vUv.y))
        : (0.5 + 0.5 * exp(above / 5.0)) * smoothstep(0.0, 0.35, vUv.y);
    vec3 col = mix(uColor, uCore, core) * (core * 2.4 + glow * 0.32) * energy * profile * uIntensity;
    col *= 1.0 - 0.55 * envFog();
    gl_FragColor = vec4(col, 1.0);
    ${OUTPUT_FRAG}
}
`;

/**
 * Layer 3: the energy monument. A tall obsidian tower of two prongs behind
 * Dark's side, a golden beam rising up its channel into the void, and a soft
 * warm halo behind it: the only warm light in the background.
 */
export class Monument {
    readonly group = new THREE.Group();
    readonly beamUniforms: Record<string, THREE.IUniform>;
    /** Where the beam leaves the tower, in world space. */
    readonly tipPosition: THREE.Vector3;
    private readonly emitter: THREE.Sprite;
    private readonly halo: THREE.Sprite;
    private readonly crown: THREE.Mesh;
    private readonly beamColor: THREE.Color;
    private readonly haloColor: THREE.Color;
    private readonly tmp = new THREE.Color();
    private readonly baseHaloScale: [number, number];
    private readonly glow: number;

    constructor(ctx: EnvContext, o: MonumentOptions) {
        this.tipPosition = new THREE.Vector3(o.x, o.tip, o.z);
        this.beamColor = new THREE.Color(o.beam);
        this.haloColor = new THREE.Color(o.halo);
        this.baseHaloScale = o.haloSize;
        this.glow = o.glow ?? 1;
        const tower = new THREE.Group();
        tower.visible = o.tower !== false;
        tower.position.copy(this.tipPosition);
        tower.scale.setScalar(o.scale);
        const k = o.scale;
        const bottom = -o.depth;
        // The tower's stone and its seams are each merged into one mesh.
        const stone: THREE.BufferGeometry[] = [];
        const prism = (top: Poly, yTop: number, base: Poly, yBase: number) => {
            const geo = loftPrism(top, yTop, base, yBase);
            geo.clearGroups();
            stone.push(geo);
        };
        // Two prongs with angled tops; the beam runs up the channel between them.
        const prong = (side: number, tipY: number) => {
            const inner = 0.34 * side;
            const topOuter = 1.05 * side;
            const baseOuter = 2.5 * side;
            const top = chamferRect(Math.min(inner, topOuter), Math.max(inner, topOuter), -0.7, 0.7, 0.18);
            const base = chamferRect(Math.min(inner, baseOuter), Math.max(inner, baseOuter), -1.9, 1.9, 0.5);
            prism(top, tipY, base, bottom);
            // The pointed cap: a wedge from the prong's top up to its tip on the inner edge.
            const capTop = chamferRect(Math.min(inner, inner + 0.24 * side), Math.max(inner, inner + 0.24 * side), -0.16, 0.16, 0.04);
            prism(capTop, tipY + 2.4, top, tipY);
        };
        prong(-1, 0);
        prong(1, -1.3);
        // Golden seams along the channel's lips, lit by the beam.
        const seams = [
            [-1, -24, 1.6],
            [1, -22, 0.4],
        ].map(([side, from, to]) => new THREE.BoxGeometry(0.06, to - from, 0.06).translate(0.37 * side, (from + to) / 2, 0.72).toNonIndexed());
        const seamMat = ctx.track(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb24a').multiplyScalar(0.85) }));
        tower.add(new THREE.Mesh(ctx.track(mergeGeometries(seams, false)), seamMat));
        // The back wall of the channel.
        prism(chamferRect(-0.4, 0.4, -0.75, -0.15, 0.1), -3.5, chamferRect(-0.5, 0.5, -1.9, -0.3, 0.12), bottom);
        // Buttresses: lower slabs on each side.
        for (const side of [-1, 1]) {
            const x0 = 2.7 * side;
            const x1 = 4.3 * side;
            const top = chamferRect(Math.min(x0, x1), Math.max(x0, x1), -0.5, 0.5, 0.14);
            const base = chamferRect(Math.min(x0, x1 * 1.25), Math.max(x0, x1 * 1.25), -1.4, 1.4, 0.35);
            prism(top, side < 0 ? -8.5 : -10.5, base, bottom);
        }
        tower.add(new THREE.Mesh(ctx.track(mergeGeometries(stone, false)), ctx.obsidian));
        for (const g of [...stone, ...seams]) g.dispose();
        this.group.add(tower);

        // A small gold ring floating round the beam above the tower.
        const crownMat = ctx.track(
            new THREE.MeshStandardMaterial({ color: '#c09450', metalness: 1, roughness: 0.35, emissive: '#8a5a1c', emissiveIntensity: 0.35 })
        );
        this.crown = new THREE.Mesh(ctx.track(new THREE.TorusGeometry(1.25, 0.08, 6, 64)), crownMat);
        this.crown.position.set(o.x, o.tip + 4.5 * k, o.z);
        this.crown.scale.setScalar(k);
        this.crown.rotation.set(Math.PI / 2 + 0.25, 0, 0.12);
        this.group.add(this.crown);

        // The beam: a camera-facing ribbon from deep in the clouds up into the void.
        const beamGeo = ctx.track(new THREE.PlaneGeometry(1, 1, 1, 32));
        beamGeo.translate(0, 0.5, 0);
        this.beamUniforms = {
            uBase: { value: new THREE.Vector3(o.x, o.tip + bottom * k, o.z + 0.35 * k) },
            uLength: { value: o.beamTop - (o.tip + bottom * k) },
            uWidth: { value: 1.6 },
            uTip: { value: o.tip },
            uNoise: { value: ctx.noise },
            uTime: ctx.time,
            uIntensity: { value: 1 },
            uColor: { value: this.beamColor.clone() },
            uCore: { value: new THREE.Color(o.beamCore) },
        };
        const beam = new THREE.Mesh(
            beamGeo,
            ctx.track(
                envShader({
                    uniforms: this.beamUniforms,
                    vertexShader: BEAM_VERT,
                    fragmentShader: BEAM_FRAG,
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                })
            )
        );
        beam.frustumCulled = false;
        beam.renderOrder = -30;
        this.group.add(beam);

        const glow = ctx.track(softGlowTexture(128, 1, 2.4));
        this.emitter = new THREE.Sprite(
            ctx.track(
                new THREE.SpriteMaterial({
                    map: glow,
                    color: this.beamColor.clone(),
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                    fog: false,
                })
            )
        );
        this.emitter.position.set(o.x, o.tip + 0.6 * k, o.z + 0.6 * k);
        this.emitter.scale.set(4.5, 6, 1);
        this.emitter.renderOrder = -29;

        const haloTex = ctx.track(softGlowTexture(256, 0.82, 1.7));
        this.halo = new THREE.Sprite(
            ctx.track(
                new THREE.SpriteMaterial({
                    map: haloTex,
                    color: this.haloColor.clone(),
                    transparent: true,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                    fog: false,
                })
            )
        );
        this.halo.position.set(o.x, o.tip - 3 * k, o.z - 8);
        this.halo.scale.set(o.haloSize[0], o.haloSize[1], 1);
        this.halo.renderOrder = -40;
        this.group.add(this.emitter, this.halo);
        this.apply(0, 0, null, 0);
    }

    /**
     * `progress` 0…1 brightens everything; `flare` 0…1 is a surge arriving,
     * tinted by `surgeColor`. `t` is ambient time.
     */
    apply(progress: number, flare: number, surgeColor: THREE.Color | null, t: number): void {
        const breathe = 1 + Math.sin(t * 0.6) * 0.04;
        const u = this.beamUniforms;
        u['uIntensity'].value = (0.72 + 0.8 * progress + flare * 1.1) * breathe;
        u['uWidth'].value = 1.5 + 0.8 * progress + flare * 0.8;
        const tint = surgeColor ? Math.min(0.55, flare * 0.6) : 0;
        const beam = u['uColor'].value as THREE.Color;
        beam.copy(this.beamColor);
        if (surgeColor) beam.lerp(surgeColor, tint);
        const em = this.emitter.material.color;
        em.copy(beam).multiplyScalar((0.4 + 0.5 * progress + flare * 0.9) * breathe * this.glow);
        const halo = this.halo.material.color;
        this.tmp.copy(this.haloColor);
        if (surgeColor) this.tmp.lerp(surgeColor, tint * 0.6);
        halo.copy(this.tmp).multiplyScalar((0.085 + 0.2 * progress + flare * 0.22) * this.glow);
        const grow = 1 + progress * 0.18 + flare * 0.1;
        this.halo.scale.set(this.baseHaloScale[0] * grow, this.baseHaloScale[1] * grow, 1);
    }

    tick(dt: number): void {
        this.crown.rotation.z += dt * 0.05;
    }
}
