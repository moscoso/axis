import { computed, effect, Injectable, signal, untracked } from '@angular/core';
import { Axis, PlayerSide, Position } from 'axis-models';
import { cellKey, compareMoves, diceText, distinctMoves, faceKey, fitsDice, Move, MOVE_KINDS, MOVE_UI, moveId, MoveKind, moveSquare, moveTitle, pullForce, pullOfMove, toMove } from './moves';
import { countEvents, PlaytestRecord, RuleSet, STORAGE, withDefaults } from './playtests';
import { NumberOption } from './rule-options';
import { PlaytestRecords } from './playtest-records';
import { readJson, writeJson } from './storage';
import { OnlineClient, ServerEvent } from './online';

/** Against the bot, pass and play on one screen, or online at a table on the game server. */
export type Mode = 'bot' | 'local' | 'online';

export interface Setup {
    mode: Mode;
    /** The human's side when playing the bot; online, the side they ask the table for. */
    humanSide: PlayerSide;
    options: Axis.Options;
    /** The rules draft the options were chosen under: under an earlier one, the setup starts again from this draft's. */
    draft?: string;
}

/** What clicking a highlighted square does. */
export type Target = Axis.Action;

/** How a square, a die or the Force track was tapped: a mouse click, or a finger (a pen, a key). */
export type TapBy = 'mouse' | 'touch';

/** Whether a mouse made the click `e` (its move is made at once), or a finger, a pen or a key. */
export const tapBy = (e: Event): TapBy => ((e as PointerEvent).pointerType === 'mouse' ? 'mouse' : 'touch');

/** Where the click setting is remembered. */
const CONFIRM_CLICKS_KEY = 'axis.confirm-clicks';

/**
 * How the position changed, for views that animate. `action` carries the
 * engine's events in resolution order; `start` is a new game (its events are
 * the opening roll); `undo` jumps back with nothing to play. Online, the
 * server's events arrive as `action` changes without the action itself.
 */
export type GameChange =
    | { kind: 'action'; from: Axis.State; to: Axis.State; action?: Axis.Action; events: Axis.GameEvent[] }
    | { kind: 'start'; to: Axis.State; events: Axis.GameEvent[] }
    | { kind: 'undo'; to: Axis.State };

export { cellKey } from './moves';

export type PresetName = keyof typeof Axis.PRESETS;
export type VariantName = Axis.VariantName;

/** Options compared as rules, whatever order their keys are in. */
const rulesKey = (o: Axis.Options): string => JSON.stringify(Object.entries(Axis.normalizeOptions(o)).sort(([a], [b]) => a.localeCompare(b)));

const WIN_REASON: Record<Axis.WinReason, string> = {
    forcebreak: 'Forcebreak',
    atoms: 'Atoms',
    atommate: 'Atommate',
};

const BOT_DELAY_MS = 700;


/** The setup remembered from the last visit, or the defaults (options it doesn't name take theirs). */
function storedSetup(): Setup {
    const saved = readJson<Partial<Setup> | null>(STORAGE.setup, null);
    return {
        mode: saved?.mode === 'local' || saved?.mode === 'online' ? saved.mode : 'bot',
        humanSide: saved?.humanSide === 'dark' ? 'dark' : 'light',
        options: withDefaults(saved?.draft === Axis.CURRENT_DRAFT ? saved.options : undefined),
        draft: Axis.CURRENT_DRAFT,
    };
}

/**
 * Game flow for an AXIS game: setup, history and undo, the bot loop,
 * choosing a move (by name, dice or square), its preview and its confirmation.
 * Provide one per page.
 *
 * The engine stays the only authority: every local move goes through
 * `Axis.applyAction`. Online, moves go to the game server, and its
 * events, folded with `Axis.evolve`, build the same history. A view that animates sets `busy` while it plays a
 * change; that blocks human input and holds the bot until it clears.
 */
@Injectable()
export class GameController {
    readonly sideName = Axis.sideName;
    readonly sides: PlayerSide[] = ['light', 'dark'];

    /** The last setup is remembered across visits (options added since then take their defaults). */
    readonly setup = signal<Setup>(storedSetup());
    readonly setupOpen = signal(true);
    readonly rulesOpen = signal(false);
    readonly victoryDismissed = signal(false);
    readonly seed = signal(0);

    /** Every state so far; the last one is the current position. */
    readonly history = signal<Axis.State[]>([]);
    /** The action that led to each state after the first (`actions[i]` turns `history[i]` into `history[i + 1]`). */
    private readonly actions = signal<Axis.Action[]>([]);
    /** The current game, as it will be recorded when it ends. */
    private game: Pick<PlaytestRecord, 'id' | 'playedAt' | 'rules' | 'options' | 'seed' | 'mode' | 'humanSide'> | null = null;

    // ─── Playtests ──────────────────────────────────────────────────────────

    /** Finished games and saved rule sets, kept in this browser. */
    readonly records = new PlaytestRecords();
    /** The current game's record, once it has ended (for its note). */
    readonly currentRecord = computed(() => {
        const s = this.state();
        return s?.phase === 'game-over' ? this.records.find(this.game?.id) : null;
    });

    /**
     * The name the current setup's rules go by: a saved rule set with exactly
     * these options, else the draft or a variant they match,
     * else 'custom'.
     */
    readonly activeRules = computed(() => this.activeRuleSet()?.name ?? this.preset());

    /** The saved rule set whose options are exactly the current ones, if any. */
    readonly activeRuleSet = computed(() => {
        const json = JSON.stringify(this.setup().options);
        return this.records.ruleSets().find(r => JSON.stringify(r.options) === json) ?? null;
    });

    private readonly persistSetup = effect(() => writeJson(STORAGE.setup, this.setup()));

    /** Records the game when it ends (again, replacing the record, if it ends again after an undo). */
    private readonly recorder = effect(() => {
        const s = this.state();
        if (!s || s.phase !== 'game-over') return;
        untracked(() => this.record(s));
    });
    readonly state = computed<Axis.State | null>(() => this.history().at(-1) ?? null);

