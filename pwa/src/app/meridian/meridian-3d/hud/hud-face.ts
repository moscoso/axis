import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Meridian } from 'axis-models';
import { ICON } from './hud-text';

/**
 * A die face's symbol at the current font size: the Material symbol for the
 * elements and sides, and a drawn yin-yang for v3.5's Wild (one half filled
 * in the current color, each half holding an eye of the other).
 */
@Component({
    selector: 'app-hud-face',
    standalone: true,
    template: `
        @if (face() === 'wild') {
            <svg viewBox="-12 -12 24 24" aria-hidden="true">
                <circle r="10.2" fill="none" stroke="currentColor" stroke-width="1.6" />
                <path d="M0-10A10 10 0 0 1 0 10A5 5 0 0 1 0 0A5 5 0 0 0 0-10Z" fill="currentColor" />
                <circle cy="-5" r="1.7" fill="currentColor" />
                <circle cy="5" r="1.7" class="eye" />
            </svg>
        } @else {
            <span class="material-symbols-outlined" aria-hidden="true">{{ icon[face()] }}</span>
        }
    `,
    styles: `
        :host { display: inline-grid; place-items: center; line-height: 1; }
        svg { width: 0.9em; height: 0.9em; }
        .eye { fill: var(--face-hole, #0b0d1c); }
        .material-symbols-outlined { font-size: inherit; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudFace {
    readonly face = input.required<Meridian.Face>();
    readonly icon = ICON;
}
