import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Meridian, PlayerSide, Position } from 'axis-models';
import { BoardView, CellMark } from './board-view';
import { CRACK_COLOR, effectMark, Mark, markColor, useMark } from './mark-colors';
import { ATOM_CORE_Y, AtomView } from './atom-view';
import { DiceView } from './dice-view';
import { CelestialEnvironment, WorldEnvironment } from './environment';
import { CrackView } from './crack-view';
import { AbyssEnvironment } from './environment-abyss';
import { worldTheme } from './theme';
import { Fx } from './fx';
import { CELL, cellCenter, computeLayout, Layout, RACK_TOP, RUNE_Y, TILE_TOP } from './layout';
import { FACE_GLOW } from './piece-textures';
import { RayLine, RayPreview } from './ray-preview';
import { ForceView } from './force-view';
import { ForceDemo, forceTuning } from './force-tuning';
import { RuneKit, RuneToken, StoneTier } from './rune-view';
import { PlayOptions, SoundBank, SoundCue } from './sound';
import { FX_COLOR, glowTexture, markerTexture, PALETTE, ringTexture } from './textures';
import { Animator, ease } from './tween';

export interface WorldCallbacks {
    /** True from the moment a change is queued until its animation has played. */
    busy(busy: boolean): void;
    hoverCell(position: Position | null): void;
    /** A tap or click on a square, or off the board (null). */
    tapCell(position: Position | null): void;
    tapDie(dieId: number): void;
    /** The pointer is over a die (null: over none). */
    hoverDie(dieId: number | null): void;
    /** A die is picked up to drag; false when it can't be dragged now. */
    dragStart(dieId: number): boolean;
    /** The dragged die is let go over `position` (null: off the board); `onTray` over the dice tray, `onForce` over the Force track. */
    dragEnd(position: Position | null, onTray: boolean, onForce: boolean): void;
    /** While a die is dragged: whether it is held over the Force track. */
    dragOverForce(over: boolean): void;
    /** A tap or click on the Force track (a Pull). */
    tapForce(): void;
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

type ForceMoved = Extract<Meridian.MeridianEvent, { type: 'Force Moved' }>;

/** A change for the world to play: the engine's events and the state they lead to. */
export interface WorldChange {
    kind: 'action' | 'start' | 'undo';
    to: Meridian.State;
    events: Meridian.MeridianEvent[];
}

export interface Preview {
    ghost: { position: Position; owner: PlayerSide; tier: StoneTier } | null;
    effects: Meridian.CellEffect[];
    force: number | null;
    /** The pulse the move would fire, ray by ray. */
    pulse?: PulseShape | null;
    /** The Atom a Warp would sacrifice. */
    consumed?: Position | null;
}

/** A pulse: who fired it, from where, and each ray's path and end. */
export interface PulseShape {
    player: PlayerSide;
    position: Position;
    rays: Meridian.PulseRay[];
}

export interface Interaction {
    marks: Map<number, CellMark>;
    markColor: string;
    hovered: Position | null;
    armed: Meridian.Element | null;
    clickableDice: Set<number>;
    /** The dice chosen, and the ones the previewed move would spend: they rise and glow. */
    litDice: number[];
    preview: Preview | null;
    /** Your Atoms a Warp could sacrifice. */
    warps?: ReadonlySet<number>;
    /**
     * In the draft, the pool die in focus and the side drafting it. Its rack
     * is the bright guide; the squares it could play are only a faint hint.
     */
    draft?: { side: PlayerSide; dieId: number } | null;
    /** While a die that can Pull is dragged: the side pulling. The Force track is a drop target. */
    pullDrop?: PlayerSide | null;
}

const key = (p: Position) => p.row * 4 + p.col;
/** How high a dragged die is held over the table: above every piece. */
const DRAG_Y = TILE_TOP + 1.0;
/** How far (px) a press on a die must travel before it becomes a drag. */
const DRAG_START = 10;
const NO_KEYS: ReadonlySet<number> = new Set();

/** What a die does to the piece it lands on, as the narration says it: the action, then its result. */
const USE_VERB: Record<Meridian.DieUse, string> = {
    evolve: 'evolves',
    attack: 'attacks',
    strike: 'strikes from',
};
const USE_RESULT: Partial<Record<Mark, string>> = {
    'evolve-rune': 'Rune → Gem',
    'evolve-gem': 'Gem → Atom',
    'attack-atom': 'Atom → Gem',
    'attack-gem': 'Gem → Rune',
    'attack-rune': 'the Rune breaks',
};

/** What ended a game decided by Atoms, as the banner says it. */
const ENDING_TEXT: Record<Meridian.Ending, string> = {
    supply: 'A supply ran out',
    'full-board': 'The board is full',
    'cycle-cap': 'The last cycle is over',
    deadlock: 'No one can act',
};

/** An event a pulse caused, which follows its Pulse Fired. */
const isPulseEffect = (e: Meridian.MeridianEvent): boolean =>
    ((e.type === 'Piece Evolved' || e.type === 'Piece Attacked' || e.type === 'Piece Cracked') && e.payload.cause === 'pulse') || (e.type === 'Force Moved' && e.payload.cause === 'attack');

/** The ray's color: the orthogonal (+) rays Evolve, the diagonal (×) rays Attack. */
const rayColor = (ray: Meridian.PulseRay): string => (ray.direction.row === 0 || ray.direction.col === 0 ? FX_COLOR.evolve : FX_COLOR.attack);

/** How many of the pulser's Atoms a ray passed through (every square on its path but the one it stopped on). */
const conducted = (ray: Meridian.PulseRay): number => (ray.end === 'edge' ? ray.path.length : Math.max(0, ray.path.length - 1));

/**
 * Where a ray's light should stop, in world (x, z): short of an enemy Atom's
 * face, on a Rune, at an empty square's centre, or at the board's edge. A ray
 * that wraps is measured as if the board went on past its edges (see
 * `rayLegs`), so its end may lie off the board.
 */
function rayEnd(source: Position, ray: Meridian.PulseRay, out = new THREE.Vector3()): THREE.Vector3 {
    const n = ray.path.length;
    const last = { row: source.row + ray.direction.row * n, col: source.col + ray.direction.col * n };
    out.copy(cellCenter(last));
    const len = Math.hypot(ray.direction.row, ray.direction.col);
    const dx = ray.direction.col / len;
    const dz = ray.direction.row / len;
    if (ray.end === 'edge') {
        // Off the board: run on to the edge of the last square (a stub when nothing conducted it).
        const reach = (CELL / 2) * Math.max(Math.abs(ray.direction.row), Math.abs(ray.direction.col)) * len;
        return out.set(out.x + dx * reach, out.y, out.z + dz * reach);
    }
    const back = ray.end === 'blocked' ? 0.34 : ray.end === 'empty' ? 0 : 0.16;
    return out.set(out.x - dx * back, out.y, out.z - dz * back);
}

/** Half the board's width: the squares' edges on each side of its centre. */
const BOARD_HALF = 2 * CELL;

/** One straight stretch of a ray, from `start` along the whole ray. A ray that wraps round an edge runs as two or three. */
interface RayLeg {
    from: THREE.Vector3;
    to: THREE.Vector3;
    start: number;
    length: number;
}

/**
 * A ray as straight stretches on the board. Laid out as if the board went on
 * past its edges, it is cut where it leaves the board and carried in from the
 * opposite edge, a board's width over (on a corner, on both axes at once).
 */
function rayLegs(source: Position, ray: Meridian.PulseRay): RayLeg[] {
    const legs: RayLeg[] = [];
    let from = cellCenter(source);
    let to = rayEnd(source, ray);
    let start = 0;
    const off = (v: THREE.Vector3, axis: 'x' | 'z') => Math.abs(v[axis]) > BOARD_HALF + 1e-6;
    for (let guard = 0; guard < 4; guard++) {
        // Where this stretch first leaves the board, if it does.
        let t = 1;
        let wraps = false;
        for (const axis of ['x', 'z'] as const) {
            const d = to[axis] - from[axis];
            if (!off(to, axis) || d === 0) continue;
            const at = (Math.sign(to[axis]) * BOARD_HALF - from[axis]) / d;
            if (at < t) t = at;
            wraps = true;
        }
        const exit = from.clone().lerp(to, t);
        const length = from.distanceTo(exit);
        legs.push({ from, to: exit, start, length });
        if (!wraps) break;
        start += length;
        const shift = new THREE.Vector3();
        for (const axis of ['x', 'z'] as const) {
            if (off(to, axis) && Math.abs(exit[axis]) >= BOARD_HALF - 1e-6) shift[axis] = -Math.sign(to[axis]) * 4 * CELL;
        }
        from = exit.clone().add(shift);
        to = to.clone().add(shift);
    }
    return legs;
}

/**
 * How close a match is to its end, 0…1, for the environment: the furthest of
 * how far the Force has gone, how empty the emptier supply is, and how near the
 * cycle cap is.
 */
function matchProgress(state: Meridian.State): number {
    if (state.phase === 'game-over') return 1;
    const o = state.options;
    const supply = 1 - Math.min(state.supply.light, state.supply.dark) / Math.max(1, o.supply);
    const cycles = o.cycleCap > 0 ? state.cycle / o.cycleCap : 0;
    return Math.min(1, Math.max(Math.abs(state.force) / Math.max(1, o.forceTarget), supply, cycles));
}

/** Render settings per quality level; the world steps down a level after sustained slow frames. */
const QUALITY = [
    { dpr: 1.25, pixels: 2.0e6 }, // 0: no bloom
    { dpr: 1, pixels: 1.5e6 }, // 1: bloom (phones start here)
    { dpr: 1.25, pixels: 2.3e6 }, // 2: bloom
];
const sideColor = (s: PlayerSide) => (s === 'light' ? '#dfe6f2' : PALETTE.dark);
/** A side's energy on the Force track. */
const forceColor = (s: PlayerSide) => (s === 'light' ? forceTuning.value.lightColor : forceTuning.value.darkColor);

/** Coins waiting at a player's edge; one flies to the board with each Place. */
class SupplyStack {
    readonly group = new THREE.Group();
    private coins: THREE.Mesh[] = [];
    private faceUp: StoneTier = 'rune';

