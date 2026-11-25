import * as THREE from 'three';
import type { PlayerSide, Position } from 'axis-models';

/** Distance between square centres. Row 1 is far from the camera (Dark's side), row 4 near (Light's). */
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

/** The Rift channel runs along the board's left edge: Dark's end far, Light's end near. */
export const RIFT_X = -3.55;
export const RIFT_HALF = 2.6;

/**
 * Where the dice tray, racks and supplies sit. Landscape puts the tray beside
 * the board; portrait tucks it between the board and Light's rack.
 */
export interface Layout {
    portrait: boolean;
    tray: { center: THREE.Vector3; halfX: number; halfZ: number };
    rack: Record<PlayerSide, THREE.Vector3>;
    supply: Record<PlayerSide, THREE.Vector3>;
    /** Everything that must stay on screen. */
    bounds: THREE.Box3;
}

export function computeLayout(aspect: number): Layout {
    const portrait = aspect < 1.05;
    const rackZ = 3.7;
    if (portrait) {
        const trayZ = 4.55;
        const lightZ = trayZ + 1.85;
        return {
            portrait,
            tray: { center: new THREE.Vector3(0.0, 0, trayZ), halfX: 2.5, halfZ: 0.95 },
            rack: { dark: new THREE.Vector3(0.2, 0, -rackZ), light: new THREE.Vector3(0.2, 0, lightZ) },
            supply: { dark: new THREE.Vector3(2.15, 0, -rackZ), light: new THREE.Vector3(2.15, 0, lightZ) },
            bounds: new THREE.Box3(new THREE.Vector3(-4.0, 0, -4.25), new THREE.Vector3(3.0, 1.0, lightZ + 0.55)),
        };
    }
    return {
        portrait,
        tray: { center: new THREE.Vector3(5.0, 0, 0), halfX: 1.45, halfZ: 2.5 },
        rack: { dark: new THREE.Vector3(0.2, 0, -rackZ), light: new THREE.Vector3(0.2, 0, rackZ) },
        supply: { dark: new THREE.Vector3(2.15, 0, -rackZ), light: new THREE.Vector3(2.15, 0, rackZ) },
        bounds: new THREE.Box3(new THREE.Vector3(-4.0, 0, -4.25), new THREE.Vector3(6.6, 1.0, 4.25)),
    };
}

/** World position of a rack slot (0 or 1) on `side`. */
export function rackSlot(layout: Layout, side: PlayerSide, slot: number): THREE.Vector3 {
    const base = layout.rack[side];
    return new THREE.Vector3(base.x + (slot - 0.5) * 1.05, RACK_TOP + DIE / 2, base.z);
}
