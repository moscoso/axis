import * as THREE from 'three';
import type { PlayerSide } from 'axis-models';
import { baseStoneMaterial, darkMetalMaterial, goldMaterial, lightMetalMaterial, roundedShape, slab, solid, stoneMaterial } from './board-kit';
import { drawGlyph } from './textures';
import { worldTheme } from './theme';

/**
 * Building blocks of the Force track (`force-view.ts`): the obsidian housing
 * with its layered gold trim and deep glass-floored channel, the engraved
 * plate of numbers and marks, the notch seats, Light's Sun and Dark's Moon,
 * and the energy that runs along the channel's floor.
 */

/** The housing's top, where the channel opens and the engravings sit. */
export const TRACK_TOP = 0.4;
const TRACK_BASE = 0.12;

/** The housing's size for a channel of half-width `w` and half-length `l`. */
export const housingHalfX = (w: number): number => w + 0.32;
export const housingHalfZ = (l: number): number => l + 1.02;

let satinSilver: THREE.MeshStandardMaterial | null = null;
/** The channel's materials, one pair per theme. */
const channelMaterials = new Map<string, { floor: THREE.MeshStandardMaterial; wall: THREE.MeshStandardMaterial }>();

function channel(): { floor: THREE.MeshStandardMaterial; wall: THREE.MeshStandardMaterial } {
    const theme = worldTheme();
    let m = channelMaterials.get(theme.id);
    if (!m) {
        const glass = theme.table.trackGlass;
        m = {
            floor: new THREE.MeshStandardMaterial({ color: glass.color, emissive: glass.emissive, emissiveIntensity: glass.emissiveIntensity, metalness: 0.55, roughness: 0.16, envMapIntensity: 1.6 }),
            wall: new THREE.MeshStandardMaterial({ color: theme.table.trackWall, metalness: 0.7, roughness: 0.18, envMapIntensity: 1.2 }),
        };
        channelMaterials.set(theme.id, m);
    }
    return m;
}

/** The channel's floor: black glass that catches the room's reflections (lit from within in the station). */
function glassFloorMaterial(): THREE.MeshStandardMaterial {
    return channel().floor;
}

/** The channel's walls: polished obsidian, darker than the housing. */
function channelWallMaterial(): THREE.MeshStandardMaterial {
    return channel().wall;
}

export interface HousingSize {
    cx: number;
    /** The channel's half-width and half-length. */
    w: number;
    l: number;
    depth: number;
    trim: number;
}

/**
 * The housing: a plinth with a gold belt, the stone body with the channel cut
 * through it, polished walls and a glass floor down in the channel, an outer
 * gold inlay and a gold lip round the channel's mouth.
 */
export function buildHousing({ cx, w, l, depth, trim }: HousingSize): THREE.Group {
    const group = new THREE.Group();
    const halfX = housingHalfX(w);
    const halfZ = housingHalfZ(l);
    const b = 0.03;
    const floorY = TRACK_TOP - depth;
    const plinth = solid(slab(roundedShape(cx, 0, halfX + 0.1 - b, halfZ + 0.1 - b, 0.26), 0, TRACK_BASE, b), baseStoneMaterial());
    const belt = solid(
        slab(roundedShape(cx, 0, halfX + 0.03, halfZ + 0.03, 0.22, [{ cx, cz: 0, halfX: halfX - 0.1, halfZ: halfZ - 0.1, r: 0.16 }]), TRACK_BASE - 0.025, TRACK_BASE + 0.012, 0),
        goldMaterial()
    );
    const hole = { cx, cz: 0, halfX: w + b, halfZ: l + b, r: w + b };
    const body = solid(slab(roundedShape(cx, 0, halfX - b, halfZ - b, 0.2, [hole]), TRACK_BASE, TRACK_TOP, b), stoneMaterial());
    // The walls: a ring just inside the cut, from the floor to just under the lip.
    const wall = solid(
        slab(roundedShape(cx, 0, w + b, l + b, w + b, [{ cx, cz: 0, halfX: w, halfZ: l, r: w }]), floorY - 0.01, TRACK_TOP - 0.004, 0, 16),
        channelWallMaterial()
    );
    const floor = solid(slab(roundedShape(cx, 0, w + b, l + b, w + b), TRACK_BASE, floorY, 0, 16), glassFloorMaterial());
    // Two layers of gold: the inlay round the top's edge, and a lip round the channel.
    const inlayX = halfX - 0.06;
    const inlayZ = halfZ - 0.06;
    const inlay = solid(
        slab(roundedShape(cx, 0, inlayX, inlayZ, 0.14, [{ cx, cz: 0, halfX: inlayX - trim * 0.6, halfZ: inlayZ - trim * 0.6, r: 0.13 }]), TRACK_TOP - 0.004, TRACK_TOP + 0.004, 0),
        goldMaterial()
    );
    const lipOut = w + b + trim;
    const lip = solid(
        slab(roundedShape(cx, 0, lipOut, l + b + trim, lipOut, [{ cx, cz: 0, halfX: w + b, halfZ: l + b, r: w + b }]), TRACK_TOP - 0.006, TRACK_TOP + 0.012, 0.004, 16),
        goldMaterial()
    );
    for (const m of [plinth, body, wall, floor]) m.receiveShadow = true;
    group.add(plinth, belt, body, wall, floor, inlay, lip);
    return group;
}

