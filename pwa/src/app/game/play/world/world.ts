import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SkyRoom } from './sky-room';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Axis, PlayerSide, Position } from 'axis-models';
import { BoardView } from './board-view';
import { effectMark, Mark, SEED_COLOR } from './mark-colors';
import { ATOM_CORE_Y, AtomView } from './atom-view';
import { DiceView } from './dice-view';
import { CelestialEnvironment, WorldEnvironment } from './environment';
import { AbyssEnvironment } from './environment-abyss';
import { worldTheme } from './theme';
import { Fx } from './fx';
import { cellCenter, computeLayout, Layout, RUNE_Y, TILE_TOP } from './layout';
import { RayLine, RayPreview } from './ray-preview';
import { ForceView } from './force-view';
import { forceTuning } from './force-tuning';
import { RuneKit, RuneToken } from './rune-view';
import { PullSockets } from './pull-sockets';
import { PlayOptions, SoundBank, SoundCue } from './sound';
import { glowTexture, markerTexture, ringTexture } from './textures';
import { Animator, ease } from './tween';
import { cellKey as key } from '../../moves';
import { EventPlayer, sideColor, Stage } from './event-player';
import { conducted, rayColor, rayLegs } from './ray-geometry';
import type { ForceAnchor, Interaction, Preview, WaveShape, WorldCallbacks, WorldChange } from './world-types';

export type { ForceAnchor, Interaction, Preview, WaveShape, WorldCallbacks, WorldChange } from './world-types';

/** How high a dragged die is held over the table: above every piece. */
const DRAG_Y = TILE_TOP + 1.0;
/** How far (px) a press on a die must travel before it becomes a drag. */
const DRAG_START = 10;
/** How long a press on your piece is held before it lifts to drag to its Pull socket (`pull: piece`), in ms. */
const HOLD_MS = 320;
const NO_KEYS: ReadonlySet<number> = new Set();

/**
 * How close a match is to its end, 0…1, for the environment: the furthest of
 * how far the Force has gone, and how near the
 * cycle cap is.
 */
function matchProgress(state: Axis.State): number {
    if (state.phase === 'game-over') return 1;
    const o = state.options;
    const cycles = o.cycleCap > 0 ? state.cycle / o.cycleCap : 0;
    return Math.min(1, Math.max(Math.abs(state.force) / Math.max(1, o.forceTarget), cycles));
}

/** Render settings per quality level; the world steps down a level after sustained slow frames. */
/**
 * GTAO that leaves out what has no solid surface: sprites, points, lines and
 * anything transparent or not writing depth (glows, clouds, rays, the sky).
 */
class SolidAOPass extends GTAOPass {
    private readonly hidden: THREE.Object3D[] = [];

    _overrideVisibility(): void {
        this.scene.traverse(o => {
            if (!o.visible) return;
            const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
            const soft = (x: THREE.Material) => x.transparent || !x.depthWrite;
            const skip = (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (m !== undefined && (Array.isArray(m) ? m.some(soft) : soft(m)));
            if (!skip) return;
            o.visible = false;
            this.hidden.push(o);
        });
    }

    _restoreVisibility(): void {
        for (const o of this.hidden) o.visible = true;
        this.hidden.length = 0;
    }
}

/** Darkens the screen's edges toward a color (in linear light, before tone mapping), most at the corners. */
function vignettePass(strength: number, color: string): ShaderPass {
    return new ShaderPass({
        uniforms: { tDiffuse: { value: null }, uStrength: { value: strength }, uColor: { value: new THREE.Color(color) } },
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */ `
            uniform sampler2D tDiffuse;
            uniform float uStrength;
            uniform vec3 uColor;
            varying vec2 vUv;
            void main() {
                vec4 c = texture2D(tDiffuse, vUv);
                vec2 d = (vUv - 0.5) * vec2(1.25, 1.0);
                float v = smoothstep(0.32, 0.82, length(d)) * uStrength;
                c.rgb = mix(c.rgb, c.rgb * uColor * 2.2, v);
                gl_FragColor = c;
            }
        `,
    });
}

/** The tilt's elevation the player can orbit between, in degrees: a low look across the table to nearly straight down. */
const ORBIT_PITCH: [number, number] = [24, 86];

/** An angle folded into (−π, π]. */
const wrapAngle = (a: number): number => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

const TONE_MAPPING = { aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping } as const;

const QUALITY = [
    { dpr: 1.25, pixels: 2.0e6 }, // 0: no bloom
    { dpr: 1, pixels: 1.5e6 }, // 1: bloom (phones start here)
    { dpr: 1.25, pixels: 2.3e6 }, // 2: bloom
];

/**
 * The AXIS 3D scene. It owns the renderer and render loop, and animates
 * purely from the engine's events: the engine (through the controller) stays
 * the only authority, and after each change the scene reconciles to the
 * engine's state.
 */
export class GameWorld {
    private readonly renderer: THREE.WebGLRenderer;
    private readonly scene = new THREE.Scene();
    /** The far plane leaves room for the environment's distant layers. */
    private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
    /** Scratch vectors for the render loop, so it allocates nothing per frame. */
    private readonly camRight = new THREE.Vector3();
    private readonly camUp = new THREE.Vector3();
    private readonly camOffset = new THREE.Vector3();
    private composer: EffectComposer | null = null;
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
    /** A Seed's previewed Atom, see-through (a Rune, Spar or Core is a ghost stone). */
    private readonly ghostAtoms = new AtomView(this.kit);
    /** The hovered move's wave, as faint paths. */
    private readonly rayPreview = new RayPreview();
    /** Chips on the pieces (the damage models with toughness). */
    private readonly sound = new SoundBank();
    /** The human's side against the bot (for win/lose sounds); null in pass and play. */
    private humanSide: PlayerSide | null = null;
    private litDice: ReadonlySet<number> = new Set();
    private readonly runes = new THREE.Group();
    private readonly tokens = new Map<number, RuneToken>();
    private readonly ghosts = new Map<string, RuneToken>();
    /** The Pull sockets by the Force track's ends (`pull: piece`), holding ghosts of the pieces Pulled this cycle. */
    private readonly sockets = new PullSockets(this.kit);
    private readonly socketScratch = new THREE.Vector3();
    private readonly markers: THREE.Sprite[] = [];
    /** Chip textures by mark, or by mark and words (a Nuke's "☢ +4"). */
    private readonly markerTextures = new Map<string, THREE.Texture>();
    /** Everything around the play area, in the theme the world is built in. */
    private readonly environment: WorldEnvironment = worldTheme().id === 'abyss' ? new AbyssEnvironment() : new CelestialEnvironment(worldTheme().environment);

