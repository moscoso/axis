import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Meridian, PlayerSide } from 'axis-models';
import { HudFace } from '../meridian-3d/hud/hud-face';
import { faceColor } from '../meridian-3d/hud/hud-text';
import { FACE_ICON, MeridianDie } from '../meridian-die/meridian-die';
import { MeridianController } from '../meridian.controller';

/** One element's standing for a side: claimed (or Crux held), leaning its way, or neither. */
interface Pip {
    element: Meridian.Element;
    state: 'claimed' | 'leaning' | 'none';
    label: string;
}

/** One side's supply, Rune counts and dice. Clicking a held die selects it. */
@Component({
    selector: 'app-meridian-player-panel',
    standalone: true,
    imports: [MeridianDie, HudFace],
    template: `
        @if (game.state(); as s) {
            @if (compact()) {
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
                            <span class="tag lead" [attr.title]="game.crystals() ? 'Leads this round' : null">Lead</span>
                        }
                        @if (game.nextLead() === side()) {
                            <span class="tag next" title="Would lead the next round if it began now: the Rift decides">Next</span>
                        }
                    </div>
                    @if (headline(); as h) {
                        <div class="headline">
                            <b>{{ h.value }}@if (h.of) {<span>/{{ h.of }}</span>}@if (h.delta) {<em [attr.aria-label]="'preview ' + h.delta">{{ h.delta > 0 ? '+' : '' }}{{ h.delta }}</em>}</b>
                            <small>{{ h.label }}</small>
                        </div>
                    }
                    @if (game.counts(); as c) {
                        <dl class="facts">
                            @if (game.crystals()) {
                                <div><dt>Charged</dt><dd>{{ c[side()].active }}</dd></div>
                            } @else if (headline()?.label !== 'Active') {
                                <div><dt>Active</dt><dd>{{ c[side()].active }}</dd></div>
                            }
                            <div><dt>Exhausted</dt><dd>{{ c[side()].exhausted }}</dd></div>
                            <div><dt>Supply</dt><dd>{{ s.supply[side()] }}</dd></div>
                            @if (game.crystals()) {
                                <div title="Runes shattered or detonated: out of the game"><dt>Lost</dt><dd>{{ s.lost[side()] }}</dd></div>
                            }
                        </dl>
                    }
                    @if (pips().length) {
                        <ul class="pips" [attr.aria-label]="game.regions() ? 'Elements' : 'Cruxes'">
                            @for (p of pips(); track p.element) {
                                <li [attr.data-state]="p.state" [style.--el]="'var(--color-' + p.element + ')'" [attr.title]="p.label" [attr.aria-label]="p.label" role="img">
                                    <span class="material-symbols-outlined" aria-hidden="true">{{ icon[p.element] }}</span>
                                </li>
                            }
                        </ul>
                    }
                    @if (showDice() && game.diceOf(side()).length) {
                        <div class="dice">
                            @for (d of game.diceOf(side()); track d.id) {
                                <button
                                    type="button"
                                    class="die"
                                    [style.--el]="faceColor(d.face)"
                                    [class.used]="d.used"
                                    [class.selected]="game.selectedDie()?.id === d.id"
                                    [disabled]="!game.isHandDieClickable(d)"
                                    [attr.aria-pressed]="game.isHandDieClickable(d) ? game.selectedDie()?.id === d.id : null"
                                    [attr.aria-label]="faceName(d.face) + ' die' + (d.used ? ', used' : '')"
                                    (click)="game.onHandDie(d)">
                                    <app-hud-face [face]="d.face"></app-hud-face>
                                </button>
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
                        <span>{{ game.crystals() ? 'Charged' : 'Active' }} <b>{{ c[side()].active }}</b></span>
                        <span>Exhausted <b>{{ c[side()].exhausted }}</b></span>
                        @if (game.crystals()) {
                            <span>Crystals <b>{{ game.crystalCounts()[side()] }}</b></span>
                            <span>Lost <b>{{ s.lost[side()] }}</b></span>
                        } @else if (game.regions()) {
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
    styleUrls: ['./meridian-player-panel.scss', './meridian-player-card.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianPlayerPanel {
    readonly game = inject(MeridianController);
    readonly side = input.required<PlayerSide>();
    /** A card with one headline number, for the 3D HUD. */
    readonly compact = input(false);
    readonly showDice = input(true);

    readonly icon = FACE_ICON;
    readonly faceName = Meridian.faceName;

    /** A face's color for the compact card's dice (the Wild has no side color). */
    readonly faceColor = faceColor;

    /**
     * The number that decides the game: Crystals (v3.5, with the hovered
     * move's change as `delta`), claims (regions), score (points scoring) or
     * Active Runes.
     */
    readonly headline = computed(() => {
        const s = this.game.state();
        const side = this.side();
        if (!s) return null;
        if (Meridian.isCrystals(s)) {
            const now = Meridian.crystalCount(s)[side];
            return { value: now, of: 0, label: 'Crystals', delta: this.game.crystalCounts()[side] - now };
        }
        if (Meridian.isRegions(s)) return { value: this.game.claimCount(side), of: s.options.claimsToWin, label: 'Claimed', delta: 0 };
        const score = this.game.score(side);
        if (score !== null) return { value: score, of: 0, label: 'Score', delta: 0 };
        return { value: Meridian.countRunes(s)[side].active, of: 0, label: 'Active', delta: 0 };
    });

    /** Regions: each element claimed by this side or leaning its way. Lines (v1.3): each Crux it holds. v3.5: none. */
    readonly pips = computed<Pip[]>(() => {
        const s = this.game.state();
        const side = this.side();
        if (!s || Meridian.isCrystals(s)) return [];
        const name = Meridian.faceName;
        if (Meridian.isRegions(s)) {
            return Meridian.ELEMENTS.map(element => {
                const claim = s.claims[element];
                const lane = s.lanes[element];
                const leaning = !claim && Meridian.laneHolder(s, element) === side;
                const label = claim
                    ? `${name(element)}: claimed by ${Meridian.sideName(claim)}`
                    : `${name(element)}: ${Meridian.laneText(lane)}`;
                return { element, state: claim === side ? 'claimed' : leaning ? 'leaning' : 'none', label };
            });
        }
        if (s.options.overflowTo !== 'crux') return [];
        return s.cruxes.map(({ element }) => {
            const dial = s.cruxDials[element];
            const held = Meridian.cruxHolder(s, element) === side;
            const label = `${name(element)} Crux: ${dial === 0 ? 'neutral' : Meridian.laneText(dial)}${held ? ', held' : ''}`;
            return { element, state: held ? 'claimed' : 'none', label };
        });
    });
}
