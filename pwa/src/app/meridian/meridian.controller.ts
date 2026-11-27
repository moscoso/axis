import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Meridian, PlayerSide, Position } from 'axis-models';
import {
    countEvents,
    downloadText,
    keepRecent,
    PlaytestRecord,
    playtestsCsv,
    readJson,
    RuleSet,
    STORAGE,
    summarizePlaytests,
    withDefaults,
    writeJson,
} from './meridian-playtests';

export type Mode = 'bot' | 'local';

export interface Setup {
    mode: Mode;
    /** The human's side when playing the bot. */
    humanSide: PlayerSide;
    options: Meridian.Options;
}

/** What clicking a highlighted square does: an action, or choosing the Rune to exhaust for Override. */
export type Target = Meridian.Action | 'override-source';

/**
 * How the position changed, for views that animate. `action` carries the
 * engine's events in resolution order; `start` is a new game (its events are
 * the opening roll); `undo` jumps back with nothing to play.
 */
export type MeridianChange =
    | { kind: 'action'; from: Meridian.State; to: Meridian.State; action: Meridian.Action; events: Meridian.MeridianEvent[] }
    | { kind: 'start'; to: Meridian.State; events: Meridian.MeridianEvent[] }
    | { kind: 'undo'; to: Meridian.State };

export const cellKey = (p: Position): number => p.row * 4 + p.col;

export type PresetName = keyof typeof Meridian.PRESETS;

/** Options compared as rules: layout and draft order don't make a different rule set. */
const rulesKey = (o: Meridian.Options): string => JSON.stringify({ ...o, layout: null, draftOrder: null });

const WIN_REASON: Record<Meridian.WinReason, string> = {
    'rift-break': 'Forcebreak',
    'crux-lock': 'Crux Lock',
    dominion: 'Dominion',
    attrition: 'Attrition',
    crystals: 'Atoms',
    alignment: 'Atommate',
};

/** One element's lane on the Axis, as the views draw it. */
export interface LaneView {
    element: Meridian.Element;
    /** −laneLength (Dark) … +laneLength (Light); the hovered move's result while previewing. */
    value: number;
    /** The value now, so a view can show where a preview would move it. */
    current: number;
    claim: PlayerSide | null;
    /** The move that pushes this lane with the selected Light/Dark die, if it can. */
    action: Meridian.Action | null;
}

const BOT_DELAY_MS = 700;

/** The setup remembered from the last visit, or the defaults. */
function storedSetup(): Setup {
    const saved = readJson<Partial<Setup> | null>(STORAGE.setup, null);
    return {
        mode: saved?.mode === 'local' ? 'local' : 'bot',
        humanSide: saved?.humanSide === 'dark' ? 'dark' : 'light',
        options: withDefaults(saved?.options),
    };
}

/**
 * Game flow for a local Meridian game, shared by the 2D and 3D pages: setup,
 * history and undo, the bot loop, die selection, targets, the two-step
 * Override, Rally and the hover preview. Provide one per page.
 *
 * The engine stays the only authority: every move goes through
 * `Meridian.applyAction`. A view that animates sets `busy` while it plays a
 * change; that blocks human input and holds the bot until it clears.
 */
@Injectable()
export class MeridianController {
    readonly sideName = Meridian.sideName;
    readonly sides: PlayerSide[] = ['light', 'dark'];

    /** The last setup is remembered across visits (options added since then take their defaults). */
    readonly setup = signal<Setup>(storedSetup());
    readonly setupOpen = signal(true);
    readonly rulesOpen = signal(false);
    readonly victoryDismissed = signal(false);
    readonly seed = signal(0);

    /** Every state so far; the last one is the current position. */
    readonly history = signal<Meridian.State[]>([]);
    /** The action that led to each state after the first (`actions[i]` turns `history[i]` into `history[i + 1]`). */
    private readonly actions = signal<Meridian.Action[]>([]);
    /** The current game, as it will be recorded when it ends. */
    private game: Pick<PlaytestRecord, 'id' | 'playedAt' | 'rules' | 'options' | 'seed' | 'mode' | 'humanSide'> | null = null;

    // ─── Playtests ──────────────────────────────────────────────────────────

    /** Named rule sets saved for playtesting. */
    readonly ruleSets = signal<RuleSet[]>(readJson<RuleSet[]>(STORAGE.ruleSets, []).map(r => ({ ...r, options: withDefaults(r.options) })));
    /** Every finished game, oldest first. */
    readonly playtests = signal<PlaytestRecord[]>(readJson<PlaytestRecord[]>(STORAGE.playtests, []));
    readonly playtestsOpen = signal(false);
    readonly playtestSummary = computed(() => summarizePlaytests(this.playtests()));
    /** The current game's record, once it has ended (for its note). */
    readonly currentRecord = computed(() => {
        const s = this.state();
        return s?.phase === 'game-over' ? (this.playtests().find(r => r.id === this.game?.id) ?? null) : null;
    });

    /**
     * The name the current setup's rules go by: a saved rule set with exactly
     * these options, else a preset they match (layout and draft order aside),
     * else 'custom'.
     */
    readonly activeRules = computed(() => this.activeRuleSet()?.name ?? this.preset());

    /** The saved rule set whose options are exactly the current ones, if any. */
    readonly activeRuleSet = computed(() => {
        const json = JSON.stringify(this.setup().options);
        return this.ruleSets().find(r => JSON.stringify(r.options) === json) ?? null;
    });

