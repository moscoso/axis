import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Meridian, PlayerSide } from 'axis-models';
import { faceRemap, simulateThrow, TrayBox } from './dice-physics';
import { DIE, Layout, RACK_TOP, rackSlot } from './layout';
import type { SoundBank } from './sound';
import { dieFaceTextures, glowTexture, PALETTE } from './textures';
import { Animator, ease } from './tween';

/**
 * The canonical die: BoxGeometry material slots are +X, −X, +Y, −Y, +Z, −Z.
 * Opposite faces pair up as on a real die (Fire/Water, Earth/Air, Light/Dark).
 */
const SLOT_FACES: Meridian.Face[] = ['fire', 'water', 'earth', 'air', 'light', 'dark'];
const NORMALS: THREE.Vector3[] = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1),
];
const faceNormal = (f: Meridian.Face) => NORMALS[SLOT_FACES.indexOf(f)];
const UP = new THREE.Vector3(0, 1, 0);
const AWAY = new THREE.Vector3(0, 0, -1);
const TRAY_FLOOR = 0.04;

type Place = 'tray' | 'rack';

class DieMesh {
    readonly mesh: THREE.Mesh<RoundedBoxGeometry, THREE.MeshStandardMaterial[]>;
    readonly halo: THREE.Sprite;
    place: Place = 'tray';
    owner: PlayerSide | null = null;
    slot = 0;
    used = false;
    /** True while an animation moves it; `tick` leaves its position alone. */
    animating = false;
    /** Resting transform in its current place. */
    readonly home = new THREE.Vector3();
    readonly homeQ = new THREE.Quaternion();
    lift = 0;
    dim = 0;
    glow = 0;

    constructor(
        readonly id: number,
        readonly face: Meridian.Face,
        geometry: RoundedBoxGeometry,
        materials: THREE.MeshStandardMaterial[],
        haloTex: THREE.Texture
    ) {
        this.mesh = new THREE.Mesh(geometry, materials.map(m => m.clone()));
        this.mesh.castShadow = true;
        this.mesh.userData = { dieId: id };
        this.halo = new THREE.Sprite(
            new THREE.SpriteMaterial({
                map: haloTex,
                color: new THREE.Color(PALETTE[face]).multiplyScalar(1.6),
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                opacity: 0,
            })
        );
        this.halo.scale.setScalar(1.7);
    }

    setDim(d: number): void {
        this.dim = d;
        for (const m of this.mesh.material) {
            m.color.setScalar(1 - 0.7 * d);
            m.emissiveIntensity = 1.15 * (1 - 0.85 * d);
        }
    }

    dispose(): void {
        this.mesh.material.forEach(m => m.dispose());
        this.halo.material.dispose();
    }
}

/**
 * The four dice: a walled tray where they are thrown each round, and a rack on
 * each player's edge where drafted dice wait. The engine decides every face;
 * physics only decides how the dice tumble (see `dice-physics.ts`).
 */
export class DiceView {
    readonly group = new THREE.Group();
    private readonly furniture = new THREE.Group();
    private readonly geometry = new RoundedBoxGeometry(DIE, DIE, DIE, 3, 0.085);
    private readonly materials: THREE.MeshStandardMaterial[];
    private readonly haloTex = glowTexture();
    private readonly faceQ = new Map<Meridian.Face, THREE.Quaternion>();
    private dice = new Map<number, DieMesh>();
    private layout!: Layout;
    private clickable = new Set<number>();
    private selected: number | null = null;
    private hovered: number | null = null;
    private time = 0;
    /** Plays the throw and the clatter, timed to the physics. */
    sound: SoundBank | null = null;
    private activeSide: PlayerSide | null = null;
    private turnGlow: Record<PlayerSide, number> = { light: 0, dark: 0 };
    private readonly rackGlow: Partial<Record<PlayerSide, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>> = {};
    private readonly rackTrim: Partial<Record<PlayerSide, THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>>> = {};
    /** Set by a layout change so the next snap re-tidies the tray. */
    private relaid = false;

    constructor() {
        this.materials = SLOT_FACES.map(face => {
            const { map, emissiveMap } = dieFaceTextures(face);
            return new THREE.MeshStandardMaterial({
                map,
                emissiveMap,
                emissive: '#ffffff',
                emissiveIntensity: 1.15,
                metalness: 0.15,
                roughness: 0.38,
            });
        });
        this.computeFaceOrientations();
        this.group.add(this.furniture);
    }

