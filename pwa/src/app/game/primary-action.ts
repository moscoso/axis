import { Axis, PlayerSide } from 'axis-models';
import type { GameController } from './game.controller';
import { Move, MOVE_UI, MoveKind, moveResult, seedCountText } from './moves';

/**
 * What the primary action button says and does, from the game's live
 * interaction state: the staged move or pick pick (ready to commit), what
 * the player is in the middle of choosing (not ready), or whose turn it is.
 * Consequences come from the engine's own preview of the staged move (the
 * Force it moves, a win), never from fixed text. No presentation here: the
 * button component (`hud-primary-action.ts`) draws this.
 */
export interface PrimaryAction {
    /** `ready`: pressing commits `action`. `idle`: nothing to commit yet. `waiting`: not this player's moment. */
    mode: 'ready' | 'idle' | 'waiting';
    /** Its color family: a move's, the pick's, a win's, a side's, or plain. */
    tone: MoveKind | 'pick' | 'victory' | 'idle' | PlayerSide;
    /** A Material Symbol, or a die face (drawn as the HUD draws faces). */
    icon: { symbol: string } | { face: Axis.Face };
    /** The action as one big word or two ("SEED CORE"). */
    verb: string;
    /** Its most important consequence ("B3 · Air", "C2 · +1 Force"). */
    detail: string;
    /** The element a Seed or a pick is made in: the button takes its color. */
    element: Axis.Face | null;
    /** The staged move wins the game. */
    win: boolean;
    /** What a press commits (ready only). */
    action: Axis.Action | null;
    /** Equal for equal content, so the button animates only real changes. */
    key: string;
}


const WIN_BY: Record<Axis.WinReason, string> = {
    forcebreak: 'Forcebreak',
    atommate: 'Atommate',
    atoms: 'Most Atoms',
};

const make = (a: Omit<PrimaryAction, 'key'>): PrimaryAction => ({
    ...a,
    key: [a.mode, a.tone, a.verb, a.detail, a.element ?? '', a.win].join('|'),
});

/** The button's state now, or null when there is none to show (no game, or the game is over). */
export function primaryActionOf(game: GameController): PrimaryAction | null {
    const s = game.state();
    if (!s || s.phase === 'game-over' || s.phase === 'setup') return null;
    const side = s.turn;
    if (game.isBotTurn()) {
        return make({ mode: 'waiting', tone: side, icon: { symbol: side === 'light' ? 'light_mode' : 'dark_mode' }, verb: `${Axis.sideName(side)}'s turn`, detail: 'Opponent acting…', element: null, win: false, action: null });
    }
    if (game.busy()) {
        return make({ mode: 'waiting', tone: side, icon: { symbol: 'hourglass_top' }, verb: 'Resolving', detail: 'The move plays out…', element: null, win: false, action: null });
    }

    if (s.phase === 'pick') {
        const pick = game.stagedPick();
        const die = pick && s.dice.find(d => d.id === pick.dieId);
        if (pick && die) {
            return make({ mode: 'ready', tone: 'pick', icon: { face: die.face }, verb: 'Pick die', detail: Axis.faceName(die.face), element: die.face, win: false, action: pick });
        }
        return make({ mode: 'idle', tone: 'idle', icon: { symbol: 'casino' }, verb: 'Pick a die', detail: 'Pick one from the pool', element: null, win: false, action: null });
    }

    const staged = game.stagedMove();
    if (staged) return readyMove(s, staged, game.preview());

    const kind = game.moveKind();
    if (kind) {
        return make({ mode: 'idle', tone: kind, icon: { symbol: MOVE_UI[kind].icon }, verb: MOVE_UI[kind].verb, detail: kind === 'pull' ? 'Choose the dice' : 'Pick a lit square', element: null, win: false, action: null });
    }
    const chosen = game.chosenDice().map(id => s.dice.find(d => d.id === id)?.face).filter((f): f is Axis.Face => !!f);
    const detail = chosen.length ? `With ${chosen.map(Axis.faceName).join(' + ')}` : 'Pick a square or die';
    return make({ mode: 'idle', tone: 'idle', icon: { symbol: 'ads_click' }, verb: 'Select a move', detail, element: null, win: false, action: null });
}