    private readonly persistSetup = effect(() => writeJson(STORAGE.setup, this.setup()));

    /** Records the game when it ends (again, replacing the record, if it ends again after an undo). */
    private readonly recorder = effect(() => {
        const s = this.state();
        if (!s || s.phase !== 'game-over') return;
        untracked(() => this.record(s));
    });
    readonly state = computed<Meridian.State | null>(() => this.history().at(-1) ?? null);

    readonly chosenDieId = signal<number | null>(null);
    /** v3.5+: both dice in hand chosen together as a pair, for Build and Warp. */
    readonly pairChosen = signal(false);
    readonly overrideMode = signal(false);
    readonly overrideFrom = signal<Position | null>(null);
    readonly hovered = signal<Position | null>(null);
    /** Regions: the Axis lane under the pointer, previewed like a hovered square. */
    readonly hoveredLane = signal<Meridian.Element | null>(null);
    /** A move pointed at outside the board (Rally, Push the Rift), previewed like a hovered square. */
    readonly hoveredMove = signal<Meridian.Action | null>(null);

    /** Touch: the move a finger's first tap previewed; a second tap on the same move confirms it. */
    readonly tapArmed = signal<string | null>(null);
    /** The kind of pointer that pressed last ('mouse', 'touch' or 'pen'). */
    private lastPointer = 'mouse';

    /** True while a view is still animating the latest change. */
    readonly busy = signal(false);
    /** How long the bot waits before moving, once nothing is animating. */
    botDelayMs = BOT_DELAY_MS;

    private readonly listeners = new Set<(change: MeridianChange) => void>();

    constructor() {
        // Which kind of pointer made the next click, so a finger's tap can preview first.
        const note = (e: PointerEvent) => (this.lastPointer = e.pointerType || 'mouse');
        document.addEventListener('pointerdown', note, { capture: true });
        inject(DestroyRef).onDestroy(() => document.removeEventListener('pointerdown', note, { capture: true }));
    }

    /**
     * A tap or click on a move. A mouse acts at once. A finger's (or pen's)
     * first tap only previews it (`preview`), like hovering with a mouse; a
     * second tap on the same move (`key`) acts.
     */
    tapMove(key: string, preview: () => void, act: () => void): void {
        if (this.lastPointer === 'mouse') {
            act();
            return;
        }
        if (this.tapArmed() === key) {
            this.tapArmed.set(null);
            act();
            return;
        }
        this.tapArmed.set(key);
        preview();
    }

    /** A tap or click on a square (see `tapMove`); squares without a move to preview act at once. */
    tapCell(pos: Position): void {
        const target = this.targets().get(cellKey(pos));
        if (!target || target === 'override-source') {
            this.onCell(pos);
            return;
        }
        this.tapMove(`cell:${cellKey(pos)}`, () => this.hovered.set(pos), () => this.onCell(pos));
    }

    // ─── Whose move ─────────────────────────────────────────────────────────

    readonly isBotTurn = computed(() => {
        const s = this.state();
        const { mode, humanSide } = this.setup();
        return !!s && s.phase !== 'game-over' && mode === 'bot' && s.turn !== humanSide;
    });

    readonly canAct = computed(() => {
        const s = this.state();
        return !!s && s.phase !== 'game-over' && !this.isBotTurn() && !this.busy();
    });

    readonly legal = computed(() => {
        const s = this.state();
        return s ? Meridian.legalActions(s) : [];
    });

    // ─── Dice ───────────────────────────────────────────────────────────────

    readonly pool = computed(() => this.state()?.dice.filter(d => d.owner === null) ?? []);

    diceOf(side: PlayerSide): Meridian.Die[] {
        return this.state()?.dice.filter(d => d.owner === side) ?? [];
    }

    /** Dice the acting human can still use this round. */
    readonly heldNow = computed(() => {
        const s = this.state();
        return s && s.phase === 'inscribe' && this.canAct() ? Meridian.heldDice(s, s.turn) : [];
    });

    /**
     * v3.5+: both dice in hand, when they were chosen together as a pair (two
     * of an element, or an element and a Wild). While a pair is chosen no
     * single die is, and the board offers only the pair's moves.
     */
    readonly selectedPair = computed<Meridian.Die[] | null>(() => {
        const s = this.state();
        const held = this.heldNow();
        if (!s || !this.pairChosen() || held.length !== 2) return null;
        return Meridian.pairOf(s, held[0].face, held[1].face) ? held : null;
    });

    /** Whether `die` is chosen, alone or as half of the pair. */
    isDieSelected(die: Meridian.Die): boolean {
        return this.selectedDie()?.id === die.id || !!this.selectedPair()?.some(d => d.id === die.id);
    }

    /** The chosen die, or the only die left in hand (none while a pair is chosen). */
    readonly selectedDie = computed<Meridian.Die | null>(() => {
        if (this.selectedPair()) return null;
        const held = this.heldNow();
        const chosen = held.find(d => d.id === this.chosenDieId());
        return chosen ?? (held.length === 1 ? held[0] : null);
    });

    readonly armedElement = computed(() => {
        const face = this.selectedDie()?.face;
        return face && Meridian.isElement(face) && !this.overrideMode() ? face : null;
    });