    /** The dice chosen to act with, by id: none, one die, or both (a pair). Each tap on a die toggles it. */
    readonly chosenDice = signal<number[]>([]);
    /** The move named first (Seed, Grow, …): the board narrows to its targets. */
    readonly moveKind = signal<MoveKind | null>(null);
    /** A move name pointed at in the HUD: the board shows its targets until the pointer leaves. */
    readonly peekKind = signal<MoveKind | null>(null);
    /**
     * The move waiting for its confirmation. Tapping or clicking a move stages
     * it: its preview stays up until a second tap on it, or the context button,
     * confirms it.
     */
    readonly staged = signal<Axis.Action | null>(null);
    readonly hovered = signal<Position | null>(null);
    /** A move pointed at outside the board (a button), previewed like a hovered square. */
    readonly hoveredMove = signal<Axis.Action | null>(null);
    /** In the pick: the pool die pointed at (in the tray or the HUD). The board shows what it would open. */
    readonly peekDie = signal<number | null>(null);
    /** The die being dragged: a pool die in the pick, a die in hand when acting. */
    readonly dragDie = signal<number | null>(null);
    /** While a die is dragged: the pointer is over the Force track, where letting go Pulls. */
    readonly dragOverForce = signal(false);
    /** A piece of yours lifted (a press held on it) to drag to its Pull socket (`pull: piece`). */
    readonly dragPiece = signal<Position | null>(null);
    /** The lifted piece is held over its Pull socket (or the Force track). */
    readonly dragPieceOverSocket = signal(false);

    /**
     * Counts the player's commits of a staged move or pick pick, whichever
     * way they confirmed it (the action button, Enter, a second tap), with
     * whether it won the game: the action button and the scene answer it.
     */
    readonly released = signal<{ count: number; win: boolean }>({ count: 0, win: false });

    /** True while a view is still animating the latest change. */
    readonly busy = signal(false);
    /** How long the bot waits before moving, once nothing is animating. */
    botDelayMs = BOT_DELAY_MS;

    private readonly listeners = new Set<(change: GameChange) => void>();

    // ─── Online ─────────────────────────────────────────────────────────────

    /** The game server, for online play: its events become this controller's history. */
    readonly online = new OnlineClient({
        joined: events => this.onlineJoined(events),
        update: events => this.onlineUpdate(events),
        reset: () => this.onlineReset(),
        refused: () => this.pending.set(false),
    });
    /** Online: a move sent to the server and not answered yet. */
    readonly pending = signal(false);
    /** Online, at a table whose game hasn't started: the lobby shows. */
    readonly lobbyOpen = computed(() => this.setup().mode === 'online' && !!this.online.room() && !this.state() && !this.setupOpen());

    // ─── Whose move ─────────────────────────────────────────────────────────

    /** The side this screen plays: yours against the bot, your seat online, none in pass and play. */
    readonly mySide = computed<PlayerSide | null>(() => {
        const { mode, humanSide } = this.setup();
        if (mode === 'bot') return humanSide;
        if (mode !== 'online') return null;
        const players = this.state()?.players;
        const me = this.online.me()?.id;
        if (!players || !me) return null;
        return players.light === me ? 'light' : players.dark === me ? 'dark' : null;
    });

    /** Who plays `side`, for tags: "You", "Bot", the other player's name online, or nothing in pass and play. */
    playerLabel(side: PlayerSide): string {
        const { mode } = this.setup();
        if (mode === 'local') return '';
        if (side === this.mySide()) return 'You';
        if (mode === 'bot') return 'Bot';
        return this.online.nameOf(this.state()?.players?.[side]) ?? '';
    }

    readonly isBotTurn = computed(() => {
        const s = this.state();
        const { mode, humanSide } = this.setup();
        return !!s && s.phase !== 'game-over' && mode === 'bot' && s.turn !== humanSide;
    });

    /** Online: the other player is to move (or we only watch), or our move is on its way. */
    readonly waiting = computed(() => {
        const s = this.state();
        if (this.setup().mode !== 'online' || !s || s.phase === 'game-over') return false;
        return this.pending() || s.turn !== this.mySide();
    });

    readonly canAct = computed(() => {
        const s = this.state();
        return !!s && s.phase !== 'game-over' && !this.isBotTurn() && !this.waiting() && !this.busy();
    });

    /** Undo is for games on this screen; an online game's moves are the server's. */
    readonly canUndo = computed(() => this.setup().mode !== 'online' && this.history().length > 1);

    readonly legal = computed(() => {
        const s = this.state();
        return s ? Axis.legalActions(s) : [];
    });

    // ─── Dice ───────────────────────────────────────────────────────────────

    readonly pool = computed(() => this.state()?.dice.filter(d => d.owner === null) ?? []);

    diceOf(side: PlayerSide): Axis.Die[] {
        return this.state()?.dice.filter(d => d.owner === side) ?? [];
    }

    /** Dice the acting human can use now: straight off the roll, the pool's; drafted, the ones they hold. */
    readonly heldNow = computed(() => {
        const s = this.state();
        return s && s.phase === 'act' && this.canAct() ? Axis.playableDice(s, s.turn) : [];
    });

    /** Whether the dice are played straight off the roll (the snake), not drafted first. */
    readonly offTheRoll = computed(() => this.state()?.options.dice === 'snake');

    /** The chosen dice still in hand. */
    private readonly chosenHeld = computed(() => this.heldNow().filter(d => this.chosenDice().includes(d.id)));

    /** Both dice in hand, when both are chosen: they Pull together, and Seed a Spar when they match (two of an element, an element and a Wild, or two Wilds). */
    readonly selectedPair = computed<Axis.Die[] | null>(() => {
        const chosen = this.chosenHeld();
        return chosen.length === 2 ? chosen : null;
    });

    /** The one die chosen, if exactly one is. */
    readonly selectedDie = computed<Axis.Die | null>(() => {
        const chosen = this.chosenHeld();
        return chosen.length === 1 ? chosen[0] : null;
    });

    /** The dice that rise and glow: the ones chosen, the ones the previewed move would spend, and a staged pick pick. */
    readonly litDice = computed<ReadonlySet<number>>(
        () => new Set([...this.chosenHeld().map(d => d.id), ...(this.previewMove()?.dice ?? []), ...(this.stagedPick() ? [this.stagedPick()!.dieId] : [])])
    );

    /** Whether `die` is lit: chosen, or spent by the previewed move. */
    isDieSelected(die: Axis.Die): boolean {
        return this.litDice().has(die.id);
    }

