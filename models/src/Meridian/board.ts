import { Cell, Crux, Element, ELEMENTS, Layout, Position } from './types';

export const SIZE = 4;

/**
 * The recommended layout: every Crux on a different edge, rotationally symmetric,
 * and no two Cruxes diagonally adjacent.
 */
export const PINWHEEL: Crux[] = [
	{ element: 'fire', position: { row: 0, col: 1 } },
	{ element: 'water', position: { row: 1, col: 3 } },
	{ element: 'air', position: { row: 2, col: 0 } },
	{ element: 'earth', position: { row: 3, col: 2 } },
];

/**
 * Region shapes for the regions map, as region indexes 0–3 per square. Each
 * region has four squares, and in both shapes the centre 2×2 holds one square
 * of every region.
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
 * The element of every square on the regions map, from uniform draws in [0, 1)
 * ({@link regionDraws} of them). Quadrants and pinwheel arms get the elements in
 * a shuffled order, and the arms are mirrored half the time so they spin either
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

/**
 * Builds the grid. Lines map: from a Crux set covering every row and column
 * exactly once. Regions map: from each square's element, with no Cruxes.
 */
export function buildBoard(cruxes: Crux[], regions: Element[][] | null = null): Cell[][] {
	if (regions) {
		return regions.map((row, r) =>
			row.map((element, c): Cell => ({
				position: { row: r, col: c },
				rowElement: element,
				colElement: element,
				region: element,
				crux: null,
				rune: null,
				crystal: null,
			}))
		);
	}
	const rowElement: Element[] = new Array(SIZE);
	const colElement: Element[] = new Array(SIZE);
	for (const c of cruxes) {
		rowElement[c.position.row] = c.element;
		colElement[c.position.col] = c.element;
	}
	return Array.from({ length: SIZE }, (_, row) =>
		Array.from({ length: SIZE }, (_, col): Cell => {
			const crux = cruxes.find(c => c.position.row === row && c.position.col === col);
			return {
				position: { row, col },
				rowElement: rowElement[row],
				colElement: colElement[col],
				region: null,
				crux: crux ? crux.element : null,
				rune: null,
				crystal: null,
			};
		})
	);
}

/** A random layout from six uniform draws in [0, 1): a column permutation and an element order. */
export function randomCruxes(draws: number[]): Crux[] {
	const cols = shuffled([0, 1, 2, 3], draws.slice(0, 3));
	const elements = shuffled([...ELEMENTS], draws.slice(3, 6));
	return cols.map((col, row) => ({ element: elements[row], position: { row, col } }));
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

/**
 * True when the cell lies in the given element's row or column (lines map), or
 * in its region (regions map, where both lines are the square's own element).
 */
export const inElementLines = (cell: Cell, element: Element): boolean =>
	cell.rowElement === element || cell.colElement === element;

export const openCells = (board: Cell[][]): Cell[] => board.flat().filter(c => c.crux === null);
