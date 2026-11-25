import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { PlayerSide } from 'axis-models';
import { MeridianDie } from '../meridian-die/meridian-die';
import { MeridianController } from '../meridian.controller';

/** One side's supply, Rune counts and dice. Clicking a held die selects it. */
@Component({
    selector: 'app-meridian-player-panel',
    standalone: true,
    imports: [MeridianDie],
    template: `
        @if (game.state(); as s) {
            <section
                class="panel player"
                [attr.data-side]="side()"
                [class.compact]="compact()"
                [class.turn]="s.turn === side() && s.phase !== 'game-over'">
                <h2>
                    {{ game.sideName(side()) }}
                    @if (game.setup().mode === 'bot') {
                        <small>{{ side() === game.setup().humanSide ? 'You' : 'Bot' }}</small>
                    }
                    @if (s.lead === side()) {
                        <small>Lead</small>
                    }
                </h2>
                @if (game.counts(); as c) {
                    <div class="stats">
                        <span>Supply <b>{{ s.supply[side()] }}</b></span>
                        <span>Active <b>{{ c[side()].active }}</b></span>
                        <span>Exhausted <b>{{ c[side()].exhausted }}</b></span>
                        @if (s.options.overflowTo === 'crux') {
                            <span>Cruxes <b>{{ game.heldCount(side()) }}</b></span>
                        }
                        @if (game.score(side()) !== null) {
                            <span>Score <b>{{ game.score(side()) }}</b></span>
                        }
                    </div>
                }
                @if (showDice()) {
                    <div class="dice">
                        @for (d of game.diceOf(side()); track d.id) {
                            <app-meridian-die
                                [face]="d.face"
                                [used]="d.used"
                                [compact]="compact()"
                                [selected]="game.selectedDie()?.id === d.id"
                                [clickable]="game.isHandDieClickable(d)"
                                (picked)="game.onHandDie(d)">
                            </app-meridian-die>
                        } @empty {
                            <span class="muted">No dice yet</span>
                        }
                    </div>
                }
            </section>
        }
    `,
    styleUrls: ['./meridian-player-panel.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianPlayerPanel {
    readonly game = inject(MeridianController);
    readonly side = input.required<PlayerSide>();
    /** Smaller type and dice, for the 3D HUD. */
    readonly compact = input(false);
    readonly showDice = input(true);
}