    /** The element whose squares the chosen die (or pair, or the pool die in focus) plays on, which the board brings forward. */
    readonly armedElement = computed(() => {
        const s = this.state();
        const pick = this.pickDie();
        if (pick) return Axis.isElement(pick.face) ? pick.face : null;
        // A die dragged on its own (not as half of the chosen pair) brings its element forward.
        const dragged = this.heldNow().find(d => d.id === this.dragDie());
        if (dragged && !this.selectedPair()?.some(d => d.id === dragged.id)) return Axis.isElement(dragged.face) ? dragged.face : null;
        const pair = this.selectedPair();
        if (s && pair) {
            const fits = Axis.pairOf(pair[0].face, pair[1].face);
            return fits && fits !== 'any' ? fits : null;
        }
        const face = this.selectedDie()?.face;
        return face && Axis.isElement(face) ? face : null;
    });

    /** Atoms each side owns (the hovered move's result while previewing). */
    readonly atomCounts = computed(() => {
        const s = this.preview() ?? this.state();
        return s ? Axis.atomCount(s) : { light: 0, dark: 0 };
    });

    /** Who would lead the next cycle if it started now: the other side (with `leadRule: 'force'`, the side the Force favors). */
    readonly nextLead = computed<PlayerSide | null>(() => {
        const s = this.state();
        return s && s.phase !== 'game-over' ? Axis.nextLead(s) : null;
    });

    // ─── Pick ──────────────────────────────────────────────────────────────

    /** The pick pick waiting for its confirmation, while it is still open. */
    readonly stagedPick = computed<{ type: 'pick'; dieId: number } | null>(() => {
        const a = this.staged();
        return a?.type === 'pick' && this.legal().some(x => x.type === 'pick' && x.dieId === a.dieId) ? a : null;
    });

    /** The pool die the board shows in the pick: the one dragged, else the staged pick, else the one pointed at. */
    readonly pickDie = computed<Axis.Die | null>(() => {
        const s = this.state();
        if (!s || s.phase !== 'pick' || !this.canAct()) return null;
        const id = this.dragDie() ?? this.stagedPick()?.dieId ?? this.peekDie();
        return s.dice.find(d => d.id === id && d.owner === null) ?? null;
    });

    /**
     * What a pool die would let `side` do on the board now: its own moves, and
     * the pairs it would make with the dice `side` already holds.
     */
    pickMovesFor(die: Axis.Die, side: PlayerSide): Move[] {
        const s = this.state();
        if (!s) return [];
        const held = s.dice.filter(d => d.owner === side && !d.used);
        return Axis.playsFor(s, side, [...held, { ...die, owner: side, used: false }])
            .filter(a => ('dieId' in a ? a.dieId === die.id : 'dieIds' in a && a.dieIds.includes(die.id)))
            .map(a => toMove(s, a))
            .filter((m): m is Move => !!m);
    }

    /** The moves of the pool die in focus, for the side picking: the board marks their squares. */
    readonly pickMoves = computed<Move[]>(() => {
        const s = this.state();
        const die = this.pickDie();
        return s && die ? this.pickMovesFor(die, s.turn) : [];
    });

    // ─── Moves ──────────────────────────────────────────────────────────────

    /** Every move open to the acting human in the act phase, Pulls included. */
    readonly moves = computed<Move[]>(() => {
        const s = this.state();
        if (!s || s.phase !== 'act' || !this.canAct()) return [];
        return this.legal()
            .map(a => toMove(s, a))
            .filter((m): m is Move => !!m);
    });

    /** The Pulls open now: one for each die held (spending pieces, one for each piece each die can reach). */
    readonly pullMoves = computed(() => this.moves().filter(m => m.kind === 'pull'));

    /** The squares whose piece a Pull could spend now (`pull: piece`): a press held there lifts it. */
    readonly pullTargets = computed<ReadonlySet<number>>(() => new Set(this.pullMoves().flatMap(m => (m.target ? [cellKey(m.target)] : []))));

    /**
     * The Pull that spends the piece on `p`: with the chosen die when it can,
     * else an element's die before a Wild, and a Wild before a Spin (so the
     * die that can do least elsewhere pays).
     */
    pullAt(p: Position): Move | null {
        const s = this.state();
        if (!s) return null;
        const k = cellKey(p);
        const here = this.pullMoves().filter(m => m.target && cellKey(m.target) === k);
        const fit = here.filter(m => fitsDice(m, this.chosenDice()));
        const rank = (m: Move) => {
            const face = s.dice.find(d => d.id === m.dice[0])?.face;
            return face === 'spin' ? 2 : face === 'wild' ? 1 : 0;
        };
        return [...(fit.length ? fit : here)].sort((a, b) => rank(a) - rank(b) || a.dice[0] - b.dice[0])[0] ?? null;
    }

    /** The Pull the lifted piece makes when it is let go on its socket. */
    readonly piecePull = computed<Move | null>(() => {
        const p = this.dragPiece();
        return p ? this.pullAt(p) : null;
    });

    /** A press held on your piece lifts it to drag to its Pull socket: false when no Pull could spend it. */
    startPieceDrag(p: Position): boolean {
        if (!this.pullAt(p)) return false;
        this.staged.set(null);
        this.hovered.set(null);
        this.dragPiece.set(p);
        return true;
    }

    /** The lifted piece is let go: on its socket, its Pull is made (true); anywhere else, nothing (false), and it goes back. */
    dropPiece(p: Position, onSocket: boolean): boolean {
        const move = onSocket ? this.pullAt(p) : null;
        this.dragPiece.set(null);
        this.dragPieceOverSocket.set(false);
        if (!move) return false;
        this.commit(move.action);
        return true;
    }

    /**
     * The move chooser over the staged square: the staged move and every
     * other move that square offers (a Grow or a Pull of your piece, a Spin),
     * in the order a tap tries them. Null with nothing else to choose.
     */
    readonly chooser = computed<{ target: Position; moves: Move[]; staged: Move } | null>(() => {
        const s = this.state();
        const staged = this.stagedMove();
        const others = this.alternatives();
        if (!s || !staged?.target || !others.length) return null;
        return { target: staged.target, staged, moves: [staged, ...others].sort((a, b) => compareMoves(s, a, b)) };
    });

    /**
     * The Pull the context button and the Force track offer: with the chosen
     * die (or, v3.10, both chosen dice); with none chosen, the die that Pulls
     * furthest, keeping a Wild in hand on a tie.
     */
    readonly pullMove = computed<Move | null>(() => {
        const s = this.state();
        const pulls = this.pullMoves();
        if (!s || !pulls.length) return null;
        const chosen = this.chosenHeld();
        if (chosen.length) return pulls.find(m => m.dice.length === chosen.length && chosen.every(d => m.dice.includes(d.id))) ?? null;
        return [...pulls].sort((a, b) => pullForce(s, b) - pullForce(s, a) || compareMoves(s, a, b))[0];
    });

