import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MeridianController } from '../meridian.controller';

/** The game log, newest first, with the seed for reproducing a game. */
@Component({
    selector: 'app-meridian-log',
    standalone: true,
    template: `
        <section class="panel log">
            <h2>Log <small>seed {{ game.seed() }}</small></h2>
            <ol reversed>
                @for (entry of game.log(); track $index) {
                    <li [attr.data-side]="entry.player">{{ entry.text }}</li>
                }
            </ol>
        </section>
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
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianLog {
    readonly game = inject(MeridianController);
}
