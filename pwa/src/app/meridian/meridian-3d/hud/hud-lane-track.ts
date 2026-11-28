import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * A small horizontal track, Dark's end on the left and Light's on the right:
 * the Force (the engine's Rift). The marker sits at `value`; when a preview moves
 * it, a hollow ghost stays at `current`. Decorative: callers label it.
 */
@Component({
    selector: 'app-hud-lane-track',
    standalone: true,
    template: `
        @for (v of slots(); track v) {
            <i
                [class.mid]="v === 0"
                [class.dark]="v === ends().dark"
                [class.light]="v === ends().light"
                [class.at]="v === value()"
                [class.was]="v === current() && current() !== value()"></i>
        }
    `,
    styles: `
        :host {
            display: flex;
            align-items: center;
            gap: 2px;
            height: 18px;
            padding: 0 2px;
            border-radius: 4px;
            background: rgba(0, 0, 0, 0.35);
            box-shadow: inset 0 0 0 1px rgba(214, 198, 160, 0.14);
        }
        i {
            flex: 1;
            height: 6px;
            border-radius: 1px;
            background: rgba(255, 255, 255, 0.1);
            transition: background 150ms ease, transform 150ms ease;
        }
        .mid { height: 12px; background: rgba(216, 182, 115, 0.45); }
        .dark { background: color-mix(in srgb, var(--color-dark) 45%, transparent); }
        .light { background: color-mix(in srgb, var(--color-light) 40%, transparent); }
        .was { box-shadow: inset 0 0 0 1px var(--el, #fff); background: transparent; }
        .at {
            height: 12px;
            background: var(--el, #fff);
            transform: rotate(45deg) scale(0.75);
            flex: 0 0 12px;
            margin: 0 2px;
            box-shadow: 0 0 8px var(--el, #fff);
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudLaneTrack {
    /** Positions from Dark's end to Light's, e.g. −3 … 3. */
    readonly slots = input.required<number[]>();
    readonly value = input.required<number>();
    readonly current = input<number | null>(null);

    readonly ends = computed(() => ({ dark: this.slots()[0], light: this.slots().at(-1) }));
}
