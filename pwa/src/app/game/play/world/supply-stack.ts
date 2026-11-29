import * as THREE from 'three';
import { PlayerSide } from 'axis-models';
import { RuneKit, StoneTier } from './rune-view';
import { Animator } from './tween';

/** Coins waiting at a player's edge; one flies to the board with each Cast. */
export class SupplyStack {
    readonly group = new THREE.Group();
    private coins: THREE.Mesh[] = [];
    private faceUp: StoneTier = 'rune';

    constructor(
        private readonly kit: RuneKit,
        readonly side: PlayerSide
    ) {}

    setBase(base: THREE.Vector3): void {
        this.group.position.copy(base);
    }

    setCount(count: number, faceUp: StoneTier): void {
        if (count === this.coins.length && faceUp === this.faceUp) return;
        this.faceUp = faceUp;
        for (const c of this.coins) this.group.remove(c);
        this.coins = [];
        for (let i = 0; i < count; i++) {
            const coin = new THREE.Mesh(this.kit.geometry[this.side], this.kit.materials[this.side]);
            coin.scale.setScalar(0.72);
            coin.rotation.x = faceUp === 'gem' ? 0 : Math.PI;
            coin.rotation.y = this.kit.yaw[this.side];
            // Stacks of three, side by side (nine Runes: three stacks), filled and emptied left to right.
            const column = Math.floor(i / 3);
            coin.position.set((column - 1) * 0.62, 0.06 + (i % 3) * 0.13, 0);
            coin.castShadow = true;
            coin.receiveShadow = true;
            this.coins.push(coin);
            this.group.add(coin);
        }
    }

    /** Gives up the top coin: it lifts a little and shrinks away (the piece forms on the board, from the die). */
    async take(animator: Animator, reducedMotion: boolean): Promise<void> {
        const coin = this.coins.pop();
        if (!coin) return;
        const y = coin.position.y;
        const size = coin.scale.x;
        await animator.tween(reducedMotion ? 0.12 : 0.3, (_k, t) => {
            coin.position.y = y + 0.25 * t;
            coin.scale.setScalar(Math.max(0.001, size * (1 - t)));
        });
        this.group.remove(coin);
    }

    get count(): number {
        return this.coins.length;
    }
}
