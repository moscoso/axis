import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { HexGrid } from '../shared/hex-grid/hex-grid';
import { cellKey, MeridianController } from './meridian.controller';
import { GhostRune, MeridianBoard } from './meridian-board/meridian-board';
import { MeridianDialogs } from './meridian-dialogs/meridian-dialogs';
import { MeridianDie } from './meridian-die/meridian-die';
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

    readonly ghost = computed<GhostRune | null>(() => {
        const s = this.game.state();
        const action = this.game.hoveredAction();
        if (!s || action?.type !== 'place') return null;
        return { key: cellKey(action.target), owner: s.turn, state: s.options.runesEnter };
    });
}
