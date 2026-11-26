import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Meridian, PlayerSide } from 'axis-models';
import { MeridianController } from '../../meridian.controller';
import { HudLaneTrack } from './hud-lane-track';
import { faceColor, ICON } from './hud-text';

/**
 * Regions: the four Axis lanes as buttons for the selected Light or Dark die.
 * Hovering or focusing one previews it (the board lights the same lane);
 * clicking pushes it. Each row's track shows where the lane is and, while
 * previewed, where it would go.
 */
@Component({
    selector: 'app-hud-lane-picker',
    standalone: true,
    imports: [HudLaneTrack],
    template: `
        <div class="row ends" aria-hidden="true">
            <span class="material-symbols-outlined dark" title="Dark's end">dark_mode</span>
            <span class="material-symbols-outlined light" title="Light's end">light_mode</span>
        </div>
        @for (lane of game.lanes(); track lane.element) {
            <button
                type="button"
                class="row lane"
                [style.--el]="faceColor(lane.element)"
                [class.hot]="game.hoveredLane() === lane.element"
                [disabled]="!lane.action"
                [attr.aria-label]="label(lane.element, lane.current, lane.claim)"
                (click)="game.onLane(lane.element)"
                (mouseenter)="game.hoveredLane.set(lane.element)"
                (mouseleave)="game.hoveredLane.set(null)"
                (focus)="game.hoveredLane.set(lane.element)"
                (blur)="game.hoveredLane.set(null)">
                <span class="material-symbols-outlined" aria-hidden="true">{{ icon[lane.element] }}</span>
                <span class="name">{{ faceName(lane.element) }}</span>
                <app-hud-lane-track [slots]="game.laneSlots()" [value]="lane.value" [current]="lane.current"></app-hud-lane-track>
                <span class="at">{{ lane.claim ? 'Claimed' : laneText(lane.value) }}</span>
            </button>
        }
    `,
    styles: `
        @use '../../meridian-hud' as hud;

        :host { display: flex; flex-direction: column; gap: 5px; }
        .row { display: grid; grid-template-columns: 20px 44px 1fr 50px; align-items: center; gap: 6px; padding: 0 8px; }
        .lane { @include hud.hud-btn; display: grid; padding: 0 8px; .material-symbols-outlined { font-size: 18px; } }
        .name { text-align: left; font-size: 0.74rem; }
        .at { text-align: right; font-size: 0.66rem; font-weight: 500; color: hud.$dim; white-space: nowrap; }
        .ends span { grid-area: 1 / 3; font-size: 14px; }
        .dark { color: var(--color-dark); }
        .light { justify-self: end; color: var(--color-light); }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudLanePicker {
    readonly game = inject(MeridianController);
    /** The side the selected die pushes toward. */
    readonly toward = input.required<PlayerSide>();

    readonly icon = ICON;
    readonly faceColor = faceColor;
    readonly faceName = Meridian.faceName;
    readonly laneText = Meridian.laneText;

    label(element: Meridian.Element, current: number, claim: PlayerSide | null): string {
        const name = Meridian.faceName(element);
        if (claim) return `${name}: claimed by ${Meridian.sideName(claim)}`;
        return `Move ${name} toward ${Meridian.sideName(this.toward())}, now ${Meridian.laneText(current)}`;
    }
}
