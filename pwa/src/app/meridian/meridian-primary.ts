import { Meridian, PlayerSide } from 'axis-models';
import type { MeridianController } from './meridian.controller';
import { MARK_RESULT, Move, MOVE_ICON, MoveKind } from './meridian-moves';

/**
 * What the primary action button says and does, from the game's live
 * interaction state: the staged move or draft pick (ready to commit), what
 * the player is in the middle of choosing (not ready), or whose turn it is.
 * Consequences come from the engine's own preview of the staged move (the
 * Force it moves, a win), never from fixed text. No presentation here: the
 * button component (`hud-primary-action.ts`) draws this.
 */
export interface PrimaryAction {
    /** `ready`: pressing commits `action`. `idle`: nothing to commit yet. `waiting`: not this player's moment. */
    mode: 'ready' | 'idle' | 'waiting';
    /** Its color family: a move's, the draft's, a win's, a side's, or plain. */
    tone: MoveKind | 'draft' | 'victory' | 'idle' | PlayerSide;
    /** A Material Symbol, or a die face (drawn as the HUD draws faces). */
    icon: { symbol: string } | { face: Meridian.Face };
    /** The action as one big word or two ("CAST RUNE"). */
    verb: string;
    /** Its most important consequence ("B3 · Air", "C2 · +1 Force"). */
    detail: string;
    /** The element a Cast or a draft is made in: the button takes its color. */
    element: Meridian.Face | null;
    /** The staged move wins the game. */
    win: boolean;
    /** What a press commits (ready only). */
    action: Meridian.Action | null;
    /** Equal for equal content, so the button animates only real changes. */
    key: string;
}

const VERB: Record<MoveKind, string> = {
    rune: 'Cast Rune',
    gem: 'Cast Gem',
    evolve: 'Evolve',
    attack: 'Attack',
    strike: 'Strike',
    warp: 'Warp',
    pull: 'Pull',
};

const WIN_BY: Record<Meridian.WinReason, string> = {
    forcebreak: 'Forcebreak',
    atommate: 'Atommate',
    atoms: 'Most Atoms',
};

const make = (a: Omit<PrimaryAction, 'key'>): PrimaryAction => ({
    ...a,
    key: [a.mode, a.tone, a.verb, a.detail, a.element ?? '', a.win].join('|'),
});

/** The button's state now, or null when there is none to show (no game, or the game is over). */
export function primaryActionOf(game: MeridianController): PrimaryAction | null {
    const s = game.state();
    if (!s || s.phase === 'game-over' || s.phase === 'setup') return null;
    const side = s.turn;
    if (game.isBotTurn()) {
        return make({ mode: 'waiting', tone: side, icon: { symbol: side === 'light' ? 'light_mode' : 'dark_mode' }, verb: `${Meridian.sideName(side)}'s turn`, detail: 'Opponent acting…', element: null, win: false, action: null });
    }
    if (game.busy()) {
        return make({ mode: 'waiting', tone: side, icon: { symbol: 'hourglass_top' }, verb: 'Resolving', detail: 'The move plays out…', element: null, win: false, action: null });
    }

    if (s.phase === 'draft') {
        const pick = game.stagedDraft();
        const die = pick && s.dice.find(d => d.id === pick.dieId);
        if (pick && die) {
            return make({ mode: 'ready', tone: 'draft', icon: { face: die.face }, verb: 'Draft die', detail: Meridian.faceName(die.face), element: die.face, win: false, action: pick });
        }
        return make({ mode: 'idle', tone: 'idle', icon: { symbol: 'casino' }, verb: 'Draft a die', detail: 'Pick one from the pool', element: null, win: false, action: null });
    }

    const staged = game.stagedMove();
    if (staged) return readyMove(s, staged, game.preview());

    const kind = game.moveKind();
    if (kind) {
        return make({ mode: 'idle', tone: kind, icon: { symbol: MOVE_ICON[kind] }, verb: VERB[kind], detail: kind === 'pull' ? 'Choose the dice' : 'Pick a lit square', element: null, win: false, action: null });
    }
    const chosen = game.chosenDice().map(id => s.dice.find(d => d.id === id)?.face).filter((f): f is Meridian.Face => !!f);
    const detail = chosen.length ? `With ${chosen.map(Meridian.faceName).join(' + ')}` : 'Pick a square or die';
    return make({ mode: 'idle', tone: 'idle', icon: { symbol: 'ads_click' }, verb: 'Select a move', detail, element: null, win: false, action: null });
}

/** A staged move, ready to commit, said with what the engine says it would do. */
function readyMove(s: Meridian.State, move: Move, after: Meridian.State | null): PrimaryAction {
    const side = s.turn;
    const faces = move.dice.map(id => s.dice.find(d => d.id === id)!.face);
    // The Force the move would win (toward the mover), and whether it wins the game outright.
    const gain = after ? (after.force - s.force) * (side === 'light' ? 1 : -1) : 0;
    const force = gain > 0 ? `+${gain} Force` : '';
    const win = !!after && after.phase === 'game-over' && after.winner === side;
    const at = move.target ? Meridian.coordName(move.target) : '';
    const result = MARK_RESULT[move.mark] ?? '';
    const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');
    let detail: string;
    let element: Meridian.Face | null = null;
    switch (move.kind) {
        case 'rune':
        case 'gem': {
            element = move.kind === 'gem' && faces.length === 2 ? pairFace(faces) : faces[0];
            detail = join(at, Meridian.faceName(element), force);
            break;
        }
        case 'evolve':
            detail = join(at, result, force);
            break;
        case 'attack': {
            // With toughness a die may only crack it: the engine's preview says how far.
            const crack = after?.lastEvents.find(e => e.type === 'Piece Cracked');
            const cracked = crack?.type === 'Piece Cracked' ? `Crack ${crack.payload.cracks} of ${crack.payload.toughness}` : '';
            detail = join(at, force || cracked || result);
            break;
        }
        case 'warp':
            detail = join(at, force);
            break;
        case 'strike': {
            // How many enemy pieces its × rays hit, from the engine's preview.
            const hits = after?.lastEvents.filter(e => e.type === 'Piece Cracked' || e.type === 'Piece Attacked').length ?? 0;
            detail = join(at, hits ? `${hits} ${hits === 1 ? 'hit' : 'hits'}` : '', force);
            break;
        }
        case 'pull':
            // Two faces would not fit; the side panel names them.
            detail = join(force || 'Force at its end', faces.length === 2 ? 'both dice' : Meridian.faceName(faces[0]));
            break;
    }
    if (win) {
        const how = WIN_BY[after!.winReason!];
        return make({ mode: 'ready', tone: 'victory', icon: { symbol: 'crown' }, verb: 'Claim victory', detail: join(how, `${VERB[move.kind]}${at ? ' ' + at : ''}`), element: null, win, action: move.action });
    }
    return make({ mode: 'ready', tone: move.kind, icon: { symbol: MOVE_ICON[move.kind] }, verb: VERB[move.kind], detail, element, win, action: move.action });
}

/** The face a pair Casts in: its element, or Wild for two Wilds. */
function pairFace(faces: Meridian.Face[]): Meridian.Face {
    const fits = Meridian.pairOf(faces[0], faces[1]);
    return fits && fits !== 'any' ? fits : 'wild';
}
