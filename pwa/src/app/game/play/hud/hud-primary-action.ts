import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { NUKE_COLOR, PULSE_COLOR, SHIFT_COLOR } from '../world/mark-colors';
import { Axis } from 'axis-models';
import { GameController } from '../../game.controller';
import { PrimaryAction, primaryActionOf } from '../../primary-action';
import { ActionButtonTuning, actionButtonTuning } from '../world/action-button-tuning';
import { HudFace } from './hud-face';
import { faceColor } from './hud-text';

/** The debug panel's sample states, so the button can be tuned without playing to them. */
const SAMPLES: Record<Exclude<ActionButtonTuning['sample'], 'off'>, PrimaryAction> = {
    ready: { mode: 'ready', tone: 'warp', icon: { symbol: 'cyclone' }, verb: 'Warp', detail: 'A4 · +3 Force', element: null, win: false, action: null, key: 'sample-ready' },
    victory: { mode: 'ready', tone: 'victory', icon: { symbol: 'crown' }, verb: 'Claim victory', detail: 'Forcebreak · Pull', element: null, win: true, action: null, key: 'sample-win' },
    idle: { mode: 'idle', tone: 'idle', icon: { symbol: 'ads_click' }, verb: 'Select a move', detail: 'Pick a square or die', element: null, win: false, action: null, key: 'sample-idle' },
    waiting: { mode: 'waiting', tone: 'dark', icon: { symbol: 'dark_mode' }, verb: "Dark's turn", detail: 'Opponent acting…', element: null, win: false, action: null, key: 'sample-wait' },
};

/** How long the release plays after a commit, before the button shows what comes next (seconds, at speed 1). */
const RELEASE_SECONDS = 0.75;

/**
 * The primary action button: the one place to commit a decision. It names
 * the staged move (or draft pick) with its consequence, as the engine
 * previews it, and lights in that move's color when it is ready; pressing it
 * (or Enter) commits it, and it releases its energy. Otherwise it says what
 * to do next, dimmed, or whose turn it is. What it says comes from
 * `primaryActionOf`; this component only draws it. `compact` is the phone
 * size, in the action bar.
 */
