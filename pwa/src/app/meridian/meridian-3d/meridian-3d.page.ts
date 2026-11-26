import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Meridian, PlayerSide } from 'axis-models';
import { MeridianController } from '../meridian.controller';
import { MeridianDialogs } from '../meridian-dialogs/meridian-dialogs';
import { MeridianDie } from '../meridian-die/meridian-die';
import { MeridianLog } from '../meridian-log/meridian-log';
import { MeridianPlayerPanel } from '../meridian-player-panel/meridian-player-panel';
import { Banner, MeridianStage } from './meridian-stage';

const SOUND_KEY = 'axis.meridian.sound';

/**
 * Meridian in 3D: the same game flow as the 2D page (one `MeridianController`),
 * drawn by a three.js scene that animates the engine's events. The HUD is
 * plain DOM over the canvas.
 */
@Component({
    selector: 'app-meridian-3d-page',
    standalone: true,
    imports: [RouterLink, MeridianStage, MeridianDialogs, MeridianDie, MeridianLog, MeridianPlayerPanel],
    providers: [MeridianController],
    templateUrl: './meridian-3d.page.html',
    styleUrls: ['./meridian-3d.page.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Meridian3dPage {
    readonly game = inject(MeridianController);

    readonly narration = signal('');
    readonly banner = signal<(Banner & { id: number }) | null>(null);
    readonly touchArmed = signal(false);
    readonly fast = signal(false);
    /** Remembered across visits. */
    readonly soundOn = signal(localStorage.getItem(SOUND_KEY) !== 'off');
    readonly logOpen = signal(false);
    readonly failure = signal<string | null>(null);
    readonly narrow = signal(false);

    /** While the scene animates, say what is happening; otherwise what to do next. */
    readonly prompt = computed(() => {
        if (this.game.busy() && this.narration()) return this.narration();
        const hint = this.touchArmed() && this.game.hoveredAction() ? ' Tap again to confirm.' : '';
        return this.game.prompt() + hint;
    });

    readonly draftChips = computed(() => (this.game.state()?.phase === 'draft' && this.game.canAct() ? this.game.pool() : []));

    /** The side whose decision it is, which colors the action bar. Null while animating or once the game ends. */
    readonly barSide = computed<PlayerSide | null>(() => {
        const s = this.game.state();
        return !s || s.phase === 'game-over' || this.game.busy() ? null : s.turn;
    });

    /** Who acts, as a tag in the bar: "Light · You", "Dark · Bot", or just the side in pass and play. */
    readonly barTag = computed(() => {
        const side = this.barSide();
        if (!side) return null;
        const { mode, humanSide } = this.game.setup();
        const name = this.game.sideName(side);
        return mode === 'bot' ? `${name} · ${side === humanSide ? 'You' : 'Bot'}` : name;
    });

    /** The prompt without its "You:" or "Light:" lead-in, since the tag already says who. */
    readonly barText = computed(() => {
        const text = this.prompt();
        if (!this.barSide()) return text;
        if (this.game.isBotTurn()) return 'Thinking…';
        const rest = text.replace(/^(You|Light|Dark): /, '');
        return rest.charAt(0).toUpperCase() + rest.slice(1);
    });

    /** Regions: a button per lane the selected Light/Dark die can push ("Fire ▸ Light"), for touch and keyboards. */
    readonly laneButtons = computed(() => {
        const die = this.game.selectedDie();
        if (!die || Meridian.isElement(die.face)) return [];
        const toward = this.game.sideName(die.face);
        return this.game
            .lanes()
            .filter(l => l.action)
            .map(l => ({ element: l.element, label: `${Meridian.faceName(l.element)} ▸ ${toward}` }));
    });

    readonly hasControls = computed(
        () =>
            this.draftChips().length > 0 ||
            this.game.canOverride() ||
            !!this.game.rally() ||
            !!this.game.push() ||
            this.laneButtons().length > 0
    );

    private bannerTimer: ReturnType<typeof setTimeout> | undefined;

    constructor() {
        // Animations already pace the bot, so it can answer sooner than on the 2D page.
        this.game.botDelayMs = 350;
        const media = window.matchMedia('(max-width: 899px)');
        const update = () => this.narrow.set(media.matches);
        update();
        media.addEventListener('change', update);
        inject(DestroyRef).onDestroy(() => {
            media.removeEventListener('change', update);
            clearTimeout(this.bannerTimer);
        });
    }

    toggleSound(): void {
        const on = !this.soundOn();
        this.soundOn.set(on);
        localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
    }

    showBanner(banner: Banner): void {
        clearTimeout(this.bannerTimer);
        this.banner.set({ ...banner, id: Date.now() });
        this.bannerTimer = setTimeout(() => this.banner.set(null), 1700);
    }
}
