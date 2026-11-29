import * as THREE from 'three';
import { WATER_GLSL, WATER_OUTPUT, WaterUniforms } from './abyss-water';
import { EnvContext } from './environment-shared';

/*
 * The life in the water, all moved in the vertex shaders from the shared
 * clock (which stops while motion is reduced): fish in schools, a manta, a
 * whale far below, jellyfish, bubbles and drifting specks. Everything is
 * seen from above, so the fish and rays are shaped as they look from above.
 */

/** A flat outline in (forward x, side z), mirrored across x, as geometry lying in the xz plane. */
function topDown(half: [number, number][]): THREE.BufferGeometry {
    const pts = [...half.map(([x, z]) => new THREE.Vector2(x, z)), ...half
        .slice(1, -1)
        .reverse()
        .map(([x, z]) => new THREE.Vector2(x, -z))];
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
    // Shape y becomes −z; a top-down silhouette lies flat, facing up.
    geo.rotateX(-Math.PI / 2);
    return geo;
}

export interface School {
    centre: THREE.Vector2;
    radius: number;
    y: number;
    count: number;
    /** Radians per second around the centre (negative: the other way). */
    speed: number;
    size: number;
}

/**
 * Schools of small silver fish, each circling its school's centre with its
 * own offset and wobble, tails beating.
 */
export class FishSchools {
    readonly mesh: THREE.InstancedMesh;
    private readonly total: number;

    constructor(ctx: EnvContext, water: WaterUniforms, schools: School[], random: () => number) {
        const geometry = ctx.track(
            topDown([
                [0.62, 0],
                [0.42, 0.11],
                [0.1, 0.15],
                [-0.28, 0.07],
                [-0.42, 0.03],
                [-0.62, 0.19],
                [-0.52, 0],
            ])
        );
        this.total = schools.reduce((n, s) => n + s.count, 0);
        const school = new Float32Array(this.total * 4);
        const fish = new Float32Array(this.total * 4);
        let i = 0;
        for (const s of schools) {
            for (let k = 0; k < s.count; k++, i++) {
                school.set([s.centre.x, s.centre.y, s.radius, s.y], i * 4);
                // Fish bunch along the circle: a phase spread of about a third of a turn.
                fish.set([random() * 2.2, s.speed * (0.92 + random() * 0.16), (random() - 0.5) * s.radius * 0.35, (random() - 0.5) * 3.2], i * 4);
            }
        }
        geometry.setAttribute('aSchool', new THREE.InstancedBufferAttribute(school, 4));
        geometry.setAttribute('aFish', new THREE.InstancedBufferAttribute(fish, 4));
        const sizes = new Float32Array(this.total);
        i = 0;
        for (const s of schools) for (let k = 0; k < s.count; k++, i++) sizes[i] = s.size * (0.75 + random() * 0.5);
        geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(sizes, 1));
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: { ...water, uBack: { value: new THREE.Color('#7fb4c6') } },
                vertexShader: /* glsl */ `
                    attribute vec4 aSchool;
                    attribute vec4 aFish;
                    attribute float aSize;
                    uniform float uTime;
                    varying vec3 vWorld;
                    varying float vGlint;
                    void main() {
                        float ang = aFish.x + uTime * aFish.y;
                        float r = aSchool.z + aFish.z + sin(uTime * 0.31 + aFish.x * 5.0) * 1.4;
                        vec3 c = vec3(aSchool.x + cos(ang) * r, aSchool.w + aFish.w + sin(uTime * 0.5 + aFish.x * 3.0) * 0.7, aSchool.y + sin(ang) * r);
                        vec3 fwd = normalize(vec3(-sin(ang), 0.0, cos(ang)) * sign(aFish.y));
                        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
                        vec3 p = position;
                        // The tail beats; the head barely moves.
                        float beat = sin(uTime * 11.0 + aFish.x * 23.0);
                        p.z += beat * 0.16 * smoothstep(0.1, -0.6, p.x);
                        vec3 w = c + (fwd * p.x + side * -p.z) * aSize;
                        vWorld = w;
                        vGlint = 0.5 + 0.5 * sin(ang * 3.0 + aFish.x * 7.0 + beat * 0.6);
                        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
                    }
                `,
                fragmentShader: /* glsl */ `
                    ${WATER_GLSL}
                    uniform vec3 uBack;
                    varying vec3 vWorld;
                    varying float vGlint;
                    void main() {
                        vec3 toFrag = vWorld - cameraPosition;
                        float dist = length(toFrag);
                        vec3 base = uBack * (0.55 + 0.6 * vGlint * vGlint);
                        vec3 col = mix(base, waterColor(toFrag / dist), waterFog(dist));
                        gl_FragColor = vec4(col, 1.0);
                        ${WATER_OUTPUT}
                    }
                `,
                side: THREE.DoubleSide,
                fog: false,
            })
        );
        this.mesh = new THREE.InstancedMesh(geometry, material, this.total);
        this.mesh.frustumCulled = false;
    }

    /** Fewer fish on slower devices. */
    setQuality(level: number): void {
        this.mesh.count = Math.round(this.total * (level >= 2 ? 1 : level === 1 ? 0.6 : 0.35));
    }
}

