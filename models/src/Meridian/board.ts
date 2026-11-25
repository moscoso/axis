import { Cell, Crux, Element, ELEMENTS, Position } from './types';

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

/** Builds the grid from a Crux set covering every row and column exactly once. */
export function buildBoard(cruxes: Crux[]): Cell[][] {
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
				crux: crux ? crux.element : null,
				rune: null,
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

/** True when the cell lies in the given element's row or column. */
export const inElementLines = (cell: Cell, element: Element): boolean =>
	cell.rowElement === element || cell.colElement === element;

export const openCells = (board: Cell[][]): Cell[] => board.flat().filter(c => c.crux === null);