    readonly rally = computed(() => this.legal().find(a => a.type === 'rally') ?? null);

    /** The regions map (v2.0 and v3.5): one element per square and Resonance. */
    readonly regions = computed(() => {
        const s = this.state();
        return s ? Meridian.isRegions(s) : this.setup().options.map === 'regions';
    });

    /** v3.5: Crystals and the Rift (on the regions map), instead of the Axis. */
    readonly crystals = computed(() => {
        const s = this.state();
        const o = s?.options ?? this.setup().options;
        return o.map === 'regions' && o.crystals;
    });

    /** v3.5: Crystals each side owns (the hovered move's result while previewing). */
    readonly crystalCounts = computed(() => {
        const s = this.preview() ?? this.state();
        return s ? Meridian.crystalCount(s) : { light: 0, dark: 0 };
    });

    /** v3.5: who would lead the next round if it started now (the Rift decides). */
    readonly nextLead = computed<PlayerSide | null>(() => {
        const s = this.state();
        return s && Meridian.isCrystals(s) && s.phase !== 'game-over' ? Meridian.nextLead(s) : null;
    });

    /** v3.5: the Transmutations both dice in hand could make now, one per eligible Crystal. */
    readonly transmutes = computed(() => (this.crystals() ? this.legal().filter(a => a.type === 'transmute') : []));

    /** v3.6: the Crystals both dice in hand could Build, one per empty square of their element. */
    readonly builds = computed(() => (this.crystals() ? this.legal().filter(a => a.type === 'build') : []));

    /**
     * Pushing the Rift: with the selected Light/Dark die (lines map), or (v3.6)
     * with a Wild in hand, chosen or not, so the option shows up by itself.
     */
    readonly push = computed(() => {
        const s = this.state();
        const die = this.selectedDie();
        if (s && Meridian.isCrystals(s)) {
            if (!this.heldNow().length) return null;
            const pushes = this.legal().filter(a => a.type === 'push');
            return pushes.find(a => a.type === 'push' && a.dieId === die?.id) ?? pushes[0] ?? null;
        }
        if (!die || this.regions()) return null;
        return this.legal().find(a => a.type === 'push' && a.dieId === die.id) ?? null;
    });

    /**
     * v3.5+: why your Atoms can't be Warped with the dice in hand, when you
     * hold both dice and an Atom but no Warp is open; null otherwise.
     */
    readonly warpHint = computed(() => {
        const s = this.state();
        const held = this.heldNow();
        if (!s || !Meridian.isCrystals(s) || held.length !== 2 || this.transmutes().length || this.builds().length) return null;
        // v3.8: no Warp; two dice that don't pair can't Cast a Gem.
        if (s.options.tiers) {
            const open = s.supply[s.turn] > 0 && s.board.flat().some(c => !c.rune && !c.crystal);
            return open && !Meridian.pairOf(s, held[0].face, held[1].face) ? 'A Gem needs a pair: two of an element, or one with a Wild.' : null;
        }
        if (!s.board.flat().some(c => c.crystal === s.turn)) return null;
        const pair = Meridian.pairOf(s, held[0].face, held[1].face);
        if (!pair) return `Warp needs a pair: two of an element, or an element and a Wild${s.options.wildAny ? ', or two Wilds' : ''}.`;
        if (pair === 'any') return null;
        const name = Meridian.faceName(pair);
        return `A ${name} pair only Warps your Atom on ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name} square.`;
    });

    /** Regions: the Axis lanes, with the selected Light/Dark die's move on each it can push. */
    readonly lanes = computed<LaneView[]>(() => {
        const s = this.state();
        if (!s || !Meridian.isRegions(s) || Meridian.isCrystals(s)) return [];
        const shown = this.preview() ?? s;
        const die = this.selectedDie();
        return Meridian.ELEMENTS.map(element => ({
            element,
            value: shown.lanes[element],
            current: s.lanes[element],
            claim: shown.claims[element],
            action:
                die && !Meridian.isElement(die.face)
                    ? (this.legal().find(a => a.type === 'push' && a.dieId === die.id && a.element === element) ?? null)
                    : null,
        }));
    });

    /** Regions: the positions along one lane, Dark's end (−laneLength) to Light's (+laneLength). */
    readonly laneSlots = computed(() => {
        const n = this.state()?.options.laneLength ?? 3;
        return Array.from({ length: 2 * n + 1 }, (_, i) => i - n);
    });

    /** Regions: true while the selected die is a Light or Dark die waiting for a lane. */
    readonly pickingLane = computed(() => this.lanes().some(l => l.action));

    /** Regions: the selected element die's own squares, where it resonates. */
    readonly resonantKeys = computed<ReadonlySet<number>>(() => {
        const s = this.state();
        const face = this.armedElement();
        // v3.8: one die always Casts a Rune, so nothing resonates.
        if (s?.options.tiers && Meridian.isCrystals(s)) return new Set();
        // v3.6: a Wild that counts as any element resonates on every empty square.
        if (s && this.selectedDie()?.face === 'wild' && Meridian.isCrystals(s) && s.options.wildAny) {
            return new Set(s.board.flat().filter(c => !c.rune && !c.crystal).map(c => cellKey(c.position)));
        }
        if (!s || !face || !Meridian.isRegions(s)) return new Set();
        return new Set(s.board.flat().filter(c => c.region === face && !c.rune && !c.crystal).map(c => cellKey(c.position)));
    });

