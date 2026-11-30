import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Axis } from 'axis-models';
import { RulesCodex } from '../codex/rules-codex';
import { GameController } from '../game.controller';
import { PlaytestRecord } from '../playtests';
import { NumberOption, OPTION_GROUPS, OptionField } from '../rule-options';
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
    /** The current rules draft, whose playtest variants the setup offers; the first variant is the draft itself. */
    readonly draft = Axis.CURRENT_DRAFT;
    readonly firstVariant = Object.keys(Axis.VARIANTS)[0];

    /**
     * The setup's option cards: every group (v3.10's own rules only with that
     * rule set, or while one is on), each without the options that don't
     * matter under the others (a flat Pull's Force, say, under a territory Pull).
     */
    readonly groups = computed(() => {
        const o = this.game.setup().options;
        const legacy = o.pullBoth || o.earlyEndings || this.game.preset() === 'v3.10';
        return OPTION_GROUPS.filter(g => !('legacy' in g) || legacy).map(g => ({
            title: g.title,
            fields: (g.fields as readonly OptionField[]).filter(f => !f.when || f.when(o)),
        }));
    });

    /** An option's value in the setup. */
    value(f: OptionField): unknown {
        return (this.game.setup().options as unknown as Record<string, unknown>)[f.key];
    }

    /** A number option as shown: its value, or its name for 0 ("Off"). */
    shown(f: OptionField): string {
        const v = this.value(f) as number;
        return v === 0 && f.range?.none ? f.range.none : String(v);
    }

    set(f: OptionField, value: string | boolean): void {
        this.game.setOption(f.key, value as never);
    }

    step(f: OptionField, delta: number): void {
        if (f.range) this.game.stepOption(f.key as NumberOption, delta, f.range.min, f.range.max);
    }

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
