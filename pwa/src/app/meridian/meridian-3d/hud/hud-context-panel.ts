import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Meridian, PlayerSide } from 'axis-models';
import { MeridianController } from '../../meridian.controller';
import { HudLanePicker } from './hud-lane-picker';
import { HudLaneTrack } from './hud-lane-track';
import { HudMoveSummary } from './hud-move-summary';
import { dieBrief, dieDetail, faceColor, ICON, summarize } from './hud-text';

type Mode = 'draft' | 'hand' | 'die' | 'last';

/**
 * The right-hand panel of the 3D HUD, where the empty tray would be: the dice
 * on offer, the selected die and what it does, its choices (the Axis lanes for
 * a Light or Dark die) and the engine's preview of the hovered move. While
 * the human can't act it shrinks to the last move.
 */
@Component({
    selector: 'app-hud-context-panel',
    standalone: true,
    imports: [HudLanePicker, HudLaneTrack, HudMoveSummary],
    templateUrl: './hud-context-panel.html',
    styleUrl: './hud-context-panel.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudContextPanel {
    readonly game = inject(MeridianController);
    /** A touch tap previewed a square and waits for a second tap. */
    readonly touchArmed = input(false);

    readonly icon = ICON;
    readonly faceColor = faceColor;
    readonly faceName = Meridian.faceName;
    readonly laneText = Meridian.laneText;
    private readonly canHover = window.matchMedia?.('(hover: hover)').matches ?? true;

    readonly last = computed(() => summarize(this.game.state()?.lastEvents));

    readonly mode = computed<Mode | null>(() => {
        const s = this.game.state();
        if (!s) return null;
        if (this.game.canAct() && s.phase === 'draft') return 'draft';
        if (this.game.canAct() && s.phase === 'inscribe') return this.game.selectedDie() ? 'die' : 'hand';
        return this.last() ? 'last' : null;
    });

    /** The pool (draft) or the dice in hand, each with what it would do for the side to move. */
    readonly choices = computed(() => {
        const s = this.game.state();
        const mode = this.mode();
        if (!s || (mode !== 'draft' && mode !== 'hand')) return [];
        const dice = mode === 'draft' ? this.game.pool() : this.game.heldNow();
        return dice.map(die => ({ die, name: Meridian.faceName(die.face), brief: dieBrief(s, die.face, s.turn) }));
    });

    /** Draft: the order the dice will then be used in. */
    readonly actOrder = computed(() => {
        const s = this.game.state();
        return s ? Meridian.inscribeOrder(s).map(Meridian.sideName).join(' · ') : '';
    });

    /** Rally, explained with the engine's own count of Runes it would flip. */
    readonly rallyText = computed(() => {
        const s = this.game.state();
        const rally = this.game.rally();
        const face = s?.dice.find(d => d.id === rally?.dieIds[0])?.face;
        if (!s || !face || !Meridian.isElement(face)) return '';
        const n = Meridian.rallyFlips(s, s.turn, face);
        const where = Meridian.isRegions(s) ? 'region' : 'row and column';
        return `Rally: spend both ${Meridian.faceName(face)} dice to turn ${n} Exhausted Rune${n === 1 ? '' : 's'} in its ${where} Active.`;
    });

    readonly die = computed(() => {
        const s = this.game.state();
        const die = this.mode() === 'die' ? this.game.selectedDie() : null;
        if (!s || !die) return null;
        const element = Meridian.isElement(die.face);
        const openResonant =
            element && Meridian.isRegions(s) ? s.board.flat().filter(c => c.region === die.face && !c.rune).length : null;
        return {
            face: die.face,
            title: `${Meridian.faceName(die.face)} die`,
            lines: dieDetail(s, die.face, s.turn, this.game.canOverride()),
            openResonant,
            pickLane: !element && Meridian.isRegions(s),
            // The other die in hand, unless it shows the same face.
            other: this.game.heldNow().find(d => d.id !== die.id && d.face !== die.face) ?? null,
        };
    });

    /** Light/Dark die on the regions map: the side its lanes run toward. */
    readonly toward = computed<PlayerSide | null>(() => {
        const face = this.die()?.face;
        return face && !Meridian.isElement(face) && this.die()?.pickLane ? face : null;
    });

    readonly preview = computed(() => summarize(this.game.preview()?.lastEvents));

    /** Lanes (regions) the preview moves, or the Rift (lines), to draw as tracks. */
    readonly previewTracks = computed(() => {
        const s = this.game.state();
        if (!s || !this.preview()) return [];
        if (Meridian.isRegions(s)) {
            return this.game
                .lanes()
                .filter(l => l.value !== l.current)
                .map(l => ({ key: l.element, name: Meridian.faceName(l.element), color: faceColor(l.element), slots: this.game.laneSlots(), value: l.value, current: l.current }));
        }
        const rift = this.game.previewRift();
        return rift === null
            ? []
            : [{ key: 'rift', name: 'Rift', color: 'var(--color-light)', slots: this.game.riftSlots(), value: rift, current: s.rift }];
    });

    readonly hint = computed(() => {
        const d = this.die();
        if (!d) return '';
        if (this.game.overrideMode() && !this.game.overrideFrom()) return 'Pick one of your Active Runes to exhaust.';
        if (!d.pickLane && this.game.targets().size === 0) return 'No square to use this die on.';
        if (!this.canHover) return `Tap a ${d.pickLane ? 'lane' : 'lit square'} to preview it, then tap again to confirm.`;
        return d.pickLane ? 'Hover a lane to preview it.' : 'Hover a lit square to preview its effects.';
    });

    pick(die: Meridian.Die): void {
        if (this.mode() === 'draft') this.game.onPoolDie(die);
        else this.game.onHandDie(die);
    }
}
