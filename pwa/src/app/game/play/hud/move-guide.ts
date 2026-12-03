import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FORCE_COLOR, GROW_COLOR, NUKE_COLOR, SEED_COLOR, SPIN_COLOR } from '../world/mark-colors';
import type { MoveKind } from '../../moves';

/** A cell of the guide's 3×3: column and row, 0 to 2. */
type Cell = readonly [number, number];

const CENTER: Cell = [1, 1];
const PLUS: Cell[] = [[1, 0], [0, 1], [2, 1], [1, 2]];
const CROSS: Cell[] = [[0, 0], [2, 0], [0, 2], [2, 2]];
const AROUND: Cell[] = [...PLUS, ...CROSS];

/** What a move's guide draws: the cells its energy reaches from the center (a Seed's: draws in from), its color and its mark. */
interface GuideShape {
    color: string;
    reach: Cell[];
    mark: 'plus' | 'nova' | 'pull' | 'seed' | 'spin';
}

/** A Grow is drawn as a Rune's (+ rays); a Nuke goes nova, its energy out to all eight squares around, the Seed's arrows turned outward. */
const SHAPES: Record<MoveKind, GuideShape> = {
    seed: { color: SEED_COLOR, reach: AROUND, mark: 'seed' },
    grow: { color: GROW_COLOR, reach: PLUS, mark: 'plus' },
    spin: { color: SPIN_COLOR, reach: [], mark: 'spin' },
    nuke: { color: NUKE_COLOR, reach: AROUND, mark: 'nova' },
    pull: { color: FORCE_COLOR, reach: [], mark: 'pull' },
};

/** The guide's cell size and gap in its 92-unit box. */
const CELL = 28;
const GAP = 4;
const at = (i: number): number => i * (CELL + GAP) + CELL / 2;

