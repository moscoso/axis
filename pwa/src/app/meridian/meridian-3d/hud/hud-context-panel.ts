import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Meridian } from 'axis-models';
import { MeridianController } from '../../meridian.controller';
import { diceText, distinctMoves, Move, MOVE_ICON, MOVE_KINDS, MOVE_MARK, MOVE_NAME, MOVE_SHORT, MoveKind, moveTitle } from '../../meridian-moves';
import { FORCE_COLOR, markColor } from '../world/mark-colors';
import { HudFace } from './hud-face';
import { HudForceTrack } from './hud-force-track';
import { HudMoveSummary } from './hud-move-summary';
import { dieBrief, dieDetail, faceColor, summarize } from './hud-text';

type Mode = 'draft' | 'act' | 'last';

/** What each move does, in a line, for the move list. */
const BRIEF: Record<MoveKind, (o: Meridian.Options) => string> = {
    evolve: () => 'One die: your Rune → Gem or Gem → Atom, on its element. Then it pulses.',
    attack: o =>
        o.damage === 'toughness'
            ? `One die: a hit on their piece, on its element (a Rune breaks; a Gem drops after 2 hits, an Atom after 3). ${o.attackForce} Force a hit.`
            : `One die: their piece one tier down, on its element (a Rune breaks). ${o.attackForce} Force each.`,
    rune: o => `One die: a Rune on an empty square${o.castOnElement ? ' of its element' : ''}. It pulses.`,
    gem: o => `Both dice as a pair: a Gem on an empty square${o.castOnElement ? ' of their element' : ''}. It pulses.`,
    strike: o =>
        `One die on its element: your Atom fires its × rays and stays. They ${o.damage === 'toughness' ? 'hit every piece of theirs they reach' : 'knock down the Gems and Runes of theirs they reach'}, ${o.attackForce} Force a hit.`,
    warp: o => `One die on its element sacrifices your Atom for ${o.warpForce} Force.`,
    pull: o => `Each die pulls the Force ${o.pullForce} toward you, a Wild no further: one die, or both at once.`,
};

/** A pool die's moves in a few words, by kind, counting squares: "Evolve 1 · Attack 2 · Rune 3". */
function opens(moves: Move[]): string {
    const parts = MOVE_KINDS.filter(k => k !== 'pull')
        .map(kind => ({ kind, n: new Set(moves.filter(m => m.kind === kind).map(m => (m.target ? m.target.row * 4 + m.target.col : -1))).size }))
        .filter(p => p.n > 0)
        .map(p => `${MOVE_SHORT[p.kind]} ${p.n}`);
    return parts.length ? parts.join(' · ') : 'nothing now';
}

/** What an Evolve or Attack does to its piece, for the target list. */
const RESULT: Record<string, string> = {
    activate: 'Rune → Gem',
    forge: 'Gem → Atom',
    strike: 'Gem → Rune',
    shatter: 'Rune breaks',
    crack: 'Atom → Gem',
};

/**
 * The right-hand panel of the 3D HUD: the dice on offer in the draft; in the
 * act phase your moves by name, then the chosen move's targets, and the
 * preview of the move pointed at or staged, with the other moves on its
 * square to switch to. While the human can't act it shrinks to the last move.
 */
