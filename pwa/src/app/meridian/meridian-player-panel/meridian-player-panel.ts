import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Meridian, PlayerSide } from 'axis-models';
import { HudFace } from '../meridian-3d/hud/hud-face';
import { faceColor, ICON } from '../meridian-3d/hud/hud-text';
import { MeridianController } from '../meridian.controller';

/** The 3D HUD's card for one side: Atoms as the headline, supply, piece counts and dice. Clicking a held die selects it. */
@Component({
    selector: 'app-meridian-player-panel',
    standalone: true,
    imports: [HudFace],
    template: `
        @if (game.state(); as s) {
                <section
                    class="card"
                    [attr.data-side]="side()"
                    [class.turn]="s.turn === side() && s.phase !== 'game-over'"
                    [attr.aria-label]="game.sideName(side()) + (s.turn === side() && s.phase !== 'game-over' ? ', to move' : '')">
                    <span class="sigil material-symbols-outlined" aria-hidden="true">{{ icon[side()] }}</span>
                    <div class="who">
                        <h2>{{ game.sideName(side()) }}</h2>
                        @if (game.setup().mode === 'bot') {
                            <span class="tag">{{ side() === game.setup().humanSide ? 'You' : 'Bot' }}</span>
                        }
                        @if (s.lead === side()) {
                            <span class="tag lead" title="Leads this cycle">Lead</span>
                        }
                        @if (game.nextLead() === side()) {
                            <span class="tag next" title="Would lead the next cycle if it began now: the Force decides">Next</span>
                        }
                    </div>
                    @if (headline(); as h) {
                        <div class="headline">
                            <b>{{ h.value }}@if (h.delta) {<em [attr.aria-label]="'preview ' + h.delta">{{ h.delta > 0 ? '+' : '' }}{{ h.delta }}</em>}</b>
                            <small>Atoms</small>
                        </div>
                    }
                    @if (game.counts(); as c) {
                        <dl class="facts">
                            <div title="Gems: tier 2"><dt>Gems</dt><dd>{{ c[side()].active }}</dd></div>
                            <div title="Runes: tier 1"><dt>Runes</dt><dd>{{ c[side()].exhausted }}</dd></div>
                            <div><dt>Supply</dt><dd>{{ s.supply[side()] }}</dd></div>
                            <div title="Runes broken: out of the game"><dt>Lost</dt><dd>{{ s.lost[side()] }}</dd></div>
                        </dl>
                    }
                    @if (showDice() && game.diceOf(side()).length) {
                        <div class="dice">
                            @for (d of game.diceOf(side()); track d.id) {
                                <button
                                    type="button"
                                    class="die"
                                    [style.--el]="faceColor(d.face)"
                                    [class.used]="d.used"
                                    [class.selected]="game.isDieSelected(d)"
                                    [disabled]="!game.isHandDieClickable(d)"
                                    [attr.aria-pressed]="game.isHandDieClickable(d) ? game.isDieSelected(d) : null"
                                    [attr.aria-label]="faceName(d.face) + ' die' + (d.used ? ', used' : '')"
                                    (click)="game.onHandDie(d)">
                                    <app-hud-face [face]="d.face"></app-hud-face>
                                </button>
                            }
                        </div>
                    }
                </section>
        }
    `,
    styleUrl: './meridian-player-card.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianPlayerPanel {
    readonly game = inject(MeridianController);
    readonly side = input.required<PlayerSide>();
    readonly showDice = input(true);

    readonly icon = ICON;
    readonly faceName = Meridian.faceName;

    /** A face's color for the card's dice (the Wild has no side color). */
    readonly faceColor = faceColor;

    /** The number that decides the game: Atoms, with the hovered move's change as `delta`. */
    readonly headline = computed(() => {
        const s = this.game.state();
        const side = this.side();
        if (!s) return null;
        const now = Meridian.crystalCount(s)[side];
        return { value: now, delta: this.game.crystalCounts()[side] - now };
    });
}
