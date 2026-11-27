import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Meridian } from 'axis-models';
import { MeridianController } from '../meridian.controller';
import { PlaytestRecord } from '../meridian-playtests';

const REASON: Record<Meridian.WinReason, string> = {
    'rift-break': 'Rift Break',
    'crux-lock': 'Crux Lock',
    dominion: 'Dominion',
    attrition: 'Attrition',
    crystals: 'Atoms',
    alignment: 'Alignment',
};

/** The rules, new-game, playtests and result dialogs, shared by the 2D and 3D pages. */
@Component({
    selector: 'app-meridian-dialogs',
    standalone: true,
    templateUrl: './meridian-dialogs.html',
    styleUrls: ['./meridian-dialogs.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianDialogs {
    readonly game = inject(MeridianController);

    /** The latest games first. */
    readonly recent = computed(() => [...this.game.playtests()].reverse().slice(0, 40));

    resultOf(r: PlaytestRecord): string {
        if (r.winner === 'draw') return 'Draw';
        const side = Meridian.sideName(r.winner);
        const who = r.mode === 'bot' && r.humanSide ? `${r.winner === r.humanSide ? 'You' : 'Bot'} (${side})` : side;
        const tally = r.reason === 'crystals' ? ` ${r.crystals.light}–${r.crystals.dark}` : '';
        return `${who} won by ${REASON[r.reason]}${tally}`;
    }

    dateOf(r: PlaytestRecord): string {
        const d = new Date(r.finishedAt);
        return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
    }

    clearAll(): void {
        if (confirm(`Delete all ${this.game.playtests().length} recorded games? Export them first if you want to keep them.`)) this.game.clearPlaytests();
    }
}
