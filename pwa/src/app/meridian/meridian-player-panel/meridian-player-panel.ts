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
            @if (compact()) {
                <section class="card" [attr.data-side]="side()" [class.turn]="s.turn === side() && s.phase !== 'game-over'">
                    <div class="head">
                        <div>
                            <h2>{{ game.sideName(side()) }}</h2>
                            <div class="tags">
                                @if (game.setup().mode === 'bot') {
                                    <span class="tag">{{ side() === game.setup().humanSide ? 'You' : 'Bot' }}</span>
                                }
                                @if (s.lead === side()) {
                                    <span class="tag">Lead</span>
                                }
                            </div>
                        </div>
                        @if (game.counts(); as c) {
                            <div class="headline">
                                <b>{{ game.score(side()) ?? c[side()].active }}</b>
                                <span>{{ game.score(side()) !== null ? 'Score' : 'Active' }}</span>
                            </div>
                        }
                    </div>
                    @if (game.counts(); as c) {
                        <dl class="facts">
                            @if (game.score(side()) !== null) {
                                <div><dt>Active</dt><dd>{{ c[side()].active }}</dd></div>
                            }
                            <div><dt>Exhausted</dt><dd>{{ c[side()].exhausted }}</dd></div>
                            <div><dt>Supply</dt><dd>{{ s.supply[side()] }}</dd></div>
                            @if (game.regions()) {
                                <div><dt>Claimed</dt><dd>{{ game.claimCount(side()) }}/{{ s.options.claimsToWin }}</dd></div>
                            } @else if (s.options.overflowTo === 'crux') {
                                <div><dt>Cruxes</dt><dd>{{ game.heldCount(side()) }}</dd></div>
                            }
                        </dl>
                    }
                    @if (showDice() && game.diceOf(side()).length) {
                        <div class="dice">
                            @for (d of game.diceOf(side()); track d.id) {
                                <app-meridian-die
                                    [face]="d.face"
                                    [used]="d.used"
                                    [compact]="true"
                                    [selected]="game.selectedDie()?.id === d.id"
                                    [clickable]="game.isHandDieClickable(d)"
                                    (picked)="game.onHandDie(d)">
                                </app-meridian-die>
                            }
                        </div>
                    }
                </section>
            } @else {
            <section
                class="panel player"
                [attr.data-side]="side()"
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
                        @if (game.regions()) {
                            <span>Claimed <b>{{ game.claimCount(side()) }}/{{ s.options.claimsToWin }}</b></span>
                        } @else if (s.options.overflowTo === 'crux') {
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
        }
    `,
    styleUrls: ['./meridian-player-panel.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianPlayerPanel {
    readonly game = inject(MeridianController);
    readonly side = input.required<PlayerSide>();
    /** A card with one headline number, for the 3D HUD. */
    readonly compact = input(false);
    readonly showDice = input(true);
}
