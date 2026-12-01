import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Axis, Position } from 'axis-models';
import { baseStoneMaterial, diamondShape, floorMaterial, goldMaterial, roundedShape, slab, solid, stoneMaterial } from './board-kit';
import { basaltMaps, glyphMask } from './board-textures';
import { setTileMaps, tileMaterial, TileUniforms, tileUniforms } from './board-tiles';
import { CELL, cellX, cellZ, SLAB_HALF, TILE_TOP } from './layout';
import { Mark, MARKS } from './mark-colors';
import { cellLoops, rectLoop, ribbonGeometry, ribbonMaterial, RibbonUniforms } from './territory-outline';
import { prepareTerritories, territoryMaps, whenTerritory } from './territory-textures';
import { Animator, ease } from './tween';
import { worldTheme } from './theme';

/**
 * How a square is highlighted for the current selection: by the mark of the
 * move it would make (`mark-colors.ts`). `target` is a plain highlight in the
 * selection's color, for a move without a mark.
 */
export type CellMark = 'target' | Exclude<Mark, 'pull'>;

/**
 * Each action's own color (`mark-colors.ts`), so a selection's targets read at
 * a glance. Seeds are left out here: their squares take the selection's Seed
 * color (`setMarks`).
 */
export const MARK_COLOR: Partial<Record<CellMark, string>> = Object.fromEntries(
    Object.entries(MARKS)
        .filter(([mark]) => !mark.startsWith('seed-') && mark !== 'pull')
        .map(([mark, look]) => [mark, look.color])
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
const LOOK: Record<Axis.Element, { glow: string; base: number; flow: number }> = {
    fire: { glow: '#ff5a24', base: 0.4, flow: 0 },
    water: { glow: '#3d9dff', base: 0.22, flow: 1 },
    earth: { glow: '#57d98a', base: 0.3, flow: 2 },
    air: { glow: '#f2c45e', base: 0.32, flow: 3 },
};

type Ribbon = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial & { uniforms: RibbonUniforms }>;

/** One element's territory, and what is happening to it. */
interface Territory {
    element: Axis.Element;
    glow: THREE.Color;
    /** 0–1, eased: armed. */
    focus: number;
    /** Eased toward 0.45 while another territory is armed. */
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
}

/**
 * The board: a beveled obsidian foundation with a gold-inlaid frame and lit
 * trim around a recessed well of 16 beveled stone tiles. Each tile wears its
 * territory's material (plain basalt before the first game, or until the
 * territory has baked) and every connected territory has one continuous lit
 * outline. Tiles are the raycast targets for squares.
 */
export class BoardView {
    readonly group = new THREE.Group();
    /** One per square, `userData.position` set. */
    readonly tiles: THREE.Mesh[] = [];
    private readonly tileU: TileUniforms[] = [];
    private readonly tileMats: THREE.MeshStandardMaterial[] = [];
    /** The element of each square (null before the first region map). */
    private readonly tileElement: (Axis.Element | null)[] = new Array(16).fill(null);
    private readonly time = { value: 0 };
    private readonly territories: Record<Axis.Element, Territory>;
    private readonly dynamic = new THREE.Group();
    /** GPU resources owned by the current map's dressing, freed when it changes. */
    private disposables: { dispose(): void }[] = [];

    private marks = new Map<number, CellMark>();
    private hovered: number | null = null;
    private armed: Axis.Element | null = null;
    /** The pick's faint hint (see `setHint`). */
    private hint = false;
    private readonly markColor = new THREE.Color('#ffffff');
    private readonly white = new THREE.Color('#ffffff');
    private readonly kindColor = Object.fromEntries(Object.entries(MARK_COLOR).map(([k, c]) => [k, new THREE.Color(c)])) as Partial<Record<CellMark, THREE.Color>>;

    constructor() {
        this.territories = Object.fromEntries(
            Axis.ELEMENTS.map(element => [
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
                } satisfies Territory,
            ])
        ) as Record<Axis.Element, Territory>;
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
            ribbonMaterial(worldTheme().table.lip, worldTheme().id === 'abyss' ? 0.55 : 0.42, 0.26, 0.3)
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
            ribbonMaterial(worldTheme().table.emblem, 1.1, 0.4, 0.5)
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
     * come from `Axis.coordName`, so they always match the HUD's.
     */
    private buildLabels(): void {
        const files = [0, 1, 2, 3].map(col => Axis.coordName({ row: 0, col }).charAt(0));
        const ranks = [0, 1, 2, 3].map(row => Axis.coordName({ row, col: 0 }).slice(1));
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
        ctx.fillStyle = worldTheme().table.labels;
        ctx.shadowColor = worldTheme().table.labels;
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

    /**
     * The region map: every tile takes its territory's material and glyph,
     * and each connected part of a territory gets one continuous lit outline.
     */
    setRegions(regions: Axis.Element[][]): void {
        this.clearDynamic();
        this.dynamic.visible = true;
        for (let k = 0; k < 16; k++) {
            const element = regions[Math.floor(k / 4)]?.[k % 4] ?? 'fire';
            this.tileElement[k] = element;
            setTileMaps(this.tileMats[k], territoryMaps(element) ?? basaltMaps());
            const u = this.tileU[k];
            const look = LOOK[element];
            u.uGlowColor.value.copy(this.territories[element].glow);
            u.uGlowBase.value = look.base * (worldTheme().table.tileGlow ?? 1);
            u.uFlow.value = look.flow;
            u.uGlyph.value = glyphMask(element);
            u.uGlyphAmt.value = 1;
        }
        for (const element of Axis.ELEMENTS) {
            if (territoryMaps(element)) continue;
            // Not baked yet: show basalt for now and swap the territory in when it is ready.
            whenTerritory(element)
                .then(maps => {
                    for (let k = 0; k < 16; k++) if (this.tileElement[k] === element) setTileMaps(this.tileMats[k], maps);
                })
                .catch(() => undefined);
        }
        for (const element of Axis.ELEMENTS) {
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

    /** Hides the territories' outlines until the next `setRegions` (while the ring's tiles turn). */
    hideOutlines(): void {
        this.dynamic.visible = false;
    }

    // ─── State from the world ───────────────────────────────────────────────

    /** Highlights squares for the current selection. `hovered` gets a brighter frame. */
    setMarks(marks: Map<number, CellMark>, hovered: number | null, color: THREE.Color): void {
        this.marks = marks;
        this.hovered = hovered;
        this.markColor.copy(color);
    }

    /**
     * In the pick the marks are only a hint (the die goes to its rack
     * first): the squares and the armed territory light faintly.
     */
    setHint(hint: boolean): void {
        this.hint = hint;
    }

    /** The armed element (its die is selected): its territory comes alive and the others step back. */
    setArmed(element: Axis.Element | null): void {
        this.armed = element;
    }

    /** An element event (a Warp on its square): energy sweeps across its territory. */
    async flare(element: Axis.Element, animator: Animator): Promise<void> {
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

        for (const element of Axis.ELEMENTS) {
            const t = this.territories[element];
            const isFocus = element === this.armed;
            t.focus += ((isFocus ? (this.hint ? 0.35 : 1) : 0) - t.focus) * ease6;
            t.dim += ((this.armed && !isFocus ? (this.hint ? 0.8 : 0.45) : 1) - t.dim) * ease6;
            if (t.outline) {
                const u = t.outline.material.uniforms;
                u.uTime.value = this.time.value;
                u.uIntensity.value = 0.28 + 0.32 * t.dim + 0.75 * t.focus + t.flare * 0.8;
                u.uEnergy.value = t.focus * 0.5 + t.flare * 2;
            }
        }

        for (let k = 0; k < 16; k++) {
            const u = this.tileU[k];
            const element = this.tileElement[k];
            if (element) {
                const t = this.territories[element];
                u.uFocus.value = t.focus;
                u.uDim.value = t.dim;
                u.uSweep.value.set(t.sweep, t.sweepAmp, 0.75);
                u.uOrigin.value.copy(t.origin);
            }

            const mark = this.marks.get(k);
            const hovered = this.hovered === k;
            // An action with its own color (Grow, Hack, Warp) keeps it; a Seed wears the selection's color.
            const kind = mark ? this.kindColor[mark] : undefined;
            let markGoal = 0;
            let hoverGoal = hovered ? 0.3 : 0;
            if (mark) {
                markGoal = kind ? 0.85 : 0.7;
                hoverGoal = hovered ? 1 : 0;
            }
            if (this.hint) {
                markGoal *= 0.3;
                hoverGoal *= 0.4;
            }
            u.uMark.value += (markGoal - u.uMark.value) * ease12;
            u.uHover.value += (hoverGoal - u.uHover.value) * ease12;
            u.uMarkColor.value.copy(kind ? kind : mark ? this.markColor : this.white);
        }
    }
}