    private layout: Layout = computeLayout(16 / 9);
    /** The view's width over height, for the layout. */
    private aspect = 16 / 9;
    /** Whether the layout has room for the Horizon's ledge (variant J). */
    private horizonRoom = false;
    private shown: Axis.State | null = null;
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
    /**
     * The player's turn of the view: `yaw` round the board (0 from Light's
     * side) and `pitch` added to the tilt's elevation, both in radians; each
     * eases toward its goal. Right-drag sets the goals freely; the view
     * button turns a quarter at a time.
     */
    private readonly view = { yaw: 0, pitch: 0 };
    private readonly viewGoal = { yaw: 0, pitch: 0 };
    /** A right-button drag orbiting the view: where it last was. */
    private orbiting: { x: number; y: number; id: number } | null = null;
    private lastRightDown = 0;
    /** Fingers on the table: two at once orbit the view (their midpoint moves it, as the right button does). */
    private readonly touches = new Map<number, { x: number; y: number }>();
    private twoFinger: { x: number; y: number } | null = null;
    private readonly tiltPos = new THREE.Vector3();
    private readonly tiltTarget = new THREE.Vector3();
    private readonly parallax = new THREE.Vector2();
    private readonly parallaxGoal = new THREE.Vector2();
    private intro = 0;

    private reducedMotion = false;
    private fast = false;
    private time = 0;
    private frameTimes: number[] = [];
    /** Seconds the frames in `frameTimes` took. */
    private frameSpan = 0;
    private slowWindows = 0;
    private quality = 2;
    private disposed = false;
    /** Energy has already flown to the marble for the Force move about to play (a Pull, an Atom's pull, a Nuke). */
    private forceFed = false;
    /** A debug animation preview is playing on the Force track. */
    private demoing = false;
    private readonly unDemo: () => void;
    private readonly anchorPoint = new THREE.Vector3();
    private readonly anchor: ForceAnchor = { x: NaN, y: NaN, farX: NaN, farY: NaN };

    /** Plays the engine's events on the scene. */
    private readonly player = new EventPlayer(this.playbackStage());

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
    /** A press on your piece that a Pull could spend (`pull: piece`): held long enough, it lifts to drag. */
    private hold: { key: number; position: Position; x: number; y: number; pointerId: number; timer: ReturnType<typeof setTimeout> } | null = null;
    /** The piece lifted and dragged toward its Pull socket, and where it rests. */
    private pieceDrag: { key: number; position: Position; home: THREE.Vector3; pointerId: number } | null = null;
    /** The dragged piece is held over the socket (or the Force track). */
    private pieceOverSocket = false;
    /** Where the move chooser hangs over the staged square, as last reported. */
    private squareAt: { x: number; y: number } | null = null;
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
        const theme = worldTheme();
        this.renderer.toneMapping = TONE_MAPPING[theme.renderer.toneMapping ?? 'aces'];
        this.renderer.toneMappingExposure = theme.renderer.exposure;
        this.renderer.shadowMap.enabled = true;
        // PCF, its kernel widened by the key light's shadow radius for soft edges (three dropped PCFSoft).
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        const mobile = Math.min(window.innerWidth, window.innerHeight) < 600;
        this.quality = mobile ? 1 : 2;

