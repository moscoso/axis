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
    untracked,
    viewChild,
} from '@angular/core';
import { Axis, PlayerSide, Position } from 'axis-models';
import { cellKey, GameChange, GameController, TapBy } from '../game.controller';
import { moveSquare } from '../moves';
import type { CellMark } from './world/board-view';
import { ForceNotice, HudForceStatus } from './hud/hud-force-status';
import { HudSquareChooser } from './hud/hud-square-chooser';
import { forceTuning } from './world/force-tuning';
import { SEED_COLOR, MARKS, Mark } from './world/mark-colors';
import { setWorldTheme, ThemeId } from './world/theme';
import { ForceAnchor, Interaction, GameWorld, WaveShape, WorldChange } from './world/world';

export interface Banner {
    title: string;
    subtitle: string;
}

/** A target's mark as the board draws it: its own (`mark-colors.ts`), or a plain highlight. */
const markOf = (mark: string): CellMark => (mark in MARKS && mark !== 'pull' ? (mark as CellMark) : 'target');

const toWorldChange = (change: GameChange): WorldChange => ({
    kind: change.kind,
    to: change.to,
    events: change.kind === 'undo' ? [] : change.events,
});

/**
 * Owns the 3D canvas. The world renders in its own animation loop, outside
 * Angular change detection; this component feeds it the controller's
 * selection state and every change, and turns taps back into controller calls
 * (a first tap on a square stages its move, a second makes it).
 */
