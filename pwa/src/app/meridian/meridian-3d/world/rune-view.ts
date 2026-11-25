import * as THREE from 'three';
import type { Meridian, PlayerSide } from 'axis-models';
import { RUNE_H, RUNE_Y } from './layout';
import { glowTexture, PALETTE, runeFaceTextures } from './textures';
import { Animator, ease } from './tween';

/**
 * Shared geometry and materials for Rune tokens. Light is a round ivory coin,
 * Dark a hexagonal obsidian one, so they differ by shape and material as well
 * as color. Each is two-sided: the top cap is the bright Active face and the
 * bottom cap the dim, cracked Exhausted face; a token flips to change state.
 */
export class RuneKit {
    readonly geometry: Record<PlayerSide, THREE.BufferGeometry>;
    readonly rim: Record<PlayerSide, THREE.BufferGeometry>;
    readonly materials: Record<PlayerSide, THREE.Material[]>;
    readonly rimMaterial: Record<PlayerSide, THREE.Material>;
    readonly halo: THREE.Texture;

    constructor() {
        this.geometry = {
            light: new THREE.CylinderGeometry(0.38, 0.38, RUNE_H, 40),
            dark: new THREE.CylinderGeometry(0.43, 0.43, RUNE_H, 6),
        };
        this.rim = {
            light: new THREE.TorusGeometry(0.38, 0.03, 8, 40),
            dark: new THREE.TorusGeometry(0.42, 0.03, 4, 6),
        };
        const sides: Record<PlayerSide, THREE.MeshStandardMaterial> = {
            light: new THREE.MeshStandardMaterial({ color: '#d9ccb0', metalness: 0.3, roughness: 0.32 }),
            dark: new THREE.MeshStandardMaterial({ color: '#1b1236', metalness: 0.8, roughness: 0.18 }),
        };
        const cap = (side: PlayerSide, state: Meridian.RuneState) => {
            const { map, emissiveMap } = runeFaceTextures(side, state);
            return new THREE.MeshStandardMaterial({
                map,
                emissiveMap,
                emissive: '#ffffff',
                emissiveIntensity: state === 'active' ? (side === 'light' ? 0.9 : 1.25) : 0.5,
                metalness: side === 'dark' ? 0.55 : 0.15,
                roughness: side === 'dark' ? 0.25 : 0.4,
            });
        };
        this.materials = {
            light: [sides.light, cap('light', 'active'), cap('light', 'exhausted')],
            dark: [sides.dark, cap('dark', 'active'), cap('dark', 'exhausted')],
        };
        this.rimMaterial = {
            light: new THREE.MeshStandardMaterial({ color: '#d9b26a', metalness: 0.9, roughness: 0.25 }),
            dark: new THREE.MeshStandardMaterial({ color: '#8f74ff', metalness: 0.9, roughness: 0.2, emissive: '#5a3cff', emissiveIntensity: 0.25 }),
        };
        this.halo = glowTexture();
    }
}

/** One Rune on the board (or flying to it). */
export class RuneToken {
    readonly group = new THREE.Group();
    readonly body: THREE.Group;
    private readonly halo: THREE.Sprite;
    state: Meridian.RuneState;
    private glow = 0;
    private bobPhase = Math.random() * Math.PI * 2;

    constructor(
        readonly kit: RuneKit,
        readonly owner: PlayerSide,
        state: Meridian.RuneState,
        ghost = false
    ) {
        this.state = state;
        this.body = new THREE.Group();
        const materials = ghost ? kit.materials[owner].map(m => ghostOf(m)) : kit.materials[owner];
        const coin = new THREE.Mesh(kit.geometry[owner], materials);
        coin.castShadow = !ghost;
        coin.receiveShadow = !ghost;
        if (owner === 'dark') coin.rotation.y = Math.PI / 6;
        const rimTop = new THREE.Mesh(kit.rim[owner], ghost ? ghostOf(kit.rimMaterial[owner]) : kit.rimMaterial[owner]);
        rimTop.rotation.x = Math.PI / 2;
        if (owner === 'dark') rimTop.rotation.z = Math.PI / 6;
        rimTop.position.y = RUNE_H / 2 - 0.01;
        const rimBottom = rimTop.clone();
        rimBottom.position.y = -RUNE_H / 2 + 0.01;
        this.body.add(coin, rimTop, rimBottom);
        this.group.add(this.body);

        const color = new THREE.Color(owner === 'light' ? '#ffd9a0' : PALETTE.dark);
        this.halo = new THREE.Sprite(
            new THREE.SpriteMaterial({
                map: kit.halo,
                color,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                opacity: 0,
            })
        );
        this.halo.scale.setScalar(1.5);
        this.halo.position.y = -0.02;
        this.group.add(this.halo);

        this.body.rotation.x = state === 'active' ? 0 : Math.PI;
        this.glow = state === 'active' ? 1 : 0;
        this.group.position.y = RUNE_Y;
    }

    /** Flips the token to its other face with a little hop. */
    async flipTo(state: Meridian.RuneState, animator: Animator): Promise<void> {
        if (state === this.state) return;
        this.state = state;
        const from = this.body.rotation.x;
        const to = state === 'active' ? 0 : Math.PI;
        const dir = to > from ? 1 : -1;
        const span = Math.abs(to - from) || Math.PI;
        const y0 = RUNE_Y;
        const glow0 = this.glow;
        const glow1 = state === 'active' ? 1 : 0;
        const done = await animator.tween(0.42, (k, t) => {
            this.body.rotation.x = from + dir * span * k;
            this.group.position.y = y0 + Math.sin(t * Math.PI) * 0.45;
            this.glow = glow0 + (glow1 - glow0) * k;
        }, ease.inOutCubic);
        if (!done) return;
        this.body.rotation.x = to;
        this.group.position.y = y0;
    }

    /** Snaps to a state with no animation. */
    setState(state: Meridian.RuneState): void {
        this.state = state;
        this.body.rotation.x = state === 'active' ? 0 : Math.PI;
        this.glow = state === 'active' ? 1 : 0;
    }

    /** A brief extra glow (charge, overflow). */
    async burst(animator: Animator, amount = 1.5): Promise<void> {
        const base = this.state === 'active' ? 1 : 0;
        const done = await animator.tween(0.4, (_k, t) => (this.glow = base + amount * Math.sin(t * Math.PI)), ease.linear);
        if (done) this.glow = base;
    }

    tick(time: number, reducedMotion: boolean): void {
        const active = this.state === 'active';
        const haloStrength = this.owner === 'light' ? 0.45 : 0.75;
        this.halo.material.opacity = Math.max(0, Math.min(1.4, this.glow * (haloStrength + (reducedMotion ? 0 : 0.15 * Math.sin(time * 2.4 + this.bobPhase)))));
        this.halo.scale.setScalar(1.3 + 0.35 * this.glow);
        if (active && !reducedMotion) this.body.position.y = 0.03 + Math.sin(time * 2 + this.bobPhase) * 0.02;
        else this.body.position.y = 0;
    }

    dispose(): void {
        this.halo.material.dispose();
    }
}

function ghostOf(material: THREE.Material): THREE.Material {
    const m = material.clone();
    m.transparent = true;
    m.opacity = 0.45;
    m.depthWrite = false;
    return m;
}