        this.scene.background = this.environment.background;
        this.scene.fog = this.environment.fog;
        this.environment.setQuality(this.quality);
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        // What metal and polished stone reflect: the theme's sky, or a neutral studio.
        const room = theme.renderer.sky ? new SkyRoom(theme.renderer.sky, new THREE.Vector3(-5, 12, 7)) : new RoomEnvironment();
        this.scene.environment = pmrem.fromScene(room, 0.04).texture;
        if (room instanceof SkyRoom) room.release();
        this.scene.environmentIntensity = theme.renderer.envIntensity;
        this.atoms.setEnvironment(this.scene.environment);
        this.ghostAtoms.setEnvironment(this.scene.environment);
        this.ghostAtoms.ghostly();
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
        this.key.shadow.radius = 2.5;
        this.scene.add(this.key, this.key.target);
        const rim = new THREE.DirectionalLight(lights.rim, lights.rimIntensity);
        // The rim and back lights sit low, near the horizon behind Dark's side: low enough that their mirror
        // glints off polished surfaces fall below the lowest view the player can turn to (`ORBIT_PITCH`),
        // where they would bloom into a glare over the board.
        rim.position.set(6, 2, -10);
        const back = new THREE.DirectionalLight(lights.back, lights.backIntensity);
        back.position.set(0, 2.5, -20);
        this.scene.add(rim, back);

        const glow = glowTexture();
        this.fx = new Fx(glow, ringTexture());
        this.dice.sound = this.sound;
        this.scene.add(
            this.board.group,
            this.dice.group,
            this.force.group,
            this.sockets.group,
            this.runes,
            this.atoms.group,
            this.ghostAtoms.group,
            this.rayPreview.group,
            this.fx.group,
            this.environment.group
        );

        // Enough chips for a wave that touches all eight neighbors, plus the square acted on.
        for (let i = 0; i < 10; i++) {
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
            sprite.visible = false;
            sprite.renderOrder = 20;
            this.markers.push(sprite);
            this.scene.add(sprite);
        }

        this.force.setTarget(Axis.DEFAULT_OPTIONS.forceTarget);
        this.unDemo = forceTuning.onDemo(demo => void this.player.playDemo(demo));

        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.setReducedMotion(media.matches);
        media.addEventListener('change', this.onMotionPreference);

        canvas.addEventListener('pointermove', this.onPointerMove);
        canvas.addEventListener('pointerdown', this.onPointerDown);
        canvas.addEventListener('pointerup', this.onPointerUp);
        canvas.addEventListener('pointerleave', this.onPointerLeave);
        canvas.addEventListener('pointercancel', this.onPointerCancel);
        canvas.addEventListener('contextmenu', this.onContextMenu);
        window.addEventListener('pointermove', this.onWindowPointer, { passive: true });

        this.setupComposer();
        this.resize();
        this.renderer.setAnimationLoop(this.loop);
    }

    // ─── Setup ──────────────────────────────────────────────────────────────

