import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MeridianController } from '../meridian.controller';

/** The rules, new-game and result dialogs, shared by the 2D and 3D pages. */
@Component({
    selector: 'app-meridian-dialogs',
    standalone: true,
    templateUrl: './meridian-dialogs.html',
    styleUrls: ['./meridian-dialogs.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianDialogs {
    readonly game = inject(MeridianController);
}