/**
 * Light's plate: satin silver. Polished silver lying flat at the near end
 * mirrors the key light straight into the camera and blooms into a white blob.
 */
function satinSilverMaterial(): THREE.MeshStandardMaterial {
    if (!satinSilver) {
        satinSilver = lightMetalMaterial().clone();
        satinSilver.color.set('#8a9099');
        satinSilver.roughness = 0.74;
        satinSilver.metalness = 0.7;
        satinSilver.emissiveIntensity = 0.15;
    }
    return satinSilver;
}

/** Light's (satin silver) or Dark's (violet-black) plate set into the housing's top between z0 and z1. */
export function endPlate(cx: number, halfX: number, side: PlayerSide, z0: number, z1: number): THREE.Mesh {
    const mid = (z0 + z1) / 2;
    const half = Math.abs(z1 - z0) / 2;
    return solid(
        slab(roundedShape(cx, mid, halfX, half, 0.08), TRACK_TOP - 0.006, TRACK_TOP + 0.012, 0.006),
        side === 'light' ? satinSilverMaterial() : darkMetalMaterial()
    );
}

/** "LIGHT" engraved dark on Light's plate, or "DARK" lit violet on Dark's; `width` in world units. */
export function sideLabel(side: PlayerSide, text: string, width: number): THREE.Mesh {
    const W = 512;
    const H = 112;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    const color = side === 'light' ? '#262a31' : '#cbbcff';
    ctx.font = `700 68px Orbitron, Oxanium, system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    if (side === 'dark') {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
    }
    ctx.fillStyle = color;
    ctx.fillText(text.split('').join(String.fromCharCode(8202)), W / 2, H / 2 + 3);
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

// ─── The engraved plate ──────────────────────────────────────────────────────

export interface EngravingLayout {
    w: number;
    l: number;
    target: number;
    light: string;
    dark: string;
}

const PX_PER_UNIT = 300;

/**
 * The housing's engravings, as one texture laid over its top: a number by
 * every notch on the left (0 at the middle, the Forcebreak count at each
 * end), a mark on the right (a diamond at 0, each side's glyph at its end),
 * tick lines either side of the channel, and faint celestial arcs. Everything
 * is cut in, with a dark lower edge, and drawn in gold or the side's metal.
 */
export function engravingTexture({ w, l, target, light, dark }: EngravingLayout): { texture: THREE.CanvasTexture; width: number; depth: number } {
    const halfX = housingHalfX(w);
    const halfZ = housingHalfZ(l);
    const width = halfX * 2;
    const depth = halfZ * 2;
    const W = Math.ceil(width * PX_PER_UNIT);
    const H = Math.ceil(depth * PX_PER_UNIT);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    // World (x from the centre line, z) to canvas: the far end (Dark, −z) is the top.
    const px = (x: number) => (x + halfX) * (W / width);
    const pz = (z: number) => (z + halfZ) * (H / depth);
    const u = W / width;
    const spacing = l / target;
    const tone = (v: number) => (v === 0 ? '#ffe2a8' : v > 0 ? '#ece4d0' : '#cdbfff');
    const strong = (v: number) => (v > 0 ? light : dark);

    // Faint celestial arcs, centred beyond each end, in gold.
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#d9b26a';
    ctx.lineWidth = 0.008 * u;
    for (const end of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            ctx.arc(px(end * halfX * 0.7), pz(end * (l + 0.2)), (0.5 + i * 0.32) * u, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
    ctx.restore();

    const cut = (draw: () => void, color: string) => {
        // The lower edge of the cut, then the cut itself.
        ctx.save();
        ctx.translate(0, 0.006 * u);
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = ctx.strokeStyle = '#020205';
        draw();
        ctx.restore();
        ctx.fillStyle = ctx.strokeStyle = color;
        draw();
    };

    const numberX = -(w + 0.2);
    const markX = w + 0.2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let v = -target; v <= target; v++) {
        const z = v * spacing;
        const end = Math.abs(v) === target;
        const color = end ? strong(v) : tone(v);
        // Tick lines either side of the channel: long at 0, doubled at each end.
        const inner = w + 0.045;
        const outer = v === 0 ? w + 0.13 : end ? w + 0.12 : w + 0.095;
        const thick = (v === 0 ? 0.022 : end ? 0.016 : 0.011) * u;
        for (const s of [-1, 1]) {
            cut(() => {
                ctx.lineWidth = thick;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(px(s * inner), pz(z));
                ctx.lineTo(px(s * outer), pz(z));
                if (end) {
                    const back = Math.sign(v) * 0.035;
                    ctx.moveTo(px(s * inner), pz(z + back));
                    ctx.lineTo(px(s * outer), pz(z + back));
                }
                ctx.stroke();
            }, v === 0 ? '#f3d495' : end ? color : '#c9a35a');
        }
        // The number.
        const size = (v === 0 ? 0.2 : end ? 0.19 : 0.16) * u;
        cut(() => {
            ctx.font = `${v === 0 || end ? 800 : 700} ${size}px Orbitron, Oxanium, system-ui, sans-serif`;
            ctx.fillText(String(Math.abs(v)), px(numberX), pz(z) + size * 0.04);
        }, color);
        // The mark on the other side.
        if (v === 0) {
            cut(() => {
                const r = 0.045 * u;
                ctx.beginPath();
                ctx.moveTo(px(markX), pz(z) - r);
                ctx.lineTo(px(markX) + r, pz(z));
                ctx.lineTo(px(markX), pz(z) + r);
                ctx.lineTo(px(markX) - r, pz(z));
                ctx.closePath();
                ctx.fill();
            }, '#f3d495');
        } else if (end) {
            const side: PlayerSide = v > 0 ? 'light' : 'dark';
            drawGlyph(ctx, side, px(markX), pz(z), 0.17 * u, '#020205', 0.022 * u);
            drawGlyph(ctx, side, px(markX), pz(z) - 0.005 * u, 0.17 * u, color, 0.02 * u, 0.02 * u);
        } else {
            cut(() => {
                ctx.beginPath();
                ctx.arc(px(markX), pz(z), 0.014 * u, 0, Math.PI * 2);
                ctx.fill();
            }, v > 0 ? '#bfb7a3' : '#9d8fd6');
        }
    }

    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return { texture, width, depth };
}

// ─── Emblems ──────────────────────────────────────────────────────────────────

/** Light's Sun: a disc in a crown of twelve rays. */
export function sunGeometry(r = 0.2): THREE.ExtrudeGeometry {
    const shape = new THREE.Shape();
    const rays = 12;
    for (let i = 0; i <= rays * 2; i++) {
        const a = (i / (rays * 2)) * Math.PI * 2 + Math.PI / 2;
        const rr = i % 2 === 0 ? r : r * 0.66;
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
    geometry.center();
    return geometry;
}

/** The Sun's raised centre. */
export function sunDiscGeometry(r = 0.2): THREE.CylinderGeometry {
    const g = new THREE.CylinderGeometry(r * 0.5, r * 0.55, 0.05, 40);
    g.rotateX(Math.PI / 2);
    return g;
}

/** Dark's Moon: a crescent, horns to the right. */
export function moonGeometry(r = 0.2): THREE.ExtrudeGeometry {
    // The outer circle, less a circle of radius 0.86r shifted right by 0.42r.
    const d = 0.42 * r;
    const ri = 0.86 * r;
    const x = (r * r - ri * ri + d * d) / (2 * d);
    const y = Math.sqrt(Math.max(0, r * r - x * x));
    const outerA = Math.atan2(y, x);
    const innerA = Math.atan2(y, x - d);
    const shape = new THREE.Shape();
    shape.absarc(0, 0, r, outerA, Math.PI * 2 - outerA, false);
    shape.absarc(d, 0, ri, -innerA, innerA, true);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 24 });
    geometry.center();
    return geometry;
}

// ─── The channel's energy ────────────────────────────────────────────────────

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
    uniform vec3 uLight;
    uniform vec3 uDark;
    uniform vec3 uLean;
    uniform vec3 uPickColor;
    uniform float uValueZ;
    uniform float uHalf;
    uniform float uEnergy;
    uniform float uFlash;
    uniform float uZeroFlash;
    uniform float uPreview;
    uniform float uPreviewZ;
    uniform float uParticles;
    uniform float uGlow;
    uniform float uTime;
    varying vec2 vUv;
    varying float vZ;

    float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

    void main() {
        float sx = (vUv.x - 0.5) * 2.0;
        float across = abs(sx);
        float core = 1.0 - smoothstep(0.1, 1.0, across);
        float line = 1.0 - smoothstep(0.0, 0.3, across);
        // At rest: a faint thread in each side's color, on its own half.
        vec3 home = vZ > 0.0 ? uLight : uDark;
        vec3 col = home * (0.03 * core + 0.05 * line);

        // From 0 to the marble: the leading side's energy, flowing toward the marble, brighter near the end.
        float lo = min(0.0, uValueZ);
        float hi = max(0.0, uValueZ);
        float inFill = smoothstep(lo - 0.01, lo + 0.04, vZ) * (1.0 - smoothstep(hi - 0.04, hi + 0.01, vZ));
        float dir = uValueZ >= 0.0 ? -1.0 : 1.0;
        float toward = vZ * dir;
        float flow = 0.5 + 0.5 * sin(toward * 11.0 + uTime * 5.0);
        float bright = (0.4 + 1.5 * uEnergy * uEnergy) * uGlow;
        col += uLean * inFill * (core * 0.32 + line * 0.5) * (0.72 + 0.28 * flow + uFlash * 1.2) * bright;

        // Motes running toward the marble along the lit stretch.
        if (uParticles > 0.0) {
            for (int layer = 0; layer < 2; layer++) {
                float fl = float(layer);
                float s = toward * (6.0 + fl * 3.0) + uTime * (1.4 + uEnergy * 1.6 + fl * 0.6);
                float id = floor(s);
                float f = fract(s);
                float on = step(hash(id * 3.1 + fl * 17.0), 0.35 * uParticles);
                float ax = (hash(id * 7.7 + fl * 5.0) - 0.5) * 1.1;
                vec2 d = vec2((sx - ax) * 0.55, (f - 0.5) * 0.9 / (6.0 + fl * 3.0));
                float mote = exp(-dot(d, d) * 2600.0) * on;
                col += uLean * mote * inFill * 2.2 * uGlow;
            }
        }

        // A white flash across the middle as the marble crosses 0.
        col += vec3(1.0, 0.97, 0.92) * uZeroFlash * exp(-vZ * vZ * 90.0) * (core + line);

        // Preview: chevrons run from the marble to where it would land.
        float plo = min(uValueZ, uPreviewZ);
        float phi = max(uValueZ, uPreviewZ);
        float inPrev = smoothstep(plo - 0.02, plo + 0.02, vZ) * (1.0 - smoothstep(phi - 0.02, phi + 0.02, vZ)) * uPreview;
        float pdir = uPreviewZ >= uValueZ ? 1.0 : -1.0;
        float chev = fract(vZ * pdir * 5.0 - across * 0.45 - uTime * 2.2);
        chev = smoothstep(0.0, 0.12, chev) * (1.0 - smoothstep(0.32, 0.46, chev));
        col += uPickColor * inPrev * (chev * core * 1.5 + line * 0.25);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

export interface CoreUniforms {
    [name: string]: THREE.IUniform;
    uLight: { value: THREE.Color };
    uDark: { value: THREE.Color };
    uLean: { value: THREE.Color };
    /** The preview chevrons' color. */
    uPickColor: { value: THREE.Color };
    uValueZ: { value: number };
    uHalf: { value: number };
    uEnergy: { value: number };
    uFlash: { value: number };
    uZeroFlash: { value: number };
    uPreview: { value: number };
    uPreviewZ: { value: number };
    uParticles: { value: number };
    uGlow: { value: number };
    uTime: { value: number };
}

export type CoreMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial & { uniforms: CoreUniforms }>;

/** The energy strip on the channel's floor, `halfL` long and `halfW` wide, at x. */
export function trackCore(x: number, halfW: number, halfL: number, floorY: number, time: { value: number }): CoreMesh {
    const uniforms: CoreUniforms = {
        uLight: { value: new THREE.Color() },
        uDark: { value: new THREE.Color() },
        uLean: { value: new THREE.Color() },
        uPickColor: { value: new THREE.Color('#ffffff') },
        uValueZ: { value: 0 },
        uHalf: { value: halfL },
        uEnergy: { value: 0 },
        uFlash: { value: 0 },
        uZeroFlash: { value: 0 },
        uPreview: { value: 0 },
        uPreviewZ: { value: 0 },
        uParticles: { value: 1 },
        uGlow: { value: 1 },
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
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, halfL * 2), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, floorY + 0.003, 0);
    mesh.renderOrder = 2;
    return mesh;
}
