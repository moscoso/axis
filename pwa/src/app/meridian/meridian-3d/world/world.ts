import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Meridian, PlayerSide, Position } from 'axis-models';
import { AxisView } from './axis-view';
import { BoardView, CellMark, MARK_COLOR } from './board-view';
import { CRYSTAL_CORE_Y, CrystalView } from './crystal-view';
import { DiceView } from './dice-view';
import { CelestialEnvironment } from './environment';
import { Fx } from './fx';
import { CELL, cellCenter, computeLayout, Layout, RUNE_Y, SceneMode, TILE_TOP } from './layout';
import { ACTION_COLOR } from './mark-colors';
import { FACE_GLOW } from './piece-textures';
import { RayLine, RayPreview } from './ray-preview';
import { RiftView } from './rift-view';
import { RuneKit, RuneToken } from './rune-view';
import { PlayOptions, SoundBank, SoundCue } from './sound';
import { FX_COLOR, glowTexture, markerTexture, MarkerKind, PALETTE, ringTexture } from './textures';
import { Animator, ease } from './tween';

export interface WorldCallbacks {
    /** True from the moment a change is queued until its animation has played. */
    busy(busy: boolean): void;
    hoverCell(position: Position | null): void;
    tapCell(position: Position): void;
    /** What tapping a square would do right now, read straight from the controller. */
    markAt(position: Position): CellMark | null;
    tapDie(dieId: number): void;
    /** A short line describing what is being animated ('' when idle). */
    narrate(text: string): void;
    /** A large, brief title such as "Round 2". */
    banner(title: string, subtitle: string): void;
    /** On touch screens the first tap on a square previews it; this reports that state. */
    touchPreview(armed: boolean): void;
    /** Regions: the Axis lane under the pointer (null when none). */
    hoverLane(element: Meridian.Element | null): void;
    /** Regions: push this lane with the selected Light/Dark die. */
    tapLane(element: Meridian.Element): void;
}

/** A change for the world to play: the engine's events and the state they lead to. */
export interface WorldChange {
    kind: 'action' | 'start' | 'undo';
    to: Meridian.State;
    events: Meridian.MeridianEvent[];
}

export interface Preview {
    ghost: { position: Position; owner: PlayerSide; state: Meridian.RuneState } | null;
    effects: Meridian.CellEffect[];
    rift: number | null;
    /** Regions: lanes the move would change, and where they would end up. */
    lanes: { element: Meridian.Element; value: number }[] | null;
    /** v3.5: the pulse the move would fire, ray by ray. */
    pulse?: PulseShape | null;
    /** v3.5: the Crystal a Transmute would sacrifice. */
    consumed?: Position | null;
}

/** A v3.5 pulse: who fired it, from where, and each ray's path and end. */
export interface PulseShape {
    player: PlayerSide;
    position: Position;
    rays: Meridian.PulseRay[];
    /** v3.6: fired from a Crystal, so every ray both charges and attacks. */
    queen?: boolean;
}

export interface Interaction {
    marks: Map<number, CellMark>;
    markColor: string;
    hovered: Position | null;
    armed: Meridian.Element | null;
    /** Regions: target squares where the armed die resonates. */
    resonant: ReadonlySet<number>;
    /** Regions: lanes the selected Light/Dark die can push, lit in `laneColor`. */
    pickableLanes: Set<Meridian.Element>;
    laneColor: string;
    hoveredLane: Meridian.Element | null;
    clickableDice: Set<number>;
    selectedDie: number | null;
    /** v3.5+: both dice chosen together as a pair (Build, Warp); empty otherwise. */
    pairDice: number[];
    preview: Preview | null;
    /** v3.5: your Crystals a Transmute (both dice) could sacrifice. */
    transmute?: ReadonlySet<number>;
}

const key = (p: Position) => p.row * 4 + p.col;
const NO_KEYS: ReadonlySet<number> = new Set();

/** The scene a game is dressed for (see `SceneMode`). */
const sceneMode = (state: Meridian.State): SceneMode =>
    Meridian.isCrystals(state) ? 'crystals' : Meridian.isRegions(state) ? 'regions' : 'lines';

/** v3.5+: what a die does to the piece it lands on, as the narration says it: the action, then its result. */
const TARGET_VERB: Record<Meridian.TargetEffect, string> = {
    activate: 'evolves',
    detonate: 'bursts',
    forge: 'evolves',
    crack: 'attacks',
    strike: 'attacks',
    shatter: 'attacks',
};
const TARGET_RESULT: Record<Meridian.TargetEffect, string> = {
    activate: 'Rune → Gem',
    detonate: 'the Gem is lost, and it pulses',
    forge: 'Gem → Atom',
    crack: 'Atom → Gem',
    strike: 'Gem → Rune',
    shatter: 'the Rune breaks',
};

/** v3.5+: what ended a game decided by Atoms, as the banner says it. */
const ENDING_TEXT: Record<Meridian.CrystalEnding, string> = {
    supply: 'A supply ran out',
    'full-board': 'The board is full',
    'round-cap': 'The last cycle is over',
    deadlock: 'No one can act',
};

/** v3.5: an event a pulse caused, which follows its Pulse Fired. */
const isPulseEffect = (e: Meridian.MeridianEvent): boolean =>
    e.type === 'Rune Crystallized' ||
    e.type === 'Crystal Cracked' ||
    ((e.type === 'Rune Charged' || e.type === 'Rune Exhausted' || e.type === 'Rune Shattered') && e.payload.cause === 'pulse') ||
    (e.type === 'Rift Moved' && (e.payload.cause === 'shatter' || e.payload.cause === 'crystal' || e.payload.cause === 'strike'));

/**
 * The ray's color: a Rune's orthogonal rays charge, its diagonal rays attack.
 * A Crystal's pulse (v3.6) does both on every ray, so its rays all shine in the
 * pulser's own color.
 */
const rayColor = (ray: Meridian.PulseRay, queen?: { player: PlayerSide }): string =>
    queen ? (queen.player === 'light' ? '#ffe2b0' : PALETTE.dark) : ray.direction.row === 0 || ray.direction.col === 0 ? FX_COLOR.charge : FX_COLOR.strike;

/** How many of the pulser's Crystals a ray passed through (every square on its path but the one it stopped on). */
const conducted = (ray: Meridian.PulseRay): number => (ray.end === 'edge' ? ray.path.length : Math.max(0, ray.path.length - 1));

/**
 * Where a ray's light should stop, in world (x, z): short of an enemy Crystal's
 * face, on a Rune, at an empty square's centre, or at the board's edge.
 */
