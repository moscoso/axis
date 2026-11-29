import * as THREE from 'three';
import { cellKey } from '../../meridian-moves';
import { Meridian, PlayerSide } from 'axis-models';
import { CELL, cellX, cellZ, TILE_TOP } from './layout';
import { CRACK_COLOR } from './mark-colors';
import { PALETTE } from './textures';

/** How many fracture patterns there are; each square draws its own (by its key), so neighbours differ. */
const VARIANTS = 4;
/** How high a badge floats over its square: above the piece (an Atom stands taller). */
const BADGE_Y: Record<Meridian.Tier, number> = { rune: 0.8, gem: 0.9, atom: 1.45 };
/**
 * A badge's height in sprite units with size attenuation off: about 3.2% of
 * the view's height at the camera's 38° field of view, whatever the zoom.
 */
const BADGE_HEIGHT = 0.032 * 2 * Math.tan(THREE.MathUtils.degToRad(19));
/** The owner's color on a badge's whole segments. */
const SIDE_FILL: Record<PlayerSide, string> = { light: '#eef2fa', dark: PALETTE.dark };

interface Slot {
    fracture: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    badge: THREE.Sprite;
    cracks: number;
    toughness: number;
    owner: PlayerSide | null;
    tier: Meridian.Tier | null;
    /** A new crack's flash, decaying. */
    flash: number;
    /** How far the fracture has spread (eases to 1 when it appears). */
    grow: number;
}

/**
 * Cracks on the board (the damage models with toughness). Two layers:
 * - A health badge over the piece, in screen space (the same size at any
 *   zoom, drawn over everything): one segment for each hit its tier takes,
 *   whole ones in the owner's color, cracked ones dark with a white
 *   lightning bolt. It shows on every damaged piece, and on the piece
 *   pointed at, so its toughness can be read before it is hit.
 * - Glowing lightning fractures etched into the square under it, one bolt
 *   for each hit: the board's own sign of damage.
 * A new crack flashes the fracture and pops the badge.
 */
export class CrackView {
    readonly group = new THREE.Group();
    private readonly slots: Slot[] = [];
    private readonly fractures: THREE.Texture[][] = [];
    private readonly badges = new Map<string, THREE.CanvasTexture>();
    private readonly geometry = new THREE.PlaneGeometry(CELL * 0.96, CELL * 0.96);
    private hovered: number | null = null;
    private time = 0;