    /** The selected element die can go anywhere because its Crux is held by the player. */
    readonly wild = computed(() => {
        const s = this.state();
        const face = this.selectedDie()?.face;
        return !!s && !!face && Meridian.isElement(face) && s.options.wildCrux && Meridian.cruxHolder(s, face) === s.turn;
    });

    /** Each Crux's dial and holder, for the views. */
    readonly cruxes = computed(() => {
        const s = this.state();
        if (!s) return [];
        return s.cruxes.map(c => ({ ...c, dial: s.cruxDials[c.element], holder: Meridian.cruxHolder(s, c.element) }));
    });

    /** The dials to draw (the hovered move's result while previewing), or null when Overflow feeds the Rift. */
    readonly dialsShown = computed(() => {
        const s = this.state();
        if (!s || s.options.overflowTo !== 'crux' || Meridian.isRegions(s)) return null;
        return (this.preview() ?? s).cruxDials;
    });

    heldCount(side: PlayerSide): number {
        const s = this.state();
        return s ? Meridian.heldCruxes(s, side).length : 0;
    }

    /** Regions: elements `side` has claimed on the Axis. */
    claimCount(side: PlayerSide): number {
        const s = this.state();
        return s ? Meridian.axisTally(s).claims[side] : 0;
    }

    /** End-of-game points so far, under points scoring. */
    score(side: PlayerSide): number | null {
        const s = this.state();
        return s && s.options.scoring === 'points' ? Meridian.scoreOf(s, side) : null;
    }

    readonly canOverride = computed(() => {
        const s = this.state();
        const die = this.selectedDie();
        if (!s || !die || !Meridian.isElement(die.face) || s.supply[s.turn] <= 0 || Meridian.isRegions(s)) return false;
        return s.board.flat().some(c => c.rune?.owner === s.turn && c.rune.state === 'active');
    });

    // ─── Board targets and preview ──────────────────────────────────────────

    readonly targets = computed(() => {
        const map = new Map<number, Target>();
        const s = this.state();
        const die = this.selectedDie();
        if (!s) return map;

        if (Meridian.isCrystals(s)) {
            // The square decides the action: empty squares Cast, Runes are targeted. Your
            // Crystals a Warp could take are open whether or not a die is chosen, since
            // a Warp spends both dice. With no die chosen, the empty squares both dice
            // could Build on are open too (with one chosen, an empty square Casts).
            if (!this.heldNow().length) return map;
            for (const a of this.legal()) {
                if (die && (a.type === 'place' || a.type === 'target') && a.dieId === die.id) map.set(cellKey(a.target), a);
                else if (a.type === 'transmute' || (!die && a.type === 'build')) map.set(cellKey(a.target), a);
            }
            return map;
        }
        if (!die) return map;
        const cells = s.board.flat().filter(c => c.crux === null);

        if (!Meridian.isElement(die.face)) {
            for (const a of this.legal()) if (a.type === 'aim' && a.dieId === die.id) map.set(cellKey(a.target), a);
        } else if (!this.overrideMode()) {
            for (const a of this.legal()) {
                if (a.type === 'place' && a.dieId === die.id && !a.override) map.set(cellKey(a.target), a);
            }
        } else if (!this.overrideFrom()) {
            for (const c of cells) {
                if (c.rune?.owner === s.turn && c.rune.state === 'active') map.set(cellKey(c.position), 'override-source');
            }
        } else {
            const override = this.overrideFrom()!;
            for (const c of cells) {
                const action: Meridian.Action = { type: 'place', dieId: die.id, target: c.position, override };
                if (Meridian.validateAction(s, action) === null) map.set(cellKey(c.position), action);
            }
        }
        return map;
    });

    readonly targetKeys = computed<ReadonlySet<number>>(() => new Set(this.targets().keys()));

    /**
     * v3.5: what each target square would do with the selected die: 'inscribe' or
     * 'resonate' on an empty square, a Rune's effect ('activate', 'detonate', 'forge',
     * 'strike', 'shatter'), or 'transmute' on your Crystal.
     */
    readonly targetKinds = computed<ReadonlyMap<number, string>>(() => {
        const kinds = new Map<number, string>();
        const s = this.state();
        const die = this.selectedDie();
        if (!s || !Meridian.isCrystals(s)) return kinds;
        for (const [key, action] of this.targets()) {
            if (action === 'override-source') continue;
            if (action.type === 'transmute') kinds.set(key, 'transmute');
            // v3.8: a pair Casts a Gem.
            else if (action.type === 'build') kinds.set(key, s.options.tiers ? 'resonate' : 'build');
            else if (!die) continue;
            else if (action.type === 'place') kinds.set(key, this.resonantKeys().has(key) ? 'resonate' : 'inscribe');
            else if (action.type === 'target') {
                const effect = Meridian.targetEffect(s, s.turn, die.face, s.board[action.target.row][action.target.col]);
                if (effect) kinds.set(key, effect);
            }
        }
        return kinds;
    });