/**
 * A move drawn as what it does on the board: the 3×3 around the square it is
 * made on, the squares its energy reaches lit in its color, rays running out
 * to them and its mark in the middle. A Grow is the + (orthogonal), as a
 * Spar's; a Seed draws in instead, an arrow in each of the eight squares
 * around pointing to the new piece in the middle; a Nuke goes nova, the
 * opposite of a Seed: an arrow in each square around, pointing out. A Pull,
 * which is made on the Force rather than a square, is its arrow. `mini`
 * drops the grid and keeps the pattern, for chips and cards;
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
                    <rect class="cell" [class.on]="isReached(c)" [attr.x]="c[0] * 32" [attr.y]="c[1] * 32" width="28" height="28" rx="5" />
                }
            }
            @if (g.mark === 'seed') {
                <!-- Seed receives: an arrow in each square around, pointing in to the new piece. -->
                @for (a of inward; track $index) {
                    <line class="ray in" [attr.x1]="a.x1" [attr.y1]="a.y1" [attr.x2]="a.x2" [attr.y2]="a.y2" />
                    <path class="ray in head" [attr.d]="a.head" />
                }
                <circle class="core" [attr.cx]="center" [attr.cy]="center" [attr.r]="mini() ? 15 : 14" />
                <path class="glyph" d="M 46 39.5 L 52.5 46 L 46 52.5 L 39.5 46 Z" />
            } @else if (g.mark === 'nova') {
                <!-- A nova gives out: an arrow in each square around, pointing away from the piece it spends. -->
                @for (a of outward; track $index) {
                    <line class="ray in" [attr.x1]="a.x1" [attr.y1]="a.y1" [attr.x2]="a.x2" [attr.y2]="a.y2" />
                    <path class="ray in head" [attr.d]="a.head" />
                }
                <circle class="core" [attr.cx]="center" [attr.cy]="center" [attr.r]="mini() ? 15 : 14" />
                <circle class="glyph-dot" cx="46" cy="46" r="3.5" />
                <path class="glyph" d="M 46 37 V 40 M 46 52 V 55 M 37 46 H 40 M 52 46 H 55" />
            } @else if (g.mark === 'spin') {
                <!-- A Spin: the turn, clockwise round the piece. -->
                <path class="ray" d="M 54.2 21.4 A 26 26 0 1 1 25.3 30.2" fill="none" />
                <path class="ray" d="M 16 31 L 25.3 30.2 L 26.5 20.8" fill="none" />
                <circle class="core" [attr.cx]="center" [attr.cy]="center" [attr.r]="mini() ? 12 : 11" />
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
                }
            }
        </svg>
    `,
    styles: `
        :host { display: inline-flex; line-height: 0; }
        svg { overflow: visible; color: var(--c); }
        .cell { fill: rgba(255, 255, 255, 0.03); stroke: rgba(255, 255, 255, 0.14); stroke-width: 1.2; }
        .cell.on { fill: color-mix(in srgb, var(--c) 16%, transparent); stroke: color-mix(in srgb, var(--c) 55%, transparent); }
        .ray { stroke: var(--c); stroke-width: 5; stroke-linecap: round; fill: none; opacity: 0.85; }
        .end { fill: color-mix(in srgb, var(--c) 60%, #0b1020); }
        .core { fill: var(--c); }
        .glyph { stroke: #0b1020; stroke-width: 4.5; stroke-linecap: round; stroke-linejoin: round; fill: none; }
        .glyph-dot { fill: #0b1020; }
        .ray.in { stroke-width: 3.6; stroke-linejoin: round; }
        svg.mini .ray.in { stroke-width: 8; }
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

    readonly shape = computed(() => SHAPES[this.kind()]);
    readonly grid: Cell[] = [0, 1, 2].flatMap(row => [0, 1, 2].map(col => [col, row] as const));
    readonly center = at(1);
    /** A Seed's arrows (as docs/images/seed.svg): one in each square around, from its outer side to its inner side, its head toward the middle. */
    readonly inward = AROUND.map(([col, row]) => {
        const at0 = { x: at(col), y: at(row) };
        const len = Math.hypot(this.center - at0.x, this.center - at0.y);
        const u = { x: (this.center - at0.x) / len, y: (this.center - at0.y) / len };
        const tip = { x: at0.x + u.x * 9, y: at0.y + u.y * 9 };
        const back = { x: tip.x - u.x * 6.5, y: tip.y - u.y * 6.5 };
        const side = { x: -u.y * 5, y: u.x * 5 };
        return {
            x1: at0.x - u.x * 8,
            y1: at0.y - u.y * 8,
            x2: tip.x - u.x * 1.5,
            y2: tip.y - u.y * 1.5,
            head: `M ${back.x + side.x} ${back.y + side.y} L ${tip.x} ${tip.y} L ${back.x - side.x} ${back.y - side.y}`,
        };
    });

    /** A nova's arrows: the Seed's, turned round, each from its square's inner side out to its outer side. */
    readonly outward = AROUND.map(([col, row]) => {
        const at0 = { x: at(col), y: at(row) };
        const len = Math.hypot(this.center - at0.x, this.center - at0.y);
        const u = { x: (at0.x - this.center) / len, y: (at0.y - this.center) / len };
        const tip = { x: at0.x + u.x * 9, y: at0.y + u.y * 9 };
        const back = { x: tip.x - u.x * 6.5, y: tip.y - u.y * 6.5 };
        const side = { x: -u.y * 5, y: u.x * 5 };
        return {
            x1: at0.x - u.x * 8,
            y1: at0.y - u.y * 8,
            x2: tip.x - u.x * 1.5,
            y2: tip.y - u.y * 1.5,
            head: `M ${back.x + side.x} ${back.y + side.y} L ${tip.x} ${tip.y} L ${back.x - side.x} ${back.y - side.y}`,
        };
    });

    isReached(c: Cell): boolean {
        return (c[0] === CENTER[0] && c[1] === CENTER[1] && this.shape().mark !== 'pull') || this.shape().reach.some(r => r[0] === c[0] && r[1] === c[1]);
    }

    x(c: Cell): number {
        return at(c[0]);
    }

    y(c: Cell): number {
        return at(c[1]);
    }
}
