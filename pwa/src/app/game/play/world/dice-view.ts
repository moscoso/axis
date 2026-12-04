import * as THREE from 'three';
import type { Axis, PlayerSide } from 'axis-models';
import { faceRemap, simulateThrow, TrayBox } from './dice-physics';
import { DIE, HORIZON_DEPTH, Layout, RACK_TOP, rackSlot } from './layout';
import { GROW_COLOR, NUKE_COLOR, SEED_COLOR, SPIN_COLOR } from './mark-colors';
import { beveledSlab, chamferedCube, flatOutline, flatPlane } from './piece-geometry';
import { spinArrow } from './textures';
import { contactTexture, dieFaceMaps, disposeMaps, FACE_GLOW, luminance, poolTexture, RUNE_GLOW, sigilTexture, SurfaceMaps, trayFloorMaps } from './piece-textures';
import type { SoundBank } from './sound';
import { Animator, ease } from './tween';
import { stoneMaterial } from './board-kit';
import { worldTheme } from './theme';

/**
 * The canonical die: material slots 0–5 are the faces +X, −X, +Y, −Y, +Z, −Z
 * (slot 6 is the chamfered edges). Opposite faces pair up as on a real die:
 * Fire/Water, Earth/Air and Wild/Spin. It must hold every face in
 * `Axis.FACES`, or a die rolling the missing one would show slot 0's.
 */
const SLOT_FACES = ['fire', 'water', 'earth', 'air', 'wild', 'spin'] as const satisfies readonly Axis.Face[];
// Every face the engine rolls has a side: the compiler names any that doesn't.
type Sideless = Exclude<Axis.Face, (typeof SLOT_FACES)[number]>;
const everyFaceHasASide: [Sideless] extends [never] ? true : Sideless = true;
void everyFaceHasASide;
const NORMALS: THREE.Vector3[] = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1),
];
const UP = new THREE.Vector3(0, 1, 0);
const AWAY = new THREE.Vector3(0, 0, -1);
const TRAY_FLOOR = 0.04;
/** How high the dice on offer float over the tray floor. */
const OFFER_LIFT = 0.32;
/** How far a die on offer tips its face from straight up toward the camera (0 none, 1 facing it). */
const OFFER_TILT = 0.22;
const CHAMFER = 0.06;
/** Physics frames that flatten a die at the end of a throw (see dice-physics.ts). */
const SETTLE_FRAMES = 9;
const SIDES: readonly PlayerSide[] = ['light', 'dark'];
/** The Horizon's dice (variant J): smaller than the tray's, a little apart, on a low ledge. */
const HZ_SCALE = 0.75;
const HZ_GAP = 0.7;
const LEDGE_TOP = 0.1;
/** The Horizon's line on a light table (the Sanctum's marble), painted rather than lit, in each side's color. */
const HORIZON_PAINT: Record<PlayerSide, string> = { light: '#b98f3c', dark: '#6a4ae0' };

/** The side that leads the cycle after `state`'s, when it is known now: the other side, unless the Force decides it. */
const nextLeadOf = (state: Axis.State): PlayerSide | null => (state.options.leadRule === 'alternate' ? (state.lead === 'light' ? 'dark' : 'light') : null);

/** A short engraved word for the Horizon's ledge, white on clear (tinted by its material), spaced wide. */
function ledgeLabel(text: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '600 30px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text.split('').join(String.fromCharCode(8202, 8202)), 256, 34);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
}

/**
 * How bright a face glyph's core is (linear luminance; bloom starts near 1).
 * The face that came up carries the die's light; the others glow faintly.
 */
/** Whether the table is light (the Sanctum's marble), where ghosts are dark glass and marks are painted, not lit. */
const LIGHT_TABLE = (): boolean => worldTheme().table.surface === 'marble';

const LEVEL = { tumbling: 0.4, side: 0.1, top: 0.55, clickable: 0.72, hovered: 1.0, selected: 1.25, used: 0.04, usedSide: 0.02 };
/** Opacity of the element-colored light a die spills on the surface under it. */
const POOL = { clickable: 0.16, hovered: 0.3, selected: 0.42 };

/** Where a die is: in the tray, or in its owner's rack. */
type Place = 'tray' | 'rack';

/** What a spent die did, as its ghost shows it: a Seed (◇), a Grow (+), a Spin (↻) or a Nuke. */
export type SpentAs = 'seed' | 'grow' | 'spin' | 'nuke';

/** Each spent kind's color: its action's, from `mark-colors.ts`. */
const SPENT_COLOR: Record<SpentAs, string> = { seed: SEED_COLOR, grow: GROW_COLOR, spin: SPIN_COLOR, nuke: NUKE_COLOR };

/** What a die in `state` did, as its ghost shows it: its Seed or Grow; a die spent on neither (and not Pulled) went into a Nuke. */
function spentAs(d: Axis.Die): SpentAs | null {
    if (!d.used || d.pulled) return null;
    return d.use ?? 'nuke';
}

/** Everything the dice share: geometry, base materials (one per face, built on first use) and decals. */
class DiceKit {
    readonly geometry = chamferedCube(DIE, CHAMFER);
    readonly trim = new THREE.MeshStandardMaterial({ color: worldTheme().dice.trim, metalness: 1, roughness: 0.4 });
    readonly decal = flatPlane();
    readonly poolTexture = poolTexture();
    readonly contact = new THREE.MeshBasicMaterial({
        map: contactTexture(),
        color: '#000000',
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
    });
    private readonly faces = new Map<Axis.Face, { material: THREE.MeshPhysicalMaterial; maps: SurfaceMaps; gain: number }>();
    private readonly marks = new Map<SpentAs, THREE.Texture>();

    /** The mark a spent die's ghost wears on its top face: ◇ for a Seed, + for a Grow, a burst for a Nuke, drawn in light. */
    markTexture(as: SpentAs): THREE.Texture {
        let texture = this.marks.get(as);
        if (texture) return texture;
        const S = 128;
        const c = document.createElement('canvas');
        c.width = c.height = S;
        const g = c.getContext('2d')!;
        g.strokeStyle = '#ffffff';
        g.fillStyle = '#ffffff';
        g.lineCap = 'round';
        g.lineWidth = 15;
        g.shadowColor = '#ffffff';
        g.shadowBlur = 12;
        g.translate(S / 2, S / 2);
        if (as === 'spin') {
            // A Spin's turning arrow.
            g.save();
            g.scale(S * 0.36, S * 0.36);
            g.lineWidth = 15 / (S * 0.36);
            spinArrow(g, 0.8, 0.42);
            g.restore();
            texture = new THREE.CanvasTexture(c);
            texture.colorSpace = THREE.SRGBColorSpace;
            this.marks.set(as, texture);
            return texture;
        }
        // A Seed's ◇ (with its dot, below), a Grow's +, a Nuke's burst.
        const strokes: number[][] =
            as === 'seed'
                ? [[0, -32, 32, 0], [32, 0, 0, 32], [0, 32, -32, 0], [-32, 0, 0, -32]]
                : as === 'grow'
                  ? [[-36, 0, 36, 0], [0, -36, 0, 36]]
                  : [[-34, -34, -16, -16], [34, -34, 16, -16], [-34, 34, -16, 16], [34, 34, 16, 16]];
        g.beginPath();
        for (const [x0, y0, x1, y1] of strokes) {
            g.moveTo(x0, y0);
            g.lineTo(x1, y1);
        }
        g.stroke();
        if (as === 'nuke' || as === 'seed') {
            g.beginPath();
            g.arc(0, 0, as === 'seed' ? 8 : 11, 0, Math.PI * 2);
            g.fill();
        }
        texture = new THREE.CanvasTexture(c);
        texture.colorSpace = THREE.SRGBColorSpace;
        this.marks.set(as, texture);
        return texture;
    }

    /**
     * A die's ghost: a hollow of light in its shape, brightest along its
     * chamfered edges. A spent die leaves one in its socket; the pick shows
     * one where the die in focus would go. Each ghost has its own tint and
     * opacity.
     */
    ghostMaterial(tint: THREE.ColorRepresentation): THREE.ShaderMaterial {
        return new THREE.ShaderMaterial({
            // On a light table (the Sanctum's marble) a pale ghost vanishes: it is dark glass there, its edges in its tint.
            uniforms: { uTint: { value: new THREE.Color(tint) }, uOpacity: { value: 0 }, uDark: { value: LIGHT_TABLE() ? 1 : 0 } },
            vertexShader: /* glsl */ `
                varying vec3 vNormal;
                varying vec3 vView;
                void main() {
                    vec4 w = modelMatrix * vec4(position, 1.0);
                    vNormal = normalize(mat3(modelMatrix) * normal);
                    vView = cameraPosition - w.xyz;
                    gl_Position = projectionMatrix * viewMatrix * w;
                }
            `,
            fragmentShader: /* glsl */ `
                uniform vec3 uTint;
                uniform float uOpacity;
                uniform float uDark;
                varying vec3 vNormal;
                varying vec3 vView;
                void main() {
                    float edge = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 1.6);
                    vec3 pale = uTint * (0.2 + 1.5 * edge);
                    // (Linear light: a deep navy, its tint mostly in the edges.)
                    vec3 dark = vec3(0.012, 0.02, 0.06) + uTint * (0.06 + edge * 1.1);
                    float alpha = mix(0.06 + 0.62 * edge, 0.8 + 0.18 * edge, uDark);
                    gl_FragColor = vec4(mix(pale, dark, uDark), alpha * uOpacity);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }
            `,
            transparent: true,
            depthWrite: false,
        });
    }