    /**
     * The move menu: each move open now, in order, with how many squares it
     * can target with the chosen dice (`count`) and with any dice (`total`).
     * A move the chosen dice can't make shows dimmed; choosing it lets go of
     * the dice.
     */
    readonly moveMenu = computed(() => {
        const chosen = this.chosenDice();
        const all = this.moves();
        const squares = (list: Move[]) => new Set(list.map(m => (m.target ? cellKey(m.target) : -1))).size;
        return MOVE_KINDS.map(kind => {
            const of = all.filter(m => m.kind === kind);
            return { kind, total: squares(of), count: squares(of.filter(m => fitsDice(m, chosen))) };
        }).filter(e => e.total > 0);
    });

    /**
     * The moves on the board for the chosen move (or the one pointed at) and
     * dice. While a die is dragged, that die's moves instead: alone, or as
     * the pair when it is half of the chosen pair.
     */
    private readonly candidates = computed(() => {
        const drag = this.dragDie();
        if (drag !== null) {
            const withPair = !!this.selectedPair()?.some(d => d.id === drag);
            return this.moves().filter(m => m.target && m.dice.includes(drag) && (!withPair || m.dice.length === 2));
        }
        const kind = this.moveKind() ?? this.peekKind();
        const chosen = this.chosenDice();
        return this.moves().filter(m => m.target && (!kind || m.kind === kind) && fitsDice(m, chosen));
    });

    /**
     * Each target square's moves, the one a tap makes first (see
     * `compareMoves`). In the pick, the squares of the pool die in focus.
     */
    readonly squareMoves = computed<ReadonlyMap<number, Move[]>>(() => {
        const s = this.state();
        const map = new Map<number, Move[]>();
        if (!s) return map;
        for (const m of s.phase === 'pick' ? this.pickMoves() : this.candidates()) {
            // A Pull has no square (a pool die's moves include its Pulls).
            const square = m.target;
            if (!square) continue;
            const k = cellKey(square);
            const list = map.get(k);
            if (list) list.push(m);
            else map.set(k, [m]);
        }
        for (const list of map.values()) list.sort((a, b) => compareMoves(s, a, b));
        return map;
    });

    /** The move a tap on each target square makes first. */
    readonly targets = computed<ReadonlyMap<number, Target>>(() => new Map([...this.squareMoves()].map(([k, list]) => [k, list[0].action])));

    /** What each target square's first move does, as its mark (`mark-colors.ts`). */
    readonly targetKinds = computed<ReadonlyMap<number, string>>(() => new Map([...this.squareMoves()].map(([k, list]) => [k, list[0].mark])));

    /**
     * Whether the board marks every target. Only once something narrows them:
     * a move chosen or pointed at, a die chosen or dragged, or (in the pick) a
     * pool die in focus. With nothing chosen almost every square has a move,
     * so marking them all would say nothing: the board stays clean, and only
     * the square pointed at or staged is marked. Every square still works.
     */
    readonly marksAll = computed(() => {
        const s = this.state();
        if (!s) return false;
        if (s.phase === 'pick') return true;
        return !!(this.moveKind() || this.peekKind() || this.chosenDice().length || this.dragDie() !== null);
    });

    /** The staged move, while it is still open. */
    readonly stagedMove = computed<Move | null>(() => {
        const a = this.staged();
        if (!a) return null;
        const id = moveId(a);
        return this.moves().find(m => m.id === id) ?? null;
    });

    /** The other moves on the staged move's square (another die, a Spar instead of a Rune…), to switch to. */
    readonly alternatives = computed<Move[]>(() => {
        const s = this.state();
        const m = this.stagedMove();
        if (!s || !m?.target) return [];
        const k = cellKey(m.target);
        const same = faceKey(s, m);
        const others = this.moves()
            .filter(x => x.target && cellKey(x.target) === k && faceKey(s, x) !== same)
            .sort((a, b) => compareMoves(s, a, b));
        return distinctMoves(s, others);
    });

    /**
     * Pointing at a move's name (a chip, or a line in the side panel) previews
     * its first target, as pointing at a square previews that square's move:
     * the move a tap would pick first (an element's die before the Wild, one
     * die before a pair), then the first square in reading order. With dice
     * chosen, a target they can make, if any.
     */
    readonly peekMove = computed<Move | null>(() => {
        const s = this.state();
        const kind = this.peekKind();
        if (!s || !kind || (kind === 'pull' && !Axis.pullsPieces(s))) return null;
        const chosen = this.chosenDice();
        const of = this.moves().filter(m => m.kind === kind && m.target);
        const fit = of.filter(m => fitsDice(m, chosen));
        const list = fit.length ? fit : of;
        const reading = (m: Move) => cellKey(m.target!);
        return [...list].sort((a, b) => compareMoves(s, a, b) || reading(a) - reading(b))[0] ?? null;
    });

    /**
     * The Pull a dragged die makes if it is let go on the Force track: with
     * both chosen dice when it is one of them, else with itself alone.
     */
    readonly dragPull = computed<Move | null>(() => {
        const id = this.dragDie();
        const s = this.state();
        if (id === null || !s || s.phase !== 'act') return null;
        const chosen = this.chosenHeld();
        const both = chosen.length === 2 && chosen.some(d => d.id === id);
        // Spending a piece, the die's biggest Pull.
        const fits = this.pullMoves().filter(m => (both ? m.dice.length === 2 : m.dice.length === 1 && m.dice[0] === id));
        return [...fits].sort((a, b) => pullForce(s, b) - pullForce(s, a) || compareMoves(s, a, b))[0] ?? null;
    });

    /** The move the hovered square (or button, or move name) would make, if it makes one. */
    readonly hoveredAction = computed<Axis.Action | null>(() => {
        // A die held over the Force track previews the Pull it would make there; so does a piece held over its socket.
        const pull = this.dragOverForce() ? this.dragPull() : null;
        if (pull) return pull.action;
        const spent = this.dragPieceOverSocket() ? this.piecePull() : null;
        if (spent) return spent.action;
        const move = this.hoveredMove();
        if (move && this.moves().some(m => m.id === moveId(move))) return move;
        const h = this.hovered();
        const onSquare = h ? this.targets().get(cellKey(h)) : undefined;
        return onSquare ?? this.peekMove()?.action ?? null;
    });

