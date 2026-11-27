import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Meridian, Position } from 'axis-models';
import { baseStoneMaterial, diamondShape, floorMaterial, goldMaterial, roundedShape, slab, solid, stoneMaterial } from './board-kit';
import { basaltMaps, glyphMask } from './board-textures';
import { setTileMaps, tileMaterial, TileUniforms, tileUniforms } from './board-tiles';
import { CELL, cellX, cellZ, SLAB_HALF, TILE_TOP } from './layout';
import { ACTION_COLOR } from './mark-colors';
import { cellLoops, rectLoop, ribbonGeometry, ribbonMaterial, RibbonUniforms } from './territory-outline';
import { prepareTerritories, territoryMaps, whenTerritory } from './territory-textures';
import { cruxTopTexture, faceColor, PALETTE } from './textures';
import { Animator, ease } from './tween';

/**
 * How a square is highlighted for the current selection. v1.x and v2.0 use
 * `target`, `aim` and `override-source` in the selection's color. v3.5+ names
 * what the square would do, in the engine's words: Cast (`inscribe`, or
 * `resonate` for a Gem) on an empty square; Charge (`activate`), Evolve
 * (`forge`), Burst (`detonate`) or Strike (`strike`, `shatter`, `crack`) a
 * piece; Warp (`transmute`) your Atom; Build (`build`) an Atom on an empty square.
 */
export type CellMark =
    | 'target'
    | 'override-source'
    | 'aim'
    | 'inscribe'
    | 'resonate'
    | 'activate'
    | 'detonate'
    | 'forge'
    | 'crack'
    | 'strike'
    | 'shatter'
    | 'transmute'
    | 'build';

/**
 * Each action's own color (`mark-colors.ts`), so a selection's targets read at
 * a glance. Casts are left out here: their squares take the selection's Cast
 * color (`setMarks`) and step back while a resonant square (a Gem) is on offer.
 */
export const MARK_COLOR: Partial<Record<CellMark, string>> = Object.fromEntries(
    Object.entries(ACTION_COLOR).filter(([kind]) => kind !== 'inscribe' && kind !== 'resonate' && kind !== 'push')
);

/** The frame's top; the tiles sit lower, in a well, with their tops at TILE_TOP. */
const FRAME_TOP = 0.42;
const FRAME_BASE = 0.14;
const WELL_FLOOR = 0.3;
/** Half the well's width: the tiles' 4×4 area plus a margin. */
const WELL_HALF = CELL * 2 + 0.04;
const TILE_GAP = 0.05;
const TILE_H = 0.1;
const OUTLINE_Y = TILE_TOP + 0.004;

/** Each territory's glow color, idle glow and motion (see board-tiles.ts). */
const LOOK: Record<Meridian.Element, { glow: string; base: number; flow: number }> = {
    fire: { glow: '#ff5a24', base: 0.4, flow: 0 },
    water: { glow: '#3d9dff', base: 0.22, flow: 1 },
    earth: { glow: '#57d98a', base: 0.3, flow: 2 },
    air: { glow: '#f2c45e', base: 0.32, flow: 3 },
};

type Ribbon = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial & { uniforms: RibbonUniforms }>;

/** One element's territory (regions) or its row and column (lines), and what is happening to it. */
interface Territory {
    element: Meridian.Element;
    glow: THREE.Color;
    /** 0–1, eased: armed or focused. */
    focus: number;
    /** Eased toward 0.45 while another territory has focus. */
    dim: number;
    /** Flare front: radius from `origin` and strength. */
    sweep: number;
    sweepAmp: number;
    /** 0–1 envelope of the current flare. */
    flare: number;
    origin: THREE.Vector2;
    /** How far the flare front must travel to cross every square of the territory. */
    reach: number;
    outline: Ribbon | null;
    /** Lines map: the row and column lines' eased brightness. */
    line: number;
}

interface CruxView {
    element: Meridian.Element;
    group: THREE.Group;
    crystal: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshStandardMaterial>;
    light: THREE.PointLight;
    phase: number;
    /** A ring around the pedestal in the holder's color; hidden while neutral. */
    halo: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
    /** One orbiting charge per dial step toward the holder. */
    orbs: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[];
    dial: number;
}

