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
    overflow: 'Overflow',
    exhausted: '×',
    shattered: 'Shatter',
    override: 'Override',
    crystallized: 'Crystal',
    detonated: 'Detonate',
    transmuted: 'Transmute',
};

@Component({
    selector: 'app-meridian-board',
    standalone: true,
    templateUrl: './meridian-board.html',
    styleUrls: ['./meridian-board.scss', './meridian-board-crystals.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianBoard {
    readonly board = input.required<Meridian.Cell[][]>();
    /** Squares the current selection can act on. */
    readonly targets = input<ReadonlySet<number>>(new Set());
    /** Lights up this element's row and column (or region) while its die is armed. */
    readonly armedElement = input<Meridian.Element | null>(null);
    /** Regions: target squares where the armed die resonates. */
    readonly resonant = input<ReadonlySet<number>>(new Set());
    /** v3.5: what each target square would do (inscribe, resonate, activate, detonate, strike, shatter, transmute). */
    readonly kinds = input<ReadonlyMap<number, string>>(new Map());
    /** What the latest action did, or what the hovered move would do. */
    readonly effects = input<Meridian.CellEffect[]>([]);
    /** True when `effects` is a preview of the hovered move rather than history. */
    readonly previewing = input(false);
    readonly ghost = input<GhostRune | null>(null);
    /** Crux dials to show on the Crux squares (null hides them, in Rift-Overflow rules). */
    readonly dials = input<Record<Meridian.Element, number> | null>(null);
    readonly dialMax = input(2);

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

    kind(cell: Meridian.Cell): string | null {
        return this.kinds().get(cellKey(cell.position)) ?? null;
    }

    isResonant(cell: Meridian.Cell): boolean {
        return this.resonant().has(cellKey(cell.position));
    }

    /** Dial pips left to right: Dark's (−max … −1), then Light's (1 … max). */
    readonly dialSteps = computed(() => {
        const max = this.dialMax();
        return [...Array.from({ length: max }, (_, i) => i - max), ...Array.from({ length: max }, (_, i) => i + 1)];
    });

    holder(element: Meridian.Element): PlayerSide | null {
        const dial = this.dials()?.[element] ?? 0;
        return dial > 0 ? 'light' : dial < 0 ? 'dark' : null;
    }

    label(cell: Meridian.Cell): string {
        const coord = Meridian.coordName(cell.position);
        if (cell.crux) {
            const holder = this.dials() ? this.holder(cell.crux) : undefined;
            const held = holder === undefined ? '' : holder ? `, held by ${holder} (${Math.abs(this.dials()![cell.crux])})` : ', neutral';
            return `${coord}, ${cell.crux} Crux${held}`;
        }
        const rune = cell.rune ? `, ${cell.rune.owner} ${cell.rune.state} Rune` : ', empty';
        const act = this.kind(cell);
        const does = act ? `: ${act}` : this.isResonant(cell) ? ', resonates' : '';
        if (cell.crystal) return `${coord}, ${cell.region} square, ${cell.crystal} Crystal${does}`;
        if (cell.region) return `${coord}, ${cell.region} square${does}${rune}`;
        return `${coord}, ${cell.rowElement} row, ${cell.colElement} column${rune}`;
    }
}
