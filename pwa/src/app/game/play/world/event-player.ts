import * as THREE from 'three';
import { Axis, PlayerSide, Position } from 'axis-models';
import { BoardView } from './board-view';
import { FORCE_COLOR, markColor, NUKE_COLOR, ORBIT_COLOR, SEED_COLOR, SPIN_COLOR, useMark } from './mark-colors';
import { ATOM_CORE_Y, AtomView } from './atom-view';
import { DiceView } from './dice-view';
import { WorldEnvironment } from './environment';
import { Fx } from './fx';
import { CELL, cellCenter, Layout, RACK_TOP, RUNE_Y, TILE_TOP } from './layout';
import { FACE_GLOW } from './piece-textures';
import { ForceView } from './force-view';
import { ForceDemo, forceTuning } from './force-tuning';
import { RuneKit, RuneToken, StoneTier } from './rune-view';
import { PullSockets } from './pull-sockets';
import { PlayOptions, SoundBank, SoundCue } from './sound';
import { FX_COLOR, PALETTE } from './textures';
import { Animator, ease } from './tween';
import { cellKey as key, tierChange } from '../../moves';
import type { ForceMoved, WaveShape, WorldCallbacks } from './world-types';
import { conducted, rayColor, rayLegs } from './ray-geometry';


/** What ended a game decided by Atoms, as the banner says it. */
const ENDING_TEXT: Record<Axis.Ending, string> = {
    'cycle-cap': 'The last cycle is over',
};

/** An event a wave caused, which follows its Wave Fired. */
const isWaveEffect = (e: Axis.GameEvent): boolean =>
    ((e.type === 'Piece Grown' || e.type === 'Piece Hacked') && e.payload.cause === 'wave') ||
    e.type === 'Atom Pulled' ||
    // A wave's Force: its Atoms' pulls.
    (e.type === 'Force Moved' && e.payload.cause === 'pull');

const TIER_NAME = Axis.TIER_NAME;

export const sideColor = (s: PlayerSide) => (s === 'light' ? '#dfe6f2' : PALETTE.dark);
/** A side's energy on the Force track. */
const forceColor = (s: PlayerSide) => (s === 'light' ? forceTuning.value.lightColor : forceTuning.value.darkColor);

/** The parts of the world its event playback moves, and the bits of state it reads and sets. */
export interface Stage {
    readonly animator: Animator;
    readonly atoms: AtomView;
    readonly board: BoardView;
    readonly callbacks: WorldCallbacks;
    readonly dice: DiceView;
    readonly environment: WorldEnvironment;
    readonly force: ForceView;
    readonly fx: Fx;
    /** The Pull sockets (`pull: piece`). */
    readonly sockets: PullSockets;
    readonly kit: RuneKit;
    readonly runes: THREE.Group;
    readonly sound: SoundBank;
    readonly tokens: Map<number, RuneToken>;
    readonly layout: Layout;
    readonly reducedMotion: boolean;
    readonly running: boolean;
    readonly shown: Axis.State | null;
    readonly humanSide: PlayerSide | null;
    demoing: boolean;
    focusGoal: number;
    forceFed: boolean;
    /** A brief camera shake (a Nuke's). */
    shake(amount: number): void;
}

/**
 * Plays the engine's events on the world: each event animates as it lands,
 * a wave's effects arrive with its rays, and Force moves in a row play as
 * one. It owns no scene objects; it moves the world's (its {@link Stage}).
 */
export class EventPlayer {
    /** The lead of the cycle being played, from its Cycle Started: the Horizon's line shows who leads the next. */
    private cycleLead: PlayerSide = 'light';

    constructor(private readonly w: Stage) {}

