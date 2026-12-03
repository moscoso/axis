import * as THREE from 'three';
import { Axis, PlayerSide } from 'axis-models';
import { FORCE_X } from './layout';
import { RuneKit, RuneToken, StoneTier } from './rune-view';

const SIDES: readonly PlayerSide[] = ['light', 'dark'];

/** How far out from the track (away from the board) a socket sits, beside its side's emblem. */
const OUT = 0.82;
/** The socket's radius, and the height it rests at. */
const RADIUS = 0.34;
const Y = 0.06;
const RIM = '#c39a4a';
/** Each side's light in its socket, as on the Force track. */
const LIGHT_GLOW = '#ffd25a';
const DARK_GLOW = '#9a7bff';

interface Socket {
    readonly group: THREE.Group;
    readonly well: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
    /** An unseen disc, wider than the socket, that catches a dropped piece. */
    readonly catcher: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
    readonly rim: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>;
    /** The ghosts of the pieces this side Pulled this cycle, oldest first. */
    ghosts: { tier: StoneTier; token: RuneToken }[];
    /** How lit it is as a drop target: 0 none, 1 a target, 2 a piece held over it; eased in `tick`. */
    lit: number;
    litGoal: number;
}

/**
 * The Pull sockets (`pull: piece`): one beside each side's emblem on the
 * Force track. A piece dragged there is Pulled, and the socket keeps a ghost
 * of each piece its side Pulled this cycle, so both players can see what was
 * spent. The ghosts follow the engine's dice (each Pull's die keeps its
 * piece's tier), so they clear with the dice when the cycle ends.
 */
export class PullSockets {
    readonly group = new THREE.Group();
    private readonly sockets: Record<PlayerSide, Socket>;
    private readonly wellGeometry = new THREE.CircleGeometry(RADIUS, 40);
    private readonly rimGeometry = new THREE.TorusGeometry(RADIUS, 0.035, 10, 48);
    private readonly catcherGeometry = new THREE.CircleGeometry(RADIUS * 2, 24);
    private readonly catcherMaterial = new THREE.MeshBasicMaterial({ visible: false });

    constructor(private readonly kit: RuneKit) {
        this.sockets = { light: this.build('light'), dark: this.build('dark') };
        this.group.visible = false;
    }

    private build(side: PlayerSide): Socket {
        const group = new THREE.Group();
        const well = new THREE.Mesh(this.wellGeometry, new THREE.MeshStandardMaterial({ color: '#0b0c14', roughness: 0.55, metalness: 0.2, emissive: side === 'light' ? LIGHT_GLOW : DARK_GLOW, emissiveIntensity: 0 }));
        well.rotation.x = -Math.PI / 2;
        well.userData['pullSocket'] = side;
        const rim = new THREE.Mesh(this.rimGeometry, new THREE.MeshStandardMaterial({ color: RIM, roughness: 0.3, metalness: 1, emissive: RIM, emissiveIntensity: 0.15 }));
        rim.rotation.x = -Math.PI / 2;
        rim.position.y = 0.01;
        const catcher = new THREE.Mesh(this.catcherGeometry, this.catcherMaterial);
        catcher.rotation.x = -Math.PI / 2;
        catcher.position.y = 0.3;
        group.add(well, rim, catcher);
        this.group.add(group);
        return { group, well, rim, catcher, ghosts: [], lit: 0, litGoal: 0 };
    }

    /** Shown only when a Pull spends a piece. */
    setVisible(visible: boolean): void {
        this.group.visible = visible;
    }

    /** The meshes a dragged piece can be dropped on. */
    get targets(): THREE.Object3D[] {
        return this.group.visible ? SIDES.map(s => this.sockets[s].catcher) : [];
    }

    /** Where `side`'s socket is (its centre, at rest height). */
    position(side: PlayerSide, out = new THREE.Vector3()): THREE.Vector3 {
        return out.copy(this.sockets[side].group.position);
    }

    /** Keeps each socket beside its side's emblem (which moves in as steps break). */
    place(endOf: (side: PlayerSide) => THREE.Vector3): void {
        for (const side of SIDES) {
            const end = endOf(side);
            this.sockets[side].group.position.set(FORCE_X - OUT, Y, end.z);
        }
    }

    /** Lights `side`'s socket as a drop target (1), or brighter with a piece over it (2); 0 for neither. */
    setLit(side: PlayerSide | null, level: number): void {
        for (const s of SIDES) this.sockets[s].litGoal = s === side ? level : 0;
    }

    /** The ghosts in each socket: the tiers of the pieces each side Pulled this cycle, from the state's dice. */
    setFromState(state: Axis.State): void {
        for (const side of SIDES) {
            const tiers = state.dice.filter(d => d.owner === side && d.pulledTier && d.pulledTier !== 'atom').map(d => d.pulledTier as StoneTier);
            this.setGhosts(side, tiers);
        }
    }

    /** Adds a ghost to `side`'s socket at once (as a Pulled piece arrives), ahead of the state that confirms it. */
    addGhost(side: PlayerSide, tier: StoneTier): void {
        this.setGhosts(side, [...this.sockets[side].ghosts.map(g => g.tier), tier]);
    }

    private setGhosts(side: PlayerSide, tiers: StoneTier[]): void {
        const socket = this.sockets[side];
        if (socket.ghosts.length === tiers.length && socket.ghosts.every((g, i) => g.tier === tiers[i])) return;
        for (const g of socket.ghosts) {
            g.token.group.removeFromParent();
            g.token.dispose();
        }
        // One ghost sits in the middle; two share the socket, side by side along the track.
        socket.ghosts = tiers.slice(-2).map((tier, i, all) => {
            const token = new RuneToken(this.kit, side, tier, true);
            token.group.scale.setScalar(all.length > 1 ? 0.5 : 0.62);
            token.group.position.set(0, 0.02, all.length > 1 ? (i - 0.5) * 0.34 : 0);
            socket.group.add(token.group);
            return { tier, token };
        });
    }

    tick(time: number, dt: number, reducedMotion: boolean): void {
        if (!this.group.visible) return;
        for (const side of SIDES) {
            const s = this.sockets[side];
            s.lit += (s.litGoal - s.lit) * Math.min(1, dt * 10);
            // As a drop target the well glows in the side's color, breathing; brighter with a piece held over it.
            const breathe = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(time * 5);
            s.well.material.emissiveIntensity = (s.lit > 1 ? 0.35 + 0.35 * (s.lit - 1) : 0.35 * s.lit) * breathe;
            s.rim.material.emissiveIntensity = 0.15 + 0.85 * Math.min(1, s.lit / 2);
            for (const g of s.ghosts) g.token.tick(time, reducedMotion);
        }
    }

    dispose(): void {
        for (const side of SIDES) {
            const s = this.sockets[side];
            for (const g of s.ghosts) g.token.dispose();
            s.well.material.dispose();
            s.rim.material.dispose();
        }
        this.wellGeometry.dispose();
        this.rimGeometry.dispose();
        this.catcherGeometry.dispose();
        this.catcherMaterial.dispose();
    }
}
