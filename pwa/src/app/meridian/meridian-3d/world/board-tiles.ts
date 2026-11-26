import * as THREE from 'three';
import type { SurfaceMaps } from './board-textures';
import { TERRITORY_SPAN } from './territory-textures';

/**
 * The squares' material: a physically based stone (the territory's or, on the
 * lines map, plain basalt) sampled in world space so patterns run across
 * tiles, plus everything a square can show on top in one pass:
 *
 * - its engraved element glyph (regions)
 * - the territory's glowing pattern (the data map's red channel), animated per
 *   element, with rolling energy while the territory is armed or focused and a
 *   bright front sweeping across it on a flare
 * - the row and column lines in their elements' colors (lines map)
 * - selection states: a framed outline with corner brackets for targets, the
 *   element's color and a lit pattern for resonant targets, and a brighter
 *   frame and soft wash for the hovered square
 */
export interface TileUniforms {
    [name: string]: THREE.IUniform;
    uTime: { value: number };
    /** The square's centre in world (x, z). */
    uTileCenter: { value: THREE.Vector2 };
    /** 0 = territory (regions), 1 = lines map. */
    uMode: { value: number };
    uGlowColor: { value: THREE.Color };
    /** Idle strength of the territory pattern. */
    uGlowBase: { value: number };
    /** Which element's motion: 0 fire, 1 water, 2 earth, 3 air. */
    uFlow: { value: number };
    /** 0–1: the territory is armed or focused. */
    uFocus: { value: number };
    /** Flare front: x = radius from `uOrigin`, y = strength, z = width. */
    uSweep: { value: THREE.Vector3 };
    uOrigin: { value: THREE.Vector2 };
    /** Scales the idle glow (another territory has focus). */
    uDim: { value: number };
    uMark: { value: number };
    uMarkColor: { value: THREE.Color };
    uHover: { value: number };
    /** 0–1: a resonant target. */
    uRes: { value: number };
    uGlyph: { value: THREE.Texture | null };
    uGlyphAmt: { value: number };
    /** Lines map: the row's and column's line colors, brightness included. */
    uRowColor: { value: THREE.Color };
    uColColor: { value: THREE.Color };
    /** Lines map: where the lines' pulses start (the Crux's x and z). */
    uLineOrigin: { value: THREE.Vector2 };
}

export function tileUniforms(time: { value: number }, center: THREE.Vector2): TileUniforms {
    return {
        uTime: time,
        uTileCenter: { value: center },
        uMode: { value: 1 },
        uGlowColor: { value: new THREE.Color('#ffffff') },
        uGlowBase: { value: 0 },
        uFlow: { value: 0 },
        uFocus: { value: 0 },
        uSweep: { value: new THREE.Vector3(0, 0, 0.5) },
        uOrigin: { value: new THREE.Vector2() },
        uDim: { value: 1 },
        uMark: { value: 0 },
        uMarkColor: { value: new THREE.Color('#ffffff') },
        uHover: { value: 0 },
        uRes: { value: 0 },
        uGlyph: { value: null },
        uGlyphAmt: { value: 0 },
        uRowColor: { value: new THREE.Color(0, 0, 0) },
        uColColor: { value: new THREE.Color(0, 0, 0) },
        uLineOrigin: { value: new THREE.Vector2() },
    };
}

const VERT_PARS = /* glsl */ `
    varying vec3 vTerr;
    varying float vTerrUp;
`;

const VERT_MAIN = /* glsl */ `
    vec4 terrWorld = modelMatrix * vec4(transformed, 1.0);
    vTerr = terrWorld.xyz;
    vTerrUp = normalize(objectNormal).y;
    vec2 terrUv = vec2(terrWorld.x, -terrWorld.z) / ${TERRITORY_SPAN.toFixed(3)};
    #ifdef USE_MAP
        vMapUv = terrUv;
    #endif
    #ifdef USE_NORMALMAP
        vNormalMapUv = terrUv;
    #endif
    #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv = terrUv;
    #endif
    #ifdef USE_METALNESSMAP
        vMetalnessMapUv = terrUv;
    #endif
`;

