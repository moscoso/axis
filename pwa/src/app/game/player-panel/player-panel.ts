import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Axis, PlayerSide } from 'axis-models';
import { HudFace } from '../play/hud/hud-face';
import { MoveGuide } from '../play/hud/move-guide';
import { faceColor, ICON } from '../play/hud/hud-text';
import { GameController } from '../game.controller';

/** The 3D HUD's card for one side: Atoms as the headline, piece counts and dice. Clicking a held die selects it. */
@Component({
    selector: 'app-player-panel',
    standalone: true,
    imports: [HudFace, MoveGuide],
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
                        @if (game.playerLabel(side()); as who) {
                            <span class="tag">{{ who }}</span>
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
                            @if (s.options.tiers === 4) {
                                <div title="Cores: tier 3"><dt>Cores</dt><dd>{{ c[side()].core }}</dd></div>
                            }
                            <div title="Spars: tier 2"><dt>Spars</dt><dd>{{ c[side()].spar }}</dd></div>
                            <div title="Runes: tier 1"><dt>Runes</dt><dd>{{ c[side()].rune }}</dd></div>
                            <div title="Runes voided: out of the game"><dt>Lost</dt><dd>{{ s.lost[side()] }}</dd></div>
                        </dl>
                    }
                    @if (moves(); as m) {
                        <div class="moves" [attr.aria-label]="'Moves this cycle: ' + m.said">
                            @for (k of m.list; track k.kind) {
                                <app-move-guide [kind]="k.kind" [mini]="true" [size]="20" [class.used]="k.used" [class.dim]="!k.used" [attr.title]="k.title"></app-move-guide>
                            }
                        </div>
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
    styleUrl: './player-card.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlayerPanel {
    readonly game = inject(GameController);
    readonly side = input.required<PlayerSide>();
    readonly showDice = input(true);

    readonly icon = ICON;
    readonly faceName = Axis.faceName;

    /** A face's color for the card's dice (the Wild has no side color). */
    readonly faceColor = faceColor;

    /**
     * The moves this side makes once a cycle (`moveLimit: 'each'`): Seed
     * (v3.16), Grow, Hack and Pull, each lit once made this cycle; a Nuke,
     * which takes both dice, shows only once made.
     */
    readonly moves = computed(() => {
        const s = this.game.state();
        if (!s || s.options.moveLimit !== 'each' || s.phase === 'game-over') return null;
        const spent = s.dice.filter(d => d.owner === this.side() && d.used);
        const did = {
            seed: spent.some(d => d.use === 'seed'),
            warpSquare: spent.some(d => d.use === 'warp'),
            grow: spent.some(d => d.use === 'grow'),
            hack: spent.some(d => d.use === 'hack'),
            pull: spent.some(d => d.pulled),
            nuke: spent.some(d => !d.use && !d.pulled),
        };
        const name = { seed: 'Seed', grow: 'Grow', hack: 'Hack', warpSquare: 'Warp', pull: 'Pull', nuke: 'Nuke' } as const;
        const kinds = (['seed', 'grow', 'hack', 'warpSquare', 'pull', 'nuke'] as const).filter(
            k => (k !== 'nuke' || did.nuke) && (k !== 'seed' || Axis.seeds(s)) && (k !== 'warpSquare' || Axis.warpsSquares(s))
        );
        const list = kinds.map(kind => ({ kind, used: did[kind], title: `${name[kind]}: ${did[kind] ? 'made this cycle' : 'open'}` }));
        const made = list.filter(k => k.used).map(k => name[k.kind]);
        return { list, said: made.length ? made.join(', ') : 'none yet' };
    });

    /** The number that decides the game: Atoms, with the hovered move's change as `delta`. */
    readonly headline = computed(() => {
        const s = this.game.state();
        const side = this.side();
        if (!s) return null;
        const now = Axis.atomCount(s)[side];
        return { value: now, delta: this.game.atomCounts()[side] - now };
    });
}
