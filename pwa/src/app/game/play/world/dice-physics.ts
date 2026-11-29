import * as CANNON from 'cannon-es';
import * as THREE from 'three';

/** One die's recorded throw: a transform per 1/60 s, ending flat on the tray floor. */
export interface Trajectory {
    positions: THREE.Vector3[];
    quaternions: THREE.Quaternion[];
    /** The die's local axis that ended pointing up (one of ±X, ±Y, ±Z). */
    upAxis: THREE.Vector3;
}

/** A die striking the floor, a wall or another die, for the clatter. */
export interface DiceHit {
    /** Seconds into the throw. */
    time: number;
    die: number;
    /** 0..1 by impact speed. */
    strength: number;
}

export interface Throw {
    trajectories: Trajectory[];
    hits: DiceHit[];
}

export interface TrayBox {
    center: THREE.Vector3;
    halfX: number;
    halfZ: number;
    floorY: number;
}

const AXES = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1),
];
const UP = new THREE.Vector3(0, 1, 0);
const STEP = 1 / 120;
const RECORD_EVERY = 2;
const MAX_SECONDS = 3.6;

/** The local axis of `q` closest to world up, and how close (1 = flat). */
export function upAxisOf(q: THREE.Quaternion): { axis: THREE.Vector3; dot: number } {
    let best = AXES[0];
    let dot = -Infinity;
    const v = new THREE.Vector3();
    for (const axis of AXES) {
        const d = v.copy(axis).applyQuaternion(q).dot(UP);
        if (d > dot) {
            dot = d;
            best = axis;
        }
    }
    return { axis: best.clone(), dot };
}

/**
 * Throws `count` dice into the tray and records where they go. The physics
 * only decides the motion: callers map each die's engine face onto whichever
 * axis ended up on top (see `faceRemap`), so the result is never left to chance.
 *
 * Retries a few throws if a die lands cocked or stacked, then flattens any
 * leftover tilt over a few settle frames, so every die rests flat.
 */
export function simulateThrow(count: number, tray: TrayBox, half: number, random: () => number = Math.random): Throw {
    let best: (Throw & { score: number }) | null = null;
    for (let attempt = 0; attempt < 6; attempt++) {
        const result = runOnce(count, tray, half, random);
        if (!best || result.score > best.score) best = result;
        if (result.score >= count) break;
    }
    return { trajectories: best!.trajectories, hits: best!.hits };
}

