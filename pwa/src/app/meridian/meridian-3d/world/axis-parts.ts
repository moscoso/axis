import * as THREE from 'three';
import type { PlayerSide } from 'axis-models';
import { baseStoneMaterial, channelMaterial, darkMetalMaterial, floorMaterial, goldMaterial, lightMetalMaterial, roundedShape, slab, solid, stoneMaterial } from './board-kit';
import { drawGlyph } from './textures';

/**
 * Building blocks shared by the Axis (regions map) and the Rift (lines map):
 * a beveled obsidian housing on a gold-belted plinth, the same as the board's
 * foundation, with recessed metal-lined slots for the sliders; Light's and
 * Dark's end plates; and the energy strip that runs along a slot's floor.
 */

/** The housing's top, where the slot rims, ticks and gates sit. */
export const TRACK_TOP = 0.4;
/** The slots' floor. */
export const TRACK_FLOOR = 0.3;
const TRACK_BASE = 0.12;

export const SIDE_GLOW: Record<PlayerSide, THREE.Color> = { light: new THREE.Color('#ffe2b0'), dark: new THREE.Color('#b19cff') };

export interface Slot {
    x: number;
    halfW: number;
    halfL: number;
}

/** The housing around `slots`, centred at (cx, 0): plinth, gold belt, stone body with the slots cut through, metal liners and floors, and a gold inlay. */
export function buildHousing(cx: number, halfX: number, halfZ: number, slots: Slot[]): THREE.Group {
    const group = new THREE.Group();
    const b = 0.03;
    const plinth = solid(slab(roundedShape(cx, 0, halfX + 0.1 - b, halfZ + 0.1 - b, 0.24), 0, TRACK_BASE, b), baseStoneMaterial());
    const belt = solid(
        slab(roundedShape(cx, 0, halfX + 0.03, halfZ + 0.03, 0.2, [{ cx, cz: 0, halfX: halfX - 0.1, halfZ: halfZ - 0.1, r: 0.16 }]), TRACK_BASE - 0.025, TRACK_BASE + 0.012, 0),
        goldMaterial()
    );
    const holes = slots.map(s => ({ cx: s.x, cz: 0, halfX: s.halfW + b, halfZ: s.halfL + b, r: s.halfW + b }));
    const body = solid(slab(roundedShape(cx, 0, halfX - b, halfZ - b, 0.18, holes), TRACK_BASE, TRACK_TOP, b), stoneMaterial());
    const liners = slots.map(s =>
        roundedShape(s.x, 0, s.halfW, s.halfL, s.halfW, [{ cx: s.x, cz: 0, halfX: s.halfW - 0.012, halfZ: s.halfL - 0.012, r: s.halfW - 0.012 }])
    );
    const liner = solid(slab(liners, TRACK_FLOOR - 0.01, TRACK_TOP - 0.022, 0, 12), channelMaterial());
    const floors = slots.map(s => roundedShape(s.x, 0, s.halfW, s.halfL, s.halfW));
    const floor = solid(slab(floors, TRACK_BASE, TRACK_FLOOR, 0, 12), floorMaterial());
    const inlayHalfX = halfX - 0.06;
    const inlayHalfZ = halfZ - 0.06;
    const inlay = solid(
        slab(
            roundedShape(cx, 0, inlayHalfX, inlayHalfZ, 0.12, [{ cx, cz: 0, halfX: inlayHalfX - 0.018, halfZ: inlayHalfZ - 0.018, r: 0.1 }]),
            TRACK_TOP - 0.004,
            TRACK_TOP + 0.003,
            0
        ),
        goldMaterial()
    );
    group.add(plinth, belt, body, liner, floor, inlay);
    return group;
}

/** Light's (pale gold) or Dark's (violet-black) plate set into the housing's top between z0 and z1. */
export function endPlate(cx: number, halfX: number, side: PlayerSide, z0: number, z1: number): THREE.Mesh {
    const mid = (z0 + z1) / 2;
    const half = Math.abs(z1 - z0) / 2;
    return solid(
        slab(roundedShape(cx, mid, halfX, half, 0.07), TRACK_TOP - 0.006, TRACK_TOP + 0.012, 0.006),
        side === 'light' ? lightMetalMaterial() : darkMetalMaterial()
    );
}

