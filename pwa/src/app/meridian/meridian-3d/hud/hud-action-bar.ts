import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { Meridian, PlayerSide } from 'axis-models';
import { MeridianController } from '../../meridian.controller';
import { ACTION_COLOR, actionColor } from '../world/mark-colors';
import { HudFace } from './hud-face';
import { faceColor, ICON } from './hud-text';

/**
 * v3.5+: the chosen die's moves that get a button, by target kind, in the
 * order they're listed. One short name per action (every climb is an Evolve,
 * every knock-down an Attack); the aria label says the result. Colors come
 * from `mark-colors.ts`.
 */
const DIE_MOVE: Record<string, { label: string; aria: string; icon: string; order: number } | undefined> = {
    resonate: { label: 'Cast', aria: 'Cast a Gem on', icon: '', order: 0 },
    activate: { label: 'Evolve', aria: 'Evolve your Rune into a Gem on', icon: 'arrow_upward', order: 1 },
    forge: { label: 'Evolve', aria: 'Evolve your Gem into an Atom on', icon: 'arrow_upward', order: 2 },
    detonate: { label: 'Burst', aria: 'Burst your Gem on', icon: 'flare', order: 3 },
    strike: { label: 'Attack', aria: 'Attack the enemy Gem down to a Rune on', icon: 'south', order: 4 },
    shatter: { label: 'Attack', aria: 'Attack and break the enemy Rune on', icon: 'heart_broken', order: 5 },
    crack: { label: 'Attack', aria: 'Attack the enemy Atom down to a Gem on', icon: 'south', order: 6 },
};

/**
 * The one thing to do next, in the acting side's color: who acts, the
 * prompt (or what the scene is animating), and the moves open now as buttons:
 * draft chips, the chosen die's moves on pieces and resonant squares (v3.5+),
 * Build and Warp, Override, Rally, Push and the Axis lanes. Each move's button
 * wears its action's color (`mark-colors.ts`). Hovering
 * a move's button previews it on the board, as hovering its square does.
 */
