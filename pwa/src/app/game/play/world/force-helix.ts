import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { baseStoneMaterial, goldMaterial, stepMaterial, stoneMaterial } from './board-kit';
import { rectLoop, ribbonGeometry, ribbonMaterial } from './territory-outline';

/*
 * The Force track's helix style: a double helix pinched into an hourglass.
 * Two strands of light rise from under Dark's Moon, swell apart round an
 * upper lobe, dip and cross under the 0 step, swell round a lower lobe and
 * meet again under Light's Sun. Between them a stair of numbered steps, one
 * per value, each as wide as the helix there and a little higher toward its
 * crown, so the marble climbs toward a Forcebreak. The strands carry the
 * Force's light from 0 to the marble.
 *
 * Along the track: z from Dark's end (−) to Light's (+), the marble on the
 * axis x = cx. Values map to z as the track's `zFor` does.
 */

/** The top of the frame the helix stands on. */
const FRAME_TOP = 0.06;
/** The 0 step's top; each step out rises by the tuning's `stairRise`. */
const STEP_BASE = 0.16;
/** How deep a step is along the track (the rest of the spacing is the gap between steps). */
const STEP_DEPTH = 0.22;
/** The strands' heights: low where they cross (under the 0 step and the crowns), high beside the lobes. */
const STRAND_LOW = 0.07;
const STRAND_HIGH = 0.31;
const STRAND_RADIUS = 0.034;
/** How far apart in height the strands pass where they cross. */
const CROSSING_GAP = 0.03;

export interface HelixSize {
    cx: number;
    /** Half the track's length between the ±target values. */
    half: number;
    target: number;
    /** The lobes' half-width at their widest. */
    width: number;
    /** How much higher each step is than the one before it. */
    rise: number;
    lightColor: string;
    darkColor: string;
    /** Steps broken off each side's end by its Atom Nukes (the broken step): they are not built, and the strands beyond go dark. */
    broken?: { light: number; dark: number };
    /** The frame raised into a plinth this high, everything on it lifted with it (0: a flat frame). */
    plinth?: number;
    /** The strands as polished metal, Light's half and Dark's (otherwise they glow in the sides' colors). */
    metal?: { light: string; dark: string };
}

/** The last step standing on a side: its value (Light's positive, Dark's negative). */
export const lastStep = (o: Pick<HelixSize, 'target' | 'broken'>, side: 'light' | 'dark'): number =>
    side === 'light' ? o.target - (o.broken?.light ?? 0) : -(o.target - (o.broken?.dark ?? 0));

/** A step's block for the value `v`: its size, and its top's centre. */
export function helixStep(o: HelixSize, v: number): { width: number; height: number; depth: number; x: number; top: number; z: number } {
    const end = o.half + 0.34;
    const last = o.half / end;
    const z = (v / o.target) * o.half;
    const width = Math.max(0.3, 2 * envelope(THREE.MathUtils.clamp(z / end, -1, 1), o.width, last) * 0.8);
    const top = (o.plinth ?? 0) + STEP_BASE + o.rise * (Math.abs(z) / o.half) * o.target;
    const depth = Math.min(STEP_DEPTH, (o.half / o.target) * 0.84);
    return { width, height: top - FRAME_TOP + 0.02, depth, x: o.cx, top, z };
}

export interface HelixUniforms {
    [name: string]: THREE.IUniform;
    uLight: { value: THREE.Color };
    uDark: { value: THREE.Color };
    uLean: { value: THREE.Color };
    uValueZ: { value: number };
    uPreview: { value: number };
    uPreviewZ: { value: number };
    uPickColor: { value: THREE.Color };
    uEnergy: { value: number };
    uFlash: { value: number };
    uGlow: { value: number };
    uTime: { value: number };
    /** Beyond these (z, each side's end), a broken stretch: the strands go dark. */
    uCutLight: { value: number };
    uCutDark: { value: number };
}

