import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Meridian, Position } from 'axis-models';
import { CELL, cellX, cellZ, SLAB_HALF, SLAB_TOP, TILE_TOP } from './layout';
import { cruxTopTexture, faceColor, frameTexture, labelTexture, PALETTE } from './textures';
import { Animator, ease } from './tween';

/** How a square is highlighted for the current selection. */
export type CellMark = 'target' | 'override-source' | 'aim';

const LINE_VERT = /* glsl */ `
    varying float vAlong;
    uniform float uAxis;
    void main() {
        vAlong = uAxis < 0.5 ? position.x : position.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const LINE_FRAG = /* glsl */ `
    varying float vAlong;
    uniform vec3 uColor;
    uniform float uIntensity;
    uniform float uTime;
    uniform float uOrigin;
    void main() {
        float d = abs(vAlong - uOrigin);
        float wave = 0.5 + 0.5 * sin(d * 5.0 - uTime * 3.2);
        float b = uIntensity * (0.6 + 0.4 * wave * wave);
        gl_FragColor = vec4(uColor * b, 1.0);
    }
`;

interface LineView {
    mesh: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
    element: Meridian.Element;
    intensity: number;
    target: number;
}

interface CruxView {
    element: Meridian.Element;
    group: THREE.Group;
    crystal: THREE.Mesh;
    core: THREE.Mesh;
    light: THREE.PointLight;
    phase: number;
    flare: number;
    /** A ring around the pedestal in the holder's color; hidden while neutral. */
    halo: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
    /** One orbiting charge per dial step toward the holder. */
    orbs: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>[];
    dial: number;
}

/** A piece of a region's dressing (outline strip or glyph decal), brightened when its element is armed. */
interface RegionPart {
    element: Meridian.Element;
    material: THREE.MeshBasicMaterial;
    /** The material's color at intensity 1 (outlines) or its opacity at intensity 1 (decals). */
    base: THREE.Color | number;
    intensity: number;
    target: number;
}

const HOLDER_COLOR = { light: '#ffe2b0', dark: PALETTE.dark } as const;
const MAX_ORBS = 4;
const TILE_COLOR = new THREE.Color('#141d42');
/** How far a region's outline sits inside its squares' edges. */
const OUTLINE_INSET = 0.075;

/**
 * The 4×4 slab: tiles, the glowing element lines along every row and column,
 * the four Crux crystals and the A–D / 1–4 edge labels. Tiles are the raycast
 * targets for squares.
 */
export class BoardView {
    readonly group = new THREE.Group();
    /** One per square, `userData.position` set; Crux squares included (never targets). */
    readonly tiles: THREE.Mesh[] = [];
    private readonly tileMats: THREE.MeshStandardMaterial[] = [];
    private readonly frames: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
    private lines: LineView[] = [];
    private cruxes: CruxView[] = [];
    private regionParts: RegionPart[] = [];
    private readonly decalTextures = new Map<Meridian.Element, THREE.Texture>();
    private readonly dynamic = new THREE.Group();
    private marks = new Map<number, CellMark>();
    private hovered: number | null = null;
    private armed: Meridian.Element | null = null;
    private markColor = new THREE.Color('#ffffff');
    /** Regions: target squares where the armed die resonates, drawn in its element's color. */
    private resonant: ReadonlySet<number> = new Set();
    private readonly resonantColor = new THREE.Color('#ffffff');
    private readonly white = new THREE.Color('#ffffff');
    private time = 0;

    constructor() {
        this.buildSlab();
        this.group.add(this.dynamic);
    }

    private buildSlab(): void {
        const slab = new THREE.Mesh(
            new RoundedBoxGeometry(SLAB_HALF * 2, SLAB_TOP, SLAB_HALF * 2, 4, 0.12),
            new THREE.MeshStandardMaterial({ color: '#0c1230', metalness: 0.55, roughness: 0.42 })
        );
        slab.position.y = SLAB_TOP / 2;
        slab.receiveShadow = true;
        slab.castShadow = true;
        this.group.add(slab);

        // A thin rim of light around the top edge.
        const rimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#5b7cff').multiplyScalar(1.6) });
        const edge = SLAB_HALF - 0.08;
        for (const [w, d, x, z] of [
            [edge * 2, 0.03, 0, -edge],
            [edge * 2, 0.03, 0, edge],
            [0.03, edge * 2, -edge, 0],
            [0.03, edge * 2, edge, 0],
        ]) {
            const rim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), rimMat);
            rim.position.set(x, SLAB_TOP + 0.005, z);
            this.group.add(rim);
        }

        const tileGeo = new RoundedBoxGeometry(CELL - 0.1, 0.06, CELL - 0.1, 2, 0.03);
        const frameGeo = new THREE.PlaneGeometry(CELL - 0.02, CELL - 0.02);
        const frameTex = frameTexture();
        for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 4; col++) {
                const mat = new THREE.MeshStandardMaterial({
                    color: '#141d42',
                    metalness: 0.3,
                    roughness: 0.5,
                    emissive: '#ffffff',
                    emissiveIntensity: 0,
                });
                const tile = new THREE.Mesh(tileGeo, mat);
                tile.position.set(cellX(col), TILE_TOP - 0.03, cellZ(row));
                tile.receiveShadow = true;
                tile.userData = { position: { row, col } satisfies Position };
                this.tiles.push(tile);
                this.tileMats.push(mat);
                this.group.add(tile);

                const frame = new THREE.Mesh(
                    frameGeo,
                    new THREE.MeshBasicMaterial({
                        map: frameTex,
                        transparent: true,
                        opacity: 0,
                        depthWrite: false,
                        blending: THREE.AdditiveBlending,
                    })
                );
                frame.rotation.x = -Math.PI / 2;
                frame.position.set(cellX(col), TILE_TOP + 0.012, cellZ(row));
                frame.renderOrder = 2;
                this.frames.push(frame);
                this.group.add(frame);
            }
        }

        const letterMat = (text: string) => {
            const map = labelTexture(text, '#9fb0ff', 96);
            return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.8 });
        };
        for (let i = 0; i < 4; i++) {
            const letter = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42 / 1.15), letterMat('ABCD'[i]));
            letter.rotation.x = -Math.PI / 2;
            letter.position.set(cellX(i), SLAB_TOP + 0.004, -SLAB_HALF + 0.24);
            this.group.add(letter);
            const number = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42 / 1.15), letterMat(String(i + 1)));
            number.rotation.x = -Math.PI / 2;
            number.position.set(-SLAB_HALF + 0.24, SLAB_TOP + 0.004, cellZ(i));
            this.group.add(number);
        }
    }

    private clearDynamic(): void {
        for (const child of [...this.dynamic.children]) {
            this.dynamic.remove(child);
            child.traverse(o => {
                if (o instanceof THREE.Mesh) {
                    o.geometry.dispose();
                    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
                        // Region decals share one texture per element, kept for the next game.
                        if (!(m instanceof THREE.MeshBasicMaterial)) (m as THREE.MeshStandardMaterial).emissiveMap?.dispose();
                        m.dispose();
                    }
                }
            });
        }
        this.lines = [];
        this.cruxes = [];
        this.regionParts = [];
    }

    /** Rebuilds the lines and Cruxes for a game's layout (lines map). */
    setCruxes(cruxes: Meridian.Crux[]): void {
        this.clearDynamic();
        for (const mat of this.tileMats) mat.color.copy(TILE_COLOR);

        const length = CELL * 4;
        for (const crux of cruxes) {
            const { row, col } = crux.position;
            const color = faceColor(crux.element);
            const make = (axis: 0 | 1): LineView => {
                const geo = axis === 0 ? new THREE.BoxGeometry(length, 0.014, 0.075) : new THREE.BoxGeometry(0.075, 0.014, length);
                const mat = new THREE.ShaderMaterial({
                    vertexShader: LINE_VERT,
                    fragmentShader: LINE_FRAG,
                    uniforms: {
                        uColor: { value: color },
                        uIntensity: { value: 1 },
                        uTime: { value: 0 },
                        uAxis: { value: axis },
                        uOrigin: { value: axis === 0 ? cellX(col) : cellZ(row) },
                    },
                });
                const mesh = new THREE.Mesh(geo, mat);
                if (axis === 0) mesh.position.set(0, TILE_TOP + 0.007, cellZ(row));
                else mesh.position.set(cellX(col), TILE_TOP + 0.009, 0);
                this.dynamic.add(mesh);
                return { mesh, element: crux.element, intensity: 1, target: 1 };
            };
            this.lines.push(make(0), make(1));
            this.cruxes.push(this.buildCrux(crux));
        }
        this.refreshLines();
    }

    /**
     * Regions map: tints every square toward its element, outlines each region
     * just inside its edge in the element's color, and etches the element's
     * glyph faintly on each square. No lines and no Cruxes.
     */
    setRegions(regions: Meridian.Element[][]): void {
        this.clearDynamic();
        const at = (row: number, col: number) => regions[row]?.[col] ?? null;
        const decalGeo = new THREE.PlaneGeometry(0.62, 0.62);
        for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 4; col++) {
                const element = regions[row][col];
                const color = faceColor(element);
                this.tileMats[row * 4 + col].color.copy(TILE_COLOR).lerp(color, 0.2);

                let tex = this.decalTextures.get(element);
                if (!tex) {
                    tex = cruxTopTexture(element);
                    this.decalTextures.set(element, tex);
                }
                const decalMat = new THREE.MeshBasicMaterial({
                    map: tex,
                    transparent: true,
                    opacity: 0.22,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                });
                const decal = new THREE.Mesh(decalGeo, decalMat);
                decal.rotation.x = -Math.PI / 2;
                decal.position.set(cellX(col), TILE_TOP + 0.006, cellZ(row));
                this.dynamic.add(decal);
                this.regionParts.push({ element, material: decalMat, base: 0.22, intensity: 1, target: 1 });

                // An outline strip on each side that borders another region (or the board's edge).
                const border = {
                    top: at(row - 1, col) !== element,
                    bottom: at(row + 1, col) !== element,
                    left: at(row, col - 1) !== element,
                    right: at(row, col + 1) !== element,
                };
                const half = CELL / 2;
                const x0 = cellX(col) - half;
                const x1 = cellX(col) + half;
                const z0 = cellZ(row) - half;
                const z1 = cellZ(row) + half;
                const strip = (ax: number, az: number, bx: number, bz: number) => {
                    const material = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(0.9) });
                    const along = Math.abs(bx - ax) > Math.abs(bz - az);
                    const length = along ? Math.abs(bx - ax) : Math.abs(bz - az);
                    const mesh = new THREE.Mesh(
                        along ? new THREE.BoxGeometry(length, 0.012, 0.035) : new THREE.BoxGeometry(0.035, 0.012, length),
                        material
                    );
                    mesh.position.set((ax + bx) / 2, TILE_TOP + 0.008, (az + bz) / 2);
                    this.dynamic.add(mesh);
                    this.regionParts.push({ element, material, base: material.color.clone(), intensity: 1, target: 1 });
                };
                const i = OUTLINE_INSET;
                // Each strip stops at the inset where the side it meets also has an outline, so corners join cleanly.
                if (border.top) strip(x0 + (border.left ? i : 0), z0 + i, x1 - (border.right ? i : 0), z0 + i);
                if (border.bottom) strip(x0 + (border.left ? i : 0), z1 - i, x1 - (border.right ? i : 0), z1 - i);
                if (border.left) strip(x0 + i, z0 + (border.top ? i : 0), x0 + i, z1 - (border.bottom ? i : 0));
                if (border.right) strip(x1 - i, z0 + (border.top ? i : 0), x1 - i, z1 - (border.bottom ? i : 0));
            }
        }
        this.refreshLines();
    }

    private buildCrux(crux: Meridian.Crux): CruxView {
        const color = faceColor(crux.element);
        const group = new THREE.Group();
        group.position.set(cellX(crux.position.col), TILE_TOP, cellZ(crux.position.row));

        const side = new THREE.MeshStandardMaterial({ color: '#1a2147', metalness: 0.7, roughness: 0.3 });
        const top = new THREE.MeshStandardMaterial({
            color: '#05070f',
            emissive: '#ffffff',
            emissiveMap: cruxTopTexture(crux.element),
            emissiveIntensity: 1.3,
            metalness: 0.2,
            roughness: 0.6,
        });
        const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.53, 0.16, 6), [side, top, side]);
        pedestal.position.y = 0.08;
        pedestal.rotation.y = Math.PI / 6;
        pedestal.castShadow = true;
        pedestal.receiveShadow = true;
        group.add(pedestal);

        const crystal = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.27, 0),
            new THREE.MeshStandardMaterial({
                color,
                emissive: color,
                emissiveIntensity: 1.1,
                metalness: 0.1,
                roughness: 0.15,
                flatShading: true,
                transparent: true,
                opacity: 0.88,
            })
        );
        crystal.scale.set(1, 1.75, 1);
        crystal.position.y = 0.78;
        crystal.castShadow = true;
        group.add(crystal);

        const core = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.12, 0),
            new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.5) })
        );
        core.scale.set(1, 1.6, 1);
        crystal.add(core);

        const light = new THREE.PointLight(color, 5, 3.4, 1.6);
        light.position.y = 0.7;
        group.add(light);

        const halo = new THREE.Mesh(
            new THREE.TorusGeometry(0.52, 0.03, 8, 48),
            new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 })
        );
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 0.17;
        group.add(halo);

        const orbs = Array.from({ length: MAX_ORBS }, () => {
            const orb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
            orb.visible = false;
            group.add(orb);
            return orb;
        });

        this.dynamic.add(group);
        return {
            element: crux.element,
            group,
            crystal,
            core,
            light,
            phase: Math.random() * Math.PI * 2,
            flare: 0,
            halo,
            orbs,
            dial: 0,
        };
    }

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
        this.markColor = color;
        this.resonant = resonant;
        this.resonantColor.set(resonantColor);
    }

    /** Brightens the armed element's lines and dims the rest. */
    setArmed(element: Meridian.Element | null): void {
        this.armed = element;
        this.refreshLines();
    }

    private refreshLines(): void {
        for (const line of this.lines) {
            line.target = this.armed === null ? 1 : line.element === this.armed ? 2.6 : 0.3;
        }
        for (const part of this.regionParts) {
            part.target = this.armed === null ? 1 : part.element === this.armed ? 2.2 : 0.45;
        }
    }

    /** A Rally (or other element event) makes that element's lines and Crux, or its region, surge. */
    async flare(element: Meridian.Element, animator: Animator): Promise<void> {
        const lines = this.lines.filter(l => l.element === element);
        const parts = this.regionParts.filter(p => p.element === element);
        const crux = this.cruxes.find(c => c.element === element);
        const done = await animator.tween(0.55, (_k, t) => {
            const boost = Math.sin(t * Math.PI);
            for (const line of lines) line.intensity = line.target + 3 * boost;
            for (const part of parts) part.intensity = part.target + 2.5 * boost;
            if (crux) crux.flare = boost;
        }, ease.linear);
        if (!done) return;
        for (const line of lines) line.intensity = line.target;
        for (const part of parts) part.intensity = part.target;
        if (crux) crux.flare = 0;
    }

    tick(dt: number, reducedMotion: boolean): void {
        this.time += dt;
        for (const line of this.lines) {
            line.intensity += (line.target - line.intensity) * Math.min(1, dt * 6);
            line.mesh.material.uniforms['uIntensity'].value = line.intensity;
            line.mesh.material.uniforms['uTime'].value = reducedMotion ? 0 : this.time;
        }
        for (const c of this.cruxes) {
            if (!reducedMotion) {
                c.crystal.rotation.y += dt * 0.7;
                c.crystal.position.y = 0.78 + Math.sin(this.time * 1.6 + c.phase) * 0.05;
            }
            const armed = this.armed === c.element ? 1 : 0;
            c.light.intensity = 4 + armed * 4 + c.flare * 14;
            (c.crystal.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.7 + armed * 0.8 + c.flare * 2.5;
            const count = Math.abs(c.dial);
            const spin = reducedMotion ? 0 : this.time * 1.3 + c.phase;
            c.orbs.forEach((orb, i) => {
                if (!orb.visible) return;
                const angle = spin + (i / Math.max(1, count)) * Math.PI * 2;
                orb.position.set(Math.cos(angle) * 0.42, 0.42 + (reducedMotion ? 0 : Math.sin(spin * 2 + i) * 0.04), Math.sin(angle) * 0.42);
            });
        }
        for (const part of this.regionParts) {
            part.intensity += (part.target - part.intensity) * Math.min(1, dt * 6);
            if (typeof part.base === 'number') part.material.opacity = Math.min(1, part.base * part.intensity);
            else part.material.color.copy(part.base).multiplyScalar(part.intensity);
        }
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
        const resonating = this.resonant.size > 0;
        for (let k = 0; k < 16; k++) {
            const mark = this.marks.get(k);
            const frame = this.frames[k];
            const hovered = this.hovered === k;
            const resonant = !!mark && this.resonant.has(k);
            // While some squares resonate, the plain targets step back so the resonant ones read first.
            const idle = resonant ? 0.75 + 0.25 * (reducedMotion ? 0.5 : pulse) : resonating ? 0.22 : 0.45 + 0.3 * (reducedMotion ? 0.5 : pulse);
            const opacity = !mark ? (hovered ? 0.25 : 0) : hovered ? 1 : idle;
            frame.material.opacity += (opacity - frame.material.opacity) * Math.min(1, dt * 12);
            const color = resonant ? this.resonantColor : mark ? this.markColor : this.white;
            frame.material.color.copy(color);
            const emissive = mark ? (hovered ? 0.22 : resonant ? 0.14 : 0.06) : 0;
            this.tileMats[k].emissive.copy(color);
            this.tileMats[k].emissiveIntensity += (emissive - this.tileMats[k].emissiveIntensity) * Math.min(1, dt * 12);
        }
    }
}
