import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Meridian, PlayerSide, Position } from 'axis-models';
import { FACE_ICON } from '../meridian-die/meridian-die';
import { cellKey } from '../meridian.controller';

/** A Rune drawn where it would land if the hovered move is made. */
export interface GhostRune {
    key: number;
    owner: PlayerSide;
    state: Meridian.RuneState;
}

const BADGE: Record<Meridian.EffectKind, string> = {
    placed: '',
    charged: '+',
    overflow: 'Rift',
    exhausted: '×',
    shattered: 'Shatter',
    override: 'Override',
};

@Component({
    selector: 'app-meridian-board',
    standalone: true,
    templateUrl: './meridian-board.html',
    styleUrls: ['./meridian-board.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianBoard {
    readonly board = input.required<Meridian.Cell[][]>();
    /** Squares the current selection can act on. */
    readonly targets = input<ReadonlySet<number>>(new Set());
    /** Lights up this element's row and column while its die is armed. */
    readonly armedElement = input<Meridian.Element | null>(null);
    /** What the latest action did, or what the hovered move would do. */
    readonly effects = input<Meridian.CellEffect[]>([]);
    /** True when `effects` is a preview of the hovered move rather than history. */
    readonly previewing = input(false);
    readonly ghost = input<GhostRune | null>(null);

    readonly cellClick = output<Position>();
    readonly cellHover = output<Position | null>();

    readonly columns = ['A', 'B', 'C', 'D'];
    readonly icon = FACE_ICON;
    readonly key = cellKey;

    /** Effects grouped per square, minus the bare "placed" marker. */
    readonly effectsByCell = computed(() => {
        const map = new Map<number, Meridian.EffectKind[]>();
        for (const e of this.effects()) {
            const k = cellKey(e.position);
            map.set(k, [...(map.get(k) ?? []), e.kind]);
        }
        return map;
    });

    badges(cell: Meridian.Cell): { kind: Meridian.EffectKind; text: string }[] {
        return (this.effectsByCell().get(cellKey(cell.position)) ?? [])
            .filter(kind => BADGE[kind])
            .map(kind => ({ kind, text: BADGE[kind] }));
    }

    wasPlaced(cell: Meridian.Cell): boolean {
        return !this.previewing() && (this.effectsByCell().get(cellKey(cell.position)) ?? []).includes('placed');
    }

    isTarget(cell: Meridian.Cell): boolean {
        return this.targets().has(cellKey(cell.position));
    }

    label(cell: Meridian.Cell): string {
        const coord = Meridian.coordName(cell.position);
        if (cell.crux) return `${coord}, ${cell.crux} Crux`;
        const rune = cell.rune ? `, ${cell.rune.owner} ${cell.rune.state} Rune` : ', empty';
        return `${coord}, ${cell.rowElement} row, ${cell.colElement} column${rune}`;
    }
}
