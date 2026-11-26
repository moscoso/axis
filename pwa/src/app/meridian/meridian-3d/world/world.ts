import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Meridian, PlayerSide, Position } from 'axis-models';
import { AxisView } from './axis-view';
import { BoardView, CellMark } from './board-view';
import { DiceView } from './dice-view';
import { Fx } from './fx';
import { cellCenter, computeLayout, Layout, RUNE_Y, TILE_TOP } from './layout';
import { RiftView } from './rift-view';
import { RuneKit, RuneToken } from './rune-view';
import { PlayOptions, SoundBank, SoundCue } from './sound';
import { FX_COLOR, glowTexture, markerTexture, MarkerKind, PALETTE, ringTexture, tableTexture } from './textures';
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
    preview: Preview | null;
}

const key = (p: Position) => p.row * 4 + p.col;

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
            if (this.side === 'dark') coin.rotation.y = Math.PI / 6;
            const column = Math.floor(i / 8);
            coin.position.set(column * 0.68 - 0.34, 0.06 + (i % 8) * 0.13, 0);
            coin.castShadow = true;
            coin.receiveShadow = true;
            this.coins.push(coin);
            this.group.add(coin);
        }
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
    private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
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
    /** Whether the shown game uses the regions map. */
    private regionsMode = false;
    private readonly fx: Fx;
    private readonly kit = new RuneKit();
    private readonly sound = new SoundBank();
    /** The human's side against the bot (for win/lose sounds); null in pass and play. */
    private humanSide: PlayerSide | null = null;
    private selectedDie: number | null = null;
    private readonly runes = new THREE.Group();
    private readonly tokens = new Map<number, RuneToken>();
    private readonly supplies: Record<PlayerSide, SupplyStack>;
    private readonly ghosts = new Map<string, RuneToken>();
    private readonly markers: THREE.Sprite[] = [];
    private readonly markerTextures = new Map<MarkerKind, THREE.Texture>();
    private readonly stars: THREE.Points;
    private readonly motes: THREE.Points;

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
        this.renderer.toneMappingExposure = 1.05;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        const mobile = Math.min(window.innerWidth, window.innerHeight) < 600;
        this.quality = mobile ? 1 : 2;

        this.scene.background = new THREE.Color(PALETTE.bg0);
        this.scene.fog = new THREE.Fog(PALETTE.bg0, 26, 60);
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.scene.environmentIntensity = 0.3;
        pmrem.dispose();

        this.scene.add(new THREE.HemisphereLight('#8ea2ff', '#05060c', 0.55));
        this.key = new THREE.DirectionalLight('#fff1dc', 2.1);
        this.key.position.set(-5, 12, 7);
        this.key.target.position.set(1, 0, 0);
        this.key.castShadow = true;
        this.key.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
        Object.assign(this.key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 2, far: 30 });
        this.key.shadow.bias = -0.0004;
        this.key.shadow.normalBias = 0.02;
        this.scene.add(this.key, this.key.target);
        const rim = new THREE.DirectionalLight('#6a7dff', 0.7);
        rim.position.set(6, 5, -9);
        this.scene.add(rim);

        const table = new THREE.Mesh(
            new THREE.CircleGeometry(34, 72),
            new THREE.MeshStandardMaterial({ map: tableTexture(), roughness: 0.95, metalness: 0.05 })
        );
        table.rotation.x = -Math.PI / 2;
        table.receiveShadow = true;
        this.scene.add(table);

        const glow = glowTexture();
        this.fx = new Fx(glow, ringTexture());
        this.dice.sound = this.sound;
        this.stars = this.makeStars(glow);
        this.motes = this.makeMotes(glow);
        this.supplies = { light: new SupplyStack(this.kit, 'light'), dark: new SupplyStack(this.kit, 'dark') };
        this.scene.add(
            this.board.group,
            this.dice.group,
            this.rift.group,
            this.axis.group,
            this.runes,
            this.fx.group,
            this.supplies.light.group,
            this.supplies.dark.group,
            this.stars,
            this.motes
        );

        for (let i = 0; i < 6; i++) {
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

    private makeStars(glow: THREE.Texture): THREE.Points {
        const count = 900;
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const palette = ['#ffffff', '#b19cff', '#6abeff', '#f5efe0', '#ffd9a0'].map(c => new THREE.Color(c));
        for (let i = 0; i < count; i++) {
            const r = 55 + Math.random() * 30;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(Math.random() * 0.95);
            positions.set([r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi) - 6, r * Math.sin(phi) * Math.sin(theta)], i * 3);
            const c = palette[i % palette.length];
            colors.set([c.r, c.g, c.b], i * 3);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return new THREE.Points(
            geo,
            new THREE.PointsMaterial({
                size: 0.55,
                map: glow,
                vertexColors: true,
                transparent: true,
                depthWrite: false,
                fog: false,
                blending: THREE.AdditiveBlending,
                opacity: 0.85,
            })
        );
    }

    /** Slow motes drifting up around the board. */
    private makeMotes(glow: THREE.Texture): THREE.Points {
        const count = 70;
        const positions = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            positions.set([(Math.random() - 0.5) * 16, Math.random() * 4, (Math.random() - 0.5) * 12], i * 3);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        return new THREE.Points(
            geo,
            new THREE.PointsMaterial({
                size: 0.09,
                map: glow,
                color: new THREE.Color('#9fb4ff').multiplyScalar(1.4),
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                opacity: 0.6,
            })
        );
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
        const layout = computeLayout(this.areaAspect, this.regionsMode);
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
        const elevation = THREE.MathUtils.degToRad(this.layout.portrait ? 60 : 54);
        const dir = new THREE.Vector3(0, Math.sin(elevation), Math.cos(elevation));
        const ndcW = (area.width / W) * 2 * 0.94;
        const ndcH = (area.height / H) * 2 * 0.92;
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
        this.fx.tick(dt);
        for (const token of this.tokens.values()) token.tick(this.time, still);
        for (const ghost of this.ghosts.values()) {
            if (ghost.group.visible) {
                ghost.tick(this.time, still);
                ghost.group.position.y = RUNE_Y + 0.12 + (still ? 0 : Math.sin(this.time * 3) * 0.05);
            }
        }
        if (!still) {
            this.stars.rotation.y += dt * 0.004;
            const attr = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute;
            for (let i = 0; i < attr.count; i++) {
                const y = attr.getY(i) + dt * 0.22;
                attr.setY(i, y > 4 ? 0 : y);
            }
            attr.needsUpdate = true;
        }

        // Pull in on the board while the tray is empty; back out for the next roll.
        const focusStep = still ? 1 : Math.min(1, dt * 2.2);
        if (Math.abs(this.focusGoal - this.focusMix) > 0.0005) {
            this.focusMix += (this.focusGoal - this.focusMix) * focusStep;
            this.applyFraming();
        }

        // Parallax: the camera eases toward the pointer, around a fixed target.
        this.parallax.lerp(this.parallaxGoal, Math.min(1, dt * 3));
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
        const drift = still ? 0 : 1;
        const introScale = 1 + 0.45 * this.intro;
        this.camera.position
            .copy(this.baseTarget)
            .add(this.baseCamPos.clone().sub(this.baseTarget).multiplyScalar(introScale))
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
        const resonantColor = interaction.armed ? PALETTE[interaction.armed] : '#ffffff';
        this.board.setMarks(interaction.marks, hovered, new THREE.Color(interaction.markColor), interaction.resonant, resonantColor);
        this.board.setArmed(interaction.armed);
        this.axis.setPickable(interaction.pickableLanes, interaction.laneColor, interaction.hoveredLane);
        if (interaction.selectedDie !== null && interaction.selectedDie !== this.selectedDie) this.sound.play('die-select');
        this.selectedDie = interaction.selectedDie;
        this.pushDiceInteraction();
        this.showPreview(interaction.preview);
    }

    private pushDiceInteraction(): void {
        const i = this.interaction;
        this.dice.setInteraction(i?.clickableDice ?? new Set(), i?.selectedDie ?? null, this.hoverDie);
    }

    private showPreview(preview: Preview | null): void {
        for (const ghost of this.ghosts.values()) ghost.group.visible = false;
        for (const m of this.markers) m.visible = false;
        this.rift.setPreview(preview?.rift ?? null);
        this.axis.setPreview(preview?.lanes ?? null);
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

    // ─── Changes ────────────────────────────────────────────────────────────

    /** Queues a change. New games and undos cancel what is playing and snap first. */
    enqueue(change: WorldChange): void {
        if (change.kind !== 'action') {
            this.cancel();
            this.safeSnap(change.to, change.kind === 'start');
            if (change.kind === 'start') {
                this.intro = this.reducedMotion ? 0 : 1;
                if (this.intro) void this.animator.tween(1.6, k => (this.intro = 1 - k), ease.inOutCubic);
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

    private async play(events: Meridian.MeridianEvent[], generation: number): Promise<void> {
        let pending: Promise<unknown>[] = [];
        for (const event of events) {
            const parallel = event.type === 'Rune Charged' && event.payload.cause === 'rally';
            if (!parallel && pending.length) {
                await Promise.all(pending);
                pending = [];
            }
            if (generation !== this.animator.generation) return;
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
                this.callbacks.banner(`Round ${round}`, `${side(lead)} leads`);
                sfx('round-start');
                this.callbacks.narrate(`Round ${round}: ${side(lead)} leads.`);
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
                const { player, position, state, override, dieId, element, resonant } = e.payload;
                const tone = resonant === true ? ' It resonates!' : resonant === false ? ' Off its element, it enters Exhausted.' : '';
                this.callbacks.narrate(
                    `${side(player)} places at ${Meridian.coordName(position)} with ${Meridian.faceName(element)}${override ? ' (Override)' : ''}.${tone}`
                );
                void this.dice.use(dieId, a);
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
                void this.fx.ringWave(to, '#ffffff', 0.6, a, 0.4);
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
                this.callbacks.narrate(`${side(player)} rallies ${Meridian.faceName(element)}: ${flipped} Rune${flipped === 1 ? '' : 's'} flip to Active.`);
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
                if (this.regionsMode && e.payload.element) {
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
                this.callbacks.narrate(`${side(player)} pushes the Rift with ${Meridian.faceName(face)}.`);
                void this.dice.use(dieId, a);
                sfx('rift-push');
                const from = this.dice.positionOf(dieId) ?? this.layout.rack[player].clone();
                await this.fx.mote(from, this.rift.orbPosition(), sideColor(player), a, 0.6);
                return;
            }
            case 'Rift Moved': {
                const { to } = e.payload;
                this.callbacks.narrate(`Rift ${to === 0 ? 'back to 0' : `${Math.abs(to)} toward ${to > 0 ? 'Light' : 'Dark'}`}.`);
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
                    this.callbacks.narrate(`${side(player)} Overrides, exhausting ${Meridian.coordName(position)}.`);
                    void this.fx.ringWave(cellCenter(position), FX_COLOR.override, 0.8, a, 0.5);
                    this.fx.sparks(at, FX_COLOR.override, 14, 1.4, 0.6);
                } else {
                    void this.fx.cross(cellCenter(position), FX_COLOR.strike, a, 0.8);
                    this.fx.flash(at, '#ff9a4d', 1.3);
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
                this.callbacks.narrate(`Shatter at ${Meridian.coordName(position)}!`);
                sfx('shatter', { rate: 0.92 + Math.random() * 0.16 });
                if (token) {
                    this.fx.shatter(at, [token.kit.materials[token.owner][0], token.kit.materials[token.owner][2]], FX_COLOR.shatter);
                    token.group.removeFromParent();
                    token.dispose();
                    this.tokens.delete(k);
                }
                if (!(await a.wait(0.2))) return;
                // Regions: the shatter feeds the lane of the square's element; lines: the Rift.
                const region = this.regionsMode ? (this.shown?.board[position.row]?.[position.col]?.region ?? null) : null;
                const target = region ? this.axis.markerPosition(region) : this.rift.orbPosition();
                await this.fx.mote(at.clone().setY(RUNE_Y + 0.3), target, FX_COLOR.shatter, a, 0.55);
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
                const { winner, reason } = e.payload;
                const how =
                    reason === 'rift-break' ? 'Rift Break' : reason === 'crux-lock' ? 'Crux Lock' : reason === 'dominion' ? 'Dominion' : 'Attrition';
                this.callbacks.narrate(winner === 'draw' ? 'The game is a draw.' : `${side(winner)} wins by ${how}!`);
                sfx(winner !== 'draw' && (this.humanSide === null || winner === this.humanSide) ? 'win' : 'lose');
                if (winner !== 'draw') {
                    this.callbacks.banner(`${side(winner)} wins`, `by ${how}`);
                    for (const [k, token] of this.tokens) {
                        if (token.owner !== winner) continue;
                        const at = cellCenter({ row: Math.floor(k / 4), col: k % 4 }, RUNE_Y + 0.2);
                        this.fx.sparks(at, sideColor(winner), 16, 2.6, 0.9);
                        void token.burst(a, 2.5);
                    }
                    this.fx.flash(this.regionsMode ? this.axis.centerPosition() : this.rift.orbPosition(), sideColor(winner), 3, 0.9);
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
        const regions = Meridian.isRegions(state);
        const map = regions ? state.board.map(row => row.map(c => c.region!)) : null;
        const signature = map ? `regions:${JSON.stringify(map)}` : JSON.stringify(state.cruxes);
        if (signature !== this.boardSignature) {
            if (map) this.board.setRegions(map);
            else this.board.setCruxes(state.cruxes);
            this.boardSignature = signature;
        }
        if (regions !== this.regionsMode) {
            // The Axis takes the Rift's place and reaches further left, so re-frame around it.
            this.regionsMode = regions;
            this.rift.group.visible = !regions;
            this.axis.group.visible = regions;
            const { bounds, focus } = computeLayout(this.areaAspect, regions);
            this.layout = { ...this.layout, bounds, focus };
            this.fit();
        }
        this.rift.setTarget(state.options.riftTarget);
        this.rift.setValue(state.rift);
        if (regions) {
            this.axis.setLength(state.options.laneLength);
            this.axis.setLanes(state.lanes, state.claims);
        }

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
        for (const s of ['light', 'dark'] as const) this.supplies[s].setCount(state.supply[s], state.options.runesEnter);

        // The last round's dice sink away before Game Ended; leave them gone.
        const sunk = state.phase === 'game-over' && this.dice.count === 0;
        if (withoutDice) this.dice.clear();
        else if (!sunk) this.dice.snap(state);
        this.focusGoal = state.phase !== 'draft' && this.dice.trayCount === 0 ? 1 : 0;
        for (const c of state.cruxes) this.board.setDial(c.element, state.cruxDials?.[c.element] ?? 0);
        this.shown = state;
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