const HOLDER_COLOR = { light: '#ffe2b0', dark: PALETTE.dark } as const;
const MAX_ORBS = 4;

/**
 * The board: a beveled obsidian foundation with a gold-inlaid frame and lit
 * trim around a recessed well of 16 beveled stone tiles. On the regions map
 * each tile wears its territory's material and every connected territory has
 * one continuous lit outline; on the lines map the tiles are plain basalt with
 * the element lines inlaid along every row and column, and the four Crux
 * pedestals. Tiles are the raycast targets for squares.
 */
export class BoardView {
    readonly group = new THREE.Group();
    /** One per square, `userData.position` set; Crux squares included (never targets). */
    readonly tiles: THREE.Mesh[] = [];
    private readonly tileU: TileUniforms[] = [];
    private readonly tileMats: THREE.MeshStandardMaterial[] = [];
    /** The element of each square: its territory (regions) or null (lines). */
    private readonly tileElement: (Meridian.Element | null)[] = new Array(16).fill(null);
    private readonly time = { value: 0 };
    private readonly territories: Record<Meridian.Element, Territory>;
    private readonly dynamic = new THREE.Group();
    /** GPU resources owned by the current map's dressing, freed when it changes. */
    private disposables: { dispose(): void }[] = [];
    private mode: 'regions' | 'lines' = 'lines';
    private rowElement: (Meridian.Element | null)[] = [null, null, null, null];
    private colElement: (Meridian.Element | null)[] = [null, null, null, null];
    private cruxes: CruxView[] = [];
    private crystalGeo: THREE.OctahedronGeometry | null = null;

    private marks = new Map<number, CellMark>();
    private hovered: number | null = null;
    private armed: Meridian.Element | null = null;
    private focusRegion: Meridian.Element | null = null;
    private readonly markColor = new THREE.Color('#ffffff');
    /** Regions: target squares where the armed die resonates, drawn in its element's color. */
    private resonant: ReadonlySet<number> = new Set();
    private readonly resonantColor = new THREE.Color('#ffffff');
    private readonly white = new THREE.Color('#ffffff');
    private readonly kindColor = Object.fromEntries(Object.entries(MARK_COLOR).map(([k, c]) => [k, new THREE.Color(c)])) as Partial<Record<CellMark, THREE.Color>>;
    /** Each element's line color at brightness 1 (lines map). */
    private readonly lineBase = Object.fromEntries(Meridian.ELEMENTS.map(e => [e, new THREE.Color(PALETTE[e])])) as Record<Meridian.Element, THREE.Color>;

    constructor() {
        this.territories = Object.fromEntries(
            Meridian.ELEMENTS.map(element => [
                element,
                {
                    element,
                    glow: new THREE.Color(LOOK[element].glow),
                    focus: 0,
                    dim: 1,
                    sweep: 0,
                    sweepAmp: 0,
                    flare: 0,
                    origin: new THREE.Vector2(),
                    reach: 3,
                    outline: null,
                    line: 1,
                } satisfies Territory,
            ])
        ) as Record<Meridian.Element, Territory>;
        // The territories' textures bake in the background, ready well before most games start.
        prepareTerritories();
        this.buildFoundation();
        this.buildTiles();
        this.buildLabels();
        this.group.add(this.dynamic);
    }

    // ─── Construction ───────────────────────────────────────────────────────

    private buildFoundation(): void {
        const stone = stoneMaterial();
        const gold = goldMaterial();
        const b = 0.03;
        // A wider, rougher plinth under everything, with a gold belt where the frame sits on it.
        const plinth = solid(slab(roundedShape(0, 0, SLAB_HALF + 0.12 - b, SLAB_HALF + 0.12 - b, 0.3), 0, FRAME_BASE - 0.02, b), baseStoneMaterial());
        const belt = solid(
            slab(roundedShape(0, 0, SLAB_HALF + 0.03, SLAB_HALF + 0.03, 0.24, [{ cx: 0, cz: 0, halfX: SLAB_HALF - 0.1, halfZ: SLAB_HALF - 0.1, r: 0.2 }]), FRAME_BASE - 0.025, FRAME_BASE + 0.012, 0),
            gold
        );
        // The frame around the well.
        const frame = solid(
            slab(
                roundedShape(0, 0, SLAB_HALF - b, SLAB_HALF - b, 0.22, [{ cx: 0, cz: 0, halfX: WELL_HALF + b, halfZ: WELL_HALF + b, r: 0.1 }]),
                FRAME_BASE,
                FRAME_TOP,
                b
            ),
            stone
        );
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(WELL_HALF * 2 + 0.04, WELL_HALF * 2 + 0.04), floorMaterial());
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = WELL_FLOOR;
        floor.receiveShadow = true;