    /** The move the hovered square (or, on the regions map, the hovered lane) would make, if it makes one. */
    readonly hoveredAction = computed<Meridian.Action | null>(() => {
        const move = this.hoveredMove();
        if (move && this.legal().some(a => JSON.stringify(a) === JSON.stringify(move))) return move;
        const lane = this.hoveredLane();
        const die = this.selectedDie();
        if (lane && die && !Meridian.isElement(die.face)) {
            return this.legal().find(a => a.type === 'push' && a.dieId === die.id && a.element === lane) ?? null;
        }
        const h = this.hovered();
        const target = h ? this.targets().get(cellKey(h)) : undefined;
        return target && target !== 'override-source' ? target : null;
    });

    /** The position after the hovered move, used to preview its effects. */
    readonly preview = computed(() => {
        const s = this.state();
        const action = this.hoveredAction();
        if (!s || !action) return null;
        try {
            return Meridian.applyAction(s, action);
        } catch {
            return null;
        }
    });

    readonly boardEffects = computed(() => this.preview()?.lastEffects ?? this.state()?.lastEffects ?? []);

    // ─── Rift, counts, log ──────────────────────────────────────────────────

    readonly riftSlots = computed(() => {
        const t = this.state()?.options.riftTarget ?? 6;
        return Array.from({ length: 2 * t + 1 }, (_, i) => i - t);
    });

    readonly previewRift = computed(() => {
        const p = this.preview();
        const s = this.state();
        return p && s && p.rift !== s.rift ? p.rift : null;
    });

    readonly counts = computed(() => {
        const s = this.state();
        return s ? Meridian.countRunes(s) : null;
    });

    /** The log, newest first: a projection of every event so far (undo truncates it with the history). */
    readonly log = computed(() => Meridian.logOf(this.history().flatMap(s => s.lastEvents)).reverse());

    readonly status = computed(() => {
        const s = this.state();
        if (!s) return '';
        if (s.phase === 'game-over') return 'Game over';
        const phase = s.phase === 'draft' ? 'Draft' : 'Cast';
        const next = this.nextLead();
        return `Cycle ${s.round} · ${Meridian.sideName(s.lead)} leads · ${phase}${next ? ` · next cycle: ${Meridian.sideName(next)}` : ''}`;
    });

    readonly prompt = computed(() => {
        const s = this.state();
        if (!s) return '';
        if (s.phase === 'game-over') return this.resultText();
        const who = this.setup().mode === 'bot' && !this.isBotTurn() ? 'You' : Meridian.sideName(s.turn);
        if (this.isBotTurn()) return `${Meridian.sideName(s.turn)} (bot) is thinking…`;
        if (s.phase === 'draft') return `${who}: draft a die from the pool.`;
        const die = this.selectedDie();
        if (Meridian.isCrystals(s) && s.options.tiers) return this.tiersPrompt(s, who, die);
        if (Meridian.isCrystals(s)) {
            const o = s.options;
            const warp = this.transmutes().length ? ' Or tap a marked Atom to Warp it (both dice).' : '';
            const push = this.push() ? ' Or Push the Force with your Wild.' : '';
            const hint = this.warpHint() ? ` (${this.warpHint()})` : '';
            const acts = o.forge || o.ladder ? 'Evolve or Attack' : 'Evolve, Burst or Attack';
            const pair = this.selectedPair();
            if (pair) {
                const fits = Meridian.pairOf(s, pair[0].face, pair[1].face)!;
                const name = fits === 'any' ? 'Wild' : Meridian.faceName(fits);
                const an = /^[AEIOU]/.test(name) ? 'an' : 'a';
                const square = fits === 'any' ? 'any empty square' : `a marked empty ${name} square`;
                const moves = [this.builds().length ? `tap ${square} to Build an Atom` : '', this.transmutes().length ? 'tap a marked Atom to Warp it' : ''].filter(Boolean);
                const what = moves.length
                    ? `${moves.join(', or ')}.`
                    : fits === 'any'
                      ? 'nothing to Build (an empty square, a Rune in supply) or Warp (an Atom of yours).'
                      : `nothing to Build (an empty ${name} square, a Rune in supply) or Warp (your Atom on ${an} ${name} square).`;
                return `${who}: ${name} pair: ${what} Tap a die to use it alone.`;
            }
            const pairable = this.heldNow().length === 2 && Meridian.pairOf(s, this.heldNow()[0].face, this.heldNow()[1].face);
            const choosePair = die && pairable ? ' Tap your other die to pair them.' : '';
            if (!die) {
                const build = this.builds().length ? ', or tap a marked empty square to Build an Atom (both dice)' : '';
                const warpToo = this.transmutes().length ? `${build ? ',' : ', or'} tap a marked Atom to Warp it` : '';
                return `${who}: choose a die${build}${warpToo}.${push}${hint}`;
            }
            if (die.face === 'wild') {
                const cast = o.wildAny ? 'Cast a Gem on any empty square' : 'Cast a Rune on any empty square';
                const orPush = this.push() ? `, or Push the Force ${o.wildPush} toward you` : '';
                return `${who}: Wild: ${cast}, or ${acts} any piece${orPush}.${choosePair}${warp}`;
            }
            const name = Meridian.faceName(die.face);
            const article = /^[AEIOU]/.test(name) ? 'an' : 'a';
            return `${who}: ${name}: Cast a Gem on ${article} ${name} square (a Rune elsewhere), or ${acts} a piece on ${name}.${choosePair}${warp}${push}`;
        }
        if (!die) return `${who}: choose one of your dice${this.rally() ? ', or Rally' : ''}.`;
        if (Meridian.isRegions(s)) {
            if (!Meridian.isElement(die.face)) {
                const toward = Meridian.sideName(die.face as PlayerSide);
                return die.face === s.turn
                    ? `${who}: move a lane one step toward ${toward}. Pick an element on the Axis.`
                    : `${who}: this die moves a lane toward ${toward}. Pick the lane where it hurts least.`;
            }
            if (this.targets().size === 0) return `${who}: no empty square left. Use your other die.`;
            const name = Meridian.faceName(die.face);
            const article = /^[AEIOU]/.test(name) ? 'an' : 'a';
            return `${who}: cast anywhere. On ${article} ${name} square it resonates: a Gem, which can break Runes.`;
        }
        const push = this.push() ? ', or Push the Rift' : '';
        if (this.targets().size === 0 && !this.overrideMode()) {
            if (this.push()) return `${who}: nothing to Aim at. Push the Rift, or use your other die.`;
            return `${who}: that die has no legal use right now. Use your other die${this.canOverride() ? ' or Override' : ''}.`;
        }
        if (!Meridian.isElement(die.face)) {
            if (die.face !== s.turn) return `${who}: Aim: pick a ${Meridian.sideName(die.face as PlayerSide)} piece to strike${push}.`;
            const which = s.options.overflowTo === 'crux' ? 'Runes' : 'pieces';
            return `${who}: Aim: pick one of your ${which} to charge${push}.`;
        }
        if (this.overrideMode()) {
            return this.overrideFrom()
                ? `${who}: Override: cast on any empty square.`
                : `${who}: Override: pick one of your Gems to drop to a Rune.`;
        }
        if (this.wild()) return `${who}: you hold the ${Meridian.faceName(die.face)} Crux, so cast anywhere.`;
        return `${who}: cast in the ${Meridian.faceName(die.face)} row or column.`;
    });

