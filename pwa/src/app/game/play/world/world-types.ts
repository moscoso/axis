import { Axis, PlayerSide, Position } from 'axis-models';
import type { Mark } from './mark-colors';
import { CellMark } from './board-view';

/* The types the 3D world and its page share: what the world calls back, and what it is given to show. */

export interface WorldCallbacks {
    /** True from the moment a change is queued until its animation has played. */
    busy(busy: boolean): void;
    hoverCell(position: Position | null): void;
    /** A tap or click on a square, or off the board (null), and whether a mouse made it. */
    tapCell(position: Position | null, by: 'mouse' | 'touch'): void;
    tapDie(dieId: number, by: 'mouse' | 'touch'): void;
    /** The pointer is over a die (null: over none). */
    hoverDie(dieId: number | null): void;
    /** A die is picked up to drag; false when it can't be dragged now. */
    dragStart(dieId: number): boolean;
    /** The dragged die is let go over `position` (null: off the board); `onTray` over the dice tray, `onForce` over the Force track. */
    dragEnd(position: Position | null, onTray: boolean, onForce: boolean): void;
    /** While a die is dragged: whether it is held over the Force track. */
    dragOverForce(over: boolean): void;
    /** A tap or click on the Force track (a Pull). */
    tapForce(by: 'mouse' | 'touch'): void;
    /** A press held on your piece lifts it to drag to its Pull socket (`pull: piece`); false when no Pull could spend it. */
    pieceDragStart?(position: Position): boolean;
    /** While a piece is dragged: whether it is held over the Pull socket (or the Force track). */
    pieceOverSocket?(over: boolean): void;
    /** The dragged piece is let go, over the socket or not; true when that made a Pull (otherwise it goes back). */
    pieceDrop?(position: Position, onSocket: boolean): boolean;
    /** Where the move chooser hangs, over the staged square, in canvas pixels (null: none); called when it moves. */
    squareAnchor?(at: { x: number; y: number } | null): void;
    /** A short line describing what is being animated ('' when idle). */
    narrate(text: string): void;
    /** A large, brief title such as "Cycle 2". */
    banner(title: string, subtitle: string): void;
    /** The Force as the track shows it: after each move lands, and on every snap. */
    forceShown?(value: number): void;
    /** Where the Force's status label hangs, in canvas pixels; called when it moves. */
    forceAnchor?(anchor: ForceAnchor): void;
    /** A short notice about the Force, such as a side taking the lead. */
    forceNotice?(text: string, side: PlayerSide | null): void;
}

/** Points on screen (canvas pixels) for the Force's status label: beside the marble, and above the track's far end. */
export interface ForceAnchor {
    x: number;
    y: number;
    farX: number;
    farY: number;
}

export type ForceMoved = Extract<Axis.GameEvent, { type: 'Force Moved' }>;

/** A change for the world to play: the engine's events and the state they lead to. */
export interface WorldChange {
    kind: 'action' | 'start' | 'undo';
    to: Axis.State;
    events: Axis.GameEvent[];
}

export interface Preview {
    /** A Seed's new piece, ghosted on its square (an Atom too). */
    ghost: { position: Position; owner: PlayerSide; tier: Axis.Tier } | null;
    /** The allies a Seed draws on, their energy shown flowing in to its square. */
    inflow?: { player: PlayerSide; position: Position; allies: Position[] } | null;
    effects: Axis.CellEffect[];
    force: number | null;
    /** The wave the move would fire, ray by ray. */
    wave?: WaveShape | null;
    /** The piece a Nuke would sacrifice. */
    consumed?: Position | null;
}

/** A wave: who fired it, from where, and each ray's path and end. */
export interface WaveShape {
    player: PlayerSide;
    position: Position;
    rays: Axis.WaveRay[];
    /** An Atom's nova (Grow by tier): rays every way, each lifting yours and dropping theirs. */
    nova?: boolean;
}

export interface Interaction {
    marks: Map<number, CellMark>;
    markColor: string;
    hovered: Position | null;
    armed: Axis.Element | null;
    clickableDice: Set<number>;
    /** The dice chosen, and the ones the previewed move would spend: they rise and glow. */
    litDice: number[];
    preview: Preview | null;
    /** Your pieces a Nuke could sacrifice. */
    nukeTargets?: ReadonlySet<number>;
    /** Chips over squares before anything is pointed at: each piece a Nuke could take, with its Force ("☢ +2"). */
    labels?: { position: Position; mark: Mark; text: string }[];
    /**
     * In the pick, the pool die in focus and the side picking it. Its rack
     * is the bright guide; the squares it could play are only a faint hint.
     */
    pick?: { side: PlayerSide; dieId: number } | null;
    /** While a die that can Pull is dragged (or a piece, `pull: piece`): the side pulling. The Force track and its socket are drop targets. */
    pullDrop?: PlayerSide | null;
    /** The squares whose piece a Pull could spend now (`pull: piece`): a press held there lifts it to drag. */
    pullPieces?: ReadonlySet<number>;
    /** The staged square, when another move could be made there: the move chooser hangs over it. */
    anchor?: Position | null;
}
