import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { PlayerSide } from 'axis-models';
import { MeridianController } from '../meridian.controller';
import { MeridianDialogs } from '../meridian-dialogs/meridian-dialogs';
import { MeridianLobby } from '../meridian-dialogs/meridian-lobby';
import { MeridianPlayerPanel } from '../meridian-player-panel/meridian-player-panel';
import { HudActionBar } from './hud/hud-action-bar';
import { HudContextPanel } from './hud/hud-context-panel';
import { HudDebugPanel } from './hud/hud-debug-panel';
import { HudPrimaryAction } from './hud/hud-primary-action';
import { ActionButtonTuning, actionButtonTuning } from './world/action-button-tuning';
import { HudLog } from './hud/hud-log';
import { HudMoveSummary } from './hud/hud-move-summary';
import { summarize } from './hud/hud-text';
import { HudTopBar } from './hud/hud-top-bar';
import { Banner, MeridianStage } from './meridian-stage';
import { initialTheme, storeTheme, ThemeId } from './world/theme';

const SOUND_KEY = 'axis.meridian.sound';
const LOG_KEY = 'axis.meridian.log';
const VIEW_KEY = 'axis.meridian.view';

const stored = (key: string): string | null => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};
const store = (key: string, value: string): void => {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Private mode or blocked storage: the choice just isn't remembered.
    }
};

/**
 * Meridian in 3D: the game flow of one `MeridianController`, drawn by a
 * three.js scene that animates the engine's events. The HUD is
 * plain DOM over the canvas; `#slot` is the area it leaves free, which the
 * camera frames the board into.
 */
@Component({
    selector: 'app-meridian-3d-page',
    standalone: true,
    imports: [
        MeridianStage,
        MeridianDialogs,
        MeridianLobby,
        MeridianPlayerPanel,
        HudTopBar,
        HudActionBar,
        HudContextPanel,
        HudLog,
        HudMoveSummary,
        HudDebugPanel,
        HudPrimaryAction,
    ],
    providers: [MeridianController],
    templateUrl: './meridian-3d.page.html',
    host: {
        '(document:keydown)': 'onKey($event)',
        // The action button's place and size, for its dock and for the panels that make room for it.
        '[style.--pab-y]': 'button().y',
        '[style.--pab-dx]': 'button().dx + "px"',
        '[style.--pab-w]': 'button().width + "px"',
        '[style.--pab-h]': 'button().height + "px"',
    },
    styleUrls: ['./meridian-3d.page.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Meridian3dPage {
    readonly game = inject(MeridianController);

    readonly narration = signal('');
    readonly banner = signal<(Banner & { id: number }) | null>(null);
    readonly fast = signal(false);
    /** Remembered across visits. */
    readonly soundOn = signal(stored(SOUND_KEY) !== 'off');
    readonly logOpen = signal(stored(LOG_KEY) === 'open');
    /** The camera straight above the board (a flat view) rather than tilted. */
    readonly topView = signal(stored(VIEW_KEY) === 'top');
    readonly failure = signal<string | null>(null);
    readonly narrow = signal(false);
    /** The Force track's debug panel: ` toggles it, and ?debug opens it. */
    readonly debugOpen = signal(new URLSearchParams(location.search).has('debug'));
    /** The action button's tuning (the debug panel changes it live). */
    readonly button = signal<ActionButtonTuning>({ ...actionButtonTuning.value });
    /** The table's look (and the HUD's, through `data-theme` on the document): `?theme=` or the last chosen. */
    readonly theme = signal<ThemeId>(initialTheme());

    /**
     * The cards follow the table: Light's rack is always on the near side and
     * Dark's on the far side, so Light's card sits below and Dark's above.
     */
    readonly near = computed<PlayerSide>(() => 'light');
    readonly far = computed<PlayerSide>(() => (this.near() === 'light' ? 'dark' : 'light'));

    /** Portrait: the hovered move's consequences float above the action bar. */
    readonly preview = computed(() => (this.narrow() ? summarize(this.game.preview()?.lastEvents) : null));

    private bannerTimer: ReturnType<typeof setTimeout> | undefined;

    constructor() {
        // Animations already pace the bot, so it can answer sooner than the controller's default.
        this.game.botDelayMs = 350;
        const media = window.matchMedia('(max-width: 899px)');
        const update = () => this.narrow.set(media.matches);
        update();
        // On a phone the open log covers the board, so it always starts closed there.
        if (media.matches) this.logOpen.set(false);
        media.addEventListener('change', update);
        const offButton = actionButtonTuning.subscribe(t => this.button.set({ ...t }));
        // The HUD's colors follow the theme (dialogs too: they live outside the page).
        const root = document.documentElement;
        effect(() => (root.dataset['theme'] = this.theme()));
        // An invite link (?room=CODE) joins that table and takes its free seat.
        const room = new URLSearchParams(location.search).get('room');
        if (room) this.game.joinOnline(room);
        inject(DestroyRef).onDestroy(() => {
            this.game.online.dispose();
            delete root.dataset['theme'];
            offButton();
            media.removeEventListener('change', update);
            clearTimeout(this.bannerTimer);
        });
    }

    /**
     * Esc steps back (the staged move, then the move named, then the dice);
     * Enter confirms the staged move or draft pick when no button has the
     * focus (a focused button takes Enter itself); \` opens the debug panel
     * unless you are typing.
     */
    onKey(e: KeyboardEvent): void {
        if (this.game.setupOpen() || this.game.rulesOpen() || this.game.playtestsOpen()) return;
        const field = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]');
        const typing = field || (e.target instanceof HTMLElement && e.target.closest('button'));
        if (e.key === '`' && !field) this.debugOpen.update(open => !open);
        else if (e.key === 'Escape') this.game.back();
        else if (e.key === 'Enter' && !typing && (this.game.stagedMove() || this.game.stagedDraft())) {
            e.preventDefault();
            this.game.confirm();
        }
    }

    toggleSound(): void {
        const on = !this.soundOn();
        this.soundOn.set(on);
        store(SOUND_KEY, on ? 'on' : 'off');
    }

    setTopView(top: boolean): void {
        this.topView.set(top);
        store(VIEW_KEY, top ? 'top' : 'tilt');
    }

    setTheme(theme: ThemeId): void {
        this.theme.set(theme);
        storeTheme(theme);
    }

    setLog(open: boolean): void {
        this.logOpen.set(open);
        store(LOG_KEY, open ? 'open' : 'closed');
    }

    showBanner(banner: Banner): void {
        clearTimeout(this.bannerTimer);
        this.banner.set({ ...banner, id: Date.now() });
        this.bannerTimer = setTimeout(() => this.banner.set(null), 1700);
    }
}