    /**
     * v3.8's prompt: one die Casts a Rune, Evolves your piece or Attacks
     * theirs (on its element's squares; a Wild anywhere); a pair Casts a Gem.
     */
    private tiersPrompt(s: Meridian.State, who: string, die: Meridian.Die | null): string {
        const pair = this.selectedPair();
        if (pair) {
            const fits = Meridian.pairOf(s, pair[0].face, pair[1].face)!;
            const name = fits === 'any' ? 'Wild' : Meridian.faceName(fits);
            const where = fits === 'any' || !s.options.castOnElement ? 'an empty square' : `an empty ${name} square`;
            const what = this.builds().length ? `tap ${where} to Cast a Gem.` : `no ${where.replace(/^an /, '')} or Rune left for a Gem.`;
            return `${who}: ${name} pair: ${what} Tap a die to use it alone.`;
        }
        const held = this.heldNow();
        const pairable = held.length === 2 && !!Meridian.pairOf(s, held[0].face, held[1].face);
        if (!die) {
            const gem = this.builds().length ? ' One die Casts a Rune; tap a marked square to Cast a Gem with both.' : '';
            const hint = this.warpHint() ? ` ${this.warpHint()}` : '';
            return `${who}: choose a die.${gem}${hint}`;
        }
        const choosePair = pairable ? ' Tap your other die to Cast a Gem with the pair.' : '';
        if (die.face === 'wild') return `${who}: Wild: Cast a Rune, Evolve yours or Attack theirs, anywhere.${choosePair}`;
        const name = Meridian.faceName(die.face);
        if (!s.options.castOnElement) return `${who}: ${name}: Cast a Rune on any empty square, or Evolve yours or Attack theirs on ${name}.${choosePair}`;
        return `${who}: ${name}: Cast a Rune, Evolve yours or Attack theirs, on ${name} squares.${choosePair}`;
    }

    readonly showVictory = computed(
        () => this.state()?.phase === 'game-over' && !this.victoryDismissed() && !this.busy()
    );

    resultText(): string {
        const s = this.state();
        if (!s?.winner) return '';
        if (s.winner === 'draw') return 'The game is a draw.';
        return `${Meridian.sideName(s.winner)} wins by ${WIN_REASON[s.winReason!]}.`;
    }

    /** The final tally line for the result dialog. */
    resultDetail(): string {
        const s = this.state();
        if (!s) return '';
        const c = Meridian.countRunes(s);
        if (Meridian.isCrystals(s)) {
            const crystals = Meridian.crystalCount(s);
            return `Atoms: Light ${crystals.light}, Dark ${crystals.dark} · Force ${Meridian.laneText(s.rift)} · Lost: Light ${s.lost.light}, Dark ${s.lost.dark}`;
        }
        if (Meridian.isRegions(s)) {
            const { claims, leaning } = Meridian.axisTally(s);
            return `Claimed: Light ${claims.light}, Dark ${claims.dark} · Lanes leaning: Light ${leaning.light}, Dark ${leaning.dark} · Gems: Light ${c.light.active}, Dark ${c.dark.active}`;
        }
        const cruxes = `Cruxes: Light ${this.heldCount('light')}, Dark ${this.heldCount('dark')}`;
        if (s.options.scoring === 'points') {
            return `Score: Light ${this.score('light')}, Dark ${this.score('dark')} · ${cruxes} · Force ${s.rift}`;
        }
        return `Gems: Light ${c.light.active}, Dark ${c.dark.active} · ${cruxes} · Force ${s.rift}`;
    }