    constructor() {
        this.geometry.rotateX(-Math.PI / 2);
        for (let v = 0; v < VARIANTS; v++) this.fractures.push([1, 2].map(level => fractureTexture(v, level)));
        for (let row = 0; row < 4; row++) {
            for (let col = 0; col < 4; col++) {
                const fracture = new THREE.Mesh(
                    this.geometry,
                    new THREE.MeshBasicMaterial({
                        // Past white, so the fractures bloom.
                        color: new THREE.Color(CRACK_COLOR).multiplyScalar(1.9),
                        transparent: true,
                        depthWrite: false,
                        blending: THREE.AdditiveBlending,
                        polygonOffset: true,
                        polygonOffsetFactor: -2,
                        polygonOffsetUnits: -2,
                    })
                );
                fracture.position.set(cellX(col), TILE_TOP + 0.004, cellZ(row));
                fracture.renderOrder = 4;
                fracture.visible = false;
                const badge = new THREE.Sprite(
                    new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, toneMapped: false })
                );
                badge.renderOrder = 22;
                badge.visible = false;
                this.group.add(fracture, badge);
                this.slots.push({ fracture, badge, cracks: 0, toughness: 0, owner: null, tier: null, flash: 0, grow: 1 });
            }
        }
    }

    /** Shows `cracks` hits of `toughness` on a square's piece, at once (0 cracks: whole; no piece: nothing). */
    set(key: number, cracks: number, toughness: number, owner: PlayerSide | null = null, tier: Meridian.Tier | null = null): void {
        const slot = this.slots[key];
        if (!slot) return;
        const was = slot.cracks;
        slot.cracks = cracks;
        slot.toughness = toughness;
        slot.owner = owner;
        slot.tier = tier;
        if (cracks > 0) {
            const variant = this.fractures[key % VARIANTS];
            const map = variant[Math.min(cracks, variant.length) - 1];
            if (slot.fracture.material.map !== map) {
                slot.fracture.material.map = map;
                slot.fracture.material.needsUpdate = true;
            }
            if (was === 0) slot.grow = 1;
        }
        this.placeBadge(key);
    }

    /** A new hit lands on a square: its fracture flashes and spreads, and its badge pops. */
    hit(key: number, cracks: number, toughness: number, owner: PlayerSide, tier: Meridian.Tier): void {
        const fresh = (this.slots[key]?.cracks ?? 0) === 0;
        this.set(key, cracks, toughness, owner, tier);
        const slot = this.slots[key];
        if (!slot) return;
        slot.flash = 1;
        if (fresh) slot.grow = 0;
    }

    /** A square's piece is whole again: it changed tier, or left. */
    clear(key: number): void {
        const slot = this.slots[key];
        this.set(key, 0, 0, slot?.owner ?? null, null);
    }

    /** The square pointed at (null: none): its piece shows its badge, cracked or not. */
    setHovered(key: number | null): void {
        if (key === this.hovered) return;
        const was = this.hovered;
        this.hovered = key;
        if (was !== null) this.placeBadge(was);
        if (key !== null) this.placeBadge(key);
    }

    /** Every square from the engine's board. */
    sync(board: Meridian.Cell[][], damage: Meridian.Options['damage'] | undefined): void {
        for (const row of board) {
            for (const cell of row) {
                const p = cell.piece;
                this.set(cellKey(cell.position), p?.cracks ?? 0, p ? Meridian.toughness(damage, p.tier) : 0, p?.owner ?? null, p?.tier ?? null);
            }
        }
    }

    /** Shows (or hides) a square's badge for its piece's current hits. */
    private placeBadge(key: number): void {
        const slot = this.slots[key];
        const { badge, owner, tier, toughness, cracks } = slot;
        const show = !!owner && !!tier && toughness > 1 && (cracks > 0 || this.hovered === key);
        badge.visible = show;
        if (!show) return;
        const id = `${owner}|${toughness}|${cracks}`;
        let map = this.badges.get(id);
        if (!map) {
            map = badgeTexture(SIDE_FILL[owner!], toughness, cracks);
            this.badges.set(id, map);
        }
        if (badge.material.map !== map) {
            badge.material.map = map;
            badge.material.needsUpdate = true;
        }
        badge.position.set(cellX(key % 4), BADGE_Y[tier!], cellZ(Math.floor(key / 4)));
        badge.userData['aspect'] = (map.userData as { aspect: number }).aspect;
    }

    tick(dt: number, reducedMotion: boolean): void {
        if (!reducedMotion) this.time += dt;
        this.slots.forEach((slot, k) => {
            slot.flash = Math.max(0, slot.flash - dt * 1.8);
            if (slot.badge.visible) {
                const pop = reducedMotion ? 1 : 1 + 0.3 * slot.flash;
                const h = BADGE_HEIGHT * pop;
                slot.badge.scale.set(h * (slot.badge.userData['aspect'] ?? 2), h, 1);
            }
            const on = slot.cracks > 0;
            slot.fracture.visible = on;
            if (!on) return;
            slot.grow = reducedMotion ? 1 : Math.min(1, slot.grow + dt * 3.5);
            // A faint flicker, as if energy leaks through the cracks; a new hit flashes.
            const flicker = reducedMotion ? 0 : 0.12 * Math.sin(this.time * 7.3 + k * 1.7) * Math.sin(this.time * 2.9 + k);
            const near = slot.cracks / Math.max(1, slot.toughness - 1);
            slot.fracture.material.opacity = Math.min(1, 0.55 + 0.25 * near + flicker + slot.flash * 0.6);
            const s = 0.55 + 0.45 * easeOut(slot.grow) + slot.flash * 0.05;
            slot.fracture.scale.set(s, 1, s);
        });
    }

    dispose(): void {
        this.geometry.dispose();
        for (const slot of this.slots) {
            slot.fracture.material.dispose();
            slot.badge.material.dispose();
        }
        for (const set of this.fractures) for (const t of set) t.dispose();
        for (const t of this.badges.values()) t.dispose();
        this.badges.clear();
    }
}

const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);

