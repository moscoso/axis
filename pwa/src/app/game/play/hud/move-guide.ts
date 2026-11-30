import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FORCE_COLOR, GROW_COLOR, HACK_COLOR, NUKE_COLOR, WARP_COLOR, SEED_COLOR } from '../world/mark-colors';
import type { MoveKind } from '../../moves';

/** A cell of the guide's 3×3: column and row, 0 to 2. */
type Cell = readonly [number, number];

const CENTER: Cell = [1, 1];
const PLUS: Cell[] = [[1, 0], [0, 1], [2, 1], [1, 2]];
const CROSS: Cell[] = [[0, 0], [2, 0], [0, 2], [2, 2]];
const AROUND: Cell[] = [...PLUS, ...CROSS];
/** A Seed's allies on its element: the other three squares of a 2×2 of one element, here the one up and to the left. */
const KIN: Cell[] = [[1, 0], [0, 1], [0, 0]];

/** What a move's guide draws: the cells its energy reaches from the center (a Seed's: draws in from), its color and its mark. */
interface GuideShape {
    color: string;
    reach: Cell[];
    mark: 'plus' | 'cross' | 'nuke' | 'pull' | 'warp' | 'seed' | 'spar';
}

const SHAPES: Record<MoveKind, GuideShape> = {
    seed: { color: SEED_COLOR, reach: AROUND, mark: 'seed' },
    grow: { color: GROW_COLOR, reach: PLUS, mark: 'plus' },
    hack: { color: HACK_COLOR, reach: CROSS, mark: 'cross' },
    nuke: { color: NUKE_COLOR, reach: CROSS, mark: 'nuke' },
    pull: { color: FORCE_COLOR, reach: [], mark: 'pull' },
    warp: { color: WARP_COLOR, reach: PLUS, mark: 'warp' },
    spar: { color: SEED_COLOR, reach: AROUND, mark: 'spar' },
};

/** The guide's cell size and gap in its 92-unit box. */
const CELL = 28;
const GAP = 4;
const at = (i: number): number => i * (CELL + GAP) + CELL / 2;

/**
 * A move drawn as what it does on the board: the 3×3 around the square it is
 * made on, the squares its energy reaches lit in its color, rays running out
 * to them and its mark in the middle. A Grow is the + (orthogonal), a Hack
 * the × (diagonal), a Nuke the × with a burst; a Seed draws in instead, its
 * arrows running from your pieces on its element's other squares (the 2×2
 * they share; `around`, all eight squares around) to the new piece's ◇. A
 * Pull, which is made on the Force rather than a square, is its arrow. `mini` drops the grid and keeps the pattern, for chips and cards;
 * `used` lights it, `dim` quiets it.
 */
