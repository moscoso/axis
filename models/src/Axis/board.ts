import { Cell, Element, ELEMENTS, Layout, Position } from './types';

export const SIZE = 4;

/** The quadrants, as region indexes 0–3 per square: each region has four squares. */
const QUADRANTS = [
	[0, 0, 1, 1],
	[0, 0, 1, 1],
	[2, 2, 3, 3],
	[2, 2, 3, 3],
];

/** How many uniform draws {@link elementMap} uses for a layout. */
export const elementDraws = (layout: Layout): number => (layout === 'random' ? 15 : 3);

/**
 * The element of every square, from uniform draws in [0, 1) ({@link
 * elementDraws} of them). Quadrants get the elements in a shuffled order.
 * Random deals each element four squares anywhere.
 */
export function elementMap(layout: Layout, draws: number[]): Element[][] {
	if (layout === 'random') {
		const bag = shuffled(ELEMENTS.flatMap(el => [el, el, el, el]), draws);
		return Array.from({ length: SIZE }, (_, row) => bag.slice(row * SIZE, row * SIZE + SIZE));
	}
	const elements = shuffled([...ELEMENTS], draws.slice(0, 3));
	return QUADRANTS.map(row => row.map(i => elements[i]));
}

/** Builds the grid from each square's element. */
export function buildBoard(elements: Element[][]): Cell[][] {
	return elements.map((row, r) => row.map((element, c): Cell => ({ position: { row: r, col: c }, element, piece: null })));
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
