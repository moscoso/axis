import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Meridian } from 'axis-models';
import { HexGrid } from '../shared/hex-grid/hex-grid';
import { ACTION_COLOR } from './meridian-3d/world/mark-colors';
import { cellKey, LaneView, MeridianController } from './meridian.controller';
import { GhostRune, MeridianBoard } from './meridian-board/meridian-board';
import { MeridianDialogs } from './meridian-dialogs/meridian-dialogs';
import { FACE_ICON, MeridianDie } from './meridian-die/meridian-die';
import { MeridianLog } from './meridian-log/meridian-log';
import { MeridianPlayerPanel } from './meridian-player-panel/meridian-player-panel';

/** The 2D Meridian playtest page. Game flow lives in {@link MeridianController}. */
@Component({
    selector: 'app-meridian-page',
    standalone: true,
    imports: [HexGrid, MeridianBoard, MeridianDie, MeridianDialogs, MeridianLog, MeridianPlayerPanel],
    providers: [MeridianController],
    templateUrl: './meridian.page.html',
    styleUrls: ['./meridian.page.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianPage {
    readonly game = inject(MeridianController);
    readonly icon = FACE_ICON;
    /** Push wears its action color (`mark-colors.ts`), as on the 3D HUD. */
    readonly pushColor = ACTION_COLOR.push;

    /** The Rune the hovered move would place, in the state it would enter (Resonance decides on the regions map). */
    readonly ghost = computed<GhostRune | null>(() => {
        const s = this.game.state();
        const action = this.game.hoveredAction();
        if (!s || action?.type !== 'place') return null;
        const placed = this.game.preview()?.board[action.target.row][action.target.col].rune;
        return { key: cellKey(action.target), owner: s.turn, state: placed?.state ?? s.options.runesEnter };
    });

    laneLabel(lane: LaneView): string {
        const name = Meridian.faceName(lane.element);
        const where = lane.claim ? `claimed by ${Meridian.sideName(lane.claim)}` : Meridian.laneText(lane.current);
        return `${name} lane, ${where}${lane.action ? '. Push it with your die.' : ''}`;
    }
}
