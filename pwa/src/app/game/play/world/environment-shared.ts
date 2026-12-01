import * as THREE from 'three';
import { makeNoiseField, NoiseField, noiseTexture, stoneTextures } from './environment-noise';

/**
 * What the environment's parts share: the noise field and its texture, the
 * obsidian material, a clock uniform, and a list of everything to dispose.
 */
export class EnvContext {
    readonly field: NoiseField;
    readonly noise: THREE.DataTexture;
    /** Seconds of ambient motion; frozen while motion is reduced. */
    readonly time = { value: 0 };
    /** 1 while ambient motion runs, 0 when motion is reduced. */
    readonly motion = { value: 1 };
    readonly obsidian: THREE.MeshStandardMaterial;
    private readonly disposables: { dispose(): void }[] = [];

    /** `stone` is the obsidian's base color (sRGB 0–255): a theme can make it pale. */
    constructor(seed = 1971, stone: [number, number, number] = [13, 13, 18]) {
        this.field = makeNoiseField(256, seed);
        this.noise = this.track(noiseTexture(this.field));
        // Obsidian: near-black glass with glossy and duller patches.
        const glass = stoneTextures(this.field, {
            size: 128,
            stones: 0,
            base: stone,
            rough: [0.38, 0.7],
            mottle: 1,
            seamDepth: 0,
            bond: false,
            seed: 21,
        });
        for (const t of [glass.albedo, glass.packed]) {
            t.repeat.set(1 / 5, 1 / 5);
            this.track(t);
        }
        this.obsidian = this.track(
            new THREE.MeshStandardMaterial({
                color: '#ffffff',
                map: glass.albedo,
                roughness: 1,
                roughnessMap: glass.packed,
                metalness: 0.15,
                bumpMap: glass.packed,
                bumpScale: 0.6,
                envMapIntensity: 0.55,
            })
        );
    }

    track<T extends { dispose(): void }>(item: T): T {
        this.disposables.push(item);
        return item;
    }

    dispose(): void {
        for (const d of this.disposables) d.dispose();
        this.disposables.length = 0;
    }
}

/** Declares `envFog()`: 0 near the camera to 1 at the far fog limit (needs `fog: true` and fog uniforms). */
export const FOG_PARS_FRAG = /* glsl */ `
#include <fog_pars_fragment>
float envFog() {
#ifdef USE_FOG
    #ifdef FOG_EXP2
        return 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
        return smoothstep(fogNear, fogFar, vFogDepth);
    #endif
#else
    return 0.0;
#endif
}
`;

/** Shader material helper with the fog uniforms merged in. */
export function envShader(params: THREE.ShaderMaterialParameters & { uniforms: Record<string, THREE.IUniform> }): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        ...params,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...params.uniforms },
        fog: params.fog ?? true,
    });
}

/** The final output chunks every environment fragment shader ends with. */
export const OUTPUT_FRAG = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
