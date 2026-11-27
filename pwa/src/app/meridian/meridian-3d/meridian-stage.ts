import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    ElementRef,
    inject,
    input,
    NgZone,
    output,
    signal,
    viewChild,
} from '@angular/core';
import { Meridian, Position } from 'axis-models';
import { cellKey, MeridianChange, MeridianController, Target } from '../meridian.controller';
import type { CellMark } from './world/board-view';
import { ACTION_COLOR } from './world/mark-colors';
import { FX_COLOR, PALETTE } from './world/textures';
import { Interaction, MeridianWorld, PulseShape, WorldChange } from './world/world';

export interface Banner {
    title: string;
    subtitle: string;
}

/** v3.5+'s target kinds (from `targetKinds`), each with its own mark and color (`mark-colors.ts`). */
const KIND_MARKS = new Set<string>(['inscribe', 'resonate', 'activate', 'detonate', 'forge', 'strike', 'shatter', 'crack', 'transmute', 'build']);

const markOf = (t: Target | undefined, kind?: string): CellMark | null =>
    !t
        ? null
        : t === 'override-source'
          ? 'override-source'
          : t.type === 'aim'
            ? 'aim'
            : kind && KIND_MARKS.has(kind)
              ? (kind as CellMark)
              : 'target';

const toWorldChange = (change: MeridianChange): WorldChange => ({
    kind: change.kind,
    to: change.to,
    events: change.kind === 'undo' ? [] : change.events,
});

/**
 * Owns the 3D canvas. The world renders in its own animation loop, outside
 * Angular change detection; this component feeds it the controller's
 * selection state and every change, and turns taps back into controller calls.
 */
