import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { Meridian, PlayerSide } from 'axis-models';
import { MeridianController } from '../../meridian.controller';
import { ACTION_COLOR, actionColor } from '../world/mark-colors';
import { HudFace } from './hud-face';
import { faceColor, ICON } from './hud-text';

/**
 * The chosen die's moves that get a button, by target kind, in the order
 * they're listed. One short name per action (every climb is an Evolve, every
 * knock-down an Attack); the aria label says the result. Colors come from
 * `mark-colors.ts`.
 */
const DIE_MOVE: Record<string, { label: string; aria: string; icon: string; order: number } | undefined> = {
    activate: { label: 'Evolve', aria: 'Evolve your Rune into a Gem on', icon: 'arrow_upward', order: 0 },
    forge: { label: 'Evolve', aria: 'Evolve your Gem into an Atom on', icon: 'arrow_upward', order: 1 },
    strike: { label: 'Attack', aria: 'Attack the enemy Gem down to a Rune on', icon: 'south', order: 2 },
    shatter: { label: 'Attack', aria: 'Attack and break the enemy Rune on', icon: 'heart_broken', order: 3 },
    crack: { label: 'Attack', aria: 'Attack the enemy Atom down to a Gem on', icon: 'south', order: 4 },
};

/**
 * The one thing to do next, in the acting side's color: who acts, the
 * prompt (or what the scene is animating), and the moves open now as buttons:
 * draft chips, the chosen die's moves on pieces, and Warps. Each move's button
 * wears its action's color (`mark-colors.ts`). Hovering a move's button
 * previews it on the board, as hovering its square does.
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

    /**
     * A button per move the chosen die can make on a piece (Evolve or
     * Attack), so every such move can be found and previewed from here.
     * Casts (a Rune, on an empty square) are left to the board. Hidden on
     * phones, like the Warps.
     */
    readonly dieMoves = computed(() => {
        const s = this.game.state();
        const die = this.game.selectedDie();
        if (!s || !die || !this.game.canAct() || this.narrow()) return [];
        const moves: { key: number; position: { row: number; col: number }; label: string; aria: string; icon: string; color: string; order: number }[] = [];
        for (const [key, kind] of this.game.targetKinds()) {
            const move = DIE_MOVE[kind];
            if (!move) continue;
            const position = { row: Math.floor(key / 4), col: key % 4 };
            const name = Meridian.coordName(position);
            moves.push({
                key,
                position,
                label: `${move.label} ${name}`,
                aria: `${move.aria} ${name} with your ${Meridian.faceName(die.face)} die`,
                icon: move.icon,
                color: actionColor(kind) ?? '#ffffff',
                order: move.order,
            });
        }
        return moves.sort((a, b) => a.order - b.order || a.key - b.key);
    });

    /** Phones: the bar has one short row to spare, so a chosen die's long prompt keeps it to itself. */
    private readonly narrow = signal(window.matchMedia?.('(max-width: 899px)').matches ?? false);

    /**
     * A button per Atom the dice in hand could Warp, for touch and keyboards.
     * On phones they show until a die is chosen; after that the marked Atoms
     * on the board still Warp when tapped.
     */
    readonly transmutes = computed(() => {
        if (!this.game.canAct() || (this.narrow() && this.game.selectedDie())) return [];
        return this.game.transmutes().map(action => ({ action, name: action.type === 'transmute' ? Meridian.coordName(action.target) : '' }));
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
        const owner = fn === this.transmute ? this : this.game;
        return () => fn.call(owner, arg as T);
    }

    /** Warps the Atom. The board's targets include Warps with or without a chosen die. */
    transmute(action: Meridian.Action): void {
        if (action.type === 'transmute') this.game.onCell(action.target);
    }

    readonly hasControls = computed(() => this.draftChips().length > 0 || this.dieMoves().length > 0 || this.transmutes().length > 0);
}
