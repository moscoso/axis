import { ChangeDetectionStrategy, Component, computed, inject, model } from '@angular/core';
import { GameController } from '../../game.controller';
import { GameLog } from '../../game-log/game-log';
import { HudMoveSummary } from './hud-move-summary';
import { summarize } from './hud-text';

/**
 * The game log as a collapsible panel. Closed, a slim heading over the last
 * move (who, what, and what it did); open, every line, each move's opening
 * to what it did, the newest open.
 */
@Component({
    selector: 'app-hud-log',
    standalone: true,
    imports: [GameLog, HudMoveSummary],
    template: `
        <section class="log" [class.open]="open()">
            <button type="button" class="head" [attr.aria-label]="'Log, seed ' + game.seed()" [attr.aria-expanded]="open()" aria-controls="hud-log-entries" (click)="open.set(!open())">
                <span class="material-symbols-outlined" aria-hidden="true">receipt_long</span>
                <span class="label">Log</span>
                <small>seed {{ game.seed() }}</small>
                <span class="material-symbols-outlined chevron" aria-hidden="true">expand_less</span>
            </button>
            @if (open()) {
                <app-game-log id="hud-log-entries" [embedded]="true"></app-game-log>
            } @else if (last(); as m) {
                <app-hud-move-summary class="last" aria-label="Last move" [summary]="m" [showSide]="true"></app-hud-move-summary>
            }
        </section>
    `,
    styles: `
        @use '../../hud' as hud;

        :host { display: block; }
        .log { @include hud.glass(12px); background: var(--hud-log); box-shadow: none; overflow: hidden; }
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
        app-game-log { padding: 0 8px 10px; }
        .last { padding: 0 12px 10px; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudLog {
    readonly game = inject(GameController);
    readonly open = model(false);

    /** The last move, pick or move, with what it did. */
    readonly last = computed(() => summarize(this.game.state()?.lastEvents));
}