export interface Helix {
    group: THREE.Group;
    /** The strands' material: what the track drives is its uniforms (the Force's light, the preview, the broken stretch). */
    strands: THREE.Material & { uniforms: HelixUniforms };
    /** Where the strands meet at each end (the crowns sit just beyond). */
    end: number;
    /** The helix's half-width with its frame (for anchors and the drop outline). */
    halfWidth: number;
    /** A step's top at `z` (the marble rides on it). */
    stepTop(z: number): number;
}

/**
 * The helix's half-width at `s` (−1 Dark's end … 0 the waist … +1 Light's
 * end): zero at the waist, widening steadily to its widest at the last step
 * (`last`), so the steps grow toward each Forcebreak like a gradient; then
 * the strands close in a short loop round the end, a garnish for the side
 * that gets there.
 */
const envelope = (s: number, width: number, last: number): number => {
    const a = Math.abs(s);
    if (a <= last) return width * Math.pow(a / last, 0.75);
    const k = Math.min(1, (a - last) / (1 - last));
    return width * Math.pow(Math.cos((k * Math.PI) / 2), 0.55);
};

export function buildHelix(o: HelixSize, time: { value: number }): Helix {
    const group = new THREE.Group();
    const end = o.half + 0.34;
    const along = (z: number) => THREE.MathUtils.clamp(z / end, -1, 1);
    // Where the last step sits along the helix: it is widest there.
    const last = o.half / end;
    // A plinth lifts the frame's top, and everything on it.
    const P = o.plinth ?? 0;
    const frameTop = FRAME_TOP + P;
    const stepTop = (z: number) => P + STEP_BASE + o.rise * (Math.abs(z) / o.half) * o.target;

    // ─── The frame: an hourglass of dark stone, a gold line round it (raised, a plinth with a gold foot) ───
    const margin = 0.15;
    const outline: THREE.Vector2[] = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
        const z = -end - 0.22 + ((end + 0.22) * 2 * i) / steps;
        outline.push(new THREE.Vector2(o.cx + envelope(along(z), o.width, last) + margin + 0.03 * Math.cos((Math.PI * z) / end), z));
    }
    for (let i = steps; i >= 0; i--) {
        const p = outline[i];
        outline.push(new THREE.Vector2(2 * o.cx - p.x, p.y));
    }
    // Shapes are drawn in (x, −z) and turned to lie flat.
    const shape = new THREE.Shape(outline.map(p => new THREE.Vector2(p.x, -p.y)));
    const frameGeo = new THREE.ExtrudeGeometry(shape, { depth: frameTop - 0.01, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 2, curveSegments: 8 });
    frameGeo.rotateX(-Math.PI / 2);
    const frame = new THREE.Mesh(frameGeo, P > 0 ? stoneMaterial() : baseStoneMaterial());
    frame.receiveShadow = true;
    frame.castShadow = P > 0;
    group.add(frame);
    if (P > 0) {
        // The plinth's foot: a gold molding round its base, a little proud of it.
        const foot = new THREE.Shape(outline.map(p => new THREE.Vector2(o.cx + (p.x - o.cx) + Math.sign(p.x - o.cx) * 0.035, -p.y - Math.sign(p.y) * 0.035)));
        const footGeo = new THREE.ExtrudeGeometry(foot, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 8 });
        footGeo.rotateX(-Math.PI / 2);
        footGeo.translate(0, 0.008, 0);
        const footMesh = new THREE.Mesh(footGeo, goldMaterial());
        footMesh.receiveShadow = true;
        group.add(footMesh);
    }
    const trim = new THREE.Mesh(ribbonGeometry([outline], { inset: 0.02, radius: 0, halfWidth: 0.02, y: frameTop + 0.004, segments: 1 }), ribbonMaterial('#e8c37a', 0.5, 0.35, 0.3));
    trim.material.userData['own'] = true;
    trim.renderOrder = 3;
    group.add(trim);

    // ─── The steps: one block per value, as wide as the helix there (wider toward each end), rising toward each crown ───
    const blocks: THREE.BufferGeometry[] = [];
    const edges: THREE.BufferGeometry[] = [];
    // A step is a little shallower than the spacing, so a long track's steps keep a gap between them.
    const depth = Math.min(STEP_DEPTH, (o.half / o.target) * 0.84);
    const keep = (v: number) => v <= lastStep(o, 'light') && v >= lastStep(o, 'dark');
    for (let v = -o.target; v <= o.target; v++) {
        if (!keep(v)) continue;
        const z = (v / o.target) * o.half;
        const width = Math.max(0.3, 2 * envelope(along(z), o.width, last) * 0.8);
        const top = stepTop(z);
        const box = new THREE.BoxGeometry(width, top - frameTop + 0.02, depth);
        box.translate(o.cx, (top + frameTop - 0.02) / 2, z);
        blocks.push(box);
        edges.push(ribbonGeometry([rectLoop(o.cx, z, width / 2, depth / 2)], { inset: 0.012, radius: 0.03, halfWidth: 0.014, y: top + 0.003 }));
    }
    const stepMesh = new THREE.Mesh(mergeGeometries(blocks), stepMaterial());
    stepMesh.castShadow = true;
    stepMesh.receiveShadow = true;
    for (const b of blocks) b.dispose();
    const edgeMesh = new THREE.Mesh(mergeGeometries(edges), ribbonMaterial('#f0d28c', 0.55, 0.3, 0.35));
    edgeMesh.material.userData['own'] = true;
    edgeMesh.renderOrder = 3;
    for (const e of edges) e.dispose();
    group.add(stepMesh, edgeMesh);
    group.add(stepNumbers(o, stepTop));

    // ─── The crossing: a gold ring round the 0 step ───
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 8, 56), goldMaterial());
    ring.rotation.x = Math.PI / 2;
    ring.position.set(o.cx, P + STEP_BASE - 0.03, 0);
    group.add(ring);

    // ─── The strands ───
    const uniforms: HelixUniforms = {
        uLight: { value: new THREE.Color(o.lightColor) },
        uDark: { value: new THREE.Color(o.darkColor) },
        uLean: { value: new THREE.Color('#ffffff') },
        uValueZ: { value: 0 },
        uPreview: { value: 0 },
        uPreviewZ: { value: 0 },
        uPickColor: { value: new THREE.Color('#ffffff') },
        uEnergy: { value: 0 },
        uFlash: { value: 0 },
        uGlow: { value: 1 },
        uTime: time,
        // Half a step past the last one standing; with nothing broken, past the end.
        uCutLight: { value: o.broken?.light ? ((lastStep(o, 'light') + 0.5) / o.target) * o.half : 99 },
        uCutDark: { value: o.broken?.dark ? ((-lastStep(o, 'dark') + 0.5) / o.target) * o.half : 99 },
    };
    const inlaid = !!o.metal && P > 0;
    const strands = o.metal ? metalStrands(uniforms, o.metal, inlaid) : glowStrands(uniforms);
    strands.userData['own'] = true;
    if (inlaid) {
        // On a plinth, the strands' metal is inlaid flat along its top edge, inside the gold trim, Light's
        // half and Dark's, the Force's light running along it: painted on, not raised.
        const band = ribbonGeometry([outline], { inset: 0.075, radius: 0, halfWidth: 0.028, y: frameTop + 0.003, segments: 1 });
        const count = band.attributes['position'].count;
        band.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 1, 0]).flat(), 3));
        // The ribbon is wound facing down; turn each triangle over so the band faces up, lit from above.
        const tris = band.index!.array as Uint16Array | Uint32Array;
        for (let i = 0; i < tris.length; i += 3) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
        const inlay = new THREE.Mesh(band, strands);
        inlay.renderOrder = 3;
        inlay.receiveShadow = true;
        group.add(inlay);
        return { group, strands, end, halfWidth: o.width + margin + 0.04, stepTop };
    }
    // Strand A runs to +x round Dark's lobe and −x round Light's; strand B mirrors it. They cross at
    // the waist and the ends, A just over B at the waist and just under it at the ends.
    for (const sign of [1, -1]) {
        const points: THREE.Vector3[] = [];
        const n = 120;
        for (let i = 0; i <= n; i++) {
            const s = -1 + (2 * i) / n;
            const r = envelope(s, o.width, last) * Math.sign(Math.sin(Math.PI * s));
            const lift = envelope(s, 1, last);
            const y = P + STRAND_LOW + (STRAND_HIGH - STRAND_LOW) * lift + sign * CROSSING_GAP * Math.cos(Math.PI * s);
            points.push(new THREE.Vector3(o.cx - sign * r, y, s * end));
        }
        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 240, STRAND_RADIUS, 10, false), strands);
        tube.renderOrder = 2;
        group.add(tube);
    }

    return { group, strands, end, halfWidth: o.width + margin + 0.04, stepTop };
}

