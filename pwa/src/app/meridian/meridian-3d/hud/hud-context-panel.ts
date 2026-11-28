import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Meridian } from 'axis-models';
import { MeridianController } from '../../meridian.controller';
import { ACTION_COLOR } from '../world/mark-colors';
import { HudFace } from './hud-face';
import { HudLaneTrack } from './hud-lane-track';
import { HudMoveSummary } from './hud-move-summary';
import { dieBrief, dieDetail, faceColor, gemText, summarize, transmuteText } from './hud-text';

type Mode = 'draft' | 'hand' | 'die' | 'last';

/**
 * The selected die's target kinds, in the order the legend lists them, each
 * in its action's color (`mark-colors.ts`). Every climb is an Evolve and every
 * knock-down an Attack, with its result; a plain Cast's swatch is dimmed, as
 * its squares are on the board.
 */
const LEGEND: { kind: string; label: string; color: string; dim?: boolean }[] = [
    { kind: 'inscribe', label: 'Cast · Rune', color: ACTION_COLOR.inscribe, dim: true },
    { kind: 'activate', label: 'Evolve · Rune → Gem', color: ACTION_COLOR.activate },
    { kind: 'forge', label: 'Evolve · Gem → Atom', color: ACTION_COLOR.forge },
    { kind: 'strike', label: 'Attack · Gem → Rune', color: ACTION_COLOR.strike },
    { kind: 'shatter', label: 'Attack · breaks', color: ACTION_COLOR.shatter },
    { kind: 'crack', label: 'Attack · Atom → Gem', color: ACTION_COLOR.crack },
    { kind: 'transmute', label: 'Warp', color: ACTION_COLOR.transmute },
];

/**
 * The right-hand panel of the 3D HUD, where the empty tray would be: the dice
 * on offer, the selected die and what it does, the pair's Gem and Warps, and
 * the engine's preview of the hovered move. While the human can't act it
 * shrinks to the last move.
 */
@Component({
    selector: 'app-hud-context-panel',
    standalone: true,
    imports: [NgTemplateOutlet, HudFace, HudLaneTrack, HudMoveSummary],
    templateUrl: './hud-context-panel.html',
    styleUrl: './hud-context-panel.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudContextPanel {
    readonly game = inject(MeridianController);
    /** A touch tap previewed a square and waits for a second tap. */
    readonly touchArmed = input(false);

    readonly faceColor = faceColor;
    readonly faceName = Meridian.faceName;
    readonly laneText = Meridian.laneText;
    /** Warp buttons wear the action's color, whatever the pair's element. */
    readonly warpColor = ACTION_COLOR.transmute;
    private readonly canHover = window.matchMedia?.('(hover: hover)').matches ?? true;

    readonly last = computed(() => summarize(this.game.state()?.lastEvents));

    readonly mode = computed<Mode | null>(() => {
        const s = this.game.state();
        if (!s) return null;
        if (this.game.canAct() && s.phase === 'draft') return 'draft';
        if (this.game.canAct() && s.phase === 'inscribe') return this.game.selectedDie() ? 'die' : 'hand';
        return this.last() ? 'last' : null;
    });

    /** The pool (draft) or the dice in hand, each with what it would do. */
    readonly choices = computed(() => {
        const s = this.game.state();
        const mode = this.mode();
        if (!s || (mode !== 'draft' && mode !== 'hand')) return [];
        const dice = mode === 'draft' ? this.game.pool() : this.game.heldNow();
        return dice.map(die => ({ die, name: Meridian.faceName(die.face), brief: dieBrief(s, die.face) }));
    });

    /** Draft: the order the dice will then be used in. */
    readonly actOrder = computed(() => {
        const s = this.game.state();
        return s ? Meridian.inscribeOrder(s).map(Meridian.sideName).join(' · ') : '';
    });

    readonly die = computed(() => {
        const s = this.game.state();
        const die = this.mode() === 'die' ? this.game.selectedDie() : null;
        if (!s || !die) return null;
        return {
            face: die.face,
            title: `${Meridian.faceName(die.face)} die`,
            lines: dieDetail(s, die.face),
            // The other die in hand, unless it shows the same face.
            other: this.game.heldNow().find(d => d.id !== die.id && d.face !== die.face) ?? null,
        };
    });

    readonly preview = computed(() => summarize(this.game.preview()?.lastEvents));

    /** The selected die's targets by kind, in the colors of the board's marks. */
    readonly legend = computed(() => {
        const die = this.game.selectedDie();
        if (!die || this.mode() !== 'die') return [];
        const counts = new Map<string, number>();
        for (const kind of this.game.targetKinds().values()) counts.set(kind, (counts.get(kind) ?? 0) + 1);
        return LEGEND.filter(l => counts.get(l.kind)).map(l => ({ ...l, count: counts.get(l.kind)! }));
    });

    /** Warps open to the dice in hand (both), one per eligible Atom. */
    readonly transmute = computed(() => {
        const s = this.game.state();
        const list = this.game.canAct() ? this.game.transmutes() : [];
        if (!s || !list.length || (this.mode() !== 'hand' && this.mode() !== 'die')) return null;
        const first = list[0];
        const held = this.game.heldNow();
        const fits = held.length === 2 ? Meridian.pairOf(s, held[0].face, held[1].face) : null;
        const element = s.board[first.target.row][first.target.col].region;
        return {
            text: transmuteText(s, fits ?? element),
            targets: list.map(action => ({ action, name: Meridian.coordName(action.target) })),
        };
    });

    /**
     * With no die chosen, how both dice in hand Cast a Gem as a pair. The
     * board marks every square it fits, so there are no buttons; with one die
     * chosen the marked squares Cast Runes and the die's own lines say how to
     * Cast a Gem.
     */
    readonly gem = computed(() => {
        const s = this.game.state();
        const list = this.game.canAct() ? this.game.builds() : [];
        if (!s || !list.length || this.mode() !== 'hand') return null;
        const first = list[0];
        const held = this.game.heldNow();
        const fits = held.length === 2 ? Meridian.pairOf(s, held[0].face, held[1].face) : null;
        return gemText(s, fits ?? s.board[first.target.row][first.target.col].region);
    });

    /** The Force track, when the previewed move moves it. */
    readonly forceTrack = computed(() => {
        const s = this.game.state();
        const rift = this.game.previewRift();
        if (!s || !this.preview() || rift === null) return null;
        return { slots: this.game.riftSlots(), value: rift, current: s.rift };
    });

    readonly hint = computed(() => {
        if (!this.die()) return '';
        if (this.game.targets().size === 0) return 'No square for this die.';
        if (!this.canHover) return 'Tap a lit square to preview, again to confirm.';
        return 'Hover a lit square to preview it.';
    });

    /** For `tapMove`: previews a Warp, as hovering its button does. */
    previewMove(action: Meridian.Action): () => void {
        return () => this.game.hoveredMove.set(action);
    }

    /** For `tapMove`: makes the Warp. The board's targets include Warps with or without a chosen die. */
    commit(action: Meridian.Action): () => void {
        return () => {
            if (action.type === 'transmute') this.game.onCell(action.target);
        };
    }

    pick(die: Meridian.Die): void {
        if (this.mode() === 'draft') this.game.onPoolDie(die);
        else this.game.onHandDie(die);
    }
}
