import * as THREE from 'three';

/**
 * The Force marble: a glass sphere with energy inside. Its shader marches a
 * few steps through the sphere along the view ray and gathers light from a
 * swirling noise field (cloudy veins round a bright core), so the energy has
 * depth instead of sitting on the surface. A fresnel rim and two highlights
 * give it the glass. The same material, as a ghost, shows where a previewed
 * move would put it.
 */

const VERT = /* glsl */ `
    varying vec3 vObj;
    varying vec3 vNormalW;
    varying vec3 vViewW;
    void main() {
        vObj = position;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewW = cameraPosition - w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
    }
`;

const FRAG = /* glsl */ `
    uniform vec3 uCamObj;
    uniform float uTime;
    uniform float uCore;
    uniform float uVein;
    uniform float uClear;
    uniform float uRough;
    uniform float uGlow;
    uniform float uFlash;
    uniform float uEnergy;
    uniform float uGhost;
    uniform float uOpacity;
    uniform vec3 uCoreColor;
    uniform vec3 uVeinA;
    uniform vec3 uVeinB;
    uniform vec3 uRim;
    varying vec3 vObj;
    varying vec3 vNormalW;
    varying vec3 vViewW;

    float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
            mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
            f.z);
    }
    float fbm(vec3 p) {
        float v = 0.5 * noise(p);
        p = p * 2.03 + 11.7;
        v += 0.25 * noise(p);
        p = p * 2.01 + 5.3;
        v += 0.125 * noise(p);
        return v / 0.875;
    }
    // The energy turns about the vertical, faster near the core, and leans a little.
    vec3 swirl(vec3 p) {
        float r = length(p);
        float a = uTime * (0.9 + 0.6 * uEnergy) + (1.0 - r) * 2.6;
        float c = cos(a);
        float s = sin(a);
        p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
        float b = sin(uTime * 0.37) * 0.5;
        float cb = cos(b);
        float sb = sin(b);
        return vec3(p.x, cb * p.y - sb * p.z, sb * p.y + cb * p.z);
    }

    void main() {
        vec3 rd = normalize(vObj - uCamObj);
        vec3 ro = vObj;
        // From where the view ray enters the unit sphere to where it leaves.
        float span = max(0.0, -2.0 * dot(ro, rd));
        const int STEPS = 10;
        float dt = span / float(STEPS);
        vec3 acc = vec3(0.0);
        float dens = 0.0;
        for (int i = 0; i < STEPS; i++) {
            vec3 p = ro + rd * (float(i) + 0.5) * dt;
            float r = length(p);
            vec3 q = swirl(p);
            float n = fbm(q * 2.3 + vec3(0.0, uTime * 0.12, 0.0));
            float vein = 1.0 - smoothstep(0.0, 0.11, abs(n - 0.52));
            vein = vein * vein * uVein;
            float cloud = smoothstep(0.45, 0.95, n) * 0.45;
            float core = exp(-r * r * 10.0) * uCore;
            float mixAB = smoothstep(0.35, 0.7, fbm(q * 1.4 + 7.0));
            vec3 c = mix(uVeinA, uVeinB, mixAB) * (vein * 1.6 + cloud) + uCoreColor * core * 2.4;
            float d = (vein * 0.7 + cloud * 0.5 + core * 0.9) * dt * 2.4;
            acc += c * d * (1.0 - dens);
            dens += d * (1.0 - dens);
        }

        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewW);
        float ndv = max(dot(N, V), 0.0);
        float fres = pow(1.0 - ndv, 3.0);
        // Two highlights: the warm key from above and a faint cool one from behind.
        vec3 L1 = normalize(vec3(-0.45, 0.85, 0.35));
        vec3 L2 = normalize(vec3(0.6, 0.35, -0.7));
        float shine = mix(220.0, 18.0, uRough);
        float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), shine) * (1.3 - uRough);
        spec += pow(max(dot(N, normalize(L2 + V)), 0.0), shine * 0.4) * 0.22;
        // A soft reflection of the room: brighter toward the top of the sphere.
        float sky = smoothstep(-0.2, 0.9, reflect(-V, N).y) * 0.12 * (1.0 - uRough * 0.6);

        vec3 col = acc * uGlow * (1.0 + uFlash * 1.6);
        col += uRim * fres * (0.75 + uEnergy * 0.9 + uFlash);
        col += vec3(spec + sky);
        // Milky glass when it is less clear, tinted by the veins.
        col += mix(uVeinB, uCoreColor, 0.5) * (1.0 - uClear) * 0.18;
        float a = clamp(dens + fres * 0.85 + (1.0 - uClear) * 0.55 + spec + sky, 0.0, 1.0);

        if (uGhost > 0.5) {
            // A ghost: a hollow glass outline with a slow shimmer, plainly not the marble.
            float band = 0.5 + 0.5 * sin(vObj.y * 18.0 - uTime * 3.0);
            col = uRim * (fres * 1.6 + 0.12 + band * 0.12) + acc * 0.25 + vec3(spec * 0.6);
            a = clamp(fres * 0.9 + 0.12 + band * 0.08 + dens * 0.25, 0.0, 1.0);
        }
        gl_FragColor = vec4(col, a * uOpacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

export interface MarbleUniforms {
    [name: string]: THREE.IUniform;
    uCamObj: { value: THREE.Vector3 };
    uTime: { value: number };
    uCore: { value: number };
    uVein: { value: number };
    uClear: { value: number };
    uRough: { value: number };
    uGlow: { value: number };
    uFlash: { value: number };
    uEnergy: { value: number };
    uGhost: { value: number };
    uOpacity: { value: number };
    uCoreColor: { value: THREE.Color };
    uVeinA: { value: THREE.Color };
    uVeinB: { value: THREE.Color };
    uRim: { value: THREE.Color };
}

export type MarbleMaterial = THREE.ShaderMaterial & { uniforms: MarbleUniforms };

/** The marble's colors: its core, its two vein colors and its rim. */
export interface MarblePalette {
    core: THREE.Color;
    veinA: THREE.Color;
    veinB: THREE.Color;
    rim: THREE.Color;
}

export const palette = (core: string, veinA: string, veinB: string, rim: string): MarblePalette => ({
    core: new THREE.Color(core),
    veinA: new THREE.Color(veinA),
    veinB: new THREE.Color(veinB),
    rim: new THREE.Color(rim),
});

/** Silver-white with threads of gold and violet: neither side's. */
export const NEUTRAL_PALETTE = palette('#f3f1ff', '#e6c27e', '#b49cff', '#e4e6ff');

let sphere: THREE.SphereGeometry | null = null;
const sphereGeometry = () => (sphere ??= new THREE.SphereGeometry(1, 48, 32));

export function marbleMaterial(ghost: boolean): MarbleMaterial {
    const uniforms: MarbleUniforms = {
        uCamObj: { value: new THREE.Vector3(0, 0, 5) },
        uTime: { value: 0 },
        uCore: { value: 1 },
        uVein: { value: 1 },
        uClear: { value: 0.6 },
        uRough: { value: 0.1 },
        uGlow: { value: 1 },
        uFlash: { value: 0 },
        uEnergy: { value: 0 },
        uGhost: { value: ghost ? 1 : 0 },
        uOpacity: { value: 1 },
        uCoreColor: { value: NEUTRAL_PALETTE.core.clone() },
        uVeinA: { value: NEUTRAL_PALETTE.veinA.clone() },
        uVeinB: { value: NEUTRAL_PALETTE.veinB.clone() },
        uRim: { value: NEUTRAL_PALETTE.rim.clone() },
    };
    return new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: !ghost,
    }) as MarbleMaterial;
}

const inverse = new THREE.Matrix4();

/**
 * A marble mesh (a unit sphere scaled to its radius) that tells its shader
 * where the camera is in its own space before each draw.
 */
export function marbleMesh(material: MarbleMaterial): THREE.Mesh<THREE.SphereGeometry, MarbleMaterial> {
    const mesh = new THREE.Mesh(sphereGeometry(), material);
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
        inverse.copy(mesh.matrixWorld).invert();
        material.uniforms.uCamObj.value.copy(camera.position).applyMatrix4(inverse);
    };
    return mesh;
}
