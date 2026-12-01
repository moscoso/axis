import * as THREE from 'three';
import { brushedRoughness, hullMaps, marbleMaps, obsidianMaps } from './board-textures';
import { worldTheme } from './theme';

/**
 * The board's shared material language: obsidian stone, brushed gold inlay,
 * dark channel metal and the two side metals (pale gold for Light, violet
 * for Dark), plus helpers that extrude beveled stone pieces. The board and the
 * Force track both build from these, so they read as one artifact. In the
 * Abyss theme the stone is brushed hull steel and the gold is cyan-lit steel;
 * in the Sanctum it is polished white marble and bright gold.
 *
 * Materials are created once per theme and shared. Stone pieces are extruded, which
 * gives them UVs in world units, so the stone texture keeps one scale
 * everywhere.
 */

/** World units per repeat of the stone texture. */
const STONE_SPAN = 2.4;

/** Materials built for each theme, shared by everything built in it. */
const cache = new Map<string, THREE.MeshStandardMaterial>();
function cached(name: string, make: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    const key = worldTheme().id + ':' + name;
    let m = cache.get(key);
    if (!m) cache.set(key, (m = make()));
    return m;
}

function stoneLike(tone: string, normalScale: number): THREE.MeshStandardMaterial {
    const surface = worldTheme().table.surface;
    const maps = surface === 'hull' ? hullMaps() : surface === 'marble' ? marbleMaps() : obsidianMaps();
    // Marble's veins want a broader span than obsidian's ripples.
    const span = surface === 'marble' ? 4.2 : STONE_SPAN;
    const repeat = (t: THREE.Texture) => {
        const c = t.clone();
        c.repeat.set(1 / span, 1 / span);
        c.needsUpdate = true;
        return c;
    };
    if (surface === 'marble') {
        // Polished, under a clear lacquer that catches the sky.
        return new THREE.MeshPhysicalMaterial({
            color: tone,
            map: repeat(maps.albedo),
            roughnessMap: repeat(maps.data),
            metalnessMap: repeat(maps.data),
            normalMap: repeat(maps.normal),
            normalScale: new THREE.Vector2(normalScale * 0.5, normalScale * 0.5),
            roughness: 1,
            metalness: 1,
            clearcoat: 0.55,
            // Not too sharp: a mirror lacquer turns the low back lights into glints bright enough to bloom.
            clearcoatRoughness: 0.24,
        });
    }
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

/** Polished obsidian (or the station's hull steel): the foundation, frame and track housings. */
export function stoneMaterial(): THREE.MeshStandardMaterial {
    return cached('stone', () => stoneLike(worldTheme().table.tone, 0.7));
}

/** A darker, rougher cut of the same stone for bases and plinths. */
export function baseStoneMaterial(): THREE.MeshStandardMaterial {
    return cached('base', () => {
        const m = stoneLike(worldTheme().table.baseTone, 0.5);
        m.roughness = 1.35;
        return m;
    });
}

/** The helix's steps: the table's stone, or (a theme's `steps`) a deep lacquer the numbers read on. */
export function stepMaterial(): THREE.MeshStandardMaterial {
    const color = worldTheme().table.steps;
    if (!color) return stoneMaterial();
    return cached('steps', () => new THREE.MeshPhysicalMaterial({ color, metalness: 0.2, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.22 }));
}

/** Brushed gold (or the station's steel) for inlays, bands and fittings. */
export function goldMaterial(): THREE.MeshStandardMaterial {
    return cached('trim', () => {
        const t = worldTheme().table.trim;
        return new THREE.MeshStandardMaterial({
            color: t.color,
            metalness: 1,
            roughness: t.roughness,
            roughnessMap: brushedRoughness(),
            emissive: t.emissive,
            emissiveIntensity: t.emissiveIntensity,
        });
    });
}

/** The channel floor and the board's grout: nearly black, matte. */
export function floorMaterial(): THREE.MeshStandardMaterial {
    return cached('floor', () => new THREE.MeshStandardMaterial({ color: worldTheme().table.floor, metalness: 0.4, roughness: 0.7 }));
}

/** Light's side: pale polished silver (gold is the table's, and belongs to neither side). */
export function lightMetalMaterial(): THREE.MeshStandardMaterial {
    return cached('light', () =>
        new THREE.MeshStandardMaterial({
            color: '#a3a9b3',
            metalness: 0.9,
            roughness: 0.4,
            emissive: '#30343b',
            emissiveIntensity: 0.3,
        })
    );
}

/** Dark's side: deep violet-black metal. */
export function darkMetalMaterial(): THREE.MeshStandardMaterial {
    return cached('dark', () =>
        new THREE.MeshStandardMaterial({
            color: '#3a2c6e',
            metalness: 0.85,
            roughness: 0.32,
            emissive: '#1c1240',
            emissiveIntensity: 0.6,
        })
    );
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
