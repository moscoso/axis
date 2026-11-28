import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import {
    FORCE_EASINGS,
    FORCE_TUNING_RANGES,
    ForceDemo,
    ForceEasing,
    forceTuning,
    ForceTuning,
} from '../world/force-tuning';

type NumberKey = { [K in keyof ForceTuning]: ForceTuning[K] extends number ? K : never }[keyof ForceTuning];

/** The panel's groups of sliders, in order. */
const GROUPS: { title: string; keys: NumberKey[] }[] = [
    { title: 'Marble', keys: ['marbleRadius', 'hoverHeight', 'coreIntensity', 'swirlSpeed', 'transparency', 'roughness', 'veinIntensity'] },
    { title: 'Track', keys: ['trackWidth', 'trackDepth', 'trackLength', 'trimThickness'] },
    { title: 'Energy', keys: ['glow', 'particles'] },
    { title: 'Motion', keys: ['moveSeconds'] },
    { title: 'Label', keys: ['labelSize', 'labelOffset'] },
];

const DEMOS: { demo: ForceDemo; label: string }[] = [
    { demo: 'one', label: 'Move 1' },
    { demo: 'two', label: 'Move 2' },
    { demo: 'cross', label: 'Cross 0' },
    { demo: 'seize', label: 'Take lead' },
    { demo: 'victory', label: 'Victory' },
];

/**
 * A visual debug panel for the Force track (open with \` or ?debug): every
 * look-and-feel value, live, kept in localStorage, with reset, export and
 * import, and buttons that play the track's animations on their own. None
 * of it touches the game.
 */
@Component({
    selector: 'app-hud-force-debug',
    standalone: true,
    template: `
        <header>
            <b>Force track · debug</b>
            <button type="button" aria-label="Close" (click)="closed.emit()">×</button>
        </header>
        <section class="demos">
            @for (d of demos; track d.demo) {
                <button type="button" (click)="play(d.demo)">{{ d.label }}</button>
            }
        </section>
        @for (g of groups; track g.title) {
            <h4>{{ g.title }}</h4>
            @for (k of g.keys; track k) {
                <label>
                    <span>{{ ranges[k]!.label }}</span>
                    <input type="range" [min]="ranges[k]!.min" [max]="ranges[k]!.max" [step]="ranges[k]!.step" [value]="t()[k]" (input)="setNumber(k, $event)" />
                    <output>{{ t()[k] }}</output>
                </label>
            }
            @if (g.title === 'Motion') {
                <label>
                    <span>Easing</span>
                    <select (change)="setEasing($event)">
                        @for (e of easings; track e) {
                            <option [value]="e" [selected]="t().moveEasing === e">{{ e }}</option>
                        }
                    </select>
                </label>
            }
        }
        <h4>Colors</h4>
        <label><span>Light energy</span><input type="color" [value]="t().lightColor" (input)="setColor('lightColor', $event)" /></label>
        <label><span>Dark energy</span><input type="color" [value]="t().darkColor" (input)="setColor('darkColor', $event)" /></label>
        <section class="io">
            <button type="button" (click)="reset()">Reset</button>
            <button type="button" (click)="copy()">{{ copied() ? 'Copied' : 'Export' }}</button>
            <button type="button" (click)="importing.set(!importing())">Import</button>
        </section>
        @if (importing()) {
            <textarea #json rows="5" placeholder="Paste exported JSON"></textarea>
            <button type="button" (click)="load(json.value)">Apply</button>
            @if (bad()) {
                <p class="bad">That isn't tuning JSON.</p>
            }
        }
    `,
    styles: `
        :host {
            position: fixed; right: 12px; top: 64px; z-index: 40; width: 270px; max-height: calc(100vh - 80px); overflow: auto;
            padding: 10px 12px; border-radius: 10px; background: rgba(8, 9, 18, 0.92); color: #d9dcef;
            font: 500 11px/1.3 Oxanium, system-ui, sans-serif; box-shadow: inset 0 0 0 1px #3a3550, 0 10px 30px #0008;
            pointer-events: auto;
        }
        header { display: flex; justify-content: space-between; align-items: center; color: #ffd9a0; }
        h4 { margin: 10px 0 4px; font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; color: #9a8fd0; }
        label { display: grid; grid-template-columns: 96px 1fr 38px; align-items: center; gap: 6px; margin: 3px 0; }
        input[type='range'], select, textarea { width: 100%; }
        input[type='color'] { width: 44px; height: 20px; padding: 0; border: 0; background: none; }
        output { text-align: right; font-variant-numeric: tabular-nums; }
        button { font: inherit; color: inherit; background: #1d1b30; border: 1px solid #3a3550; border-radius: 6px; padding: 3px 7px; cursor: pointer; }
        button:hover { border-color: #8f7bff; }
        .demos, .io { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
        textarea { margin: 6px 0 4px; font: 10px monospace; background: #0c0d18; color: inherit; border: 1px solid #3a3550; }
        .bad { color: #ff8a7a; margin: 4px 0 0; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudForceDebug {
    readonly closed = output<void>();
    readonly t = signal<ForceTuning>({ ...forceTuning.value });
    readonly copied = signal(false);
    readonly importing = signal(false);
    readonly bad = signal(false);
    readonly groups = GROUPS;
    readonly demos = DEMOS;
    readonly ranges = FORCE_TUNING_RANGES;
    readonly easings = Object.keys(FORCE_EASINGS) as ForceEasing[];

    constructor() {
        const off = forceTuning.subscribe(t => this.t.set({ ...t }));
        inject(DestroyRef).onDestroy(off);
    }

    setNumber(key: NumberKey, e: Event): void {
        forceTuning.set({ [key]: Number((e.target as HTMLInputElement).value) });
    }

    setEasing(e: Event): void {
        forceTuning.set({ moveEasing: (e.target as HTMLSelectElement).value as ForceEasing });
    }

    setColor(key: 'lightColor' | 'darkColor', e: Event): void {
        forceTuning.set({ [key]: (e.target as HTMLInputElement).value });
    }

    play(demo: ForceDemo): void {
        forceTuning.demo(demo);
    }

    reset(): void {
        forceTuning.reset();
    }

    async copy(): Promise<void> {
        const json = forceTuning.export();
        try {
            await navigator.clipboard.writeText(json);
        } catch {
            // No clipboard: offer the file instead.
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
            a.download = 'force-tuning.json';
            a.click();
            URL.revokeObjectURL(a.href);
        }
        this.copied.set(true);
        setTimeout(() => this.copied.set(false), 1200);
    }

    load(json: string): void {
        const ok = forceTuning.import(json);
        this.bad.set(!ok);
        if (ok) this.importing.set(false);
    }
}
