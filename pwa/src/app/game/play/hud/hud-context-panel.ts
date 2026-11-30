import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Axis, PlayerSide } from 'axis-models';
import { GameController, TapBy, tapBy } from '../../game.controller';
import { MOVE_KINDS, MOVE_UI, MoveKind, pullForce } from '../../moves';
import { FORCE_COLOR, markColor } from '../world/mark-colors';
import { HudFace } from './hud-face';
import { HudForceTrack } from './hud-force-track';
import { MoveGuide } from './move-guide';
import { faceColor, ICON, summarize } from './hud-text';

type Mode = 'pick' | 'act' | 'last';

/** The moves these rules have, so the panel keeps one tile for each whatever the dice allow (a Warp and a pair's Spar only in older drafts). */
function kindsOf(o: Axis.Options): MoveKind[] {
    return MOVE_KINDS.filter(kind => {
        if (kind === 'seed') return Axis.seeds({ options: o }) || !o.energy;
        if (kind === 'warp') return !o.energy;
        if (kind === 'spar') return o.sparSeed;
        return true;
    });
}

/**
 * The right-hand panel of the 3D HUD, as a billboard: pictures and numbers,
 * no words (the rules' words live in the Rules screen). In the pick, the
 * dice on offer (pointing at one lights its squares on the board); in
 * the act phase a tile for each of your moves (its guide, and the squares it
 * reaches, or the Force a Pull gains), and the Force track with the hovered
 * move's change; while you can't act, the last move. Its size never depends
 * on what is pointed at, so it never scrolls or jumps.
 */
@Component({
    selector: 'app-hud-context-panel',
    standalone: true,
    imports: [NgTemplateOutlet, HudFace, HudForceTrack, MoveGuide],
    templateUrl: './hud-context-panel.html',
    styleUrl: './hud-context-panel.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudContextPanel {
    readonly game = inject(GameController);

    readonly faceColor = faceColor;
    readonly icon = ICON;

    readonly last = computed(() => summarize(this.game.state()?.lastEvents));

    readonly mode = computed<Mode | null>(() => {
        const s = this.game.state();
        if (!s) return null;
        if (this.game.canAct() && s.phase === 'pick') return 'pick';
        if (this.game.canAct() && s.phase === 'act') return 'act';
        return this.last() ? 'last' : null;
    });

    /** The pool in the pick: pointing at a die lights its squares on the board, which says the rest. */
    readonly choices = computed(() => {
        const s = this.game.state();
        if (!s || this.mode() !== 'pick') return [];
        const staged = this.game.stagedPick()?.dieId;
        return this.game.pool().map(die => ({ die, staged: die.id === staged, aria: `Pick the ${Axis.faceName(die.face)} die` }));
    });

    /** A tile for each move these rules have: its count for the chosen dice (a Pull, the Force it gains), lit when chosen. */
    readonly tiles = computed(() => {
        const s = this.game.state();
        if (!s || this.mode() !== 'act') return [];
        const menu = new Map(this.game.moveMenu().map(m => [m.kind, m]));
        const chosen = this.game.moveKind();
        const staged = this.game.stagedMove();
        // The other moves on the staged square: their tiles switch to them there.
        const here = new Set(this.game.alternatives().map(m => m.kind));
        const pull = this.game.pullMove();
        return kindsOf(s.options).map(kind => {
            const entry = menu.get(kind);
            const count = kind === 'pull' ? (pull ? pullForce(s, pull) : 0) : (entry?.count ?? 0);
            const open = kind === 'pull' ? !!pull : !!entry?.total;
            return {
                kind,
                badge: kind === 'pull' ? (pull ? `+${count}` : '') : String(entry ? entry.count || entry.total : 0),
                open,
                dim: !open || (kind !== 'pull' && !entry?.count),
                on: chosen === kind || staged?.kind === kind,
                here: here.has(kind),
                color: kind === 'pull' ? FORCE_COLOR : (markColor(MOVE_UI[kind].mark) ?? '#ffffff'),
                aria: `${MOVE_UI[kind].name}${kind === 'pull' ? (pull ? `: +${count} Force` : '') : `: ${entry?.count || entry?.total || 0} squares`}`,
                title: MOVE_UI[kind].name,
            };
        });
    });

    /** The Force track: where it stands, and where the previewed move would take it, with the change for the side acting. */
    readonly force = computed(() => {
        const s = this.game.state();
        if (!s) return null;
        const to = this.game.previewForce();
        const sign = s.turn === 'light' ? 1 : -1;
        const delta = to === null ? 0 : (to - s.force) * sign;
        return { slots: this.game.forceSlots(), value: to ?? s.force, current: s.force, delta: delta ? `${delta > 0 ? '+' : '−'}${Math.abs(delta)}` : '' };
    });

    /** The last move as a picture: who, which move (or the die they picked), where, and what it did to the Force. */
    readonly lastMove = computed(() => {
        const s = this.game.state();
        const summary = this.last();
        if (!s || !summary) return null;
        let side: PlayerSide | null = summary.player;
        let kind: MoveKind | null = null;
        let face: Axis.Face | null = null;
        let square = '';
        let force = 0;
        for (const e of s.lastEvents) {
            if (kind || face) {
                if (e.type === 'Force Moved') force += (e.payload.to - e.payload.from) * (side === 'dark' ? -1 : 1);
                if (e.type === 'Turn Started' || e.type === 'Cycle Started') break;
                continue;
            }
            switch (e.type) {
                case 'Die Picked':
                    side = e.payload.player;
                    face = e.payload.face;
                    break;
                case 'Piece Seeded':
                    side = e.payload.player;
                    kind = e.payload.grow ? 'grow' : e.payload.pairDieId !== undefined ? 'spar' : 'seed';
                    square = Axis.coordName(e.payload.position);
                    break;
                case 'Die Used':
                    side = e.payload.player;
                    kind = e.payload.use;
                    square = Axis.coordName(e.payload.position);
                    break;
                case 'Atom Nuked':
                    side = e.payload.player;
                    kind = 'nuke';
                    square = Axis.coordName(e.payload.position);
                    break;
                case 'Atom Warped':
                    side = e.payload.player;
                    kind = 'warp';
                    square = `${Axis.coordName(e.payload.from)}→${Axis.coordName(e.payload.to)}`;
                    break;
                case 'Dice Pulled':
                    side = e.payload.player;
                    kind = 'pull';
                    break;
            }
        }
        const aria = `${summary.player ? `${Axis.sideName(summary.player)}: ` : ''}${summary.action}. ${summary.chips.map(c => c.text).join('. ')}`;
        return { side, kind, face, square, force: force ? `${force > 0 ? '+' : '−'}${Math.abs(force)}` : '', aria };
    });

    /** A tile: on the staged square, switch to its move there; otherwise choose the move (again, let it go). A click on the Pull makes it. */
    onTile(kind: MoveKind, by: TapBy): void {
        const there = this.game.alternatives().find(m => m.kind === kind);
        if (there) this.game.play(there.action, by);
        else this.game.chooseKind(kind, by);
    }

    readonly by = tapBy;

    /** Pointing at a move's tile shows its targets on the board and previews the first; at the Pull, its Force move. */
    peek(kind: MoveKind | null): void {
        this.game.peekKind.set(kind === 'pull' ? null : kind);
        if (kind === 'pull') this.game.hoveredMove.set(this.game.pullMove()?.action ?? null);
        else if (this.game.hoveredMove()?.type === 'pull') this.game.hoveredMove.set(null);
    }

    pick(die: Axis.Die, by: TapBy): void {
        this.game.onPoolDie(die, by);
    }
}