    private setupComposer(): void {
        this.composer?.dispose();
        this.composer = null;
        if (this.quality <= 0) return;
        // Rendered off screen for the bloom, the scene would lose the canvas's antialiasing: multisample the composer's target.
        const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
        const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), { type: THREE.HalfFloatType, samples: this.quality >= 2 ? 4 : 2 });
        const composer = new EffectComposer(this.renderer, target);
        composer.addPass(new RenderPass(this.scene, this.camera));
        // Ambient occlusion (desktop quality): contact shadows where pieces, dice and the board meet what they stand on.
        const ao = worldTheme().renderer.ao ?? 0;
        if (ao > 0 && this.quality >= 2) {
            const pass = new SolidAOPass(this.scene, this.camera, 512, 512);
            pass.updateGtaoMaterial({ radius: 0.2, distanceExponent: 1.6, thickness: 0.8, scale: 1, samples: 12 });
            pass.updatePdMaterial({ lumaPhi: 10, depthPhi: 4, normalPhi: 4, radius: 3, rings: 2, samples: 12 });
            pass.blendIntensity = ao;
            composer.addPass(pass);
        }
        const [strength, radius, threshold] = worldTheme().renderer.bloom;
        const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), strength, radius, threshold);
        composer.addPass(bloom);
        const vignette = worldTheme().renderer.vignette ?? 0;
        if (vignette > 0) composer.addPass(vignettePass(vignette, worldTheme().renderer.vignetteColor ?? '#000000'));
        composer.addPass(new OutputPass());
        this.composer = composer;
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
    /** Turns the view a quarter round the board (clockwise from above), level with the usual tilt; four turns come back round. */
    turnView(): void {
        const quarter = Math.PI / 2;
        this.viewGoal.yaw = (Math.round(this.viewGoal.yaw / quarter) + 1) * quarter;
        this.viewGoal.pitch = 0;
        if (this.reducedMotion) {
            this.view.yaw = this.viewGoal.yaw = wrapAngle(this.viewGoal.yaw);
            this.view.pitch = 0;
            this.fit();
        }
    }

    /** Back to the usual view, from Light's side. */
    resetView(): void {
        this.viewGoal.yaw = Math.abs(wrapAngle(this.view.yaw)) < 1e-4 ? 0 : this.view.yaw - wrapAngle(this.view.yaw);
        this.viewGoal.pitch = 0;
    }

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
        this.aspect = area.width / Math.max(1, area.height);
        const layout = computeLayout(this.aspect, this.horizonRoom);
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
        const tilt = (this.layout.portrait ? 63 : 57) + THREE.MathUtils.radToDeg(this.view.pitch);
        const elevation = THREE.MathUtils.degToRad(top ? 89 : THREE.MathUtils.clamp(tilt, ORBIT_PITCH[0], ORBIT_PITCH[1]));
        // Turned round the board by the player's yaw (0: from Light's side).
        const yaw = this.view.yaw;
        const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), Math.cos(yaw) * Math.cos(elevation));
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

    /** The camera's shake, decaying (see `shake`). */
    private shakeAmount = 0;

    private readonly loop = () => {
        if (this.disposed) return;
        const raw = this.clock.getDelta();
        const dt = Math.min(0.05, raw);
        this.time += dt;
        this.animator.update(dt);

        const still = this.reducedMotion;
        this.board.tick(dt, still);
        this.dice.tick(dt, still);
        this.force.tick(dt, still);
        this.atoms.tick(dt, still);
        this.ghostAtoms.tick(dt, still);
        this.rayPreview.tick(dt, still);
        this.fx.tick(dt);
        for (const token of this.tokens.values()) token.tick(this.time, still);
        this.sockets.place(side => this.force.trackEnd(side, this.socketScratch));
        this.sockets.tick(this.time, dt, still);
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
        // The player's turn of the view eases to its goal; the framing refits as it turns.
        const viewStep = still ? 1 : Math.min(1, dt * 7);
        const viewMoving = Math.abs(this.viewGoal.yaw - this.view.yaw) > 1e-4 || Math.abs(this.viewGoal.pitch - this.view.pitch) > 1e-4;
        if (viewMoving) {
            this.view.yaw += (this.viewGoal.yaw - this.view.yaw) * viewStep;
            this.view.pitch += (this.viewGoal.pitch - this.view.pitch) * viewStep;
            this.fit();
        } else if (this.view.yaw !== this.viewGoal.yaw || this.view.pitch !== this.viewGoal.pitch) {
            // Settled: snap, and fold a full turn back to 0.
            this.view.yaw = this.viewGoal.yaw = wrapAngle(this.viewGoal.yaw);
            this.view.pitch = this.viewGoal.pitch;
            this.fit();
        }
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
        if (this.shakeAmount > 0.0005 && !still) {
            const s = this.shakeAmount;
            this.camera.position.addScaledVector(right, (Math.random() * 2 - 1) * s).addScaledVector(up, (Math.random() * 2 - 1) * s);
            this.shakeAmount *= Math.exp(-dt * 9);
        } else this.shakeAmount = 0;
        this.camera.lookAt(this.baseTarget);
        this.dice.viewFrom(this.camera.position);

        if (this.composer) this.composer.render(dt);
        else this.renderer.render(this.scene, this.camera);
        this.reportForceAnchor();
        this.reportSquareAnchor();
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

    /** Tells the HUD where the move chooser hangs (over the staged square), when that has moved by half a pixel or more. */
    private reportSquareAnchor(): void {
        if (!this.callbacks.squareAnchor) return;
        const square = this.interaction?.anchor ?? null;
        if (!square) {
            if (this.squareAt) {
                this.squareAt = null;
                this.callbacks.squareAnchor(null);
            }
            return;
        }
        // High enough to clear the chips a preview stands over the square.
        const p = cellCenter(square, 2.1).project(this.camera);
        const x = ((p.x + 1) / 2) * this.width;
        const y = ((1 - p.y) / 2) * this.height;
        if (this.squareAt && Math.abs(this.squareAt.x - x) < 0.5 && Math.abs(this.squareAt.y - y) < 0.5) return;
        this.squareAt = { x, y };
        this.callbacks.squareAnchor({ x, y });
    }

    /**
     * Steps quality down (pixel ratio, then bloom) after two slow stretches in a
     * row: 120 frames, or 3 seconds of them on a device too slow for that. It
     * judges by the median frame, so a lone stall (a dice simulation, a tab
     * coming back) doesn't count, while a device whose every frame is slow
     * still steps down. Frames from a hidden tab don't count.
     */
    private adaptQuality(raw: number): void {
        if (this.time < 2.5 || this.quality <= 0) return;
        if (document.hidden) {
            this.frameTimes = [];
            this.frameSpan = 0;
            return;
        }
        const frame = Math.min(raw, 1);
        this.frameTimes.push(frame);
        this.frameSpan += frame;
        if (this.frameTimes.length < 120 && (this.frameSpan < 3 || this.frameTimes.length < 8)) return;
        const sorted = [...this.frameTimes].sort((a, b) => a - b);
        this.frameTimes = [];
        this.frameSpan = 0;
        const median = sorted[sorted.length >> 1];
        this.slowWindows = median > 1 / 40 ? this.slowWindows + 1 : 0;
        if (this.slowWindows >= 2) {
            this.slowWindows = 0;
            this.quality--;
            this.environment.setQuality(this.quality);
            this.setupComposer();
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
     * the square under it. In the pick, the picking side's rack lights up as
     * where the die goes, brighter with the die held over it.
     */
    private dragTo(e: PointerEvent): void {
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint)) this.dice.setDrag(this.dragging, this.dragPoint);
        if (this.shown?.phase === 'pick') {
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
        if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.twoFinger) {
            const mid = this.touchMidpoint();
            if (mid) this.orbitBy(mid.x - this.twoFinger.x, mid.y - this.twoFinger.y, 1.4);
            if (mid) this.twoFinger = mid;
            return;
        }
        if (this.orbiting && e.pointerId === this.orbiting.id) {
            // Right-drag: across turns the view round the board, up and down tilts it.
            this.orbitBy(e.clientX - this.orbiting.x, e.clientY - this.orbiting.y, 1);
            this.orbiting.x = e.clientX;
            this.orbiting.y = e.clientY;
            return;
        }
        // A press on your piece that moves before it lifts was no hold.
        if (this.hold && e.pointerId === this.hold.pointerId && Math.hypot(e.clientX - this.hold.x, e.clientY - this.hold.y) > DRAG_START) this.cancelHold();
        if (this.pieceDrag) {
            if (e.pointerId === this.pieceDrag.pointerId) this.dragPieceTo(e);
            return;
        }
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
        if (e.pointerType === 'touch') {
            this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (this.touches.size === 2) {
                // A second finger: orbit instead of tapping or dragging.
                if (this.dragging !== null) this.endDrag(null);
                if (this.pieceDrag) this.endPieceDrag(null);
                this.cancelHold();
                this.press = null;
                this.pointerDown = null;
                this.twoFinger = this.touchMidpoint();
                return;
            }
        }
        if (e.button === 2) {
            // The right button orbits the view; it never picks. A double right-click puts the view back.
            const now = performance.now();
            if (now - this.lastRightDown < 350) this.resetView();
            this.lastRightDown = now;
            this.orbiting = { x: e.clientX, y: e.clientY, id: e.pointerId };
            // Capture can fail for a pointer the browser no longer counts as active; the orbit works without it.
            try {
                this.canvas.setPointerCapture?.(e.pointerId);
            } catch {
                /* no capture */
            }
            this.canvas.style.cursor = 'move';
            return;
        }
        this.pointerDown = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType };
        const { die } = this.pick(e);
        this.press = die !== null && this.interaction?.clickableDice.has(die) ? { dieId: die, x: e.clientX, y: e.clientY } : null;
        if (!this.press && die === null) this.startHold(e);
    };

    /** A press on your piece that a Pull could spend (`pull: piece`): held still long enough, it lifts. */
    private startHold(e: PointerEvent): void {
        this.cancelHold();
        const cell = this.cellUnder(e);
        if (!cell || !this.interaction?.pullPieces?.has(key(cell)) || !this.tokens.has(key(cell))) return;
        const pointerId = e.pointerId;
        this.hold = { key: key(cell), position: cell, x: e.clientX, y: e.clientY, pointerId, timer: setTimeout(() => this.liftPiece(), HOLD_MS) };
    }

    private cancelHold(): void {
        if (!this.hold) return;
        clearTimeout(this.hold.timer);
        this.hold = null;
    }

    /** The held piece lifts off its square to be dragged to its Pull socket. */
    private liftPiece(): void {
        const hold = this.hold;
        this.hold = null;
        const token = hold && this.tokens.get(hold.key);
        if (!hold || !token || this.running || !this.callbacks.pieceDragStart?.(hold.position)) return;
        this.pieceDrag = { key: hold.key, position: hold.position, home: token.group.position.clone(), pointerId: hold.pointerId };
        // The release is no tap.
        this.pointerDown = null;
        try {
            this.canvas.setPointerCapture?.(hold.pointerId);
        } catch {
            /* no capture */
        }
        this.canvas.style.cursor = 'grabbing';
        this.sound.play('die-select');
        navigator.vibrate?.(12);
        token.group.position.y = DRAG_Y;
        this.showPullDrop();
    }

    /** Moves the lifted piece to the pointer, held over the table, and says whether it is over the socket. */
    private dragPieceTo(e: PointerEvent): void {
        const drag = this.pieceDrag;
        if (!drag) return;
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        const token = this.tokens.get(drag.key);
        if (token && this.raycaster.ray.intersectPlane(this.dragPlane, this.dragPoint)) token.group.position.copy(this.dragPoint);
        const over = this.overPullDrop();
        if (over !== this.pieceOverSocket) {
            this.pieceOverSocket = over;
            this.callbacks.pieceOverSocket?.(over);
            this.showPullDrop();
        }
    }

    /** Whether the raycaster's current ray meets a Pull socket or the Force track. */
    private overPullDrop(): boolean {
        return this.raycaster.intersectObjects(this.sockets.targets, false).length > 0 || this.overForce();
    }

    /** Lets the lifted piece go: over the socket it is Pulled; anywhere else it goes back to its square. */
    private endPieceDrag(e: PointerEvent | null): void {
        const drag = this.pieceDrag;
        if (!drag) return;
        // Let go while the socket is lit, it Pulls (the view may have drifted a little since the last move).
        let over = this.pieceOverSocket;
        if (e && !over) {
            this.raycaster.setFromCamera(this.ndc(e), this.camera);
            over = this.overPullDrop();
        }
        this.pieceDrag = null;
        this.pieceOverSocket = false;
        try {
            this.canvas.releasePointerCapture?.(drag.pointerId);
        } catch {
            /* not captured */
        }
        this.canvas.style.cursor = '';
        this.showPullDrop();
        const pulled = this.callbacks.pieceDrop?.(drag.position, over) ?? false;
        if (pulled) return;
        const token = this.tokens.get(drag.key);
        if (!token) return;
        const from = token.group.position.clone();
        const home = drag.home;
        void this.animator.tween(this.reducedMotion ? 0.05 : 0.22, k => token.group.position.lerpVectors(from, home, k), ease.outQuad);
    }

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

    /** The Force track (and its Pull socket) as a drop target: outlined while a die that can Pull, or a piece, is dragged; bright while held over it. */
    private showPullDrop(): void {
        const side = this.interaction?.pullDrop ?? null;
        const dragging = this.dragging !== null || this.pieceDrag !== null;
        const over = this.dragOverForce || this.pieceOverSocket;
        this.force.setDropTarget(side && dragging ? (over ? 2 : 1) : 0, side);
        this.sockets.setLit(side && dragging ? side : null, over ? 2 : 1);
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

    /** Orbits the view by a pointer's movement in pixels: across turns it round the board, up and down tilts it. */
    private orbitBy(dx: number, dy: number, gain: number): void {
        this.viewGoal.yaw -= dx * 0.008 * gain;
        this.viewGoal.pitch = THREE.MathUtils.clamp(this.viewGoal.pitch + dy * 0.005 * gain, ...this.pitchRange());
    }

    private touchMidpoint(): { x: number; y: number } | null {
        if (this.touches.size < 2) return null;
        const [a, b] = [...this.touches.values()];
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }

    /** A finger lifted: below two, the orbit ends, and the finger left on the table makes no tap. */
    private liftTouch(id: number): boolean {
        if (!this.touches.delete(id)) return false;
        if (!this.twoFinger) return false;
        if (this.touches.size < 2) {
            this.twoFinger = null;
            this.pointerDown = null;
        }
        return true;
    }

    /** The pitch the player may add to the tilt: from a low look across the table to nearly straight down. */
    private pitchRange(): [number, number] {
        const base = this.layout.portrait ? 63 : 57;
        return [THREE.MathUtils.degToRad(ORBIT_PITCH[0] - base), THREE.MathUtils.degToRad(ORBIT_PITCH[1] - base)];
    }

    private endOrbit(): boolean {
        if (!this.orbiting) return false;
        try {
            this.canvas.releasePointerCapture?.(this.orbiting.id);
        } catch {
            /* not captured */
        }
        this.orbiting = null;
        this.canvas.style.cursor = '';
        return true;
    }

    /** Right-click opens no menu on the table: the right button orbits. */
    private readonly onContextMenu = (e: Event) => e.preventDefault();

    private readonly onPointerCancel = (e: PointerEvent) => {
        this.liftTouch(e.pointerId);
        this.endOrbit();
        this.cancelHold();
        if (this.pieceDrag) this.endPieceDrag(null);
        if (this.dragging !== null) this.endDrag(null);
        this.press = null;
    };

    private readonly onPointerUp = (e: PointerEvent) => {
        if (this.liftTouch(e.pointerId)) return;
        if (e.button === 2 || this.orbiting?.id === e.pointerId) {
            this.endOrbit();
            return;
        }
        if (this.dragging !== null) {
            this.endDrag(e);
            return;
        }
        if (this.pieceDrag) {
            this.endPieceDrag(e);
            return;
        }
        this.cancelHold();
        this.press = null;
        const down = this.pointerDown;
        this.pointerDown = null;
        if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12 || performance.now() - down.t > 800) return;
        const { cell, die, force } = this.pick(e);
        // The controller makes a click's move at once (unless clicks confirm), and stages a tap's for a second tap.
        const by = e.pointerType === 'mouse' ? 'mouse' : 'touch';
        if (die !== null) {
            this.callbacks.tapDie(die, by);
            return;
        }
        if (force) {
            this.callbacks.tapForce(by);
            return;
        }
        this.callbacks.tapCell(cell, by);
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
        this.board.setArmed(interaction.armed);
        this.board.setHint(!!interaction.pick);
        this.dice.setPickGuide(interaction.pick ?? null);
        this.showPullDrop();
        const consumed = interaction.preview?.consumed;
        this.atoms.setNukeTargets(interaction.nukeTargets ?? NO_KEYS, consumed ? key(consumed) : null);
        // A chime as a die lights up, higher when it makes a pair.
        const lit = new Set(interaction.litDice);
        const added = interaction.litDice.filter(id => !this.litDice.has(id)).length;
        if (added) this.sound.play('die-select', lit.size > 1 ? { rate: 1.2 } : undefined);
        this.litDice = lit;
        this.pushDiceInteraction();
        this.showPreview(interaction.preview, interaction.labels ?? []);
    }

    private pushDiceInteraction(): void {
        const i = this.interaction;
        this.dice.setInteraction(i?.clickableDice ?? new Set(), this.litDice, this.hoverDie);
    }

    private showPreview(preview: Preview | null, labels: { position: Position; mark: Mark; text: string }[] = []): void {
        for (const ghost of this.ghosts.values()) ghost.group.visible = false;
        this.ghostAtoms.setBoard(null);
        for (const m of this.markers) m.visible = false;
        this.force.setPreview(preview?.force ?? null, this.shown?.turn ?? null);
        this.showWavePreview(preview?.wave ?? null, preview?.inflow ?? null);
        // Chips that stand before anything is pointed at (a Nuke's Force over each Atom it could take), except where the preview speaks.
        const spoken = new Set((preview?.effects ?? []).map(e => key(e.position)));
        let used = 0;
        for (const label of labels) {
            if (spoken.has(key(label.position)) || used >= this.markers.length) continue;
            this.placeMarker(this.markers[used++], label.mark, label.text, cellCenter(label.position, 1.15));
        }
        if (!preview) return;
        const { ghost: seed, inflow } = preview;
        if (seed?.tier === 'atom') this.ghostAtoms.add(key(seed.position), seed.owner);
        else if (seed) {
            const id = `${seed.owner}-${seed.tier}`;
            let ghost = this.ghosts.get(id);
            if (!ghost) {
                ghost = new RuneToken(this.kit, seed.owner, seed.tier, true);
                this.ghosts.set(id, ghost);
                this.scene.add(ghost.group);
            }
            ghost.group.position.copy(cellCenter(seed.position, RUNE_Y + 0.12));
            ghost.group.visible = true;
        }
        const perCell = new Map<number, number>();
        for (const effect of preview.effects) {
            // A Seed's chip names the piece and the allies it draws on.
            if ((effect.kind === 'seeded' && !inflow) || used >= this.markers.length) continue;
            const k = key(effect.position);
            const stack = perCell.get(k) ?? 0;
            perCell.set(k, stack + 1);
            // A Nuke's chip says its Force.
            let text = effect.kind === 'nuked' && effect.force !== undefined ? `☢ Nuke +${effect.force}` : undefined;
            if (effect.kind === 'seeded' && inflow) {
                const n = inflow.allies.length;
                text = `✦ ${Axis.TIER_NAME[effect.tier ?? 'rune']} · ${n} ${n === 1 ? 'ally' : 'allies'}`;
            }
            this.placeMarker(this.markers[used++], effectMark(effect), text, cellCenter(effect.position, 1.15 + stack * 0.42));
        }
    }

    /** Shows one chip: a mark's words (or `text`), at `at`. */
    private placeMarker(sprite: THREE.Sprite, mark: Mark, text: string | undefined, at: THREE.Vector3): void {
        const id = text ? `${mark}|${text}` : mark;
        let tex = this.markerTextures.get(id);
        if (!tex) {
            tex = markerTexture(mark, text);
            this.markerTextures.set(id, tex);
        }
        sprite.material.map = tex;
        sprite.material.needsUpdate = true;
        const aspect = (tex.userData as { aspect: number }).aspect;
        sprite.scale.set(0.36 * aspect, 0.36, 1);
        sprite.position.copy(at);
        sprite.visible = true;
    }

    /** A brief, restrained shake of the camera (a Nuke's): gone in a third of a second, never with reduced motion. */
    shake(amount: number): void {
        if (!this.reducedMotion) this.shakeAmount = Math.max(this.shakeAmount, amount);
    }

    /**
     * The hovered move's wave as faint paths. Rays that act, pass through
     * your Cores and Atoms or are blocked are drawn; the rest would only add
     * noise. The Atoms a ray would pass through glow. A Seed's allies send theirs
     * the other way: from each one in to its square, round the edges as rays
     * go, with an arrowhead where it arrives.
     */
    private showWavePreview(wave: WaveShape | null, inflow: Preview['inflow'] = null): void {
        const lines: RayLine[] = [];
        for (const ally of inflow?.allies ?? []) {
            const ray = inwardRay(inflow!.position, ally);
            if (!ray) continue;
            // Laid out from the Seed's square out to the ally, then turned round so it flows in.
            const legs = rayLegs(inflow!.position, ray).reverse();
            legs.forEach((leg, i) => {
                const to = leg.from.clone();
                // The last leg stops short of the new piece, so its head shows.
                if (i === legs.length - 1) to.lerp(leg.to, 0.3);
                lines.push({ from: i === 0 ? leg.to.clone().lerp(to, 0.18) : leg.to, to, color: SEED_COLOR, strength: 0.9, wall: false, arrow: i === legs.length - 1 });
            });
        }
        const conduct = new Set<number>();
        if (wave) {
            for (const ray of wave.rays) {
                const through = conducted(ray);
                for (let i = 0; i < through; i++) conduct.add(key(ray.path[i]));
                if (ray.end !== 'effect' && ray.end !== 'blocked' && through === 0) continue;
                // A ray that wraps is drawn in stretches, coming back in at the opposite edge.
                const legs = rayLegs(wave.position, ray);
                legs.forEach((leg, i) =>
                    lines.push({
                        from: leg.from,
                        to: leg.to,
                        color: rayColor(ray, wave.nova),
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
                await this.player.play(change.events, generation);
            } catch (e) {
                // A failed effect must never strand the game: log it and fall through to the reconcile.
                console.error('AXIS 3D: an animation failed; snapping to the engine state.', e);
            }
            if (generation !== this.animator.generation) return;
            this.safeSnap(change.to);
        }
        this.running = false;
        if (this.layoutPending) this.applyLayout();
        this.callbacks.narrate('');
        this.callbacks.busy(false);
    }

    /** The Atoms on a board just shown (a saved game, or a table joined midway) rise out of it as the camera settles; a new game has none yet. */
    private async introAtoms(): Promise<void> {
        const a = this.animator;
        await this.atoms.appear(a, this.reducedMotion, 0.55, (k, owner) => {
            const p = { row: Math.floor(k / 4), col: k % 4 };
            const color = sideColor(owner);
            this.fx.flash(cellCenter(p, ATOM_CORE_Y), color, 1.6, 0.5);
            this.fx.sparks(cellCenter(p, ATOM_CORE_Y), color, 12, 1.6, 0.6);
            void this.fx.ringWave(cellCenter(p), color, 0.8, a, 0.5);
            this.sound.play('grow', { rate: 0.8, volume: 0.6 });
        });
    }

    /** Snaps, logging instead of throwing so one bad frame can't leave the board half drawn or the game locked. */
    /** The parts of the world its event playback moves (see {@link EventPlayer}). */
    private playbackStage(): Stage {
        const w = this;
        return {
            get animator() { return w.animator; },
            get atoms() { return w.atoms; },
            get board() { return w.board; },
            get callbacks() { return w.callbacks; },
            get dice() { return w.dice; },
            get environment() { return w.environment; },
            get force() { return w.force; },
            get fx() { return w.fx; },
            get kit() { return w.kit; },
            get runes() { return w.runes; },
            get sound() { return w.sound; },
            get tokens() { return w.tokens; },
            get layout() { return w.layout; },
            get reducedMotion() { return w.reducedMotion; },
            get running() { return w.running; },
            get shown() { return w.shown; },
            get humanSide() { return w.humanSide; },
            get demoing() { return w.demoing; },
            set demoing(v) { w.demoing = v; },
            get focusGoal() { return w.focusGoal; },
            set focusGoal(v) { w.focusGoal = v; },
            get sockets() { return w.sockets; },
            get forceFed() { return w.forceFed; },
            set forceFed(v) { w.forceFed = v; },
            shake(amount: number) { w.shake(amount); },
        };
    }

    private safeSnap(state: Axis.State, withoutDice = false): void {
        try {
            this.snap(state, withoutDice);
        } catch (e) {
            console.error('AXIS 3D: could not draw this position.', e);
        }
    }

    private snap(state: Axis.State, withoutDice = false): void {
        const regions = state.board.map(row => row.map(c => c.element));
        const signature = JSON.stringify(regions);
        if (signature !== this.boardSignature) {
            this.board.setRegions(regions);
            this.boardSignature = signature;
        }
        this.force.leadByForce = state.options.leadRule === 'force';
        this.force.setTarget(state.options.forceTarget);
        this.force.setBroken(state.broken);
        if (!this.demoing) {
            this.force.setValue(state.force);
            this.callbacks.forceShown?.(state.force);
        }
        this.atoms.setBoard(state.board);
        this.sockets.setVisible(Axis.pullsPieces(state));
        this.sockets.setFromState(state);

        for (const row of state.board) {
            for (const cell of row) {
                const k = key(cell.position);
                const token = this.tokens.get(k);
                // A Rune or a Spar is a stone; an Atom is drawn by the Atom view.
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

        // The last cycle's dice sink away before Game Ended; leave them gone.
        const sunk = state.phase === 'game-over' && this.dice.count === 0;
        if (withoutDice) this.dice.clear();
        else if (!sunk) this.dice.snap(state);
        this.dice.snapHorizon(state);
        this.focusGoal = state.phase !== 'pick' && this.dice.trayCount === 0 ? 1 : 0;
        this.shown = state;
        this.environment.setProgress(matchProgress(state));
        // A game with the Horizon makes room for its ledge; one without gives the room back.
        const horizon = state.options.horizon === 'on';
        if (horizon !== this.horizonRoom) {
            this.horizonRoom = horizon;
            this.layout = computeLayout(this.aspect, horizon);
            this.layoutPending = true;
        }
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
        this.canvas.removeEventListener('contextmenu', this.onContextMenu);
        window.removeEventListener('pointermove', this.onWindowPointer);
        window.matchMedia('(prefers-reduced-motion: reduce)').removeEventListener('change', this.onMotionPreference);
        // First: the environment owns textures held only in shader uniforms and instancing buffers, which the sweep misses.
        this.environment.dispose();
        this.atoms.dispose();
        this.ghostAtoms.dispose();
        this.unDemo();
        this.force.dispose();
        this.sockets.dispose();
        this.cancelHold();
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
        // The canvas goes with the stage (a theme change builds a new one): free its context now, not at collection.
        this.renderer.forceContextLoss();
    }
}

/**
 * The ray from a Seed's square to one of the allies around it, as a wave's ray
 * would run there (round the edges when it is across one), so `rayLegs` can lay
 * it out. Null when `ally` is not one of the eight squares around.
 */
function inwardRay(from: Position, ally: Position): Axis.WaveRay | null {
    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            if ((from.row + dr + 4) % 4 === ally.row && (from.col + dc + 4) % 4 === ally.col) {
                return { direction: { row: dr, col: dc }, path: [{ ...ally }], end: 'empty' };
            }
        }
    }
    return null;
}