    /** The move previewed: the staged one, else the one pointed at. */
    readonly previewAction = computed<Axis.Action | null>(() => this.stagedMove()?.action ?? this.hoveredAction());

    readonly previewMove = computed<Move | null>(() => {
        const s = this.state();
        const a = this.previewAction();
        return s && a ? toMove(s, a) : null;
    });

    /**
     * The context button: it confirms the staged move or pick pick, or else
     * offers a Pull. `mark` is the action's color key (`mark-colors.ts`);
     * `short` is the phone label.
     */
    readonly contextAction = computed<{ mode: 'confirm' | 'pull'; action: Axis.Action; label: string; short: string; mark: string; face?: Axis.Face } | null>(() => {
        const s = this.state();
        if (!s) return null;
        const pick = this.stagedPick();
        if (pick) {
            const face = s.dice.find(d => d.id === pick.dieId)!.face;
            return { mode: 'confirm', action: pick, label: `Confirm · Pick the ${Axis.faceName(face)} die`, short: 'Confirm', mark: 'pick', face };
        }
        const staged = this.stagedMove();
        if (staged?.kind === 'nuke' && staged.target) {
            // The Nuke says its Force on the button: "Nuke +4".
            const force = Axis.nukeForceOf(s, staged.target);
            return { mode: 'confirm', action: staged.action, label: `Nuke +${force} · ${Axis.coordName(staged.target)}`, short: `Nuke +${force}`, mark: staged.mark };
        }
        if (staged) return { mode: 'confirm', action: staged.action, label: `Confirm · ${moveTitle(s, staged)}`, short: 'Confirm', mark: staged.mark };
        const pull = this.pullMove();
        if (!pull) return null;
        const { force, element } = pullOfMove(s, pull);
        const faces = pull.dice.map(id => s.dice.find(d => d.id === id)!.face);
        // A Wild names the element it counts: "Wild → Earth".
        const dice = faces.length === 1 && faces[0] === 'wild' && element ? `Wild → ${Axis.faceName(element)}` : faces.map(Axis.faceName).join(' + ');
        // Spending a piece, the button names it: "Pull B2 +3 · Fire".
        const at = pull.target ? ` ${Axis.coordName(pull.target)}` : '';
        return { mode: 'pull', action: pull.action, label: `Pull${at} +${force} · ${dice}`, short: `Pull +${force}`, mark: 'pull' };
    });

    /** The position after the previewed move, used to show its effects. */
    readonly preview = computed(() => {
        const s = this.state();
        const action = this.previewAction();
        if (!s || !action) return null;
        try {
            return Axis.applyAction(s, action);
        } catch {
            return null;
        }
    });

    // ─── Force, counts, log ─────────────────────────────────────────────────

    readonly forceSlots = computed(() => {
        const t = this.state()?.options.forceTarget ?? 6;
        return Array.from({ length: 2 * t + 1 }, (_, i) => i - t);
    });

    readonly previewForce = computed(() => {
        const p = this.preview();
        const s = this.state();
        return p && s && p.force !== s.force ? p.force : null;
    });

    readonly counts = computed(() => {
        const s = this.state();
        return s ? Axis.pieceCount(s) : null;
    });

    readonly prompt = computed(() => {
        const s = this.state();
        if (!s) return '';
        if (s.phase === 'game-over') return this.resultText();
        const who = s.turn === this.mySide() ? 'You' : Axis.sideName(s.turn);
        if (this.isBotTurn()) return `${Axis.sideName(s.turn)} (bot) is thinking…`;
        if (this.pending()) return 'Sending your move…';
        if (this.waiting()) return `Waiting for ${this.playerLabel(s.turn) || Axis.sideName(s.turn)} (${Axis.sideName(s.turn)})…`;
        if (s.phase === 'pick') return this.pickPrompt(s, who);
        return this.actPrompt(s, who);
    });

    /** The prompt for the pick: drop the dragged die, confirm the staged pick, or pick one. */
    private pickPrompt(s: Axis.State, who: string): string {
        if (this.dragDie() !== null) return `${who}: drop it away from the tray to pick it.`;
        const staged = this.stagedPick();
        if (staged) {
            const face = s.dice.find(d => d.id === staged.dieId)!.face;
            return `${who}: pick the ${Axis.faceName(face)} die? Its squares are lit. Confirm it, or pick another.`;
        }
        return `${who}: pick a die from the pool. Point at one, or tap it, to see its squares.`;
    }

    /**
     * The prompt for the act phase, from the most specific choice down: the
     * staged move (confirm it), the move named (pick its target), the dice
     * chosen (what they do), or nothing yet (pick a move).
     */
    private actPrompt(s: Axis.State, who: string): string {
        if (this.dragDie() !== null) {
            const pull = this.dragPull();
            if (pull && this.dragOverForce()) return `${who}: let go to ${moveTitle(s, pull).replace(' · ', ' ')} with ${diceText(s, pull)}.`;
            return pull ? `${who}: drop it on a lit square to make that move, or on the Force track to Pull.` : `${who}: drop it on a lit square to make that move.`;
        }
        const staged = this.stagedMove();
        if (staged) {
            return `${who}: ${moveTitle(s, staged)} with ${diceText(s, staged)} is ready. Confirm it, or pick another move.`;
        }
        const kind = this.moveKind();
        const pair = this.selectedPair();
        const die = this.selectedDie();
        const fits = pair ? Axis.pairOf(pair[0].face, pair[1].face) : null;
        const dice = pair ? (fits ? ' with the pair' : ' with both dice') : die ? ` with the ${Axis.faceName(die.face)} die` : '';
        // A Pull that spends a piece names it, as a Grow does.
        const pick = kind === 'pull' && Axis.pullsPieces(s) ? 'pick your lit piece: it leaves the board for its tier.' : kind ? MOVE_UI[kind].pick : '';
        if (kind) return `${who}: ${MOVE_UI[kind].name}${dice}: ${pick}`;
        if (pair) {
            // A pair is chosen only when a move takes both dice (see `onHandDie`): a Nuke, or a double Spin.
            const both = this.moves().filter(m => fitsDice(m, pair.map(d => d.id)) && m.target);
            const nukes = both.filter(m => m.kind === 'nuke');
            const strongest = Math.max(0, ...nukes.map(m => Axis.nukeForceOf(s, m.target!)));
            const spins = both.some(m => m.kind === 'spin');
            const moves = [nukes.length ? `Nuke a lit piece (up to +${strongest})` : '', spins ? "turn a piece's quadrant a half turn" : ''].filter(Boolean);
            const spinPair = Axis.spinPair(pair[0].face, pair[1].face);
            const name = spinPair ? pair.map(d => Axis.faceName(d.face)).join(' and ') : fits ? `${fits === 'any' ? 'Wild' : Axis.faceName(fits)} pair` : pair.map(d => Axis.faceName(d.face)).join(' and ');
            return `${who}: ${name}: ${moves.join(', or ') || 'nothing takes both'}. Tap a die to let it go.`;
        }
        if (die) {
            const pull = this.pullHint(s, die);
            const name = Axis.faceName(die.face);
            if (die.face === 'spin') return `${who}: Spin: pick one of your pieces. Its quadrant turns a quarter turn, and it acts from where it lands.${pull}`;
            const where = die.face === 'wild' ? 'anywhere' : `on ${name} squares`;
            // The square decides: an empty one is Seeded, yours Grows.
            return `${who}: ${die.face === 'wild' ? 'Wild' : name}: Seed an empty square or Grow yours, ${where}.${pull}`;
        }
        if (this.offTheRoll() && Axis.pairsOpen(s, s.turn)) return `${who}: pick a die to light its squares, or two at once for a Nuke or a double Spin, or try any square.`;
        return `${who}: pick a move or a die to light its squares, or try any square.`;
    }

