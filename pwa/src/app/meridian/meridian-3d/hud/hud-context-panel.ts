import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Meridian, PlayerSide } from 'axis-models';
import { MeridianController } from '../../meridian.controller';
import { ACTION_COLOR } from '../world/mark-colors';
import { HudFace } from './hud-face';
import { HudLanePicker } from './hud-lane-picker';
import { HudLaneTrack } from './hud-lane-track';
import { HudMoveSummary } from './hud-move-summary';
import { buildText, dieBrief, dieDetail, faceColor, ICON, summarize, transmuteText } from './hud-text';

type Mode = 'draft' | 'hand' | 'die' | 'last';

/**
 * v3.5+: the board's target kinds, in the order the legend lists them, each
 * in its action's color (`mark-colors.ts`). Every climb is an Evolve and every
 * knock-down an Attack, with its result; a plain Cast's swatch is dimmed, as
 * its squares are on the board.
 */
const LEGEND: { kind: string; label: string; color: string; dim?: boolean }[] = [
    { kind: 'resonate', label: 'Cast · Gem', color: ACTION_COLOR.resonate },
    { kind: 'inscribe', label: 'Cast · Rune', color: ACTION_COLOR.inscribe, dim: true },
    { kind: 'activate', label: 'Evolve · Rune → Gem', color: ACTION_COLOR.activate },
    { kind: 'forge', label: 'Evolve · Gem → Atom', color: ACTION_COLOR.forge },
    { kind: 'detonate', label: 'Burst', color: ACTION_COLOR.detonate },
    { kind: 'strike', label: 'Attack · Gem → Rune', color: ACTION_COLOR.strike },
    { kind: 'shatter', label: 'Attack · breaks', color: ACTION_COLOR.shatter },
    { kind: 'crack', label: 'Attack · Atom → Gem', color: ACTION_COLOR.crack },
    { kind: 'transmute', label: 'Warp', color: ACTION_COLOR.transmute },
    { kind: 'build', label: 'Build', color: ACTION_COLOR.build },
];

/**
 * The right-hand panel of the 3D HUD, where the empty tray would be: the dice
 * on offer, the selected die and what it does, its choices (the Axis lanes for
 * a Light or Dark die) and the engine's preview of the hovered move. While
 * the human can't act it shrinks to the last move.
 */