@Component({
    selector: 'app-game-stage',
    standalone: true,
    imports: [HudForceStatus, HudSquareChooser],
    template: `
        <canvas #canvas aria-label="AXIS board in 3D" role="img"></canvas>
        @if (game.state(); as s) {
            <app-hud-force-status
                #status
                [style.visibility]="placed() ? 'visible' : 'hidden'"
                [value]="forceShown()"
                [lightTarget]="targetOf(s, 'light')"
                [darkTarget]="targetOf(s, 'dark')"
                [leadByForce]="s.options.leadRule === 'force'"
                [lead]="s.lead"
                [over]="s.phase === 'game-over'"
                [preview]="game.previewForce()"
                [notice]="notice()">
            </app-hud-force-status>
        }
        <app-hud-square-chooser #chooser></app-hud-square-chooser>
    `,
    styles: `
        :host { position: fixed; inset: 0; z-index: 0; display: block; }
        canvas { display: block; width: 100%; height: 100%; touch-action: none; outline: none; }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GameStage {
    readonly game = inject(GameController);
    private readonly zone = inject(NgZone);
    private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

    /** The HUD's free area; the camera frames the table inside it. */
    readonly slot = input<HTMLElement | null>(null);
    readonly fast = input(false);
    /** Look straight down on the board instead of from the tabletop tilt. */
    readonly topView = input(false);
    /** Presses of the view button: each new one turns the view a quarter round the board. */
    readonly viewTurns = input(0);
    private turnsSeen = 0;
    readonly muted = input(false);
    /** The look the table is built in. Fixed for the stage's life: the page builds a new stage to change it. */
    readonly theme = input<ThemeId>('celestial');

    readonly narration = output<string>();
    readonly banner = output<Banner>();
    readonly failed = output<string>();

    private world: GameWorld | null = null;
    private readonly ready = signal(false);

    /** The Force as the track shows it (it lags the engine while the marble moves). */
    readonly forceShown = signal(0);
    /** A side's Forcebreak: the track's end, less its broken steps. */
    readonly targetOf = (s: Axis.State, side: PlayerSide) => Axis.forceTargetOf(s, side);
    readonly notice = signal<ForceNotice | null>(null);
    /** Hidden until the label has been placed once. */
    readonly placed = signal(false);
    private readonly status = viewChild('status', { read: ElementRef<HTMLElement> });
    /** The move chooser, hung over the staged square. */
    private readonly chooserEl = viewChild('chooser', { read: ElementRef<HTMLElement> });
    private noticeTimer: ReturnType<typeof setTimeout> | undefined;
    private lastAnchor: ForceAnchor | null = null;
    private slotRect: DOMRect | null = null;
    /** The player cards' boxes, which the label keeps clear of; read at most once a second. */
    private cards: DOMRect[] = [];
    private cardsAt = -Infinity;

    private readonly interaction = computed<Interaction>(() => {
        const g = this.game;
        const s = g.state();
        // Every target is marked once something narrows them (`marksAll`);
        // otherwise only the square pointed at or staged.
        const all = g.marksAll();
        const focus = new Set<number>();
        const staged = g.stagedMove();
        for (const p of [staged ? moveSquare(staged) : null, g.hovered(), g.peekMove()?.target]) if (p) focus.add(cellKey(p));
        const marks = new Map<number, CellMark>();
        for (const [k, kind] of g.targetKinds()) if (all || focus.has(k)) marks.set(k, markOf(kind));
        // Your Atoms a Nuke could take glow on the board.
        const nukeTargets = new Set<number>();
        for (const [k, list] of g.squareMoves()) if ((all || focus.has(k)) && list.some(m => m.kind === 'nuke')) nukeTargets.add(k);
        // Aiming a Nuke (its move chosen or pointed at, or one staged), each piece it could take says its Force. Otherwise,
        // in the pick or another move, your Atoms it could take only glow.
        const aimingNuke =
            g.moveKind() === 'nuke' || g.peekKind() === 'nuke' || g.stagedMove()?.kind === 'nuke' || g.peekMove()?.kind === 'nuke';
        const labels: { position: Position; mark: Mark; text: string }[] = [];
        if (s && s.phase === 'act' && aimingNuke) {
            for (const list of g.squareMoves().values()) {
                const nuke = list.find(m => m.kind === 'nuke');
                if (nuke?.target) labels.push({ position: nuke.target, mark: 'nuke', text: `☢ +${Axis.nukeForceOf(s, nuke.target)}` });
            }
        }
        // An empty square is a Seed, whatever the die, so it wears the Seed color.
        const markColor = SEED_COLOR;

        const clickableDice = new Set<number>();
        for (const d of s?.dice ?? []) if (g.isPoolDieClickable(d) || g.isHandDieClickable(d)) clickableDice.add(d.id);

        const action = g.previewAction();
        const preview = g.preview();
        // The wave the hovered move fires, ray by ray, straight from the engine's result; a Seed's piece and the allies it draws on.
        let wave: WaveShape | null = null;
        let seeded: Extract<Axis.GameEvent, { type: 'Piece Seeded' }>['payload'] | null = null;
        for (const e of preview?.lastEvents ?? []) {
            if (e.type === 'Wave Fired' && !wave) wave = { player: e.payload.player, position: e.payload.position, rays: e.payload.rays, nova: !!e.payload.nova };
            if (e.type === 'Piece Seeded' && !seeded) seeded = e.payload;
        }
        return {
            marks,
            nukeTargets,
            labels,
            markColor,
            // The staged move's square stays lit as if hovered, and so does the target a move's name previews.
            hovered: (staged ? moveSquare(staged) : null) ?? g.hovered() ?? g.peekMove()?.target ?? null,
            armed: g.armedElement(),
            clickableDice,
            litDice: [...g.litDice()],
            pick: s?.phase === 'pick' && g.pickDie() ? { side: s.turn, dieId: g.pickDie()!.id } : null,
            pullDrop: s && (g.dragPull() || g.piecePull()) ? s.turn : null,
            pullPieces: g.pullTargets(),
            anchor: g.chooser()?.target ?? null,
            preview:
                s && action && preview
                    ? {
                          // A Seed's piece, ghosted on its square, by the allies around it.
                          ghost: seeded ? { position: seeded.position, owner: seeded.player, tier: seeded.tier } : null,
                          inflow: seeded ? { player: seeded.player, position: seeded.position, allies: seeded.allies } : null,
                          effects: preview.lastEffects,
                          force: g.previewForce(),
                          wave,
                          consumed: action.type === 'nuke' ? action.target : null,
                      }
                    : null,
        };
    });

    constructor() {
        const destroyRef = inject(DestroyRef);
        const unsubscribe = this.game.onChange(change => this.world?.enqueue(toWorldChange(change)));
        let observer: ResizeObserver | null = null;
        const onResize = () => {
            this.slotRect = this.slot()?.getBoundingClientRect() ?? null;
            this.world?.resize(this.slotRect);
        };
        // The label's size and colors follow the tuning.
        const unTune = forceTuning.subscribe(() => this.styleStatus());

        afterNextRender(() => {
            this.zone.runOutsideAngular(() => {
                try {
                    setWorldTheme(this.theme());
                    this.world = new GameWorld(this.canvas().nativeElement, {
                        busy: b => this.game.busy.set(b),
                        hoverCell: p => this.game.hovered.set(p),
                        tapCell: (p, by) => this.game.onCell(p, by),
                        tapDie: (id, by) => this.onDie(id, by),
                        hoverDie: id => this.onHoverDie(id),
                        dragStart: id => this.game.startDrag(id),
                        dragEnd: (p, onTray, onForce) => this.game.dropDie(p, onTray, onForce),
                        dragOverForce: over => this.game.dragOverForce.set(over),
                        tapForce: by => this.game.onForceTrack(by),
                        pieceDragStart: p => this.game.startPieceDrag(p),
                        pieceOverSocket: over => this.game.dragPieceOverSocket.set(over),
                        pieceDrop: (p, onSocket) => this.game.dropPiece(p, onSocket),
                        squareAnchor: at => this.placeChooser(at),
                        narrate: text => this.narration.emit(text),
                        banner: (title, subtitle) => this.banner.emit({ title, subtitle }),
                        forceShown: value => this.forceShown.set(value),
                        forceAnchor: anchor => this.placeStatus(anchor),
                        forceNotice: (text, side) => this.showNotice(text, side),
                    });
                } catch (e) {
                    console.error('AXIS 3D could not start', e);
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
            const top = this.topView();
            if (this.ready()) this.world?.setTopView(top);
        });
        effect(() => {
            const turns = this.viewTurns();
            if (!this.ready() || !this.world) return;
            for (; this.turnsSeen < turns; this.turnsSeen++) this.world.turnView();
            this.turnsSeen = turns;
        });
        effect(() => {
            // While a change animates, keep lighting whoever was acting; switch once it lands.
            const s = this.game.state();
            const busy = this.game.busy();
            if (!this.ready() || busy) return;
            this.world?.setActiveSide(s && s.phase !== 'game-over' ? s.turn : null);
        });
        effect(() => {
            // The player commits a move: the action button's activation sound (brighter for a winning move).
            const released = this.game.released();
            if (released.count && this.ready()) untracked(() => this.world?.playCue('commit', { rate: released.win ? 1.2 : 1, volume: released.win ? 1 : 0.85 }));
        });
        effect(() => {
            const muted = this.muted();
            const mine = this.game.mySide();
            if (!this.ready()) return;
            this.world?.setMuted(muted);
            this.world?.setPerspective(mine);
        });

        effect(() => {
            // Style the label once it exists, and place it where the track last was.
            if (!this.status()) return;
            this.styleStatus();
            if (this.lastAnchor) this.placeStatus(this.lastAnchor);
        });

        destroyRef.onDestroy(() => {
            unsubscribe();
            unTune();
            clearTimeout(this.noticeTimer);
            observer?.disconnect();
            window.removeEventListener('resize', onResize);
            this.world?.dispose();
            this.world = null;
            this.game.busy.set(false);
        });
    }

    private styleStatus(): void {
        const el = this.status()?.nativeElement;
        if (!el) return;
        const t = forceTuning.value;
        el.style.setProperty('--s', String(t.labelSize));
        el.style.setProperty('--force-light', t.lightColor);
        el.style.setProperty('--force-dark', t.darkColor);
    }

    /**
     * Hangs the status label beside the track, level with the marble, when
     * there is room on the track's outer side; otherwise (a narrow screen)
     * above the track's far end. It stays inside the HUD's free area. Called
     * from the render loop, so it writes the transform directly.
     */
    private placeStatus(anchor: ForceAnchor): void {
        this.lastAnchor = anchor;
        const el = this.status()?.nativeElement;
        if (!el) return;
        const gap = forceTuning.value.labelOffset;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const slot = this.slotRect ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight);
        const now = performance.now();
        if (now - this.cardsAt > 1000) {
            this.cardsAt = now;
            this.cards = [...document.querySelectorAll('app-player-panel')].map(c => c.getBoundingClientRect());
        }
        // The free stretch, top to bottom, round height `at` for a label from x to x + w: within the HUD's free area, between the cards.
        const fit = (x: number, at: number): number | null => {
            let lo = slot.top;
            let hi = slot.bottom;
            for (const c of this.cards) {
                if (c.right < x || c.left > x + w) continue;
                if (c.bottom <= at) lo = Math.max(lo, c.bottom);
                else if (c.top >= at) hi = Math.min(hi, c.top);
            }
            if (hi - lo < h + 8) return null;
            return Math.max(lo + 4, Math.min(hi - h - 4, at - h / 2));
        };
        let x = anchor.x - gap - w;
        let y = x >= 4 ? fit(x, anchor.y) : null;
        if (y === null) {
            // No room beside the track: above its far end.
            x = Math.max(4, Math.min(window.innerWidth - w - 4, anchor.farX));
            y = fit(x, anchor.farY - h / 2 - gap / 2) ?? Math.max(slot.top + 4, anchor.farY - h - gap / 2);
        }
        el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        if (!this.placed()) this.placed.set(true);
    }

    /** Hangs the move chooser over the staged square (hidden with none). Called from the render loop, so it writes the style directly. */
    private placeChooser(at: { x: number; y: number } | null): void {
        const el = this.chooserEl()?.nativeElement;
        if (!el) return;
        el.style.visibility = at ? 'visible' : 'hidden';
        if (at) el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
    }

    private showNotice(text: string, side: 'light' | 'dark' | null): void {
        clearTimeout(this.noticeTimer);
        this.notice.set({ text, side, id: Date.now() });
        this.noticeTimer = setTimeout(() => this.notice.set(null), 2500);
    }

    /** Pointing at a pool die in the pick shows its squares on the board. */
    private onHoverDie(id: number | null): void {
        const die = id === null ? null : this.game.state()?.dice.find(d => d.id === id);
        this.game.peekDie.set(die && die.owner === null ? die.id : null);
    }

    private onDie(id: number, by: TapBy): void {
        const die = this.game.state()?.dice.find(d => d.id === id);
        if (!die) return;
        if (die.owner === null) this.game.onPoolDie(die, by);
        else this.game.onHandDie(die);
    }
}