/** A swimmer seen from above: one silhouette that follows a slow loop and bends as it swims. */
abstract class Swimmer {
    readonly mesh: THREE.Mesh;
    protected readonly uniforms: Record<string, THREE.IUniform>;

    constructor(
        ctx: EnvContext,
        water: WaterUniforms,
        geometry: THREE.BufferGeometry,
        color: string,
        bend: string,
        protected readonly path: { centre: THREE.Vector3; rx: number; rz: number; speed: number; phase: number; bob: number }
    ) {
        this.uniforms = { ...water, uColor: { value: new THREE.Color(color) } };
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: this.uniforms,
                vertexShader: /* glsl */ `
                    uniform float uTime;
                    varying vec3 vWorld;
                    varying float vEdge;
                    void main() {
                        vec3 p = position;
                        ${bend}
                        vec4 w = modelMatrix * vec4(p, 1.0);
                        vWorld = w.xyz;
                        gl_Position = projectionMatrix * viewMatrix * w;
                    }
                `,
                fragmentShader: /* glsl */ `
                    ${WATER_GLSL}
                    uniform vec3 uColor;
                    varying vec3 vWorld;
                    varying float vEdge;
                    void main() {
                        vec3 toFrag = vWorld - cameraPosition;
                        float dist = length(toFrag);
                        vec3 base = uColor * (0.7 + 0.6 * vEdge);
                        vec3 col = mix(base, waterColor(toFrag / dist), waterFog(dist));
                        gl_FragColor = vec4(col, 1.0);
                        ${WATER_OUTPUT}
                    }
                `,
                side: THREE.DoubleSide,
                fog: false,
            })
        );
        this.mesh = new THREE.Mesh(ctx.track(geometry), material);
        this.mesh.frustumCulled = false;
    }

    /** Places it on its loop at time `t`, nose along the path. */
    tick(t: number): void {
        const p = this.path;
        const a = p.phase + t * p.speed;
        const x = p.centre.x + Math.cos(a) * p.rx;
        const z = p.centre.z + Math.sin(a) * p.rz;
        const dx = -Math.sin(a) * p.rx * Math.sign(p.speed);
        const dz = Math.cos(a) * p.rz * Math.sign(p.speed);
        this.mesh.position.set(x, p.centre.y + Math.sin(t * 0.21 + p.phase) * p.bob, z);
        this.mesh.rotation.set(0, -Math.atan2(dz, dx), Math.sin(t * 0.35 + p.phase) * 0.06);
    }
}

/** A manta ray gliding beneath the glass, its wings rising and falling. */
export class Manta extends Swimmer {
    constructor(ctx: EnvContext, water: WaterUniforms, path: Swimmer['path']) {
        const geometry = topDown([
            [2.3, 0],
            [2.5, 0.55],
            [1.9, 0.75],
            [1.2, 1.6],
            [0.3, 3.4],
            [-0.15, 4.5],
            [-0.6, 3.2],
            [-1.2, 1.4],
            [-1.6, 0.5],
            [-6.2, 0.06],
            [-6.3, 0],
        ]);
        super(
            ctx,
            water,
            geometry,
            '#0c2633',
            /* glsl */ `
                float span = abs(p.z);
                p.y += sin(uTime * 1.4 - span * 0.45) * pow(span / 4.5, 1.6) * 1.1;
                p.z *= 1.0 - 0.06 * sin(uTime * 1.4);
                vEdge = smoothstep(2.5, 4.5, span);
            `,
            path
        );
    }
}