    /**
     * For each face, the orientation that shows it on top with its glyph
     * upright from the camera, found from the geometry's own UVs.
     */
    private computeFaceOrientations(): void {
        const pos = this.geometry.getAttribute('position');
        const uv = this.geometry.getAttribute('uv');
        const index = this.geometry.getIndex();
        this.geometry.groups.forEach((group, slot) => {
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
            const q2 = new THREE.Quaternion().setFromUnitVectors(d1, AWAY);
            this.faceQ.set(SLOT_FACES[slot], q2.multiply(q1));
        });
    }

    private tray(): TrayBox {
        const t = this.layout.tray;
        return { center: t.center, halfX: t.halfX, halfZ: t.halfZ, floorY: TRAY_FLOOR };
    }

    /** Builds the tray and racks for a layout and moves the dice to match. */
    setLayout(layout: Layout, state: Meridian.State | null): void {
        this.layout = layout;
        for (const child of [...this.furniture.children]) {
            this.furniture.remove(child);
            child.traverse(o => {
                if (o instanceof THREE.Mesh) {
                    o.geometry.dispose();
                    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
                }
            });
        }
        const { center, halfX, halfZ } = layout.tray;
        const floor = new THREE.Mesh(
            new RoundedBoxGeometry(halfX * 2 + 0.1, 0.04, halfZ * 2 + 0.1, 2, 0.02),
            new THREE.MeshStandardMaterial({ color: '#0d1433', roughness: 0.92, metalness: 0.05 })
        );
        floor.position.set(center.x, 0.02, center.z);
        floor.receiveShadow = true;
        this.furniture.add(floor);
        const wallMat = new THREE.MeshStandardMaterial({ color: '#141c44', metalness: 0.6, roughness: 0.35 });
        const edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#6abeff').multiplyScalar(1.3) });
        const t = 0.14;
        const h = 0.42;
        for (const [w, d, x, z] of [
            [halfX * 2 + t * 2, t, center.x, center.z - halfZ - t / 2],
            [halfX * 2 + t * 2, t, center.x, center.z + halfZ + t / 2],
            [t, halfZ * 2, center.x - halfX - t / 2, center.z],
            [t, halfZ * 2, center.x + halfX + t / 2, center.z],
        ]) {
            const wall = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.04), wallMat);
            wall.position.set(x, h / 2, z);
            wall.castShadow = true;
            wall.receiveShadow = true;
            const edge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.015, Math.min(d, 0.03) || 0.03), edgeMat);
            if (d > w) edge.scale.set(0.03 / (w * 0.96), 1, (d * 0.96) / 0.03);
            edge.position.set(x, h + 0.008, z);
            this.furniture.add(wall, edge);
        }
        for (const side of ['light', 'dark'] as const) {
            const base = layout.rack[side];
            const plinth = new THREE.Mesh(
                new RoundedBoxGeometry(2.3, RACK_TOP, 1.0, 2, 0.05),
                new THREE.MeshStandardMaterial({ color: '#10173a', metalness: 0.55, roughness: 0.4 })
            );
            plinth.position.set(base.x, RACK_TOP / 2, base.z);
            plinth.receiveShadow = true;
            plinth.castShadow = true;
            const trim = new THREE.Mesh(
                new THREE.BoxGeometry(2.2, 0.012, 0.03),
                new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE[side]).multiplyScalar(side === 'dark' ? 1.3 : 0.7) })
            );
            trim.position.set(base.x, RACK_TOP + 0.006, base.z + (side === 'light' ? 0.47 : -0.47));
            // A pool of light under the rack of the player whose turn it is.
            const glow = new THREE.Mesh(
                new THREE.PlaneGeometry(1, 1),
                new THREE.MeshBasicMaterial({
                    map: this.haloTex,
                    color: new THREE.Color(PALETTE[side]).multiplyScalar(side === 'dark' ? 1.4 : 0.9),
                    transparent: true,
                    opacity: 0,
                    depthWrite: false,
                    blending: THREE.AdditiveBlending,
                })
            );
            glow.rotation.x = -Math.PI / 2;
            glow.scale.set(4.2, 2.2, 1);
            glow.position.set(base.x, 0.015, base.z);
            this.rackGlow[side] = glow;
            this.rackTrim[side] = trim;
            this.furniture.add(plinth, trim, glow);
        }
        this.relaid = true;
        if (state) this.snap(state);
    }

    /** Places every die where `state` says, with no animation. */
    snap(state: Meridian.State): void {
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
            } else {
                const keepSlot = die.place === 'rack' && die.owner === d.owner;
                die.place = 'rack';
                die.owner = d.owner;
                if (!keepSlot) die.slot = this.freeSlot(d.owner, die);
                die.home.copy(rackSlot(this.layout, d.owner, die.slot));
                die.homeQ.copy(this.faceQ.get(d.face)!);
            }
            die.used = d.used;
            die.setDim(d.used ? 1 : 0);
            die.animating = false;
            die.mesh.scale.setScalar(1);
            die.mesh.position.copy(die.home);
            die.mesh.quaternion.copy(die.homeQ);
            die.mesh.visible = true;
        }
        this.relaid = false;
    }

    private tidyTrayHome(die: DieMesh, index: number, count: number): void {
        const { center, halfX, halfZ } = this.layout.tray;
        const alongX = halfX > halfZ;
        const spread = ((index + 0.5) / Math.max(1, count) - 0.5) * 2 * ((alongX ? halfX : halfZ) - 0.6);
        die.home.set(center.x + (alongX ? spread : 0), TRAY_FLOOR + DIE / 2, center.z + (alongX ? 0 : spread));
        die.homeQ.copy(this.faceQ.get(die.face)!);
    }

    private freeSlot(side: PlayerSide, except?: DieMesh): number {
        const taken = new Set([...this.dice.values()].filter(d => d !== except && d.place === 'rack' && d.owner === side).map(d => d.slot));
        return taken.has(0) ? (taken.has(1) ? 0 : 1) : 0;
    }

    private add(id: number, face: Meridian.Face): DieMesh {
        const die = new DieMesh(id, face, this.geometry, this.materials, this.haloTex);
        this.dice.set(id, die);
        this.group.add(die.mesh, die.halo);
        return die;
    }

    private remove(die: DieMesh): void {
        this.group.remove(die.mesh, die.halo);
        die.dispose();
        this.dice.delete(die.id);
    }

    get count(): number {
        return this.dice.size;
    }

    /** Dice still waiting in the tray. */
    get trayCount(): number {
        let n = 0;
        for (const die of this.dice.values()) if (die.place === 'tray') n++;
        return n;
    }

    clear(): void {
        for (const die of [...this.dice.values()]) this.remove(die);
    }

    /** Throws new dice into the tray; each lands showing its engine face. */
    async roll(faces: Meridian.Face[], animator: Animator, reducedMotion: boolean): Promise<void> {
        this.clear();
        this.relaid = false;
        const dice = faces.map((face, id) => this.add(id, face));
        if (reducedMotion) {
            dice.forEach((die, i) => {
                this.tidyTrayHome(die, i, dice.length);
                die.mesh.position.copy(die.home);
                die.mesh.quaternion.copy(die.homeQ);
            });
            await animator.tween(0.3, k => dice.forEach(d => d.mesh.scale.setScalar(Math.max(0.01, k))));
            dice.forEach(d => d.mesh.scale.setScalar(1));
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
        const remaps = dice.map((die, i) => faceRemap(faceNormal(die.face), paths[i].upAxis));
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
            });
        };
        apply(0);
        dice.forEach(d => (d.animating = true));
        const done = await animator.tween(frames / 60, (_k, t) => apply(t * (frames - 1)), ease.linear);
        if (!done) return;
        apply(frames);
        dice.forEach(die => {
            die.home.copy(die.mesh.position);
            die.homeQ.copy(die.mesh.quaternion);
            die.animating = false;
        });
    }

    /** The drafted die arcs from the tray to its owner's rack, turning its face upright. */
    async draft(dieId: number, side: PlayerSide, animator: Animator, reducedMotion = false): Promise<void> {
        const die = this.dice.get(dieId);
        if (!die) return;
        die.slot = this.freeSlot(side, die);
        die.place = 'rack';
        die.owner = side;
        const fromP = die.mesh.position.clone();
        const fromQ = die.mesh.quaternion.clone();
        const toP = rackSlot(this.layout, side, die.slot);
        const toQ = this.faceQ.get(die.face)!.clone();
        die.home.copy(toP);
        die.homeQ.copy(toQ);
        const spin = new THREE.Quaternion();
        die.animating = true;
        const done = await animator.tween(0.62, (k, t) => {
            die.mesh.position.lerpVectors(fromP, toP, k);
            if (!reducedMotion) die.mesh.position.y += Math.sin(t * Math.PI) * 1.5;
            spin.setFromAxisAngle(UP, reducedMotion ? 0 : (1 - k) * Math.PI * 2);
            die.mesh.quaternion.slerpQuaternions(fromQ, toQ, k).premultiply(spin);
        }, ease.inOutCubic);
        if (!done) return;
        die.mesh.position.copy(toP);
        die.mesh.quaternion.copy(toQ);
        die.animating = false;
        die.glow = 1.2;
    }

    /** A die spent on an action dims and sinks into its rack. */
    async use(dieId: number, animator: Animator): Promise<void> {
        const die = this.dice.get(dieId);
        if (!die || die.used) return;
        die.used = true;
        await animator.tween(0.3, k => die.setDim(k));
    }

    /** A die with no legal use shakes, then dims. */
    async skip(dieId: number, animator: Animator): Promise<void> {
        const die = this.dice.get(dieId);
        if (!die) return;
        const x = die.home.x;
        die.animating = true;
        const done = await animator.tween(0.45, (_k, t) => {
            die.mesh.position.x = x + Math.sin(t * Math.PI * 8) * 0.08 * (1 - t);
        }, ease.linear);
        if (!done) return;
        die.mesh.position.x = x;
        die.animating = false;
        await this.use(dieId, animator);
    }

    /** End of round: the spent dice sink out of sight. */
    async sinkAll(animator: Animator): Promise<void> {
        const dice = [...this.dice.values()];
        if (!dice.length) return;
        const start = dice.map(d => d.mesh.position.y);
        dice.forEach(d => (d.animating = true));
        const done = await animator.tween(0.45, k => dice.forEach((d, i) => {
            d.mesh.position.y = start[i] - k * 1.2;
            d.mesh.scale.setScalar(1 - 0.6 * k);
        }), ease.inCubic);
        if (done) this.clear();
    }

    /** World position of a die (for Aim beams). */
    positionOf(dieId: number): THREE.Vector3 | null {
        return this.dice.get(dieId)?.mesh.position.clone() ?? null;
    }

    pickables(): THREE.Object3D[] {
        return [...this.dice.values()].map(d => d.mesh);
    }

    setInteraction(clickable: Set<number>, selected: number | null, hovered: number | null): void {
        this.clickable = clickable;
        this.selected = selected;
        this.hovered = hovered;
    }

    /** Lights the rack of the player whose decision it is (null: nobody). */
    setActiveSide(side: PlayerSide | null): void {
        this.activeSide = side;
    }

    tick(dt: number, reducedMotion: boolean): void {
        for (const side of ['light', 'dark'] as const) {
            const goal = this.activeSide === side ? 1 : 0;
            this.turnGlow[side] += (goal - this.turnGlow[side]) * Math.min(1, dt * 5);
            const breathe = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(this.time * 2.6);
            const glow = this.rackGlow[side];
            if (glow) glow.material.opacity = 0.55 * this.turnGlow[side] * breathe;
            const trim = this.rackTrim[side];
            if (trim) trim.scale.set(1, 1, 1 + 2.5 * this.turnGlow[side]);
        }
        this.time += dt;
        for (const die of this.dice.values()) {
            const selected = this.selected === die.id;
            const clickable = this.clickable.has(die.id);
            const hovered = clickable && this.hovered === die.id;
            const lift = (selected ? 0.32 : hovered ? 0.14 : 0) - (die.used ? 0.2 : 0);
            die.lift += (lift - die.lift) * Math.min(1, dt * 10);
            die.glow = Math.max(selected ? 1 : clickable ? 0.35 + (reducedMotion ? 0 : 0.25 * Math.sin(this.time * 4)) : 0, die.glow - dt * 1.5);
            die.halo.material.opacity = die.glow * (die.used ? 0.2 : 1);
            if (!die.animating) die.mesh.position.y = die.home.y + die.lift;
            die.halo.position.set(die.mesh.position.x, Math.max(0.05, die.mesh.position.y - DIE / 2 + 0.02), die.mesh.position.z);
        }
    }
}
