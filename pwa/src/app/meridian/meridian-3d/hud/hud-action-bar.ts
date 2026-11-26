import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Meridian, PlayerSide } from 'axis-models';
import { MeridianController } from '../../meridian.controller';
import { faceColor, ICON } from './hud-text';

/**
 * The one thing to do next, in the acting side's color: who acts, the
 * prompt (or what the scene is animating), and the controls that aren't on
 * the board: draft chips, Override, Rally, Push the Rift and the Axis lanes.
 */
@Component({
    selector: 'app-hud-action-bar',
    standalone: true,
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
                    @for (d of draftChips(); track d.id) {
                        <button type="button" class="btn" [style.--el]="faceColor(d.face)" [attr.aria-label]="'Draft the ' + faceName(d.face) + ' die'" (click)="game.onPoolDie(d)">
                            <span class="material-symbols-outlined" aria-hidden="true">{{ icon[d.face] }}</span>
                            {{ faceName(d.face) }}
                        </button>
                    }
                    @if (game.canOverride()) {
                        <button type="button" class="btn" [attr.aria-pressed]="game.overrideMode()" (click)="game.toggleOverride()">
                            <span class="material-symbols-outlined" aria-hidden="true">swap_calls</span>
                            Override
                        </button>
                    }
                    @if (rallyFace(); as face) {
                        <button
                            type="button"
                            class="btn"
                            [style.--el]="faceColor(face)"
                            (click)="game.onRally()"
                            (mouseenter)="game.hoveredMove.set(game.rally())"
                            (focus)="game.hoveredMove.set(game.rally())"
                            (mouseleave)="game.hoveredMove.set(null)"
                            (blur)="game.hoveredMove.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">{{ icon[face] }}</span>
                            Rally (both dice)
                        </button>
                    }
                    @if (game.push()) {
                        <button
                            type="button"
                            class="btn"
                            (click)="game.onPush()"
                            (mouseenter)="game.hoveredMove.set(game.push())"
                            (focus)="game.hoveredMove.set(game.push())"
                            (mouseleave)="game.hoveredMove.set(null)"
                            (blur)="game.hoveredMove.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">compare_arrows</span>
                            Push the Rift
                        </button>
                    }
                    @for (lane of laneButtons(); track lane.element) {
                        <button
                            type="button"
                            class="btn lane"
                            [style.--el]="faceColor(lane.element)"
                            [class.hot]="game.hoveredLane() === lane.element"
                            [attr.aria-label]="lane.label"
                            (click)="game.onLane(lane.element)"
                            (mouseenter)="game.hoveredLane.set(lane.element)"
                            (mouseleave)="game.hoveredLane.set(null)"
                            (focus)="game.hoveredLane.set(lane.element)"
                            (blur)="game.hoveredLane.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">{{ icon[lane.element] }}</span>
                            {{ faceName(lane.element) }}<span class="to">→ {{ lane.toward }}</span>
                        </button>
                    }
                </div>
            }
        </div>
    `,
    styleUrl: './hud-action-bar.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudActionBar {
    readonly game = inject(MeridianController);
    /** What the scene is animating, said while it's busy. */
    readonly narration = input('');
    readonly touchArmed = input(false);

    readonly icon = ICON;
    readonly faceColor = faceColor;
    readonly faceName = Meridian.faceName;

    /** While the scene animates, say what is happening; otherwise what to do next. */
    readonly prompt = computed(() => {
        if (this.game.busy() && this.narration()) return this.narration();
        const hint = this.touchArmed() && this.game.hoveredAction() ? ' Tap again to confirm.' : '';
        return this.game.prompt() + hint;
    });

    readonly draftChips = computed(() => (this.game.state()?.phase === 'draft' && this.game.canAct() ? this.game.pool() : []));

    /** The side whose decision it is, which colors the bar. Null while animating or once the game ends. */
    readonly barSide = computed<PlayerSide | null>(() => {
        const s = this.game.state();
        return !s || s.phase === 'game-over' || this.game.busy() ? null : s.turn;
    });

    /** Who acts: "Light · You", "Dark · Bot", or just the side in pass and play. */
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

    readonly rallyFace = computed(() => {
        const rally = this.game.rally();
        return rally ? (this.game.state()?.dice.find(d => d.id === rally.dieIds[0])?.face ?? null) : null;
    });

    /** Regions: a button per lane the selected Light/Dark die can push, for touch and keyboards. */
    readonly laneButtons = computed(() => {
        const die = this.game.selectedDie();
        if (!die || Meridian.isElement(die.face)) return [];
        const toward = this.game.sideName(die.face);
        return this.game
            .lanes()
            .filter(l => l.action)
            .map(l => ({ element: l.element, toward, label: `Move ${Meridian.faceName(l.element)} toward ${toward}` }));
    });

    readonly hasControls = computed(
        () =>
            this.draftChips().length > 0 ||
            this.game.canOverride() ||
            !!this.game.rally() ||
            !!this.game.push() ||
            this.laneButtons().length > 0
    );
}
