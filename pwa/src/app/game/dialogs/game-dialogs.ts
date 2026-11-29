import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Axis } from 'axis-models';
import { RulesCodex } from '../codex/rules-codex';
import { GameController } from '../game.controller';
import { PlaytestRecord } from '../playtests';
import { JewelButton } from './jewel-button';
import { LaunchBar } from './launch-bar';

const REASON: Record<Axis.WinReason, string> = {
    forcebreak: 'Forcebreak',
    atoms: 'Atoms',
    atommate: 'Atommate',
};

/** The rules, new-game, playtests and result dialogs. */
@Component({
    selector: 'app-game-dialogs',
    standalone: true,
    imports: [RulesCodex, JewelButton, LaunchBar],
    templateUrl: './game-dialogs.html',
    styleUrls: ['./game-dialogs.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameDialogs {
    readonly game = inject(GameController);

    /** The latest games first. */
    readonly recent = computed(() => [...this.game.records.games()].reverse().slice(0, 40));

    resultOf(r: PlaytestRecord): string {
        if (r.winner === 'draw') return 'Draw';
        const side = Axis.sideName(r.winner);
        const who = r.mode === 'bot' && r.humanSide ? `${r.winner === r.humanSide ? 'You' : 'Bot'} (${side})` : side;
        const tally = r.reason === 'atoms' ? ` ${r.atoms.light}–${r.atoms.dark}` : '';
        // Games recorded under earlier drafts may have been won another way: say it as recorded.
        return `${who} won by ${REASON[r.reason] ?? r.reason}${tally}`;
    }

    dateOf(r: PlaytestRecord): string {
        const d = new Date(r.finishedAt);
        return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
    }

    clearAll(): void {
        if (confirm(`Delete all ${this.game.records.games().length} recorded games? Export them first if you want to keep them.`)) this.game.records.clear();
    }
}