    async play(events: Axis.GameEvent[], generation: number): Promise<void> {
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (generation !== this.w.animator.generation) return;
            if (event.type === 'Atom Nuked') {
                // A Nuke plays as one sequence: its nova and its effects, then its Force.
                let blast: WaveShape | null = null;
                const hits: Axis.GameEvent[] = [];
                const next = events[i + 1];
                if (next?.type === 'Wave Fired' && next.payload.blast) {
                    blast = next.payload;
                    i++;
                    while (i + 1 < events.length && isWaveEffect(events[i + 1]) && events[i + 1].type !== 'Force Moved') hits.push(events[++i]);
                }
                const force: ForceMoved[] = [];
                while (i + 1 < events.length && events[i + 1].type === 'Force Moved') force.push(events[++i] as ForceMoved);
                await this.playNuke(event.payload, blast, hits, force);
                if (generation !== this.w.animator.generation) return;
                // The broken step: the Nuke's energy runs on and tears a step off the track.
                const broken = events[i + 1];
                if (broken?.type === 'Force Step Broken') {
                    i++;
                    await this.playBreak(broken.payload);
                    if (generation !== this.w.animator.generation) return;
                }
                continue;
            }
            if (event.type === 'Wave Fired') {
                // The wave's effects land together, each as its ray arrives; the Force moves after.
                const effects: Axis.GameEvent[] = [];
                const forceMoves: Axis.GameEvent[] = [];
                while (i + 1 < events.length && isWaveEffect(events[i + 1])) {
                    const next = events[++i];
                    (next.type === 'Force Moved' ? forceMoves : effects).push(next);
                }
                await this.playWave(event.payload, effects);
                if (generation !== this.w.animator.generation) return;
                // The Force the wave's Atoms pulled: one move, the whole way.
                if (forceMoves.length) await this.playForce(forceMoves as ForceMoved[]);
                continue;
            }
            if (event.type === 'Force Moved') {
                // Force moves in a row play as one.
                const moves: ForceMoved[] = [event];
                while (i + 1 < events.length && events[i + 1].type === 'Force Moved') moves.push(events[++i] as ForceMoved);
                await this.playForce(moves);
                if (generation !== this.w.animator.generation) return;
                continue;
            }
            await this.playEvent(event);
            if (generation !== this.w.animator.generation) return;
        }
    }

    /**
     * A Nuke, the biggest moment in the game, its intensity growing with the
     * Force it earns: the dice fly into the piece; it trembles, swells with
     * light and implodes; a beat of stillness; its nova goes out to all eight
     * squares around; the released energy surges into the Force.
     */
    private async playNuke(n: Axis.GameEventPayload<'Atom Nuked'>, blast: WaveShape | null, hits: Axis.GameEvent[], force: ForceMoved[]): Promise<void> {
        const a = this.w.animator;
        const generation = a.generation;
        const reduced = this.w.reducedMotion;
        const k = key(n.position);
        // Any piece of yours: an Atom unless `tier` says otherwise.
        const tier = n.tier ?? 'atom';
        const core = cellCenter(n.position, tier === 'atom' ? ATOM_CORE_Y : RUNE_Y + 0.25);
        const power = Math.min(1, n.force / 3);
        this.w.callbacks.narrate(`${Axis.sideName(n.player)} nukes the ${TIER_NAME[tier]} at ${Axis.coordName(n.position)}: +${n.force} Force.`);
        // The two dice fly into the piece, and its element's squares flare.
        this.w.sound.play('warp', { rate: 0.72 });
        for (const dieId of n.dieIds) this.w.dice.markSpent(dieId, 'nuke');
        void this.w.board.flare(n.element, a);
        await Promise.all(
            n.dieIds.map((dieId, i) =>
                this.w.dice.spend(dieId, core, a, reduced, 0.45 + i * 0.07).then(ok => {
                    if (ok) this.w.fx.flash(core, FACE_GLOW[n.faces[i]], 1.2, 0.3);
                })
            )
        );
        if (generation !== a.generation) return;
        this.w.atoms.energize(k, 1.6);
        // Unstable and luminous, it implodes...
        this.w.environment.surge(NUKE_COLOR, 0.35 + 0.5 * power);
        const blowUp = () => {
            this.w.sound.play('void', { rate: 0.5 + 0.1 * (1 - power), volume: 1 });
            this.w.fx.flash(core, '#ffffff', 2.4 + 2.6 * power, 0.45);
            this.w.fx.flash(core, NUKE_COLOR, 3 + 3 * power, 0.85);
            this.w.fx.sparks(core, NUKE_COLOR, 18 + Math.round(30 * power), 2.2 + 1.8 * power, 0.9);
            this.w.shake(0.03 + 0.09 * power);
        };
        const imploded = tier === 'atom' ? await this.w.atoms.dissolve(k, a, reduced, blowUp) : await this.implodeToken(k, reduced, blowUp);
        if (!imploded) return;
        // ...a beat of stillness, then the shockwave.
        if (!reduced && !(await a.wait(0.07 + 0.11 * power))) return;
        void this.w.fx.ringWave(cellCenter(n.position), NUKE_COLOR, 1.3 + 1.3 * power, a, 0.6);
        if (blast) await this.playWave(blast, hits, NUKE_COLOR);
        else for (const e of hits) await this.playEvent(e);
        if (generation !== a.generation) return;
        // The released energy surges into the Force.
        this.w.sound.play('force-gain', { rate: 0.85 });
        this.w.forceFed = true;
        await this.w.fx.mote(core, this.w.force.orbPosition(), NUKE_COLOR, a, 0.55);
        if (force.length) await this.playForce(force);
    }

    /**
     * The broken step, a Nuke's ending: its energy runs on from the marble to
     * the end of the side's track, and the last step tears away, its shards
     * flung out past the track's edge to float there for the rest of the
     * game; the side's emblem moves in to the new end.
     */
    /**
     * Turns a run of squares (`squares`, in turning order) `steps` squares on:
     * their tiles and pieces move together, then each tile goes home and its
     * square takes the element that turned onto it. The ring slides along its
     * squares; a quadrant rotates about its centre.
     */
    private async turnSquares(
        squares: readonly Position[],
        steps: number,
        moves: readonly { from: Position; to: Position }[],
        color: string,
        a: Animator,
        how: 'slide' | 'rotate'
    ): Promise<void> {
        // Runes, Spars and Cores are stones the world keeps by square: rekey them all first, then move them.
        const stones = moves.flatMap(m => {
            const token = this.w.tokens.get(key(m.from));
            return token ? [{ token, from: cellCenter(m.from, RUNE_Y), to: cellCenter(m.to, RUNE_Y), k: key(m.to) }] : [];
        });
        for (const m of moves) this.w.tokens.delete(key(m.from));
        for (const s of stones) this.w.tokens.set(s.k, s.token);
        const tiles = squares.map(p => this.w.board.tiles[key(p)]);
        const home = tiles.map(tile => tile.position.clone());
        const n = home.length;
        this.w.board.hideOutlines();
        // A rotation about the squares' centre, in whichever sense carries each square to the next.
        const centre = home.reduce((c, p) => c.add(p), new THREE.Vector3()).divideScalar(n);
        const v0 = home[0].clone().sub(centre);
        const v1 = home[1 % n].clone().sub(centre);
        const sense = Math.sign(v0.z * v1.x - v0.x * v1.z) || 1;
        const turn = (from: THREE.Vector3, t: number, out: THREE.Vector3) => {
            const angle = sense * (Math.PI / 2) * steps * t;
            const [x, z] = [from.x - centre.x, from.z - centre.z];
            out.set(centre.x + x * Math.cos(angle) + z * Math.sin(angle), from.y, centre.z - x * Math.sin(angle) + z * Math.cos(angle));
        };
        const place = (t: number) => {
            if (how === 'rotate') {
                for (const s of stones) turn(s.from, t, s.token.group.position);
                tiles.forEach((tile, i) => turn(home[i], t, tile.position));
            } else {
                for (const s of stones) s.token.group.position.lerpVectors(s.from, s.to, t);
                tiles.forEach((tile, i) => tile.position.lerpVectors(home[i], home[(i + steps) % n], t));
            }
        };
        const moved = this.w.reducedMotion ? Promise.resolve(true) : a.tween(0.5 + 0.15 * (steps - 1), place, ease.inOutCubic);
        // Atoms slide in their own view (it skips the squares without one).
        await Promise.all([moved, this.w.atoms.slide(moves.map(m => [key(m.from), key(m.to)]), a, this.w.reducedMotion)]);
        place(1);
        for (const s of stones) s.token.group.position.copy(s.to);
        // Each tile goes home to its square, and the square takes the element that has turned onto it.
        tiles.forEach((tile, i) => tile.position.copy(home[i]));
        const regions = this.w.shown?.board.map(row => row.map(c => c.element));
        if (regions) {
            const turned = squares.map(p => regions[p.row][p.col]);
            squares.forEach((p, i) => (regions[p.row][p.col] = turned[(i + n - steps) % n]));
            this.w.board.setRegions(regions);
        }
        for (const m of moves) this.w.fx.sparks(cellCenter(m.to, RUNE_Y + 0.2), color, 4, 0.6, 0.3);
    }

    private async playBreak(b: Axis.GameEventPayload<'Force Step Broken'>): Promise<void> {
        const a = this.w.animator;
        const generation = a.generation;
        const reduced = this.w.reducedMotion;
        const { player, target } = b;
        this.w.callbacks.narrate(`${Axis.sideName(player)} breaks a step off the Force: ${Axis.sideName(player)} now wins at ${target}.`);
        const step = this.w.force.stepPosition(player);
        if (!reduced) {
            if (!(await a.wait(0.12))) return;
            this.w.sound.play('wave', { rate: 0.7, volume: 0.6 });
            await this.w.fx.mote(this.w.force.orbPosition(), step, NUKE_COLOR, a, 0.42);
            if (generation !== a.generation) return;
        }
        this.w.fx.flash(step, '#ffffff', 1.1, 0.25);
        this.w.fx.flash(step, NUKE_COLOR, 2.2, 0.7);
        this.w.fx.sparks(step, NUKE_COLOR, 24, 2.1, 0.75);
        this.w.fx.sparks(step, sideColor(player), 10, 1.3, 0.6);
        this.w.sound.play('void', { rate: 0.62, volume: 0.9 });
        this.w.shake(0.045);
        await this.w.force.breakStep(player, a, reduced);
    }

    /** A Rune, Spar or Core sacrificed in a Nuke: it swells with light and implodes, then `onBreak`. */
    private async implodeToken(k: number, reduced: boolean, onBreak: () => void): Promise<boolean> {
        const a = this.w.animator;
        const token = this.w.tokens.get(k);
        if (token) {
            void token.burst(a, 2.4);
            const swelled = await a.tween(reduced ? 0.1 : 0.32, (_k, t) => token.group.scale.setScalar(1 + 0.35 * ease.outQuad(t)), ease.linear);
            if (!swelled) return false;
            const gone = await a.tween(reduced ? 0.05 : 0.14, (_k, t) => token.group.scale.setScalar(Math.max(0.001, 1.35 * (1 - t))), ease.linear);
            token.group.removeFromParent();
            token.dispose();
            this.w.tokens.delete(k);
            if (!gone) return false;
        }
        onBreak();
        return true;
    }

    /**
     * A wave. A ring leaves the source and eight rays run out in straight
     * lines, the + rays in the Grow color and the × rays in the Hack color.
     * Each passes through the source's own Atoms, which light up as it goes, and
     * stops where the engine says: on a piece it acts on (that effect plays as
     * it arrives), against an enemy Atom as against a wall, or fading quickly at
     * an empty square, the edge or a piece it leaves alone. No ray branches or
     * carries on past its stop.
     */
    private async playWave(wave: WaveShape, effects: Axis.GameEvent[], tint?: string): Promise<void> {
        const a = this.w.animator;
        const { player, position, rays } = wave;
        const color = tint ?? sideColor(player);
        const origin = cellCenter(position);
        this.w.sound.play('wave');
        this.w.fx.flash(origin.clone().setY(TILE_TOP + 0.3), color, 1.3, 0.35);
        void this.w.fx.ringWave(origin, color, 0.9, a, 0.45);
        const byKey = new Map<number, Axis.GameEvent>();
        for (const e of effects) if ('position' in e.payload && e.payload.position) byKey.set(key(e.payload.position), e);
        await Promise.all(rays.map(ray => this.playRay(position, ray, byKey, !!wave.nova)));
        // Anything no ray reached (there shouldn't be any) still plays, so the scene stays honest.
        for (const e of byKey.values()) await this.playEvent(e);
    }

    private async playRay(source: Position, ray: Axis.WaveRay, effects: Map<number, Axis.GameEvent>, nova = false): Promise<void> {
        const color = rayColor(ray, nova);
        const through = conducted(ray);
        const strong = ray.end === 'effect' || ray.end === 'blocked' || through > 0;
        // A ray that wraps runs in stretches: off one edge, back in at the other.
        const legs = rayLegs(source, ray);
        const { from, to } = legs[legs.length - 1];
        // How far along the ray its head reaches each Core or Atom it passes through.
        const step = Math.hypot(ray.direction.row, ray.direction.col) * CELL;
        const marks = ray.path.slice(0, through).map((_, i) => (i + 1) * step);
        let next = 0;
        for (const leg of legs) {
            const arrived = await this.w.fx.ray(leg.from, leg.to, color, this.w.animator, {
                seconds: (legs.length > 1 ? 0.03 : 0.06) + 0.13 * (leg.length / CELL),
                width: strong ? 0.085 : 0.055,
                strength: strong ? 1 : 0.55,
                fade: strong ? 0.3 : 0.14,
                onHead: k => {
                    // Each piece that conducts it lights as the ray's head passes.
                    const along = leg.start + k * leg.length;
                    while (next < marks.length && along >= marks[next] - 1e-6) {
                        const p = ray.path[next++];
                        this.w.atoms.energize(key(p), 1.8);
                        this.w.fx.flash(cellCenter(p, ATOM_CORE_Y), color, 0.9, 0.28);
                    }
                },
            });
            if (!arrived) return;
        }
        const stop = ray.path.at(-1);
        if (ray.end === 'effect' && stop) {
            const effect = effects.get(key(stop));
            effects.delete(key(stop));
            if (effect) await this.playEvent(effect);
        } else if (ray.end === 'blocked' && stop) {
            // An enemy Atom stops it dead, like a wall: sparks thrown back, the Atom untouched.
            const back = from.clone().sub(to).setY(0).normalize();
            const at = to.clone().setY(TILE_TOP + 0.24);
            this.w.atoms.energize(key(stop), 1.2);
            this.w.fx.flash(at, color, 1.2, 0.25);
            this.w.fx.sparks(at, color, 12, 1.8, 0.4, back);
            this.w.sound.play('dice-hit', { volume: 0.55, rate: 0.7 });
        } else if (ray.end === 'unaffected' && stop) {
            this.w.fx.flash(cellCenter(stop, RUNE_Y + 0.15), color, 0.6, 0.2);
        }
    }

    /**
     * The Force moves: any square that moved it flares and sends a streak to
     * the marble (unless energy already flew there), the marble waves and
     * runs notch by notch with a tick at each, lands, and then the track says
     * what changed: a side taking the lead sends a wave to its rack; reaching
     * an end blazes.
     */
    private async playForce(moves: ForceMoved[]): Promise<void> {
        const a = this.w.animator;
        const generation = a.generation;
        const last = moves[moves.length - 1].payload;
        const from = this.w.force.current;
        const to = last.to;
        const target = this.w.force.forceTarget;
        const toward: PlayerSide = to > from ? 'light' : 'dark';
        const color = forceColor(toward);
        this.w.callbacks.narrate(`Force ${to === 0 ? 'back to 0' : `${Math.abs(to)} toward ${to > 0 ? 'Light' : 'Dark'}`}.`);
        if (!this.w.forceFed) {
            const streaks: Promise<void>[] = [];
            for (const m of moves) {
                if (!m.payload.position) continue;
                const at = cellCenter(m.payload.position, RUNE_Y + 0.25);
                this.w.fx.flash(at, color, 1.1, 0.35);
                streaks.push(this.w.fx.mote(at, this.w.force.orbPosition(), color, a, 0.45));
            }
            await Promise.all(streaks);
            if (generation !== a.generation) return;
        }
        this.w.forceFed = false;
        const steps = Math.abs(to - from);
        this.w.sound.play('force-move', { rate: 1 + Math.min(0.3, (Math.abs(to) / Math.max(1, target)) * 0.3) });
        const moved = await this.w.force.moveTo(to, a, {
            cross: v => {
                this.w.sound.play('force-tick', { rate: 1 + (Math.abs(v) / Math.max(1, target)) * 0.6 });
                if (v === 0) this.w.fx.flash(this.w.force.orbPosition(), '#ffffff', 1.3, 0.3);
            },
            land: v => {
                this.w.sound.play('force-arrive', { rate: 1 + (Math.abs(v) / Math.max(1, target)) * 0.25, volume: Math.min(1, 0.7 + steps * 0.1) });
                const at = this.w.force.orbPosition();
                this.w.fx.flash(at, color, 1.2 + Math.min(3, steps) * 0.3, 0.4);
                this.w.fx.sparks(at, color, 6 + Math.min(4, steps) * 4, 1.1 + steps * 0.15, 0.45);
            },
        });
        if (!moved) return;
        this.w.callbacks.forceShown?.(to);
        const before = Math.sign(from);
        const after = Math.sign(to);
        if (Math.abs(to) >= target) {
            // Forcebreak: the marble reaches the end, and the end blazes.
            const side: PlayerSide = to > 0 ? 'light' : 'dark';
            this.w.force.win(side);
            this.w.sound.play('force-victory');
            const end = this.w.force.endPosition(side);
            this.w.fx.flash(end, forceColor(side), 2.1, 0.8);
            this.w.fx.sparks(end, forceColor(side), 24, 2.2, 0.9);
            void this.w.fx.ringWave(end.clone().setY(0.42), forceColor(side), 1.4, a, 0.7);
            this.w.environment.surge(forceColor(side), 0.55);
            await a.wait(0.35);
        } else if (after !== 0 && after !== before) {
            // A side takes the lead: a wave runs from the marble to its rack.
            const side: PlayerSide = after > 0 ? 'light' : 'dark';
            this.w.force.seize(side);
            this.w.sound.play('force-shift');
            const rack = this.w.layout.rack[side].clone().setY(RACK_TOP + 0.3);
            void this.w.fx.mote(this.w.force.orbPosition(), rack, forceColor(side), a, 0.5).then(() => {
                this.w.dice.flareRack(side);
                this.w.fx.flash(rack, forceColor(side), 2.2, 0.5);
            });
            if (this.w.force.leadByForce) this.w.callbacks.forceNotice?.(`${side === 'light' ? 'Light' : 'Dark'} seizes the Force`, side);
        } else if (after === 0 && before !== 0) {
            this.w.callbacks.forceNotice?.('The Force is even', null);
        }
    }

    /** A debug animation preview: the track alone plays a move, then returns to the game's value. The game is not touched. */
    async playDemo(demo: ForceDemo): Promise<void> {
        if (this.w.running || this.w.demoing) return;
        this.w.demoing = true;
        const a = this.w.animator;
        const real = this.w.force.current;
        const target = this.w.force.forceTarget;
        const clamp = (v: number) => Math.max(-target, Math.min(target, v));
        // A move of n notches from the game's value, turned back if it would run off the end.
        const step = (n: number): [number, number] => {
            const dir = real >= 0 ? 1 : -1;
            const to = Math.abs(real + n * dir) > target ? real - n * dir : real + n * dir;
            return [real, clamp(to)];
        };
        const [from, to]: [number, number] =
            demo === 'one' ? step(1) : demo === 'two' ? step(2) : demo === 'cross' ? [-1, 1] : demo === 'seize' ? [0, -1] : [target - 2, target];
        try {
            this.w.force.setValue(from);
            this.w.callbacks.forceShown?.(from);
            if (!(await a.wait(0.3))) return;
            this.w.forceFed = true;
            const player: PlayerSide = to > from ? 'light' : 'dark';
            await this.playForce([{ type: 'Force Moved', payload: { player, from, to, cause: 'pull' } } as ForceMoved]);
            await a.wait(1.4);
        } finally {
            this.w.forceFed = false;
            this.w.demoing = false;
            if (!this.w.running) {
                this.w.force.setValue(this.w.shown?.force ?? real);
                this.w.callbacks.forceShown?.(this.w.shown?.force ?? real);
            }
        }
    }

    /** Animates one engine event and updates the scene's model to match it. */
    private async playEvent(e: Axis.GameEvent): Promise<void> {
        const a = this.w.animator;
        const side = (s: PlayerSide) => Axis.sideName(s);
        const sfx = (cue: SoundCue, options?: PlayOptions) => this.w.sound.play(cue, options);
        switch (e.type) {
            case 'Game Started':
                return;
            case 'Cycle Started': {
                const { cycle, lead } = e.payload;
                this.cycleLead = lead;
                // The Force decides who leads; say so, since it changes from cycle to cycle.
                const force = this.w.force.current;
                const why =
                    this.w.shown?.options.leadRule === 'alternate' || cycle === 1
                        ? ''
                        : force !== 0
                          ? ` · the Force favors ${side(lead)}`
                          : ' · the Force is even';
                this.w.callbacks.banner(`Cycle ${cycle}`, `${side(lead)} leads${why}`);
                sfx('cycle-start');
                if (why.includes('favors')) {
                    // The Force hands over the lead: a wave from the marble to the leader's rack.
                    const rack = this.w.layout.rack[lead].clone().setY(RACK_TOP + 0.3);
                    this.w.force.seize(lead);
                    void this.w.fx.mote(this.w.force.orbPosition(), rack, forceColor(lead), a, 0.55).then(() => this.w.dice.flareRack(lead, 1.2));
                }
                this.w.callbacks.narrate(`Cycle ${cycle}: ${side(lead)} leads.`);
                await a.wait(0.5);
                return;
            }
            case 'Dice Rolled': {
                const { cycle, faces, horizon } = e.payload;
                const options = this.w.shown?.options;
                // Under the Horizon the cycle plays the dice its ledge showed: they come in from there, and the next cycle's rise in their place.
                const underHorizon = options?.horizon === 'on';
                const fromHorizon = underHorizon && cycle > 1;
                this.w.callbacks.narrate(fromHorizon ? 'The Horizon’s dice come into play…' : 'Rolling the dice…');
                await this.w.dice.roll(faces, a, this.w.reducedMotion, fromHorizon);
                this.w.callbacks.narrate(`${fromHorizon ? 'In play' : 'Rolled'}: ${faces.map(Axis.faceName).join(', ')}.`);
                if (underHorizon) {
                    const next = options?.leadRule === 'alternate' ? (this.cycleLead === 'light' ? 'dark' : 'light') : null;
                    await this.w.dice.riseHorizon(horizon, next, a, this.w.reducedMotion);
                    this.w.callbacks.narrate(
                        horizon.length ? `On the Horizon for cycle ${cycle + 1}: ${horizon.map(Axis.faceName).join(', ')}.` : 'The last cycle: nothing on the Horizon.'
                    );
                }
                await a.wait(0.25);
                return;
            }
            case 'Die Picked': {
                const { player, dieId, face, forced } = e.payload;
                // Straight off the roll, a die is taken as it is played.
                const played = this.w.shown?.options.dice === 'roll';
                this.w.callbacks.narrate(
                    forced
                        ? `${side(player)} takes ${Axis.faceName(face)}: no choice left.`
                        : `${side(player)} ${played ? 'plays' : 'picks'} ${Axis.faceName(face)}.`
                );
                sfx('die-pick');
                await this.w.dice.pick(dieId, player, a, this.w.reducedMotion);
                if (this.w.dice.trayCount === 0) this.w.focusGoal = 1;
                return;
            }
            case 'Piece Seeded': {
                // A Seed's piece, by the allies around it, drawing their energy in.
                const { player, position, tier, dieId, element, wild, allies } = e.payload;
                const made = `${/^[AEIOU]/.test(TIER_NAME[tier]) ? 'an' : 'a'} ${TIER_NAME[tier]}`;
                const n = allies.length;
                this.w.callbacks.narrate(
                    `${side(player)} seeds ${made} on ${Axis.coordName(position)} with ${wild ? 'a Wild' : Axis.faceName(element)}: ${n ? `${n} ${n === 1 ? 'ally draws' : 'allies draw'} in` : 'no allies around it'}.`
                );
                // The die flies to the square and turns into the piece.
                const to = cellCenter(position, RUNE_Y);
                const at = cellCenter(position, RUNE_Y + 0.3);
                const atom = tier === 'atom';
                const token = atom ? null : new RuneToken(this.w.kit, player, tier);
                if (token) {
                    token.group.position.copy(to);
                    token.group.scale.setScalar(0.001);
                    token.group.visible = false;
                    this.w.runes.add(token.group);
                }
                this.w.tokens.get(key(position))?.group.removeFromParent();
                if (token) this.w.tokens.set(key(position), token);
                else this.w.tokens.delete(key(position));
                this.w.dice.markSpent(dieId, 'seed');
                if (!(await this.w.dice.spend(dieId, at, a, this.w.reducedMotion, 0.5))) return;
                // Each ally's light flows in to the square (from beyond the edge, for one across it), and the piece forms of it.
                if (allies.length) {
                    const color = sideColor(player);
                    const flows = allies.map((p, i) => {
                        const from = cellCenter(nearSide(position, p), RUNE_Y + 0.3);
                        this.w.fx.flash(cellCenter(p, RUNE_Y + 0.3), SEED_COLOR, 0.8, 0.3);
                        return this.w.fx.mote(from, at, color, a, this.w.reducedMotion ? 0.12 : 0.38 + i * 0.04);
                    });
                    await Promise.all(flows);
                }
                sfx('seed', atom ? { rate: 0.8 } : undefined);
                if (atom) {
                    // An Atom gathers where the light met, as one grown from a Core does.
                    const k = key(position);
                    this.w.atoms.add(k, player, 0);
                    this.w.environment.surge(sideColor(player), 0.45);
                    this.w.fx.flash(cellCenter(position, ATOM_CORE_Y), sideColor(player), 2.6, 0.55);
                    this.w.fx.sparks(cellCenter(position, ATOM_CORE_Y), sideColor(player), 22, 2.3, 0.8);
                    void this.w.fx.ringWave(to, SEED_COLOR, 1.2, a, 0.55);
                    await this.w.atoms.grow(k, a, this.w.reducedMotion);
                    return;
                }
                if (!token) return;
                const glow = wild ? PALETTE.wild : PALETTE[element];
                token.group.visible = true;
                this.w.fx.flash(at, glow, 1.5, 0.35);
                void this.w.fx.ringWave(to, wild ? PALETTE.wild : '#ffffff', 0.6, a, 0.4);
                this.w.fx.sparks(at, sideColor(player), 10, 1.4, 0.45);
                // The piece forms out of the die's light: it swells into place with a half turn.
                const grew = await a.tween(this.w.reducedMotion ? 0.12 : 0.34, (_k, t) => {
                    token.group.scale.setScalar(Math.max(0.001, ease.outBack(t)));
                    if (!this.w.reducedMotion) token.group.rotation.y = (1 - t) * Math.PI * 0.6;
                }, ease.linear);
                token.group.scale.setScalar(1);
                token.group.rotation.y = 0;
                if (!grew) return;
                return;
            }
            case 'Die Used': {
                // A die used on your piece flies into it and is absorbed; the Grow, and the rays its tier sends, follow.
                const { player, dieId, face, position, use, tier } = e.payload;
                const mark = useMark(use, tier);
                const what = tier === 'atom' ? 'the Atom fires rays that warp' : tierChange('grow', tier);
                this.w.callbacks.narrate(`${side(player)} grows ${Axis.coordName(position)} with ${Axis.faceName(face)}: ${what}.`);
                const at = cellCenter(position, tier === 'atom' ? ATOM_CORE_Y : RUNE_Y + 0.25);
                sfx('wave', { rate: 1.35, volume: 0.7 });
                this.w.dice.markSpent(dieId, use);
                if (!(await this.w.dice.spend(dieId, at, a, this.w.reducedMotion, 0.48))) return;
                this.w.fx.flash(at, FACE_GLOW[face], 1.3, 0.3);
                void this.w.fx.ringWave(cellCenter(position), markColor(mark) ?? '#ffffff', 0.75, a, 0.4);
                return;
            }
            case 'Piece Grown': {
                if (e.payload.to === 'spar' || e.payload.to === 'core') {
                    // A Rune lights up into a Spar; a Spar charges into a Core.
                    const token = this.w.tokens.get(key(e.payload.position));
                    if (!token) return;
                    const core = e.payload.to === 'core';
                    const at = cellCenter(e.payload.position, RUNE_Y + (core ? 0.46 : 0.2));
                    this.w.fx.sparks(at, FX_COLOR.grow, core ? 18 : 14, 1.8, 0.6);
                    this.w.fx.flash(at, FX_COLOR.grow, core ? 1.8 : 1.4);
                    sfx('grow', { rate: (core ? 0.85 : 0.95) + Math.random() * 0.1 });
                    await token.flipTo(e.payload.to, a);
                    return;
                } else {
                    // A Core rises into an Atom.
                    const { player: owner, position } = e.payload;
                    const forged = e.payload.cause === 'direct';
                    const k = key(position);
                    const token = this.w.tokens.get(k);
                    const color = sideColor(owner);
                    const at = cellCenter(position, ATOM_CORE_Y);
                    this.w.callbacks.narrate(
                        forged
                            ? `${Axis.coordName(position)} grows into an Atom for ${side(owner)}, and it waves!`
                            : `${Axis.coordName(position)} grows into an Atom for ${side(owner)}!`
                    );
                    // Anticipation: the piece draws its light in and rises.
                    sfx('grow', { rate: 0.72 });
                    if (token) {
                        void token.burst(a, 2.6);
                        const rose = await a.tween(
                            0.24,
                            (_k, t) => {
                                token.group.position.y = RUNE_Y + (this.w.reducedMotion ? 0 : 0.14 * ease.outQuad(t));
                                token.group.scale.setScalar(1 - 0.25 * t);
                            },
                            ease.linear
                        );
                        if (!rose) return;
                        token.group.removeFromParent();
                        token.dispose();
                        this.w.tokens.delete(k);
                    }
                    // Impact: the Atom shoots up where the piece stood, and the machinery answers.
                    this.w.atoms.add(k, owner, 0);
                    sfx('atom', { rate: 0.9 });
                    this.w.environment.surge(color, 0.45);
                    this.w.fx.flash(at, color, 2.6, 0.55);
                    this.w.fx.sparks(at, color, 22, 2.3, 0.8);
                    void this.w.fx.ringWave(cellCenter(position), color, 1.2, a, 0.55);
                    await this.w.atoms.grow(k, a, this.w.reducedMotion);
                    return;
                }
            }
            case 'Ring Orbited': {
                // The ring turns: a light runs round it clockwise, and its tiles turn one square on, carrying their pieces;
                // the territories are drawn again where they land.
                this.w.callbacks.narrate('The ring turns.');
                sfx('warp', { rate: 0.55, volume: 0.7 });
                Axis.RING.forEach((p, i) => {
                    void a.wait(i * 0.035).then(ok => {
                        if (ok) this.w.fx.flash(cellCenter(p, TILE_TOP + 0.05), ORBIT_COLOR, 0.95, 0.4);
                    });
                });
                await this.turnSquares(Axis.RING, 1, e.payload.moves, ORBIT_COLOR, a, 'slide');
                return;
            }
            case 'Quadrant Spun': {
                // A Spin: the quadrant's four tiles turn about its centre, a quarter or a half turn, carrying their pieces;
                // the piece's wave (the next event) goes out from where it lands.
                const { player, squares, turns, moves, to, tier } = e.payload;
                this.w.callbacks.narrate(`${Axis.sideName(player)} spins: the ${TIER_NAME[tier]} acts from ${Axis.coordName(to)}.`);
                sfx('warp', { rate: turns === 2 ? 0.5 : 0.65, volume: 0.7 });
                for (const p of squares) this.w.fx.flash(cellCenter(p, TILE_TOP + 0.05), SPIN_COLOR, 0.9, 0.35);
                await this.turnSquares(squares, turns, moves, SPIN_COLOR, a, 'rotate');
                return;
            }
            case 'Atom Pulled': {
                // A ray reached your Atom, which can't rise: its energy runs to the Force instead.
                const at = cellCenter(e.payload.position, ATOM_CORE_Y);
                this.w.fx.flash(at, FORCE_COLOR, 1.2, 0.3);
                this.w.atoms.energize(key(e.payload.position), 1.4);
                this.w.sound.play('force-gain', { rate: 1.2, volume: 0.6 });
                this.w.forceFed = true;
                await this.w.fx.mote(at, this.w.force.orbPosition(), FORCE_COLOR, a, 0.45);
                return;
            }
            case 'Force Step Broken':
                // Played after its Nuke; reached here only out of order.
                await this.playBreak(e.payload);
                return;
            case 'Atom Nuked': {
                // Played by `playNuke`; reached here only out of order, so the board just catches up.
                const k = key(e.payload.position);
                this.w.atoms.remove(k);
                this.w.tokens.get(k)?.group.removeFromParent();
                this.w.tokens.delete(k);
                return;
            }
            case 'Turn Passed':
                this.w.callbacks.narrate(`${side(e.payload.player)} has no move and passes.`);
                await a.wait(0.3);
                return;
            case 'Piece Hacked': {
                if (e.payload.from === 'atom') {
                    // A ray splits an enemy Atom: it falls back to the tile as a Core.
                    const { player, owner, position } = e.payload;
                    const fallen = 'core';
                    const k = key(position);
                    const at = cellCenter(position, ATOM_CORE_Y);
                    const to = cellCenter(position, RUNE_Y);
                    this.w.callbacks.narrate(`${side(player)} hacks ${side(owner)}'s Atom on ${Axis.coordName(position)}: Atom → ${TIER_NAME[fallen]}.`);
                    sfx('void', { rate: 1.18, volume: 0.8 });
                    this.w.environment.surge(FX_COLOR.hack, 0.3);
                    this.w.fx.flash(at, sideColor(owner), 2.2, 0.35);
                    this.w.fx.sparks(at, sideColor(owner), 24, 2.4, 0.7);
                    void this.w.fx.ringWave(cellCenter(position), FX_COLOR.hack, 0.9, a, 0.45);
                    this.w.atoms.remove(k);
                    const token = new RuneToken(this.w.kit, owner, fallen);
                    const drop = this.w.reducedMotion ? 0 : 0.55;
                    token.group.position.copy(to).setY(RUNE_Y + drop);
                    this.w.runes.add(token.group);
                    this.w.tokens.get(k)?.group.removeFromParent();
                    this.w.tokens.set(k, token);
                    const fell = await a.tween(0.3, k2 => (token.group.position.y = RUNE_Y + drop * (1 - k2)), ease.inQuad);
                    if (!fell) return;
                    token.group.position.copy(to);
                    sfx('hack', { rate: 0.85 });
                    void this.w.fx.ringWave(to, sideColor(owner), 0.6, a, 0.35);
                    return;
                } else if (e.payload.from === 'core') {
                    // A Core is struck back into a Spar.
                    const { position } = e.payload;
                    const token = this.w.tokens.get(key(position));
                    const at = cellCenter(position, RUNE_Y + 0.46);
                    void this.w.fx.cross(cellCenter(position), FX_COLOR.hack, a, 0.8);
                    this.w.fx.flash(at, FX_COLOR.hack, 1.5);
                    sfx('hack', { rate: 0.92 });
                    if (token) await token.flipTo('spar', a);
                    return;
                } else if (e.payload.from === 'spar') {
                    // A Spar drops to a Rune.
                    const { position } = e.payload;
                    const token = this.w.tokens.get(key(position));
                    const at = cellCenter(position, RUNE_Y + 0.2);
                    void this.w.fx.cross(cellCenter(position), FX_COLOR.hack, a, 0.8);
                    this.w.fx.flash(at, FX_COLOR.hack, 1.3);
                    sfx('hack');
                    if (token) await token.flipTo('rune', a);
                    return;
                } else {
                    const { position } = e.payload;
                    const k = key(position);
                    const token = this.w.tokens.get(k);
                    const at = cellCenter(position, RUNE_Y);
                    this.w.callbacks.narrate(`Hack at ${Axis.coordName(position)}: the Rune is voided!`);
                    sfx('void', { rate: 0.92 + Math.random() * 0.16 });
                    this.w.environment.surge(FX_COLOR.hack, 0.35);
                    if (token) {
                        this.w.fx.shatter(at, [token.kit.materials[token.owner][0], token.kit.materials[token.owner][2]], FX_COLOR.hack);
                        token.group.removeFromParent();
                        token.dispose();
                        this.w.tokens.delete(k);
                    }
                    return;
                }
            }
            case 'Force Moved':
                await this.playForce([e]);
                return;
            case 'Dice Pulled': {
                const { player, dieIds, faces, force, element, position, tier } = e.payload;
                if (position && tier && tier !== 'atom') {
                    // Spending a piece (`pull: piece`): the die flies into it (where it rests, or where a drag
                    // let it go), the piece flies to its side's Pull socket and stays there as a ghost, and its
                    // light streams from the socket into the Force.
                    const k = key(position);
                    const token = this.w.tokens.get(k);
                    const reduced = this.w.reducedMotion;
                    const at = (token ? token.group.position.clone() : cellCenter(position, RUNE_Y)).add(new THREE.Vector3(0, 0.25, 0));
                    this.w.callbacks.narrate(`${side(player)} pulls the ${TIER_NAME[tier]} off ${Axis.coordName(position)}: +${force} Force.`);
                    await Promise.all(
                        dieIds.map((dieId, i) =>
                            this.w.dice.spend(dieId, at, a, reduced, 0.5 + i * 0.08).then(ok => {
                                if (ok) this.w.fx.flash(at, FACE_GLOW[faces[i]], 1.1, 0.3);
                            })
                        )
                    );
                    sfx('force-gain');
                    const socket = this.w.sockets.position(player);
                    if (token) {
                        void token.burst(a, 1.6);
                        const start = token.group.position.clone();
                        await a.tween(reduced ? 0.12 : 0.55, (u, t) => {
                            token.group.position.lerpVectors(start, socket, u);
                            token.group.position.y += reduced ? 0 : Math.sin(t * Math.PI) * 0.8;
                            token.group.scale.setScalar(1 - 0.4 * u);
                        }, ease.inOutCubic);
                        token.group.removeFromParent();
                        token.dispose();
                        this.w.tokens.delete(k);
                    }
                    this.w.fx.flash(socket, FORCE_COLOR, 1.6, 0.4);
                    this.w.sockets.addGhost(player, tier as StoneTier);
                    await this.w.fx.mote(socket, this.w.force.orbPosition(), FORCE_COLOR, a, 0.45);
                    this.w.forceFed = true;
                    return;
                }
                // The die flies into the Force's marble, is absorbed, and pulls it toward its side.
                const from = element && faces[0] === 'wild' ? ` (${Axis.faceName(element)})` : '';
                this.w.callbacks.narrate(`${side(player)} pulls the Force ${force} with ${faces.map(Axis.faceName).join(' and ')}${from}.`);
                // A Pull draws on the element's squares: they flare as the die goes in.
                if (element) void this.w.board.flare(element, a);
                const orb = this.w.force.orbPosition();
                sfx('force-gain');
                this.w.forceFed = true;
                await Promise.all(
                    dieIds.map((dieId, i) =>
                        this.w.dice.spend(dieId, orb, a, this.w.reducedMotion, 0.6 + i * 0.08).then(ok => {
                            if (ok) this.w.fx.flash(orb, FACE_GLOW[faces[i]], 1.1, 0.3);
                        })
                    )
                );
                return;
            }
            case 'Cycle Ended':
                this.w.focusGoal = 0;
                await this.w.dice.gather(a, this.w.reducedMotion);
                return;
            case 'Game Ended': {
                const { winner, reason, atoms, ending, line } = e.payload;
                const how = reason === 'atommate' ? 'Atommate' : reason === 'forcebreak' ? 'Forcebreak' : 'Atoms';
                // By Atoms: what ended it, and the count.
                const tally = atoms ? `${atoms.light}–${atoms.dark}` : '';
                const why = reason === 'atoms' && ending ? ENDING_TEXT[ending] : '';
                if (winner === 'draw') {
                    this.w.callbacks.narrate(why ? `${why}. Atoms ${tally}: the game is a draw.` : 'The game is a draw.');
                    if (why) this.w.callbacks.banner('Draw', `Atoms ${tally} · ${why}`);
                } else {
                    this.w.callbacks.narrate(why ? `${why}. ${side(winner)} wins by Atoms, ${tally}!` : `${side(winner)} wins by ${how}!`);
                }
                sfx(winner !== 'draw' && (this.w.humanSide === null || winner === this.w.humanSide) ? 'win' : 'lose');
                this.w.environment.setProgress(1);
                if (winner !== 'draw') {
                    this.w.environment.surge(sideColor(winner), 1);
                    this.w.callbacks.banner(`${side(winner)} wins`, why ? `by Atoms · ${tally} · ${why}` : `by ${how}`);
                    for (const [k, token] of this.w.tokens) {
                        if (token.owner !== winner) continue;
                        const at = cellCenter({ row: Math.floor(k / 4), col: k % 4 }, RUNE_Y + 0.2);
                        this.w.fx.sparks(at, sideColor(winner), 16, 2.6, 0.9);
                        void token.burst(a, 2.5);
                    }
                    // The winner's Atoms blaze.
                    this.w.atoms.celebrate(winner, reason === 'atoms' ? 3.2 : 2);
                    for (const k of this.w.atoms.keysOf(winner)) {
                        this.w.fx.sparks(cellCenter({ row: Math.floor(k / 4), col: k % 4 }, ATOM_CORE_Y), sideColor(winner), 14, 2.2, 0.9);
                    }
                    if (reason === 'atommate' && line) {
                        // Atommate: light runs down the line of four Atoms, end to end, and each one blazes.
                        const color = sideColor(winner);
                        for (const p of line) this.w.atoms.energize(key(p), 3.4);
                        void this.w.fx.beam(cellCenter(line[0], ATOM_CORE_Y), cellCenter(line[3], ATOM_CORE_Y), color, a, { width: 0.16, seconds: 0.7, y: ATOM_CORE_Y });
                        for (const p of line) this.w.fx.flash(cellCenter(p, ATOM_CORE_Y), color, 2.4, 0.5);
                    } else if (reason !== 'atoms') {
                        this.w.fx.flash(this.w.force.orbPosition(), sideColor(winner), 3, 0.9);
                    }
                }
                await a.wait(1.4);
                return;
            }
        }
    }

    // ─── Snapping ───────────────────────────────────────────────────────────

    /** Makes the scene match `state` with no animation. `withoutDice` leaves the tray empty for a roll. */
}

/**
 * Where a Seed's ally lies as seen from its square: the ally's own square,
 * or, for a neighbour across an edge (round the board), the square just past
 * that edge, so its light comes in the way the preview's arrow runs.
 */
function nearSide(square: Position, ally: Position): Position {
    const step = (from: number, to: number) => {
        const d = (((to - from) % 4) + 4) % 4;
        return d === 3 ? -1 : d;
    };
    const row = step(square.row, ally.row);
    const col = step(square.col, ally.col);
    // Further off than a neighbour (on its element, across the board): straight from where it stands.
    if (Math.abs(row) > 1 || Math.abs(col) > 1) return ally;
    return { row: square.row + row, col: square.col + col };
}
