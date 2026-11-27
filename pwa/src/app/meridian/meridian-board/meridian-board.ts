import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Meridian, PlayerSide, Position } from 'axis-models';
import { EFFECT_ACTION } from '../meridian-3d/world/mark-colors';
import { FACE_ICON } from '../meridian-die/meridian-die';
import { cellKey } from '../meridian.controller';

/** A Rune drawn where it would land if the hovered move is made. */
export interface GhostRune {
    key: number;
    owner: PlayerSide;
    state: Meridian.RuneState;
}

/** Each effect's corner badge, in its action's name (every climb is an Evolve and every knock-down an Attack; a Rune it breaks says so). */
const BADGE: Record<Meridian.EffectKind, string> = {
    placed: '',
    charged: 'Evolve',
    overflow: 'Overflow',
    exhausted: 'Attack',
    shattered: 'Breaks',
    override: 'Override',
    crystallized: 'Evolve',
    detonated: 'Burst',
    forged: 'Evolve',
    built: 'Build',
    cracked: 'Attack',
    transmuted: 'Warp',
};

/** v3.5+: a target kind (from `targetKinds`) as players say it, for the square's tag and label. */
const KIND_TEXT: Record<string, string> = {
    inscribe: 'cast',
    resonate: 'cast',
    activate: 'charge',
    detonate: 'burst',
    forge: 'evolve',
    strike: 'strike',
    shatter: 'strike',
    crack: 'strike',
    transmute: 'warp',
    build: 'build',
};

/** What each target kind makes of the square, for screen readers. */
const KIND_RESULT: Record<string, string> = {
    inscribe: 'a Rune',
    resonate: 'a Gem',
    activate: 'Rune to Gem',
    detonate: 'the Gem is lost',
    forge: 'Gem to Atom',
    strike: 'Gem to Rune',
    shatter: 'the Rune breaks',
    crack: 'Atom to Gem',
    transmute: 'the Atom moves the Force',
    build: 'an Atom',
};

/** A Rune state as its tier's piece. */
const PIECE: Record<Meridian.RuneState, string> = { active: 'Gem', exhausted: 'Rune' };

/** Files left to right and ranks top to bottom (rank 4, Dark's side, first), as `Meridian.coordName` names them. */
const FILES = [0, 1, 2, 3].map(col => Meridian.coordName({ row: 0, col }).charAt(0));
const RANKS = [0, 1, 2, 3].map(row => Meridian.coordName({ row, col: 0 }).slice(1));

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
    /** v3.5+: what each target square would do (inscribe, resonate, activate, detonate, forge, strike, shatter, crack, transmute, build). */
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

    /** Chess-style guides on all four edges: files A–D top and bottom, ranks 4–1 down both sides (rank 1 nearest Light). */
    readonly files = FILES;
    readonly ranks = RANKS;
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

    /** The square's effect badges; `act` is the action whose color each wears (`mark-colors.ts`). */
    badges(cell: Meridian.Cell): { kind: Meridian.EffectKind; text: string; act: string | null }[] {
        return (this.effectsByCell().get(cellKey(cell.position)) ?? [])
            .filter(kind => BADGE[kind])
            .map(kind => ({ kind, text: BADGE[kind], act: EFFECT_ACTION[kind] ?? null }));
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

    /** The target's corner tag in players' words (the kind keys keep the engine's names). A resonant Cast says it makes a Gem. */
    tag(cell: Meridian.Cell): string | null {
        const kind = this.kind(cell);
        return kind === 'resonate' ? 'cast gem' : kind ? (KIND_TEXT[kind] ?? kind) : null;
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
        const rune = cell.rune ? `, ${cell.rune.owner} ${PIECE[cell.rune.state]}` : ', empty';
        const act = this.kind(cell);
        const does = act ? `: ${KIND_TEXT[act] ?? act}${KIND_RESULT[act] ? `, ${KIND_RESULT[act]}` : ''}` : this.isResonant(cell) ? ', resonates' : '';
        if (cell.crystal) return `${coord}, ${cell.region} square, ${cell.crystal} Atom${does}`;
        if (cell.region) return `${coord}, ${cell.region} square${does}${rune}`;
        return `${coord}, ${cell.rowElement} row, ${cell.colElement} column${rune}`;
    }
}
