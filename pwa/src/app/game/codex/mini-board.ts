import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Axis, Position } from 'axis-models';
import { effectMark, MARKS } from '../play/world/mark-colors';


const TIER_NAME = Axis.TIER_NAME;

/**
 * A small flat drawing of a board, for the rules codex: each square in its
 * element's color, its piece as a shape (a ring for a Rune, a hexagon for a
 * Spar, a ringed dot for an Atom) in its side's color, the square a move is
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
                            <span class="signal" [class.broken]="p.chipped"><i class="piece" [attr.data-tier]="p.tier" [attr.data-side]="p.owner"></i></span>
                        }
                        @if (badges().get(name(cell)); as b) {
                            <b class="badge" [style.--mark]="b.color">{{ b.text }}</b>
                        }
                    </div>
                }
            }
        </div>
        <p class="key" aria-hidden="true">
            <i class="piece" data-tier="rune"></i>Rune <i class="piece" data-tier="spar"></i>Spar <i class="piece" data-tier="core"></i>Core <i class="piece" data-tier="atom"></i>Atom
            <i class="piece" data-tier="spar" data-side="dark"></i>Dark
            <span class="signal broken"><i class="piece" data-tier="rune"></i></span>Chipped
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
        .piece[data-tier='spar'] { background: currentColor; clip-path: polygon(50% 0, 88% 50%, 50% 100%, 12% 50%); }
        .piece[data-tier='core'] { border: 2px solid currentColor; border-radius: 22%; background: radial-gradient(circle, currentColor 0 30%, transparent 34%); transform: rotate(45deg) scale(0.86); }
        .piece[data-tier='atom'] { width: 26%; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 4px #0b0d1c, 0 0 0 6px currentColor; }
        /* Holds a piece, so a chipped one can glitch as a whole (a Spar's hexagon would clip its own shadows). */
        .signal { display: grid; place-items: center; width: 100%; height: 100%; }
        /* A chipped piece, as on the 3D board: a broken signal, its red and cyan pulled apart, jumping now and then. */
        .signal.broken { filter: drop-shadow(2px 0 0 #ff3355) drop-shadow(-2px 0 0 #33f0ff); animation: glitch 1.7s steps(1, end) infinite; }
        @keyframes glitch {
            0%, 82%, 100% { transform: none; }
            84% { transform: translateX(2px) skewX(-8deg); }
            88% { transform: translateX(-3px); }
            92% { transform: translateX(1px) skewX(6deg); }
        }
        @media (prefers-reduced-motion: reduce) { .signal.broken { animation: none; } }
        .key .signal { display: inline-grid; width: auto; height: auto; }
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
    readonly board = input.required<Axis.Cell[][]>();
    /** The square the move is made on. */
    readonly target = input<Position | null>(null);
    /** What the move did, square by square. */
    readonly effects = input<readonly Axis.CellEffect[]>([]);

    /** Each changed square's badge, by square name; a square changed twice shows the last change. */
    readonly badges = computed(() => {
        const map = new Map<string, { text: string; color: string }>();
        for (const effect of this.effects()) {
            const mark = effectMark(effect);
            if (MARKS[mark].badge) map.set(Axis.coordName(effect.position), { text: MARKS[mark].badge, color: MARKS[mark].color });
        }
        return map;
    });

    /** The pieces in words, for screen readers. */
    readonly label = computed(() => {
        const pieces = this.board()
            .flat()
            .filter(cell => cell.piece)
            .map(cell => `${Axis.sideName(cell.piece!.owner)} ${cell.piece!.chipped ? 'chipped ' : ''}${TIER_NAME[cell.piece!.tier]} on ${Axis.coordName(cell.position)}`);
        return pieces.length ? `Board: ${pieces.join(', ')}.` : 'An empty board.';
    });

    name(cell: Axis.Cell): string {
        return Axis.coordName(cell.position);
    }

    isTarget(cell: Axis.Cell): boolean {
        const t = this.target();
        return !!t && t.row === cell.position.row && t.col === cell.position.col;
    }
}
