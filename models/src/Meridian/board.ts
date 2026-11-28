import { Cell, Element, ELEMENTS, Layout, Position } from './types';

export const SIZE = 4;

/**
 * Region shapes, as region indexes 0–3 per square. Each region has four
 * squares, and in both shapes the centre 2×2 holds one square of every region.
 */
const QUADRANTS = [
	[0, 0, 1, 1],
	[0, 0, 1, 1],
	[2, 2, 3, 3],
	[2, 2, 3, 3],
];

/** Four L-shaped arms turning around the centre, each with one centre square. */
const PINWHEEL_ARMS = [
	[0, 0, 0, 1],
	[3, 3, 0, 1],
	[3, 2, 1, 1],
	[3, 2, 2, 2],
];

/** How many uniform draws {@link regionMap} uses for a layout. */
export const regionDraws = (layout: Layout): number => (layout === 'random' ? 15 : layout === 'pinwheel' ? 4 : 3);

/**
 * The element of every square, from uniform draws in [0, 1) ({@link
 * regionDraws} of them). Quadrants and pinwheel arms get the elements in a
 * shuffled order, and the arms are mirrored half the time so they spin either
 * way. Random deals each element four squares anywhere.
 */
export function regionMap(layout: Layout, draws: number[]): Element[][] {
	if (layout === 'random') {
		const bag = shuffled(ELEMENTS.flatMap(el => [el, el, el, el]), draws);
		return Array.from({ length: SIZE }, (_, row) => bag.slice(row * SIZE, row * SIZE + SIZE));
	}
	const elements = shuffled([...ELEMENTS], draws.slice(0, 3));
	const shape = layout === 'pinwheel' ? PINWHEEL_ARMS : QUADRANTS;
	const mirror = layout === 'pinwheel' && draws[3] < 0.5;
	return shape.map(row => (mirror ? [...row].reverse() : row).map(i => elements[i]));
}

/** Builds the grid from each square's element. */
export function buildBoard(regions: Element[][]): Cell[][] {
	return regions.map((row, r) => row.map((element, c): Cell => ({ position: { row: r, col: c }, region: element, rune: null, crystal: null })));
}

/** Fisher–Yates using pre-drawn floats so the shuffle is reproducible. */
function shuffled<T>(items: T[], draws: number[]): T[] {
	const out = [...items];
	for (let i = out.length - 1, d = 0; i > 0; i--, d++) {
		const j = Math.floor(draws[d] * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

export const inBounds = (p: Position): boolean => p.row >= 0 && p.row < SIZE && p.col >= 0 && p.col < SIZE;

export const samePosition = (a: Position, b: Position): boolean => a.row === b.row && a.col === b.col;
