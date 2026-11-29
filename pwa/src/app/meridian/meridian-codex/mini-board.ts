import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Meridian, Position } from 'axis-models';
import { effectMark, Mark, markColor } from '../meridian-3d/world/mark-colors';

/** What a mark did to its square, in a word, for the square's badge. */
const BADGE: Record<Mark, string> = {
    'cast-rune': 'Cast',
    'cast-gem': 'Cast',
    'evolve-rune': 'Evolve',
    'evolve-gem': 'Evolve',
    'attack-atom': 'Attack',
    'attack-gem': 'Attack',
    'attack-rune': 'Breaks',
    crack: 'Crack',
    strike: 'Strike',
    warp: 'Warp',
    pull: '',
};

const TIER_NAME: Record<Meridian.Tier, string> = { rune: 'Rune', gem: 'Gem', atom: 'Atom' };

/**
 * A small flat drawing of a board, for the rules codex: each square in its
 * element's color, its piece as a shape (a ring for a Rune, a hexagon for a
 * Gem, a ringed dot for an Atom) in its side's color, the square a move is
 * made on, and a badge on each square the move changed.
 */
@Component({
    selector: 'app-mini-board',
    standalone: true,
    template: `
        <div class="board" role="img" [attr.aria-label]="label()">
            @for (row of board(); track $index) {
                @for (cell of row; track $index) {
                    <div class="cell" [style.--el]="'var(--color-' + cell.element + ')'" [class.target]="isTarget(cell)" aria-hidden="true">
                        <span class="at">{{ name(cell) }}</span>
                        @if (cell.piece; as p) {
                            <i class="piece" [attr.data-tier]="p.tier" [attr.data-side]="p.owner"></i>
                        }
                        @if (badges().get(name(cell)); as b) {
                            <b class="badge" [style.--mark]="b.color">{{ b.text }}</b>
                        }
                    </div>
                }
            }
        </div>
        <p class="key" aria-hidden="true">
            <i class="piece" data-tier="rune"></i>Rune <i class="piece" data-tier="gem"></i>Gem <i class="piece" data-tier="atom"></i>Atom
            <i class="piece" data-tier="gem" data-side="dark"></i>Dark
        </p>
    `,
    styles: `
        :host { display: block; }
        .board { display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 1fr; gap: 5px; aspect-ratio: 1; }
        .cell {
            position: relative;
            display: grid;
            place-items: center;
            min-height: 0;
            border-radius: 8px;
            border: 1px solid color-mix(in srgb, var(--el) 45%, transparent);
            background: color-mix(in srgb, var(--el) 14%, #0b0d1c);
        }
        .target { outline: 2px solid #fff; outline-offset: 1px; }
        .at { position: absolute; top: 2px; left: 4px; font-size: 0.56rem; color: color-mix(in srgb, var(--el) 60%, #fff); opacity: 0.85; }
        .piece { display: block; width: 44%; aspect-ratio: 1; translate: 0 -6%; color: var(--color-light); }
        .piece[data-side='dark'] { color: var(--color-dark); }
        .piece[data-tier='rune'] { border: 3px solid currentColor; border-radius: 50%; }
        .piece[data-tier='gem'] { background: currentColor; clip-path: polygon(50% 0, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%); }
        .piece[data-tier='atom'] { width: 26%; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 4px #0b0d1c, 0 0 0 6px currentColor; }
        .badge {
            position: absolute;
            z-index: 1;
            /* Straddles the square's lower edge, so it never covers the piece. */
            bottom: -5px;
            left: 50%;
            translate: -50%;
            padding: 0 5px;
            border-radius: 999px;
            background: var(--mark, #fff);
            color: #06101f;
            font-size: 0.54rem;
            font-weight: 800;
            line-height: 1.4;
            white-space: nowrap;
        }
        .key { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 10px 0 0; font-size: 0.68rem; color: rgba(255, 255, 255, 0.6); }
        .key .piece { width: 11px; margin-left: 6px; border-width: 2px; translate: none; }
        .key .piece[data-tier='atom'] { width: 5px; margin: 0 3px 0 9px; box-shadow: 0 0 0 2px #0b1020, 0 0 0 3px currentColor; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MiniBoard {
    readonly board = input.required<Meridian.Cell[][]>();
    /** The square the move is made on. */
    readonly target = input<Position | null>(null);
    /** What the move did, square by square. */
    readonly effects = input<readonly Meridian.CellEffect[]>([]);

    /** Each changed square's badge, by square name; a square changed twice shows the last change. */
    readonly badges = computed(() => {
        const map = new Map<string, { text: string; color: string }>();
        for (const effect of this.effects()) {
            const mark = effectMark(effect);
            if (BADGE[mark]) map.set(Meridian.coordName(effect.position), { text: BADGE[mark], color: markColor(mark) ?? '#fff' });
        }
        return map;
    });

    /** The pieces in words, for screen readers. */
    readonly label = computed(() => {
        const pieces = this.board()
            .flat()
            .filter(cell => cell.piece)
            .map(cell => `${Meridian.sideName(cell.piece!.owner)} ${TIER_NAME[cell.piece!.tier]} on ${Meridian.coordName(cell.position)}`);
        return pieces.length ? `Board: ${pieces.join(', ')}.` : 'An empty board.';
    });

    name(cell: Meridian.Cell): string {
        return Meridian.coordName(cell.position);
    }

    isTarget(cell: Meridian.Cell): boolean {
        const t = this.target();
        return !!t && t.row === cell.position.row && t.col === cell.position.col;
    }
}