function runOnce(count: number, tray: TrayBox, half: number, random: () => number): Throw & { score: number } {
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -34, 0) });
    world.allowSleep = true;
    (world.solver as CANNON.GSSolver).iterations = 14;

    const floorMat = new CANNON.Material('floor');
    const dieMat = new CANNON.Material('die');
    world.addContactMaterial(new CANNON.ContactMaterial(floorMat, dieMat, { friction: 0.32, restitution: 0.32 }));
    world.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.18, restitution: 0.42 }));

    const floor = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    floor.position.set(0, tray.floorY, 0);
    world.addBody(floor);

    const { center, halfX, halfZ } = tray;
    const wallH = 4;
    const t = 0.25;
    const walls: [number, number, number, number][] = [
        [center.x - halfX - t, center.z, t, halfZ + t],
        [center.x + halfX + t, center.z, t, halfZ + t],
        [center.x, center.z - halfZ - t, halfX + t, t],
        [center.x, center.z + halfZ + t, halfX + t, t],
    ];
    for (const [x, z, hx, hz] of walls) {
        const wall = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Box(new CANNON.Vec3(hx, wallH, hz)) });
        wall.position.set(x, tray.floorY + wallH, z);
        world.addBody(wall);
    }

    // Throw along the tray's long axis, from the end nearest the player.
    const alongX = halfX > halfZ;
    const longHalf = alongX ? halfX : halfZ;
    const shortHalf = alongX ? halfZ : halfX;
    const bodies: CANNON.Body[] = [];
    for (let i = 0; i < count; i++) {
        const body = new CANNON.Body({
            mass: 1,
            material: dieMat,
            shape: new CANNON.Box(new CANNON.Vec3(half, half, half)),
            allowSleep: true,
            sleepSpeedLimit: 0.15,
            sleepTimeLimit: 0.25,
            linearDamping: 0.08,
            angularDamping: 0.12,
        });
        // Spread along the long axis from the near end, and only as far across as a
        // spinning die (reaching half * sqrt(3)) can go without touching a wall.
        const reach = half * Math.sqrt(3) + 0.03;
        const maxAcross = Math.max(0, shortHalf - reach);
        const across = (i % 2 ? 1 : -1) * maxAcross * (0.3 + 0.7 * random());
        const along = Math.min(longHalf - reach, longHalf * (0.78 - (0.55 * i) / Math.max(1, count - 1)) + (random() - 0.5) * 0.15);
        if (alongX) body.position.set(center.x - along, tray.floorY + 1.3 + random() * 0.3, center.z + across);
        else body.position.set(center.x + across, tray.floorY + 1.3 + random() * 0.3, center.z + along);
        // Raise it until it clears every die already placed, whatever their rotations
        // (a spinning cube reaches half * sqrt(3) from its centre).
        const clearance = half * 2 * Math.sqrt(3) + 0.05;
        while (bodies.some(b => b.position.distanceTo(body.position) < clearance)) body.position.y += 0.2;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(random() * 6.3, random() * 6.3, random() * 6.3));
        body.quaternion.set(q.x, q.y, q.z, q.w);
        const speed = 6 + random() * 3.5;
        const side = (random() - 0.5) * 2.2;
        if (alongX) body.velocity.set(speed, -1 - random() * 2, side);
        else body.velocity.set(side, -1 - random() * 2, -speed);
        body.angularVelocity.set((random() - 0.5) * 36, (random() - 0.5) * 36, (random() - 0.5) * 36);
        world.addBody(body);
        bodies.push(body);
    }

    // Record impacts for the clatter, at most one per die every 40 ms.
    const hits: DiceHit[] = [];
    let now = 0;
    const lastHit = new Array(count).fill(-1);
    bodies.forEach((body, die) => {
        body.addEventListener('collide', (e: { contact: CANNON.ContactEquation }) => {
            const speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
            if (speed < 0.8 || now - lastHit[die] < 0.04) return;
            lastHit[die] = now;
            hits.push({ time: now, die, strength: Math.min(1, speed / 9) });
        });
    });

    const positions: THREE.Vector3[][] = bodies.map(() => []);
    const quaternions: THREE.Quaternion[][] = bodies.map(() => []);
    const record = () =>
        bodies.forEach((b, i) => {
            positions[i].push(new THREE.Vector3(b.position.x, b.position.y, b.position.z));
            quaternions[i].push(new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
        });
    record();
    const maxSteps = Math.round(MAX_SECONDS / STEP);
    let calm = 0;
    for (let step = 1; step <= maxSteps; step++) {
        now = step * STEP;
        world.step(STEP);
        if (step % RECORD_EVERY === 0) record();
        const asleep = bodies.every(b => b.sleepState === CANNON.Body.SLEEPING || (b.velocity.length() < 0.05 && b.angularVelocity.length() < 0.08));
        calm = asleep ? calm + 1 : 0;
        if (calm > 24) break;
    }

    let score = 0;
    const trajectories = bodies.map((b, i) => {
        const pos = positions[i];
        const quat = quaternions[i];
        const last = quat[quat.length - 1];
        const { axis, dot } = upAxisOf(last);
        const end = pos[pos.length - 1];
        const resting = end.y < tray.floorY + half + 0.08;
        const inside = Math.abs(end.x - center.x) < halfX && Math.abs(end.z - center.z) < halfZ;
        if (dot > 0.985 && resting && inside) score++;

        // Settle: rotate the shortest way to flat and drop onto the floor.
        const flat = new THREE.Quaternion()
            .setFromUnitVectors(axis.clone().applyQuaternion(last).normalize(), UP)
            .multiply(last);
        const restPos = new THREE.Vector3(
            THREE.MathUtils.clamp(end.x, center.x - halfX + half, center.x + halfX - half),
            tray.floorY + half,
            THREE.MathUtils.clamp(end.z, center.z - halfZ + half, center.z + halfZ - half)
        );
        const settleFrames = 9;
        for (let f = 1; f <= settleFrames; f++) {
            const k = f / settleFrames;
            pos.push(end.clone().lerp(restPos, k));
            quat.push(last.clone().slerp(flat, k));
        }
        return { positions: pos, quaternions: quat, upAxis: axis };
    });
    return { trajectories, hits, score };
}

/**
 * The fixed re-orientation `C` that puts the engine's face on top: for a die
 * whose physics body ended with `upAxis` pointing up, rendering it at
 * `qPhysics * C` shows the face whose local normal is `faceNormal` on top.
 * `C` is a symmetry of the cube, so the tumble looks identical.
 */
export function faceRemap(faceNormal: THREE.Vector3, upAxis: THREE.Vector3): THREE.Quaternion {
    return new THREE.Quaternion().setFromUnitVectors(faceNormal, upAxis);
}