/** A staged move, ready to commit, said with what the engine says it would do. */
function readyMove(s: Axis.State, move: Move, after: Axis.State | null): PrimaryAction {
    const side = s.turn;
    const faces = move.dice.map(id => s.dice.find(d => d.id === id)!.face);
    // The Force the move would win (toward the mover), and whether it wins the game outright.
    const gain = after ? (after.force - s.force) * (side === 'light' ? 1 : -1) : 0;
    const force = gain > 0 ? `+${gain} Force` : '';
    const win = !!after && after.phase === 'game-over' && after.winner === side;
    const at = move.target ? Axis.coordName(move.target) : '';
    const result = moveResult(s, move);
    const join = (...parts: string[]) => parts.filter(Boolean).join(' · ');
    let detail: string;
    let element: Axis.Face | null = null;
    // v3.16: the piece a Seed makes and the allies it draws on, from the engine's preview ("Seed Core · B3 · 3 allies").
    const seeded = after?.lastEvents.find(e => e.type === 'Piece Seeded');
    const drawn = seeded?.type === 'Piece Seeded' && seeded.payload.allies ? seeded.payload : null;
    switch (move.kind) {
        case 'seed':
        case 'spar': {
            element = move.kind === 'spar' && faces.length === 2 ? pairFace(faces) : faces[0];
            const allies = drawn ? seedCountText(s.options, { allies: drawn.allies!, enemies: drawn.enemies }) : '';
            detail = join(at, allies || Axis.faceName(element), force);
            break;
        }
        case 'grow':
            detail = join(at, result, force);
            break;
        case 'warpSquare':
            // The square takes the die's element: the button wears it.
            element = faces[0];
            detail = join(at, result);
            break;
        case 'hack':
            // A die on a healthy piece only chips it: `moveResult` says so.
            detail = join(at, force || result);
            break;
        case 'warp': {
            // Where it lands, then what its wave lifts and hits, from the engine's preview.
            const events = after?.lastEvents ?? [];
            const lifts = events.filter(e => e.type === 'Piece Grown' || e.type === 'Piece Healed').length;
            const hits = events.filter(e => e.type === 'Piece Hacked' || e.type === 'Piece Chipped').length;
            detail = join(`${at} → ${move.to ? Axis.coordName(move.to) : ''}`, lifts ? `${lifts} up` : '', hits ? `${hits} ${hits === 1 ? 'hit' : 'hits'}` : '', force);
            break;
        }
        case 'nuke': {
            // What it drains and what its blast hits, from the engine's preview.
            const events = after?.lastEvents ?? [];
            const drained = events.filter(e => e.type === 'Energy Drained').length;
            const hits = events.filter(e => e.type === 'Piece Hacked' || e.type === 'Piece Chipped').length;
            detail = join(at, drained ? `drains ${drained}` : '', hits ? `${hits} ${hits === 1 ? 'hit' : 'hits'}` : '');
            break;
        }
        case 'pull': {
            // A Wild names the element it counts; two faces would not fit (the side panel names them).
            const pulled = after?.lastEvents.find(e => e.type === 'Dice Pulled');
            const element = pulled?.type === 'Dice Pulled' ? pulled.payload.element : undefined;
            const dice = faces.length === 2 ? 'both dice' : faces[0] === 'wild' && element ? `Wild → ${Axis.faceName(element)}` : Axis.faceName(faces[0]);
            detail = join(force || 'Force at its end', dice);
            break;
        }
    }
    // A Nuke says its Force in the verb: "Nuke +4", in a win's detail too; a Seed (v3.16), its piece: "Seed Core".
    const verb = move.kind === 'nuke' ? `Nuke +${gain}` : drawn ? `Seed ${Axis.TIER_NAME[drawn.tier]}` : MOVE_UI[move.kind].verb;
    if (win) {
        const how = WIN_BY[after!.winReason!];
        return make({ mode: 'ready', tone: 'victory', icon: { symbol: 'crown' }, verb: 'Claim victory', detail: join(how, `${verb}${at ? ' ' + at : ''}`), element: null, win, action: move.action });
    }
    return make({ mode: 'ready', tone: move.kind, icon: { symbol: MOVE_UI[move.kind].icon }, verb, detail, element, win, action: move.action });
}

/** The face a pair Seeds in: its element, or Wild for two Wilds. */
function pairFace(faces: Axis.Face[]): Axis.Face {
    const fits = Axis.pairOf(faces[0], faces[1]);
    return fits && fits !== 'any' ? fits : 'wild';
}
