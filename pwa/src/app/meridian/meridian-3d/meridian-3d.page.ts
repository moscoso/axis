import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MeridianController } from '../meridian.controller';
import { MeridianDialogs } from '../meridian-dialogs/meridian-dialogs';
import { MeridianDie } from '../meridian-die/meridian-die';
import { MeridianLog } from '../meridian-log/meridian-log';
import { MeridianPlayerPanel } from '../meridian-player-panel/meridian-player-panel';
import { Banner, MeridianStage } from './meridian-stage';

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

    showBanner(banner: Banner): void {
        clearTimeout(this.bannerTimer);
        this.banner.set({ ...banner, id: Date.now() });
        this.bannerTimer = setTimeout(() => this.banner.set(null), 1700);
    }
}
