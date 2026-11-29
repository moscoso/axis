import { ChangeDetectionStrategy, Component, computed, inject, input, model, output } from '@angular/core';
import { MeridianController } from '../../meridian.controller';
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
                <span class="sub">Meridian</span>
            </div>

            @if (game.state(); as s) {
                <div class="status">
                    <span class="cycle">Cycle <b>{{ s.cycle }}</b></span>
                    <span class="phase" [class.over]="s.phase === 'game-over'">{{ phase() }}</span>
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
                <button type="button" class="btn" [title]="'Theme: ' + themeInfo().name + ' (switch to ' + nextTheme().name + ')'" aria-label="Theme" (click)="theme.set(nextTheme().id)">
                    <span class="material-symbols-outlined" aria-hidden="true">{{ themeInfo().icon }}</span><span class="lbl">{{ themeInfo().name }}</span>
                </button>
                <button type="button" class="btn" title="Fast animations" aria-label="Fast animations" [attr.aria-pressed]="fast()" (click)="fast.set(!fast())">
                    <span class="material-symbols-outlined" aria-hidden="true">fast_forward</span><span class="lbl">Fast</span>
                </button>
                <button type="button" class="btn" title="Sound" aria-label="Sound" [attr.aria-pressed]="soundOn()" (click)="soundToggle.emit()">
                    <span class="material-symbols-outlined" aria-hidden="true">{{ soundOn() ? 'volume_up' : 'volume_off' }}</span>
                </button>
                <button type="button" class="btn" title="Game log" aria-label="Game log" [attr.aria-pressed]="logOpen()" (click)="logOpen.set(!logOpen())">
                    <span class="material-symbols-outlined" aria-hidden="true">receipt_long</span><span class="lbl">Log</span>
                </button>
                <button type="button" class="btn" title="Undo" aria-label="Undo" [disabled]="game.history().length <= 1" (click)="game.undo()">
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
    readonly game = inject(MeridianController);
    readonly fast = model(false);
    readonly topView = model(false);
    readonly logOpen = model(false);
    readonly soundOn = input(true);
    readonly soundToggle = output<void>();
    /** The table's look. */
    readonly theme = model<ThemeId>('celestial');
    readonly themeInfo = computed(() => THEMES.find(t => t.id === this.theme()) ?? THEMES[0]);
    readonly nextTheme = computed(() => THEMES[(THEMES.indexOf(this.themeInfo()) + 1) % THEMES.length]);

    readonly icon = ICON;

    /** The phase as the rules name it: a cycle is Roll, Draft and Act. */
    readonly phase = computed(() => {
        const phase = this.game.state()?.phase;
        return phase === 'draft' ? 'Draft' : phase === 'act' ? 'Act' : phase === 'game-over' ? 'Game over' : '';
    });

    /** Against the bot: whether the side to move is you or the bot. */
    readonly turnWho = computed(() => {
        const s = this.game.state();
        const { mode, humanSide } = this.game.setup();
        return !s || mode !== 'bot' ? '' : s.turn === humanSide ? 'You' : 'Bot';
    });
}