    constructor(
        private readonly kit: RuneKit,
        readonly side: PlayerSide
    ) {}

    setBase(base: THREE.Vector3): void {
        this.group.position.copy(base);
    }

    setCount(count: number, faceUp: StoneTier): void {
        if (count === this.coins.length && faceUp === this.faceUp) return;
        this.faceUp = faceUp;
        for (const c of this.coins) this.group.remove(c);
        this.coins = [];
        for (let i = 0; i < count; i++) {
            const coin = new THREE.Mesh(this.kit.geometry[this.side], this.kit.materials[this.side]);
            coin.scale.setScalar(0.72);
            coin.rotation.x = faceUp === 'gem' ? 0 : Math.PI;
            coin.rotation.y = this.kit.yaw[this.side];
            // Stacks of three, side by side (nine Runes: three stacks), filled and emptied left to right.
            const column = Math.floor(i / 3);
            coin.position.set((column - 1) * 0.62, 0.06 + (i % 3) * 0.13, 0);
            coin.castShadow = true;
            coin.receiveShadow = true;
            this.coins.push(coin);
            this.group.add(coin);
        }
    }

    /** Gives up the top coin: it lifts a little and shrinks away (the piece forms on the board, from the die). */
    async take(animator: Animator, reducedMotion: boolean): Promise<void> {
        const coin = this.coins.pop();
        if (!coin) return;
        const y = coin.position.y;
        const size = coin.scale.x;
        await animator.tween(reducedMotion ? 0.12 : 0.3, (_k, t) => {
            coin.position.y = y + 0.25 * t;
            coin.scale.setScalar(Math.max(0.001, size * (1 - t)));
        });
        this.group.remove(coin);
    }

    get count(): number {
        return this.coins.length;
    }
}

/**
 * The Meridian 3D scene. It owns the renderer and render loop, and animates
 * purely from the engine's events: the engine (through the controller) stays
 * the only authority, and after each change the scene reconciles to the
 * engine's state.
 */
export class MeridianWorld {
    private readonly renderer: THREE.WebGLRenderer;
    private readonly scene = new THREE.Scene();
    /** The far plane leaves room for the environment's distant layers. */
    private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
    /** Scratch vectors for the render loop, so it allocates nothing per frame. */
    private readonly camRight = new THREE.Vector3();
    private readonly camUp = new THREE.Vector3();
    private readonly camOffset = new THREE.Vector3();
    private composer: EffectComposer | null = null;
    private bloom: UnrealBloomPass | null = null;
    private readonly key: THREE.DirectionalLight;
    private readonly animator = new Animator();
    private readonly clock = new THREE.Clock();
    private readonly raycaster = new THREE.Raycaster();

    private readonly board = new BoardView();
    private readonly dice = new DiceView();
    /** The Force track. */
    private readonly force = new ForceView();
    private readonly fx: Fx;
    private readonly kit = new RuneKit();
    /** The Atoms on the board. */
    private readonly atoms = new AtomView(this.kit);
    /** The hovered move's pulse, as faint paths. */
    private readonly rayPreview = new RayPreview();
    /** Cracks on the pieces (the damage models with toughness). */
    private readonly cracks = new CrackView();
    private readonly sound = new SoundBank();
    /** The human's side against the bot (for win/lose sounds); null in pass and play. */
    private humanSide: PlayerSide | null = null;
    private litDice: ReadonlySet<number> = new Set();
    private readonly runes = new THREE.Group();
    private readonly tokens = new Map<number, RuneToken>();
    private readonly supplies: Record<PlayerSide, SupplyStack>;
    private readonly ghosts = new Map<string, RuneToken>();
    private readonly markers: THREE.Sprite[] = [];
    private readonly markerTextures = new Map<Mark, THREE.Texture>();
    /** Everything around the play area, in the theme the world is built in. */
    private readonly environment: WorldEnvironment = worldTheme().id === 'abyss' ? new AbyssEnvironment() : new CelestialEnvironment();

    private layout: Layout = computeLayout(16 / 9);
    private shown: Meridian.State | null = null;
    /** The region map on show ('' before the first game). */
    private boardSignature = '';
    private queue: WorldChange[] = [];
    private running = false;
    private layoutPending = false;

    private width = 1;
    private height = 1;
    private slot: DOMRect | null = null;
    private readonly baseCamPos = new THREE.Vector3();
    private readonly baseTarget = new THREE.Vector3();
    /**
     * Camera framings: everything (dice in the tray) and just the board and
     * racks (tray empty), from the tabletop tilt and from straight above (the
     * top view, which reads like a flat board).
     */
    private readonly framing = {
        full: { pos: new THREE.Vector3(), target: new THREE.Vector3() },
        focus: { pos: new THREE.Vector3(), target: new THREE.Vector3() },
        topFull: { pos: new THREE.Vector3(), target: new THREE.Vector3() },
        topFocus: { pos: new THREE.Vector3(), target: new THREE.Vector3() },
    };
    /** 0 = full framing, 1 = focused on the board; eases toward `focusGoal`. */
    private focusMix = 0;
    private focusGoal = 0;
    /** 0 = tabletop tilt, 1 = straight above; eases toward `topGoal`. */
    private topMix = 0;
    private topGoal = 0;
    private readonly tiltPos = new THREE.Vector3();
    private readonly tiltTarget = new THREE.Vector3();
    private readonly parallax = new THREE.Vector2();
    private readonly parallaxGoal = new THREE.Vector2();
    private intro = 0;

    private reducedMotion = false;
    private fast = false;
    private time = 0;
    private frameTimes: number[] = [];
    private slowWindows = 0;
    private quality = 2;
    private disposed = false;
    /** Energy has already flown to the marble for the Force move about to play (a broken Rune, a Warp, a Pull). */
    private forceFed = false;
    /** A debug animation preview is playing on the Force track. */
    private demoing = false;
    private readonly unDemo: () => void;
    private readonly anchorPoint = new THREE.Vector3();
    private readonly anchor: ForceAnchor = { x: NaN, y: NaN, farX: NaN, farY: NaN };

