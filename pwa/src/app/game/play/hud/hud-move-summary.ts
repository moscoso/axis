import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Axis } from 'axis-models';
import { MoveSummary } from './hud-text';

/** A move and its consequences as a line of chips: "Seeds a Core on B2 with Fire · 3 allies draw in · no rays", "Hacks C3 · the Rune is voided · Force → Light 1". */
@Component({
    selector: 'app-hud-move-summary',
    standalone: true,
    template: `
        @if (summary(); as m) {
            @if (showAction()) {
                <p class="action" [attr.data-side]="m.player">
                    @if (showSide() && m.player) {
                        <b>{{ sideName(m.player) }}</b> {{ m.action.charAt(0).toLowerCase() + m.action.slice(1) }}
                    } @else {
                        {{ m.action }}
                    }
                </p>
            }
            @if (m.chips.length) {
                <ul>
                    @for (c of m.chips; track $index) {
                        <li [class.strong]="c.strong" [style.--el]="c.color">{{ c.text }}</li>
                    }
                </ul>
            }
        }
    `,
    styles: `
        :host { display: block; }
        .action { margin: 0 0 6px; font-size: 0.86rem; font-weight: 600; color: #f3ecdc; }
        b { margin-right: 4px; color: var(--side, inherit); }
        [data-side='light'] { --side: var(--color-light); }
        [data-side='dark'] { --side: var(--color-dark); }
        ul { display: flex; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; }
        li {
            padding: 2px 8px;
            border-radius: 999px;
            border: 1px solid color-mix(in srgb, var(--el, #d6c6a0) 40%, transparent);
            background: color-mix(in srgb, var(--el, #d6c6a0) 10%, rgba(0, 0, 0, 0.3));
            font-size: 0.72rem;
            line-height: 1.5;
            color: rgba(243, 236, 220, 0.88);
        }
        .strong { color: #fff; font-weight: 700; border-color: color-mix(in srgb, var(--el, #d8b673) 75%, transparent); }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudMoveSummary {
    readonly summary = input<MoveSummary | null>(null);
    /** Start with who moved ("Dark seeds …"), for the last move rather than your own preview. */
    readonly showSide = input(false);
    /** The action's line; off where its words are already there (a log line). */
    readonly showAction = input(true);

    readonly sideName = Axis.sideName;
}
