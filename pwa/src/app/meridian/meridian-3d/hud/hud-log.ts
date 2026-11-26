import { ChangeDetectionStrategy, Component, inject, model } from '@angular/core';
import { MeridianController } from '../../meridian.controller';
import { MeridianLog } from '../../meridian-log/meridian-log';

/** The game log as a collapsible panel: a slim heading until opened. */
@Component({
    selector: 'app-hud-log',
    standalone: true,
    imports: [MeridianLog],
    template: `
        <section class="log" [class.open]="open()">
            <button type="button" class="head" [attr.aria-label]="'Log, seed ' + game.seed()" [attr.aria-expanded]="open()" aria-controls="hud-log-entries" (click)="open.set(!open())">
                <span class="material-symbols-outlined" aria-hidden="true">receipt_long</span>
                <span class="label">Log</span>
                <small>seed {{ game.seed() }}</small>
                <span class="material-symbols-outlined chevron" aria-hidden="true">expand_less</span>
            </button>
            @if (open()) {
                <app-meridian-log id="hud-log-entries" [embedded]="true"></app-meridian-log>
            }
        </section>
    `,
    styles: `
        @use '../../meridian-hud' as hud;

        :host { display: block; }
        .log { @include hud.glass(12px); background: rgba(7, 9, 20, 0.8); box-shadow: none; overflow: hidden; }
        .head {
            display: flex;
            align-items: center;
            gap: 8px;
            width: 100%;
            min-height: 40px;
            padding: 0 12px;
            border: 0;
            background: none;
            color: hud.$dim;
            cursor: pointer;
            .material-symbols-outlined { font-size: 18px; }
            &:hover { color: #fff; }
            &:focus-visible { outline: 2px solid hud.$gold; outline-offset: -2px; }
        }
        .label { @include hud.label; }
        small { font-size: 0.66rem; letter-spacing: 0.04em; }
        .chevron { margin-left: auto; transition: transform 150ms ease; }
        .open .chevron { transform: rotate(180deg); }
        app-meridian-log { padding: 0 8px 10px; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudLog {
    readonly game = inject(MeridianController);
    readonly open = model(false);
}
