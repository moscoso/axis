import * as THREE from 'three';
import type { PlayerSide, Position } from 'axis-models';

/** Distance between square centres. Row 0 (rank 4) is far from the camera (Dark's side), row 3 (rank 1) near (Light's). */
export const CELL = 1.2;
export const SLAB_HALF = 2.85;
export const SLAB_TOP = 0.32;
export const TILE_TOP = SLAB_TOP + 0.05;
export const RUNE_H = 0.15;
export const RUNE_Y = TILE_TOP + RUNE_H / 2;
export const DIE = 0.68;
export const RACK_TOP = 0.16;

export const cellX = (col: number): number => (col - 1.5) * CELL;
export const cellZ = (row: number): number => (row - 1.5) * CELL;
export const cellCenter = (p: Position, y = TILE_TOP): THREE.Vector3 => new THREE.Vector3(cellX(p.col), y, cellZ(p.row));

/** The Force track's centre line: it runs along the board's left edge, Dark's end far, Light's end near (room for the helix's lobes beside the board). */
export const FORCE_X = -3.84;

/**
 * Where the dice tray, racks and supplies sit. Landscape puts the tray beside
 * the board; portrait puts it below Light's rack. Either way the tray is at
 * the edge, so while it is empty the camera can frame just `focus`.
 */
export interface Layout {
    portrait: boolean;
    tray: { center: THREE.Vector3; halfX: number; halfZ: number };
    rack: Record<PlayerSide, THREE.Vector3>;
    /** Everything that must stay on screen while dice are in the tray. */
    bounds: THREE.Box3;
    /** The board, the Force track and both racks: what to frame while the tray is empty. */
    focus: THREE.Box3;
    /**
     * The Horizon's ledge (variant J), where the next cycle's dice wait, its
     * long side along x: past the tray's far end beside the board, or below
     * the tray when it is under the board (this cycle's dice, then the next).
     */
    horizon: { center: THREE.Vector3; length: number };
}

/** How deep the Horizon's ledge is, front to back. */
export const HORIZON_DEPTH = 1.15;

/** The layout for a view of `aspect`; `horizon` makes room for the Horizon's ledge. */
export function computeLayout(aspect: number, horizon = false): Layout {
    const portrait = aspect < 1.05;
    const rackZ = 3.7;
    // Left edge of the Force track (the helix's widest lobes, with their frame).
    const minX = -4.7;
    const focus = new THREE.Box3(new THREE.Vector3(minX, 0, -4.25), new THREE.Vector3(3.0, 1.0, 4.25));
    const rack = { dark: new THREE.Vector3(0.2, 0, -rackZ), light: new THREE.Vector3(0.2, 0, rackZ) };
    if (portrait) {
        const trayZ = rackZ + 0.5 + 0.4 + 0.95;
        const ledgeZ = trayZ + 0.95 + 0.16 + 0.14 + HORIZON_DEPTH / 2;
        return {
            portrait,
            tray: { center: new THREE.Vector3(0.0, 0, trayZ), halfX: 2.5, halfZ: 0.95 },
            rack,
            bounds: new THREE.Box3(new THREE.Vector3(minX, 0, -4.25), new THREE.Vector3(3.0, 1.0, horizon ? ledgeZ + HORIZON_DEPTH / 2 + 0.3 : trayZ + 1.2)),
            focus,
            horizon: { center: new THREE.Vector3(0.0, 0, ledgeZ), length: 3.0 },
        };
    }
    return {
        portrait,
        tray: { center: new THREE.Vector3(5.0, 0, 0), halfX: 1.45, halfZ: 2.5 },
        rack,
        bounds: new THREE.Box3(new THREE.Vector3(minX, 0, -4.25), new THREE.Vector3(6.6, 1.0, 4.25)),
        focus,
        horizon: { center: new THREE.Vector3(5.0, 0, -(2.5 + 0.16 + 0.14 + HORIZON_DEPTH / 2)), length: 3.0 },
    };
}

/** World position of a rack slot (0 or 1) on `side`. */
export function rackSlot(layout: Layout, side: PlayerSide, slot: number): THREE.Vector3 {
    const base = layout.rack[side];
    return new THREE.Vector3(base.x + (slot - 0.5) * 1.05, RACK_TOP + DIE / 2, base.z);
}