/** A whale far below, its body swaying and its flukes beating slowly. */
export class Whale extends Swimmer {
    constructor(ctx: EnvContext, water: WaterUniforms, path: Swimmer['path']) {
        const geometry = topDown([
            [15, 0],
            [14, 1.6],
            [11, 3.0],
            [5, 3.6],
            [3.2, 3.7],
            [1.8, 9.5],
            [0.6, 9.2],
            [0.6, 3.5],
            [-6, 2.6],
            [-12, 1.1],
            [-14.5, 0.8],
            [-16.5, 5.6],
            [-18.2, 5.2],
            [-16.6, 0],
        ]);
        super(
            ctx,
            water,
            geometry,
            '#16394a',
            /* glsl */ `
                float back = smoothstep(4.0, -16.0, p.x);
                p.z += sin(uTime * 0.6 - p.x * 0.18) * back * 1.6;
                p.y += sin(uTime * 0.6 - p.x * 0.18 + 1.2) * back * back * 2.0;
                vEdge = smoothstep(2.0, 9.0, abs(p.z));
            `,
            path
        );
    }
}

export interface JellySpec {
    centre: THREE.Vector3;
    size: number;
    color: THREE.ColorRepresentation;
    /** How far it bobs from its centre (x, y, z). */
    drift: THREE.Vector3;
}

/**
 * Jellyfish: glowing bells that pulse, trailing tentacles that sway. All of
 * them in two draw calls; each moves on its own phase.
 */
export class Jellies {
    readonly group = new THREE.Group();