@Component({
    selector: 'app-hud-context-panel',
    standalone: true,
    imports: [NgTemplateOutlet, HudFace, HudLanePicker, HudLaneTrack, HudMoveSummary],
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
    /** Build and Warp buttons wear their actions' colors, whatever the pair's element. */
    readonly buildColor = ACTION_COLOR.build;
    readonly warpColor = ACTION_COLOR.transmute;
    private readonly canHover = window.matchMedia?.('(hover: hover)').matches ?? true;

    readonly last = computed(() => summarize(this.game.state()?.lastEvents, this.game.crystals()));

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
        return `Rally: both ${Meridian.faceName(face)} dice turn ${n} of your Rune${n === 1 ? '' : 's'} in its ${where} into Gem${n === 1 ? '' : 's'}.`;
    });

    readonly die = computed(() => {
        const s = this.game.state();
        const die = this.mode() === 'die' ? this.game.selectedDie() : null;
        if (!s || !die) return null;
        const element = Meridian.isElement(die.face);
        // v3.5+'s legend already counts the resonant squares.
        const openResonant =
            element && Meridian.isRegions(s) && !Meridian.isCrystals(s) ? s.board.flat().filter(c => c.region === die.face && !c.rune).length : null;
        return {
            face: die.face,
            title: `${Meridian.faceName(die.face)} die`,
            lines: dieDetail(s, die.face, s.turn, this.game.canOverride()),
            openResonant,
            pickLane: !element && Meridian.isRegions(s) && !Meridian.isCrystals(s),
            // The other die in hand, unless it shows the same face.
            other: this.game.heldNow().find(d => d.id !== die.id && d.face !== die.face) ?? null,
        };
    });

    /** Light/Dark die on the regions map: the side its lanes run toward. */
    readonly toward = computed<PlayerSide | null>(() => {
        const face = this.die()?.face;
        return face && face !== 'wild' && !Meridian.isElement(face) && this.die()?.pickLane ? face : null;
    });

    readonly preview = computed(() => summarize(this.game.preview()?.lastEvents, this.game.crystals()));

    /** v3.5+: the selected die's targets by kind, in the colors of the board's marks. */
    readonly legend = computed(() => {
        const die = this.game.selectedDie();
        if (!die || !this.game.crystals() || this.mode() !== 'die') return [];
        const counts = new Map<string, number>();
        for (const kind of this.game.targetKinds().values()) counts.set(kind, (counts.get(kind) ?? 0) + 1);
        return LEGEND.filter(l => counts.get(l.kind)).map(l => ({ ...l, count: counts.get(l.kind)! }));
    });

    /** v3.5+: Warps open to the dice in hand (both), one per eligible Atom. */
    readonly transmute = computed(() => {
        const s = this.game.state();
        const list = this.game.canAct() ? this.game.transmutes() : [];
        if (!s || !list.length || (this.mode() !== 'hand' && this.mode() !== 'die')) return null;
        const first = list[0];
        const held = this.game.heldNow();
        const fits = held.length === 2 ? Meridian.pairOf(s, held[0].face, held[1].face) : null;
        const element = s.board[first.target.row][first.target.col].region!;
        return {
            element,
            text: transmuteText(s, fits ?? element),
            targets: list.map(action => ({ action, name: Meridian.coordName(action.target) })),
        };
    });

    /** v3.6+: Builds open to the dice in hand (both), one per empty square of their element. */
    readonly build = computed(() => {
        const s = this.game.state();
        const list = this.game.canAct() ? this.game.builds() : [];
        if (!s || !list.length || (this.mode() !== 'hand' && this.mode() !== 'die')) return null;
        // v3.8: with one die chosen the marked squares Cast Runes; the die's own lines say how to Cast a Gem.
        if (s.options.tiers && this.mode() === 'die') return null;
        const first = list[0];
        const held = this.game.heldNow();
        const fits = held.length === 2 ? Meridian.pairOf(s, held[0].face, held[1].face) : null;
        const element = s.board[first.target.row][first.target.col].region!;
        // v3.8: the pair Casts a Gem on any empty square: the board marks them all, so no buttons.
        const tiers = s.options.tiers;
        return {
            element,
            title: tiers ? 'Cast a Gem · both dice' : 'Build · both dice',
            text: buildText(s, fits ?? element),
            targets: tiers ? [] : list.map(action => ({ action, name: Meridian.coordName(action.target) })),
        };
    });

    /** Lanes (regions) the preview moves, or the Rift (lines), to draw as tracks. */
    readonly previewTracks = computed(() => {
        const s = this.game.state();
        if (!s || !this.preview()) return [];
        if (Meridian.isRegions(s) && !Meridian.isCrystals(s)) {
            return this.game
                .lanes()
                .filter(l => l.value !== l.current)
                .map(l => ({ key: l.element, name: Meridian.faceName(l.element), color: faceColor(l.element), slots: this.game.laneSlots(), value: l.value, current: l.current }));
        }
        const rift = this.game.previewRift();
        return rift === null
            ? []
            : [{ key: 'rift', name: 'Force', color: 'var(--color-light)', slots: this.game.riftSlots(), value: rift, current: s.rift }];
    });

    readonly hint = computed(() => {
        const d = this.die();
        if (!d) return '';
        if (this.game.overrideMode() && !this.game.overrideFrom()) return 'Pick one of your Gems to drop to a Rune.';
        if (!d.pickLane && this.game.targets().size === 0) {
            return d.face === 'wild' && this.game.push() ? 'No square for this die: Push the Force with it instead.' : 'No square for this die.';
        }
        if (!this.canHover) return `Tap a ${d.pickLane ? 'lane' : 'lit square'} to preview, again to confirm.`;
        return d.pickLane ? 'Hover a lane to preview it.' : 'Hover a lit square to preview it.';
    });

    /** For `tapMove`: previews a Warp or Build, as hovering its button does. */
    previewMove(action: Meridian.Action): () => void {
        return () => this.game.hoveredMove.set(action);
    }

    /** For `tapMove`: makes the Warp or Build. */
    commit(action: Meridian.Action): () => void {
        return () => (action.type === 'build' ? this.doBuild(action) : this.doTransmute(action));
    }

    /** Warps the Atom: the board's targets include Warps with or without a chosen die. */
    doTransmute(action: Meridian.Action): void {
        if (action.type === 'transmute') this.game.onCell(action.target);
    }

    /** v3.6+: Builds your Atom there. The board's targets include Builds only with no die chosen, so drop the choice first. */
    doBuild(action: Meridian.Action): void {
        if (action.type !== 'build') return;
        if (this.game.chosenDieId() !== null) this.game.chosenDieId.set(null);
        this.game.onCell(action.target);
    }

    pick(die: Meridian.Die): void {
        if (this.mode() === 'draft') this.game.onPoolDie(die);
        else this.game.onHandDie(die);
    }
}
