import * as THREE from 'three';
import { brushedRoughness, obsidianMaps } from './board-textures';

/**
 * The board's shared material language: obsidian stone, brushed gold inlay,
 * dark channel metal and the two side metals (pale gold for Light, violet
 * for Dark), plus helpers that extrude beveled stone pieces. The board and the
 * Force track both build from these, so they read as one artifact.
 *
 * Materials are created once and shared. Stone pieces are extruded, which
 * gives them UVs in world units, so the stone texture keeps one scale
 * everywhere.
 */

/** World units per repeat of the stone texture. */
const STONE_SPAN = 2.4;

let stone: THREE.MeshStandardMaterial | null = null;
let stoneDark: THREE.MeshStandardMaterial | null = null;
let gold: THREE.MeshStandardMaterial | null = null;
let channel: THREE.MeshStandardMaterial | null = null;
let lightMetal: THREE.MeshStandardMaterial | null = null;
let darkMetal: THREE.MeshStandardMaterial | null = null;
let floor: THREE.MeshStandardMaterial | null = null;

function stoneLike(tone: string, normalScale: number): THREE.MeshStandardMaterial {
    const maps = obsidianMaps();
    const repeat = (t: THREE.Texture) => {
        const c = t.clone();
        c.repeat.set(1 / STONE_SPAN, 1 / STONE_SPAN);
        c.needsUpdate = true;
        return c;
    };
    return new THREE.MeshStandardMaterial({
        color: tone,
        map: repeat(maps.albedo),
        roughnessMap: repeat(maps.data),
        metalnessMap: repeat(maps.data),
        normalMap: repeat(maps.normal),
        normalScale: new THREE.Vector2(normalScale, normalScale),
        roughness: 1,
        metalness: 1,
    });
}

/** Polished obsidian: the foundation, frame and track housings. */
export function stoneMaterial(): THREE.MeshStandardMaterial {
    return (stone ??= stoneLike('#ffffff', 0.7));
}

/** A darker, rougher cut of the same stone for bases and plinths. */
export function baseStoneMaterial(): THREE.MeshStandardMaterial {
    if (!stoneDark) {
        stoneDark = stoneLike('#8a8a9a', 0.5);
        stoneDark.roughness = 1.35;
    }
    return stoneDark;
}

/** Brushed gold for inlays, bands and fittings. */
export function goldMaterial(): THREE.MeshStandardMaterial {
    return (gold ??= new THREE.MeshStandardMaterial({
        color: '#c99a4e',
        metalness: 1,
        roughness: 0.62,
        roughnessMap: brushedRoughness(),
        emissive: '#3a2408',
        emissiveIntensity: 0.35,
    }));
}

/** Dark gunmetal for channel walls, carriages and clamps. */
export function channelMaterial(): THREE.MeshStandardMaterial {
    return (channel ??= new THREE.MeshStandardMaterial({
        color: '#2a2f3e',
        metalness: 0.9,
        roughness: 0.62,
        roughnessMap: brushedRoughness(),
    }));
}

/** The channel floor and the board's grout: nearly black, matte. */
export function floorMaterial(): THREE.MeshStandardMaterial {
    return (floor ??= new THREE.MeshStandardMaterial({ color: '#05060b', metalness: 0.4, roughness: 0.7 }));
}

/** Light's side: pale polished silver (gold is the table's, and belongs to neither side). */
export function lightMetalMaterial(): THREE.MeshStandardMaterial {
    return (lightMetal ??= new THREE.MeshStandardMaterial({
        color: '#a3a9b3',
        metalness: 0.9,
        roughness: 0.4,
        emissive: '#30343b',
        emissiveIntensity: 0.3,
    }));
}

/** Dark's side: deep violet-black metal. */
export function darkMetalMaterial(): THREE.MeshStandardMaterial {
    return (darkMetal ??= new THREE.MeshStandardMaterial({
        color: '#3a2c6e',
        metalness: 0.85,
        roughness: 0.32,
        emissive: '#1c1240',
        emissiveIntensity: 0.6,
    }));
}

// ─── Geometry ───────────────────────────────────────────────────────────────

/**
 * Adds a rounded rectangle to `path`. Shapes are drawn in (x, −z): extruded
 * pieces are turned to lie flat, which maps shape y to world −z.
 */
export function roundedRect(path: THREE.Path, cx: number, cz: number, halfX: number, halfZ: number, r: number): THREE.Path {
    const x0 = cx - halfX;
    const x1 = cx + halfX;
    const y0 = -cz - halfZ;
    const y1 = -cz + halfZ;
    r = Math.min(r, halfX, halfZ);
    path.moveTo(x0 + r, y0);
    path.lineTo(x1 - r, y0);
    path.quadraticCurveTo(x1, y0, x1, y0 + r);
    path.lineTo(x1, y1 - r);
    path.quadraticCurveTo(x1, y1, x1 - r, y1);
    path.lineTo(x0 + r, y1);
    path.quadraticCurveTo(x0, y1, x0, y1 - r);
    path.lineTo(x0, y0 + r);
    path.quadraticCurveTo(x0, y0, x0 + r, y0);
    return path;
}

/** A rounded rectangle shape, optionally with rounded-rectangle holes. */
export function roundedShape(
    cx: number,
    cz: number,
    halfX: number,
    halfZ: number,
    r: number,
    holes: { cx: number; cz: number; halfX: number; halfZ: number; r: number }[] = []
): THREE.Shape {
    const shape = roundedRect(new THREE.Shape(), cx, cz, halfX, halfZ, r) as THREE.Shape;
    for (const h of holes) shape.holes.push(roundedRect(new THREE.Path(), h.cx, h.cz, h.halfX, h.halfZ, h.r));
    return shape;
}

/**
 * Extrudes `shape` into a flat beveled slab from `y0` to `y1`. The bevel
 * grows the outline by `bevel` (and shrinks holes by the same), so draw the
 * shape `bevel` inside the wanted footprint.
 */
export function slab(shape: THREE.Shape | THREE.Shape[], y0: number, y1: number, bevel: number, curveSegments = 8): THREE.ExtrudeGeometry {
    const depth = Math.max(0.001, y1 - y0 - bevel * 2);
    const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: bevel > 0,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
        curveSegments,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, y0 + bevel, 0);
    geo.computeVertexNormals();
    return geo;
}

/** A mesh that casts and receives shadows. */
export function solid(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
}

/** A flat diamond (rhombus) inlay shape centred at (cx, cz). */
export function diamondShape(cx: number, cz: number, halfX: number, halfZ: number): THREE.Shape {
    const s = new THREE.Shape();
    s.moveTo(cx, -cz - halfZ);
    s.lineTo(cx + halfX, -cz);
    s.lineTo(cx, -cz + halfZ);
    s.lineTo(cx - halfX, -cz);
    s.closePath();
    return s;
}