    // ─── Bot ────────────────────────────────────────────────────────────────

    private readonly botLoop = effect(onCleanup => {
        const s = this.state();
        if (!s || !this.isBotTurn() || this.busy()) return;
        const timer = setTimeout(() => {
            if (this.state() === s && !this.busy()) this.commit(Meridian.chooseBotAction(s));
        }, this.botDelayMs);
        onCleanup(() => clearTimeout(timer));
    });

    // ─── Interaction ────────────────────────────────────────────────────────

    onPoolDie(die: Meridian.Die): void {
        if (this.canAct() && this.state()?.phase === 'draft') this.commit({ type: 'draft', dieId: die.id });
    }

    /**
     * Choosing dice: the die you tap is the one you get. Tapped while your
     * other die is chosen, it joins it as a pair when the two match (two of an
     * element, an element and a Wild, or two Wilds; v3.5+), and otherwise takes
     * its place. Tapping a die of a chosen pair chooses that die alone; tapping
     * the chosen die alone puts it down.
     */
    onHandDie(die: Meridian.Die): void {
        const s = this.state();
        if (!s || !this.heldNow().some(d => d.id === die.id)) return;
        const pair = this.selectedPair();
        const current = this.selectedDie();
        if (pair) {
            this.pairChosen.set(false);
            this.chosenDieId.set(die.id);
        } else if (current && current.id !== die.id && Meridian.isCrystals(s) && Meridian.pairOf(s, current.face, die.face)) {
            this.pairChosen.set(true);
        } else {
            this.chosenDieId.set(current?.id === die.id && this.heldNow().length > 1 ? null : die.id);
        }
        this.overrideMode.set(false);
        this.overrideFrom.set(null);
    }

    isHandDieClickable(die: Meridian.Die): boolean {
        return this.heldNow().some(d => d.id === die.id);
    }

    isPoolDieClickable(die: Meridian.Die): boolean {
        return this.canAct() && this.state()?.phase === 'draft' && die.owner === null;
    }

    onCell(pos: Position): void {
        const target = this.targets().get(cellKey(pos));
        if (!target) return;
        if (target === 'override-source') this.overrideFrom.set(pos);
        else this.commit(target);
    }

    toggleOverride(): void {
        this.overrideMode.update(on => !on);
        this.overrideFrom.set(null);
    }

    onRally(): void {
        const action = this.rally();
        if (action) this.commit(action);
    }

    onPush(): void {
        const action = this.push();
        if (action) this.commit(action);
    }

    /** Regions: push `element`'s lane with the selected Light/Dark die. */
    onLane(element: Meridian.Element): void {
        const action = this.lanes().find(l => l.element === element)?.action;
        if (action && this.canAct()) this.commit(action);
    }

    undo(): void {
        const h = this.history();
        if (h.length <= 1) return;
        let i = h.length - 2;
        const { mode, humanSide } = this.setup();
        if (mode === 'bot') while (i > 0 && h[i].turn !== humanSide) i--;
        this.history.set(h.slice(0, i + 1));
        this.actions.update(list => list.slice(0, i));
        this.victoryDismissed.set(false);
        this.clearSelection();
        this.emit({ kind: 'undo', to: h[i] });
    }

    // ─── Setup ──────────────────────────────────────────────────────────────

    setMode(mode: Mode): void {
        this.setup.update(s => ({ ...s, mode }));
    }

    setHumanSide(humanSide: PlayerSide): void {
        this.setup.update(s => ({ ...s, humanSide }));
    }

    setOption<K extends keyof Meridian.Options>(key: K, value: Meridian.Options[K]): void {
        this.setup.update(s => ({ ...s, options: { ...s.options, [key]: value } }));
    }

    stepOption(
        key:
            | 'riftTarget'
            | 'supply'
            | 'cruxDial'
            | 'laneLength'
            | 'claimsToWin'
            | 'shatterRift'
            | 'directShatterRift'
            | 'wildPush'
            | 'crystalRift'
            | 'crystalRiftCap'
            | 'strikeRift'
            | 'transmuteRift'
            | 'passForce'
            | 'roundCap',
        delta: number,
        min: number,
        max: number
    ): void {
        const value = Math.min(max, Math.max(min, this.setup().options[key] + delta));
        this.setOption(key, value);
    }

    /** Loads a named rule set, keeping the layout and draft order already chosen. */
    applyPreset(name: PresetName): void {
        const { layout, draftOrder } = this.setup().options;
        this.setup.update(s => ({ ...s, options: { ...Meridian.PRESETS[name], layout, draftOrder } }));
    }

    /** The rule set the current options match, ignoring layout and draft order. */
    readonly preset = computed<PresetName | 'custom'>(() => {
        const key = rulesKey(this.setup().options);
        const names = Object.keys(Meridian.PRESETS) as PresetName[];
        return names.find(name => rulesKey(Meridian.PRESETS[name]) === key) ?? 'custom';
    });

