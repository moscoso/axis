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

/** What clicking a highlighted square does. */
export type Target = Meridian.Action;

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
    crystals: 'Atoms',
    alignment: 'Atommate',
};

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
 * Game flow for a local Meridian game: setup, history and undo, the bot loop,
 * die selection, targets and the hover preview. Provide one per page.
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
    /** Both dice in hand chosen together as a pair, for a Gem or a Warp. */
    readonly pairChosen = signal(false);
    readonly hovered = signal<Position | null>(null);
    /** A move pointed at outside the board (a Warp's button), previewed like a hovered square. */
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
        if (!target) {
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
     * Both dice in hand, when they were chosen together as a pair (two of an
     * element, an element and a Wild, or two Wilds). While a pair is chosen no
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
        return face && Meridian.isElement(face) ? face : null;
    });

    /** Atoms each side owns (the hovered move's result while previewing). */
    readonly crystalCounts = computed(() => {
        const s = this.preview() ?? this.state();
        return s ? Meridian.crystalCount(s) : { light: 0, dark: 0 };
    });

    /** Who would lead the next cycle if it started now (the Force decides). */
    readonly nextLead = computed<PlayerSide | null>(() => {
        const s = this.state();
        return s && s.phase !== 'game-over' ? Meridian.nextLead(s) : null;
    });

    /** The Warps both dice in hand could make now, one per eligible Atom. */
    readonly transmutes = computed(() => this.legal().filter(a => a.type === 'transmute'));

    /** The Gems both dice in hand could Cast, one per empty square their pair fits. */
    readonly builds = computed(() => this.legal().filter(a => a.type === 'build'));

    /** Why two dice in hand can't Cast a Gem: they don't pair. Null otherwise. */
    readonly pairHint = computed(() => {
        const s = this.state();
        const held = this.heldNow();
        if (!s || held.length !== 2 || this.builds().length || this.transmutes().length) return null;
        const open = s.supply[s.turn] > 0 && s.board.flat().some(c => !c.rune && !c.crystal);
        return open && !Meridian.pairOf(s, held[0].face, held[1].face) ? 'A Gem needs a pair: two of an element, or one with a Wild.' : null;
    });

    // ─── Board targets and preview ──────────────────────────────────────────

    readonly targets = computed(() => {
        const map = new Map<number, Target>();
        const s = this.state();
        const die = this.selectedDie();
        if (!s) return map;

        // The square decides the action: empty squares Cast, pieces are Evolved or
        // Attacked. Your Atoms a Warp could take are open whether or not a die is
        // chosen, since a Warp spends both dice. With no die chosen, the empty
        // squares both dice could Cast a Gem on are open too (with one chosen, an
        // empty square Casts a Rune).
        if (!this.heldNow().length) return map;
        for (const a of this.legal()) {
            if (die && (a.type === 'place' || a.type === 'target') && a.dieId === die.id) map.set(cellKey(a.target), a);
            else if (a.type === 'transmute' || (!die && a.type === 'build')) map.set(cellKey(a.target), a);
        }
        return map;
    });

    readonly targetKeys = computed<ReadonlySet<number>>(() => new Set(this.targets().keys()));

    /**
     * What each target square would do: 'inscribe' (a Rune) or 'resonate' (a
     * Gem, both dice) on an empty square, a piece's effect ('activate', 'forge',
     * 'strike', 'shatter', 'crack'), or 'transmute' on your Atom.
     */
    readonly targetKinds = computed<ReadonlyMap<number, string>>(() => {
        const kinds = new Map<number, string>();
        const s = this.state();
        const die = this.selectedDie();
        if (!s) return kinds;
        for (const [key, action] of this.targets()) {
            if (action.type === 'transmute') kinds.set(key, 'transmute');
            else if (action.type === 'build') kinds.set(key, 'resonate');
            else if (!die) continue;
            else if (action.type === 'place') kinds.set(key, 'inscribe');
            else if (action.type === 'target') {
                const effect = Meridian.targetEffect(s, s.turn, die.face, s.board[action.target.row][action.target.col]);
                if (effect) kinds.set(key, effect);
            }
        }
        return kinds;
    });

    /** The move the hovered square (or button) would make, if it makes one. */
    readonly hoveredAction = computed<Meridian.Action | null>(() => {
        const move = this.hoveredMove();
        if (move && this.legal().some(a => JSON.stringify(a) === JSON.stringify(move))) return move;
        const h = this.hovered();
        return (h ? this.targets().get(cellKey(h)) : undefined) ?? null;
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

    // ─── Force, counts, log ─────────────────────────────────────────────────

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
        return this.diePrompt(s, who, this.selectedDie());
    });

    /**
     * The prompt for the act phase: one die Casts a Rune, Evolves your piece or Attacks
     * theirs (on its element's squares; a Wild anywhere); a pair Casts a Gem.
     */
    private diePrompt(s: Meridian.State, who: string, die: Meridian.Die | null): string {
        const pair = this.selectedPair();
        if (pair) {
            const fits = Meridian.pairOf(s, pair[0].face, pair[1].face)!;
            const name = fits === 'any' ? 'Wild' : Meridian.faceName(fits);
            const where = fits === 'any' || !s.options.castOnElement ? 'an empty square' : `an empty ${name} square`;
            const moves = [this.builds().length ? `tap ${where} to Cast a Gem` : '', this.transmutes().length ? 'tap a marked Atom to Warp it' : ''].filter(Boolean);
            const what = moves.length ? `${moves.join(', or ')}.` : `no ${where.replace(/^an /, '')} or Rune left for a Gem.`;
            return `${who}: ${name} pair: ${what} Tap a die to use it alone.`;
        }
        const held = this.heldNow();
        const pairable = held.length === 2 && !!Meridian.pairOf(s, held[0].face, held[1].face);
        if (!die) {
            const gem = this.builds().length ? ' One die Casts a Rune; tap a marked square to Cast a Gem with both.' : '';
            const warp = this.transmutes().length ? ' Or tap a marked Atom to Warp it (both dice).' : '';
            const hint = this.pairHint() ? ` ${this.pairHint()}` : '';
            return `${who}: choose a die.${gem}${warp}${hint}`;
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
        const crystals = Meridian.crystalCount(s);
        return `Atoms: Light ${crystals.light}, Dark ${crystals.dark} · Force ${Meridian.laneText(s.rift)} · Lost: Light ${s.lost.light}, Dark ${s.lost.dark}`;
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
     * element, an element and a Wild, or two Wilds), and otherwise takes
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
        } else if (current && current.id !== die.id && Meridian.pairOf(s, current.face, die.face)) {
            this.pairChosen.set(true);
        } else {
            this.chosenDieId.set(current?.id === die.id && this.heldNow().length > 1 ? null : die.id);
        }
    }

    isHandDieClickable(die: Meridian.Die): boolean {
        return this.heldNow().some(d => d.id === die.id);
    }

    isPoolDieClickable(die: Meridian.Die): boolean {
        return this.canAct() && this.state()?.phase === 'draft' && die.owner === null;
    }

    onCell(pos: Position): void {
        const target = this.targets().get(cellKey(pos));
        if (target) this.commit(target);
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
        key: 'riftTarget' | 'supply' | 'strikeRift' | 'transmuteRift' | 'passForce' | 'roundCap',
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
        // Old records may carry options from earlier drafts: bring them up to date first.
        let s = Meridian.createGame(record.seed, withDefaults(record.options));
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
        this.hovered.set(null);
        this.hoveredMove.set(null);
        this.tapArmed.set(null);
    }
}
