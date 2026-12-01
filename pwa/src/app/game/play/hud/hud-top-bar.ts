import { ChangeDetectionStrategy, Component, computed, inject, input, model, output } from '@angular/core';
import { Axis } from 'axis-models';
import { GameController } from '../../game.controller';
import { ICON } from './hud-text';
import { THEMES, ThemeId } from '../world/theme';

/** The 3D HUD's header: the AXIS wordmark, cycle, phase and turn, and the page's buttons. */
@Component({
    selector: 'app-hud-top-bar',
    standalone: true,
    template: `
        <header class="top">
            <div class="brand">
                <h1 class="mark">AXIS</h1>
            </div>

            @if (game.state(); as s) {
                <div class="status">
                    <span class="cycle">Cycle <b>{{ s.cycle }}</b></span>
                    <span class="phase" [class.over]="s.phase === 'game-over'">{{ phase() }}</span>
                    @if (order(); as o) {
                        <ol class="order" [attr.aria-label]="o.label">
                            @for (p of o.turns; track $index) {
                                <li [attr.data-side]="p.side" [class.done]="p.done" [class.now]="p.now" [title]="p.title">
                                    <span class="material-symbols-outlined" aria-hidden="true">{{ icon[p.side] }}</span>
                                </li>
                            }
                        </ol>
                    }
                    @if (s.phase === 'game-over') {
                        <span class="result">{{ game.resultText() }}</span>
                    } @else {
                        <span class="turn" [attr.data-side]="s.turn">
                            <span class="material-symbols-outlined" aria-hidden="true">{{ icon[s.turn] }}</span>
                            {{ game.sideName(s.turn) }}<span class="tm">to move</span>
                            @if (turnWho(); as who) {
                                <small>{{ who }}</small>
                            }
                        </span>
                    }
                </div>
            }

            <nav class="actions" aria-label="Game">
                <button type="button" class="btn" title="Top view: look straight down on the board" aria-label="Top view" [attr.aria-pressed]="topView()" (click)="topView.set(!topView())">
                    <span class="material-symbols-outlined" aria-hidden="true">{{ topView() ? 'view_in_ar' : 'grid_view' }}</span><span class="lbl">{{ topView() ? '3D' : 'Top' }}</span>
                </button>
                <button type="button" class="btn turn" title="Turn the view a quarter round the board (or right-drag to orbit it; double right-click to put it back)" aria-label="Turn the view" (click)="turnView.emit()">
                    <span class="material-symbols-outlined" aria-hidden="true">3d_rotation</span><span class="lbl">Turn</span>
                </button>
                <button type="button" class="btn" [title]="'Theme: ' + themeInfo().name + ' (switch to ' + nextTheme().name + ')'" aria-label="Theme" (click)="theme.set(nextTheme().id)">
                    <span class="material-symbols-outlined" aria-hidden="true">{{ themeInfo().icon }}</span><span class="lbl">{{ themeInfo().name }}</span>
                </button>
                <button type="button" class="btn" title="Fast animations" aria-label="Fast animations" [attr.aria-pressed]="fast()" (click)="fast.set(!fast())">
                    <span class="material-symbols-outlined" aria-hidden="true">fast_forward</span><span class="lbl">Fast</span>
                </button>
                <button
                    type="button"
                    class="btn"
                    [title]="game.confirmClicks() ? 'Clicks confirm: a first click picks a move, a second makes it' : 'A click makes the move (turn on to confirm clicks; taps always ask twice)'"
                    aria-label="Confirm clicks"
                    [attr.aria-pressed]="game.confirmClicks()"
                    (click)="game.setConfirmClicks(!game.confirmClicks())">
                    <span class="material-symbols-outlined" aria-hidden="true">{{ game.confirmClicks() ? 'done_all' : 'ads_click' }}</span>
                </button>
                <button type="button" class="btn" title="Sound" aria-label="Sound" [attr.aria-pressed]="soundOn()" (click)="soundToggle.emit()">
                    <span class="material-symbols-outlined" aria-hidden="true">{{ soundOn() ? 'volume_up' : 'volume_off' }}</span>
                </button>
                <button type="button" class="btn" title="Game log" aria-label="Game log" [attr.aria-pressed]="logOpen()" (click)="logOpen.set(!logOpen())">
                    <span class="material-symbols-outlined" aria-hidden="true">receipt_long</span><span class="lbl">Log</span>
                </button>
                <button type="button" class="btn" title="Undo" aria-label="Undo" [disabled]="!game.canUndo()" (click)="game.undo()">
                    <span class="material-symbols-outlined" aria-hidden="true">undo</span><span class="lbl">Undo</span>
                </button>
                <button type="button" class="btn" title="Rules" aria-label="Rules" (click)="game.rulesOpen.set(true)">
                    <span class="material-symbols-outlined" aria-hidden="true">menu_book</span><span class="lbl">Rules</span>
                </button>
                <button type="button" class="btn primary" title="New game" aria-label="New game" (click)="game.setupOpen.set(true)">
                    <span class="material-symbols-outlined" aria-hidden="true">add</span><span class="lbl">New game</span>
                </button>
            </nav>
        </header>
    `,
    styleUrl: './hud-top-bar.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudTopBar {
    readonly game = inject(GameController);
    readonly fast = model(false);
    readonly topView = model(false);
    readonly logOpen = model(false);
    readonly soundOn = input(true);
    readonly soundToggle = output<void>();
    /** Turn the 3D view a quarter round the board. */
    readonly turnView = output<void>();
    /** The table's look. */
    readonly theme = model<ThemeId>('celestial');
    readonly themeInfo = computed(() => THEMES.find(t => t.id === this.theme()) ?? THEMES[0]);
    readonly nextTheme = computed(() => THEMES[(THEMES.indexOf(this.themeInfo()) + 1) % THEMES.length]);

    readonly icon = ICON;

    /** The phase as the rules name it: a cycle is Roll, Pick and Act. */
    readonly phase = computed(() => {
        const phase = this.game.state()?.phase;
        return phase === 'pick' ? 'Pick' : phase === 'act' ? 'Act' : phase === 'game-over' ? 'Game over' : '';
    });

    /** The phase's turns in order (the pick's picks, then the act's), each done, now, or to come. */
    readonly order = computed(() => {
        const s = this.game.state();
        if (!s || (s.phase !== 'pick' && s.phase !== 'act')) return null;
        const pick = s.phase === 'pick';
        const sides = pick ? Axis.pickOrder(s) : Axis.actOrder(s);
        const what = pick ? 'pick' : 'turn';
        return {
            label: `${pick ? 'Pick' : 'Act'} order: ${sides.map(side => this.game.sideName(side)).join(', ')}`,
            turns: sides.map((side, i) => ({
                side,
                done: i < s.step,
                now: i === s.step,
                title: `${this.game.sideName(side)}'s ${what} ${i + 1} of ${sides.length}${i < s.step ? ' (done)' : i === s.step ? ' (now)' : ''}`,
            })),
        };
    });

    /** Who is to move: you, the bot or the other player (nothing in pass and play). */
    readonly turnWho = computed(() => {
        const s = this.game.state();
        return s ? this.game.playerLabel(s.turn) : '';
    });
}
