import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MeridianController } from '../meridian.controller';

/** The game log, newest first, with the seed for reproducing a game. */
@Component({
    selector: 'app-meridian-log',
    standalone: true,
    template: `
        @if (embedded()) {
            <ol reversed class="hud">
                @for (entry of game.log(); track $index) {
                    <li [attr.data-side]="entry.player">{{ entry.text }}</li>
                }
            </ol>
        } @else {
            <section class="panel log">
                <h2>Log <small>seed {{ game.seed() }}</small></h2>
                <ol reversed>
                    @for (entry of game.log(); track $index) {
                        <li [attr.data-side]="entry.player">{{ entry.text }}</li>
                    }
                </ol>
            </section>
        }
    `,
    styles: `
        @use '../meridian-hud' as hud;

        :host { display: block; }
        .panel { @include hud.panel; }
        .log ol {
            margin: 0;
            padding: 0 0 0 30px;
            max-height: var(--log-height, 260px);
            overflow-y: auto;
            font-size: 0.8rem;
            line-height: 1.45;
            color: rgba(255, 255, 255, 0.8);
        }
        .log li[data-side='light'] { color: var(--color-light); }
        .log li[data-side='dark'] { color: var(--color-dark); }

        // The 3D HUD supplies its own frame and heading.
        .hud {
            margin: 0;
            padding: 0 4px 0 26px;
            max-height: var(--log-height, 260px);
            overflow-y: auto;
            font-size: 0.74rem;
            line-height: 1.45;
            color: rgba(236, 230, 214, 0.6);
            li { padding: 3px 0; border-top: 1px solid rgba(214, 198, 160, 0.08); }
            li::marker { color: rgba(216, 182, 115, 0.6); }
            [data-side='light'] { color: color-mix(in srgb, var(--color-light) 88%, transparent); }
            [data-side='dark'] { color: var(--color-dark); }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianLog {
    readonly game = inject(MeridianController);
    /** Just the entries, for a host (the 3D HUD) that draws its own frame and heading. */
    readonly embedded = input(false);
}
