import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { Axis } from 'axis-models';
import { HudFace } from '../play/hud/hud-face';
import { HudMoveSummary } from '../play/hud/hud-move-summary';
import { faceColor, summarize } from '../play/hud/hud-text';
import { MOVE_KINDS, MOVE_UI, moveTitle, toMove } from '../moves';
import { MoveGuide } from '../play/hud/move-guide';
import { OPTION_LABEL } from '../rule-options';
import { MiniBoard } from './mini-board';

/** How long an example rests on its position before the move is made. */
const BEFORE_MS = 1200;

/**
 * The rules, by example. Every rule in the list is one of the engine's own
 * examples (`Axis.RULE_EXAMPLES`): a small position and a move, which
 * "Show" plays through the real engine on a drawn board. The examples follow
 * the standard rules; a rule this game's setup changes is marked.
 */
@Component({
    selector: 'app-rules-codex',
    standalone: true,
    imports: [MiniBoard, HudFace, HudMoveSummary, MoveGuide],
    templateUrl: './rules-codex.html',
    styleUrl: './rules-codex.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RulesCodex {
    /** The rules in play: the game's, or the setup's before one starts. */
    readonly options = input.required<Axis.Options>();

    readonly faceColor = faceColor;
    readonly faceName = Axis.faceName;

    readonly selected = signal<Axis.RuleExample>(Axis.RULE_EXAMPLES[0]);
    /** Whether the board shows the example's position, or the result of its move. */
    readonly stage = signal<'before' | 'after'>('before');

    /** Each move these rules have, with its guide and what it does in a line (the HUD's side panel shows only the guides). */
    readonly moves = computed(() => {
        const o = this.options();
        const has = (kind: (typeof MOVE_KINDS)[number]) =>
            kind === 'seed' ? Axis.seeds({ options: o }) || !o.energy : kind === 'warp' ? !o.energy : kind === 'spar' ? o.sparSeed : kind === 'warpSquare' ? Axis.warpsSquares({ options: o }) : true;
        return MOVE_KINDS.filter(has).map(kind => ({ kind, name: MOVE_UI[kind].name, brief: MOVE_UI[kind].brief(o) }));
    });

    /** The examples by topic, each with its rule in words and whether this game's setup changes it. */
    readonly topics = computed(() => {
        const options = this.options();
        return Axis.RULE_TOPICS.map(topic => ({
            ...topic,
            examples: Axis.RULE_EXAMPLES.filter(e => e.topic === topic.id).map(example => ({
                example,
                text: Axis.ruleText(example),
                differs: !Axis.playExample(example, options).holds,
            })),
        }));
    });

    /** How this game's setup differs from the standard rules, option by option. */
    readonly changed = computed(() => {
        const options = this.options();
        const standard = Axis.DEFAULT_OPTIONS;
        const say = (value: unknown) => (value === true ? 'on' : value === false ? 'off' : value === 'force' ? 'the Force' : String(value));
        return (Object.keys(OPTION_LABEL) as (keyof Axis.Options)[]).filter(key => options[key] !== standard[key]).map(key => `${OPTION_LABEL[key]}: ${say(options[key])}`);
    });

    /** The selected example, played through the engine under the standard rules. */
    readonly demo = computed(() => {
        const example = this.selected();
        const { before, after } = Axis.playExample(example);
        const shown = this.stage() === 'after' && after ? after : before;
        const move = toMove(before, Axis.exampleAction(example));
        const force = Axis.forceText(before.force);
        return {
            title: Axis.ruleText(example),
            dice: example.dice,
            board: shown.board,
            target: example.move.type === 'pull' ? null : Axis.squareOf(example.move.on),
            effects: shown === after ? after.lastEffects : [],
            /** The move about to be made, as the HUD names it. */
            move: move ? moveTitle(before, move) : '',
            summary: shown === after ? summarize(after.lastEvents) : null,
            force: shown === after && after.force !== before.force ? `${force} → ${Axis.forceText(after.force)}` : force,
        };
    });

    private timer: ReturnType<typeof setTimeout> | undefined;
    private readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    constructor() {
        inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
        this.show(this.selected());
    }

    /** Shows an example's position, then makes its move. With reduced motion it goes straight to the result. */
    show(example: Axis.RuleExample): void {
        clearTimeout(this.timer);
        this.selected.set(example);
        if (this.reducedMotion) {
            this.stage.set('after');
            return;
        }
        this.stage.set('before');
        this.timer = setTimeout(() => this.stage.set('after'), BEFORE_MS);
    }

    setStage(stage: 'before' | 'after'): void {
        clearTimeout(this.timer);
        this.stage.set(stage);
    }
}