@Component({
    selector: 'app-meridian-stage',
    standalone: true,
    template: `<canvas #canvas aria-label="Meridian board in 3D" role="img"></canvas>`,
    styles: `
        :host { position: fixed; inset: 0; z-index: 0; display: block; }
        canvas { display: block; width: 100%; height: 100%; touch-action: none; outline: none; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianStage {
    private readonly game = inject(MeridianController);
    private readonly zone = inject(NgZone);
    private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

    /** The HUD's free area; the camera frames the table inside it. */
    readonly slot = input<HTMLElement | null>(null);
    readonly fast = input(false);
    readonly muted = input(false);

    readonly narration = output<string>();
    readonly banner = output<Banner>();
    readonly touchArmed = output<boolean>();
    readonly failed = output<string>();

    private world: MeridianWorld | null = null;
    private readonly ready = signal(false);

    private readonly interaction = computed<Interaction>(() => {
        const g = this.game;
        const s = g.state();
        const die = g.selectedDie();
        const marks = new Map<number, CellMark>();
        const kinds = g.targetKinds();
        for (const [k, t] of g.targets()) marks.set(k, markOf(t, kinds.get(k))!);
        // v3.5: your Crystals a Transmute could take are marked even before a die is chosen.
        const transmute = new Set(this.transmutes().map(a => cellKey(a.target)));
        if (!die) for (const k of transmute) marks.set(k, 'transmute');
        let markColor = '#ffffff';
        // v3.5+: an empty square is a Cast, whatever the die, so it wears the Cast color.
        if (s && Meridian.isCrystals(s)) markColor = ACTION_COLOR.inscribe;
        else if (die && s && g.overrideMode()) markColor = FX_COLOR.override;
        else if (die?.face === 'wild') markColor = PALETTE.wild;
        else if (die && s && !Meridian.isElement(die.face)) markColor = die.face === s.turn ? FX_COLOR.charge : FX_COLOR.strike;

        const clickableDice = new Set<number>();
        for (const d of s?.dice ?? []) if (g.isPoolDieClickable(d) || g.isHandDieClickable(d)) clickableDice.add(d.id);

        // Regions: the lanes a Light/Dark die can push, lit in the color it pushes toward.
        const lanes = g.lanes();
        const pickableLanes = new Set(lanes.filter(l => l.action).map(l => l.element));
        const laneColor = die && !Meridian.isElement(die.face) ? (die.face === 'light' ? '#ffe2b0' : '#b19cff') : '#ffffff';
        const resonant = new Set([...g.resonantKeys()].filter(k => marks.has(k)));

        const action = g.hoveredAction();
        const preview = g.preview();
        const changedLanes = lanes.filter(l => l.value !== l.current).map(l => ({ element: l.element, value: l.value }));
        // v3.5: the pulse the hovered move fires, ray by ray, straight from the engine's result.
        let pulse: PulseShape | null = null;
        for (const e of preview?.lastEvents ?? []) {
            if (e.type === 'Pulse Fired' && e.payload.rays) {
                pulse = { player: e.payload.player, position: e.payload.position, rays: e.payload.rays, queen: e.payload.queen };
                break;
            }
        }
        return {
            marks,
            transmute,
            markColor,
            hovered: g.hovered(),
            armed: g.armedElement(),
            resonant,
            pickableLanes,
            laneColor,
            hoveredLane: g.hoveredLane(),
            clickableDice,
            selectedDie: die?.id ?? null,
            pairDice: g.selectedPair()?.map(d => d.id) ?? [],
            preview:
                s && action && preview
                    ? {
                          ghost:
                              action.type === 'place'
                                  ? {
                                        position: action.target,
                                        owner: s.turn,
                                        // The entering state from the engine's own result, so Resonance previews correctly.
                                        state: preview.board[action.target.row][action.target.col].rune?.state ?? s.options.runesEnter,
                                    }
                                  : null,
                          effects: preview.lastEffects,
                          rift: g.previewRift(),
                          lanes: changedLanes.length ? changedLanes : null,
                          pulse,
                          consumed: action.type === 'transmute' ? action.target : null,
                      }
                    : null,
        };
    });

    /** v3.5: the Transmutations open to the human now (both dice in hand). */
    private readonly transmutes = computed(() => (this.game.canAct() ? this.game.transmutes() : []));

    private transmuteAt(p: Position): Meridian.Action | null {
        return this.transmutes().find(a => a.target.row === p.row && a.target.col === p.col) ?? null;
    }

    constructor() {
        const destroyRef = inject(DestroyRef);
        const unsubscribe = this.game.onChange(change => this.world?.enqueue(toWorldChange(change)));
        let observer: ResizeObserver | null = null;
        const onResize = () => this.world?.resize(this.slot()?.getBoundingClientRect() ?? null);

        afterNextRender(() => {
            this.zone.runOutsideAngular(() => {
                try {
                    this.world = new MeridianWorld(this.canvas().nativeElement, {
                        busy: b => this.game.busy.set(b),
                        hoverCell: p => this.onHover(p),
                        tapCell: p => this.onCell(p),
                        markAt: p => this.interaction().marks.get(cellKey(p)) ?? null,
                        tapDie: id => this.onDie(id),
                        narrate: text => this.narration.emit(text),
                        banner: (title, subtitle) => this.banner.emit({ title, subtitle }),
                        touchPreview: armed => this.touchArmed.emit(armed),
                        hoverLane: element => this.game.hoveredLane.set(element),
                        tapLane: element => this.game.onLane(element),
                    });
                } catch (e) {
                    console.error('Meridian 3D could not start', e);
                    this.failed.emit(e instanceof Error ? e.message : String(e));
                    return;
                }
                observer = new ResizeObserver(onResize);
                observer.observe(this.canvas().nativeElement);
                const slot = this.slot();
                if (slot) observer.observe(slot);
                window.addEventListener('resize', onResize);
                onResize();
                const s = this.game.state();
                if (s) this.world.enqueue({ kind: 'undo', to: s, events: [] });
            });
            this.ready.set(true);
        });

        effect(() => {
            const interaction = this.interaction();
            if (this.ready()) this.world?.setInteraction(interaction);
        });
        effect(() => {
            const fast = this.fast();
            if (this.ready()) this.world?.setFast(fast);
        });
        effect(() => {
            // While a change animates, keep lighting whoever was acting; switch once it lands.
            const s = this.game.state();
            const busy = this.game.busy();
            if (!this.ready() || busy) return;
            this.world?.setActiveSide(s && s.phase !== 'game-over' ? s.turn : null);
        });
        effect(() => {
            const muted = this.muted();
            const { mode, humanSide } = this.game.setup();
            if (!this.ready()) return;
            this.world?.setMuted(muted);
            this.world?.setPerspective(mode === 'bot' ? humanSide : null);
        });

        destroyRef.onDestroy(() => {
            unsubscribe();
            observer?.disconnect();
            window.removeEventListener('resize', onResize);
            this.world?.dispose();
            this.world = null;
            this.game.busy.set(false);
        });
    }

    /**
     * v3.5: with no die chosen, hovering one of your marked Crystals previews
     * its Transmutation (both dice) like any hovered square.
     */
    private onHover(p: Position | null): void {
        const g = this.game;
        g.hovered.set(p);
        // With a die chosen the square itself carries the Transmute, so only an unchosen hand needs the stand-in.
        const transmute = p && !g.selectedDie() ? this.transmuteAt(p) : null;
        if (transmute) g.hoveredMove.set(transmute);
        else if (g.hoveredMove()?.type === 'transmute') g.hoveredMove.set(null);
    }

    /** Taps go to the controller (its targets include Warps and Builds with no single die chosen). */
    private onCell(p: Position): void {
        this.game.onCell(p);
    }

    private onDie(id: number): void {
        const die = this.game.state()?.dice.find(d => d.id === id);
        if (!die) return;
        if (die.owner === null) this.game.onPoolDie(die);
        else this.game.onHandDie(die);
    }
}