    constructor(ctx: EnvContext, water: WaterUniforms, specs: JellySpec[], random: () => number) {
        const bell = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
        const bp: number[] = [];
        const bn: number[] = [];
        const bc: number[] = [];
        const bj: number[] = [];
        const lp: number[] = [];
        const lc: number[] = [];
        const lj: number[] = [];
        const lt: number[] = [];
        const index = bell.getIndex()!;
        const pos = bell.getAttribute('position');
        const nrm = bell.getAttribute('normal');
        for (const s of specs) {
            const color = new THREE.Color(s.color);
            const phase = random() * 100;
            const jelly = [s.centre.x, s.centre.y, s.centre.z, s.size, phase, s.drift.x, s.drift.y, s.drift.z];
            for (let i = 0; i < index.count; i++) {
                const v = index.getX(i);
                bp.push(pos.getX(v), pos.getY(v), pos.getZ(v));
                bn.push(nrm.getX(v), nrm.getY(v), nrm.getZ(v));
                bc.push(color.r, color.g, color.b);
                bj.push(...jelly);
            }
            // Tentacles: lines hanging from the rim, each in short segments.
            const strands = 9;
            const segs = 10;
            for (let k = 0; k < strands; k++) {
                const a = (k / strands) * Math.PI * 2 + random() * 0.3;
                const r = 0.75 * (k % 3 === 0 ? 0.35 : 1);
                const len = 2.4 + random() * 1.8;
                for (let g = 0; g < segs; g++) {
                    for (const t of [g / segs, (g + 1) / segs]) {
                        lp.push(Math.cos(a) * r, -0.05, Math.sin(a) * r);
                        lc.push(color.r, color.g, color.b);
                        lj.push(...jelly);
                        lt.push(t, len, a);
                    }
                }
            }
        }
        bell.dispose();
        const bells = ctx.track(new THREE.BufferGeometry());
        bells.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
        bells.setAttribute('normal', new THREE.Float32BufferAttribute(bn, 3));
        bells.setAttribute('aColor', new THREE.Float32BufferAttribute(bc, 3));
        bells.setAttribute('aJellyA', new THREE.Float32BufferAttribute(bj.filter((_, i) => i % 8 < 4), 4));
        bells.setAttribute('aJellyB', new THREE.Float32BufferAttribute(bj.filter((_, i) => i % 8 >= 4), 4));
        const lines = ctx.track(new THREE.BufferGeometry());
        lines.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
        lines.setAttribute('aColor', new THREE.Float32BufferAttribute(lc, 3));
        lines.setAttribute('aJellyA', new THREE.Float32BufferAttribute(lj.filter((_, i) => i % 8 < 4), 4));
        lines.setAttribute('aJellyB', new THREE.Float32BufferAttribute(lj.filter((_, i) => i % 8 >= 4), 4));
        lines.setAttribute('aStrand', new THREE.Float32BufferAttribute(lt, 3));

        // Where a jelly is now and how far its bell has drawn in (0 open … 1 drawn in).
        const motion = /* glsl */ `
            ${WATER_GLSL}
            attribute vec4 aJellyA;
            attribute vec4 aJellyB;
            vec3 jellyCentre(out float pulse) {
                float t = uTime + aJellyB.x;
                pulse = pow(0.5 + 0.5 * sin(t * 2.1), 2.0);
                vec3 drift = vec3(sin(t * 0.13), sin(t * 0.21 + 1.3), cos(t * 0.11)) * aJellyB.yzw;
                // Each pulse lifts it a little.
                drift.y += sin(t * 2.1 - 1.2) * 0.06 * aJellyA.w;
                return aJellyA.xyz + drift;
            }
        `;
        const bellMat = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: water,
                vertexShader: /* glsl */ `
                    ${motion}
                    attribute vec3 aColor;
                    varying vec3 vWorld;
                    varying vec3 vNormal;
                    varying vec3 vColor;
                    varying float vY;
                    void main() {
                        float pulse;
                        vec3 c = jellyCentre(pulse);
                        vec3 p = position;
                        float rim = 1.0 - p.y;
                        p.xz *= 1.0 - 0.2 * pulse * rim;
                        p.y *= 0.8 + 0.15 * pulse;
                        vec3 w = c + p * aJellyA.w;
                        vWorld = w;
                        vNormal = normal;
                        vColor = aColor;
                        vY = position.y;
                        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
                    }
                `,
                fragmentShader: /* glsl */ `
                    ${WATER_GLSL}
                    varying vec3 vWorld;
                    varying vec3 vNormal;
                    varying vec3 vColor;
                    varying float vY;
                    void main() {
                        vec3 toCam = cameraPosition - vWorld;
                        float dist = length(toCam);
                        float fres = pow(1.0 - abs(dot(normalize(vNormal), toCam / dist)), 2.0);
                        float rimBand = smoothstep(0.25, 0.05, vY);
                        float core = smoothstep(0.55, 1.0, vY);
                        float glow = 0.12 + fres * 0.9 + rimBand * 0.6 + core * 0.5;
                        gl_FragColor = vec4(vColor * glow * waterReach(dist) * (0.8 + 0.4 * uGlow), 1.0);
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
        const lineMat = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: water,
                vertexShader: /* glsl */ `
                    ${motion}
                    attribute vec3 aColor;
                    attribute vec3 aStrand;
                    varying vec3 vColor;
                    varying float vFade;
                    void main() {
                        float pulse;
                        vec3 c = jellyCentre(pulse);
                        float t = aStrand.x;
                        vec3 p = position;
                        p.xz *= 1.0 - 0.2 * pulse;
                        float tt = uTime + aJellyB.x;
                        p.y -= t * aStrand.y;
                        p.x += sin(tt * 1.3 - t * 4.0 + aStrand.z * 3.0) * 0.3 * t;
                        p.z += cos(tt * 1.1 - t * 3.5 + aStrand.z * 2.0) * 0.3 * t;
                        vec3 w = c + p * aJellyA.w;
                        vColor = aColor;
                        vFade = (1.0 - t) * waterReach(distance(cameraPosition, w));
                        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
                    }
                `,
                fragmentShader: /* glsl */ `
                    varying vec3 vColor;
                    varying float vFade;
                    void main() {
                        gl_FragColor = vec4(vColor * vFade * 0.75, 1.0);
                        ${WATER_OUTPUT}
                    }
                `,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                fog: false,
            })
        );
        const bellMesh = new THREE.Mesh(bells, bellMat);
        const lineMesh = new THREE.LineSegments(lines, lineMat);
        for (const m of [bellMesh, lineMesh]) {
            m.frustumCulled = false;
            m.renderOrder = 9;
        }
        this.group.add(lineMesh, bellMesh);
    }
}

export interface BubbleColumn {
    x: number;
    z: number;
    /** From where they rise to where they vanish. */
    y0: number;
    y1: number;
    /** How far they wander from the column. */
    spread: number;
    count: number;
    size: number;
}

/** Bubbles rising in columns, wobbling, drawn as small bright rings. */
export class Bubbles {
    readonly points: THREE.Points;
    private readonly total: number;

    constructor(ctx: EnvContext, water: WaterUniforms, columns: BubbleColumn[], random: () => number, scale: number) {
        const pos: number[] = [];
        const seed: number[] = [];
        const range: number[] = [];
        for (const c of columns) {
            for (let i = 0; i < c.count; i++) {
                pos.push(c.x + (random() - 0.5) * c.spread, c.y0, c.z + (random() - 0.5) * c.spread);
                seed.push(random() * 100, 0.6 + random() * 0.9, c.size * (0.5 + random()));
                range.push(c.y0, c.y1);
            }
        }
        // At the lowest quality only the first half draw: the tanks' columns come first.
        this.total = pos.length / 3;
        const geometry = ctx.track(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 3));
        geometry.setAttribute('aRange', new THREE.Float32BufferAttribute(range, 2));
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: { ...water, uScale: { value: scale } },
                vertexShader: /* glsl */ `
                    ${WATER_GLSL}
                    attribute vec3 aSeed;
                    attribute vec2 aRange;
                    uniform float uScale;
                    varying float vAlpha;
                    void main() {
                        float h = aRange.y - aRange.x;
                        float y = mod(aSeed.x * 7.0 + uTime * aSeed.y * 1.2, h);
                        vec3 p = position;
                        p.y = aRange.x + y;
                        p.x += sin(uTime * 3.0 + aSeed.x) * 0.06 * (1.0 + y * 0.2);
                        p.z += cos(uTime * 2.6 + aSeed.x * 1.7) * 0.06 * (1.0 + y * 0.2);
                        vec4 mv = viewMatrix * vec4(p, 1.0);
                        float dist = -mv.z;
                        gl_PointSize = aSeed.z * uScale / dist;
                        vAlpha = smoothstep(0.0, 0.08, y / h) * smoothstep(1.0, 0.85, y / h) * waterReach(dist);
                        gl_Position = projectionMatrix * mv;
                    }
                `,
                fragmentShader: /* glsl */ `
                    uniform vec3 uSurface;
                    varying float vAlpha;
                    void main() {
                        float r = length(gl_PointCoord - 0.5) * 2.0;
                        float ring = smoothstep(1.0, 0.8, r) * (0.35 + 0.65 * smoothstep(0.5, 0.85, r));
                        float hi = smoothstep(0.25, 0.0, length(gl_PointCoord - vec2(0.35, 0.3)));
                        gl_FragColor = vec4(uSurface * (ring + hi) * vAlpha * 0.9, 1.0);
                        ${WATER_OUTPUT}
                    }
                `,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                fog: false,
            })
        );
        this.points = new THREE.Points(geometry, material);
        this.points.frustumCulled = false;
        this.points.renderOrder = 9;
    }

    setQuality(level: number): void {
        this.points.geometry.setDrawRange(0, Math.round(this.total * (level >= 1 ? 1 : 0.5)));
    }
}

/** Specks drifting in the water below: the abyss's marine snow, catching the light. */
export class Plankton {
    readonly points: THREE.Points;
    private readonly total: number;

    constructor(ctx: EnvContext, water: WaterUniforms, count: number, centre: THREE.Vector2, random: () => number, scale: number) {
        const pos: number[] = [];
        const seed: number[] = [];
        for (let i = 0; i < count; i++) {
            const a = random() * Math.PI * 2;
            const r = 9 + Math.pow(random(), 0.8) * 70;
            pos.push(centre.x + Math.cos(a) * r, -2.5 - random() * 55, centre.y + Math.sin(a) * r);
            seed.push(random() * 100, 0.4 + random() * 1.2);
        }
        this.total = count;
        const geometry = ctx.track(new THREE.BufferGeometry());
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 2));
        const material = ctx.track(
            new THREE.ShaderMaterial({
                uniforms: { ...water, uScale: { value: scale } },
                vertexShader: /* glsl */ `
                    ${WATER_GLSL}
                    attribute vec2 aSeed;
                    uniform float uScale;
                    varying float vAlpha;
                    void main() {
                        vec3 p = position;
                        float t = uTime * 0.25 + aSeed.x;
                        p += vec3(sin(t * 0.7), sin(t * 0.5) * 0.6 - 0.15 * mod(uTime * 0.05 + aSeed.x, 1.0), cos(t * 0.6)) * 1.4;
                        vec4 mv = viewMatrix * vec4(p, 1.0);
                        float dist = -mv.z;
                        gl_PointSize = aSeed.y * uScale / dist;
                        vAlpha = (0.5 + 0.5 * sin(uTime * 1.7 + aSeed.x * 13.0)) * waterReach(dist);
                        gl_Position = projectionMatrix * mv;
                    }
                `,
                fragmentShader: /* glsl */ `
                    uniform vec3 uSurface;
                    varying float vAlpha;
                    void main() {
                        float d = length(gl_PointCoord - 0.5) * 2.0;
                        float a = smoothstep(1.0, 0.0, d);
                        gl_FragColor = vec4(uSurface * a * a * vAlpha * 0.8, 1.0);
                        ${WATER_OUTPUT}
                    }
                `,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                fog: false,
            })
        );
        this.points = new THREE.Points(geometry, material);
        this.points.frustumCulled = false;
        this.points.renderOrder = 3;
    }

    setQuality(level: number): void {
        this.points.geometry.setDrawRange(0, Math.round(this.total * (level >= 2 ? 1 : level === 1 ? 0.6 : 0.3)));
    }
}