    /** What a Pull with `die` would do now, for the prompt: " Or Pull +2 (Earth)." or why it can't. */
    private pullHint(s: Axis.State, die: Axis.Die): string {
        const why = Axis.whyNoPull(s, s.turn, die.face);
        if (why) return ` No Pull: ${why.charAt(0).toLowerCase()}${why.slice(1)}`;
        const pull = Axis.pullOf(s, s.turn, die.face);
        if (!pull) return '';
        const from = die.face === 'wild' && pull.element ? ` (${Axis.faceName(pull.element)})` : '';
        return ` Or Pull +${pull.force}${from}.`;
    }

    readonly showVictory = computed(
        () => this.state()?.phase === 'game-over' && !this.victoryDismissed() && !this.busy()
    );

    resultText(): string {
        const s = this.state();
        if (!s?.winner) return '';
        if (s.winner === 'draw') return 'The game is a draw.';
        return `${Axis.sideName(s.winner)} wins by ${WIN_REASON[s.winReason!]}.`;
    }

    /** The final tally line for the result dialog. */
    resultDetail(): string {
        const s = this.state();
        if (!s) return '';
        const atoms = Axis.atomCount(s);
        return `Atoms: Light ${atoms.light}, Dark ${atoms.dark} · Force ${Axis.forceText(s.force)} · Lost: Light ${s.lost.light}, Dark ${s.lost.dark}`;
    }

    // ─── Bot ────────────────────────────────────────────────────────────────

    private readonly botLoop = effect(onCleanup => {
        const s = this.state();
        if (!s || !this.isBotTurn() || this.busy()) return;
        const timer = setTimeout(() => {
            if (this.state() === s && !this.busy()) this.commit(Axis.chooseBotAction(s));
        }, this.botDelayMs);
        onCleanup(() => clearTimeout(timer));
    });

    // ─── Interaction ────────────────────────────────────────────────────────

    /**
     * A tap on a pool die stages it as the pick, lighting its squares; a second
     * tap on it picks it. Played straight off the roll, it chooses the die, as
     * a tap on a die in hand does.
     */
    onPoolDie(die: Axis.Die, by: TapBy = 'touch'): void {
        if (this.state()?.phase === 'act') {
            this.onHandDie(die);
            return;
        }
        if (!this.isPoolDieClickable(die)) return;
        if (this.stagedPick()?.dieId === die.id) this.commit({ type: 'pick', dieId: die.id });
        else this.play({ type: 'pick', dieId: die.id }, by);
    }

    /** Starts dragging a die: a pool die in the pick, a die in hand when acting. False when it can't be dragged now. */
    startDrag(dieId: number): boolean {
        const s = this.state();
        const die = s?.dice.find(d => d.id === dieId);
        if (!s || !die || !(this.isPoolDieClickable(die) || this.isHandDieClickable(die))) return false;
        this.staged.set(null);
        this.hoveredMove.set(null);
        this.peekDie.set(null);
        this.dragOverForce.set(false);
        this.dragDie.set(dieId);
        return true;
    }

    /**
     * Drops the dragged die over `pos` (null: off the board). In the pick,
     * anywhere off the tray picks it. When acting, a lit square makes that
     * square's move for the die, as a second tap would: the drag itself was
     * the preview. Anywhere else it goes back.
     */
    dropDie(pos: Position | null, onTray: boolean, onForce = false): void {
        const id = this.dragDie();
        const s = this.state();
        if (id === null || !s) return;
        // On the Force track a die Pulls (half of the two dice chosen: both Pull); on a lit square it makes that square's move.
        const pull = onForce ? this.dragPull() : null;
        const move = pull ?? (pos && s.phase === 'act' ? this.squareMoves().get(cellKey(pos))?.[0] : undefined);
        this.dragOverForce.set(false);
        this.dragDie.set(null);
        this.hovered.set(null);
        if (s.phase === 'pick') {
            if (!onTray && this.legal().some(a => a.type === 'pick' && a.dieId === id)) this.commit({ type: 'pick', dieId: id });
            return;
        }
        if (move) this.commit(move.action);
    }

    /**
     * Each tap on a die toggles it. Tapped while another die is chosen, it
     * joins it when a move takes the two together (a Nuke, or a double Spin),
     * and switches to it otherwise. Tapping a chosen die lets it go.
     */
    onHandDie(die: Axis.Die): void {
        const s = this.state();
        if (!s || !this.heldNow().some(d => d.id === die.id)) return;
        const chosen = this.chosenHeld();
        // Two dice go together only when a move takes both (a Nuke, a double Spin); otherwise the tap switches dice.
        const together = (a: number, b: number) => this.moves().some(m => m.dice.length === 2 && m.dice.includes(a) && m.dice.includes(b));
        let next: number[];
        if (chosen.some(d => d.id === die.id)) next = chosen.filter(d => d.id !== die.id).map(d => d.id);
        else if (chosen.length === 1 && together(chosen[0].id, die.id)) next = [chosen[0].id, die.id];
        else next = [die.id];
        this.chosenDice.set(next);
        // Drop what the new dice can't do: the staged move, then the move named.
        const staged = this.stagedMove();
        if (staged && !fitsDice(staged, next)) this.staged.set(null);
        const kind = this.moveKind();
        if (kind && !this.moves().some(m => m.kind === kind && fitsDice(m, next))) this.moveKind.set(null);
    }