/** A seeded random for the fracture drawings, so each variant looks the same every time. */
function seeded(seed: number): () => number {
    let a = seed * 2654435761;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Lightning fractures for a square: `level` bolts (one per hit) running from
 * near the middle, under the piece, out toward the edges, each jagged and
 * forked, drawn white with a glow (the material tints them).
 */
function fractureTexture(variant: number, level: number): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const random = seeded(17 + variant * 31);
    const mid = size / 2;
    // The bolts' directions: spread round the square, the second set between the first.
    const bolts: number[] = [];
    const base = random() * Math.PI * 2;
    for (let i = 0; i < 2; i++) bolts.push(base + i * Math.PI + (random() - 0.5) * 0.6);
    for (let i = 0; i < 2; i++) bolts.push(base + Math.PI / 2 + i * Math.PI + (random() - 0.5) * 0.6);
    const drawn = bolts.slice(0, level * 2);
    const path = (angle: number, from: number, length: number, jag: number): [number, number][] => {
        const points: [number, number][] = [];
        const steps = 6;
        for (let s = 0; s <= steps; s++) {
            const r = from + (length * s) / steps;
            const a = angle + (s === 0 ? 0 : (random() - 0.5) * jag);
            points.push([mid + Math.cos(a) * r, mid + Math.sin(a) * r]);
        }
        return points;
    };
    const stroke = (points: [number, number][], width: number) => {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.lineWidth = width;
        ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const angle of drawn) {
        const main = path(angle, size * 0.2, size * 0.28, 0.55);
        const forkAt = main[3];
        const fork = path(angle + (random() < 0.5 ? -1 : 1) * (0.5 + random() * 0.4), 0, size * 0.14, 0.7).map(([x, y]) => [x - mid + forkAt[0], y - mid + forkAt[1]] as [number, number]);
        // A wide soft glow, then the bright core.
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.shadowColor = 'rgba(255, 255, 255, 0.9)';
        ctx.shadowBlur = 14;
        stroke(main, 14);
        stroke(fork, 9);
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        stroke(main, 5);
        stroke(fork, 3.5);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

/** A lightning bolt in a box of `size` at (x, y). */
function bolt(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    const points: [number, number][] = [
        [0.6, 0.04],
        [0.22, 0.56],
        [0.46, 0.56],
        [0.36, 0.96],
        [0.8, 0.4],
        [0.55, 0.4],
        [0.7, 0.04],
    ];
    ctx.beginPath();
    points.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * size, y + py * size) : ctx.moveTo(x + px * size, y + py * size)));
    ctx.closePath();
}

/**
 * A piece's health badge: a dark pill with one segment for each hit its tier
 * takes (`toughness`). Cracked segments come first, dark with a white-hot
 * bolt; whole ones are filled in the owner's color (`fill`).
 */
function badgeTexture(fill: string, toughness: number, cracks: number): THREE.CanvasTexture {
    const k = 2;
    const seg = 30 * k;
    const gap = 6 * k;
    const pad = 7 * k;
    const w = pad * 2 + toughness * seg + (toughness - 1) * gap;
    const h = seg + pad * 2;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const round = (x: number, y: number, rw: number, rh: number, r: number) => {
        ctx.beginPath();
        ctx.roundRect(x, y, rw, rh, r);
    };
    round(k, k, w - 2 * k, h - 2 * k, h / 2 - k);
    ctx.fillStyle = 'rgba(6, 8, 16, 0.9)';
    ctx.fill();
    ctx.lineWidth = 2.5 * k;
    ctx.strokeStyle = fill;
    ctx.globalAlpha = 0.85;
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (let i = 0; i < toughness; i++) {
        const x = pad + i * (seg + gap);
        const y = pad;
        round(x, y, seg, seg, 7 * k);
        if (i < cracks) {
            ctx.fillStyle = '#3a130d';
            ctx.fill();
            ctx.lineWidth = 2 * k;
            ctx.strokeStyle = '#ff7a5c';
            ctx.stroke();
            ctx.shadowColor = 'rgba(255, 241, 207, 0.9)';
            ctx.shadowBlur = 6 * k;
            ctx.fillStyle = '#fff1cf';
            bolt(ctx, x + seg * 0.1, y + seg * 0.08, seg * 0.84);
            ctx.fill();
            ctx.shadowBlur = 0;
        } else {
            ctx.fillStyle = fill;
            ctx.fill();
        }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.userData = { aspect: w / h };
    return t;
}
