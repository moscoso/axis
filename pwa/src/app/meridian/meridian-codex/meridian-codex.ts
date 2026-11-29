import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { Meridian } from 'axis-models';
import { HudFace } from '../meridian-3d/hud/hud-face';
import { HudMoveSummary } from '../meridian-3d/hud/hud-move-summary';
import { faceColor, summarize } from '../meridian-3d/hud/hud-text';
import { moveTitle, toMove } from '../meridian-moves';
import { MiniBoard } from './mini-board';

/** How long an example rests on its position before the move is made. */
const BEFORE_MS = 1200;

/** Each option as the setup dialog names it, to say how a game's setup differs from the standard rules. */
const OPTION_LABEL: Record<keyof Meridian.Options, string> = {
    forceTarget: 'Force to win',
    supply: 'Runes each',
    layout: 'Regions',
    draftOrder: 'Draft order',
    attackForce: 'Force per knock-down',
    atommate: 'Four Atoms in a line win',
    castOnElement: "Dice play only on their element's squares",
    pullForce: 'Force per Pull',
    warpForce: 'Force per Warp',
    startAtoms: 'Starting Atoms',
    conduction: 'Pulses pass your Atoms',
    wrapPulses: 'Pulses wrap round the edges',
    cycleCap: 'Cycle limit',
    fullBoardEnds: 'A full board ends the game',
    leadRule: 'Each cycle, lead goes to',
    firstLead: 'First lead',
    damage: 'Damage',
    dieDamage: 'A die hits for',
    strike: 'Strike',
};

/**
 * The rules, by example. Every rule in the list is one of the engine's own
 * examples (`Meridian.RULE_EXAMPLES`): a small position and a move, which
 * "Show" plays through the real engine on a drawn board. The examples follow
 * the standard rules; a rule this game's setup changes is marked.
 */
@Component({
    selector: 'app-meridian-codex',
    standalone: true,
    imports: [MiniBoard, HudFace, HudMoveSummary],
    templateUrl: './meridian-codex.html',
    styleUrl: './meridian-codex.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianCodex {
    /** The rules in play: the game's, or the setup's before one starts. */
    readonly options = input.required<Meridian.Options>();

    readonly faceColor = faceColor;
    readonly faceName = Meridian.faceName;

    readonly selected = signal<Meridian.RuleExample>(Meridian.RULE_EXAMPLES[0]);
    /** Whether the board shows the example's position, or the result of its move. */
    readonly stage = signal<'before' | 'after'>('before');

    /** The examples by topic, each with its rule in words and whether this game's setup changes it. */
    readonly topics = computed(() => {
        const options = this.options();
        return Meridian.RULE_TOPICS.map(topic => ({
            ...topic,
            examples: Meridian.RULE_EXAMPLES.filter(e => e.topic === topic.id).map(example => ({
                example,
                text: Meridian.ruleText(example),
                differs: !Meridian.playExample(example, options).holds,
            })),
        }));
    });

    /** How this game's setup differs from the standard rules, option by option. */
    readonly changed = computed(() => {
        const options = this.options();
        const standard = Meridian.DEFAULT_OPTIONS;
        const say = (value: unknown) => (value === true ? 'on' : value === false ? 'off' : value === 'force' ? 'the Force' : String(value));
        return (Object.keys(OPTION_LABEL) as (keyof Meridian.Options)[]).filter(key => options[key] !== standard[key]).map(key => `${OPTION_LABEL[key]}: ${say(options[key])}`);
    });

    /** The selected example, played through the engine under the standard rules. */
    readonly demo = computed(() => {
        const example = this.selected();
        const { before, after } = Meridian.playExample(example);
        const shown = this.stage() === 'after' && after ? after : before;
        const move = toMove(before, Meridian.exampleAction(example));
        const force = Meridian.forceText(before.force);
        return {
            title: Meridian.ruleText(example),
            dice: example.dice,
            board: shown.board,
            target: example.move.type === 'pull' ? null : Meridian.squareOf(example.move.on),
            effects: shown === after ? after.lastEffects : [],
            /** The move about to be made, as the HUD names it. */
            move: move ? moveTitle(before, move) : '',
            summary: shown === after ? summarize(after.lastEvents) : null,
            force: shown === after && after.force !== before.force ? `${force} → ${Meridian.forceText(after.force)}` : force,
        };
    });

    private timer: ReturnType<typeof setTimeout> | undefined;
    private readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    constructor() {
        inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
        this.show(this.selected());
    }

    /** Shows an example's position, then makes its move. With reduced motion it goes straight to the result. */
    show(example: Meridian.RuleExample): void {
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