    /**
     * Names a move first (choosing it again puts it down). Dice that can't make
     * it are let go; with a single target it is staged at once. A Pull is
     * staged straight away.
     */
    chooseKind(kind: MoveKind | null, by: TapBy = 'touch'): void {
        this.peekKind.set(null);
        // A Pull that spends a piece names its piece, as a Grow does; any other Pull is staged straight away.
        const s = this.state();
        if (kind === 'pull' && !(s && Axis.pullsPieces(s))) {
            const pull = this.pullMove();
            if (pull) this.play(pull.action, by);
            return;
        }
        if (!kind || this.moveKind() === kind) {
            this.moveKind.set(null);
            return;
        }
        this.moveKind.set(kind);
        if (!this.moves().some(m => m.kind === kind && fitsDice(m, this.chosenDice()))) this.chosenDice.set([]);
        const staged = this.stagedMove();
        if (staged && staged.kind !== kind) this.staged.set(null);
        const open = this.candidates();
        if (open.length === 1) this.stage(open[0].action);
    }

    /**
     * Whether a mouse click asks for a second click (or the action button)
     * before it makes its move. Off, the default, a click makes it at once:
     * pointing at a square already previewed it. A tap always stages first,
     * and a second tap makes the move.
     */
    readonly confirmClicks = signal(readJson<boolean>(CONFIRM_CLICKS_KEY, false) === true);

    setConfirmClicks(on: boolean): void {
        this.confirmClicks.set(on);
        writeJson(CONFIRM_CLICKS_KEY, on);
    }

    /** A move or pick named by a tap or click: a mouse click makes it at once (unless clicks confirm); a tap stages it for a second tap. */
    play(action: Axis.Action, by: TapBy): void {
        this.stage(action);
        if (by === 'mouse' && !this.confirmClicks() && this.staged() === action) this.confirm();
    }

    /** Stages `action`: its preview stays up until it is confirmed or put down. */
    stage(action: Axis.Action): void {
        if (!this.legal().some(a => moveId(a) === moveId(action))) return;
        this.staged.set(action);
        this.hoveredMove.set(null);
    }

    /** Makes the staged move or pick pick. */
    confirm(): void {
        const s = this.state();
        const a = this.stagedMove()?.action ?? this.stagedPick();
        if (!s || !a) return;
        const after = this.preview();
        const win = !!after && after.phase === 'game-over' && after.winner === s.turn;
        this.released.update(r => ({ count: r.count + 1, win }));
        this.commit(a);
    }

    /**
     * A tap on the Force track: stages the Pull (the chosen die's, or the one
     * the context button offers), and a second tap makes it; a click makes it
     * at once.
     */
    onForceTrack(by: TapBy = 'touch'): void {
        const pull = this.pullMove();
        if (!pull) return;
        if (this.stagedMove()?.id === pull.id) this.confirm();
        else this.play(pull.action, by);
    }

    /** The context button: confirms the staged move or pick, or stages the Pull. */
    onContext(): void {
        const c = this.contextAction();
        if (!c) return;
        if (c.mode === 'confirm') this.confirm();
        else this.stage(c.action);
    }

    /** One step back (Esc): puts down the staged move, else the move named, else the dice. */
    back(): void {
        if (this.staged()) this.staged.set(null);
        else if (this.moveKind()) this.moveKind.set(null);
        else this.chosenDice.set([]);
    }

    isHandDieClickable(die: Axis.Die): boolean {
        return this.heldNow().some(d => d.id === die.id);
    }

    isPoolDieClickable(die: Axis.Die): boolean {
        return this.canAct() && this.state()?.phase === 'pick' && die.owner === null;
    }

    /**
     * A tap or click on a square: the staged move's own square confirms it;
     * another target square stages its first move (a click makes it at once,
     * unless clicks confirm); any other square puts the staged move down.
     */
    onCell(pos: Position | null, by: TapBy = 'touch'): void {
        const k = pos ? cellKey(pos) : null;
        const staged = this.stagedMove();
        const stagedAt = staged ? moveSquare(staged) : null;
        if (stagedAt && k !== null && cellKey(stagedAt) === k) {
            this.confirm();
            return;
        }
        const list = k === null ? undefined : this.squareMoves().get(k);
        if (list) this.play(list[0].action, by);
        else this.staged.set(null);
    }