/** "☀ LIGHT" engraved dark on Light's plate, or "☾ DARK" lit violet on Dark's; `width` in world units. */
export function sideLabel(side: PlayerSide, text: string, width: number): THREE.Mesh {
    const W = 512;
    const H = 112;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    const color = side === 'light' ? '#3b2c12' : '#cbbcff';
    ctx.font = `700 64px Orbitron, Oxanium, system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText(text).width;
    const glyph = 76;
    const gap = 22;
    const x0 = (W - (glyph + gap + textW)) / 2;
    drawGlyph(ctx, side, x0 + glyph / 2, H / 2, glyph, color, 7, side === 'dark' ? 10 : 0);
    ctx.fillStyle = color;
    if (side === 'dark') {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
    }
    ctx.fillText(text, x0 + glyph + gap, H / 2 + 3);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const material =
        side === 'light'
            ? new THREE.MeshStandardMaterial({ map, transparent: true, metalness: 0.6, roughness: 0.45, depthWrite: false })
            : new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: new THREE.Color(1.1, 1.1, 1.1) });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, (width * H) / W), material);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
}

/** A small gate bar across a slot at a claim threshold, in the side's metal with a lit edge. */
export function gateMaterial(side: PlayerSide): THREE.MeshStandardMaterial {
    const base = side === 'light' ? lightMetalMaterial() : darkMetalMaterial();
    const m = base.clone();
    m.emissive.copy(SIDE_GLOW[side]);
    m.emissiveIntensity = 0.35;
    return m;
}

const CORE_VERT = /* glsl */ `
    varying vec2 vUv;
    varying float vZ;
    void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vZ = w.z;
        gl_Position = projectionMatrix * viewMatrix * w;
    }
`;

const CORE_FRAG = /* glsl */ `
    uniform vec3 uElement;
    uniform vec3 uLean;
    uniform vec3 uClaimColor;
    uniform vec3 uPickColor;
    uniform float uValueZ;
    uniform float uClaim;
    uniform float uFlash;
    uniform float uPick;
    uniform float uPreview;
    uniform float uPreviewZ;
    uniform float uTime;
    varying vec2 vUv;
    varying float vZ;
    void main() {
        float across = abs(vUv.x - 0.5) * 2.0;
        float core = 1.0 - smoothstep(0.15, 1.0, across);
        float line = 1.0 - smoothstep(0.05, 0.4, across);
        // At rest: a dim thread of the element's color.
        vec3 col = uElement * (0.05 * core + 0.1 * line);
        // Between the axis line and the slider: the lean, in the leaning side's color, flowing toward the slider.
        float lo = min(0.0, uValueZ);
        float hi = max(0.0, uValueZ);
        float inFill = smoothstep(lo - 0.01, lo + 0.03, vZ) * (1.0 - smoothstep(hi - 0.03, hi + 0.01, vZ));
        float toward = uValueZ >= 0.0 ? 1.0 : -1.0;
        float flow = 0.5 + 0.5 * sin(vZ * toward * 9.0 - uTime * 4.0);
        col += uLean * inFill * (core * 0.3 + line * 0.38) * (0.75 + 0.35 * flow + uFlash * 1.4);
        // Claimed: the whole channel carries the claimer's color.
        col = mix(col, uClaimColor * (core * 0.22 + line * 0.4) * (0.8 + 0.25 * flow), uClaim);
        // Preview: chevrons run from the slider to where it would land.
        float plo = min(uValueZ, uPreviewZ);
        float phi = max(uValueZ, uPreviewZ);
        float inPrev = step(plo, vZ) * step(vZ, phi) * uPreview;
        float dir = uPreviewZ >= uValueZ ? 1.0 : -1.0;
        float chev = fract(vZ * dir * 5.0 - across * 0.45 - uTime * 2.2);
        chev = smoothstep(0.0, 0.12, chev) * (1.0 - smoothstep(0.32, 0.46, chev));
        col += uPickColor * inPrev * chev * core * 1.6;
        // Pickable: the channel brightens a little.
        col += uPickColor * uPick * line * 0.12;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

export interface CoreUniforms {
    [name: string]: THREE.IUniform;
    uElement: { value: THREE.Color };
    uLean: { value: THREE.Color };
    uClaimColor: { value: THREE.Color };
    uPickColor: { value: THREE.Color };
    uValueZ: { value: number };
    uClaim: { value: number };
    uFlash: { value: number };
    uPick: { value: number };
    uPreview: { value: number };
    uPreviewZ: { value: number };
    uTime: { value: number };
}

/** The energy strip on a slot's floor, `halfL` long, at x. */
export function laneCore(x: number, halfL: number, element: THREE.ColorRepresentation, time: { value: number }): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial & { uniforms: CoreUniforms }> {
    const uniforms: CoreUniforms = {
        uElement: { value: new THREE.Color(element) },
        uLean: { value: new THREE.Color() },
        uClaimColor: { value: new THREE.Color() },
        uPickColor: { value: new THREE.Color('#ffffff') },
        uValueZ: { value: 0 },
        uClaim: { value: 0 },
        uFlash: { value: 0 },
        uPick: { value: 0 },
        uPreview: { value: 0 },
        uPreviewZ: { value: 0 },
        uTime: time,
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: CORE_VERT,
        fragmentShader: CORE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    }) as THREE.ShaderMaterial & { uniforms: CoreUniforms };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.12, halfL * 2), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, TRACK_FLOOR + 0.002, 0);
    mesh.renderOrder = 2;
    return mesh;
}