    /** 1 / luminance of a face's glow color, so every element shines equally bright. */
    gain(face: Axis.Face): number {
        return this.face(face).gain;
    }

    material(face: Axis.Face): THREE.MeshPhysicalMaterial {
        return this.face(face).material;
    }

    private face(face: Axis.Face) {
        let entry = this.faces.get(face);
        if (!entry) {
            const maps = dieFaceMaps(face);
            const gain = 1 / luminance(FACE_GLOW[face]);
            const material = new THREE.MeshPhysicalMaterial({
                map: maps.map,
                normalMap: maps.normalMap,
                roughnessMap: maps.orm,
                metalnessMap: maps.orm,
                clearcoatMap: maps.orm,
                roughness: 1,
                metalness: 1,
                clearcoat: 1,
                clearcoatRoughness: 0.12,
                emissive: FACE_GLOW[face],
                emissiveMap: maps.emissiveMap,
                emissiveIntensity: LEVEL.side * gain,
            });
            entry = { material, maps, gain };
            this.faces.set(face, entry);
        }
        return entry;
    }

    dispose(): void {
        this.geometry.dispose();
        for (const { material, maps } of this.faces.values()) {
            material.dispose();
            disposeMaps(maps);
        }
        this.faces.clear();
        this.trim.dispose();
        this.decal.dispose();
        this.poolTexture.dispose();
        this.contact.map?.dispose();
        this.contact.dispose();
        for (const texture of this.marks.values()) texture.dispose();
        this.marks.clear();
    }
}

class DieMesh {
    readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>;
    private readonly faces: THREE.MeshPhysicalMaterial[];
    private readonly trim: THREE.MeshStandardMaterial;
    private readonly trimColor: THREE.Color;
    /** Light spilled on the surface under the die, in its top face's color. */
    readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    /** Soft contact shadow. */
    readonly shade: THREE.Mesh;
    /** The material slot of the face the engine rolled (the one on top at rest). */
    readonly topSlot: number;
    private readonly gain: number[];
    place: Place = 'tray';
    owner: PlayerSide | null = null;
    slot = 0;
    used = false;
    /** True while an animation moves it; `tick` leaves its position alone. */
    animating = false;
    /** Resting transform in its current place. */
    readonly home = new THREE.Vector3();
    readonly homeQ = new THREE.Quaternion();
    /** The surface it last rested on (the decals lie there). */
    floorY = TRAY_FLOOR;
    lift = 0;
    dim = 0;
    /** 0 while tumbling (every face dimly lit) … 1 at rest (the top face carries the light). */
    reveal = 1;
    topLevel = LEVEL.top;
    sideLevel = LEVEL.side;
    poolLevel = 0;
    /** Transient light (landing, arriving in a rack), decaying in `tick`. */
    flash = 0;
    /** A landing squash, decaying in `tick`. */
    squash = 0;
    /** 0…1: how far into its chosen pose (turning, swaying, glowing) the die is, eased in `tick`. */
    chosen = 0;
    /** Its slow turn about the vertical while chosen (radians); it settles back to a whole turn after. */
    turn = 0;
    /** 0…1: how far into the tray's offering pose (raised, facing the player) it is. */
    offer = 0;
    /** Seconds before it rises into the offering, so the dice rise one after another. */
    offerWait = 0;
    /** Its place in the offering, eased as the others are picked. */
    readonly offerAt = new THREE.Vector3();
    /** True after a drag until it is back where it rests. */
    returning = false;
    /** Spent and on its way to what it is spent on (it keeps its light until it arrives). */
    flying = false;
    /** Spent and arrived: the die is gone, and its ghost holds its socket. */
    gone = false;
    /** The ghost it leaves in its socket once spent, and how visible it is (0…1). */
    readonly ghost: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    ghostLevel = 0;
    /** What it did once spent (null: nothing to show, a Seed or a Warp before v3.15), and the mark on its ghost's top face. */
    spentAs: SpentAs | null = null;
    readonly mark: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

    constructor(
        readonly id: number,
        readonly face: Axis.Face,
        kit: DiceKit,
        slots: readonly Axis.Face[]
    ) {
        this.faces = slots.map(f => kit.material(f).clone());
        this.gain = slots.map(f => kit.gain(f));
        this.trim = kit.trim.clone();
        this.trimColor = kit.trim.color.clone();
        this.mesh = new THREE.Mesh(kit.geometry, [...this.faces, this.trim]);
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;
        this.mesh.userData = { dieId: id };
        // A face the set lacks can't happen with engine dice; fall back to the first slot rather than break.
        this.topSlot = Math.max(0, slots.indexOf(face));
        this.pool = new THREE.Mesh(
            kit.decal,
            new THREE.MeshBasicMaterial({
                map: kit.poolTexture,
                color: FACE_GLOW[face],
                transparent: true,
                opacity: 0,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -3,
                polygonOffsetUnits: -3,
            })
        );
        this.pool.scale.setScalar(1.7);
        this.pool.renderOrder = 2;
        this.pool.visible = false;
        this.shade = new THREE.Mesh(kit.decal, kit.contact);
        this.shade.renderOrder = 1;
        // Its element's color, greyed: you can still tell what was spent.
        this.ghost = new THREE.Mesh(kit.geometry, kit.ghostMaterial(new THREE.Color(FACE_GLOW[face]).lerp(new THREE.Color('#7f8a9c'), 0.5)));
        this.ghost.renderOrder = 4;
        this.ghost.visible = false;
        // Drawn in light (added) over dark stone; painted over a light table, where added light would not show.
        this.mark = new THREE.Mesh(kit.decal, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: LIGHT_TABLE() ? THREE.NormalBlending : THREE.AdditiveBlending }));
        this.mark.renderOrder = 5;
        this.mark.visible = false;
    }

    /** Shows what the spent die did on its ghost: tinted in the action's color, its mark on top. */
    markSpent(kit: DiceKit, as: SpentAs | null): void {
        if (as === this.spentAs) return;
        this.spentAs = as;
        const grey = new THREE.Color(FACE_GLOW[this.face]).lerp(new THREE.Color('#7f8a9c'), 0.5);
        this.ghost.material.uniforms['uTint'].value.copy(as ? new THREE.Color(SPENT_COLOR[as]).lerp(grey, 0.35) : grey);
        if (as) {
            this.mark.material.map = kit.markTexture(as);
            this.mark.material.color.set(SPENT_COLOR[as]);
            this.mark.material.needsUpdate = true;
        }
    }

    /** Lays the mark on the ghost's top face, as bright as the ghost. */
    placeMark(): void {
        const g = this.ghost;
        this.mark.position.copy(g.position).setY(g.position.y + (DIE / 2) * g.scale.y + 0.006);
        this.mark.scale.setScalar(DIE * 0.66 * g.scale.x);
        this.mark.material.opacity = this.spentAs ? Math.min(1, this.ghostLevel * 0.95) : 0;
        this.mark.visible = this.ghost.visible && !!this.spentAs;
    }

    setDim(d: number): void {
        this.dim = d;
        this.trim.color.copy(this.trimColor).multiplyScalar(1 - 0.62 * d);
    }

    /**
     * Pushes the current light levels into the face materials. At rest the
     * faces that didn't come up also darken a little, so the rolled face leads.
     */
    applyLight(): void {
        const gain = this.gain;
        const c = 1 - 0.62 * this.dim;
        const aside = c * (1 - 0.35 * this.reveal);
        for (let s = 0; s < 6; s++) {
            const top = s === this.topSlot;
            this.faces[s].emissiveIntensity = (top ? this.topLevel + this.flash : this.sideLevel) * gain[s];
            this.faces[s].color.setScalar(top ? c : aside);
        }
    }

    dispose(): void {
        this.faces.forEach(m => m.dispose());
        this.trim.dispose();
        this.pool.material.dispose();
        this.ghost.material.dispose();
        this.mark.material.dispose();
    }
}