    undo(): void {
        const h = this.history();
        if (!this.canUndo()) return;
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

    setOption<K extends keyof Axis.Options>(key: K, value: Axis.Options[K]): void {
        this.setup.update(s => ({ ...s, options: { ...s.options, [key]: value } }));
    }

    stepOption(
        key: NumberOption,
        delta: number,
        min: number,
        max: number
    ): void {
        const value = Math.min(max, Math.max(min, this.setup().options[key] + delta));
        this.setOption(key, value);
    }

    /** The draft and its playtest variants, for the setup's buttons. */
    readonly presetNames = Object.keys(Axis.PRESETS) as PresetName[];
    readonly variantNames = Object.keys(Axis.VARIANTS) as VariantName[];

    /** Loads the draft as it is. */
    applyPreset(name: PresetName): void {
        this.setup.update(s => ({ ...s, options: { ...Axis.PRESETS[name] } }));
    }

    /** Loads one of the current draft's playtest variants: the draft with one change. */
    applyVariant(name: VariantName): void {
        this.setup.update(s => ({ ...s, options: { ...Axis.DEFAULT_OPTIONS, ...Axis.VARIANTS[name] } }));
    }

    /** The rule set the current options match: the draft ("v3.18"), a variant ("v3.18 B · Atoms wrap"), or "custom". */
    readonly preset = computed<string>(() => {
        const key = rulesKey(this.setup().options);
        const preset = this.presetNames.find(name => rulesKey(Axis.PRESETS[name]) === key);
        if (preset) return preset;
        const variant = this.variantNames.find(name => rulesKey({ ...Axis.DEFAULT_OPTIONS, ...Axis.VARIANTS[name] }) === key);
        return variant ? `${Axis.CURRENT_DRAFT} ${variant}` : 'custom';
    });

    start(): void {
        const { options, mode, humanSide } = this.setup();
        if (mode === 'online') {
            // The server deals once someone takes the other seat; the lobby shows until then.
            this.leaveGame();
            void this.online.create(options, humanSide);
            return;
        }
        const seed = Math.floor(Math.random() * 2 ** 31);
        const first = Axis.createGame(seed, options);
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

    /** The same players again: a new local game, or a new deal at the online table. */
    rematch(): void {
        if (this.setup().mode === 'online') this.online.restart();
        else this.start();
    }

    /** Joins an online table by its code (an invite link's), taking a free seat. */
    joinOnline(code: string): void {
        this.setMode('online');
        this.leaveGame();
        void this.online.join(code);
    }

    /** Leaves the online table, back to the setup. */
    leaveOnline(): void {
        this.online.leave();
        this.leaveGame();
        this.setupOpen.set(true);
    }

    /** Drops the game on screen (to wait for an online one). */
    private leaveGame(): void {
        this.game = null;
        this.history.set([]);
        this.actions.set([]);
        this.pending.set(false);
        this.victoryDismissed.set(false);
        this.clearSelection();
    }

    /** Caught up with a table: its game so far, shown as it stands (nothing to animate). */
    private onlineJoined(events: ServerEvent[]): void {
        this.setupOpen.set(false);
        this.leaveGame();
        if (!events.length) return;
        const s = Axis.replay(events.map(Axis.toEngineEvent));
        this.history.set([s]);
        this.emit({ kind: 'start', to: s, events: [] });
    }

    /** New events from the table: a new game's opening, or the next steps of this one, played like local moves. */
    private onlineUpdate(events: ServerEvent[]): void {
        const engine = events.map(Axis.toEngineEvent);
        if (engine[0].type === 'Game Started') {
            const first = this.fold(Axis.emptyState(), engine);
            this.leaveGame();
            this.history.set([first]);
            this.setupOpen.set(false);
            this.emit({ kind: 'start', to: first, events: first.lastEvents });
            return;
        }
        const from = this.state();
        if (!from) return;
        const to = this.fold(from, engine);
        this.history.update(h => [...h, to]);
        this.pending.set(false);
        this.clearSelection();
        this.emit({ kind: 'action', from, to, events: to.lastEvents });
    }

    /** The table was cleared: back to its lobby. */
    private onlineReset(): void {
        this.leaveGame();
    }

    /** `state` after `events`, with them as its latest events (as `applyAction` leaves them). */
    private fold(state: Axis.State, events: Axis.GameEvent[]): Axis.State {
        const s = events.reduce(Axis.evolve, { ...state, lastEvents: [], lastEffects: [] });
        return { ...s, lastEffects: Axis.effectsOf(s.lastEvents) };
    }

    // ─── Rule sets and playtests ────────────────────────────────────────────

    /** Saves the current options under `name` (replacing a set of that name). */
    saveRuleSet(name: string): void {
        this.records.saveRuleSet(name, this.setup().options);
    }

    /** Loads a saved rule set exactly (layout and pick order included). */
    loadRuleSet(set: RuleSet): void {
        this.setup.update(s => ({ ...s, options: withDefaults(set.options) }));
    }

    /**
     * Rebuilds a recorded game from its seed and actions and shows its final
     * position; Undo then steps back through it.
     */
    openPlaytest(record: PlaytestRecord): void {
        // Old records may carry options from earlier drafts: bring them up to date first.
        let s = Axis.createGame(record.seed, withDefaults(record.options));
        const states = [s];
        try {
            for (const action of record.actions) {
                // The pick now hands out dice left with no choice: an older game's pick of one is already made.
                if (action.type === 'pick' && s.dice.find(d => d.id === action.dieId)?.owner) continue;
                s = Axis.applyAction(s, action);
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
        this.records.open.set(false);
        this.setupOpen.set(false);
        this.victoryDismissed.set(false);
        this.clearSelection();
        this.emit({ kind: 'start', to: s, events: [] });
    }

    private record(s: Axis.State): void {
        const game = this.game;
        if (!game) return;
        const events = this.history().flatMap(state => state.lastEvents);
        const ended = [...s.lastEvents].reverse().find(e => e.type === 'Game Ended');
        const previous = this.records.find(game.id);
        const record: PlaytestRecord = {
            ...game,
            draft: Axis.CURRENT_DRAFT,
            finishedAt: new Date().toISOString(),
            winner: s.winner ?? 'draw',
            reason: s.winReason ?? 'atoms',
            ending: (ended?.type === 'Game Ended' ? ended.payload.ending : undefined) ?? null,
            cycles: s.cycle,
            firstLead: this.history()[0]?.lead ?? 'light',
            atoms: Axis.atomCount(s),
            force: s.force,
            lost: { ...s.lost },
            counts: countEvents(events),
            actions: this.actions(),
            note: previous?.note ?? '',
        };
        this.records.save(record);
    }

    // ─── Views ──────────────────────────────────────────────────────────────

    /** Calls `listener` synchronously after every move, new game and undo. Returns an unsubscribe. */
    onChange(listener: (change: GameChange) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private commit(action: Axis.Action): void {
        const s = this.state();
        if (!s) return;
        if (this.setup().mode === 'online') {
            // The server decides; its events come back as the move.
            if (this.pending()) return;
            this.pending.set(true);
            this.online.act(action);
            this.clearSelection();
            return;
        }
        let next: Axis.State;
        try {
            next = Axis.applyAction(s, action);
        } catch (e) {
            console.error('Illegal AXIS action', action, e);
            this.clearSelection();
            return;
        }
        this.history.update(h => [...h, next]);
        this.actions.update(list => [...list, action]);
        this.clearSelection();
        this.emit({ kind: 'action', from: s, to: next, action, events: next.lastEvents });
    }

    private emit(change: GameChange): void {
        for (const listener of this.listeners) listener(change);
    }

    private clearSelection(): void {
        this.chosenDice.set([]);
        this.moveKind.set(null);
        this.peekKind.set(null);
        this.staged.set(null);
        this.hovered.set(null);
        this.hoveredMove.set(null);
        this.peekDie.set(null);
        this.dragDie.set(null);
        this.dragOverForce.set(false);
    }
}