@Component({
    selector: 'app-hud-action-bar',
    standalone: true,
    imports: [HudFace],
    template: `
        <div class="bar" [attr.data-side]="barSide()" [class.live]="!!barSide()">
            <div class="head">
                @if (barTag(); as tag) {
                    <span class="tag">
                        <span class="material-symbols-outlined" aria-hidden="true">{{ icon[barSide()!] }}</span>
                        {{ tag }}
                    </span>
                }
                <p class="prompt" aria-live="polite">{{ barText() }}</p>
            </div>
            @if (hasControls()) {
                <div class="controls">
                    @for (d of draftChips(); track d.id) {
                        <button type="button" class="btn" [style.--el]="faceColor(d.face)" [attr.aria-label]="'Draft the ' + faceName(d.face) + ' die'" (click)="game.onPoolDie(d)">
                            <app-hud-face [face]="d.face"></app-hud-face>
                            {{ faceName(d.face) }}
                        </button>
                    }
                    @for (m of dieMoves(); track m.key) {
                        <button
                            type="button"
                            class="btn"
                            [style.--el]="m.color"
                            [attr.aria-label]="m.aria"
                            (click)="game.tapMove('cell:' + m.key, previewCell(m.position), act(game.onCell, m.position))"
                            (mouseenter)="game.hovered.set(m.position)"
                            (focus)="game.hovered.set(m.position)"
                            (mouseleave)="game.hovered.set(null)"
                            (blur)="game.hovered.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">{{ m.icon }}</span>
                            {{ m.label }}
                        </button>
                    }
                    @for (t of transmutes(); track t.name) {
                        <button
                            type="button"
                            class="btn"
                            [style.--el]="transmuteColor"
                            [attr.aria-label]="'Warp your Atom on ' + t.name + ' with both dice'"
                            (click)="game.tapMove('warp:' + t.name, previewMove(t.action), act(transmute, t.action))"
                            (mouseenter)="game.hoveredMove.set(t.action)"
                            (focus)="game.hoveredMove.set(t.action)"
                            (mouseleave)="game.hoveredMove.set(null)"
                            (blur)="game.hoveredMove.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">diamond</span>
                            Warp {{ t.name }}
                        </button>
                    }
                    @for (b of builds(); track b.name) {
                        <button
                            type="button"
                            class="btn"
                            [style.--el]="buildColor"
                            [attr.aria-label]="'Build an Atom on ' + b.name + ' with both dice'"
                            (click)="game.tapMove('build:' + b.name, previewMove(b.action), act(build, b.action))"
                            (mouseenter)="game.hoveredMove.set(b.action)"
                            (focus)="game.hoveredMove.set(b.action)"
                            (mouseleave)="game.hoveredMove.set(null)"
                            (blur)="game.hoveredMove.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">add_diamond</span>
                            Build {{ b.name }}
                        </button>
                    }
                    @if (game.canOverride()) {
                        <button type="button" class="btn" [attr.aria-pressed]="game.overrideMode()" (click)="game.toggleOverride()">
                            <span class="material-symbols-outlined" aria-hidden="true">swap_calls</span>
                            Override
                        </button>
                    }
                    @if (rallyFace(); as face) {
                        <button
                            type="button"
                            class="btn"
                            [style.--el]="faceColor(face)"
                            (click)="game.tapMove('rally', previewMove(game.rally()), act(game.onRally))"
                            (mouseenter)="game.hoveredMove.set(game.rally())"
                            (focus)="game.hoveredMove.set(game.rally())"
                            (mouseleave)="game.hoveredMove.set(null)"
                            (blur)="game.hoveredMove.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">{{ icon[face] }}</span>
                            Rally (both dice)
                        </button>
                    }
                    @if (game.push()) {
                        <button
                            type="button"
                            class="btn"
                            [style.--el]="pushColor"
                            [attr.aria-label]="pushLabel()"
                            (click)="game.tapMove('push', previewMove(game.push()), act(game.onPush))"
                            (mouseenter)="game.hoveredMove.set(game.push())"
                            (focus)="game.hoveredMove.set(game.push())"
                            (mouseleave)="game.hoveredMove.set(null)"
                            (blur)="game.hoveredMove.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">compare_arrows</span>
                            Push
                        </button>
                    }
                    @for (lane of laneButtons(); track lane.element) {
                        <button
                            type="button"
                            class="btn lane"
                            [style.--el]="faceColor(lane.element)"
                            [class.hot]="game.hoveredLane() === lane.element"
                            [attr.aria-label]="lane.label"
                            (click)="game.onLane(lane.element)"
                            (mouseenter)="game.hoveredLane.set(lane.element)"
                            (mouseleave)="game.hoveredLane.set(null)"
                            (focus)="game.hoveredLane.set(lane.element)"
                            (blur)="game.hoveredLane.set(null)">
                            <span class="material-symbols-outlined" aria-hidden="true">{{ icon[lane.element] }}</span>
                            {{ faceName(lane.element) }}<span class="to">→ {{ lane.toward }}</span>
                        </button>
                    }
                </div>
            }
        </div>
    `,
    styleUrl: './hud-action-bar.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudActionBar {
    readonly game = inject(MeridianController);
    /** What the scene is animating, said while it's busy. */
    readonly narration = input('');
    readonly touchArmed = input(false);

    readonly icon = ICON;
    readonly faceColor = faceColor;
    readonly faceName = Meridian.faceName;
    readonly transmuteColor = ACTION_COLOR.transmute;
    readonly buildColor = ACTION_COLOR.build;
    readonly pushColor = ACTION_COLOR.push;

    /** Push's full name for screen readers: what it moves, and how far. */
    readonly pushLabel = computed(() => {
        const s = this.game.state();
        const steps = s && Meridian.isCrystals(s) ? s.options.wildPush : 1;
        return `Push the Force ${steps} toward you`;
    });

    /** While the scene animates, say what is happening; otherwise what to do next. */
    readonly prompt = computed(() => {
        if (this.game.busy() && this.narration()) return this.narration();
        const hint = (this.touchArmed() || this.game.tapArmed()) && this.game.hoveredAction() ? ' Tap again to confirm.' : '';
        return this.game.prompt() + hint;
    });

    readonly draftChips = computed(() => (this.game.state()?.phase === 'draft' && this.game.canAct() ? this.game.pool() : []));

    /** The side whose decision it is, which colors the bar. Null while animating or once the game ends. */
    readonly barSide = computed<PlayerSide | null>(() => {
        const s = this.game.state();
        return !s || s.phase === 'game-over' || this.game.busy() ? null : s.turn;
    });

    /** Who acts: "Light · You", "Dark · Bot", or just the side in pass and play. */
    readonly barTag = computed(() => {
        const side = this.barSide();
        if (!side) return null;
        const { mode, humanSide } = this.game.setup();
        const name = this.game.sideName(side);
        return mode === 'bot' ? `${name} · ${side === humanSide ? 'You' : 'Bot'}` : name;
    });

    /** The prompt without its "You:" or "Light:" lead-in, since the tag already says who. */
    readonly barText = computed(() => {
        const text = this.prompt();
        if (!this.barSide()) return text;
        if (this.game.isBotTurn()) return 'Thinking…';
        const rest = text.replace(/^(You|Light|Dark): /, '');
        return rest.charAt(0).toUpperCase() + rest.slice(1);
    });

    readonly rallyFace = computed(() => {
        const rally = this.game.rally();
        return rally ? (this.game.state()?.dice.find(d => d.id === rally.dieIds[0])?.face ?? null) : null;
    });

    /** Regions: a button per lane the selected Light/Dark die can push, for touch and keyboards. */
    readonly laneButtons = computed(() => {
        const die = this.game.selectedDie();
        if (!die || Meridian.isElement(die.face) || die.face === 'wild') return [];
        const toward = this.game.sideName(die.face);
        return this.game
            .lanes()
            .filter(l => l.action)
            .map(l => ({ element: l.element, toward, label: `Move ${Meridian.faceName(l.element)} toward ${toward}` }));
    });

    /**
     * v3.5+: a button per move the chosen die can make on a piece (Charge,
     * Evolve, Burst, Strike) and per square it casts a Gem on, so every move
     * can be found and previewed from here. Plain Casts (a Rune, on any empty
     * square) are left to the board. Hidden on phones, like the Warps.
     */
    readonly dieMoves = computed(() => {
        const s = this.game.state();
        const die = this.game.selectedDie();
        if (!s || !die || !Meridian.isCrystals(s) || !this.game.canAct() || this.narrow()) return [];
        const moves: { key: number; position: { row: number; col: number }; label: string; aria: string; icon: string; color: string; order: number }[] = [];
        for (const [key, kind] of this.game.targetKinds()) {
            const move = DIE_MOVE[kind];
            // A Wild that counts as any element resonates on every empty square: the board shows those, not the bar.
            if (!move || (kind === 'resonate' && die.face === 'wild')) continue;
            const position = { row: Math.floor(key / 4), col: key % 4 };
            const name = Meridian.coordName(position);
            const resonate = kind === 'resonate';
            moves.push({
                key,
                position,
                label: `${move.label} ${name}`,
                aria: `${move.aria} ${name} with your ${Meridian.faceName(die.face)} die`,
                icon: resonate ? ICON[die.face] : move.icon,
                color: actionColor(kind) ?? '#ffffff',
                order: move.order,
            });
        }
        return moves.sort((a, b) => a.order - b.order || a.key - b.key);
    });

    /** Phones: the bar has one short row to spare, so a chosen die's long prompt keeps it to itself. */
    private readonly narrow = signal(window.matchMedia?.('(max-width: 899px)').matches ?? false);

    /**
     * v3.5+: a button per Atom the dice in hand could Warp, for touch and
     * keyboards. On phones they show until a die is chosen; after that the
     * marked Atoms on the board still Warp when tapped.
     */
    readonly transmutes = computed(() => {
        if (!this.game.canAct() || (this.narrow() && this.game.selectedDie())) return [];
        return this.game.transmutes().map(action => ({ action, name: action.type === 'transmute' ? Meridian.coordName(action.target) : '' }));
    });

    /**
     * v3.6+: a button per empty square the dice in hand could Build an Atom
     * on, for touch and keyboards. Same rule as the Warps on phones; on the
     * board the marked squares Build when tapped with no die chosen.
     */
    readonly builds = computed(() => {
        // v3.8: a pair's Gem can go on any empty square, too many for buttons: the board marks them.
        if (this.game.state()?.options.tiers) return [];
        if (!this.game.canAct() || (this.narrow() && this.game.selectedDie())) return [];
        return this.game.builds().map(action => ({ action, name: action.type === 'build' ? Meridian.coordName(action.target) : '' }));
    });

    constructor() {
        const media = window.matchMedia?.('(max-width: 899px)');
        const update = () => this.narrow.set(media.matches);
        media?.addEventListener('change', update);
        inject(DestroyRef).onDestroy(() => media?.removeEventListener('change', update));
    }

    /** For `tapMove`: previews a square's move, as hovering it does. */
    previewCell(position: { row: number; col: number }): () => void {
        return () => this.game.hovered.set(position);
    }

    /** For `tapMove`: previews a move made off the board, as hovering its button does. */
    previewMove(action: Meridian.Action | null): () => void {
        return () => this.game.hoveredMove.set(action);
    }

    /** For `tapMove`: `fn` bound to this bar (or the controller) with `arg`. */
    act<T>(fn: (arg: T) => void, arg?: T): () => void {
        const owner = fn === this.transmute || fn === this.build ? this : this.game;
        return () => fn.call(owner, arg as T);
    }

    /** Warps the Atom. The board's targets include Warps with or without a chosen die. */
    transmute(action: Meridian.Action): void {
        if (action.type === 'transmute') this.game.onCell(action.target);
    }

    /** Builds the Atom. The board's targets include Builds only with no die chosen, so drop the choice first. */
    build(action: Meridian.Action): void {
        if (action.type !== 'build') return;
        if (this.game.chosenDieId() !== null) this.game.chosenDieId.set(null);
        this.game.onCell(action.target);
    }

    readonly hasControls = computed(
        () =>
            this.draftChips().length > 0 ||
            this.dieMoves().length > 0 ||
            this.transmutes().length > 0 ||
            this.builds().length > 0 ||
            this.game.canOverride() ||
            !!this.game.rally() ||
            !!this.game.push() ||
            this.laneButtons().length > 0
    );
}