@Component({
    selector: 'app-move-guide',
    standalone: true,
    template: `
        @let g = shape();
        <svg viewBox="0 0 92 92" [attr.width]="size()" [attr.height]="size()" aria-hidden="true" [style.--c]="g.color" [class.mini]="mini()">
            @if (!mini()) {
                @for (c of grid; track $index) {
                    <rect class="cell" [class.on]="isReached(c)" [class.kin]="isKin(c)" [attr.x]="c[0] * 32" [attr.y]="c[1] * 32" width="28" height="28" rx="5" />
                }
            }
            @if (g.mark === 'seed') {
                <!-- Seed receives: your pieces it draws on, their energy drawn in to the new piece. -->
                @if (!mini()) {
                    @for (c of seedFrom(); track $index) {
                        <circle class="ally" [attr.cx]="x(c)" [attr.cy]="y(c)" r="8" />
                    }
                }
                @for (a of inward(); track $index) {
                    <line class="ray in" [attr.x1]="a.x1" [attr.y1]="a.y1" [attr.x2]="a.x2" [attr.y2]="a.y2" />
                    <path class="ray in head" [attr.d]="a.head" />
                }
                <path class="seed" d="M 46 37 L 55 46 L 46 55 L 37 46 Z" />
                <circle class="seed-dot" cx="46" cy="46" r="3" />
            } @else if (g.mark === 'pull') {
                <path class="ray" d="M 70 22 L 26 66" />
                <path class="ray" d="M 26 36 L 26 66 L 56 66" fill="none" />
            } @else {
                @for (c of g.reach; track $index) {
                    <line class="ray" [attr.x1]="center" [attr.y1]="center" [attr.x2]="x(c)" [attr.y2]="y(c)" />
                    <circle class="end" [attr.cx]="x(c)" [attr.cy]="y(c)" [attr.r]="mini() ? 7 : 8" />
                }
                <circle class="core" [attr.cx]="center" [attr.cy]="center" [attr.r]="mini() ? 15 : 14" />
                @switch (g.mark) {
                    @case ('plus') {
                        <path class="glyph" d="M 46 38 V 54 M 38 46 H 54" />
                    }
                    @case ('cross') {
                        <path class="glyph" d="M 40 40 L 52 52 M 52 40 L 40 52" />
                    }
                    @case ('nuke') {
                        <circle class="glyph-dot" cx="46" cy="46" r="3.5" />
                        <path class="glyph" d="M 46 37 V 40 M 46 52 V 55 M 37 46 H 40 M 52 46 H 55" />
                    }
                    @case ('warp') {
                        <path class="glyph" d="M 39 46 H 53 M 48 41 L 53 46 L 48 51" />
                    }
                    @case ('spar') {
                        <circle class="glyph-ring" cx="46" cy="46" r="6" />
                    }
                }
            }
        </svg>
    `,
    styles: `
        :host { display: inline-flex; line-height: 0; }
        svg { overflow: visible; color: var(--c); }
        .cell { fill: rgba(255, 255, 255, 0.03); stroke: rgba(255, 255, 255, 0.14); stroke-width: 1.2; }
        .cell.on { fill: color-mix(in srgb, var(--c) 16%, transparent); stroke: color-mix(in srgb, var(--c) 55%, transparent); }
        .cell.kin { fill: rgba(255, 255, 255, 0.07); stroke: rgba(255, 255, 255, 0.3); }
        .ray { stroke: var(--c); stroke-width: 5; stroke-linecap: round; fill: none; opacity: 0.85; }
        .end { fill: color-mix(in srgb, var(--c) 60%, #0b1020); }
        .core { fill: var(--c); }
        .glyph { stroke: #0b1020; stroke-width: 4.5; stroke-linecap: round; stroke-linejoin: round; fill: none; }
        .glyph-dot { fill: #0b1020; }
        .glyph-ring { stroke: #0b1020; stroke-width: 3.5; fill: none; }
        .ally { fill: #0b1020; stroke: color-mix(in srgb, var(--c) 55%, #7f9cc8); stroke-width: 2.4; }
        .ray.in { stroke-width: 3.2; stroke-linejoin: round; }
        .seed { fill: #0b1020; stroke: var(--c); stroke-width: 3.5; stroke-linejoin: round; }
        .seed-dot { fill: var(--c); }
        svg.mini .ray.in { stroke-width: 7; }
        svg.mini .seed { stroke-width: 6; }
        svg.mini .ray { stroke-width: 9; }
        svg.mini .glyph { stroke-width: 6; }
        :host(.dim) svg { opacity: 0.32; filter: grayscale(0.6); }
        :host(.used) svg { filter: drop-shadow(0 0 4px var(--c)); }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveGuide {
    readonly kind = input.required<MoveKind>();
    /** The pattern only, without the grid: for chips and small marks. */
    readonly mini = input(false);
    /** Its size in CSS pixels. */
    readonly size = input(56);
    /** A Seed that draws on the eight squares around (variant F) rather than its element's. */
    readonly around = input(false);

    readonly shape = computed(() => SHAPES[this.kind()]);
    readonly grid: Cell[] = [0, 1, 2].flatMap(row => [0, 1, 2].map(col => [col, row] as const));
    readonly center = at(1);
    /** The squares a Seed draws on: its element's (the 2×2 it shares), or all eight around. */
    readonly seedFrom = computed(() => (this.around() ? AROUND : KIN));
    /** A Seed's arrows (as docs/images/seed-element.svg): from just outside each ally's circle in to the edge of the center's square, each with its head there. */
    readonly inward = computed(() => this.seedFrom().map(([col, row]) => {
        const from = { x: at(col), y: at(row) };
        const len = Math.hypot(this.center - from.x, this.center - from.y);
        const u = { x: (this.center - from.x) / len, y: (this.center - from.y) / len };
        // The square's edge straight in, its corner on a diagonal.
        const stop = col === 1 || row === 1 ? 17 : 20;
        const tip = { x: this.center - u.x * stop, y: this.center - u.y * stop };
        const back = { x: tip.x - u.x * 6, y: tip.y - u.y * 6 };
        const side = { x: -u.y * 4.5, y: u.x * 4.5 };
        return {
            x1: from.x + u.x * 10.5,
            y1: from.y + u.y * 10.5,
            x2: tip.x - u.x * 1.5,
            y2: tip.y - u.y * 1.5,
            head: `M ${back.x + side.x} ${back.y + side.y} L ${tip.x} ${tip.y} L ${back.x - side.x} ${back.y - side.y}`,
        };
    }));

    /** A square of the Seed's own element, beside it in the guide. */
    isKin(c: Cell): boolean {
        return this.shape().mark === 'seed' && !this.around() && KIN.some(k => k[0] === c[0] && k[1] === c[1]);
    }

    isReached(c: Cell): boolean {
        // A Seed lights only its own square: the energy comes to it.
        if (this.shape().mark === 'seed') return c[0] === CENTER[0] && c[1] === CENTER[1];
        return (c[0] === CENTER[0] && c[1] === CENTER[1] && this.shape().mark !== 'pull') || this.shape().reach.some(r => r[0] === c[0] && r[1] === c[1]);
    }

    x(c: Cell): number {
        return at(c[0]);
    }

    y(c: Cell): number {
        return at(c[1]);
    }
}