/** The strands as light: each half in its side's color, brighter at the rims, carrying the Force's light. */
function glowStrands(uniforms: HelixUniforms): THREE.ShaderMaterial & { uniforms: HelixUniforms } {
    return new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
            varying float vZ;
            varying vec3 vNormal;
            varying vec3 vView;
            void main() {
                vec4 w = modelMatrix * vec4(position, 1.0);
                vZ = w.z;
                vNormal = normalize(mat3(modelMatrix) * normal);
                vView = cameraPosition - w.xyz;
                gl_Position = projectionMatrix * viewMatrix * w;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec3 uLight;
            uniform vec3 uDark;
            uniform vec3 uLean;
            uniform float uValueZ;
            uniform float uPreview;
            uniform float uPreviewZ;
            uniform vec3 uPickColor;
            uniform float uEnergy;
            uniform float uFlash;
            uniform float uGlow;
            uniform float uTime;
            uniform float uCutLight;
            uniform float uCutDark;
            varying float vZ;
            varying vec3 vNormal;
            varying vec3 vView;
            // Whether z lies on the stretch from 0 to a point.
            float stretch(float z, float to) {
                return to >= 0.0 ? step(0.0, z) * step(z, to) : step(to, z) * step(z, 0.0);
            }
            void main() {
                // Each half in its side's color, quiet; the waist neutral.
                vec3 side = mix(uDark, uLight, smoothstep(-0.25, 0.25, vZ));
                float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 1.5);
                vec3 col = side * (0.55 + 0.45 * rim);
                // The Force's light: from 0 to the marble, flowing toward it, brighter as it nears a Forcebreak.
                float lit = stretch(vZ, uValueZ);
                float flow = 0.75 + 0.25 * sin(vZ * 13.0 * sign(uValueZ + 1e-4) - uTime * 4.0);
                col += uLean * lit * (1.1 + 0.9 * uEnergy) * flow;
                // A previewed move: the stretch it would add, dashed in the mover's color.
                float more = uPreview * stretch(vZ, uPreviewZ) * (1.0 - lit);
                col += uPickColor * more * (0.55 + 0.45 * step(0.5, fract(vZ * 6.0 - uTime * 1.5)));
                col += uLean * uFlash * 0.8;
                // A broken stretch, past a side's last step: dark and grey.
                float dead = max(step(uCutLight, vZ), step(vZ, -uCutDark));
                col = mix(col, vec3(dot(col, vec3(0.33))) * 0.22, dead);
                gl_FragColor = vec4(col * uGlow, 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
    }) as THREE.ShaderMaterial & { uniforms: HelixUniforms };
}