const FRAG_PARS = /* glsl */ `
    uniform float uTime;
    uniform vec2 uTileCenter;
    uniform float uMode;
    uniform vec3 uGlowColor;
    uniform float uGlowBase;
    uniform float uFlow;
    uniform float uFocus;
    uniform vec3 uSweep;
    uniform vec2 uOrigin;
    uniform float uDim;
    uniform float uMark;
    uniform vec3 uMarkColor;
    uniform float uHover;
    uniform float uRes;
    uniform sampler2D uGlyph;
    uniform float uGlyphAmt;
    uniform vec3 uRowColor;
    uniform vec3 uColColor;
    uniform vec2 uLineOrigin;
    varying vec3 vTerr;
    varying float vTerrUp;

    float terrHash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
    }
    float terrNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(terrHash(i), terrHash(i + vec2(1.0, 0.0)), u.x), mix(terrHash(i + vec2(0.0, 1.0)), terrHash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float terrBox(vec2 p, vec2 b, float r) {
        vec2 q = abs(p) - b + r;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }
`;

/** After map_fragment: engrave the glyph and cut the line grooves into the albedo. */
const FRAG_ALBEDO = /* glsl */ `
    vec2 terrLocal = (vTerr.xz - uTileCenter) / 0.6;
    float terrTop = smoothstep(0.65, 0.95, vTerrUp);
    vec2 terrGlyphUv = vec2(0.5 + terrLocal.x * 0.8, 0.5 - terrLocal.y * 0.8);
    float terrInGlyph = step(abs(terrGlyphUv.x - 0.5), 0.5) * step(abs(terrGlyphUv.y - 0.5), 0.5);
    float terrGlyph = texture2D(uGlyph, terrGlyphUv).r * terrInGlyph * uGlyphAmt * terrTop;
    diffuseColor.rgb *= 1.0 - terrGlyph * 0.55;
    if (uMode > 0.5) {
        float rowD = abs(vTerr.z - uTileCenter.y);
        float colD = abs(vTerr.x - uTileCenter.x);
        float groove = max(1.0 - smoothstep(0.03, 0.05, rowD), 1.0 - smoothstep(0.03, 0.05, colD));
        diffuseColor.rgb *= 1.0 - groove * 0.75 * terrTop;
    }
`;

