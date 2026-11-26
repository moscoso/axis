import { computed, effect, Injectable, signal } from '@angular/core';
import { Meridian, PlayerSide, Position } from 'axis-models';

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
    'rift-break': 'Rift Break',
    'crux-lock': 'Crux Lock',
    dominion: 'Dominion',
    attrition: 'Attrition',
    crystals: 'Crystals',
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

    readonly setup = signal<Setup>({ mode: 'bot', humanSide: 'light', options: { ...Meridian.DEFAULT_OPTIONS } });
    readonly setupOpen = signal(true);
    readonly rulesOpen = signal(false);
    readonly victoryDismissed = signal(false);
    readonly seed = signal(0);

    /** Every state so far; the last one is the current position. */
    readonly history = signal<Meridian.State[]>([]);
    readonly state = computed<Meridian.State | null>(() => this.history().at(-1) ?? null);

    readonly chosenDieId = signal<number | null>(null);
    readonly overrideMode = signal(false);
    readonly overrideFrom = signal<Position | null>(null);
    readonly hovered = signal<Position | null>(null);
    /** Regions: the Axis lane under the pointer, previewed like a hovered square. */
    readonly hoveredLane = signal<Meridian.Element | null>(null);
    /** A move pointed at outside the board (Rally, Push the Rift), previewed like a hovered square. */
    readonly hoveredMove = signal<Meridian.Action | null>(null);

    /** True while a view is still animating the latest change. */
    readonly busy = signal(false);
    /** How long the bot waits before moving, once nothing is animating. */
    botDelayMs = BOT_DELAY_MS;

    private readonly listeners = new Set<(change: MeridianChange) => void>();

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

    /** The chosen die, or the only die left in hand. */
    readonly selectedDie = computed<Meridian.Die | null>(() => {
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

    /** Pushing the Rift with the selected Light/Dark die, when the rules allow it (lines map). */
    readonly push = computed(() => {
        const die = this.selectedDie();
        if (!die || this.regions()) return null;
        return this.legal().find(a => a.type === 'push' && a.dieId === die.id) ?? null;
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
        if (!s || !die) return map;
        const cells = s.board.flat().filter(c => c.crux === null);

        if (Meridian.isCrystals(s)) {
            // The square decides the action: empty squares Inscribe, Runes are targeted, your Crystals Transmute (both dice).
            for (const a of this.legal()) {
                if ((a.type === 'place' || a.type === 'target') && a.dieId === die.id) map.set(cellKey(a.target), a);
                else if (a.type === 'transmute') map.set(cellKey(a.target), a);
            }
            return map;
        }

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
     * 'resonate' on an empty square, a Rune's effect ('activate', 'detonate',
     * 'strike', 'shatter'), or 'transmute' on your Crystal.
     */
    readonly targetKinds = computed<ReadonlyMap<number, string>>(() => {
        const kinds = new Map<number, string>();
        const s = this.state();
        const die = this.selectedDie();
        if (!s || !die || !Meridian.isCrystals(s)) return kinds;
        for (const [key, action] of this.targets()) {
            if (action === 'override-source') continue;
            if (action.type === 'transmute') kinds.set(key, 'transmute');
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
        const phase = s.phase === 'draft' ? 'Draft' : 'Inscribe';
        const next = this.nextLead();
        return `Round ${s.round} · ${Meridian.sideName(s.lead)} leads · ${phase}${next ? ` · next round: ${Meridian.sideName(next)}` : ''}`;
    });

    readonly prompt = computed(() => {
        const s = this.state();
        if (!s) return '';
        if (s.phase === 'game-over') return this.resultText();
        const who = this.setup().mode === 'bot' && !this.isBotTurn() ? 'You' : Meridian.sideName(s.turn);
        if (this.isBotTurn()) return `${Meridian.sideName(s.turn)} (bot) is thinking…`;
        if (s.phase === 'draft') return `${who}: draft a die from the pool.`;
        const die = this.selectedDie();
        if (!die) return `${who}: choose one of your dice${this.rally() ? ', or Rally' : ''}.`;
        if (Meridian.isCrystals(s)) {
            const pair = this.transmutes().length ? ' Or tap one of your Crystals to Transmute it with both dice.' : '';
            if (die.face === 'wild') {
                return `${who}: Wild. Place on any empty square (it enters Exhausted, no pulse), or use it on any Rune.${pair}`;
            }
            const name = Meridian.faceName(die.face);
            const article = /^[AEIOU]/.test(name) ? 'an' : 'a';
            return `${who}: place on ${article} ${name} square to resonate (Charged, and it pulses), anywhere else Exhausted; or use it on a Rune on ${article} ${name} square.${pair}`;
        }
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
            return `${who}: place anywhere. On ${article} ${name} square it resonates: enters Active and can shatter.`;
        }
        const push = this.push() ? ', or push the Rift' : '';
        if (this.targets().size === 0 && !this.overrideMode()) {
            if (this.push()) return `${who}: no Rune to Aim at. Push the Rift, or use your other die.`;
            return `${who}: that die has no legal use right now. Use your other die${this.canOverride() ? ' or Override' : ''}.`;
        }
        if (!Meridian.isElement(die.face)) {
            if (die.face !== s.turn) return `${who}: Aim — pick a ${Meridian.sideName(die.face as PlayerSide)} Rune to drain${push}.`;
            const which = s.options.overflowTo === 'crux' ? 'Exhausted Runes' : 'Runes';
            return `${who}: Aim — pick one of your ${which} to charge${push}.`;
        }
        if (this.overrideMode()) {
            return this.overrideFrom()
                ? `${who}: Override — place on any empty square.`
                : `${who}: Override — pick one of your Active Runes to exhaust.`;
        }
        if (this.wild()) return `${who}: you hold the ${Meridian.faceName(die.face)} Crux, so place anywhere.`;
        return `${who}: place in the ${Meridian.faceName(die.face)} row or column.`;
    });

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
            return `Crystals: Light ${crystals.light}, Dark ${crystals.dark} · Rift ${Meridian.laneText(s.rift)} · Runes lost: Light ${s.lost.light}, Dark ${s.lost.dark}`;
        }
        if (Meridian.isRegions(s)) {
            const { claims, leaning } = Meridian.axisTally(s);
            return `Claimed: Light ${claims.light}, Dark ${claims.dark} · Lanes leaning: Light ${leaning.light}, Dark ${leaning.dark} · Active Runes: Light ${c.light.active}, Dark ${c.dark.active}`;
        }
        const cruxes = `Cruxes: Light ${this.heldCount('light')}, Dark ${this.heldCount('dark')}`;
        if (s.options.scoring === 'points') {
            return `Score: Light ${this.score('light')}, Dark ${this.score('dark')} · ${cruxes} · Rift ${s.rift}`;
        }
        return `Active Runes: Light ${c.light.active}, Dark ${c.dark.active} · ${cruxes} · Rift ${s.rift}`;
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

    onHandDie(die: Meridian.Die): void {
        if (!this.heldNow().some(d => d.id === die.id)) return;
        this.chosenDieId.set(this.selectedDie()?.id === die.id && this.heldNow().length > 1 ? null : die.id);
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
        key: 'riftTarget' | 'supply' | 'cruxDial' | 'laneLength' | 'claimsToWin' | 'shatterRift' | 'transmuteRift' | 'roundCap',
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
        const first = Meridian.createGame(seed, this.setup().options);
        this.seed.set(seed);
        this.history.set([first]);
        this.setupOpen.set(false);
        this.victoryDismissed.set(false);
        this.clearSelection();
        this.emit({ kind: 'start', to: first, events: first.lastEvents });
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
        this.clearSelection();
        this.emit({ kind: 'action', from: s, to: next, action, events: next.lastEvents });
    }

    private emit(change: MeridianChange): void {
        for (const listener of this.listeners) listener(change);
    }

    private clearSelection(): void {
        this.chosenDieId.set(null);
        this.overrideMode.set(false);
        this.overrideFrom.set(null);
        this.hovered.set(null);
        this.hoveredLane.set(null);
        this.hoveredMove.set(null);
    }
}