/**
 * The strands as polished metal (a theme's finish): Light's half one metal,
 * Dark's another, reflecting the room like the table's gold; the Force's light
 * still runs along them from 0 to the marble, a previewed move's stretch is
 * dashed in the mover's color, and a broken stretch goes dull.
 */
function metalStrands(uniforms: HelixUniforms, finish: { light: string; dark: string }, inlaid = false): THREE.MeshStandardMaterial & { uniforms: HelixUniforms } {
    // Inlaid flat (on a plinth), it is enamel rather than mirror: a flat metal facing up would only mirror
    // the sky overhead, and gold under a blue sky reads dark. Both sides lit: a strip whichever way it was wound.
    const material = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        metalness: inlaid ? 0.35 : 1,
        roughness: inlaid ? 0.32 : 0.24,
        side: THREE.DoubleSide,
    }) as THREE.MeshStandardMaterial & { uniforms: HelixUniforms };
    material.uniforms = uniforms;
    const metals = { uMetalLight: { value: new THREE.Color(finish.light) }, uMetalDark: { value: new THREE.Color(finish.dark) } };
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms, metals);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying float vZ;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvZ = (modelMatrix * vec4(position, 1.0)).z;');
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                uniform vec3 uLean;
                uniform float uValueZ;
                uniform float uPreview;
                uniform float uPreviewZ;
                uniform vec3 uPickColor;
                uniform float uEnergy;
                uniform float uFlash;
                uniform float uGlow;
                uniform float uTime;
                uniform float uCutLight;
                uniform float uCutDark;
                uniform vec3 uMetalLight;
                uniform vec3 uMetalDark;
                varying float vZ;
                float stretch(float z, float to) {
                    return to >= 0.0 ? step(0.0, z) * step(z, to) : step(to, z) * step(z, 0.0);
                }`
            )
            .replace(
                '#include <color_fragment>',
                `#include <color_fragment>
                // Each half its side's metal; past a side's last step (the broken step), dull and grey.
                float dead = max(step(uCutLight, vZ), step(vZ, -uCutDark));
                diffuseColor.rgb = mix(uMetalDark, uMetalLight, smoothstep(-0.25, 0.25, vZ));
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * 0.35, dead);`
            )
            .replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
                {
                    float lit = stretch(vZ, uValueZ);
                    float flow = 0.75 + 0.25 * sin(vZ * 13.0 * sign(uValueZ + 1e-4) - uTime * 4.0);
                    vec3 glow = uLean * lit * (0.55 + 0.6 * uEnergy) * flow;
                    float more = uPreview * stretch(vZ, uPreviewZ) * (1.0 - lit);
                    glow += uPickColor * more * (0.4 + 0.4 * step(0.5, fract(vZ * 6.0 - uTime * 1.5)));
                    glow += uLean * uFlash * 0.6;
                    totalEmissiveRadiance += glow * uGlow * (1.0 - dead);
                }`
            );
    };
    material.customProgramCacheKey = () => 'axis-helix-metal';
    return material;
}