        // Gold inlay on the frame's top, with diamond fittings at the corners and the middle of each side.
        const inlayHalf = SLAB_HALF - 0.085;
        const inlay = solid(
            slab(roundedShape(0, 0, inlayHalf, inlayHalf, 0.16, [{ cx: 0, cz: 0, halfX: inlayHalf - 0.022, halfZ: inlayHalf - 0.022, r: 0.14 }]), FRAME_TOP - 0.004, FRAME_TOP + 0.003, 0),
            gold
        );
        const fittings: THREE.Shape[] = [];
        const mid = WELL_HALF + 0.2;
        for (const [x, z] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
        ]) {
            fittings.push(diamondShape(x * (mid + 0.02), z * (mid + 0.02), 0.07, 0.07));
        }
        fittings.push(diamondShape(0, -mid, 0.13, 0.07), diamondShape(0, mid, 0.2, 0.09), diamondShape(-mid, 0, 0.07, 0.13), diamondShape(mid, 0, 0.07, 0.13));
        const fitting = solid(slab(fittings, FRAME_TOP - 0.004, FRAME_TOP + 0.008, 0), gold);
        this.group.add(plinth, belt, frame, floor, inlay, fitting);

        // Lit trim: a fine warm line around the well's lip, and the near emblem's core.
        const trim = new THREE.Mesh(
            ribbonGeometry([rectLoop(0, 0, WELL_HALF, WELL_HALF)], { inset: -0.04, radius: 0.12, halfWidth: 0.035, y: FRAME_TOP + 0.002 }),
            ribbonMaterial('#ffc46e', 0.42, 0.26, 0.3)
        );
        trim.renderOrder = 3;
        const emblem = new THREE.Mesh(
            ribbonGeometry([[new THREE.Vector2(-0.11, mid), new THREE.Vector2(0, mid - 0.05), new THREE.Vector2(0.11, mid), new THREE.Vector2(0, mid + 0.05)]], {
                inset: 0.012,
                radius: 0,
                halfWidth: 0.02,
                y: FRAME_TOP + 0.01,
                segments: 1,
            }),
            ribbonMaterial('#ffd38a', 1.1, 0.4, 0.5)
        );
        emblem.renderOrder = 3;
        this.group.add(trim, emblem);
    }

    private buildTiles(): void {
        const geo = new RoundedBoxGeometry(CELL - TILE_GAP, TILE_H, CELL - TILE_GAP, 3, 0.035);
        const basalt = basaltMaps();
        for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 4; col++) {
                const u = tileUniforms(this.time, new THREE.Vector2(cellX(col), cellZ(row)));
                const mat = tileMaterial(u, basalt);
                const tile = new THREE.Mesh(geo, mat);
                tile.position.set(cellX(col), TILE_TOP - TILE_H / 2, cellZ(row));
                tile.castShadow = true;
                tile.receiveShadow = true;
                tile.userData = { position: { row, col } satisfies Position };
                this.tiles.push(tile);
                this.tileU.push(u);
                this.tileMats.push(mat);
                this.group.add(tile);
            }
        }
    }

    /**
     * Chess-style coordinates engraved in gold on the frame, one mesh over one
     * atlas: files A–D along both Dark's (far) and Light's (near) edges, ranks
     * 1–4 along both the left and right edges, rank 1 nearest Light. Names
     * come from `Meridian.coordName`, so they always match the HUD's.
     */
    private buildLabels(): void {
        const files = [0, 1, 2, 3].map(col => Meridian.coordName({ row: 0, col }).charAt(0));
        const ranks = [0, 1, 2, 3].map(row => Meridian.coordName({ row, col: 0 }).slice(1));
        const texts = [...files, ...ranks];
        const cellW = 128;
        const cellH = 112;
        const atlas = document.createElement('canvas');
        atlas.width = cellW * texts.length;
        atlas.height = cellH;
        const ctx = atlas.getContext('2d')!;
        ctx.font = '700 84px Orbitron, Oxanium, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#d9b46c';
        ctx.shadowColor = '#d9b46c';
        ctx.shadowBlur = 14;
        texts.forEach((t, i) => ctx.fillText(t, cellW * (i + 0.5), cellH / 2 + 4));
        const map = new THREE.CanvasTexture(atlas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;

        const at = WELL_HALF + 0.19;
        const w = 0.3;
        const h = (w * cellH) / cellW;
        const y = FRAME_TOP + 0.004;
        const positions: number[] = [];
        const uvs: number[] = [];
        const index: number[] = [];
        /** Glyph `i` of the atlas at (cx, cz), flat on the frame and reading upright from Light's side (the camera's). */
        const quad = (i: number, cx: number, cz: number) => {
            const u0 = i / texts.length;
            const u1 = (i + 1) / texts.length;
            const base = positions.length / 3;
            positions.push(cx - w / 2, y, cz + h / 2, cx + w / 2, y, cz + h / 2, cx + w / 2, y, cz - h / 2, cx - w / 2, y, cz - h / 2);
            uvs.push(u0, 0, u1, 0, u1, 1, u0, 1);
            index.push(base, base + 1, base + 2, base, base + 2, base + 3);
        };
        for (let col = 0; col < 4; col++) for (const cz of [-at, at]) quad(col, cellX(col), cz);
        for (let row = 0; row < 4; row++) for (const cx of [-at, at]) quad(4 + row, cx, cellZ(row));
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(index);
        geo.computeVertexNormals();
        const labels = new THREE.Mesh(
            geo,
            new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.85, 0.85, 0.85), transparent: true, depthWrite: false, opacity: 0.85 })
        );
        this.group.add(labels);
    }

    private clearDynamic(): void {
        for (const child of [...this.dynamic.children]) this.dynamic.remove(child);
        for (const d of this.disposables) d.dispose();
        this.disposables = [];
        this.cruxes = [];
        for (const t of Object.values(this.territories)) t.outline = null;
    }

    private addRibbon(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, intensity: number): Ribbon {
        const mesh = new THREE.Mesh(geometry, ribbonMaterial(color, intensity, 0.26, 0.16));
        mesh.renderOrder = 3;
        this.disposables.push(geometry, mesh.material);
        this.dynamic.add(mesh);
        return mesh;
    }

    // ─── Maps ───────────────────────────────────────────────────────────────

    /** Lines map: plain basalt tiles with the element lines inlaid, and the four Cruxes. */
    setCruxes(cruxes: Meridian.Crux[]): void {
        this.clearDynamic();
        this.mode = 'lines';
        this.rowElement = [null, null, null, null];
        this.colElement = [null, null, null, null];
        const rowCrux: (Meridian.Crux | null)[] = [null, null, null, null];
        const colCrux: (Meridian.Crux | null)[] = [null, null, null, null];
        for (const crux of cruxes) {
            this.rowElement[crux.position.row] = crux.element;
            this.colElement[crux.position.col] = crux.element;
            rowCrux[crux.position.row] = crux;
            colCrux[crux.position.col] = crux;
        }
        const basalt = basaltMaps();
        for (let k = 0; k < 16; k++) {
            const row = Math.floor(k / 4);
            const col = k % 4;
            this.tileElement[k] = null;
            setTileMaps(this.tileMats[k], basalt);
            const u = this.tileU[k];
            u.uMode.value = 1;
            u.uGlyphAmt.value = 0;
            u.uGlyph.value = null;
            const rc = rowCrux[row];
            const cc = colCrux[col];
            u.uLineOrigin.value.set(rc ? cellX(rc.position.col) : 0, cc ? cellZ(cc.position.row) : 0);
        }
        for (const crux of cruxes) {
            const t = this.territories[crux.element];
            t.origin.set(cellX(crux.position.col), cellZ(crux.position.row));
            t.reach = 5;
            const ring = rectLoop(cellX(crux.position.col), cellZ(crux.position.row), CELL / 2, CELL / 2);
            t.outline = this.addRibbon(ribbonGeometry([ring], { inset: 0.075, radius: 0.13, halfWidth: 0.05, y: OUTLINE_Y }), LOOK[crux.element].glow, 0.8);
            this.cruxes.push(this.buildCrux(crux));
        }
    }

    /**
     * Regions map: every tile takes its territory's material and glyph, and
     * each connected part of a territory gets one continuous lit outline. No
     * lines and no Cruxes.
     */
    setRegions(regions: Meridian.Element[][]): void {
        this.clearDynamic();
        this.mode = 'regions';
        for (let k = 0; k < 16; k++) {
            const element = regions[Math.floor(k / 4)]?.[k % 4] ?? 'fire';
            this.tileElement[k] = element;
            setTileMaps(this.tileMats[k], territoryMaps(element) ?? basaltMaps());
            const u = this.tileU[k];
            const look = LOOK[element];
            u.uMode.value = 0;
            u.uGlowColor.value.copy(this.territories[element].glow);
            u.uGlowBase.value = look.base;
            u.uFlow.value = look.flow;
            u.uGlyph.value = glyphMask(element);
            u.uGlyphAmt.value = 1;
        }
        for (const element of Meridian.ELEMENTS) {
            if (territoryMaps(element)) continue;
            // Not baked yet: show basalt for now and swap the territory in when it is ready.
            whenTerritory(element)
                .then(maps => {
                    if (this.mode !== 'regions') return;
                    for (let k = 0; k < 16; k++) if (this.tileElement[k] === element) setTileMaps(this.tileMats[k], maps);
                })
                .catch(() => undefined);
        }
        for (const element of Meridian.ELEMENTS) {
            const t = this.territories[element];
            const cells: [number, number][] = [];
            for (let k = 0; k < 16; k++) if (this.tileElement[k] === element) cells.push([Math.floor(k / 4), k % 4]);
            if (!cells.length) continue;
            t.origin.set(cells.reduce((s, [, c]) => s + cellX(c), 0) / cells.length, cells.reduce((s, [r]) => s + cellZ(r), 0) / cells.length);
            t.reach = Math.max(...cells.map(([r, c]) => Math.hypot(cellX(c) - t.origin.x, cellZ(r) - t.origin.y))) + CELL * 0.75;
            const loops = cellLoops((r, c) => regions[r]?.[c] === element);
            t.outline = this.addRibbon(ribbonGeometry(loops, { inset: 0.07, radius: 0.13, halfWidth: 0.05, y: OUTLINE_Y }), LOOK[element].glow, 0.9);
        }
    }

    private buildCrux(crux: Meridian.Crux): CruxView {
        const color = faceColor(crux.element);
        const group = new THREE.Group();
        group.position.set(cellX(crux.position.col), TILE_TOP, cellZ(crux.position.row));

        const hex = (r: number, path: THREE.Path) => {
            for (let i = 0; i <= 6; i++) {
                const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
                if (i === 0) path.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                else path.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            return path;
        };
        const pedestalGeo = slab(hex(0.43, new THREE.Shape()) as THREE.Shape, 0, 0.17, 0.025, 1);
        const pedestal = solid(pedestalGeo, stoneMaterial());
        const bandShape = hex(0.47, new THREE.Shape()) as THREE.Shape;
        bandShape.holes.push(hex(0.42, new THREE.Path()));
        const bandGeo = slab(bandShape, 0.03, 0.06, 0, 1);
        const band = solid(bandGeo, goldMaterial());
        const topGeo = new THREE.CircleGeometry(0.33, 40);
        const topMat = new THREE.MeshStandardMaterial({
            color: '#05070f',
            emissive: '#ffffff',
            emissiveMap: cruxTopTexture(crux.element),
            emissiveIntensity: 1.1,
            metalness: 0.3,
            roughness: 0.4,
        });
        const top = new THREE.Mesh(topGeo, topMat);
        top.rotation.x = -Math.PI / 2;
        top.position.y = 0.172;
        group.add(pedestal, band, top);

        this.crystalGeo ??= new THREE.OctahedronGeometry(0.27, 0);
        const crystalMat = new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 1.1,
            metalness: 0.1,
            roughness: 0.12,
            flatShading: true,
            transparent: true,
            opacity: 0.9,
        });
        const crystal = new THREE.Mesh(this.crystalGeo, crystalMat);
        crystal.scale.set(1, 1.75, 1);
        crystal.position.y = 0.8;
        crystal.castShadow = true;
        group.add(crystal);
        const coreMat = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.5) });
        const core = new THREE.Mesh(this.crystalGeo, coreMat);
        core.scale.setScalar(0.44);
        crystal.add(core);

        const light = new THREE.PointLight(color, 5, 3.4, 1.6);
        light.position.y = 0.7;
        group.add(light);

        const haloGeo = new THREE.TorusGeometry(0.5, 0.025, 8, 48);
        const haloMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 });
        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 0.19;
        group.add(halo);

        const orbGeo = new THREE.SphereGeometry(0.06, 12, 8);
        const orbs = Array.from({ length: MAX_ORBS }, () => {
            const material = new THREE.MeshBasicMaterial({ color: '#ffffff' });
            this.disposables.push(material);
            const orb = new THREE.Mesh(orbGeo, material);
            orb.visible = false;
            group.add(orb);
            return orb;
        });
        this.disposables.push(pedestalGeo, bandGeo, topGeo, topMat, topMat.emissiveMap!, crystalMat, coreMat, haloGeo, haloMat, orbGeo);
        this.dynamic.add(group);
        return { element: crux.element, group, crystal, light, phase: Math.random() * Math.PI * 2, halo, orbs, dial: 0 };
    }

    // ─── State from the world ───────────────────────────────────────────────

    /** Shows a Crux's dial: the holder's halo, plus one orbiting charge per step. */
    setDial(element: Meridian.Element, dial: number): void {
        const crux = this.cruxes.find(c => c.element === element);
        if (!crux) return;
        crux.dial = dial;
        const color = new THREE.Color(dial >= 0 ? HOLDER_COLOR.light : HOLDER_COLOR.dark).multiplyScalar(1.6);
        crux.halo.material.color.copy(color);
        crux.halo.material.opacity = dial === 0 ? 0 : 0.95;
        crux.orbs.forEach((orb, i) => {
            orb.visible = i < Math.abs(dial);
            orb.material.color.copy(color);
        });
    }

    /**
     * Highlights squares for the current selection. `hovered` gets a brighter
     * frame. `resonant` (regions map) are the targets where the armed die
     * resonates: they glow in `resonantColor` while the other targets dim.
     */
    setMarks(
        marks: Map<number, CellMark>,
        hovered: number | null,
        color: THREE.Color,
        resonant: ReadonlySet<number> = new Set(),
        resonantColor: THREE.ColorRepresentation = '#ffffff'
    ): void {
        this.marks = marks;
        this.hovered = hovered;
        this.markColor.copy(color);
        this.resonant = resonant;
        this.resonantColor.set(resonantColor);
    }

    /** The armed element (its die is selected): its territory or lines come alive and the others step back. */
    setArmed(element: Meridian.Element | null): void {
        this.armed = element;
    }

    /** A lane is hovered or picked: light its territory the same way, so the link between them reads. */
    setFocusRegion(element: Meridian.Element | null): void {
        this.focusRegion = element;
    }

    /** An element event (Rally, a claim, a Crux change): energy sweeps across its territory, or its lines and Crux surge. */
    async flare(element: Meridian.Element, animator: Animator): Promise<void> {
        const t = this.territories[element];
        await animator.tween(
            0.8,
            (_k, s) => {
                t.sweep = -0.4 + (t.reach + 0.8) * ease.outQuad(s);
                t.sweepAmp = Math.sin(Math.min(1, s * 1.15) * Math.PI) * (s < 0.15 ? 1 : 1 - (s - 0.15) * 0.4);
                t.flare = Math.sin(s * Math.PI);
            },
            ease.linear
        );
        t.sweepAmp = 0;
        t.flare = 0;
    }

    tick(dt: number, reducedMotion: boolean): void {
        if (!reducedMotion) this.time.value += dt;
        const ease6 = Math.min(1, dt * 6);
        const ease12 = Math.min(1, dt * 12);
        const regions = this.mode === 'regions';
        const focused = this.focusRegion ?? this.armed;

        for (const element of Meridian.ELEMENTS) {
            const t = this.territories[element];
            const isFocus = element === this.armed || element === this.focusRegion;
            t.focus += ((isFocus ? 1 : 0) - t.focus) * ease6;
            t.dim += ((focused && !isFocus ? 0.45 : 1) - t.dim) * ease6;
            const lineTarget = this.armed === null ? 1 : this.armed === element ? 2.4 : 0.3;
            t.line += (lineTarget + (this.focusRegion === element ? 1 : 0) - t.line) * ease6;
            if (t.outline) {
                const u = t.outline.material.uniforms;
                u.uTime.value = this.time.value;
                u.uIntensity.value = regions ? 0.28 + 0.32 * t.dim + 0.75 * t.focus + t.flare * 0.8 : 0.4 + 0.3 * t.line + t.flare;
                u.uEnergy.value = t.focus * 0.5 + t.flare * 2;
            }
        }

        const resonating = this.resonant.size > 0;
        for (let k = 0; k < 16; k++) {
            const u = this.tileU[k];
            const element = this.tileElement[k];
            if (regions && element) {
                const t = this.territories[element];
                u.uFocus.value = t.focus;
                u.uDim.value = t.dim;
                u.uSweep.value.set(t.sweep, t.sweepAmp, 0.75);
                u.uOrigin.value.copy(t.origin);
            } else {
                const rowEl = this.rowElement[Math.floor(k / 4)];
                const colEl = this.colElement[k % 4];
                const row = rowEl ? this.territories[rowEl] : null;
                const col = colEl ? this.territories[colEl] : null;
                if (row) u.uRowColor.value.copy(this.lineBase[row.element]).multiplyScalar(row.line + row.flare * 3);
                else u.uRowColor.value.setScalar(0);
                if (col) u.uColColor.value.copy(this.lineBase[col.element]).multiplyScalar(col.line + col.flare * 3);
                else u.uColColor.value.setScalar(0);
            }

            const mark = this.marks.get(k);
            const hovered = this.hovered === k;
            const resonant = !!mark && this.resonant.has(k);
            // A Rune or Crystal action (v3.5) keeps its own color and never steps back for resonant squares.
            const kind = mark ? this.kindColor[mark] : undefined;
            let markGoal = 0;
            let resGoal = 0;
            let hoverGoal = hovered ? 0.3 : 0;
            if (mark) {
                markGoal = resonant ? 0.9 : kind ? 0.85 : resonating ? 0.2 : 0.7;
                resGoal = resonant ? (hovered ? 0.8 : 0.3) : 0;
                hoverGoal = hovered ? 1 : 0;
            }
            u.uMark.value += (markGoal - u.uMark.value) * ease12;
            u.uRes.value += (resGoal - u.uRes.value) * ease12;
            u.uHover.value += (hoverGoal - u.uHover.value) * ease12;
            u.uMarkColor.value.copy(resonant ? this.resonantColor : kind ? kind : mark ? this.markColor : this.white);
        }

        for (const c of this.cruxes) {
            const t = this.territories[c.element];
            if (!reducedMotion) {
                c.crystal.rotation.y += dt * 0.7;
                c.crystal.position.y = 0.8 + Math.sin(this.time.value * 1.6 + c.phase) * 0.05;
            }
            const armed = this.armed === c.element || this.focusRegion === c.element ? 1 : 0;
            c.light.intensity = 4 + armed * 4 + t.flare * 14;
            c.crystal.material.emissiveIntensity = 0.7 + armed * 0.8 + t.flare * 2.5;
            const count = Math.abs(c.dial);
            const spin = reducedMotion ? 0 : this.time.value * 1.3 + c.phase;
            for (let i = 0; i < c.orbs.length; i++) {
                const orb = c.orbs[i];
                if (!orb.visible) continue;
                const angle = spin + (i / Math.max(1, count)) * Math.PI * 2;
                orb.position.set(Math.cos(angle) * 0.42, 0.45 + (reducedMotion ? 0 : Math.sin(spin * 2 + i) * 0.04), Math.sin(angle) * 0.42);
            }
        }
    }
}