@Component({
    selector: 'app-hud-primary-action',
    standalone: true,
    imports: [HudFace],
    template: `
        @if (view(); as v) {
            <button
                type="button"
                class="pab"
                [class.ready]="v.mode === 'ready'"
                [class.idle]="v.mode === 'idle'"
                [class.waiting]="v.mode === 'waiting'"
                [class.win]="v.win"
                [class.releasing]="!!releasing()"
                [style.--a]="accent()"
                [attr.aria-disabled]="v.mode !== 'ready'"
                [attr.aria-label]="v.verb + ': ' + v.detail + (v.mode === 'ready' ? '. Press to commit.' : '')"
                (click)="press()">
                <span class="energy" aria-hidden="true"></span>
                <span class="edge" aria-hidden="true"></span>
                <span class="medal" aria-hidden="true">
                    @if (iconFace(); as f) {
                        <app-hud-face [face]="f"></app-hud-face>
                    } @else {
                        <span class="material-symbols-outlined">{{ iconSymbol() }}</span>
                    }
                </span>
                @for (k of [v.key]; track k) {
                    <span class="text">
                        <b class="verb" [style.--fit]="fit()">{{ v.verb }}</b>
                        <small class="detail">{{ v.detail }}</small>
                    </span>
                }
                @if (releasing()) {
                    @for (k of [releaseId()]; track k) {
                        <span class="burst" aria-hidden="true"></span>
                    }
                }
            </button>
            @if (canCancel()) {
                <button type="button" class="cancel" (click)="game.back()">
                    <span class="material-symbols-outlined" aria-hidden="true">close</span>
                    Cancel <kbd>Esc</kbd>
                </button>
            }
        }
    `,
    styleUrl: './hud-primary-action.scss',
    host: {
        '[class.compact]': 'compact()',
        '[style.--pab-speed]': 'speed()',
        '[style.--pab-glow]': 'tuning().glow',
        '[style.--pab-type]': 'tuning().type',
    },
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudPrimaryAction {
    readonly game = inject(GameController);
    /** The phone size, in the action bar. */
    readonly compact = input(false);
    /** Fast mode: every animation at double speed. */
    readonly fast = input(false);

    readonly tuning = signal<ActionButtonTuning>({ ...actionButtonTuning.value });
    /** The button's state from the game. */
    readonly live = computed(() => primaryActionOf(this.game));
    /** The last commit's move, while its release plays. */
    readonly releasing = signal<PrimaryAction | null>(null);
    readonly releaseId = signal(0);
    /** What the button shows: a debug sample, else a release playing, else the game's state. */
    readonly view = computed<PrimaryAction | null>(() => {
        const sample = this.tuning().sample;
        return sample !== 'off' ? SAMPLES[sample] : (this.releasing() ?? this.live());
    });

    readonly speed = computed(() => this.tuning().speed * (this.fast() ? 0.5 : 1));
    /**
     * How much the verb shrinks to fit: on the dock a long verb wraps onto two
     * lines, so only a word longer than a line shrinks it; the compact button
     * keeps one line, so a long verb does.
     */
    readonly fit = computed(() => {
        const verb = this.view()?.verb ?? '';
        const longest = this.compact() ? verb.length : Math.max(...verb.split(' ').map(w => w.length));
        const room = this.compact() ? 9 : 8;
        return Math.min(1, room / Math.max(1, longest));
    });
    readonly iconFace = computed<Axis.Face | null>(() => {
        const icon = this.view()?.icon;
        return icon && 'face' in icon ? icon.face : null;
    });
    readonly iconSymbol = computed(() => {
        const icon = this.view()?.icon;
        return icon && 'symbol' in icon ? icon.symbol : '';
    });

    /** The color the button takes: a win's gold, a Cast's or draft's element, a move's own, a side's, or plain. */
    readonly accent = computed(() => {
        const v = this.view();
        const t = this.tuning();
        if (!v) return t.cast;
        if (v.win || v.tone === 'victory') return t.victory;
        if (v.element && v.element !== 'wild') return faceColor(v.element);
        switch (v.tone) {
            case 'evolve':
            case 'attack':
            case 'warp':
            case 'pull':
                return t[v.tone];
            case 'nuke':
                return NUKE_COLOR;
            case 'shift':
                return SHIFT_COLOR;
            case 'pulse':
                return PULSE_COLOR;
            case 'light':
            case 'dark':
                return `var(--color-${v.tone})`;
            default:
                return v.element === 'wild' ? faceColor('wild') : t.cast;
        }
    });

    /** Something is chosen that Esc (or the cancel under the button) puts down. */
    readonly canCancel = computed(
        () => !this.compact() && this.view()?.mode !== 'waiting' && !!(this.game.staged() || this.game.moveKind() || this.game.chosenDice().length)
    );

    /** The last ready state, kept so its release can play once the move is made. */
    private lastReady: PrimaryAction | null = null;
    /** A press is ignored this soon after the last, so a double click can't commit twice. */
    private lockedUntil = 0;
    private timer: ReturnType<typeof setTimeout> | undefined;

    constructor() {
        const off = actionButtonTuning.subscribe(t => this.tuning.set({ ...t }));
        effect(() => {
            const v = this.live();
            if (v?.mode === 'ready') this.lastReady = v;
        });
        // A commit made while this button is up, however it was made: play the release of the move that was ready.
        let seen = untracked(() => this.game.released().count);
        effect(() => {
            const count = this.game.released().count;
            if (count <= seen) return;
            seen = count;
            untracked(() => this.release());
        });
        inject(DestroyRef).onDestroy(() => {
            off();
            clearTimeout(this.timer);
        });
    }

    press(): void {
        const v = this.view();
        const now = performance.now();
        if (v?.mode !== 'ready' || this.tuning().sample !== 'off' || this.releasing() || now < this.lockedUntil) return;
        this.lockedUntil = now + 500;
        this.game.confirm();
    }

    private release(): void {
        const snapshot = this.lastReady;
        this.lastReady = null;
        if (!snapshot) return;
        this.releasing.set(snapshot);
        this.releaseId.update(n => n + 1);
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.releasing.set(null), RELEASE_SECONDS * 1000 * this.speed());
    }
}
