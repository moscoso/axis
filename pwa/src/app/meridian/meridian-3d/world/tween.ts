/** Easing curves on [0, 1]. */
export const ease = {
    linear: (t: number) => t,
    inQuad: (t: number) => t * t,
    outQuad: (t: number) => 1 - (1 - t) * (1 - t),
    inCubic: (t: number) => t * t * t,
    outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
    inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    outBack: (t: number) => {
        const c1 = 1.70158;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    outElastic: (t: number) =>
        t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
};

export type Ease = (t: number) => number;

interface Tween {
    elapsed: number;
    duration: number;
    update: (k: number, t: number) => void;
    easing: Ease;
    resolve: (completed: boolean) => void;
}

/**
 * Promise-based tweens driven by the render loop's clock. `cancelAll` drops
 * every running tween (resolving its promise without a final update) and bumps
 * `generation`, which sequences check to stop early.
 */
export class Animator {
    /** Multiplies every duration; reduced motion shortens everything. */
    timeScale = 1;
    generation = 0;
    private tweens: Tween[] = [];

    get active(): number {
        return this.tweens.length;
    }

    update(dt: number): void {
        if (!this.tweens.length) return;
        const done: Tween[] = [];
        for (const tw of [...this.tweens]) {
            tw.elapsed += dt;
            const t = tw.duration <= 0 ? 1 : Math.min(1, tw.elapsed / tw.duration);
            tw.update(tw.easing(t), t);
            if (t >= 1) done.push(tw);
        }
        if (done.length) {
            this.tweens = this.tweens.filter(tw => !done.includes(tw));
            for (const tw of done) tw.resolve(true);
        }
    }

    /**
     * Runs `update(easedK, rawT)` every frame for `seconds`. Resolves true when
     * it finishes, false when cancelled; callers stop on false.
     */
    tween(seconds: number, update: (k: number, t: number) => void, easing: Ease = ease.outCubic): Promise<boolean> {
        const duration = seconds * this.timeScale;
        if (duration <= 0.001) {
            update(easing(1), 1);
            return Promise.resolve(true);
        }
        return new Promise(resolve => {
            this.tweens.push({ elapsed: 0, duration, update, easing, resolve });
        });
    }

    wait(seconds: number): Promise<boolean> {
        return this.tween(seconds, () => undefined, ease.linear);
    }

    cancelAll(): void {
        const tweens = this.tweens;
        this.tweens = [];
        this.generation++;
        for (const tw of tweens) tw.resolve(false);
    }
}