    start(): void {
        const seed = Math.floor(Math.random() * 2 ** 31);
        const { options, mode, humanSide } = this.setup();
        const first = Meridian.createGame(seed, options);
        const playedAt = new Date().toISOString();
        this.game = { id: `${playedAt}-${seed}`, playedAt, rules: this.activeRules(), options, seed, mode, humanSide: mode === 'bot' ? humanSide : null };
        this.seed.set(seed);
        this.history.set([first]);
        this.actions.set([]);
        this.setupOpen.set(false);
        this.victoryDismissed.set(false);
        this.clearSelection();
        this.emit({ kind: 'start', to: first, events: first.lastEvents });
    }

    // ─── Rule sets and playtests ────────────────────────────────────────────

    /** Saves the current options under `name` (replacing a set of that name). */
    saveRuleSet(name: string): void {
        const trimmed = name.trim();
        if (!trimmed) return;
        const set: RuleSet = { name: trimmed, options: { ...this.setup().options }, savedAt: new Date().toISOString() };
        this.ruleSets.update(list => [...list.filter(r => r.name !== trimmed), set]);
        writeJson(STORAGE.ruleSets, this.ruleSets());
    }

    /** Loads a saved rule set exactly (layout and draft order included). */
    loadRuleSet(set: RuleSet): void {
        this.setup.update(s => ({ ...s, options: withDefaults(set.options) }));
    }

    deleteRuleSet(name: string): void {
        this.ruleSets.update(list => list.filter(r => r.name !== name));
        writeJson(STORAGE.ruleSets, this.ruleSets());
    }

    /** Sets the note on a recorded game. */
    setNote(id: string, note: string): void {
        this.playtests.update(list => list.map(r => (r.id === id ? { ...r, note } : r)));
        writeJson(STORAGE.playtests, this.playtests());
    }

    deletePlaytest(id: string): void {
        this.playtests.update(list => list.filter(r => r.id !== id));
        writeJson(STORAGE.playtests, this.playtests());
    }

    clearPlaytests(): void {
        this.playtests.set([]);
        writeJson(STORAGE.playtests, []);
    }

    exportPlaytests(format: 'csv' | 'json'): void {
        const stamp = new Date().toISOString().slice(0, 10);
        if (format === 'csv') downloadText(`axis-playtests-${stamp}.csv`, playtestsCsv(this.playtests()), 'text/csv');
        else downloadText(`axis-playtests-${stamp}.json`, JSON.stringify(this.playtests(), null, 2), 'application/json');
    }

    /**
     * Rebuilds a recorded game from its seed and actions and shows its final
     * position; Undo then steps back through it.
     */
    openPlaytest(record: PlaytestRecord): void {
        let s = Meridian.createGame(record.seed, record.options);
        const states = [s];
        try {
            for (const action of record.actions) {
                s = Meridian.applyAction(s, action);
                states.push(s);
            }
        } catch (e) {
            console.error('This game no longer replays under the current engine.', e);
        }
        const { id, playedAt, rules, options, seed, mode, humanSide } = record;
        this.game = { id, playedAt, rules, options, seed, mode, humanSide };
        this.seed.set(record.seed);
        this.history.set(states);
        this.actions.set(record.actions.slice(0, states.length - 1));
        this.playtestsOpen.set(false);
        this.setupOpen.set(false);
        this.victoryDismissed.set(false);
        this.clearSelection();
        this.emit({ kind: 'start', to: s, events: [] });
    }

    private record(s: Meridian.State): void {
        const game = this.game;
        if (!game) return;
        const events = this.history().flatMap(state => state.lastEvents);
        const ended = [...s.lastEvents].reverse().find(e => e.type === 'Game Ended');
        const previous = this.playtests().find(r => r.id === game.id);
        const record: PlaytestRecord = {
            ...game,
            finishedAt: new Date().toISOString(),
            winner: s.winner ?? 'draw',
            reason: s.winReason ?? 'crystals',
            ending: (ended?.type === 'Game Ended' ? ended.payload.ending : undefined) ?? null,
            rounds: s.round,
            firstLead: this.history()[0]?.lead ?? 'light',
            crystals: Meridian.crystalCount(s),
            rift: s.rift,
            lost: { ...s.lost },
            supply: { ...s.supply },
            counts: countEvents(events),
            actions: this.actions(),
            note: previous?.note ?? '',
        };
        this.playtests.update(list => keepRecent([...list.filter(r => r.id !== game.id), record]));
        writeJson(STORAGE.playtests, this.playtests());
    }

    // ─── Views ──────────────────────────────────────────────────────────────

    /** Calls `listener` synchronously after every move, new game and undo. Returns an unsubscribe. */
    onChange(listener: (change: MeridianChange) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private commit(action: Meridian.Action): void {
        const s = this.state();
        if (!s) return;
        let next: Meridian.State;
        try {
            next = Meridian.applyAction(s, action);
        } catch (e) {
            console.error('Illegal Meridian action', action, e);
            this.clearSelection();
            return;
        }
        this.history.update(h => [...h, next]);
        this.actions.update(list => [...list, action]);
        this.clearSelection();
        this.emit({ kind: 'action', from: s, to: next, action, events: next.lastEvents });
    }

    private emit(change: MeridianChange): void {
        for (const listener of this.listeners) listener(change);
    }

    private clearSelection(): void {
        this.chosenDieId.set(null);
        this.pairChosen.set(false);
        this.overrideMode.set(false);
        this.overrideFrom.set(null);
        this.hovered.set(null);
        this.hoveredLane.set(null);
        this.hoveredMove.set(null);
        this.tapArmed.set(null);
    }
}
