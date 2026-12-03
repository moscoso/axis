import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Axis } from 'axis-models';
import { GameController, tapBy } from '../../game.controller';
import { Move, MOVE_UI, pullForce } from '../../moves';
import { FORCE_COLOR, markColor } from '../world/mark-colors';
import { MoveGuide } from './move-guide';

/**
 * The move chooser: when the staged square offers more than one move (your
 * piece can Grow or be Pulled, or Spin), a row of them hangs over the square,
 * each saying what it gives. The staged one is lit, and choosing it makes it;
 * choosing another stages that one instead (a click makes it at once). The
 * stage places it over the square as the camera moves.
 */
@Component({
    selector: 'app-hud-square-chooser',
    standalone: true,
    imports: [MoveGuide],
    template: `
        @if (game.chooser(); as c) {
            <div class="chooser" role="group" aria-label="The moves on this square">
                @for (m of c.moves; track m.id) {
                    <button
                        type="button"
                        class="opt"
                        [class.on]="m.id === c.staged.id"
                        [style.--el]="color(m)"
                        [attr.aria-pressed]="m.id === c.staged.id"
                        [title]="m.id === c.staged.id ? 'Make this move' : 'Choose this move'"
                        (click)="choose(m, c.staged, $event)">
                        <app-move-guide [kind]="m.kind" [mini]="true" [size]="16"></app-move-guide>
                        <span>{{ label(m) }}</span>
                        @if (m.id === c.staged.id) {
                            <span class="material-symbols-outlined go" aria-hidden="true">check</span>
                        }
                    </button>
                }
            </div>
        }
    `,
    styles: `
        :host { position: fixed; left: 0; top: 0; z-index: 2; pointer-events: none; visibility: hidden; will-change: transform; }
        .chooser {
            display: flex;
            gap: 6px;
            transform: translate(-50%, calc(-100% - 12px));
            pointer-events: auto;
            white-space: nowrap;
        }
        .opt {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 34px;
            padding: 0 12px 0 9px;
            border-radius: 999px;
            border: 1px solid color-mix(in srgb, var(--el) 45%, transparent);
            background: color-mix(in srgb, #0b0d18 86%, var(--el));
            color: #e9ecf5;
            font: 600 0.78rem/1 inherit;
            letter-spacing: 0.02em;
            box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
            cursor: pointer;
        }
        .opt:hover, .opt:focus-visible { border-color: var(--el); outline: none; }
        .opt.on { border-color: var(--el); background: color-mix(in srgb, #0b0d18 70%, var(--el)); color: #fff; }
        .go { font-size: 16px; color: var(--el); }
        @media (max-width: 560px) {
            .opt { height: 32px; padding: 0 10px 0 8px; font-size: 0.72rem; }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudSquareChooser {
    readonly game = inject(GameController);

    /** The move's color: a Pull the Force's gold, any other its mark's. */
    color(m: Move): string {
        return m.kind === 'pull' ? FORCE_COLOR : (markColor(MOVE_UI[m.kind].mark) ?? '#ffffff');
    }

    /** What the move gives, in a few words, and the dice it spends: "Grow → Core · Fire", "Pull +3 · Spin". */
    label(m: Move): string {
        const s = this.game.state();
        if (!s) return MOVE_UI[m.kind].verb;
        const faces = m.dice.map(id => Axis.faceName(s.dice.find(d => d.id === id)?.face ?? 'wild')).join(' + ');
        const piece = m.target ? s.board[m.target.row][m.target.col].piece : null;
        switch (m.kind) {
            case 'grow':
                return piece?.tier === 'atom' ? `Grow · rays warp · ${faces}` : `Grow → ${Axis.TIER_NAME[Axis.tierUp(piece?.tier ?? 'rune') ?? 'atom']} · ${faces}`;
            case 'pull':
                return `Pull +${pullForce(s, m)} · ${faces}`;
            case 'nuke':
                return `Nuke +${m.target ? Axis.nukeForceOf(s, m.target) : 0} · ${faces}`;
            case 'spin':
                return `Spin${m.dice.length === 2 ? ' a half turn' : ''} · ${faces}`;
            case 'seed':
                return `Seed ${Axis.TIER_NAME[Axis.seedOf(s, s.turn, m.target!).tier]} · ${faces}`;
        }
    }

    /** The staged move: make it. Another: stage it instead (a click makes it at once, unless clicks confirm). */
    choose(m: Move, staged: Move, e: Event): void {
        if (m.id === staged.id) this.game.confirm();
        else this.game.play(m.action, tapBy(e));
    }
}