/**
 * Every step's number on its top, toward the camera's side of the step: 0
 * in white, Dark's half in its color, Light's in its own. One mesh over one
 * atlas of the digits.
 */
function stepNumbers(o: HelixSize, stepTop: (z: number) => number): THREE.Mesh {
    const labels = Array.from({ length: o.target + 1 }, (_, i) => String(i));
    const cellW = 96;
    const cellH = 96;
    const atlas = document.createElement('canvas');
    atlas.width = cellW * labels.length;
    atlas.height = cellH;
    const ctx = atlas.getContext('2d')!;
    ctx.font = '700 64px Orbitron, Oxanium, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(255, 255, 255, 0.6)';
    ctx.shadowBlur = 8;
    labels.forEach((t, i) => ctx.fillText(t, cellW * (i + 0.5), cellH / 2 + 3));
    const map = new THREE.CanvasTexture(atlas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;

    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const index: number[] = [];
    const size = 0.23;
    const light = new THREE.Color(o.lightColor);
    const dark = new THREE.Color(o.darkColor);
    const white = new THREE.Color('#ffffff');
    for (let v = -o.target; v <= o.target; v++) {
        if (v > lastStep(o, 'light') || v < lastStep(o, 'dark')) continue;
        const z = (v / o.target) * o.half + STEP_DEPTH * 0.06;
        const y = stepTop(z) + 0.004;
        const i = Math.abs(v);
        const u0 = i / labels.length;
        const u1 = (i + 1) / labels.length;
        const base = positions.length / 3;
        const c = o.cx;
        const h = size / 2;
        positions.push(c - h, y, z + h, c + h, y, z + h, c + h, y, z - h, c - h, y, z - h);
        uvs.push(u0, 0, u1, 0, u1, 1, u0, 1);
        const col = v === 0 ? white : v > 0 ? light : dark;
        for (let k = 0; k < 4; k++) colors.push(col.r, col.g, col.b);
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const material = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, opacity: 0.9 });
    material.userData['own'] = true;
    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = 3;
    return mesh;
}