/** After emissivemap_fragment: the pattern's glow, the lines and the selection states. */
const FRAG_EMISSIVE = /* glsl */ `
    {
        vec3 terrGlow = vec3(0.0);
        float t = uTime;
        float pulse = 0.5 + 0.5 * sin(t * 3.6);
        if (uMode < 0.5) {
            float mask = texture2D(roughnessMap, vRoughnessMapUv).r;
            float flow = 1.0;
            if (uFlow < 0.5) {
                // Fire: the fissures breathe like embers.
                flow = 0.5 + 0.5 * terrNoise(vTerr.xz * 2.3 + vec2(t * 0.11, -t * 0.07));
            } else if (uFlow < 1.5) {
                // Water: light drifts through the crystal below the surface (parallax).
                vec3 V = normalize(cameraPosition - vTerr);
                vec2 off = -V.xz / max(V.y, 0.3) * 0.09;
                vec2 par = vec2(off.x, -off.y) / ${TERRITORY_SPAN.toFixed(3)};
                float cA = texture2D(roughnessMap, vRoughnessMapUv * 0.83 + par + vec2(t * 0.012, t * 0.008)).r;
                float cB = texture2D(roughnessMap, vRoughnessMapUv * 1.27 + par * 1.6 + vec2(-t * 0.01, t * 0.014)).r;
                mask = mask * 0.2 + cA * (0.12 + cB * 1.1);
            } else if (uFlow < 2.5) {
                // Earth: slow glints travel the veins.
                flow = terrNoise(vTerr.xz * 2.7 + vec2(-t * 0.07, t * 0.1));
                flow = 0.35 + 1.1 * flow * flow;
            } else {
                // Air: a breeze of light runs along the engravings.
                float breeze = sin(dot(vTerr.xz, vec2(1.6, 0.8)) - t * 0.9 + terrNoise(vTerr.xz * 1.2) * 3.0);
                flow = 0.45 + 0.75 * smoothstep(0.3, 1.0, breeze);
            }
            float dist = length(vTerr.xz - uOrigin);
            float roll = 0.5 + 0.5 * sin(dist * 3.4 - t * 3.2);
            float front = exp(-pow((dist - uSweep.x) / max(uSweep.z, 0.05), 2.0)) * uSweep.y;
            float energy = uFocus * (0.3 + 0.75 * roll * roll) + front * 2.6 + uRes * (0.45 + 0.25 * pulse);
            terrGlow += uGlowColor * mask * flow * (uGlowBase * uDim + energy);
            terrGlow += uGlowColor * terrGlyph * (0.16 * uDim + 0.45 * uFocus + front * 1.5 + uRes * 0.9);
            terrGlow += uGlowColor * (front * 0.06 + uFocus * 0.012 + uRes * 0.02);
        } else {
            float rowD = abs(vTerr.z - uTileCenter.y);
            float colD = abs(vTerr.x - uTileCenter.x);
            float rowCore = 1.0 - smoothstep(0.01, 0.026, rowD);
            float colCore = 1.0 - smoothstep(0.01, 0.026, colD);
            float rw = 0.5 + 0.5 * sin(abs(vTerr.x - uLineOrigin.x) * 5.0 - t * 3.2);
            float cw = 0.5 + 0.5 * sin(abs(vTerr.z - uLineOrigin.y) * 5.0 - t * 3.2);
            terrGlow += uRowColor * rowCore * (0.6 + 0.4 * rw * rw);
            terrGlow += uColColor * colCore * (0.6 + 0.4 * cw * cw);
        }
        // Selection: a frame inset from the edge, brighter at the corners, and a soft wash.
        float d = terrBox(terrLocal, vec2(0.74), 0.18);
        float fw = fwidth(d);
        float ring = 1.0 - smoothstep(0.008, 0.022 + fw, abs(d + 0.02));
        float glowRing = exp(-abs(d + 0.02) * 26.0);
        float cornerMask = smoothstep(0.42, 0.56, abs(terrLocal.x)) * smoothstep(0.42, 0.56, abs(terrLocal.y));
        float wash = smoothstep(0.1, -0.9, d);
        float mark = uMark * ((ring * (0.22 + 0.9 * cornerMask) + glowRing * 0.16) * (0.75 + 0.25 * pulse) + wash * 0.03);
        float hover = uHover * (ring * 1.0 + glowRing * 0.3 + wash * 0.08);
        terrGlow += uMarkColor * (mark + hover);
        totalEmissiveRadiance += terrGlow * terrTop;
    }
`;

/** A tile material sharing one compiled program with every other tile. */
export function tileMaterial(uniforms: TileUniforms, maps: SurfaceMaps): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({
        map: maps.albedo,
        normalMap: maps.normal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: maps.data,
        metalnessMap: maps.data,
        roughness: 1,
        metalness: 1,
        emissive: '#000000',
    });
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
            .replace('#include <fog_vertex>', `#include <fog_vertex>\n${VERT_MAIN}`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
            .replace('#include <map_fragment>', `#include <map_fragment>\n${FRAG_ALBEDO}`)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAG_EMISSIVE}`);
    };
    material.customProgramCacheKey = () => 'axis-tile-1';
    return material;
}

/** Points a tile material at another surface (no recompile: every tile always has all four maps). */
export function setTileMaps(material: THREE.MeshStandardMaterial, maps: SurfaceMaps): void {
    material.map = maps.albedo;
    material.normalMap = maps.normal;
    material.roughnessMap = maps.data;
    material.metalnessMap = maps.data;
}
