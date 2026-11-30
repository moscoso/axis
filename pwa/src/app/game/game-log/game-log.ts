import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Axis, PlayerSide } from 'axis-models';
import { GameController } from '../game.controller';
import { HudMoveSummary } from '../play/hud/hud-move-summary';
import { MoveSummary, summarize } from '../play/hud/hud-text';

/** A line of the log, and for the line that made a move, what that move did. */
interface Entry {
    id: string;
    player: PlayerSide | null;
    text: string;
    summary: MoveSummary | null;
}

/**
 * The game log, newest first, with the seed for reproducing a game. A move's
 * line opens to show what the move did (the same chips as the last move's);
 * the newest move's is open until another is chosen.
 */
@Component({
    selector: 'app-game-log',
    standalone: true,
    imports: [HudMoveSummary, NgTemplateOutlet],
    template: `
        <ng-template #list>
            @for (e of entries(); track e.id) {
                <li [attr.data-side]="e.player" [class.cycle]="!e.player">
                    @if (e.summary) {
                        <button type="button" class="line" [class.open]="e.id === openId()" [attr.aria-expanded]="e.id === openId()" (click)="toggle(e.id)">{{ e.text }}</button>
                        @if (e.id === openId()) {
                            <app-hud-move-summary class="chips" [summary]="e.summary" [showAction]="false"></app-hud-move-summary>
                        }
                    } @else {
                        {{ e.text }}
                    }
                </li>
            }
        </ng-template>
        @if (embedded()) {
            <ol reversed class="hud">
                <ng-container *ngTemplateOutlet="list"></ng-container>
            </ol>
        } @else {
            <section class="panel log">
                <h2>Log <small>seed {{ game.seed() }}</small></h2>
                <ol reversed>
                    <ng-container *ngTemplateOutlet="list"></ng-container>
                </ol>
            </section>
        }
    `,
    styles: `
        @use '../hud' as hud;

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
            // A new cycle: a quiet divider between the moves.
            .cycle { color: rgba(236, 230, 214, 0.42); font-style: italic; }
        }

        // A move's line: a click opens what it did under it.
        .line {
            display: block;
            width: 100%;
            margin: 0;
            padding: 0;
            border: 0;
            background: none;
            color: inherit;
            font: inherit;
            text-align: left;
            cursor: pointer;
            &:hover, &.open { color: #fff; }
            &:hover { text-decoration: underline dotted color-mix(in srgb, currentColor 50%, transparent); text-underline-offset: 3px; }
            &:focus-visible { outline: 2px solid hud.$gold; outline-offset: 1px; border-radius: 3px; }
        }
        .chips { margin: 4px 0 2px; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameLog {
    readonly game = inject(GameController);
    /** Just the entries, for a host (the 3D HUD) that draws its own frame and heading. */
    readonly embedded = input(false);

    /**
     * Every line so far, newest first, a move at a time: each state's events
     * give its lines (the same as the whole game's events at once would), and
     * the first line a side made carries that move's summary when it did more
     * than its words say. Undo truncates it with the history.
     */
    readonly entries = computed<Entry[]>(() => {
        const out: Entry[] = [];
        this.game.history().forEach((s, i) => {
            const summary = summarize(s.lastEvents);
            let made = false;
            Axis.logOf(s.lastEvents).forEach((line, k) => {
                const move = !made && !!line.player;
                if (move) made = true;
                out.push({ id: `${i}.${k}`, player: line.player, text: line.text, summary: move && summary?.chips.length ? summary : null });
            });
        });
        return out.reverse();
    });

    /** The line the player opened (and how long the history was then), or closed ('' for none). */
    private readonly chosen = signal<{ id: string; at: number } | null>(null);

    /** The open line: the player's choice for this position, or else the newest move, if it did more than its words. */
    readonly openId = computed(() => {
        const at = this.game.history().length;
        const chosen = this.chosen();
        if (chosen && chosen.at === at) return chosen.id;
        const newest = this.entries().find(e => e.id.startsWith(`${at - 1}.`) && e.summary);
        return newest?.id ?? '';
    });

    toggle(id: string): void {
        this.chosen.set({ id: this.openId() === id ? '' : id, at: this.game.history().length });
    }
}
