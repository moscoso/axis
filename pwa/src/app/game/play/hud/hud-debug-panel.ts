import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, output, signal } from '@angular/core';
import { actionButtonTuning } from '../world/action-button-tuning';
import { ForceDemo, forceTuning } from '../world/force-tuning';
import { TuningStore } from '../world/tuning-store';

type AnyStore = TuningStore<Record<string, unknown>>;

interface Tab {
    id: string;
    title: string;
    store: AnyStore;
    /** The sliders, in groups. */
    groups: { title: string; keys: string[] }[];
    demos?: { demo: ForceDemo; label: string }[];
}

const TABS: Tab[] = [
    {
        id: 'force',
        title: 'Force track',
        store: forceTuning as unknown as AnyStore,
        groups: [
            { title: 'Marble', keys: ['marbleRadius', 'hoverHeight', 'coreIntensity', 'swirlSpeed', 'transparency', 'roughness', 'veinIntensity'] },
            { title: 'Track', keys: ['trackStyle', 'trackLength', 'helixWidth', 'stairRise', 'trackWidth', 'trackDepth', 'trimThickness'] },
            { title: 'Energy', keys: ['glow', 'particles'] },
            { title: 'Motion', keys: ['moveSeconds', 'moveEasing'] },
            { title: 'Label', keys: ['labelSize', 'labelOffset'] },
        ],
        demos: [
            { demo: 'one', label: 'Move 1' },
            { demo: 'two', label: 'Move 2' },
            { demo: 'cross', label: 'Cross 0' },
            { demo: 'seize', label: 'Take lead' },
            { demo: 'victory', label: 'Victory' },
        ],
    },
    {
        id: 'button',
        title: 'Action button',
        store: actionButtonTuning as unknown as AnyStore,
        groups: [
            { title: 'Preview', keys: ['sample'] },
            { title: 'Position and size', keys: ['y', 'dx', 'width', 'height'] },
            { title: 'Look', keys: ['glow', 'type', 'speed'] },
        ],
    },
];

/**
 * The visual debug panel (open with \` or ?debug): every look-and-feel value
 * of the Force track and the action button, live, kept in localStorage, with
 * reset, export and import per tab, and the Force track's animation
 * previews. None of it touches the game.
 */
@Component({
    selector: 'app-hud-debug-panel',
    standalone: true,
    template: `
        <header>
            <nav>
                @for (t of tabs; track t.id) {
                    <button type="button" [class.on]="t.id === tab().id" (click)="open(t.id)">{{ t.title }}</button>
                }
            </nav>
            <button type="button" aria-label="Close" (click)="closed.emit()">×</button>
        </header>
        @if (tab().demos; as demos) {
            <section class="row">
                @for (d of demos; track d.demo) {
                    <button type="button" (click)="play(d.demo)">{{ d.label }}</button>
                }
            </section>
        }
        @for (g of tab().groups; track g.title) {
            <h4>{{ g.title }}</h4>
            @for (k of g.keys; track k) {
                @if (schema().numbers[k]; as r) {
                    <label>
                        <span>{{ r.label }}</span>
                        <input type="range" [min]="r.min" [max]="r.max" [step]="r.step" [value]="values()[k]" (input)="setNumber(k, $event)" />
                        <output>{{ values()[k] }}</output>
                    </label>
                } @else if (schema().choices?.[k]; as c) {
                    <label>
                        <span>{{ c.label }}</span>
                        <select (change)="setText(k, $event)">
                            @for (o of c.options; track o) {
                                <option [value]="o" [selected]="values()[k] === o">{{ o }}</option>
                            }
                        </select>
                    </label>
                }
            }
        }
        @if (colors().length) {
            <h4>Colors</h4>
            @for (c of colors(); track c.key) {
                <label><span>{{ c.label }}</span><input type="color" [value]="values()[c.key]" (input)="setText(c.key, $event)" /></label>
            }
        }
        <section class="row">
            <button type="button" (click)="tab().store.reset()">Reset</button>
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
            position: fixed; right: 12px; top: 64px; z-index: 40; width: 276px; max-height: calc(100vh - 80px); overflow: auto;
            padding: 10px 12px; border-radius: 10px; background: rgba(8, 9, 18, 0.94); color: #d9dcef;
            font: 500 11px/1.3 Oxanium, system-ui, sans-serif; box-shadow: inset 0 0 0 1px #3a3550, 0 10px 30px #0008;
            pointer-events: auto;
        }
        header, nav { display: flex; gap: 4px; align-items: center; }
        header { justify-content: space-between; }
        nav .on { border-color: #ffd9a0; color: #ffd9a0; }
        h4 { margin: 10px 0 4px; font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; color: #9a8fd0; }
        label { display: grid; grid-template-columns: 104px 1fr 38px; align-items: center; gap: 6px; margin: 3px 0; }
        input[type='range'], select, textarea { width: 100%; }
        input[type='color'] { width: 44px; height: 20px; padding: 0; border: 0; background: none; }
        output { text-align: right; font-variant-numeric: tabular-nums; }
        button { font: inherit; color: inherit; background: #1d1b30; border: 1px solid #3a3550; border-radius: 6px; padding: 3px 7px; cursor: pointer; }
        button:hover { border-color: #8f7bff; }
        .row { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
        textarea { margin: 6px 0 4px; font: 10px monospace; background: #0c0d18; color: inherit; border: 1px solid #3a3550; }
        .bad { color: #ff8a7a; margin: 4px 0 0; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudDebugPanel {
    readonly closed = output<void>();
    readonly tabs = TABS;
    readonly tab = signal<Tab>(TABS[0]);
    /** The open tab's values, kept current. */
    readonly values = signal<Record<string, unknown>>({ ...TABS[0].store.value });
    readonly schema = computed(() => this.tab().store.schema);
    readonly colors = computed(() => Object.entries(this.schema().colors ?? {}).map(([key, label]) => ({ key, label: label as string })));
    readonly copied = signal(false);
    readonly importing = signal(false);
    readonly bad = signal(false);
    private off: () => void = () => undefined;

    constructor() {
        this.watch();
        inject(DestroyRef).onDestroy(() => this.off());
    }

    open(id: string): void {
        this.tab.set(TABS.find(t => t.id === id) ?? TABS[0]);
        this.importing.set(false);
        this.watch();
    }

    private watch(): void {
        this.off();
        const store = this.tab().store;
        this.values.set({ ...store.value });
        this.off = store.subscribe(v => this.values.set({ ...v }));
    }

    setNumber(key: string, e: Event): void {
        this.tab().store.set({ [key]: Number((e.target as HTMLInputElement).value) });
    }

    setText(key: string, e: Event): void {
        this.tab().store.set({ [key]: (e.target as HTMLInputElement | HTMLSelectElement).value });
    }

    play(demo: ForceDemo): void {
        forceTuning.demo(demo);
    }

    async copy(): Promise<void> {
        const json = this.tab().store.export();
        try {
            await navigator.clipboard.writeText(json);
        } catch {
            // No clipboard: offer the file instead.
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
            a.download = `${this.tab().id}-tuning.json`;
            a.click();
            URL.revokeObjectURL(a.href);
        }
        this.copied.set(true);
        setTimeout(() => this.copied.set(false), 1200);
    }

    load(json: string): void {
        const ok = this.tab().store.import(json);
        this.bad.set(!ok);
        if (ok) this.importing.set(false);
    }
}