    private interaction: Interaction | null = null;
    private hoverKey: number | null = null;
    private hoverDie: number | null = null;
    private pointerDown: { x: number; y: number; t: number; type: string } | null = null;
    /** A press on a die that can be dragged: it becomes a drag once it moves far enough. */
    private press: { dieId: number; x: number; y: number } | null = null;
    /** The die being dragged. */
    private dragging: number | null = null;
    /** The dragged die is held over the Force track. */
    private dragOverForce = false;
    private readonly dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -DRAG_Y);
    private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    private readonly dragPoint = new THREE.Vector3();
    private readonly groundPoint = new THREE.Vector3();

    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly callbacks: WorldCallbacks
    ) {
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        const theme = worldTheme();
        this.renderer.toneMappingExposure = theme.renderer.exposure;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        const mobile = Math.min(window.innerWidth, window.innerHeight) < 600;
        this.quality = mobile ? 1 : 2;

        this.scene.background = this.environment.background;
        this.scene.fog = this.environment.fog;
        this.environment.setQuality(this.quality);
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environmentIntensity = theme.renderer.envIntensity;
        this.atoms.setEnvironment(this.scene.environment);
        pmrem.dispose();

        // Lighting (celestial): cool navy-violet ambience, one warm golden key that
        // casts the shadows, a cool violet rim from behind, and a faint warm back
        // light from the monument behind Dark's side. The station's is cool and
        // cyan, with amber from behind.
        const lights = theme.lights;
        this.scene.add(new THREE.HemisphereLight(lights.sky, lights.ground, lights.ambient));
        this.key = new THREE.DirectionalLight(lights.key, lights.keyIntensity);
        this.key.position.set(-5, 12, 7);
        this.key.target.position.set(1, 0, 0);
        this.key.castShadow = true;
        this.key.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
        Object.assign(this.key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 2, far: 30 });
        this.key.shadow.bias = -0.0004;
        this.key.shadow.normalBias = 0.02;
        this.scene.add(this.key, this.key.target);
        const rim = new THREE.DirectionalLight(lights.rim, lights.rimIntensity);
        rim.position.set(6, 6, -10);
        const back = new THREE.DirectionalLight(lights.back, lights.backIntensity);
        back.position.set(0, 7, -20);
        this.scene.add(rim, back);

        const glow = glowTexture();
        this.fx = new Fx(glow, ringTexture());
        this.dice.sound = this.sound;
        this.supplies = { light: new SupplyStack(this.kit, 'light'), dark: new SupplyStack(this.kit, 'dark') };
        this.scene.add(
            this.board.group,
            this.dice.group,
            this.force.group,
            this.runes,
            this.atoms.group,
            this.rayPreview.group,
            this.cracks.group,
            this.fx.group,
            this.supplies.light.group,
            this.supplies.dark.group,
            this.environment.group
        );

        // Enough chips for a pulse that touches all eight neighbors, plus the square acted on.
        for (let i = 0; i < 10; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
            sprite.visible = false;
            sprite.renderOrder = 20;
            this.markers.push(sprite);
            this.scene.add(sprite);
        }

        this.force.setTarget(Meridian.DEFAULT_OPTIONS.forceTarget);
        this.unDemo = forceTuning.onDemo(demo => void this.playDemo(demo));

        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.setReducedMotion(media.matches);
        media.addEventListener('change', this.onMotionPreference);

        canvas.addEventListener('pointermove', this.onPointerMove);
        canvas.addEventListener('pointerdown', this.onPointerDown);
        canvas.addEventListener('pointerup', this.onPointerUp);
        canvas.addEventListener('pointerleave', this.onPointerLeave);
        canvas.addEventListener('pointercancel', this.onPointerCancel);
        window.addEventListener('pointermove', this.onWindowPointer, { passive: true });

        this.setupComposer();
        this.resize();
        this.renderer.setAnimationLoop(this.loop);
    }

    // ─── Setup ──────────────────────────────────────────────────────────────

    private setupComposer(): void {
        this.composer?.dispose();
        this.composer = null;
        this.bloom = null;
        if (this.quality <= 0) return;
        const composer = new EffectComposer(this.renderer);
        composer.addPass(new RenderPass(this.scene, this.camera));
        const [strength, radius, threshold] = worldTheme().renderer.bloom;
        const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), strength, radius, threshold);
        composer.addPass(bloom);
        composer.addPass(new OutputPass());
        this.composer = composer;
        this.bloom = bloom;
    }

    setReducedMotion(reduced: boolean): void {
        this.reducedMotion = reduced;
        this.applyTimeScale();
    }

    /** Plays animations at double speed. */
    /** Marks whose decision it is on the table (their rack glows). */
    setActiveSide(side: PlayerSide | null): void {
        this.dice.setActiveSide(side);
    }

    setMuted(muted: boolean): void {
        this.sound.setMuted(muted);
    }

    /** Plays a sound cue from the HUD (the action button's activation); it respects mute. */
    playCue(cue: SoundCue, options?: PlayOptions): void {
        this.sound.play(cue, options);
    }

    /** Whose win the win sound celebrates; null when both players are human. */
    setPerspective(humanSide: PlayerSide | null): void {
        this.humanSide = humanSide;
    }

    /** Looks straight down on the board (a flat, 2D-like view) or from the tabletop tilt. */
    setTopView(on: boolean): void {
        this.topGoal = on ? 1 : 0;
        if (this.reducedMotion) {
            this.topMix = this.topGoal;
            this.applyFraming();
        }
    }

    setFast(fast: boolean): void {
        this.fast = fast;
        this.applyTimeScale();
    }

    private applyTimeScale(): void {
        this.animator.timeScale = (this.reducedMotion ? 0.35 : 1) * (this.fast ? 0.5 : 1);
    }

    private readonly onMotionPreference = (e: MediaQueryListEvent) => this.setReducedMotion(e.matches);

    // ─── Size and camera ────────────────────────────────────────────────────

    /** Call when the canvas or the HUD's free area changes. `slot` is in client pixels. */
    resize(slot: DOMRect | null = this.slot): void {
        const rect = this.canvas.getBoundingClientRect();
        this.width = Math.max(1, rect.width);
        this.height = Math.max(1, rect.height);
        this.slot = slot
            ? new DOMRect(slot.left - rect.left, slot.top - rect.top, slot.width, slot.height)
            : null;
        // Fill rate dominates on integrated GPUs, so cap both the pixel ratio and the pixel count.
        const cap = QUALITY[this.quality];
        const ratio = Math.max(0.75, Math.min(window.devicePixelRatio || 1, cap.dpr, Math.sqrt(cap.pixels / (this.width * this.height))));
        this.renderer.setPixelRatio(ratio);
        this.renderer.setSize(this.width, this.height, false);
        this.composer?.setPixelRatio(ratio);
        this.composer?.setSize(this.width, this.height);
        const area = this.slot ?? new DOMRect(0, 0, this.width, this.height);
        const layout = computeLayout(area.width / Math.max(1, area.height));
        if (layout.portrait !== this.layout.portrait) {
            this.layout = layout;
            if (this.running) this.layoutPending = true;
            else this.applyLayout();
        } else if (!this.shown) {
            this.layout = layout;
            this.applyLayout();
        }
        this.fit();
    }

    private applyLayout(): void {
        this.layoutPending = false;
        this.dice.setLayout(this.layout, this.shown);
        this.supplies.light.setBase(this.layout.supply.light);
        this.supplies.dark.setBase(this.layout.supply.dark);
        this.fit();
    }

    /** Computes both camera framings for the current layout and HUD area. */
    private fit(): void {
        this.frame(this.layout.bounds, this.framing.full, false);
        this.frame(this.layout.focus, this.framing.focus, false);
        this.frame(this.layout.bounds, this.framing.topFull, true);
        this.frame(this.layout.focus, this.framing.topFocus, true);
        this.applyFraming();
    }

    private applyFraming(): void {
        const smooth = (x: number) => x * x * (3 - 2 * x);
        const k = smooth(this.focusMix);
        const { full, focus, topFull, topFocus } = this.framing;
        this.tiltPos.lerpVectors(full.pos, focus.pos, k);
        this.tiltTarget.lerpVectors(full.target, focus.target, k);
        this.baseCamPos.lerpVectors(topFull.pos, topFocus.pos, k);
        this.baseTarget.lerpVectors(topFull.target, topFocus.target, k);
        const t = smooth(this.topMix);
        this.baseCamPos.lerpVectors(this.tiltPos, this.baseCamPos, t);
        this.baseTarget.lerpVectors(this.tiltTarget, this.baseTarget, t);
    }

    /** Frames `box` inside the HUD's free area, from the tabletop tilt or (`top`) from straight above. */
    private frame(box: THREE.Box3, out: { pos: THREE.Vector3; target: THREE.Vector3 }, top: boolean): void {
        const W = this.width;
        const H = this.height;
        const area = this.slot && this.slot.width > 40 && this.slot.height > 40 ? this.slot : new DOMRect(0, 0, W, H);
        this.camera.aspect = W / H;
        this.camera.updateProjectionMatrix();

        const center = box.getCenter(new THREE.Vector3());
        const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
            i => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        );
        // A little more top-down than a tabletop view, so all 16 squares read clearly.
        // The top view stops just short of vertical, so the camera's up stays the far side.
        const elevation = THREE.MathUtils.degToRad(top ? 89 : this.layout.portrait ? 63 : 57);
        const dir = new THREE.Vector3(0, Math.sin(elevation), Math.cos(elevation));
        // Tight margins: the HUD already frames the free area, so the board can fill it.
        const ndcW = (area.width / W) * 2 * 0.97;
        const ndcH = (area.height / H) * 2 * 0.96;
        const slotCx = ((area.left + area.width / 2) / W) * 2 - 1;
        const slotCy = 1 - ((area.top + area.height / 2) / H) * 2;
        const pan = new THREE.Vector3();
        const p = new THREE.Vector3();

        const place = (d: number) => {
            this.camera.position.copy(center).add(pan).addScaledVector(dir, d);
            this.camera.lookAt(p.copy(center).add(pan));
            this.camera.updateMatrixWorld();
        };
        const extents = () => {
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const c of corners) {
                p.copy(c).project(this.camera);
                minX = Math.min(minX, p.x);
                maxX = Math.max(maxX, p.x);
                minY = Math.min(minY, p.y);
                maxY = Math.max(maxY, p.y);
            }
            return { minX, maxX, minY, maxY };
        };

        let lo = 3;
        let hi = 120;
        for (let i = 0; i < 28; i++) {
            const mid = (lo + hi) / 2;
            place(mid);
            const e = extents();
            if (e.maxX - e.minX <= ndcW && e.maxY - e.minY <= ndcH) hi = mid;
            else lo = mid;
        }
        const distance = hi;
        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        for (let i = 0; i < 3; i++) {
            place(distance);
            const e = extents();
            const halfH = distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
            const halfW = halfH * this.camera.aspect;
            right.setFromMatrixColumn(this.camera.matrixWorld, 0);
            up.setFromMatrixColumn(this.camera.matrixWorld, 1);
            pan.addScaledVector(right, -(slotCx - (e.minX + e.maxX) / 2) * halfW);
            pan.addScaledVector(up, -(slotCy - (e.minY + e.maxY) / 2) * halfH);
        }
        place(distance);
        out.pos.copy(this.camera.position);
        out.target.copy(center).add(pan);
    }

    // ─── Render loop ────────────────────────────────────────────────────────

    private readonly loop = () => {
        if (this.disposed) return;
        const raw = this.clock.getDelta();
        const dt = Math.min(0.05, raw);
        this.time += dt;
        this.animator.update(dt);

        const still = this.reducedMotion;
        this.board.tick(dt, still);
        this.cracks.tick(dt, still);
        this.dice.tick(dt, still);
        this.force.tick(dt, still);
        this.atoms.tick(dt, still);
        this.rayPreview.tick(dt, still);
        this.fx.tick(dt);
        for (const token of this.tokens.values()) token.tick(this.time, still);
        for (const ghost of this.ghosts.values()) {
            if (ghost.group.visible) {
                ghost.tick(this.time, still);
                ghost.group.position.y = RUNE_Y + 0.12 + (still ? 0 : Math.sin(this.time * 3) * 0.05);
            }
        }
        this.environment.tick(dt, still);

        // Pull in on the board while the tray is empty; back out for the next roll.
        const focusStep = still ? 1 : Math.min(1, dt * 2.2);
        const focusMoving = Math.abs(this.focusGoal - this.focusMix) > 0.0005;
        if (focusMoving) this.focusMix += (this.focusGoal - this.focusMix) * focusStep;
        const topMoving = Math.abs(this.topGoal - this.topMix) > 0.0005;
        if (topMoving) this.topMix += (this.topGoal - this.topMix) * focusStep;
        if (focusMoving || topMoving) this.applyFraming();

        // Parallax: the camera eases toward the pointer, around a fixed target.
        this.parallax.lerp(this.parallaxGoal, Math.min(1, dt * 3));
        const right = this.camRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
        const up = this.camUp.setFromMatrixColumn(this.camera.matrixWorld, 1);
        // The top view holds still, like a flat board.
        const drift = still ? 0 : 1 - this.topMix;
        const introScale = 1 + 0.45 * this.intro;
        this.camera.position
            .copy(this.baseTarget)
            .add(this.camOffset.copy(this.baseCamPos).sub(this.baseTarget).multiplyScalar(introScale))
            .addScaledVector(right, drift * (this.parallax.x * 0.45 + Math.sin(this.time * 0.25) * 0.08))
            .addScaledVector(up, drift * (this.parallax.y * 0.3 + Math.cos(this.time * 0.2) * 0.05));
        this.camera.lookAt(this.baseTarget);
        this.dice.viewFrom(this.camera.position);

        if (this.composer) this.composer.render(dt);
        else this.renderer.render(this.scene, this.camera);
        this.reportForceAnchor();
        this.adaptQuality(raw);
    };

    /** Tells the HUD where the Force's status label goes, when that has moved by half a pixel or more. */
    private reportForceAnchor(): void {
        if (!this.callbacks.forceAnchor) return;
        const p = this.anchorPoint;
        this.force.statusAnchor(p).project(this.camera);
        const x = ((p.x + 1) / 2) * this.width;
        const y = ((1 - p.y) / 2) * this.height;
        this.force.farAnchor(p).project(this.camera);
        const farX = ((p.x + 1) / 2) * this.width;
        const farY = ((1 - p.y) / 2) * this.height;
        const a = this.anchor;
        if (Math.abs(a.x - x) < 0.5 && Math.abs(a.y - y) < 0.5 && Math.abs(a.farX - farX) < 0.5 && Math.abs(a.farY - farY) < 0.5) return;
        Object.assign(a, { x, y, farX, farY });
        this.callbacks.forceAnchor({ ...a });
    }

    /**
     * Steps quality down (pixel ratio, then bloom) after two slow stretches in a
     * row. Frames from a hidden tab, or stalls such as a dice simulation, don't count.
     */
    private adaptQuality(raw: number): void {
        if (this.time < 2.5 || this.quality <= 0) return;
        if (document.hidden || raw > 0.25) {
            this.frameTimes = [];
            return;
        }
        this.frameTimes.push(raw);
        if (this.frameTimes.length < 120) return;
        const sorted = [...this.frameTimes].sort((a, b) => a - b);
        this.frameTimes = [];
        const median = sorted[sorted.length >> 1];
        this.slowWindows = median > 1 / 40 ? this.slowWindows + 1 : 0;
        if (this.slowWindows >= 2) {
            this.slowWindows = 0;
            this.quality--;
            this.environment.setQuality(this.quality);
            if (this.quality === 0) this.setupComposer();
            this.resize();
        }
    }

    // ─── Pointer ────────────────────────────────────────────────────────────

    private ndc(e: PointerEvent): THREE.Vector2 {
        const rect = this.canvas.getBoundingClientRect();
        return new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    }

    private pick(e: PointerEvent): { cell: Position | null; die: number | null; force?: boolean } {
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        const dieHit = this.raycaster.intersectObjects(this.dice.pickables(), false)[0];
        if (dieHit) return { cell: null, die: dieHit.object.userData['dieId'] as number };
        if (this.overForce()) return { cell: null, die: null, force: true };
        const atom = this.atoms.pick(this.raycaster);
        if (atom) return { cell: atom, die: null };
        const tileHit = this.raycaster.intersectObjects(this.board.tiles, false)[0];
        return { cell: tileHit ? (tileHit.object.userData['position'] as Position) : null, die: null };
    }

    private readonly onWindowPointer = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        this.parallaxGoal.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };

    /** The square under the pointer, ignoring the dice (a dragged die is under it too). */
    private cellUnder(e: PointerEvent): Position | null {
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        const atom = this.atoms.pick(this.raycaster);
        if (atom) return atom;
        const tileHit = this.raycaster.intersectObjects(this.board.tiles, false)[0];
        return tileHit ? (tileHit.object.userData['position'] as Position) : null;
    }

    /** Whether the pointer is over the dice tray (where the table under it lies inside the tray). */
    private overTray(e: PointerEvent): boolean {
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.groundPoint)) return false;
        const { center, halfX, halfZ } = this.layout.tray;
        return Math.abs(this.groundPoint.x - center.x) <= halfX && Math.abs(this.groundPoint.z - center.z) <= halfZ;
    }

    /**
     * Moves the dragged die to the pointer, held over the table, and previews
     * the square under it. In the draft, the drafting side's rack lights up as
     * where the die goes, brighter with the die held over it.
     */
    private dragTo(e: PointerEvent): void {
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint)) this.dice.setDrag(this.dragging, this.dragPoint);
        if (this.shown?.phase === 'draft') {
            const side = this.shown.turn;
            const rack = this.layout.rack[side];
            const ground = this.raycaster.ray.intersectPlane(this.groundPlane, this.groundPoint);
            const over = !!ground && Math.abs(ground.x - rack.x) <= 1.4 && Math.abs(ground.z - rack.z) <= 0.85;
            this.dice.setDropZone(side, over);
        }
        const cell = this.cellUnder(e);
        const k = cell ? key(cell) : null;
        if (k !== this.hoverKey) {
            this.hoverKey = k;
            this.callbacks.hoverCell(cell);
        }
        // Over the Force track, a die that can Pull would Pull.
        const onForce = this.shown?.phase === 'act' && this.overForce();
        if (onForce !== this.dragOverForce) {
            this.dragOverForce = onForce;
            this.callbacks.dragOverForce(onForce);
            this.showPullDrop();
        }
    }

    private readonly onPointerMove = (e: PointerEvent) => {
        // A press on a die turns into a drag once it moves far enough, with a mouse or a finger.
        if (this.press && this.dragging === null && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > DRAG_START) {
            const id = this.press.dieId;
            this.press = null;
            if (this.callbacks.dragStart(id)) {
                this.dragging = id;
                this.canvas.setPointerCapture?.(e.pointerId);
                this.canvas.style.cursor = 'grabbing';
                this.setHoverDie(null);
                this.sound.play('die-select');
            }
        }
        if (this.dragging !== null) {
            this.dragTo(e);
            return;
        }
        if (e.pointerType !== 'mouse') return;
        const { cell, die } = this.pick(e);
        this.setHoverDie(die);
        const k = cell ? key(cell) : null;
        if (k !== this.hoverKey) {
            this.hoverKey = k;
            this.callbacks.hoverCell(cell);
        }
        const dieClickable = die !== null && !!this.interaction?.clickableDice.has(die);
        this.canvas.style.cursor = dieClickable ? 'grab' : k !== null && this.interaction?.marks.has(k) ? 'pointer' : '';
    };

    private setHoverDie(die: number | null): void {
        if (die === this.hoverDie) return;
        this.hoverDie = die;
        this.pushDiceInteraction();
        this.callbacks.hoverDie(die);
    }

    private readonly onPointerDown = (e: PointerEvent) => {
        this.pointerDown = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType };
        const { die } = this.pick(e);
        this.press = die !== null && this.interaction?.clickableDice.has(die) ? { dieId: die, x: e.clientX, y: e.clientY } : null;
    };

    /**
     * Whether the raycaster's current ray (set by `pick` or `cellUnder`)
     * meets the Force track before the board. Only what is drawn counts: the
     * preview's ghost marble and label wait hidden at the origin, mid-board,
     * until their first preview, and a ray still meets hidden things.
     */
    private overForce(): boolean {
        const hit = this.raycaster.intersectObject(this.force.group, true).find(h => {
            for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false;
            return true;
        });
        if (!hit) return false;
        const tile = this.raycaster.intersectObjects(this.board.tiles, false)[0];
        return !tile || hit.distance < tile.distance;
    }

    /** The Force track as a drop target: outlined while a die that can Pull is dragged, bright while it is held over the track. */
    private showPullDrop(): void {
        const side = this.interaction?.pullDrop ?? null;
        this.force.setDropTarget(side && this.dragging !== null ? (this.dragOverForce ? 2 : 1) : 0, side);
    }

    /** Ends a drag: lets the die go and tells the controller where (a cancelled drag drops nowhere). */
    private endDrag(e: PointerEvent | null): void {
        const cell = e ? this.cellUnder(e) : null;
        const onForce = !!e && this.overForce();
        const onTray = e ? this.overTray(e) : true;
        this.dragging = null;
        this.dragOverForce = false;
        this.showPullDrop();
        this.press = null;
        this.pointerDown = null;
        this.dice.setDrag(null);
        this.dice.setDropZone(null);
        this.hoverKey = null;
        this.canvas.style.cursor = '';
        this.callbacks.dragEnd(cell, onTray, onForce);
    }

    private readonly onPointerCancel = () => {
        if (this.dragging !== null) this.endDrag(null);
        this.press = null;
    };

    private readonly onPointerUp = (e: PointerEvent) => {
        if (this.dragging !== null) {
            this.endDrag(e);
            return;
        }
        this.press = null;
        const down = this.pointerDown;
        this.pointerDown = null;
        if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12 || performance.now() - down.t > 800) return;
        const { cell, die, force } = this.pick(e);
        if (die !== null) {
            this.callbacks.tapDie(die);
            return;
        }
        if (force) {
            this.callbacks.tapForce();
            return;
        }
        // Mouse and touch alike: the controller stages the move a first tap
        // names and makes it on a second tap (or the context button).
        this.callbacks.tapCell(cell);
    };

    private readonly onPointerLeave = (e: PointerEvent) => {
        // A drag keeps the pointer captured, so leaving the canvas doesn't end it.
        if (e.pointerType !== 'mouse' || this.dragging !== null) return;
        this.setHoverDie(null);
        if (this.hoverKey !== null) {
            this.hoverKey = null;
            this.callbacks.hoverCell(null);
        }
    };

    // ─── Interaction from the controller ────────────────────────────────────

    setInteraction(interaction: Interaction): void {
        this.interaction = interaction;
        const hovered = interaction.hovered ? key(interaction.hovered) : null;
        this.board.setMarks(interaction.marks, hovered, new THREE.Color(interaction.markColor));
        this.cracks.setHovered(hovered);
        this.board.setArmed(interaction.armed);
        this.board.setHint(!!interaction.draft);
        this.dice.setDraftGuide(interaction.draft ?? null);
        this.showPullDrop();
        const consumed = interaction.preview?.consumed;
        this.atoms.setWarps(interaction.warps ?? NO_KEYS, consumed ? key(consumed) : null);
        // A chime as a die lights up, higher when it makes a pair.
        const lit = new Set(interaction.litDice);
        const added = interaction.litDice.filter(id => !this.litDice.has(id)).length;
        if (added) this.sound.play('die-select', lit.size > 1 ? { rate: 1.2 } : undefined);
        this.litDice = lit;
        this.pushDiceInteraction();
        this.showPreview(interaction.preview);
    }

    private pushDiceInteraction(): void {
        const i = this.interaction;
        this.dice.setInteraction(i?.clickableDice ?? new Set(), this.litDice, this.hoverDie);
    }

    private showPreview(preview: Preview | null): void {
        for (const ghost of this.ghosts.values()) ghost.group.visible = false;
        for (const m of this.markers) m.visible = false;
        this.force.setPreview(preview?.force ?? null, this.shown?.turn ?? null);
        this.showPulsePreview(preview?.pulse ?? null);
        if (!preview) return;
        if (preview.ghost) {
            const id = `${preview.ghost.owner}-${preview.ghost.tier}`;
            let ghost = this.ghosts.get(id);
            if (!ghost) {
                ghost = new RuneToken(this.kit, preview.ghost.owner, preview.ghost.tier, true);
                this.ghosts.set(id, ghost);
                this.scene.add(ghost.group);
            }
            ghost.group.position.copy(cellCenter(preview.ghost.position, RUNE_Y + 0.12));
            ghost.group.visible = true;
        }
        const perCell = new Map<number, number>();
        let used = 0;
        for (const effect of preview.effects) {
            if (effect.kind === 'cast' || used >= this.markers.length) continue;
            const k = key(effect.position);
            const stack = perCell.get(k) ?? 0;
            perCell.set(k, stack + 1);
            const sprite = this.markers[used++];
            const mark = effectMark(effect);
            let tex = this.markerTextures.get(mark);
            if (!tex) {
                tex = markerTexture(mark);
                this.markerTextures.set(mark, tex);
            }
            sprite.material.map = tex;
            sprite.material.needsUpdate = true;
            const aspect = (tex.userData as { aspect: number }).aspect;
            sprite.scale.set(0.36 * aspect, 0.36, 1);
            sprite.position.copy(cellCenter(effect.position, 1.15 + stack * 0.42));
            sprite.visible = true;
        }
    }

    /**
     * The hovered move's pulse as faint paths. Rays that act, pass through
     * Atoms or are blocked are drawn; the rest would only add noise. The Atoms
     * a ray would pass through glow.
     */
    private showPulsePreview(pulse: PulseShape | null): void {
        const lines: RayLine[] = [];
        const conduct = new Set<number>();
        if (pulse) {
            for (const ray of pulse.rays) {
                const through = conducted(ray);
                for (let i = 0; i < through; i++) conduct.add(key(ray.path[i]));
                if (ray.end !== 'effect' && ray.end !== 'blocked' && through === 0) continue;
                // A ray that wraps is drawn in stretches, coming back in at the opposite edge.
                const legs = rayLegs(pulse.position, ray);
                legs.forEach((leg, i) =>
                    lines.push({
                        from: leg.from,
                        to: leg.to,
                        color: rayColor(ray),
                        strength: ray.end === 'effect' ? 1 : ray.end === 'blocked' ? 0.6 : 0.45,
                        wall: ray.end === 'blocked' && i === legs.length - 1,
                    })
                );
            }
        }
        this.rayPreview.set(lines);
        this.atoms.setConduct(conduct);
    }

    // ─── Changes ────────────────────────────────────────────────────────────

    /** Queues a change. New games and undos cancel what is playing and snap first. */
    enqueue(change: WorldChange): void {
        if (change.kind !== 'action') {
            this.cancel();
            this.safeSnap(change.to, change.kind === 'start');
            if (change.kind === 'start') {
                this.intro = this.reducedMotion ? 0 : 1;
                if (this.intro) void this.animator.tween(1.6, k => (this.intro = 1 - k), ease.inOutCubic);
                void this.introAtoms();
                this.queue.push({ ...change, events: change.events.filter(e => e.type !== 'Game Started') });
            }
        } else {
            this.queue.push(change);
        }
        this.callbacks.busy(this.running || this.queue.length > 0);
        if (!this.running && this.queue.length) void this.run();
    }

    private cancel(): void {
        this.animator.cancelAll();
        this.sound.stopAll();
        this.fx.clear();
        this.queue = [];
        this.running = false;
        this.intro = 0;
        this.callbacks.narrate('');
    }

    private async run(): Promise<void> {
        this.running = true;
        const generation = this.animator.generation;
        while (this.queue.length) {
            const change = this.queue.shift()!;
            try {
                await this.play(change.events, generation);
            } catch (e) {
                // A failed effect must never strand the game: log it and fall through to the reconcile.
                console.error('Meridian 3D: an animation failed; snapping to the engine state.', e);
            }
            if (generation !== this.animator.generation) return;
            this.safeSnap(change.to);
        }
        this.running = false;
        if (this.layoutPending) this.applyLayout();
        this.callbacks.narrate('');
        this.callbacks.busy(false);
    }

    /** A new game's starting Atoms rise out of the board as the camera settles. */
    private async introAtoms(): Promise<void> {
        const a = this.animator;
        await this.atoms.appear(a, this.reducedMotion, 0.55, (k, owner) => {
            const p = { row: Math.floor(k / 4), col: k % 4 };
            const color = sideColor(owner);
            this.fx.flash(cellCenter(p, ATOM_CORE_Y), color, 1.6, 0.5);
            this.fx.sparks(cellCenter(p, ATOM_CORE_Y), color, 12, 1.6, 0.6);
            void this.fx.ringWave(cellCenter(p), color, 0.8, a, 0.5);
            this.sound.play('evolve', { rate: 0.8, volume: 0.6 });
        });
    }

    private async play(events: Meridian.MeridianEvent[], generation: number): Promise<void> {
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (generation !== this.animator.generation) return;
            if (event.type === 'Pulse Fired') {
                // The pulse's effects land together, each as its ray arrives; the Force moves after.
                const effects: Meridian.MeridianEvent[] = [];
                const forceMoves: Meridian.MeridianEvent[] = [];
                while (i + 1 < events.length && isPulseEffect(events[i + 1])) {
                    const next = events[++i];
                    (next.type === 'Force Moved' ? forceMoves : effects).push(next);
                }
                await this.playPulse(event.payload, effects);
                if (generation !== this.animator.generation) return;
                // Every knock-down of the pulse moves the Force: one move, the whole way.
                if (forceMoves.length) await this.playForce(forceMoves as ForceMoved[]);
                continue;
            }
            if (event.type === 'Force Moved') {
                // Force moves in a row play as one.
                const moves: ForceMoved[] = [event];
                while (i + 1 < events.length && events[i + 1].type === 'Force Moved') moves.push(events[++i] as ForceMoved);
                await this.playForce(moves);
                if (generation !== this.animator.generation) return;
                continue;
            }
            await this.playEvent(event);
            if (generation !== this.animator.generation) return;
        }
    }

    /**
     * A pulse. A ring leaves the source and eight rays run out in straight
     * lines, the + rays in the Evolve color and the × rays in the Attack color.
     * Each passes through the pulser's own Atoms, which light up as it goes, and
     * stops where the engine says: on a piece it acts on (that effect plays as
     * it arrives), against an enemy Atom as against a wall, or fading quickly at
     * an empty square, the edge or a piece it leaves alone. No ray branches or
     * carries on past its stop.
     */
    private async playPulse(pulse: PulseShape, effects: Meridian.MeridianEvent[]): Promise<void> {
        const a = this.animator;
        const { player, position, rays } = pulse;
        const color = sideColor(player);
        const origin = cellCenter(position);
        this.sound.play('pulse');
        this.fx.flash(origin.clone().setY(TILE_TOP + 0.3), color, 1.3, 0.35);
        void this.fx.ringWave(origin, color, 0.9, a, 0.45);
        const byKey = new Map<number, Meridian.MeridianEvent>();
        for (const e of effects) if ('position' in e.payload && e.payload.position) byKey.set(key(e.payload.position), e);
        await Promise.all(rays.map(ray => this.playRay(position, ray, byKey)));
        // Anything no ray reached (there shouldn't be any) still plays, so the scene stays honest.
        for (const e of byKey.values()) await this.playEvent(e);
    }

    private async playRay(source: Position, ray: Meridian.PulseRay, effects: Map<number, Meridian.MeridianEvent>): Promise<void> {
        const color = rayColor(ray);
        const through = conducted(ray);
        const strong = ray.end === 'effect' || ray.end === 'blocked' || through > 0;
        // A ray that wraps runs in stretches: off one edge, back in at the other.
        const legs = rayLegs(source, ray);
        const { from, to } = legs[legs.length - 1];
        // How far along the ray its head reaches each Atom it passes through.
        const step = Math.hypot(ray.direction.row, ray.direction.col) * CELL;
        const marks = ray.path.slice(0, through).map((_, i) => (i + 1) * step);
        let next = 0;
        for (const leg of legs) {
            const arrived = await this.fx.ray(leg.from, leg.to, color, this.animator, {
                seconds: (legs.length > 1 ? 0.03 : 0.06) + 0.13 * (leg.length / CELL),
                width: strong ? 0.085 : 0.055,
                strength: strong ? 1 : 0.55,
                fade: strong ? 0.3 : 0.14,
                onHead: k => {
                    const along = leg.start + k * leg.length;
                    while (next < marks.length && along >= marks[next] - 1e-6) {
                        const p = ray.path[next++];
                        this.atoms.energize(key(p), 1.8);
                        this.fx.flash(cellCenter(p, ATOM_CORE_Y), color, 0.9, 0.28);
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
            this.atoms.energize(key(stop), 1.2);
            this.fx.flash(at, color, 1.2, 0.25);
            this.fx.sparks(at, color, 12, 1.8, 0.4, back);
            this.sound.play('dice-hit', { volume: 0.55, rate: 0.7 });
        } else if (ray.end === 'unaffected' && stop) {
            this.fx.flash(cellCenter(stop, RUNE_Y + 0.15), color, 0.6, 0.2);
        }
    }

    /**
     * The Force moves: any square that moved it flares and sends a streak to
     * the marble (unless energy already flew there), the marble pulses and
     * runs notch by notch with a tick at each, lands, and then the track says
     * what changed: a side taking the lead sends a wave to its rack; reaching
     * an end blazes.
     */
    private async playForce(moves: ForceMoved[]): Promise<void> {
        const a = this.animator;
        const generation = a.generation;
        const last = moves[moves.length - 1].payload;
        const from = this.force.current;
        const to = last.to;
        const target = this.force.forceTarget;
        const toward: PlayerSide = to > from ? 'light' : 'dark';
        const color = forceColor(toward);
        this.callbacks.narrate(`Force ${to === 0 ? 'back to 0' : `${Math.abs(to)} toward ${to > 0 ? 'Light' : 'Dark'}`}.`);
        if (!this.forceFed) {
            const streaks: Promise<void>[] = [];
            for (const m of moves) {
                if (!m.payload.position) continue;
                const at = cellCenter(m.payload.position, RUNE_Y + 0.25);
                this.fx.flash(at, color, 1.1, 0.35);
                streaks.push(this.fx.mote(at, this.force.orbPosition(), color, a, 0.45));
            }
            await Promise.all(streaks);
            if (generation !== a.generation) return;
        }
        this.forceFed = false;
        const steps = Math.abs(to - from);
        this.sound.play('force-move', { rate: 1 + Math.min(0.3, (Math.abs(to) / Math.max(1, target)) * 0.3) });
        const moved = await this.force.moveTo(to, a, {
            cross: v => {
                this.sound.play('force-tick', { rate: 1 + (Math.abs(v) / Math.max(1, target)) * 0.6 });
                if (v === 0) this.fx.flash(this.force.orbPosition(), '#ffffff', 1.3, 0.3);
            },
            land: v => {
                this.sound.play('force-arrive', { rate: 1 + (Math.abs(v) / Math.max(1, target)) * 0.25, volume: Math.min(1, 0.7 + steps * 0.1) });
                const at = this.force.orbPosition();
                this.fx.flash(at, color, 1.2 + Math.min(3, steps) * 0.3, 0.4);
                this.fx.sparks(at, color, 6 + Math.min(4, steps) * 4, 1.1 + steps * 0.15, 0.45);
            },
        });
        if (!moved) return;
        this.callbacks.forceShown?.(to);
        const before = Math.sign(from);
        const after = Math.sign(to);
        if (Math.abs(to) >= target) {
            // Forcebreak: the marble reaches the end, and the end blazes.
            const side: PlayerSide = to > 0 ? 'light' : 'dark';
            this.force.win(side);
            this.sound.play('force-victory');
            const end = this.force.endPosition(side);
            this.fx.flash(end, forceColor(side), 2.1, 0.8);
            this.fx.sparks(end, forceColor(side), 24, 2.2, 0.9);
            void this.fx.ringWave(end.clone().setY(0.42), forceColor(side), 1.4, a, 0.7);
            this.environment.surge(forceColor(side), 0.55);
            await a.wait(0.35);
        } else if (after !== 0 && after !== before) {
            // A side takes the lead: a wave runs from the marble to its rack.
            const side: PlayerSide = after > 0 ? 'light' : 'dark';
            this.force.seize(side);
            this.sound.play('force-shift');
            const rack = this.layout.rack[side].clone().setY(RACK_TOP + 0.3);
            void this.fx.mote(this.force.orbPosition(), rack, forceColor(side), a, 0.5).then(() => {
                this.dice.flareRack(side);
                this.fx.flash(rack, forceColor(side), 2.2, 0.5);
            });
            if (this.force.leadByForce) this.callbacks.forceNotice?.(`${side === 'light' ? 'Light' : 'Dark'} seizes the Force`, side);
        } else if (after === 0 && before !== 0) {
            this.callbacks.forceNotice?.('The Force is even', null);
        }
    }

    /** A debug animation preview: the track alone plays a move, then returns to the game's value. The game is not touched. */
    private async playDemo(demo: ForceDemo): Promise<void> {
        if (this.running || this.demoing) return;
        this.demoing = true;
        const a = this.animator;
        const real = this.force.current;
        const target = this.force.forceTarget;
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
            this.force.setValue(from);
            this.callbacks.forceShown?.(from);
            if (!(await a.wait(0.3))) return;
            this.forceFed = true;
            const player: PlayerSide = to > from ? 'light' : 'dark';
            await this.playForce([{ type: 'Force Moved', payload: { player, from, to, cause: 'pull' } } as ForceMoved]);
            await a.wait(1.4);
        } finally {
            this.forceFed = false;
            this.demoing = false;
            if (!this.running) {
                this.force.setValue(this.shown?.force ?? real);
                this.callbacks.forceShown?.(this.shown?.force ?? real);
            }
        }
    }

    /** Animates one engine event and updates the scene's model to match it. */
    private async playEvent(e: Meridian.MeridianEvent): Promise<void> {
        const a = this.animator;
        const side = (s: PlayerSide) => Meridian.sideName(s);
        const sfx = (cue: SoundCue, options?: PlayOptions) => this.sound.play(cue, options);
        switch (e.type) {
            case 'Game Started':
                return;
            case 'Cycle Started': {
                const { cycle, lead } = e.payload;
                // The Force decides who leads; say so, since it changes from cycle to cycle.
                const force = this.force.current;
                const why =
                    this.shown?.options.leadRule === 'alternate' || cycle === 1
                        ? ''
                        : force !== 0
                          ? ` · the Force favors ${side(lead)}`
                          : ' · the Force is even';
                this.callbacks.banner(`Cycle ${cycle}`, `${side(lead)} leads${why}`);
                sfx('cycle-start');
                if (why.includes('favors')) {
                    // The Force hands over the lead: a wave from the marble to the leader's rack.
                    const rack = this.layout.rack[lead].clone().setY(RACK_TOP + 0.3);
                    this.force.seize(lead);
                    void this.fx.mote(this.force.orbPosition(), rack, forceColor(lead), a, 0.55).then(() => this.dice.flareRack(lead, 1.2));
                }
                this.callbacks.narrate(`Cycle ${cycle}: ${side(lead)} leads.`);
                await a.wait(0.5);
                return;
            }
            case 'Dice Rolled': {
                this.callbacks.narrate('Rolling the dice…');
                await this.dice.roll(e.payload.faces, a, this.reducedMotion);
                this.callbacks.narrate(`Rolled ${e.payload.faces.map(Meridian.faceName).join(', ')}.`);
                await a.wait(0.25);
                return;
            }
            case 'Die Drafted': {
                const { player, dieId, face, forced } = e.payload;
                this.callbacks.narrate(
                    forced ? `${side(player)} takes the last die, ${Meridian.faceName(face)}.` : `${side(player)} drafts ${Meridian.faceName(face)}.`
                );
                sfx('die-draft');
                await this.dice.draft(dieId, player, a, this.reducedMotion);
                if (this.dice.trayCount === 0) this.focusGoal = 1;
                return;
            }
            case 'Piece Cast': {
                const { player, position, tier, dieId, pairDieId, element, wild } = e.payload;
                // One die Casts a Rune, a pair a Gem; either pulses as its tier.
                const pairName = wild ? 'two Wilds' : `${/^[AEIOU]/.test(Meridian.faceName(element)) ? 'an' : 'a'} ${Meridian.faceName(element)} pair`;
                const tough = this.shown?.options.damage === 'toughness';
                const tone = tough ? ' It pulses: + evolves, × hits.' : tier === 'gem' ? ' It pulses: + evolves, × attacks Runes.' : ' It pulses: + evolves.';
                this.callbacks.narrate(
                    `${side(player)} casts a ${tier === 'gem' ? 'Gem' : 'Rune'} on ${Meridian.coordName(position)} with ${pairDieId !== undefined ? pairName : wild ? 'a Wild' : Meridian.faceName(element)}.${tone}`
                );
                // The die (or the pair) flies to the square and turns into the piece; the supply gives one up.
                const to = cellCenter(position, RUNE_Y);
                const at = cellCenter(position, RUNE_Y + 0.3);
                void this.supplies[player].take(a, this.reducedMotion);
                const token = new RuneToken(this.kit, player, tier);
                token.group.position.copy(to);
                token.group.scale.setScalar(0.001);
                token.group.visible = false;
                this.runes.add(token.group);
                this.tokens.get(key(position))?.group.removeFromParent();
                this.tokens.set(key(position), token);
                const spent = pairDieId !== undefined ? [dieId, pairDieId] : [dieId];
                const arrived = await Promise.all(spent.map((id, i) => this.dice.spend(id, at, a, this.reducedMotion, 0.5 + i * 0.07)));
                if (arrived.includes(false)) return;
                sfx('cast');
                const glow = wild ? PALETTE.wild : PALETTE[element];
                token.group.visible = true;
                this.fx.flash(at, glow, 1.5, 0.35);
                void this.fx.ringWave(to, wild ? PALETTE.wild : '#ffffff', 0.6, a, 0.4);
                this.fx.sparks(at, sideColor(player), 10, 1.4, 0.45);
                // The piece forms out of the die's light: it swells into place with a half turn.
                const grew = await a.tween(this.reducedMotion ? 0.12 : 0.34, (_k, t) => {
                    token.group.scale.setScalar(Math.max(0.001, ease.outBack(t)));
                    if (!this.reducedMotion) token.group.rotation.y = (1 - t) * Math.PI * 0.6;
                }, ease.linear);
                token.group.scale.setScalar(1);
                token.group.rotation.y = 0;
                if (!grew) return;
                return;
            }
            case 'Die Used': {
                // A die used on a piece flies into it and is absorbed; the effect follows.
                const { player, dieId, face, position, use, tier } = e.payload;
                const mark = useMark(use, tier);
                this.callbacks.narrate(
                    use === 'strike'
                        ? `${side(player)} strikes from ${Meridian.coordName(position)} with ${Meridian.faceName(face)}: its × rays fire!`
                        : `${side(player)} ${USE_VERB[use]} ${Meridian.coordName(position)} with ${Meridian.faceName(face)}: ${USE_RESULT[mark]}.`
                );
                const at = cellCenter(position, tier === 'atom' ? ATOM_CORE_Y : RUNE_Y + 0.25);
                sfx('pulse', { rate: 1.35, volume: 0.7 });
                if (!(await this.dice.spend(dieId, at, a, this.reducedMotion, 0.48))) return;
                this.fx.flash(at, FACE_GLOW[face], 1.3, 0.3);
                void this.fx.ringWave(cellCenter(position), markColor(mark) ?? '#ffffff', 0.75, a, 0.4);
                return;
            }
            case 'Piece Evolved': {
                // A new tier, whole again.
                this.cracks.clear(key(e.payload.position));
                if (e.payload.to === 'gem') {
                    // A Rune lights up into a Gem.
                    const token = this.tokens.get(key(e.payload.position));
                    if (!token) return;
                    const at = cellCenter(e.payload.position, RUNE_Y + 0.2);
                    this.fx.sparks(at, FX_COLOR.evolve, 14, 1.8, 0.6);
                    this.fx.flash(at, FX_COLOR.evolve, 1.4);
                    sfx('evolve', { rate: 0.95 + Math.random() * 0.1 });
                    await token.flipTo('gem', a);
                    return;
                } else {
                    // A Gem rises into an Atom.
                    const { player: owner, position } = e.payload;
                    const forged = e.payload.cause === 'direct';
                    const k = key(position);
                    const token = this.tokens.get(k);
                    const color = sideColor(owner);
                    const at = cellCenter(position, ATOM_CORE_Y);
                    this.callbacks.narrate(
                        forged
                            ? `${Meridian.coordName(position)} evolves into an Atom for ${side(owner)}, and it pulses!`
                            : `${Meridian.coordName(position)} evolves into an Atom for ${side(owner)}!`
                    );
                    // Anticipation: the Gem draws its light in and rises.
                    sfx('evolve', { rate: 0.72 });
                    if (token) {
                        void token.burst(a, 2.6);
                        const rose = await a.tween(
                            0.24,
                            (_k, t) => {
                                token.group.position.y = RUNE_Y + (this.reducedMotion ? 0 : 0.14 * ease.outQuad(t));
                                token.group.scale.setScalar(1 - 0.25 * t);
                            },
                            ease.linear
                        );
                        if (!rose) return;
                        token.group.removeFromParent();
                        token.dispose();
                        this.tokens.delete(k);
                    }
                    // Impact: the Atom shoots up where the Gem stood, and the machinery answers.
                    this.atoms.add(k, owner, 0);
                    sfx('atom', { rate: 0.9 });
                    this.environment.surge(color, 0.45);
                    this.fx.flash(at, color, 2.6, 0.55);
                    this.fx.sparks(at, color, 22, 2.3, 0.8);
                    void this.fx.ringWave(cellCenter(position), color, 1.2, a, 0.55);
                    await this.atoms.grow(k, a, this.reducedMotion);
                    return;
                }
            }
            case 'Piece Cracked': {
                // A hit too light to knock it down: a fracture spreads under it, and a pip lights.
                const { owner, position, tier, cracks, toughness } = e.payload;
                const at = cellCenter(position, tier === 'atom' ? ATOM_CORE_Y : RUNE_Y + 0.2);
                this.callbacks.narrate(`${side(owner)}'s ${tier === 'atom' ? 'Atom' : tier === 'gem' ? 'Gem' : 'Rune'} on ${Meridian.coordName(position)} cracks: ${cracks} of ${toughness} hits.`);
                this.cracks.hit(key(position), cracks, toughness, owner, tier);
                this.fx.flash(at, CRACK_COLOR, 1.1, 0.3);
                this.fx.sparks(at, CRACK_COLOR, 10, 1.6, 0.4);
                if (tier === 'atom') this.atoms.energize(key(position), 1.2);
                sfx('break', { rate: 1.45, volume: 0.45 });
                await a.wait(0.18);
                return;
            }
            case 'Piece Attacked': {
                this.cracks.clear(key(e.payload.position));
                if (e.payload.from === 'atom') {
                    // An attack splits an enemy Atom: it falls back to the tile as a Gem.
                    const { player, owner, position } = e.payload;
                    const k = key(position);
                    const at = cellCenter(position, ATOM_CORE_Y);
                    const to = cellCenter(position, RUNE_Y);
                    this.callbacks.narrate(`${side(player)} attacks ${side(owner)}'s Atom on ${Meridian.coordName(position)}: Atom → Gem.`);
                    sfx('break', { rate: 1.18, volume: 0.8 });
                    this.environment.surge(FX_COLOR.attack, 0.3);
                    this.fx.flash(at, sideColor(owner), 2.2, 0.35);
                    this.fx.sparks(at, sideColor(owner), 24, 2.4, 0.7);
                    void this.fx.ringWave(cellCenter(position), FX_COLOR.attack, 0.9, a, 0.45);
                    this.atoms.remove(k);
                    const token = new RuneToken(this.kit, owner, 'gem');
                    const drop = this.reducedMotion ? 0 : 0.55;
                    token.group.position.copy(to).setY(RUNE_Y + drop);
                    this.runes.add(token.group);
                    this.tokens.get(k)?.group.removeFromParent();
                    this.tokens.set(k, token);
                    const fell = await a.tween(0.3, k2 => (token.group.position.y = RUNE_Y + drop * (1 - k2)), ease.inQuad);
                    if (!fell) return;
                    token.group.position.copy(to);
                    sfx('attack', { rate: 0.85 });
                    void this.fx.ringWave(to, sideColor(owner), 0.6, a, 0.35);
                    return;
                } else if (e.payload.from === 'gem') {
                    // A Gem drops to a Rune.
                    const { position } = e.payload;
                    const token = this.tokens.get(key(position));
                    const at = cellCenter(position, RUNE_Y + 0.2);
                    void this.fx.cross(cellCenter(position), FX_COLOR.attack, a, 0.8);
                    this.fx.flash(at, FX_COLOR.attack, 1.3);
                    sfx('attack');
                    if (token) await token.flipTo('rune', a);
                    return;
                } else {
                    const { position } = e.payload;
                    const k = key(position);
                    const token = this.tokens.get(k);
                    const at = cellCenter(position, RUNE_Y);
                    this.callbacks.narrate(`Attack at ${Meridian.coordName(position)}: the Rune breaks!`);
                    sfx('break', { rate: 0.92 + Math.random() * 0.16 });
                    this.environment.surge(FX_COLOR.attack, 0.35);
                    if (token) {
                        this.fx.shatter(at, [token.kit.materials[token.owner][0], token.kit.materials[token.owner][2]], FX_COLOR.attack);
                        token.group.removeFromParent();
                        token.dispose();
                        this.tokens.delete(k);
                    }
                    if (!(await a.wait(0.2))) return;
                    // Every knock-down moves the Force: the broken Rune's energy flies to it.
                    this.forceFed = true;
                    await this.fx.mote(at.clone().setY(RUNE_Y + 0.3), this.force.orbPosition(), FX_COLOR.attack, a, 0.55);
                    return;
                }
            }
            case 'Atom Warped': {
                const { player, dieId, face, element, position } = e.payload;
                const k = key(position);
                const color = sideColor(player);
                const at = cellCenter(position, ATOM_CORE_Y);
                this.callbacks.narrate(`${side(player)} warps the Atom at ${Meridian.coordName(position)} with ${Meridian.faceName(face)}: its energy goes to the Force.`);
                sfx('warp', { rate: 0.8 });
                void this.board.flare(element, a);
                // The die flies into the Atom and pours its light into it.
                const generation = a.generation;
                if (!(await this.dice.spend(dieId, at, a, this.reducedMotion, 0.5))) return;
                this.fx.flash(at, FACE_GLOW[face], 1.4, 0.3);
                this.atoms.energize(k, 1.5);
                if (generation !== a.generation) return;
                // It trembles, swells with light and comes apart.
                sfx('evolve', { rate: 0.6 });
                const broke = await this.atoms.dissolve(k, a, this.reducedMotion, () => {
                    sfx('break', { rate: 0.68, volume: 0.75 });
                    this.environment.surge(color, 0.5);
                    this.fx.flash(at, color, 2.8, 0.55);
                    this.fx.sparks(at, color, 26, 2.2, 0.9);
                    void this.fx.ringWave(cellCenter(position), PALETTE[element], 1.2, a, 0.5);
                });
                if (!broke) return;
                // Its energy runs to the Force.
                sfx('force-gain');
                this.forceFed = true;
                await this.fx.mote(at, this.force.orbPosition(), color, a, 0.6);
                return;
            }
            case 'Force Moved':
                await this.playForce([e]);
                return;
            case 'Dice Pulled': {
                // Each die flies into the Force's marble, is absorbed, and pulls it toward its side.
                const { player, dieIds, faces, force } = e.payload;
                this.callbacks.narrate(`${side(player)} pulls the Force ${force} with ${faces.map(Meridian.faceName).join(' and ')}.`);
                sfx('force-gain');
                this.forceFed = true;
                const orb = this.force.orbPosition();
                await Promise.all(
                    dieIds.map((dieId, i) =>
                        this.dice.spend(dieId, orb, a, this.reducedMotion, 0.6 + i * 0.08).then(ok => {
                            if (ok) this.fx.flash(orb, FACE_GLOW[faces[i]], 1.1, 0.3);
                        })
                    )
                );
                return;
            }
            case 'Cycle Ended':
                this.focusGoal = 0;
                await this.dice.gather(a, this.reducedMotion);
                return;
            case 'Game Ended': {
                const { winner, reason, atoms, ending, line } = e.payload;
                const how = reason === 'atommate' ? 'Atommate' : reason === 'forcebreak' ? 'Forcebreak' : 'Atoms';
                // By Atoms: what ended it, and the count.
                const tally = atoms ? `${atoms.light}–${atoms.dark}` : '';
                const why = reason === 'atoms' && ending ? ENDING_TEXT[ending] : '';
                if (winner === 'draw') {
                    this.callbacks.narrate(why ? `${why}. Atoms ${tally}: the game is a draw.` : 'The game is a draw.');
                    if (why) this.callbacks.banner('Draw', `Atoms ${tally} · ${why}`);
                } else {
                    this.callbacks.narrate(why ? `${why}. ${side(winner)} wins by Atoms, ${tally}!` : `${side(winner)} wins by ${how}!`);
                }
                sfx(winner !== 'draw' && (this.humanSide === null || winner === this.humanSide) ? 'win' : 'lose');
                this.environment.setProgress(1);
                if (winner !== 'draw') {
                    this.environment.surge(sideColor(winner), 1);
                    this.callbacks.banner(`${side(winner)} wins`, why ? `by Atoms · ${tally} · ${why}` : `by ${how}`);
                    for (const [k, token] of this.tokens) {
                        if (token.owner !== winner) continue;
                        const at = cellCenter({ row: Math.floor(k / 4), col: k % 4 }, RUNE_Y + 0.2);
                        this.fx.sparks(at, sideColor(winner), 16, 2.6, 0.9);
                        void token.burst(a, 2.5);
                    }
                    // The winner's Atoms blaze.
                    this.atoms.celebrate(winner, reason === 'atoms' ? 3.2 : 2);
                    for (const k of this.atoms.keysOf(winner)) {
                        this.fx.sparks(cellCenter({ row: Math.floor(k / 4), col: k % 4 }, ATOM_CORE_Y), sideColor(winner), 14, 2.2, 0.9);
                    }
                    if (reason === 'atommate' && line) {
                        // Atommate: light runs down the line of four Atoms, end to end, and each one blazes.
                        const color = sideColor(winner);
                        for (const p of line) this.atoms.energize(key(p), 3.4);
                        void this.fx.beam(cellCenter(line[0], ATOM_CORE_Y), cellCenter(line[3], ATOM_CORE_Y), color, a, { width: 0.16, seconds: 0.7, y: ATOM_CORE_Y });
                        for (const p of line) this.fx.flash(cellCenter(p, ATOM_CORE_Y), color, 2.4, 0.5);
                    } else if (reason !== 'atoms') {
                        this.fx.flash(this.force.orbPosition(), sideColor(winner), 3, 0.9);
                    }
                }
                await a.wait(1.4);
                return;
            }
        }
    }

    // ─── Snapping ───────────────────────────────────────────────────────────

    /** Makes the scene match `state` with no animation. `withoutDice` leaves the tray empty for a roll. */
    /** Snaps, logging instead of throwing so one bad frame can't leave the board half drawn or the game locked. */
    private safeSnap(state: Meridian.State, withoutDice = false): void {
        try {
            this.snap(state, withoutDice);
        } catch (e) {
            console.error('Meridian 3D: could not draw this position.', e);
        }
    }

    private snap(state: Meridian.State, withoutDice = false): void {
        const regions = state.board.map(row => row.map(c => c.element));
        const signature = JSON.stringify(regions);
        if (signature !== this.boardSignature) {
            this.board.setRegions(regions);
            this.boardSignature = signature;
        }
        this.force.leadByForce = state.options.leadRule === 'force';
        this.force.setTarget(state.options.forceTarget);
        if (!this.demoing) {
            this.force.setValue(state.force);
            this.callbacks.forceShown?.(state.force);
        }
        this.atoms.setBoard(state.board);
        this.cracks.sync(state.board, state.options.damage);

        for (const row of state.board) {
            for (const cell of row) {
                const k = key(cell.position);
                const token = this.tokens.get(k);
                // A Rune or a Gem is a stone; an Atom is drawn by the Atom view.
                const stone = cell.piece && cell.piece.tier !== 'atom' ? { owner: cell.piece.owner, tier: cell.piece.tier } : null;
                if (token && (!stone || stone.owner !== token.owner)) {
                    token.group.removeFromParent();
                    token.dispose();
                    this.tokens.delete(k);
                }
                if (!stone) continue;
                let t = this.tokens.get(k);
                if (!t) {
                    t = new RuneToken(this.kit, stone.owner, stone.tier);
                    this.runes.add(t.group);
                    this.tokens.set(k, t);
                }
                t.setTier(stone.tier);
                t.group.position.copy(cellCenter(cell.position, RUNE_Y));
                t.group.rotation.set(0, 0, 0);
                t.group.scale.setScalar(1);
            }
        }
        // Supply coins show the lit face, like every Rune on the board.
        for (const s of ['light', 'dark'] as const) this.supplies[s].setCount(state.supply[s], 'gem');

        // The last cycle's dice sink away before Game Ended; leave them gone.
        const sunk = state.phase === 'game-over' && this.dice.count === 0;
        if (withoutDice) this.dice.clear();
        else if (!sunk) this.dice.snap(state);
        this.focusGoal = state.phase !== 'draft' && this.dice.trayCount === 0 ? 1 : 0;
        this.shown = state;
        this.environment.setProgress(matchProgress(state));
        if (this.layoutPending && !this.running) this.applyLayout();
    }

    dispose(): void {
        this.disposed = true;
        this.cancel();
        this.renderer.setAnimationLoop(null);
        this.canvas.removeEventListener('pointermove', this.onPointerMove);
        this.canvas.removeEventListener('pointerdown', this.onPointerDown);
        this.canvas.removeEventListener('pointerup', this.onPointerUp);
        this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
        this.canvas.removeEventListener('pointercancel', this.onPointerCancel);
        window.removeEventListener('pointermove', this.onWindowPointer);
        window.matchMedia('(prefers-reduced-motion: reduce)').removeEventListener('change', this.onMotionPreference);
        // First: the environment owns textures held only in shader uniforms and instancing buffers, which the sweep misses.
        this.environment.dispose();
        this.atoms.dispose();
        this.unDemo();
        this.force.dispose();
        this.rayPreview.dispose();
        this.cracks.dispose();
        this.scene.traverse(o => {
            if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.Sprite) {
                o.geometry?.dispose();
                const mats = Array.isArray(o.material) ? o.material : [o.material];
                for (const m of mats) {
                    for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
                    m.dispose();
                }
            }
        });
        this.composer?.dispose();
        this.sound.dispose();
        this.renderer.dispose();
        // The canvas goes with the stage (a theme change builds a new one): free its context now, not at collection.
        this.renderer.forceContextLoss();
    }
}
