import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * A dialog's row of buttons with its main action in the middle: what is
 * marked `barStart` sits at the left, what is marked `barEnd` at the right,
 * and everything else in the center. The main action stays centered whatever
 * the sides hold. Where the bar is too narrow for all three side by side (a
 * phone, or a small dialog) the main action takes the first row to itself.
 */
@Component({
    selector: 'app-launch-bar',
    standalone: true,
    template: `
        <div class="bar">
            <div class="side"><ng-content select="[barStart]" /></div>
            <div class="main"><ng-content /></div>
            <div class="side end"><ng-content select="[barEnd]" /></div>
        </div>
    `,
    styles: `
        /* flex: it fills the dialog's row of buttons. A container, so the bar lays itself out by its own width. */
        :host { flex: 1; display: block; container-type: inline-size; }
        .bar { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; }
        .side { display: flex; gap: 10px; }
        .end { justify-content: flex-end; }
        .main { display: grid; }
        @container (max-width: 560px) {
            .bar { grid-template-columns: 1fr 1fr; }
            .main { grid-column: 1 / -1; grid-row: 1; }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LaunchBar {}