/**
 * The four dice: a recessed tray where they are thrown each round, and a rack
 * on each player's edge where picked dice wait. The engine decides every
 * face; physics only decides how the dice tumble (see `dice-physics.ts`).
 *
 * The dice are black stone with gold chamfers; each face's engraved glyph is
 * filled with its element's enamel and light. At rest the rolled face carries
 * the light; while tumbling every face glows dimly; a die you can take
 * breathes, a hovered one rises, a lit one (chosen, or spent by the move
 * previewed) rises further over a turning sigil, and a spent one flies to
 * what it is spent on and is absorbed, leaving a ghost in its socket. A lit die, alone or one of a pair, also turns slowly
 * on its top face, sways, and glows through every face with a slow wave.
 */
export class DiceView {
    readonly group = new THREE.Group();
    private readonly furniture = new THREE.Group();
    /** The tray's walls and inlay, which fold down while the tray is empty. */
    private readonly trayWalls = new THREE.Group();
    private readonly kit = new DiceKit();
    /** For each material slot, the orientation that shows it on top, upright from the camera. */
    private readonly faceQ: THREE.Quaternion[] = [];
    private dice = new Map<number, DieMesh>();
    /** The same dice as `dice`, for allocation-free iteration in `tick`. */
    private readonly list: DieMesh[] = [];
    private layout!: Layout;
    private clickable = new Set<number>();
    /** The lit dice: chosen, or spent by the move previewed. A pair lights both, each over its own sigil. */
    private lit: ReadonlySet<number> = new Set();
    private readonly swayQ = new THREE.Quaternion();
    private readonly swayE = new THREE.Euler();
    private hovered: number | null = null;
    private time = 0;
    /** Plays the throw and the clatter, timed to the physics. */
    sound: SoundBank | null = null;
    private activeSide: PlayerSide | null = null;
    private readonly rackFlare: Record<PlayerSide, number> = { light: 0, dark: 0 };
    /** While a pool die is dragged in the pick: the side whose rack takes it, and whether the die is held over that rack. */
    private dropSide: PlayerSide | null = null;
    private dropHot = false;
    private readonly dropGlow: Record<PlayerSide, number> = { light: 0, dark: 0 };
    /** In the pick, the pool die in focus and the side picking: its rack lights, and a ghost of it waits in the socket it would take. */
    private guide: { side: PlayerSide; dieId: number } | null = null;
    private guideGhost: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
    private guideLevel = 0;
    private readonly guideAt = new THREE.Vector3();
    private turnGlow: Record<PlayerSide, number> = { light: 0, dark: 0 };
    /** 1 while the tray holds dice (or is being thrown into); 0 folds it away. */
    private presence = 0;
    private rolling = false;
    /** The cycle's dice are being drawn into the racks: `tick` leaves their ghosts alone. */
    private gathering = false;
    /** Set by a layout change so the next snap re-tidies the tray. */
    private relaid = false;
    /**
     * The Horizon (variant J): a low ledge past the tray where the next
     * cycle's dice wait face up, over a line of light in the color of the
     * side that will lead them, with its name below. It shows only in a game
     * with the Horizon, and its line goes dark in the last cycle.
     */
    private readonly horizonGroup = new THREE.Group();
    private horizonOn = false;
    private horizonDice: DieMesh[] = [];
    private horizonLead: PlayerSide | null = null;
    /** A flare along the line as new dice come up, decaying in `tick`. */
    private horizonFlare = 0;
    private readonly horizonColor = new THREE.Color();
    // Drawn in light (added) over dark stone; painted over a light table, where added light would not show.
    private readonly horizonLine = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: LIGHT_TABLE() ? THREE.NormalBlending : THREE.AdditiveBlending });
    private readonly horizonLabel = new THREE.MeshBasicMaterial({
        map: ledgeLabel('NEXT CYCLE'),
        color: LIGHT_TABLE() ? '#7d6634' : '#c9a25a',
        transparent: true,
        opacity: LIGHT_TABLE() ? 0.75 : 0.6,
        depthWrite: false,
        blending: LIGHT_TABLE() ? THREE.NormalBlending : THREE.AdditiveBlending,
    });

    // Furniture materials live as long as the view; geometry is rebuilt per layout.
    // The tray's and racks' stone: the table's marble in the Sanctum (a copy, as this view disposes its own), else glossy dark stone.
    private readonly obsidian: THREE.MeshPhysicalMaterial =
        worldTheme().table.surface === 'marble'
            ? (stoneMaterial().clone() as THREE.MeshPhysicalMaterial)
            : new THREE.MeshPhysicalMaterial({ color: worldTheme().dice.base, metalness: 0.15, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.18 });
    private readonly gunmetal = new THREE.MeshStandardMaterial({ color: worldTheme().dice.walls, metalness: 1, roughness: 0.3 });
    private readonly brass = new THREE.MeshStandardMaterial({ color: worldTheme().dice.fittings, metalness: 1, roughness: 0.3 });
    private readonly trayInlay = new THREE.MeshStandardMaterial({ color: worldTheme().dice.inlay, metalness: 1, roughness: 0.3, emissive: '#ffae4d', emissiveIntensity: 0 });
    private readonly rackInlay: Record<PlayerSide, THREE.MeshStandardMaterial> = {
        light: new THREE.MeshStandardMaterial({ color: '#7f848e', metalness: 1, roughness: 0.3, emissive: RUNE_GLOW.light, emissiveIntensity: 0 }),
        dark: new THREE.MeshStandardMaterial({ color: '#5e5688', metalness: 1, roughness: 0.3, emissive: RUNE_GLOW.dark, emissiveIntensity: 0 }),
    };
    private readonly rackPool: Record<PlayerSide, THREE.MeshBasicMaterial> = {
        light: this.poolMaterial(RUNE_GLOW.light),
        dark: this.poolMaterial(RUNE_GLOW.dark),
    };
    /** The soft light the Horizon's line spills over its ledge. */
    private readonly horizonGlow: THREE.MeshBasicMaterial = LIGHT_TABLE()
        ? new THREE.MeshBasicMaterial({ map: this.kit.poolTexture, transparent: true, opacity: 0, depthWrite: false })
        : this.poolMaterial('#ffcf7a');
    /** Each rack socket's outline, lit while a picked die could go there (one material per socket, for its own brightness). */
    private readonly socketMarks: Record<PlayerSide, THREE.MeshBasicMaterial[]> = {
        light: [0, 1].map(() => this.markMaterial(RUNE_GLOW.light)),
        dark: [0, 1].map(() => this.markMaterial(RUNE_GLOW.dark)),
    };
    private floor: { material: THREE.MeshStandardMaterial; maps: SurfaceMaps } | null = null;
    /** Where the camera is, so the dice on offer can turn toward it. */
    private readonly viewPos = new THREE.Vector3(0, 12, 10);
    /** The die being dragged and where it is held. */
    private drag: { id: number; point: THREE.Vector3 } | null = null;
    // Scratch values for `tick`.
    private readonly slotAt = new THREE.Vector3();
    private readonly restAt = new THREE.Vector3();
    private readonly restQ = new THREE.Quaternion();
    private readonly offerQ = new THREE.Quaternion();
    private readonly camDir = new THREE.Vector3();
    private readonly tiltN = new THREE.Vector3();
    private readonly tiltQ = new THREE.Quaternion();
    /** One turning sigil per lit die (a hand holds two at most), each easing in and out under its die. */
    private readonly sigils: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; for: DieMesh | null }[] = [];

    constructor() {
        this.computeFaceOrientations();
        this.group.add(this.furniture, this.horizonGroup);
        for (let i = 0; i < 2; i++) this.sigils.push({ mesh: this.makeSigil(), for: null });
    }

    private makeSigil(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
        const sigil = new THREE.Mesh(
            this.kit.decal,
            new THREE.MeshBasicMaterial({
                map: sigilTexture(),
                color: new THREE.Color('#ffcf7a'),
                transparent: true,
                opacity: 0,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -4,
                polygonOffsetUnits: -4,
            })
        );
        sigil.scale.setScalar(1.25);
        sigil.renderOrder = 3;
        sigil.visible = false;
        this.group.add(sigil);
        return sigil;
    }

    private markMaterial(color: string): THREE.MeshBasicMaterial {
        return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    }

    private poolMaterial(color: string): THREE.MeshBasicMaterial {
        return new THREE.MeshBasicMaterial({
            map: this.kit.poolTexture,
            color,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
    }

    /**
     * For each face, the orientation that shows it on top with its glyph
     * upright from the camera, found from the geometry's own UVs.
     */
    private computeFaceOrientations(): void {
        const geometry = this.kit.geometry;
        const pos = geometry.getAttribute('position');
        const uv = geometry.getAttribute('uv');
        const index = geometry.getIndex();
        geometry.groups.forEach(group => {
            const slot = group.materialIndex ?? 0;
            if (slot > 5) return;
            const top = new THREE.Vector3();
            const bottom = new THREE.Vector3();
            let nt = 0;
            let nb = 0;
            for (let i = group.start; i < group.start + group.count; i++) {
                const v = index ? index.getX(i) : i;
                const p = new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v));
                if (uv.getY(v) > 0.8) (top.add(p), nt++);
                else if (uv.getY(v) < 0.2) (bottom.add(p), nb++);
            }
            const normal = NORMALS[slot];
            const texUp = top.divideScalar(Math.max(1, nt)).sub(bottom.divideScalar(Math.max(1, nb)));
            texUp.addScaledVector(normal, -texUp.dot(normal)).normalize();
            const q1 = new THREE.Quaternion().setFromUnitVectors(normal, UP);
            const d1 = texUp.applyQuaternion(q1).setY(0).normalize();
            // The face's up runs along one of the cube's edges: the average above is skewed by the bevels, so snap it to the
            // nearest edge, and the die sits square in its socket.
            const square = Math.round(Math.atan2(d1.x, d1.z) / (Math.PI / 2)) * (Math.PI / 2);
            d1.set(Math.sin(square), 0, Math.cos(square));
            const q2 = new THREE.Quaternion().setFromUnitVectors(d1, AWAY);
            this.faceQ[slot] = q2.multiply(q1);
        });
    }

    private tray(): TrayBox {
        const t = this.layout.tray;
        return { center: t.center, halfX: t.halfX, halfZ: t.halfZ, floorY: TRAY_FLOOR };
    }

    /** Builds the tray and racks for a layout and moves the dice to match. */
    setLayout(layout: Layout, state: Axis.State | null): void {
        this.layout = layout;
        for (const holder of [this.furniture, this.trayWalls]) {
            for (const child of [...holder.children]) {
                holder.remove(child);
                if (child instanceof THREE.Mesh && child.geometry !== this.kit.decal) child.geometry.dispose();
            }
        }
        if (this.floor) {
            this.floor.material.dispose();
            disposeMaps(this.floor.maps);
            this.floor = null;
        }
        const add = (parent: THREE.Object3D, mesh: THREE.Mesh, x: number, y: number, z: number, shadows: 'cast' | 'receive' | 'both' | 'none' = 'both') => {
            mesh.position.set(x, y, z);
            mesh.castShadow = shadows === 'cast' || shadows === 'both';
            mesh.receiveShadow = shadows === 'receive' || shadows === 'both';
            parent.add(mesh);
            return mesh;
        };

        // ─── The tray: an obsidian base, a felt-dark floor with a gold compass, and a beveled rim ───
        const { center, halfX, halfZ } = layout.tray;
        const wall = 0.16;
        const wallH = 0.28;
        const outerW = halfX * 2 + wall * 2;
        const outerD = halfZ * 2 + wall * 2;
        add(this.furniture, new THREE.Mesh(beveledSlab(outerW + 0.06, outerD + 0.06, TRAY_FLOOR, { radius: 0.16, bevel: 0.015 }), [this.obsidian, this.obsidian]), center.x, 0, center.z, 'receive');
        const maps = trayFloorMaps(halfX / halfZ, { floor: worldTheme().dice.floor, lines: worldTheme().dice.lines });
        const floorMaterial = new THREE.MeshStandardMaterial({
            map: maps.map,
            normalMap: maps.normalMap,
            roughnessMap: maps.orm,
            metalnessMap: maps.orm,
            roughness: 1,
            metalness: 1,
            emissive: '#ffae4d',
            emissiveMap: maps.emissiveMap,
            emissiveIntensity: 0,
        });
        this.floor = { material: floorMaterial, maps };
        const floorGeo = new THREE.PlaneGeometry(halfX * 2, halfZ * 2);
        floorGeo.rotateX(-Math.PI / 2);
        add(this.furniture, new THREE.Mesh(floorGeo, floorMaterial), center.x, TRAY_FLOOR + 0.0005, center.z, 'receive');
        this.trayWalls.position.set(center.x, 0, center.z);
        add(
            this.trayWalls,
            new THREE.Mesh(beveledSlab(outerW, outerD, wallH, { radius: 0.14, bevel: 0.03, hole: { w: halfX * 2, d: halfZ * 2, radius: 0.06 } }), [this.gunmetal, this.obsidian]),
            0,
            0,
            0
        );
        add(this.trayWalls, new THREE.Mesh(flatOutline(halfX * 2 + wall, halfZ * 2 + wall, 0.1, 0.022), this.trayInlay), 0, wallH + 0.0015, 0, 'none');
        this.furniture.add(this.trayWalls);

        // ─── The racks: obsidian plinths with two brass sockets and an inlay that lights on its owner's turn ───
        for (const side of ['light', 'dark'] as const) {
            const base = layout.rack[side];
            add(this.furniture, new THREE.Mesh(beveledSlab(2.3, 1.0, RACK_TOP, { radius: 0.14, bevel: 0.035 }), [this.obsidian, this.obsidian]), base.x, 0, base.z);
            for (const slot of [0, 1]) {
                const at = rackSlot(layout, side, slot);
                add(
                    this.furniture,
                    new THREE.Mesh(beveledSlab(0.88, 0.88, 0.055, { radius: 0.07, bevel: 0.014, hole: { w: 0.76, d: 0.76, radius: 0.05 } }), [this.brass, this.gunmetal]),
                    at.x,
                    RACK_TOP,
                    at.z
                );
            }
            add(this.furniture, new THREE.Mesh(flatOutline(2.08, 0.8, 0.1, 0.018), this.rackInlay[side]), base.x, RACK_TOP + 0.0015, base.z, 'none');
            // An outline round each socket, lit while a die dragged in the pick could go there.
            for (const slot of [0, 1]) {
                const at = rackSlot(layout, side, slot);
                const mark = add(this.furniture, new THREE.Mesh(flatOutline(0.9, 0.9, 0.09, 0.045), this.socketMarks[side][slot]), at.x, RACK_TOP + 0.06, at.z, 'none');
                mark.renderOrder = 2;
            }
            // A pool of light around the rack of the player whose turn it is.
            const glow = add(this.furniture, new THREE.Mesh(this.kit.decal, this.rackPool[side]), base.x, 0.012, base.z, 'none');
            glow.scale.set(4.4, 1, 2.2);
            glow.renderOrder = 1;
        }

        // ─── The Horizon's ledge: a low plinth with four small sockets, a line of light in front of them, and its name ───
        for (const child of [...this.horizonGroup.children]) {
            this.horizonGroup.remove(child);
            if (child instanceof THREE.Mesh && child.geometry !== this.kit.decal) child.geometry.dispose();
        }
        const h = layout.horizon;
        add(this.horizonGroup, new THREE.Mesh(beveledSlab(h.length, HORIZON_DEPTH, LEDGE_TOP, { radius: 0.14, bevel: 0.03 }), [this.obsidian, this.obsidian]), h.center.x, 0, h.center.z);
        for (let i = 0; i < 4; i++) {
            const at = this.horizonSlot(i);
            add(
                this.horizonGroup,
                new THREE.Mesh(beveledSlab(0.64, 0.64, 0.028, { radius: 0.05, bevel: 0.01, hole: { w: 0.55, d: 0.55, radius: 0.04 } }), [this.brass, this.gunmetal]),
                at.x,
                LEDGE_TOP,
                at.z
            );
        }
        const lineGeo = new THREE.PlaneGeometry(h.length - 0.3, 0.05);
        lineGeo.rotateX(-Math.PI / 2);
        add(this.horizonGroup, new THREE.Mesh(lineGeo, this.horizonLine), h.center.x, LEDGE_TOP + 0.004, h.center.z + 0.2, 'none').renderOrder = 3;
        const spill = add(this.horizonGroup, new THREE.Mesh(this.kit.decal, this.horizonGlow), h.center.x, LEDGE_TOP + 0.003, h.center.z + 0.05, 'none');
        spill.scale.set(h.length * 1.15, 1, HORIZON_DEPTH * 1.3);
        spill.renderOrder = 2;
        const labelGeo = new THREE.PlaneGeometry(2.6, 0.325);
        labelGeo.rotateX(-Math.PI / 2);
        add(this.horizonGroup, new THREE.Mesh(labelGeo, this.horizonLabel), h.center.x, LEDGE_TOP + 0.004, h.center.z + 0.42, 'none').renderOrder = 3;
        this.relaid = true;
        if (state) this.snap(state);
    }

    /** Where the Horizon's die `i` (0–3) rests on its ledge. */
    private horizonSlot(i: number): THREE.Vector3 {
        const h = this.layout.horizon;
        return new THREE.Vector3(h.center.x + (i - 1.5) * HZ_GAP, LEDGE_TOP + (DIE * HZ_SCALE) / 2, h.center.z - 0.12);
    }

    /** A die on the Horizon's ledge, showing `face`: smaller, dimmer, and not one you can take. */
    private makeHorizonDie(i: number, face: Axis.Face): DieMesh {
        const die = new DieMesh(100 + i, face, this.kit, SLOT_FACES);
        die.floorY = LEDGE_TOP;
        die.home.copy(this.horizonSlot(i));
        die.homeQ.copy(this.faceQ[die.topSlot]);
        die.mesh.position.copy(die.home);
        die.mesh.quaternion.copy(die.homeQ);
        die.mesh.scale.setScalar(HZ_SCALE);
        die.setDim(0.2);
        this.group.add(die.mesh);
        return die;
    }

    private clearHorizon(): void {
        for (const die of this.horizonDice) {
            this.group.remove(die.mesh);
            die.dispose();
        }
        this.horizonDice = [];
    }

    /** Shows the Horizon as `state` has it, with no animation: the ledge in a game with one, and the next cycle's dice on it (none once the game is over). */
    snapHorizon(state: Axis.State): void {
        this.horizonOn = state.options.horizon === 'on';
        this.horizonLead = nextLeadOf(state);
        const faces = this.horizonOn && state.phase !== 'game-over' ? state.horizon : [];
        const same = this.horizonDice.length === faces.length && this.horizonDice.every((d, i) => d.face === faces[i]);
        if (!same || this.relaid) {
            this.clearHorizon();
            this.horizonDice = faces.map((face, i) => this.makeHorizonDie(i, face));
        }
        for (const die of this.horizonDice) {
            die.animating = false;
            die.mesh.position.copy(die.home);
            die.mesh.quaternion.copy(die.homeQ);
            die.mesh.scale.setScalar(HZ_SCALE);
        }
    }

    /**
     * The next cycle's dice come up on the Horizon's ledge: the line flares
     * in the next lead's color and each die swells out of its socket in
     * turn. In the last cycle there are none, and the line goes dark.
     */
    async riseHorizon(faces: Axis.Face[], lead: PlayerSide | null, animator: Animator, reducedMotion: boolean): Promise<void> {
        this.horizonOn = true;
        this.horizonLead = lead;
        this.clearHorizon();
        const dice = faces.map((face, i) => this.makeHorizonDie(i, face));
        this.horizonDice = dice;
        if (!dice.length) return;
        this.horizonFlare = 1;
        if (reducedMotion) return;
        for (const die of dice) {
            die.animating = true;
            die.mesh.scale.setScalar(0.001);
        }
        await Promise.all(
            dice.map(async (die, i) => {
                if (!(await animator.wait(0.1 + i * 0.12))) return;
                this.sound?.play('dice-hit', { volume: 0.16, rate: 1.35 + i * 0.07 });
                die.flash = 0.6;
                const from = die.home.clone().setY(LEDGE_TOP);
                await animator.tween(
                    0.42,
                    k => {
                        die.mesh.position.lerpVectors(from, die.home, Math.min(1, k));
                        die.mesh.scale.setScalar(Math.max(0.001, HZ_SCALE * k));
                    },
                    ease.outBack
                );
            })
        );
        for (const die of dice) {
            die.animating = false;
            die.mesh.position.copy(die.home);
            die.mesh.scale.setScalar(HZ_SCALE);
        }
    }

    /**
     * The cycle turns under the Horizon: the dice waiting on its ledge lift
     * off one by one, arc over into the tray and grow to full size as they
     * land, face up as they were shown. No throw: their faces were known.
     */
    private async fromHorizon(faces: Axis.Face[], animator: Animator, reducedMotion: boolean): Promise<void> {
        const from = this.horizonDice.map(d => ({ at: d.mesh.position.clone(), q: d.mesh.quaternion.clone() }));
        this.clearHorizon();
        this.clear();
        this.relaid = false;
        this.rolling = true;
        const dice = faces.map((face, id) => this.add(id, face));
        dice.forEach((die, i) => {
            die.floorY = TRAY_FLOOR;
            this.tidyTrayHome(die, i, dice.length);
            die.animating = true;
            die.mesh.position.copy(from[i].at);
            die.mesh.quaternion.copy(from[i].q);
            die.mesh.scale.setScalar(HZ_SCALE);
        });
        const at = new THREE.Vector3();
        await Promise.all(
            dice.map(async (die, i) => {
                if (!reducedMotion && !(await animator.wait(i * 0.09))) return;
                const done = await animator.tween(
                    reducedMotion ? 0.25 : 0.6,
                    k => {
                        at.lerpVectors(from[i].at, die.home, k);
                        if (!reducedMotion) at.y += Math.sin(k * Math.PI) * 1.1;
                        die.mesh.position.copy(at);
                        die.mesh.quaternion.slerpQuaternions(from[i].q, die.homeQ, k);
                        die.mesh.scale.setScalar(HZ_SCALE + (1 - HZ_SCALE) * k);
                    },
                    ease.inOutCubic
                );
                if (!done) return;
                die.flash = 0.55;
                die.squash = 1;
                this.sound?.play('dice-hit', { volume: 0.45, rate: 0.95 + i * 0.05 });
            })
        );
        this.rolling = false;
        dice.forEach((die, i) => {
            die.mesh.position.copy(die.home);
            die.mesh.quaternion.copy(die.homeQ);
            die.mesh.scale.setScalar(1);
            die.animating = false;
            die.reveal = 1;
            die.offerWait = 0.2 + i * 0.12;
        });
    }

    /** Places every die where `state` says, with no animation. */
    snap(state: Axis.State): void {
        const ids = new Set(state.dice.map(d => d.id));
        for (const [id, die] of this.dice) {
            if (!ids.has(id) || die.face !== state.dice.find(d => d.id === id)!.face) {
                this.remove(die);
            }
        }
        const pool = state.dice.filter(d => d.owner === null);
        for (const d of state.dice) {
            let die = this.dice.get(d.id);
            const fresh = !die || die.place !== 'tray' || die.animating || this.relaid;
            if (!die) die = this.add(d.id, d.face);
            if (d.owner === null) {
                die.place = 'tray';
                die.owner = null;
                // Dice stay where they landed; only new arrivals (or a new layout) get tidied.
                if (fresh) this.tidyTrayHome(die, pool.indexOf(d), pool.length);
                die.floorY = TRAY_FLOOR;
            } else {
                const keepSlot = die.place === 'rack' && die.owner === d.owner;
                die.place = 'rack';
                die.owner = d.owner;
                if (!keepSlot) die.slot = this.freeSlot(d.owner, die);
                die.home.copy(rackSlot(this.layout, d.owner, die.slot));
                die.homeQ.copy(this.faceQ[die.topSlot]);
                die.floorY = RACK_TOP;
            }
            // A spent die is gone from its socket: only its ghost is left there, showing what it did.
            die.markSpent(this.kit, spentAs(d));
            die.used = d.used;
            die.gone = d.used;
            die.flying = false;
            die.ghostLevel = d.used ? 1 : 0;
            die.setDim(0);
            die.animating = d.used;
            die.reveal = 1;
            die.squash = 0;
            die.mesh.scale.setScalar(1);
            die.mesh.position.copy(die.home);
            die.mesh.quaternion.copy(die.homeQ);
            die.mesh.visible = !die.gone;
        }
        this.snapHorizon(state);
        this.rolling = false;
        this.relaid = false;
    }

    private tidyTrayHome(die: DieMesh, index: number, count: number): void {
        const { center, halfX, halfZ } = this.layout.tray;
        const alongX = halfX > halfZ;
        const spread = ((index + 0.5) / Math.max(1, count) - 0.5) * 2 * ((alongX ? halfX : halfZ) - 0.6);
        die.home.set(center.x + (alongX ? spread : 0), TRAY_FLOOR + DIE / 2, center.z + (alongX ? 0 : spread));
        die.homeQ.copy(this.faceQ[die.topSlot]);
    }

    private freeSlot(side: PlayerSide, except?: DieMesh): number {
        const taken = new Set([...this.dice.values()].filter(d => d !== except && d.place === 'rack' && d.owner === side).map(d => d.slot));
        return taken.has(0) ? (taken.has(1) ? 0 : 1) : 0;
    }

    private add(id: number, face: Axis.Face): DieMesh {
        const die = new DieMesh(id, face, this.kit, SLOT_FACES);
        this.dice.set(id, die);
        this.list.push(die);
        this.group.add(die.mesh, die.pool, die.shade, die.ghost, die.mark);
        return die;
    }

    private remove(die: DieMesh): void {
        this.group.remove(die.mesh, die.pool, die.shade, die.ghost, die.mark);
        for (const sigil of this.sigils) if (sigil.for === die) sigil.for = null;
        die.dispose();
        this.dice.delete(die.id);
        this.list.splice(this.list.indexOf(die), 1);
    }

    get count(): number {
        return this.dice.size;
    }

    /** Dice still waiting in the tray. */
    get trayCount(): number {
        let n = 0;
        for (const die of this.list) if (die.place === 'tray') n++;
        return n;
    }

    clear(): void {
        for (const die of [...this.dice.values()]) this.remove(die);
    }

    /**
     * Throws new dice into the tray; each lands showing its engine face. While
     * they tumble every face glows dimly; as each settles, its rolled face lights.
     */
    async roll(faces: Axis.Face[], animator: Animator, reducedMotion: boolean, fromHorizon = false): Promise<void> {
        if (fromHorizon && this.horizonDice.length === faces.length && this.horizonDice.every((d, i) => d.face === faces[i])) {
            return this.fromHorizon(faces, animator, reducedMotion);
        }
        this.clear();
        this.relaid = false;
        this.rolling = true;
        const dice = faces.map((face, id) => this.add(id, face));
        dice.forEach(d => (d.floorY = TRAY_FLOOR));
        if (reducedMotion) {
            dice.forEach((die, i) => {
                this.tidyTrayHome(die, i, dice.length);
                die.mesh.position.copy(die.home);
                die.mesh.quaternion.copy(die.homeQ);
            });
            await animator.tween(0.3, k => dice.forEach(d => d.mesh.scale.setScalar(Math.max(0.01, k))));
            dice.forEach(d => d.mesh.scale.setScalar(1));
            this.rolling = false;
            return;
        }
        const { trajectories: paths, hits } = simulateThrow(dice.length, this.tray(), DIE / 2);
        // Schedule the clatter now, on the audio clock, at the moments the physics recorded.
        this.sound?.play('dice-throw');
        for (const hit of hits) {
            this.sound?.play('dice-hit', {
                delay: hit.time * animator.timeScale,
                volume: 0.25 + 0.75 * hit.strength,
                rate: 0.85 + Math.random() * 0.35,
            });
        }
        const remaps = dice.map((die, i) => faceRemap(NORMALS[die.topSlot], paths[i].upAxis));
        const frames = Math.max(...paths.map(p => p.positions.length));
        const q = new THREE.Quaternion();
        const apply = (f: number) => {
            dice.forEach((die, i) => {
                const p = paths[i];
                const n = p.positions.length - 1;
                const at = Math.min(n, f);
                const a = Math.floor(at);
                const b = Math.min(n, a + 1);
                const u = at - a;
                die.mesh.position.lerpVectors(p.positions[a], p.positions[b], u);
                q.slerpQuaternions(p.quaternions[a], p.quaternions[b], u);
                die.mesh.quaternion.copy(q).multiply(remaps[i]);
                // The rolled face kindles as the die comes to rest.
                const landing = n - SETTLE_FRAMES - 4;
                const reveal = THREE.MathUtils.clamp((f - landing) / 14, 0, 1);
                if (reveal > 0 && die.reveal === 0) die.flash = 0.55;
                die.reveal = reveal;
            });
        };
        dice.forEach(d => {
            d.animating = true;
            d.reveal = 0;
        });
        apply(0);
        const done = await animator.tween(frames / 60, (_k, t) => apply(t * (frames - 1)), ease.linear);
        this.rolling = false;
        if (!done) return;
        apply(frames);
        dice.forEach((die, i) => {
            die.home.copy(die.mesh.position);
            die.homeQ.copy(die.mesh.quaternion);
            die.animating = false;
            die.reveal = 1;
            // A beat after they settle, they rise into the offering one by one.
            die.offerWait = 0.35 + i * 0.14;
        });
    }

    /**
     * The picked die is plucked from the tray, arcs to its owner's rack while
     * turning its face upright, and seats in its socket with a small settle.
     */
    async pick(dieId: number, side: PlayerSide, animator: Animator, reducedMotion = false): Promise<void> {
        const die = this.dice.get(dieId);
        if (!die) return;
        die.slot = this.freeSlot(side, die);
        die.place = 'rack';
        die.owner = side;
        const fromP = die.mesh.position.clone();
        const fromQ = die.mesh.quaternion.clone();
        const toP = rackSlot(this.layout, side, die.slot);
        const toQ = this.faceQ[die.topSlot].clone();
        die.home.copy(toP);
        die.homeQ.copy(toQ);
        const spin = new THREE.Quaternion();
        die.animating = true;
        die.reveal = 1;
        const done = await animator.tween(0.62, (k, t) => {
            die.mesh.position.lerpVectors(fromP, toP, k);
            if (!reducedMotion) die.mesh.position.y += Math.sin(t * Math.PI) * 1.5;
            spin.setFromAxisAngle(UP, reducedMotion ? 0 : (1 - k) * Math.PI * 2);
            die.mesh.quaternion.slerpQuaternions(fromQ, toQ, k).premultiply(spin);
        }, ease.inOutCubic);
        if (!done) return;
        die.mesh.position.copy(toP);
        die.mesh.quaternion.copy(toQ);
        die.floorY = RACK_TOP;
        die.animating = false;
        die.flash = 0.7;
        die.squash = reducedMotion ? 0 : 1;
    }

    /**
     * A die spent on a move goes to what it is spent on: it leaves its socket
     * (or wherever a drag let it go) for `to`, turning as it flies and
     * gathering its light, then shrinks into that light and is gone, absorbed
     * by the piece (or the Force). A ghost of it fades in where it sat.
     * Resolves true when it arrives; the caller plays what the move does.
     */
    async spend(dieId: number, to: THREE.Vector3, animator: Animator, reducedMotion: boolean, seconds = 0.5): Promise<boolean> {
        const die = this.dice.get(dieId);
        if (!die || die.used) return true;
        die.used = true;
        die.flying = true;
        die.animating = true;
        die.returning = false;
        if (this.drag?.id === dieId) this.drag = null;
        const from = die.mesh.position.clone();
        const fromQ = die.mesh.quaternion.clone();
        const spin = new THREE.Quaternion();
        const axis = new THREE.Vector3(0.35, 1, 0.2).normalize();
        const arc = reducedMotion ? 0 : Math.min(1.4, 0.3 + from.distanceTo(to) * 0.12);
        const done = await animator.tween(
            reducedMotion ? Math.min(seconds, 0.3) : seconds,
            (k, t) => {
                die.mesh.position.lerpVectors(from, to, k);
                die.mesh.position.y += Math.sin(t * Math.PI) * arc;
                spin.setFromAxisAngle(axis, reducedMotion ? 0 : k * Math.PI * 1.5);
                die.mesh.quaternion.copy(fromQ).premultiply(spin);
                // The last stretch: it shrinks into its own light.
                const absorb = THREE.MathUtils.smoothstep(t, 0.6, 1);
                die.mesh.scale.setScalar(Math.max(0.02, 1 - 0.95 * absorb));
                die.flash = 0.4 + 1.8 * absorb;
            },
            ease.inOutCubic
        );
        die.flying = false;
        if (!done) return false;
        die.gone = true;
        die.mesh.visible = false;
        die.mesh.scale.setScalar(1);
        die.flash = 0;
        return true;
    }

    /**
     * The end of a cycle: what is left in the racks, the ghosts of the spent
     * dice (and any die still held), is drawn down into the sockets, turning
     * as it goes, and each rack flares as it takes them in. The racks are
     * then empty for the next pick.
     */
    async gather(animator: Animator, reducedMotion: boolean): Promise<void> {
        const dice = [...this.dice.values()];
        if (!dice.length) return;
        for (const side of SIDES) if (dice.some(d => d.owner === side)) this.flareRack(side, 1.3);
        const start = dice.map(d => ({ y: d.mesh.position.y, ghost: d.ghostLevel, q: d.mesh.quaternion.clone() }));
        dice.forEach(d => (d.animating = true));
        this.gathering = true;
        const turn = new THREE.Quaternion();
        const done = await animator.tween(
            reducedMotion ? 0.25 : 0.55,
            (_k, t) => {
                const pull = ease.inCubic(t);
                const swell = Math.sin(t * Math.PI);
                turn.setFromAxisAngle(UP, reducedMotion ? 0 : pull * Math.PI);
                dice.forEach((d, i) => {
                    const sink = DIE * 0.9 * pull;
                    const shrink = Math.max(0.02, 1 - pull);
                    if (d.mesh.visible) {
                        d.mesh.position.y = start[i].y - sink;
                        d.mesh.scale.setScalar(shrink);
                        d.mesh.quaternion.copy(start[i].q).premultiply(turn);
                        d.flash = 0.8 * swell;
                    }
                    // A ghost brightens as it is drawn in, then is gone.
                    d.ghost.position.copy(d.home).setY(d.home.y - sink);
                    d.ghost.scale.setScalar(shrink);
                    d.ghost.quaternion.copy(d.homeQ).premultiply(turn);
                    d.ghostLevel = start[i].ghost * (1 + 1.2 * swell) * (1 - pull * pull);
                    d.placeMark();
                });
            },
            ease.linear
        );
        this.gathering = false;
        if (done) this.clear();
    }

    /** Shows on a spent die's ghost what it did (a Grow, a Hack, a Nuke), as it is spent. */
    markSpent(dieId: number, as: SpentAs): void {
        this.dice.get(dieId)?.markSpent(this.kit, as);
    }

    /** The dice a pointer can find (a spent die is gone; its ghost can't be picked). */
    pickables(): THREE.Object3D[] {
        return this.list.filter(d => !d.gone).map(d => d.mesh);
    }

    setInteraction(clickable: Set<number>, lit: ReadonlySet<number>, hovered: number | null): void {
        this.clickable = clickable;
        this.lit = lit;
        this.hovered = hovered;
    }

    /**
     * In the pick, the pool die in focus (pointed at, picked or dragged) and
     * the side picking it: that side's rack becomes the bright guide, with
     * a ghost of the die waiting in the socket it would take. Null clears it.
     */
    setPickGuide(guide: { side: PlayerSide; dieId: number } | null): void {
        if (guide?.side === this.guide?.side && guide?.dieId === this.guide?.dieId) return;
        this.guide = guide;
        const die = guide && this.dice.get(guide.dieId);
        if (!guide || !die) return;
        if (!this.guideGhost) {
            this.guideGhost = new THREE.Mesh(this.kit.geometry, this.kit.ghostMaterial('#ffffff'));
            this.guideGhost.renderOrder = 4;
            this.group.add(this.guideGhost);
        }
        this.guideGhost.material.uniforms['uTint'].value.set(FACE_GLOW[die.face]);
        this.guideAt.copy(rackSlot(this.layout, guide.side, this.freeSlot(guide.side)));
        this.guideGhost.quaternion.copy(this.faceQ[die.topSlot]);
    }

    /** Lights the rack of the player whose decision it is (null: nobody). */
    setActiveSide(side: PlayerSide | null): void {
        this.activeSide = side;
    }

    /**
     * While a pool die is dragged in the pick, lights `side`'s rack, where
     * the die will go: its inlay and pool, and the outline of each empty
     * socket, brighter while the die is held over the rack (`hot`). Null
     * when the drag ends.
     */
    setDropZone(side: PlayerSide | null, hot = false): void {
        this.dropSide = side;
        this.dropHot = hot;
    }

    /** A brief surge of light round a side's rack (the Force reaching it). */
    flareRack(side: PlayerSide, amount = 1.6): void {
        this.rackFlare[side] = Math.max(this.rackFlare[side], amount);
    }

    /** The camera's position, each frame: the dice on offer turn their faces toward it. */
    viewFrom(position: THREE.Vector3): void {
        this.viewPos.copy(position);
    }

    /** Holds a die at `point` while it is dragged; null lets it go, and it eases back to where it rests. */
    setDrag(dieId: number | null, point?: THREE.Vector3): void {
        if (dieId === null || !point) this.drag = null;
        else if (this.drag?.id === dieId) this.drag.point.copy(point);
        else this.drag = { id: dieId, point: point.clone() };
    }

    /**
     * A die's offering pose in the tray: raised at its slot, bobbing, its
     * rolled face tipped toward the camera. Sets `slotAt` and `offerQ`.
     */
    private offerPose(die: DieMesh, reducedMotion: boolean): void {
        this.slotAt.copy(die.offerAt);
        if (!reducedMotion) this.slotAt.y += Math.sin(this.time * 1.5 + die.id * 1.9) * 0.035;
        this.camDir.copy(this.viewPos).sub(this.slotAt).normalize();
        this.tiltN.copy(UP).lerp(this.camDir, OFFER_TILT).normalize();
        this.tiltQ.setFromUnitVectors(UP, this.tiltN);
        this.offerQ.copy(this.faceQ[die.topSlot]).premultiply(this.tiltQ);
    }

    tick(dt: number, reducedMotion: boolean): void {
        this.time += dt;
        const breathe = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 2.4);
        for (const side of SIDES) {
            const goal = this.activeSide === side ? 1 : 0;
            this.turnGlow[side] += (goal - this.turnGlow[side]) * Math.min(1, dt * 5);
            this.rackFlare[side] = Math.max(0, this.rackFlare[side] - dt * 1.4);
            // The rack a picked die would go to lights up: the guide in the pick.
            const guided = this.dropSide === side || this.guide?.side === side;
            this.dropGlow[side] += ((guided ? 1 : 0) - this.dropGlow[side]) * Math.min(1, dt * 8);
            const drop = this.dropGlow[side];
            const glow = this.turnGlow[side] + this.rackFlare[side] + drop * (this.dropHot ? 1.8 : 1.2);
            // The empty sockets wave while a picked die could go there, and hold bright with it over the rack.
            const wave = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 6);
            for (const slot of [0, 1]) {
                const taken = this.list.some(d => d.place === 'rack' && d.owner === side && d.slot === slot);
                this.socketMarks[side][slot].opacity = taken ? 0 : drop * (this.dropHot ? 1 : 0.55 + 0.45 * wave);
            }
            this.rackInlay[side].emissiveIntensity = glow * (side === 'dark' ? 1.5 : 1.1) * (0.85 + 0.15 * breathe);
            this.rackPool[side].opacity = glow * (side === 'dark' ? 0.2 : 0.14) * (0.8 + 0.2 * breathe);
        }

        // The tray folds its walls down and goes dark while it is empty.
        const want = this.rolling || this.trayCount > 0 ? 1 : 0;
        this.presence += (want - this.presence) * Math.min(1, dt * (want ? 6 : 2.5));
        if (reducedMotion && Math.abs(want - this.presence) < 0.02) this.presence = want;
        const p = this.presence;
        this.trayWalls.scale.y = 0.18 + 0.82 * p;

        // The offering: once the throw settles, the dice in the tray rise and
        // turn their faces toward the player, spaced evenly in the order they
        // lie; as dice are picked the rest close up.
        const offered = this.rolling ? [] : this.list.filter(d => d.place === 'tray' && !d.animating);
        if (offered.length) {
            const { center, halfX, halfZ } = this.layout.tray;
            const alongX = halfX > halfZ;
            offered.sort((a, b) => (alongX ? a.offerAt.x - b.offerAt.x || a.home.x - b.home.x : a.offerAt.z - b.offerAt.z || a.home.z - b.home.z));
            offered.forEach((die, i) => {
                const spread = ((i + 0.5) / offered.length - 0.5) * 2 * ((alongX ? halfX : halfZ) - 0.6);
                this.slotAt.set(center.x + (alongX ? spread : 0), TRAY_FLOOR + DIE / 2 + OFFER_LIFT, center.z + (alongX ? 0 : spread));
                if (die.offer < 0.001) die.offerAt.copy(this.slotAt);
                else die.offerAt.lerp(this.slotAt, Math.min(1, dt * 4));
            });
        }
        // The tray's inlay and floor glow brighter while dice are on offer.
        let offerGlow = 0;
        for (const die of offered) offerGlow = Math.max(offerGlow, die.offer);
        const kindle = 1 + offerGlow * (0.45 + 0.15 * breathe);
        this.trayInlay.emissiveIntensity = 0.9 * p * kindle;
        if (this.floor) this.floor.material.emissiveIntensity = 0.32 * p * kindle;

        for (const die of this.list) {
            // A die that leaves the tray drops its offering pose at once (its flight starts from where it was).
            if (die.place !== 'tray') die.offer = 0;
            else if (offered.includes(die)) {
                if (die.offerWait > 0) die.offerWait -= dt;
                else die.offer += (1 - die.offer) * Math.min(1, dt * (reducedMotion ? 20 : 2.6));
            }
            // Its ghost: faded in once it is spent, sitting in its socket.
            if (!this.gathering) {
                die.ghostLevel += ((die.used ? 1 : 0) - die.ghostLevel) * Math.min(1, dt * 4);
                die.ghost.position.copy(die.home);
                die.ghost.quaternion.copy(die.homeQ);
                die.ghost.scale.setScalar(1);
            }
            die.ghost.material.uniforms['uOpacity'].value = die.ghostLevel;
            die.ghost.visible = die.ghostLevel > 0.01;
            die.placeMark();

            const selected = this.lit.has(die.id);
            const clickable = this.clickable.has(die.id);
            const hovered = clickable && this.hovered === die.id;
            const bob = selected && !reducedMotion ? Math.sin(this.time * 2.2) * 0.025 : 0;
            const lift = (selected ? 0.3 + bob : hovered ? 0.13 : 0) - (die.used ? 0.2 : 0);
            die.lift += (lift - die.lift) * Math.min(1, dt * 10);

            // Chosen: the light swells and ebbs, and spreads to every face.
            die.chosen += ((selected && !die.used ? 1 : 0) - die.chosen) * Math.min(1, dt * 5);
            const glow = reducedMotion ? 1 : 1 + 0.22 * Math.sin(this.time * 3.1 + die.id);
            // A die in flight keeps its light.
            const spent = die.used && !die.flying;
            const top = spent
                ? LEVEL.used
                : die.flying
                  ? LEVEL.selected
                  : selected
                  ? LEVEL.selected * glow
                  : hovered
                    ? LEVEL.hovered
                    : clickable
                      ? LEVEL.clickable + 0.12 * (breathe - 0.5)
                      : LEVEL.top;
            const sideLevel = spent ? LEVEL.usedSide : die.flying ? LEVEL.side + 0.32 : LEVEL.side + 0.32 * die.chosen * glow;
            const k = Math.min(1, dt * 9);
            die.topLevel += (LEVEL.tumbling + (top - LEVEL.tumbling) * die.reveal - die.topLevel) * k;
            die.sideLevel += (LEVEL.tumbling + (sideLevel - LEVEL.tumbling) * die.reveal - die.sideLevel) * k;
            die.flash = Math.max(0, die.flash - dt * 2);
            die.applyLight();

            const pool = die.used ? 0 : selected ? POOL.selected * glow : hovered ? POOL.hovered : clickable ? POOL.clickable * (0.75 + 0.5 * breathe) : 0;
            die.poolLevel += (pool + die.flash * 0.4 - die.poolLevel) * k;

            die.squash = Math.max(0, die.squash - dt * 6);
            if (!die.animating) {
                const s = Math.sin(die.squash * Math.PI) * die.squash;
                die.mesh.scale.set(1 + 0.04 * s, 1 - 0.07 * s, 1 + 0.04 * s);
                // Where it rests: its home, eased toward its place in the offering, bobbing gently there.
                this.restAt.copy(die.home);
                this.restQ.copy(die.homeQ);
                if (die.offer > 0.001) {
                    this.offerPose(die, reducedMotion);
                    this.restAt.lerp(this.slotAt, die.offer);
                    this.restQ.slerp(this.offerQ, die.offer);
                }
                const dragged = this.drag?.id === die.id;
                if (dragged) {
                    // In hand: it follows the pointer, held above the table.
                    die.mesh.position.lerp(this.drag!.point, Math.min(1, dt * 24));
                    die.returning = true;
                } else {
                    // x and z ease (back from a drag, or closing up the offering); y rides the lift.
                    const follow = Math.min(1, dt * 12);
                    die.mesh.position.x += (this.restAt.x - die.mesh.position.x) * follow;
                    die.mesh.position.z += (this.restAt.z - die.mesh.position.z) * follow;
                    const y = this.restAt.y + die.lift - (0.07 * s * DIE) / 2;
                    die.mesh.position.y = die.returning ? die.mesh.position.y + (y - die.mesh.position.y) * follow : y;
                    if (die.returning && die.mesh.position.distanceTo(this.restAt) < 0.02 + die.lift) die.returning = false;
                }
                // Chosen: it turns slowly on its top face and sways; let go, it settles back square.
                if (selected && !reducedMotion) die.turn += dt * 0.8;
                else {
                    const rest = Math.round(die.turn / (Math.PI * 2)) * Math.PI * 2;
                    die.turn += (rest - die.turn) * Math.min(1, dt * 3);
                    if (Math.abs(rest - die.turn) < 1e-3) die.turn = 0;
                }
                const sway = reducedMotion ? 0 : die.chosen;
                this.swayE.set(
                    0.11 * sway * Math.sin(this.time * 1.6 + die.id * 1.3),
                    die.turn,
                    0.08 * sway * Math.cos(this.time * 1.25 + die.id * 2.1)
                );
                die.mesh.quaternion.copy(this.restQ).premultiply(this.swayQ.setFromEuler(this.swayE));
            }

            // Decals on the surface it rests on, fading as it rises.
            const height = Math.max(0, die.mesh.position.y - DIE / 2 - die.floorY);
            const near = Math.max(0, 1 - height / 0.9);
            const x = die.mesh.position.x;
            const z = die.mesh.position.z;
            die.shade.position.set(x, die.floorY + 0.002, z);
            die.shade.scale.setScalar(DIE * (1.25 + 0.5 * (1 - near)));
            die.shade.visible = near > 0.02 && die.mesh.visible;
            die.pool.position.set(x, die.floorY + 0.003, z);
            die.pool.material.opacity = die.poolLevel * (0.4 + 0.6 * near);
            die.pool.visible = die.pool.material.opacity > 0.003 && die.mesh.visible;
        }

        // The pick guide's ghost in its socket, breathing.
        const g = this.guideGhost;
        if (g) {
            const want = this.guide && this.dice.get(this.guide.dieId)?.place === 'tray' ? 1 : 0;
            this.guideLevel += (want - this.guideLevel) * Math.min(1, dt * (want ? 6 : 10));
            const beat = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 4);
            g.material.uniforms['uOpacity'].value = this.guideLevel * (0.55 + 0.45 * beat) * (this.dropHot ? 1.4 : 1);
            g.position.copy(this.guideAt);
            if (!reducedMotion) g.position.y += 0.05 + 0.04 * beat;
            g.visible = this.guideLevel > 0.01;
        }

        // A slowly turning sigil under each lit die. A sigil stays with its die
        // while it is lit and fades where it was once it is let go; a newly lit
        // die takes the faintest free sigil.
        const isLit = (die: DieMesh | null) => !!die && this.lit.has(die.id) && this.dice.get(die.id) === die;
        for (const die of this.list) {
            if (!this.lit.has(die.id) || this.sigils.some(sg => sg.for === die)) continue;
            const free = this.sigils.filter(sg => !isLit(sg.for)).sort((a, b) => a.mesh.material.opacity - b.mesh.material.opacity)[0];
            if (free) free.for = die;
        }
        // The Horizon: its line burns in the next lead's color (gold while the Force has yet to decide), and dims to an
        // ember in the last cycle, with no dice to show; the dice waiting on it glow softly, each at its own pace.
        this.horizonGroup.visible = this.horizonOn;
        if (this.horizonOn) {
            this.horizonFlare = Math.max(0, this.horizonFlare - dt * 1.3);
            const lit = this.horizonDice.length ? 1 : 0.12;
            const paint = LIGHT_TABLE();
            this.horizonColor.set(this.horizonLead ? (paint ? HORIZON_PAINT : RUNE_GLOW)[this.horizonLead] : paint ? '#9c8450' : '#ffcf7a');
            this.horizonLine.color.copy(this.horizonColor).multiplyScalar(paint ? 1 : 1.5);
            this.horizonLine.opacity = Math.min(1, lit * (0.6 + 0.2 * breathe) + this.horizonFlare * 0.5);
            this.horizonGlow.color.copy(this.horizonColor);
            this.horizonGlow.opacity = lit * (0.1 + 0.04 * breathe) + this.horizonFlare * 0.16;
            this.horizonDice.forEach((die, i) => {
                die.flash = Math.max(0, die.flash - dt * 1.8);
                die.reveal = 1;
                die.topLevel = 0.4 + (reducedMotion ? 0 : 0.07 * Math.sin(this.time * 1.7 + i * 1.3));
                die.sideLevel = 0.05;
                die.applyLight();
            });
        }

        this.sigils.forEach(sigil => {
            const on = isLit(sigil.for);
            const mat = sigil.mesh.material;
            mat.opacity += ((on ? 0.55 : 0) - mat.opacity) * Math.min(1, dt * 8);
            const s = sigil.for;
            sigil.mesh.visible = !!s && mat.opacity > 0.01;
            if (s) {
                sigil.mesh.position.set(s.mesh.position.x, s.floorY + 0.004, s.mesh.position.z);
                if (!reducedMotion) sigil.mesh.rotation.y += dt * 0.35;
            }
        });
    }

    dispose(): void {
        this.clear();
        this.clearHorizon();
        this.horizonLabel.map?.dispose();
        for (const m of [this.horizonLine, this.horizonLabel, this.horizonGlow]) m.dispose();
        this.kit.dispose();
        this.guideGhost?.material.dispose();
        for (const m of [this.obsidian, this.gunmetal, this.brass, this.trayInlay, this.rackInlay.light, this.rackInlay.dark, this.rackPool.light, this.rackPool.dark, ...this.socketMarks.light, ...this.socketMarks.dark]) m.dispose();
        if (this.floor) {
            this.floor.material.dispose();
            disposeMaps(this.floor.maps);
        }
        for (const { mesh } of this.sigils) {
            mesh.material.map?.dispose();
            mesh.material.dispose();
        }
    }
}