function rayEnd(source: Position, ray: Meridian.PulseRay, out = new THREE.Vector3()): THREE.Vector3 {
    const last = ray.path.at(-1) ?? source;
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

/**
 * How close a match is to its end, 0…1, for the environment: the furthest of
 * how full the board is, how near a side is to its claims (regions), and how
 * far the Rift has gone (lines). v3.5: the Rift, the emptier supply and the
 * round cap.
 */
function matchProgress(state: Meridian.State): number {
    if (state.phase === 'game-over') return 1;
    const open = state.board.flat().filter(c => c.crux === null);
    const fill = open.filter(c => c.rune).length / Math.max(1, open.length);
    if (Meridian.isCrystals(state)) {
        const o = state.options;
        const supply = 1 - Math.min(state.supply.light, state.supply.dark) / Math.max(1, o.supply);
        const rounds = o.roundCap > 0 ? state.round / o.roundCap : 0;
        return Math.min(1, Math.max(Math.abs(state.rift) / Math.max(1, o.riftTarget), supply, rounds));
    }
    if (Meridian.isRegions(state)) {
        const { claims } = Meridian.axisTally(state);
        const length = state.options.laneLength;
        const lean = Math.max(...Meridian.ELEMENTS.map(el => (state.claims[el] ? 0 : Math.abs(state.lanes[el]) / length)));
        const claimed = Math.max(claims.light, claims.dark) / state.options.claimsToWin;
        return Math.min(1, Math.max(fill, claimed + lean / (2 * state.options.claimsToWin)));
    }
    return Math.min(1, Math.max(fill, Math.abs(state.rift) / state.options.riftTarget));
}

/** Render settings per quality level; the world steps down a level after sustained slow frames. */
const QUALITY = [
    { dpr: 1.25, pixels: 2.0e6 }, // 0: no bloom
    { dpr: 1, pixels: 1.5e6 }, // 1: bloom (phones start here)
    { dpr: 1.25, pixels: 2.3e6 }, // 2: bloom
];
const sideColor = (s: PlayerSide) => (s === 'light' ? '#ffe2b0' : PALETTE.dark);

/** Coins waiting at a player's edge; one flies to the board with each Place. */
class SupplyStack {
    readonly group = new THREE.Group();
    private coins: THREE.Mesh[] = [];
    private faceUp: Meridian.RuneState = 'exhausted';

    constructor(
        private readonly kit: RuneKit,
        readonly side: PlayerSide
    ) {}

    setBase(base: THREE.Vector3): void {
        this.group.position.copy(base);
    }

    setCount(count: number, faceUp: Meridian.RuneState): void {
        if (count === this.coins.length && faceUp === this.faceUp) return;
        this.faceUp = faceUp;
        for (const c of this.coins) this.group.remove(c);
        this.coins = [];
        for (let i = 0; i < count; i++) {
            const coin = new THREE.Mesh(this.kit.geometry[this.side], this.kit.materials[this.side]);
            coin.scale.setScalar(0.72);
            coin.rotation.x = faceUp === 'active' ? 0 : Math.PI;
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

    /** Adds a coin on top: a Rune back from the board. */
    push(): void {
        this.setCount(this.coins.length + 1, this.faceUp);
    }

    /** Removes the top coin and returns where it was. */
    pop(): THREE.Vector3 {
        const coin = this.coins.pop();
        if (!coin) return this.group.position.clone().setY(0.4);
        const at = coin.getWorldPosition(new THREE.Vector3());
        this.group.remove(coin);
        return at;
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
    private readonly rift = new RiftView();
    /** Regions map: the four element lanes, shown in the Rift's place. */
    private readonly axis = new AxisView();
    /** What the board is dressed for: the shown game's map and rules. */
    private mode: SceneMode = 'lines';
    private readonly fx: Fx;
    private readonly kit = new RuneKit();
    /** v3.5: the Crystals on the board. */
    private readonly crystals = new CrystalView(this.kit);
    /** v3.5: the hovered move's pulse, as faint paths. */
    private readonly rayPreview = new RayPreview();
    private readonly sound = new SoundBank();
    /** The human's side against the bot (for win/lose sounds); null in pass and play. */
    private humanSide: PlayerSide | null = null;
    private selectedDie: number | null = null;
    private pairChosen = false;
    private readonly runes = new THREE.Group();
    private readonly tokens = new Map<number, RuneToken>();
    private readonly supplies: Record<PlayerSide, SupplyStack>;
    private readonly ghosts = new Map<string, RuneToken>();
    private readonly markers: THREE.Sprite[] = [];
    private readonly markerTextures = new Map<MarkerKind, THREE.Texture>();
    /** Sky, platform, distant structures and ambient particles. */
    private readonly environment = new CelestialEnvironment();

    private layout: Layout = computeLayout(16 / 9);
    /** The HUD area's aspect ratio, kept so a change of map can re-frame without a resize. */
    private areaAspect = 16 / 9;
    private shown: Meridian.State | null = null;
    /** The board dressing on show: the Crux set (lines map) or the region map. */
    private boardSignature = '';
    private queue: WorldChange[] = [];
    private running = false;
    private layoutPending = false;

    private width = 1;
    private height = 1;
    private slot: DOMRect | null = null;
    private readonly baseCamPos = new THREE.Vector3();
    private readonly baseTarget = new THREE.Vector3();
    /** Camera framings: everything (dice in the tray) and just the board and racks (tray empty). */
    private readonly framing = {
        full: { pos: new THREE.Vector3(), target: new THREE.Vector3() },
        focus: { pos: new THREE.Vector3(), target: new THREE.Vector3() },
    };
    /** 0 = full framing, 1 = focused on the board; eases toward `focusGoal`. */
    private focusMix = 0;
    private focusGoal = 0;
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

    private interaction: Interaction | null = null;
    private hoverKey: number | null = null;
    private hoverDie: number | null = null;
    private hoverLaneEl: Meridian.Element | null = null;
    private touchArmedKey: number | null = null;
    private touchArmedLane: Meridian.Element | null = null;
    private pointerDown: { x: number; y: number; t: number; type: string } | null = null;

    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly callbacks: WorldCallbacks
    ) {
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.0;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        const mobile = Math.min(window.innerWidth, window.innerHeight) < 600;
        this.quality = mobile ? 1 : 2;

        this.scene.background = this.environment.background;
        this.scene.fog = this.environment.fog;
        this.environment.setQuality(this.quality);
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environmentIntensity = 0.45;
        this.crystals.setEnvironment(this.scene.environment);
        pmrem.dispose();

        // Lighting: cool navy-violet ambience, one warm golden key that casts the
        // shadows, a cool violet rim from behind, and a faint warm back light from
        // the monument behind Dark's side.
        this.scene.add(new THREE.HemisphereLight('#8290e8', '#120c22', 0.5));
        this.key = new THREE.DirectionalLight('#ffdcaa', 2.3);
        this.key.position.set(-5, 12, 7);
        this.key.target.position.set(1, 0, 0);
        this.key.castShadow = true;
        this.key.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
        Object.assign(this.key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 2, far: 30 });
        this.key.shadow.bias = -0.0004;
        this.key.shadow.normalBias = 0.02;
        this.scene.add(this.key, this.key.target);
        const rim = new THREE.DirectionalLight('#8a7dff', 0.95);
        rim.position.set(6, 6, -10);
        const back = new THREE.DirectionalLight('#ffb867', 0.35);
        back.position.set(0, 7, -20);
        this.scene.add(rim, back);

        const glow = glowTexture();
        this.fx = new Fx(glow, ringTexture());
        this.dice.sound = this.sound;
        this.supplies = { light: new SupplyStack(this.kit, 'light'), dark: new SupplyStack(this.kit, 'dark') };
        this.scene.add(
            this.board.group,
            this.dice.group,
            this.rift.group,
            this.axis.group,
            this.runes,
            this.crystals.group,
            this.rayPreview.group,
            this.fx.group,
            this.supplies.light.group,
            this.supplies.dark.group,
            this.environment.group
        );

        // Enough chips for a v3.5 pulse that touches all eight neighbors, plus the square acted on.
        for (let i = 0; i < 10; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
            sprite.visible = false;
            sprite.renderOrder = 20;
            this.markers.push(sprite);
            this.scene.add(sprite);
        }

        this.board.setCruxes(Meridian.PINWHEEL);
        this.boardSignature = JSON.stringify(Meridian.PINWHEEL);
        this.rift.setTarget(Meridian.DEFAULT_OPTIONS.riftTarget);
        this.axis.setLength(Meridian.DEFAULT_OPTIONS.laneLength);

        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.setReducedMotion(media.matches);
        media.addEventListener('change', this.onMotionPreference);

        canvas.addEventListener('pointermove', this.onPointerMove);
        canvas.addEventListener('pointerdown', this.onPointerDown);
        canvas.addEventListener('pointerup', this.onPointerUp);
        canvas.addEventListener('pointerleave', this.onPointerLeave);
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
        const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 0.93);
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

    /** Whose win the win sound celebrates; null when both players are human. */
    setPerspective(humanSide: PlayerSide | null): void {
        this.humanSide = humanSide;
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
        this.areaAspect = area.width / Math.max(1, area.height);
        const layout = computeLayout(this.areaAspect, this.mode);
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
        this.frame(this.layout.bounds, this.framing.full);
        this.frame(this.layout.focus, this.framing.focus);
        this.applyFraming();
    }

    private applyFraming(): void {
        const k = this.focusMix * this.focusMix * (3 - 2 * this.focusMix);
        this.baseCamPos.lerpVectors(this.framing.full.pos, this.framing.focus.pos, k);
        this.baseTarget.lerpVectors(this.framing.full.target, this.framing.focus.target, k);
    }

    /** Frames `box` inside the HUD's free area, from a fixed tilt. */
    private frame(box: THREE.Box3, out: { pos: THREE.Vector3; target: THREE.Vector3 }): void {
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
        const elevation = THREE.MathUtils.degToRad(this.layout.portrait ? 63 : 57);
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
        this.dice.tick(dt, still);
        this.rift.tick(dt, still);
        this.axis.tick(dt, still);
        this.crystals.tick(dt, still);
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
        if (Math.abs(this.focusGoal - this.focusMix) > 0.0005) {
            this.focusMix += (this.focusGoal - this.focusMix) * focusStep;
            this.applyFraming();
        }

        // Parallax: the camera eases toward the pointer, around a fixed target.
        this.parallax.lerp(this.parallaxGoal, Math.min(1, dt * 3));
        const right = this.camRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
        const up = this.camUp.setFromMatrixColumn(this.camera.matrixWorld, 1);
        const drift = still ? 0 : 1;
        const introScale = 1 + 0.45 * this.intro;
        this.camera.position
            .copy(this.baseTarget)
            .add(this.camOffset.copy(this.baseCamPos).sub(this.baseTarget).multiplyScalar(introScale))
            .addScaledVector(right, drift * (this.parallax.x * 0.45 + Math.sin(this.time * 0.25) * 0.08))
            .addScaledVector(up, drift * (this.parallax.y * 0.3 + Math.cos(this.time * 0.2) * 0.05));
        this.camera.lookAt(this.baseTarget);

        if (this.composer) this.composer.render(dt);
        else this.renderer.render(this.scene, this.camera);
        this.adaptQuality(raw);
    };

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

    private pick(e: PointerEvent): { cell: Position | null; die: number | null; lane: Meridian.Element | null } {
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        const dieHit = this.raycaster.intersectObjects(this.dice.pickables(), false)[0];
        if (dieHit) return { cell: null, die: dieHit.object.userData['dieId'] as number, lane: null };
        if (this.axis.group.visible) {
            const laneHit = this.raycaster.intersectObjects(this.axis.pickables(), false)[0];
            if (laneHit) return { cell: null, die: null, lane: laneHit.object.userData['element'] as Meridian.Element };
        }
        const crystal = this.crystals.pick(this.raycaster);
        if (crystal) return { cell: crystal, die: null, lane: null };
        const tileHit = this.raycaster.intersectObjects(this.board.tiles, false)[0];
        return { cell: tileHit ? (tileHit.object.userData['position'] as Position) : null, die: null, lane: null };
    }

    private canPickLane(lane: Meridian.Element | null): lane is Meridian.Element {
        return lane !== null && !!this.interaction?.pickableLanes.has(lane);
    }

    private setHoverLane(lane: Meridian.Element | null): void {
        if (lane === this.hoverLaneEl) return;
        this.hoverLaneEl = lane;
        this.callbacks.hoverLane(lane);
    }

    private readonly onWindowPointer = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        this.parallaxGoal.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };

    private readonly onPointerMove = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        const { cell, die, lane } = this.pick(e);
        this.setHoverDie(die);
        this.setHoverLane(this.canPickLane(lane) ? lane : null);
        const k = cell ? key(cell) : null;
        if (k !== this.hoverKey) {
            this.hoverKey = k;
            this.callbacks.hoverCell(cell);
        }
        const clickable =
            (die !== null && this.interaction?.clickableDice.has(die)) || (k !== null && this.interaction?.marks.has(k)) || this.canPickLane(lane);
        this.canvas.style.cursor = clickable ? 'pointer' : '';
    };

    private setHoverDie(die: number | null): void {
        if (die === this.hoverDie) return;
        this.hoverDie = die;
        this.pushDiceInteraction();
    }

    private readonly onPointerDown = (e: PointerEvent) => {
        this.pointerDown = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType };
    };

    private readonly onPointerUp = (e: PointerEvent) => {
        const down = this.pointerDown;
        this.pointerDown = null;
        if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12 || performance.now() - down.t > 800) return;
        const { cell, die, lane } = this.pick(e);
        if (die !== null) {
            this.disarmTouch();
            this.callbacks.tapDie(die);
            return;
        }
        if (lane !== null) {
            if (!this.canPickLane(lane)) {
                this.disarmTouch(true);
                return;
            }
            // Mouse clicks push at once; on touch the first tap previews and a second tap on the same lane confirms.
            if (e.pointerType === 'mouse' || this.touchArmedLane === lane) {
                this.disarmTouch(true);
                this.callbacks.tapLane(lane);
                return;
            }
            this.disarmTouch(true);
            this.touchArmedLane = lane;
            this.setHoverLane(lane);
            this.callbacks.touchPreview(true);
            return;
        }
        if (!cell) {
            this.disarmTouch(true);
            return;
        }
        const k = key(cell);
        const mark = this.callbacks.markAt(cell);
        if (e.pointerType === 'mouse' || mark === 'override-source' || !mark) {
            this.disarmTouch(!mark);
            this.callbacks.tapCell(cell);
            return;
        }
        // Touch: first tap previews, second tap on the same square confirms.
        if (this.touchArmedKey === k) {
            this.disarmTouch();
            this.callbacks.tapCell(cell);
        } else {
            this.touchArmedLane = null;
            this.setHoverLane(null);
            this.touchArmedKey = k;
            this.hoverKey = k;
            this.callbacks.hoverCell(cell);
            this.callbacks.touchPreview(true);
        }
    };

    private disarmTouch(clearHover = false): void {
        if (this.touchArmedKey !== null || this.touchArmedLane !== null) {
            this.touchArmedKey = null;
            this.touchArmedLane = null;
            this.callbacks.touchPreview(false);
        }
        if (clearHover && this.hoverKey !== null) {
            this.hoverKey = null;
            this.callbacks.hoverCell(null);
        }
        if (clearHover) this.setHoverLane(null);
    }

    private readonly onPointerLeave = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        this.setHoverDie(null);
        this.setHoverLane(null);
        if (this.hoverKey !== null) {
            this.hoverKey = null;
            this.callbacks.hoverCell(null);
        }
    };

    // ─── Interaction from the controller ────────────────────────────────────

    setInteraction(interaction: Interaction): void {
        this.interaction = interaction;
        const hovered = interaction.hovered ? key(interaction.hovered) : null;
        if (this.touchArmedKey !== null && !interaction.marks.has(this.touchArmedKey)) this.disarmTouch();
        if (this.touchArmedLane !== null && !interaction.pickableLanes.has(this.touchArmedLane)) this.disarmTouch();
        // v3.5+: a resonant square is a Cast like any other, so its ring wears the Cast color (its territory still glows).
        const resonantColor = this.mode === 'crystals' ? ACTION_COLOR.resonate : interaction.armed ? PALETTE[interaction.armed] : '#ffffff';
        this.board.setMarks(interaction.marks, hovered, new THREE.Color(interaction.markColor), interaction.resonant, resonantColor);
        this.board.setArmed(interaction.armed);
        // Hovering a lane lights the territory it belongs to.
        this.board.setFocusRegion(interaction.hoveredLane);
        this.axis.setPickable(interaction.pickableLanes, interaction.laneColor, interaction.hoveredLane);
        const consumed = interaction.preview?.consumed;
        this.crystals.setTransmute(interaction.transmute ?? NO_KEYS, consumed ? key(consumed) : null);
        if (interaction.selectedDie !== null && interaction.selectedDie !== this.selectedDie) this.sound.play('die-select');
        if (interaction.pairDice.length && !this.pairChosen) this.sound.play('die-select', { rate: 1.2 });
        this.selectedDie = interaction.selectedDie;
        this.pairChosen = interaction.pairDice.length > 0;
        this.pushDiceInteraction();
        this.showPreview(interaction.preview);
    }

    private pushDiceInteraction(): void {
        const i = this.interaction;
        this.dice.setInteraction(i?.clickableDice ?? new Set(), i?.selectedDie ?? null, this.hoverDie, new Set(i?.pairDice ?? []));
    }

    private showPreview(preview: Preview | null): void {
        for (const ghost of this.ghosts.values()) ghost.group.visible = false;
        for (const m of this.markers) m.visible = false;
        this.rift.setPreview(preview?.rift ?? null);
        this.axis.setPreview(preview?.lanes ?? null);
        this.showPulsePreview(preview?.pulse ?? null);
        if (!preview) return;
        if (preview.ghost) {
            const id = `${preview.ghost.owner}-${preview.ghost.state}`;
            let ghost = this.ghosts.get(id);
            if (!ghost) {
                ghost = new RuneToken(this.kit, preview.ghost.owner, preview.ghost.state, true);
                this.ghosts.set(id, ghost);
                this.scene.add(ghost.group);
            }
            ghost.group.position.copy(cellCenter(preview.ghost.position, RUNE_Y + 0.12));
            ghost.group.visible = true;
        }
        const perCell = new Map<number, number>();
        let used = 0;
        for (const effect of preview.effects) {
            if (effect.kind === 'placed' || used >= this.markers.length) continue;
            const k = key(effect.position);
            const stack = perCell.get(k) ?? 0;
            perCell.set(k, stack + 1);
            const sprite = this.markers[used++];
            let tex = this.markerTextures.get(effect.kind);
            if (!tex) {
                tex = markerTexture(effect.kind);
                this.markerTextures.set(effect.kind, tex);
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
     * v3.5: the hovered move's pulse as faint paths. Rays that act, pass
     * through Crystals or are blocked are drawn; the rest would only add noise.
     * The Crystals a ray would pass through glow.
     */
    private showPulsePreview(pulse: PulseShape | null): void {
        const lines: RayLine[] = [];
        const conduct = new Set<number>();
        if (pulse) {
            const from = cellCenter(pulse.position);
            for (const ray of pulse.rays) {
                const through = conducted(ray);
                for (let i = 0; i < through; i++) conduct.add(key(ray.path[i]));
                if (ray.end !== 'effect' && ray.end !== 'blocked' && through === 0) continue;
                lines.push({
                    from,
                    to: rayEnd(pulse.position, ray),
                    color: rayColor(ray, pulse.queen ? pulse : undefined),
                    strength: ray.end === 'effect' ? 1 : ray.end === 'blocked' ? 0.6 : 0.45,
                    wall: ray.end === 'blocked',
                });
            }
        }
        this.rayPreview.set(lines);
        this.crystals.setConduct(conduct);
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
                if (this.mode === 'crystals') void this.introCrystals();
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

    /** v3.5: a new game's starting Crystals rise out of the board as the camera settles. */
    private async introCrystals(): Promise<void> {
        const a = this.animator;
        await this.crystals.appear(a, this.reducedMotion, 0.55, (k, owner) => {
            const p = { row: Math.floor(k / 4), col: k % 4 };
            const color = sideColor(owner);
            this.fx.flash(cellCenter(p, CRYSTAL_CORE_Y), color, 1.6, 0.5);
            this.fx.sparks(cellCenter(p, CRYSTAL_CORE_Y), color, 12, 1.6, 0.6);
            void this.fx.ringWave(cellCenter(p), color, 0.8, a, 0.5);
            this.sound.play('charge', { rate: 0.8, volume: 0.6 });
        });
    }

    private async play(events: Meridian.MeridianEvent[], generation: number): Promise<void> {
        let pending: Promise<unknown>[] = [];
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            const parallel = event.type === 'Rune Charged' && event.payload.cause === 'rally';
            if (!parallel && pending.length) {
                await Promise.all(pending);
                pending = [];
            }
            if (generation !== this.animator.generation) return;
            if (event.type === 'Pulse Fired' && event.payload.rays) {
                // v3.5: the pulse's effects land together, each as its ray arrives; the Rift moves after.
                const effects: Meridian.MeridianEvent[] = [];
                const rifts: Meridian.MeridianEvent[] = [];
                while (i + 1 < events.length && isPulseEffect(events[i + 1])) {
                    const next = events[++i];
                    (next.type === 'Rift Moved' ? rifts : effects).push(next);
                }
                await this.playPulse({ ...event.payload, rays: event.payload.rays }, effects);
                for (const rift of rifts) {
                    if (generation !== this.animator.generation) return;
                    if (rift.type === 'Rift Moved' && rift.payload.cause === 'crystal') {
                        await this.crystalsToRift(event.payload.player, event.payload.rays);
                        if (generation !== this.animator.generation) return;
                    }
                    await this.playEvent(rift);
                }
                continue;
            }
            const done = this.playEvent(event);
            if (parallel) {
                pending.push(done);
                await this.animator.wait(0.09);
            } else {
                await done;
            }
            if (generation !== this.animator.generation) return;
        }
        await Promise.all(pending);
    }

    /**
     * v3.5: a pulse. A ring leaves the source and eight rays run out in
     * straight lines, orthogonal ones in the charge color and diagonal ones in
     * the strike color. Each passes through the pulser's own Crystals, which
     * light up as it goes, and stops where the engine says: on a Rune it acts
     * on (that effect plays as it arrives), against an enemy Crystal as against
     * a wall, or fading quickly at an empty square, the edge or a Rune it
     * leaves alone. No ray branches or carries on past its stop.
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
        if (pulse.queen) {
            // A Crystal's pulse: a brighter burst at the source.
            this.crystals.energize(key(position), 2.4);
            this.fx.flash(origin.clone().setY(CRYSTAL_CORE_Y), color, 2, 0.4);
        }
        await Promise.all(rays.map(ray => this.playRay(position, ray, byKey, pulse.queen ? pulse : undefined)));
        // Anything no ray reached (there shouldn't be any) still plays, so the scene stays honest.
        for (const e of byKey.values()) await this.playEvent(e);
    }

    /**
     * v3.6: the pulser's Crystals that a pulse reached send their energy to
     * the Rift, one mote each, before it moves: the ones a ray passed through,
     * and (without conduction) one a ray stopped on.
     */
    private async crystalsToRift(player: PlayerSide, rays: Meridian.PulseRay[]): Promise<void> {
        const a = this.animator;
        const own = new Set(this.crystals.keysOf(player));
        const reached: Position[] = [];
        for (const ray of rays) {
            const cells = ray.path.slice(0, conducted(ray));
            const stop = ray.path.at(-1);
            if (ray.end === 'blocked' && stop && own.has(key(stop))) cells.push(stop);
            reached.push(...cells.filter(p => own.has(key(p))));
        }
        if (!reached.length) return;
        const color = sideColor(player);
        const orb = this.rift.orbPosition();
        this.sound.play('rift-push', { volume: 0.7 });
        await Promise.all(
            reached.map((p, i) => {
                this.crystals.energize(key(p), 2.2);
                return a.wait(i * 0.06).then(ok => (ok ? this.fx.mote(cellCenter(p, CRYSTAL_CORE_Y), orb.clone(), color, a, 0.5) : undefined));
            })
        );
    }

    private async playRay(
        source: Position,
        ray: Meridian.PulseRay,
        effects: Map<number, Meridian.MeridianEvent>,
        queen?: { player: PlayerSide }
    ): Promise<void> {
        const color = rayColor(ray, queen);
        const from = cellCenter(source);
        const to = rayEnd(source, ray);
        const through = conducted(ray);
        const strong = ray.end === 'effect' || ray.end === 'blocked' || through > 0;
        const distance = Math.max(0.001, from.distanceTo(to));
        // Where the head reaches each Crystal it passes through, as a fraction of the way.
        const marks = ray.path.slice(0, through).map(p => from.distanceTo(cellCenter(p)) / distance);
        let next = 0;
        const arrived = await this.fx.ray(from, to, color, this.animator, {
            seconds: 0.06 + 0.13 * (distance / CELL),
            width: strong ? 0.085 : 0.055,
            strength: strong ? 1 : 0.55,
            fade: strong ? 0.3 : 0.14,
            onHead: k => {
                while (next < marks.length && k >= marks[next]) {
                    const p = ray.path[next++];
                    this.crystals.energize(key(p), 1.8);
                    this.fx.flash(cellCenter(p, CRYSTAL_CORE_Y), color, 0.9, 0.28);
                }
            },
        });
        if (!arrived) return;
        const stop = ray.path.at(-1);
        if (ray.end === 'effect' && stop) {
            const effect = effects.get(key(stop));
            effects.delete(key(stop));
            if (effect) await this.playEvent(effect);
        } else if (ray.end === 'blocked' && stop) {
            // An enemy Crystal stops it dead, like a wall: sparks thrown back, the Crystal untouched.
            const back = from.clone().sub(to).setY(0).normalize();
            const at = to.clone().setY(TILE_TOP + 0.24);
            this.crystals.energize(key(stop), 1.2);
            this.fx.flash(at, color, 1.2, 0.25);
            this.fx.sparks(at, color, 12, 1.8, 0.4, back);
            this.sound.play('dice-hit', { volume: 0.55, rate: 0.7 });
        } else if (ray.end === 'unaffected' && stop) {
            this.fx.flash(cellCenter(stop, RUNE_Y + 0.15), color, 0.6, 0.2);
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
            case 'Round Started': {
                const { round, lead } = e.payload;
                // v3.5: the Rift decides who leads; say so, since it changes from round to round.
                const rift = this.rift.current;
                const why =
                    this.mode !== 'crystals' || this.shown?.options.leadRule === 'alternate' || round === 1
                        ? ''
                        : rift !== 0
                          ? ` · the Force favors ${side(lead)}`
                          : ' · the Force is even';
                this.callbacks.banner(`Cycle ${round}`, `${side(lead)} leads${why}`);
                sfx('round-start');
                this.callbacks.narrate(`Cycle ${round}: ${side(lead)} leads.`);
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
            case 'Rune Placed': {
                const { player, position, state, override, dieId, pairDieId, element, resonant, wild } = e.payload;
                const crystals = this.mode === 'crystals';
                const o = this.shown?.options;
                // v3.7: a Rune Cast still pulses, charging along + only.
                const runePulse = !!o?.ladder && !!o.runePulse;
                // v3.8: one die Casts a Rune, a pair a Gem; either pulses as its tier.
                const pairName = wild ? 'two Wilds' : `${/^[AEIOU]/.test(Meridian.faceName(element)) ? 'an' : 'a'} ${Meridian.faceName(element)} pair`;
                const tone = o?.tiers && crystals
                    ? state === 'active'
                        ? ' It pulses: + evolves, × attacks Runes.'
                        : ' It pulses: + evolves.'
                    : resonant
                    ? crystals
                        ? ' It resonates, and it pulses!'
                        : ' It resonates!'
                    : crystals
                      ? runePulse
                          ? ' Its pulse charges along +.'
                          : ' No pulse.'
                      : '';
                this.callbacks.narrate(
                    `${side(player)} casts a ${state === 'active' ? 'Gem' : 'Rune'} on ${Meridian.coordName(position)} with ${pairDieId !== undefined ? pairName : wild ? 'a Wild' : Meridian.faceName(element)}${override ? ' (Override)' : ''}.${tone}`
                );
                void this.dice.use(dieId, a);
                if (pairDieId !== undefined) void this.dice.use(pairDieId, a);
                const to = cellCenter(position, RUNE_Y);
                if (override) await this.fx.beam(cellCenter(override), to, FX_COLOR.override, a, { seconds: 0.4, y: TILE_TOP + 0.35 });
                const from = this.supplies[player].pop();
                const token = new RuneToken(this.kit, player, state);
                token.group.position.copy(from);
                this.runes.add(token.group);
                this.tokens.get(key(position))?.group.removeFromParent();
                this.tokens.set(key(position), token);
                const spin = (Math.random() - 0.5) * 2;
                const flew = await a.tween(0.55, (k, t) => {
                    token.group.position.lerpVectors(from, to, k);
                    if (!this.reducedMotion) {
                        token.group.position.y += Math.sin(t * Math.PI) * 1.8;
                        token.group.rotation.y = spin * (1 - k) * Math.PI;
                    }
                }, ease.inOutCubic);
                if (!flew) return;
                sfx('rune-place');
                token.group.position.copy(to);
                token.group.rotation.y = 0;
                void this.fx.ringWave(to, wild ? PALETTE.wild : '#ffffff', 0.6, a, 0.4);
                this.fx.sparks(to, sideColor(player), 10, 1.4, 0.45);
                if (resonant) {
                    // Resonance: the square answers in its element's color, and its region hums.
                    const color = PALETTE[element];
                    void this.fx.ringWave(cellCenter(position), color, 1.1, a, 0.55);
                    this.fx.sparks(to.clone().setY(RUNE_Y + 0.25), color, 16, 1.9, 0.6);
                    this.fx.flash(to, color, 1.5, 0.5);
                    this.sound.play('charge', { rate: 1.25, volume: 0.55 });
                    void this.board.flare(element, a);
                }
                await a.tween(0.16, (_k, t) => token.group.scale.set(1 + 0.12 * Math.sin(t * Math.PI), 1 - 0.2 * Math.sin(t * Math.PI), 1 + 0.12 * Math.sin(t * Math.PI)), ease.linear);
                token.group.scale.setScalar(1);
                return;
            }
            case 'Pulse Fired': {
                const { player, position } = e.payload;
                const center = cellCenter(position);
                const generation = a.generation;
                sfx('pulse');
                const waves: Promise<unknown>[] = [this.fx.ringWave(center, sideColor(player), 1.9, a, 0.6)];
                for (let dr = -1; dr <= 1; dr++) {
                    for (let dc = -1; dc <= 1; dc++) {
                        if (!dr && !dc) continue;
                        const n = { row: position.row + dr, col: position.col + dc };
                        if (n.row < 0 || n.row > 3 || n.col < 0 || n.col > 3) continue;
                        const crux = this.shownCrux(n);
                        const target = cellCenter(n);
                        const end = crux ? center.clone().lerp(target, 0.45) : target;
                        if (dr === 0 || dc === 0) {
                            waves.push(this.fx.beam(center, end, FX_COLOR.charge, a, { width: 0.1, seconds: 0.4 }));
                        } else {
                            waves.push(
                                this.fx.beam(center, end, FX_COLOR.strike, a, { width: 0.06, seconds: 0.3 }).then(() =>
                                    !crux && generation === a.generation ? this.fx.cross(target, FX_COLOR.strike, a, 0.5) : undefined
                                )
                            );
                        }
                    }
                }
                await Promise.all(waves);
                return;
            }
            case 'Rune Targeted': {
                // v3.5: a die used on a Rune. Its light runs from the die to the Rune; the effect follows.
                const { player, dieId, face, position, effect } = e.payload;
                this.callbacks.narrate(`${side(player)} ${TARGET_VERB[effect]} ${Meridian.coordName(position)} with ${Meridian.faceName(face)}: ${TARGET_RESULT[effect]}.`);
                void this.dice.use(dieId, a);
                const from = this.dice.positionOf(dieId) ?? this.layout.rack[player].clone();
                sfx('pulse', { rate: 1.35, volume: 0.7 });
                await this.fx.beam(from, cellCenter(position), FACE_GLOW[face], a, { width: 0.12, seconds: 0.42, y: TILE_TOP + 0.45 });
                void this.fx.ringWave(cellCenter(position), MARK_COLOR[effect] ?? '#ffffff', 0.75, a, 0.4);
                return;
            }
            case 'Rune Detonated': {
                const { player, position } = e.payload;
                const k = key(position);
                const token = this.tokens.get(k);
                const at = cellCenter(position, RUNE_Y);
                const color = MARK_COLOR.detonate!;
                this.callbacks.narrate(`${side(player)} bursts ${Meridian.coordName(position)}: the Gem is lost, and it pulses from the empty square.`);
                if (token) {
                    // Anticipation: the Rune trembles as its light swells.
                    void token.burst(a, 3);
                    const swelled = await a.tween(
                        0.32,
                        (_k, t) => {
                            const shake = this.reducedMotion ? 0 : 0.05 * t;
                            token.group.position.set(at.x + Math.sin(t * 70) * shake, RUNE_Y + 0.08 * t, at.z + Math.cos(t * 57) * shake);
                            token.group.scale.setScalar(1 + 0.12 * t);
                        },
                        ease.inQuad
                    );
                    if (!swelled) return;
                }
                // Impact: it bursts and leaves the square empty.
                sfx('shatter', { rate: 0.78 });
                sfx('overflow', { rate: 1.25, volume: 0.7 });
                this.environment.surge(color, 0.35);
                this.fx.flash(at.clone().setY(RUNE_Y + 0.25), '#ffc06a', 2.2, 0.45);
                void this.fx.ringWave(cellCenter(position), color, 1.15, a, 0.5);
                if (token) {
                    this.fx.shatter(at, [token.kit.materials[token.owner][0], token.kit.materials[token.owner][2]], color);
                    token.group.removeFromParent();
                    token.dispose();
                    this.tokens.delete(k);
                } else {
                    this.fx.sparks(at, color, 24, 2.6, 0.7);
                }
                await a.wait(0.18);
                return;
            }
            case 'Rune Crystallized': {
                const { owner, position, returned, forged } = e.payload;
                const k = key(position);
                const token = this.tokens.get(k);
                const color = sideColor(owner);
                const at = cellCenter(position, CRYSTAL_CORE_Y);
                this.callbacks.narrate(
                    forged
                        ? `${Meridian.coordName(position)} evolves into an Atom for ${side(owner)}, and it pulses!`
                        : `${Meridian.coordName(position)} evolves into an Atom for ${side(owner)}!`
                );
                // Anticipation: the Rune draws its light in and rises.
                sfx('charge', { rate: 0.72 });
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
                // Impact: the Crystal shoots up where the Rune stood, and the machinery answers.
                this.crystals.add(k, owner, 0);
                sfx('overflow', { rate: 0.9 });
                this.environment.surge(color, 0.45);
                this.fx.flash(at, color, 2.6, 0.55);
                this.fx.sparks(at, color, 22, 2.3, 0.8);
                void this.fx.ringWave(cellCenter(position), color, 1.2, a, 0.55);
                const grown = await this.crystals.grow(k, a, this.reducedMotion);
                // Resolution: with the option on, the Rune itself goes home to its supply.
                if (grown && returned) {
                    await this.fx.mote(at, this.layout.supply[owner].clone().setY(0.6), color, a, 0.5);
                    this.supplies[owner].push();
                }
                return;
            }
            case 'Crystal Built': {
                // v3.6: both dice and a Rune from the supply pour into an empty square, and a Crystal forms there.
                const { player, dieIds, element, position } = e.payload;
                const k = key(position);
                const color = sideColor(player);
                const at = cellCenter(position, CRYSTAL_CORE_Y);
                const name = Meridian.faceName(element);
                this.callbacks.narrate(`${side(player)} builds an Atom on ${Meridian.coordName(position)} with ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name} pair!`);
                sfx('crux-charge', { rate: 0.95 });
                void this.board.flare(element, a);
                const faces = dieIds.map(id => this.shown?.dice.find(d => d.id === id)?.face ?? element);
                const generation = a.generation;
                const supply = this.supplies[player].pop();
                await Promise.all([
                    ...dieIds.map((id, i) => {
                        const from = this.dice.positionOf(id) ?? this.layout.rack[player].clone();
                        void this.dice.use(id, a);
                        return this.fx.mote(from, at, FACE_GLOW[faces[i]], a, 0.5);
                    }),
                    this.fx.mote(supply, at, color, a, 0.55),
                ]);
                if (generation !== a.generation) return;
                this.crystals.add(k, player, 0);
                sfx('overflow', { rate: 0.9 });
                this.environment.surge(color, 0.45);
                this.fx.flash(at, color, 2.6, 0.55);
                this.fx.sparks(at, color, 22, 2.3, 0.8);
                void this.fx.ringWave(cellCenter(position), PALETTE[element], 1.2, a, 0.55);
                await this.crystals.grow(k, a, this.reducedMotion);
                return;
            }
            case 'Crystal Cracked': {
                // An attack splits an enemy Atom: it falls back to the tile as a Gem (v3.7) or a Rune (v3.6).
                const { player, owner, position } = e.payload;
                const state = e.payload.to ?? 'exhausted';
                const k = key(position);
                const at = cellCenter(position, CRYSTAL_CORE_Y);
                const to = cellCenter(position, RUNE_Y);
                this.callbacks.narrate(
                    `${side(player)} attacks ${side(owner)}'s Atom on ${Meridian.coordName(position)}: Atom → ${state === 'active' ? 'Gem' : 'Rune'}.`
                );
                sfx('shatter', { rate: 1.18, volume: 0.8 });
                this.environment.surge(FX_COLOR.strike, 0.3);
                this.fx.flash(at, sideColor(owner), 2.2, 0.35);
                this.fx.sparks(at, sideColor(owner), 24, 2.4, 0.7);
                void this.fx.ringWave(cellCenter(position), FX_COLOR.strike, 0.9, a, 0.45);
                this.crystals.remove(k);
                const token = new RuneToken(this.kit, owner, state);
                const drop = this.reducedMotion ? 0 : 0.55;
                token.group.position.copy(to).setY(RUNE_Y + drop);
                this.runes.add(token.group);
                this.tokens.get(k)?.group.removeFromParent();
                this.tokens.set(k, token);
                const fell = await a.tween(0.3, k2 => (token.group.position.y = RUNE_Y + drop * (1 - k2)), ease.inQuad);
                if (!fell) return;
                token.group.position.copy(to);
                sfx('exhaust', { rate: 0.85 });
                void this.fx.ringWave(to, sideColor(owner), 0.6, a, 0.35);
                return;
            }
            case 'Crystal Transmuted': {
                const { player, dieIds, element, position } = e.payload;
                const k = key(position);
                const color = sideColor(player);
                const at = cellCenter(position, CRYSTAL_CORE_Y);
                this.callbacks.narrate(
                    `${side(player)} warps the Atom at ${Meridian.coordName(position)} with ${/^[AEIOU]/.test(Meridian.faceName(element)) ? 'an' : 'a'} ${Meridian.faceName(element)} pair: its energy goes to the Force.`
                );
                sfx('crux-charge', { rate: 0.8 });
                void this.board.flare(element, a);
                // Both dice pour their light into the Crystal.
                const faces = dieIds.map(id => this.shown?.dice.find(d => d.id === id)?.face ?? element);
                const generation = a.generation;
                await Promise.all(
                    dieIds.map((id, i) => {
                        const from = this.dice.positionOf(id) ?? this.layout.rack[player].clone();
                        void this.dice.use(id, a);
                        return this.fx.mote(from, at, FACE_GLOW[faces[i]], a, 0.5).then(() => this.crystals.energize(k, 1.5));
                    })
                );
                if (generation !== a.generation) return;
                // It trembles, swells with light and comes apart.
                sfx('charge', { rate: 0.6 });
                const broke = await this.crystals.dissolve(k, a, this.reducedMotion, () => {
                    sfx('shatter', { rate: 0.68, volume: 0.75 });
                    this.environment.surge(color, 0.5);
                    this.fx.flash(at, color, 2.8, 0.55);
                    this.fx.sparks(at, color, 26, 2.2, 0.9);
                    void this.fx.ringWave(cellCenter(position), PALETTE[element], 1.2, a, 0.5);
                });
                if (!broke) return;
                // Its energy runs to the Rift.
                sfx('rift-push');
                await this.fx.mote(at, this.rift.orbPosition(), color, a, 0.6);
                return;
            }
            case 'Rune Aimed': {
                const { player, dieId, face, position } = e.payload;
                this.callbacks.narrate(`${side(player)} aims ${Meridian.faceName(face)} at ${Meridian.coordName(position)}.`);
                void this.dice.use(dieId, a);
                const from = this.dice.positionOf(dieId) ?? this.layout.rack[player].clone();
                sfx('pulse', { rate: 1.35, volume: 0.7 });
                await this.fx.beam(from, cellCenter(position), face === player ? FX_COLOR.charge : FX_COLOR.strike, a, {
                    width: 0.12,
                    seconds: 0.45,
                    y: TILE_TOP + 0.45,
                });
                return;
            }
            case 'Rallied': {
                const { player, dieIds, element, flipped } = e.payload;
                this.callbacks.narrate(
                    `${side(player)} rallies ${Meridian.faceName(element)}: ${flipped === 1 ? '1 Rune becomes a Gem' : `${flipped} Runes become Gems`}.`
                );
                dieIds.forEach(id => void this.dice.use(id, a));
                sfx('crux-charge', { rate: 0.75 });
                await this.board.flare(element, a);
                return;
            }
            case 'Rune Charged': {
                const token = this.tokens.get(key(e.payload.position));
                if (!token) return;
                const at = cellCenter(e.payload.position, RUNE_Y + 0.2);
                this.fx.sparks(at, FX_COLOR.charge, 14, 1.8, 0.6);
                this.fx.flash(at, FX_COLOR.charge, 1.4);
                sfx('charge', { rate: 0.95 + Math.random() * 0.1 });
                await token.flipTo('active', a);
                return;
            }
            case 'Overflow': {
                const token = this.tokens.get(key(e.payload.position));
                const at = cellCenter(e.payload.position, RUNE_Y + 0.25);
                this.fx.flash(at, FX_COLOR.overflow, 1.8);
                sfx('overflow');
                if (token) void token.burst(a, 2);
                let to: THREE.Vector3;
                if (this.mode === 'regions' && e.payload.element) {
                    // Regions: the energy runs to the lane of the square's element.
                    to = this.axis.markerPosition(e.payload.element);
                } else {
                    const crux = e.payload.element ? this.cruxPosition(e.payload.element) : null;
                    to = crux ? cellCenter(crux, TILE_TOP + 0.8) : this.rift.orbPosition();
                }
                await this.fx.mote(at, to, FX_COLOR.overflow, a, 0.6);
                return;
            }
            case 'Lane Pushed': {
                const { player, dieId, face, element } = e.payload;
                this.callbacks.narrate(`${side(player)} moves ${Meridian.faceName(element)} toward ${side(face)} with ${Meridian.faceName(face)}.`);
                void this.dice.use(dieId, a);
                sfx('rift-push');
                const from = this.dice.positionOf(dieId) ?? this.layout.rack[player].clone();
                await this.fx.mote(from, this.axis.markerPosition(element), sideColor(face), a, 0.6);
                return;
            }
            case 'Lane Moved': {
                const { element, to } = e.payload;
                const name = Meridian.faceName(element);
                this.callbacks.narrate(to === 0 ? `${name} is back on the axis line.` : `${name}: ${Math.abs(to)} toward ${to > 0 ? 'Light' : 'Dark'}.`);
                sfx('rift-move', { rate: 1 + Math.min(0.4, Math.abs(to) * 0.1) });
                // The territory answers as its lane moves, tying the slider back to the board.
                void this.board.flare(element, a);
                const moved = this.axis.moveTo(element, to, a);
                this.fx.flash(this.axis.markerPosition(element), to > 0 ? PALETTE.light : to < 0 ? PALETTE.dark : PALETTE[element], 1.3);
                await moved;
                return;
            }
            case 'Element Claimed': {
                const { player, element } = e.payload;
                const name = Meridian.faceName(element);
                const claimed = this.axis.claimCount(player) + 1;
                const needed = this.shown?.options.claimsToWin ?? Meridian.DEFAULT_OPTIONS.claimsToWin;
                this.callbacks.narrate(`${side(player)} claims ${name}!`);
                this.callbacks.banner(`${side(player)} claims ${name}`, `${claimed} of ${needed} elements`);
                sfx('crux-charge');
                this.environment.surge(PALETTE[element], 0.8);
                const at = this.axis.markerPosition(element);
                this.fx.flash(at, sideColor(player), 2.4, 0.7);
                this.fx.sparks(at, PALETTE[element], 22, 2.4, 0.8);
                void this.fx.ringWave(at.clone().setY(0.3), sideColor(player), 1.2, a, 0.6);
                void this.board.flare(element, a);
                await this.axis.claim(element, player, a);
                return;
            }
            case 'Crux Charged': {
                const { player, element, from, to } = e.payload;
                const name = Meridian.faceName(element);
                const holder = to > 0 ? 'light' : to < 0 ? 'dark' : null;
                this.callbacks.narrate(
                    from === to
                        ? `The ${name} Crux is already full for ${side(player)}.`
                        : holder
                          ? `${side(holder)} holds the ${name} Crux (${Math.abs(to)}).`
                          : `The ${name} Crux is neutral again.`
                );
                this.board.setDial(element, to);
                sfx('crux-charge');
                await this.board.flare(element, a);
                return;
            }
            case 'Rift Pushed': {
                const { player, dieId, face } = e.payload;
                this.callbacks.narrate(`${side(player)} pushes the Force with ${face === 'wild' ? 'a Wild' : Meridian.faceName(face)}.`);
                void this.dice.use(dieId, a);
                sfx('rift-push');
                const from = this.dice.positionOf(dieId) ?? this.layout.rack[player].clone();
                await this.fx.mote(from, this.rift.orbPosition(), sideColor(player), a, 0.6);
                return;
            }
            case 'Rift Moved': {
                const { to } = e.payload;
                this.callbacks.narrate(`Force ${to === 0 ? 'back to 0' : `${Math.abs(to)} toward ${to > 0 ? 'Light' : 'Dark'}`}.`);
                sfx('rift-move', { rate: 1 + Math.min(0.4, Math.abs(to) * 0.06) });
                const moved = this.rift.moveTo(to, a);
                this.fx.flash(this.rift.orbPosition(), to > 0 ? PALETTE.light : PALETTE.dark, 1.8);
                await moved;
                return;
            }
            case 'Rune Exhausted': {
                const { position, cause, player } = e.payload;
                const token = this.tokens.get(key(position));
                const at = cellCenter(position, RUNE_Y + 0.2);
                if (cause === 'override') {
                    this.callbacks.narrate(`${side(player)} Overrides: ${Meridian.coordName(position)} drops from Gem to Rune.`);
                    void this.fx.ringWave(cellCenter(position), FX_COLOR.override, 0.8, a, 0.5);
                    this.fx.sparks(at, FX_COLOR.override, 14, 1.4, 0.6);
                } else {
                    void this.fx.cross(cellCenter(position), FX_COLOR.strike, a, 0.8);
                    this.fx.flash(at, FX_COLOR.strike, 1.3);
                }
                sfx('exhaust', { rate: cause === 'override' ? 0.8 : 1 });
                if (token) await token.flipTo('exhausted', a);
                return;
            }
            case 'Rune Shattered': {
                const { position } = e.payload;
                const k = key(position);
                const token = this.tokens.get(k);
                const at = cellCenter(position, RUNE_Y);
                this.callbacks.narrate(`Attack at ${Meridian.coordName(position)}: the Rune breaks!`);
                sfx('shatter', { rate: 0.92 + Math.random() * 0.16 });
                this.environment.surge(FX_COLOR.shatter, 0.35);
                if (token) {
                    this.fx.shatter(at, [token.kit.materials[token.owner][0], token.kit.materials[token.owner][2]], FX_COLOR.shatter);
                    token.group.removeFromParent();
                    token.dispose();
                    this.tokens.delete(k);
                }
                if (!(await a.wait(0.2))) return;
                // v3.6: a Break with a die moves nothing, so no energy goes anywhere.
                const o = this.shown?.options;
                if (this.mode === 'crystals' && e.payload.cause === 'direct' && !o?.ladder && !o?.directShatterRift) return;
                // Regions: the shatter feeds the lane of the square's element; lines and v3.5: the Rift.
                const region = this.mode === 'regions' ? (this.shown?.board[position.row]?.[position.col]?.region ?? null) : null;
                const target = region ? this.axis.markerPosition(region) : this.rift.orbPosition();
                await this.fx.mote(at.clone().setY(RUNE_Y + 0.3), target, FX_COLOR.shatter, a, 0.55);
                return;
            }
            case 'Dice Passed': {
                // v3.8: no move at all, so every die held goes to the Force.
                const { player, dieIds, faces } = e.payload;
                const n = dieIds.length;
                const dice = n === 1 ? `its ${Meridian.faceName(faces[0])} die` : `its ${n} dice`;
                const force = (this.shown?.options.passForce ?? 1) * n;
                this.callbacks.narrate(`${side(player)} has no move and passes ${dice}: ${force} Force toward ${side(player)}.`);
                sfx('rift-push');
                await Promise.all(
                    dieIds.map(id => {
                        const from = this.dice.positionOf(id) ?? this.layout.rack[player].clone();
                        void this.dice.use(id, a);
                        return this.fx.mote(from, this.rift.orbPosition(), sideColor(player), a, 0.6);
                    })
                );
                return;
            }
            case 'Die Skipped': {
                const { player, dieId, face } = e.payload;
                this.callbacks.narrate(`${side(player)}'s ${Meridian.faceName(face)} die has no legal use and is skipped.`);
                sfx('skip');
                await this.dice.skip(dieId, a);
                return;
            }
            case 'Round Ended':
                this.focusGoal = 0;
                await this.dice.sinkAll(a);
                return;
            case 'Game Ended': {
                const { winner, reason, crystals, ending, line } = e.payload;
                const how =
                    reason === 'alignment'
                        ? 'Atommate'
                        : reason === 'rift-break'
                        ? 'Forcebreak'
                        : reason === 'crux-lock'
                          ? 'Crux Lock'
                          : reason === 'dominion'
                            ? 'Dominion'
                            : reason === 'crystals'
                              ? 'Atoms'
                              : 'Attrition';
                // v3.5+ by Atoms: what ended it, and the count.
                const tally = crystals ? `${crystals.light}–${crystals.dark}` : '';
                const why = reason === 'crystals' && ending ? ENDING_TEXT[ending] : '';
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
                    if (this.mode === 'crystals') {
                        // The winner's Crystals blaze.
                        this.crystals.celebrate(winner, reason === 'crystals' ? 3.2 : 2);
                        for (const k of this.crystals.keysOf(winner)) {
                            this.fx.sparks(cellCenter({ row: Math.floor(k / 4), col: k % 4 }, CRYSTAL_CORE_Y), sideColor(winner), 14, 2.2, 0.9);
                        }
                    }
                    if (reason === 'alignment' && line) {
                        // Alignment: light runs down the line of four Atoms, end to end, and each one blazes.
                        const color = sideColor(winner);
                        for (const p of line) this.crystals.energize(key(p), 3.4);
                        void this.fx.beam(cellCenter(line[0], CRYSTAL_CORE_Y), cellCenter(line[3], CRYSTAL_CORE_Y), color, a, { width: 0.16, seconds: 0.7, y: CRYSTAL_CORE_Y });
                        for (const p of line) this.fx.flash(cellCenter(p, CRYSTAL_CORE_Y), color, 2.4, 0.5);
                    } else if (reason !== 'crystals') {
                        this.fx.flash(this.mode === 'regions' ? this.axis.centerPosition() : this.rift.orbPosition(), sideColor(winner), 3, 0.9);
                    }
                }
                await a.wait(1.4);
                return;
            }
        }
    }

    private shownCrux(p: Position): boolean {
        const cruxes = this.shown?.cruxes ?? Meridian.PINWHEEL;
        return cruxes.some(c => c.position.row === p.row && c.position.col === p.col);
    }

    private cruxPosition(element: Meridian.Element): Position | null {
        const cruxes = this.shown?.cruxes ?? Meridian.PINWHEEL;
        return cruxes.find(c => c.element === element)?.position ?? null;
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
        const mode = sceneMode(state);
        const map = mode !== 'lines' ? state.board.map(row => row.map(c => c.region!)) : null;
        const signature = map ? `regions:${JSON.stringify(map)}` : JSON.stringify(state.cruxes);
        if (signature !== this.boardSignature) {
            if (map) this.board.setRegions(map);
            else this.board.setCruxes(state.cruxes);
            this.boardSignature = signature;
        }
        if (mode !== this.mode) {
            // The Axis (v2.0) takes the Rift's place and reaches further left, so re-frame around whichever shows.
            this.mode = mode;
            this.rift.group.visible = mode !== 'regions';
            this.axis.group.visible = mode === 'regions';
            const { bounds, focus } = computeLayout(this.areaAspect, mode);
            this.layout = { ...this.layout, bounds, focus };
            this.fit();
        }
        this.rift.setTarget(state.options.riftTarget);
        this.rift.setValue(state.rift);
        if (mode === 'regions') {
            this.axis.setLength(state.options.laneLength);
            this.axis.setLanes(state.lanes, state.claims);
        }
        this.crystals.setBoard(mode === 'crystals' ? state.board : null);

        for (const row of state.board) {
            for (const cell of row) {
                const k = key(cell.position);
                const token = this.tokens.get(k);
                const rune = cell.rune;
                if (token && (!rune || rune.owner !== token.owner)) {
                    token.group.removeFromParent();
                    token.dispose();
                    this.tokens.delete(k);
                }
                if (!rune) continue;
                let t = this.tokens.get(k);
                if (!t) {
                    t = new RuneToken(this.kit, rune.owner, rune.state);
                    this.runes.add(t.group);
                    this.tokens.set(k, t);
                }
                t.setState(rune.state);
                t.group.position.copy(cellCenter(cell.position, RUNE_Y));
                t.group.rotation.set(0, 0, 0);
                t.group.scale.setScalar(1);
            }
        }
        // Supply coins show the lit face, like every Rune on the board.
        for (const s of ['light', 'dark'] as const) this.supplies[s].setCount(state.supply[s], 'active');

        // The last round's dice sink away before Game Ended; leave them gone.
        const sunk = state.phase === 'game-over' && this.dice.count === 0;
        if (withoutDice) this.dice.clear();
        else if (!sunk) this.dice.snap(state);
        this.focusGoal = state.phase !== 'draft' && this.dice.trayCount === 0 ? 1 : 0;
        for (const c of state.cruxes) this.board.setDial(c.element, state.cruxDials?.[c.element] ?? 0);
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
        window.removeEventListener('pointermove', this.onWindowPointer);
        window.matchMedia('(prefers-reduced-motion: reduce)').removeEventListener('change', this.onMotionPreference);
        // First: the environment owns textures held only in shader uniforms and instancing buffers, which the sweep misses.
        this.environment.dispose();
        this.crystals.dispose();
        this.rayPreview.dispose();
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
    }
}