@Component({
    selector: 'app-hud-context-panel',
    standalone: true,
    imports: [NgTemplateOutlet, HudFace, HudForceTrack, HudMoveSummary],
    templateUrl: './hud-context-panel.html',
    styleUrl: './hud-context-panel.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudContextPanel {
    readonly game = inject(MeridianController);

    readonly faceColor = faceColor;
    readonly faceName = Meridian.faceName;
    readonly forceText = Meridian.forceText;
    readonly moveName = MOVE_NAME;
    private readonly canHover = window.matchMedia?.('(hover: hover)').matches ?? true;

    readonly last = computed(() => summarize(this.game.state()?.lastEvents));

    readonly mode = computed<Mode | null>(() => {
        const s = this.game.state();
        if (!s) return null;
        if (this.game.canAct() && s.phase === 'draft') return 'draft';
        if (this.game.canAct() && s.phase === 'act') return 'act';
        return this.last() ? 'last' : null;
    });

    /**
     * The pool in the draft, each die with what it would open on the board now:
     * for you (with the die you may already hold, so its pairs count), and for
     * the other side, since taking a die also keeps it from them.
     */
    readonly choices = computed(() => {
        const s = this.game.state();
        if (!s || this.mode() !== 'draft') return [];
        const me = s.turn;
        const them = me === 'light' ? 'dark' : 'light';
        const staged = this.game.stagedDraft()?.dieId;
        return this.game.pool().map(die => ({
            die,
            name: Meridian.faceName(die.face),
            mine: opens(this.game.draftMovesFor(die, me)),
            theirs: opens(this.game.draftMovesFor(die, them)),
            them: Meridian.sideName(them),
            staged: die.id === staged,
            brief: dieBrief(s, die.face),
        }));
    });

    /** Draft: how to pick, with a mouse or a finger. */
    readonly draftHint = computed(() => {
        if (this.game.stagedDraft()) return this.canHover ? 'Click it again, or Confirm below. Esc puts it down.' : 'Tap it again, or Confirm below.';
        return this.canHover
            ? 'Point at a die to light its squares; click it to choose it, or drag it out of the tray.'
            : 'Tap a die to light its squares, tap it again to draft it, or drag it out of the tray.';
    });

    /** Draft: the order the dice will then be used in. */
    readonly actOrder = computed(() => {
        const s = this.game.state();
        return s ? Meridian.actOrder(s).map(Meridian.sideName).join(' · ') : '';
    });

    /** The one die chosen, with what it does, while no move is named. */
    readonly die = computed(() => {
        const s = this.game.state();
        const die = this.mode() === 'act' && !this.game.moveKind() ? this.game.selectedDie() : null;
        if (!s || !die) return null;
        return { face: die.face, title: `${Meridian.faceName(die.face)} die`, lines: dieDetail(s, die.face) };
    });

    /** Every move open now by name, Pull included, with its count for the chosen dice. */
    readonly rows = computed(() => {
        const s = this.game.state();
        if (!s || this.mode() !== 'act') return [];
        return this.game.moveMenu().map(k => ({
            ...k,
            name: MOVE_NAME[k.kind],
            icon: MOVE_ICON[k.kind],
            color: markColor(MOVE_MARK[k.kind]) ?? '#ffffff',
            brief: BRIEF[k.kind](s.options),
        }));
    });

    /** The named move's targets for the chosen dice, each with the dice it spends. */
    readonly targets = computed(() => {
        const s = this.game.state();
        const kind = this.game.moveKind();
        if (!s || !kind || this.mode() !== 'act') return [];
        const staged = this.game.stagedMove()?.id;
        const list: { move: Move; square: string; result: string; faces: Meridian.Face[]; color: string; staged: boolean; aria: string }[] = [];
        for (const moves of this.game.squareMoves().values()) {
            // Two same-faced dice make the same move: list it once.
            for (const move of distinctMoves(s, moves)) {
                if (move.kind !== kind) continue;
                const faces = move.dice.map(id => s.dice.find(d => d.id === id)!.face);
                list.push({
                    move,
                    square: Meridian.coordName(move.target!),
                    result: RESULT[move.mark] ?? '',
                    faces,
                    color: markColor(move.mark) ?? '#ffffff',
                    staged: move.id === staged,
                    aria: `${moveTitle(s, move)} with ${diceText(s, move)}`,
                });
            }
        }
        return list.sort((a, b) => a.square.localeCompare(b.square) || a.faces.length - b.faces.length);
    });

    /** How many squares the named move reaches, as its chip counts them (a square two dice reach is one). */
    readonly targetSquares = computed(() => new Set(this.targets().map(t => t.square)).size);

    readonly preview = computed(() => summarize(this.game.preview()?.lastEvents));

    /** The previewed move in words, in its action's color. */
    readonly previewTitle = computed(() => {
        const s = this.game.state();
        const m = this.game.previewMove();
        if (!s || !m) return null;
        const text = `${moveTitle(s, m)} with ${diceText(s, m)}`;
        return { text, color: m.kind === 'pull' ? FORCE_COLOR : (markColor(m.mark) ?? '#ffffff'), staged: !!this.game.stagedMove() };
    });

    /** The other moves on the staged move's square, to switch to. */
    readonly alternatives = computed(() => {
        const s = this.game.state();
        if (!s) return [];
        return this.game.alternatives().map(move => ({
            move,
            label: `${MOVE_NAME[move.kind]} with ${diceText(s, move)}`,
            color: markColor(move.mark) ?? '#ffffff',
        }));
    });

    /** The Force track, when the previewed move moves it. */
    readonly forceTrack = computed(() => {
        const s = this.game.state();
        const force = this.game.previewForce();
        if (!s || !this.preview() || force === null) return null;
        return { slots: this.game.forceSlots(), value: force, current: s.force };
    });

    readonly hint = computed(() => {
        const staged = this.game.stagedMove();
        if (staged) return this.canHover ? 'Ready: confirm with the action button or Enter. Esc puts it down.' : 'Ready: confirm with the action button.';
        if (!this.game.targets().size) return this.game.moveKind() ? 'No target for this move with these dice.' : '';
        // With nothing chosen no square is lit, but every one with a move still previews and plays.
        if (!this.game.marksAll()) return this.canHover ? 'Pick a move or a die to light its squares, or hover any square to preview it.' : 'Pick a move or a die to light its squares, or tap any square to preview it.';
        return this.canHover ? 'Hover a lit square to preview it, click to choose it.' : 'Tap a lit square to preview it.';
    });

    /** Pointing at a move's row shows its targets on the board and previews the first; at the Pull, its Force move. */
    peek(kind: MoveKind | null): void {
        this.game.peekKind.set(kind === 'pull' ? null : kind);
        if (kind === 'pull') this.game.hoveredMove.set(this.game.pullMove()?.action ?? null);
        else if (this.game.hoveredMove()?.type === 'pull') this.game.hoveredMove.set(null);
    }

    pick(die: Meridian.Die): void {
        this.game.onPoolDie(die);
    }
}
