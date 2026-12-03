import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { Axis, PlayerSide } from 'axis-models';
import { GameController, tapBy } from '../../game.controller';
import { MOVE_UI } from '../../moves';
import { FORCE_COLOR, markColor } from '../world/mark-colors';
import { HudFace } from './hud-face';
import { HudPrimaryAction } from './hud-primary-action';
import { MoveGuide } from './move-guide';
import { faceColor, ICON } from './hud-text';

/**
 * The one thing to do next, in the acting side's color: who acts, the prompt
 * (or what the scene is animating), then the moves open now. In the pick,
 * a chip per die in the pool: pointing at one shows its squares on the board,
 * and a tap stages it as the pick. In the act phase, a chip per move by name
 * (Seed, Grow, Nuke) that narrows the board to its targets;
 * pointing at one previews its first target, as pointing at a square does.
 * Then the Pull button; pointing at it previews its Force move. Moves are
 * committed with the primary action button, on the right on wide screens;
 * on phones it takes the bar's row of controls (with ×) while something is
 * staged.
 */
@Component({
    selector: 'app-hud-action-bar',
    standalone: true,
    imports: [HudFace, HudPrimaryAction, MoveGuide],
    template: `
        <div class="bar" [attr.data-side]="barSide()" [class.live]="!!barSide()">
            <div class="head">
                @if (barTag(); as tag) {
                    <span class="tag">
                        <span class="material-symbols-outlined" aria-hidden="true">{{ icon[barSide()!] }}</span>
                        {{ tag }}
                    </span>
                }
                <p class="prompt" aria-live="polite">{{ barText() }}</p>
            </div>
            @if (hasControls()) {
                <div class="controls">
                    @if (pickChips().length && !(narrow() && context()?.mode === 'confirm')) {
                        <div class="moves" role="group" [attr.aria-label]="game.offTheRoll() ? 'Dice to play' : 'Dice to pick'">
                            @for (d of pickChips(); track d.id) {
                                <button
                                    type="button"
                                    class="btn chip"
                                    [style.--el]="faceColor(d.face)"
                                    [attr.aria-pressed]="game.stagedPick()?.dieId === d.id || game.isDieSelected(d)"
                                    [attr.aria-label]="(game.offTheRoll() ? 'Choose the ' : 'Pick the ') + faceName(d.face) + ' die'"
                                    (click)="game.onPoolDie(d, by($event))"
                                    (mouseenter)="game.peekDie.set(d.id)"
                                    (focus)="game.peekDie.set(d.id)"
                                    (mouseleave)="game.peekDie.set(null)"
                                    (blur)="game.peekDie.set(null)">
                                    <app-hud-face [face]="d.face"></app-hud-face>
                                    <span class="label">{{ faceName(d.face) }}</span>
                                </button>
                            }
                        </div>
                    }
                    @if (menu().length && !(narrow() && context()?.mode === 'confirm')) {
                        <div class="moves" role="group" aria-label="Moves">
                            @for (k of menu(); track k.kind) {
                                <button
                                    type="button"
                                    class="btn chip"
                                    [class.dim]="!k.count"
                                    [style.--el]="k.color"
                                    [attr.aria-pressed]="game.moveKind() === k.kind"
                                    [attr.aria-label]="k.aria"
                                    [title]="k.aria"
                                    (click)="game.chooseKind(k.kind, by($event))"
                                    (mouseenter)="game.peekKind.set(k.kind)"
                                    (focus)="game.peekKind.set(k.kind)"
                                    (mouseleave)="game.peekKind.set(null)"
                                    (blur)="game.peekKind.set(null)">
                                    <app-move-guide [kind]="k.kind" [mini]="true" [size]="18"></app-move-guide>
                                    <span class="label">{{ k.label }}</span>
                                    <b class="n">{{ k.count || k.total }}</b>
                                </button>
                            }
                        </div>
                    }
                    @if (context(); as c) {
                        @if (c.mode === 'pull') {
                            <div class="context-row">
                                <button
                                    type="button"
                                    class="btn context"
                                    [style.--el]="c.color"
                                    [attr.aria-label]="c.label"
                                    (click)="game.onContext()"
                                    (mouseenter)="peekPull(true)"
                                    (focus)="peekPull(true)"
                                    (mouseleave)="peekPull(false)"
                                    (blur)="peekPull(false)">
                                    <span class="material-symbols-outlined" aria-hidden="true">call_received</span>
                                    {{ narrow() ? c.short : c.label }}
                                </button>
                            </div>
                        } @else if (narrow()) {
                            <!-- On a phone the action button sits here, with × to put the move down. -->
                            <div class="context-row">
                                <button type="button" class="btn back" aria-label="Put the move down" title="Put the move down (Esc)" (click)="game.back()">
                                    <span class="material-symbols-outlined" aria-hidden="true">close</span>
                                </button>
                                <app-hud-primary-action [compact]="true" [fast]="fast()" style="flex: 1; min-width: 0"></app-hud-primary-action>
                            </div>
                        }
                    }
                </div>
            }
        </div>
    `,
    styleUrl: './hud-action-bar.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudActionBar {
    readonly game = inject(GameController);
    /** Whether a click or a tap chose a die or a move (a click on the Pull makes it at once). */
    readonly by = tapBy;
    /** What the scene is animating, said while it's busy. */
    readonly narration = input('');
    /** Fast mode, for the action button's animations. */
    readonly fast = input(false);

    readonly icon = ICON;
    readonly faceColor = faceColor;
    readonly faceName = Axis.faceName;

    /** While the scene animates, say what is happening; otherwise what to do next. */
    readonly prompt = computed(() => (this.game.busy() && this.narration() ? this.narration() : this.game.prompt()));

    /** The pool's dice to pick, or, played straight off the roll, to choose for a move. */
    readonly pickChips = computed(() => {
        const phase = this.game.state()?.phase;
        if (!this.game.canAct()) return [];
        if (phase === 'pick') return this.game.pool();
        return phase === 'act' && this.game.offTheRoll() ? this.game.heldNow() : [];
    });

    /** The side whose decision it is, which colors the bar. Null while animating or once the game ends. */
    readonly barSide = computed<PlayerSide | null>(() => {
        const s = this.game.state();
        return !s || s.phase === 'game-over' || this.game.busy() ? null : s.turn;
    });

    /** Who acts: "Light · You", "Dark · Bot", "Dark · Bo" online, or just the side in pass and play. */
    readonly barTag = computed(() => {
        const side = this.barSide();
        if (!side) return null;
        const name = this.game.sideName(side);
        const who = this.game.playerLabel(side);
        return who ? `${name} · ${who}` : name;
    });

    /** The prompt without its "You:" or "Light:" lead-in, since the tag already says who. */
    readonly barText = computed(() => {
        const text = this.prompt();
        if (!this.barSide()) return text;
        if (this.game.isBotTurn()) return 'Thinking…';
        if (this.game.waiting()) return text;
        const rest = text.replace(/^(You|Light|Dark): /, '');
        return rest.charAt(0).toUpperCase() + rest.slice(1);
    });

    /**
     * A chip per move open now, by name, with its number of targets for the
     * chosen dice (dimmed, with the count for any dice, when the chosen dice
     * can't make it). The Pull is the context button's.
     */
    readonly menu = computed(() =>
        this.game
            .moveMenu()
            .filter(k => k.kind !== 'pull')
            .map(k => ({
                ...k,
                label: MOVE_UI[k.kind].short,
                icon: MOVE_UI[k.kind].icon,
                color: markColor(MOVE_UI[k.kind].mark) ?? '#ffffff',
                aria: `${MOVE_UI[k.kind].name}: ${k.count || k.total} ${(k.count || k.total) === 1 ? 'target' : 'targets'}${k.count ? '' : ' with other dice'}`,
            }))
    );

    /**
     * The context button: Confirm the staged move (in its action's color) or
     * pick pick (in its die's color), or a Pull (in the Force's gold).
     */
    readonly context = computed(() => {
        const c = this.game.contextAction();
        if (!c) return null;
        const color = c.face ? faceColor(c.face) : (markColor(c.mark) ?? FORCE_COLOR);
        return { ...c, color };
    });

    /** Phones: one row of controls (see the class comment). */
    readonly narrow = signal(window.matchMedia?.('(max-width: 899px)').matches ?? false);

    constructor() {
        const media = window.matchMedia?.('(max-width: 899px)');
        const update = () => this.narrow.set(media.matches);
        media?.addEventListener('change', update);
        inject(DestroyRef).onDestroy(() => media?.removeEventListener('change', update));
    }

    /** Pointing at the Pull previews its Force move, as pointing at a square previews its move. */
    peekPull(on: boolean): void {
        const c = this.game.contextAction();
        if (on && c?.mode === 'pull') this.game.hoveredMove.set(c.action);
        else if (!on && this.game.hoveredMove()?.type === 'pull') this.game.hoveredMove.set(null);
    }

    readonly hasControls = computed(() => this.pickChips().length > 0 || this.menu().length > 0 || !!this.context());
}
