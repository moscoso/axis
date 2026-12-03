import { Axis } from 'axis-models';
import { MOVE_UI, moveResult, moveTitle, toMove } from './moves';

/** A square by its name, as the game shows it ("A1" is the bottom left). */
const at = (name: string): Axis.Position => ({ row: 4 - Number(name[1]), col: 'ABCD'.indexOf(name[0]) });

/** Light to act with one die off the roll (Fire unless `face` says), on a board of Fire squares, with `pieces` placed by name ("B2") and nothing else, under `options`. */
function lightWithFire(pieces: [string, 'light' | 'dark', Axis.Tier][], options: Partial<Axis.Options> = {}, face: Axis.Face = 'fire'): Axis.State {
    const s = Axis.createGame(1, { ...Axis.DEFAULT_OPTIONS, ...options });
    for (const cell of s.board.flat()) Object.assign(cell, { element: 'fire', piece: null });
    for (const [name, owner, tier] of pieces) {
        const { row, col } = at(name);
        s.board[row][col].piece = { owner, tier };
    }
    s.phase = 'act';
    s.turn = 'light';
    s.dice = [
        { id: 0, face, owner: null, used: false },
        { id: 1, face: 'fire', owner: 'dark', used: true },
        { id: 2, face: 'fire', owner: 'light', used: true },
        { id: 3, face: 'fire', owner: 'dark', used: true },
    ];
    return s;
}

describe('the moves the HUD offers (v3.20)', () => {
    // Light's Rune on A1, Spar on B1, Core on A2 and Atom on D4; Dark's Rune on C3.
    const board: [string, 'light' | 'dark', Axis.Tier][] = [
        ['A1', 'light', 'rune'],
        ['B1', 'light', 'spar'],
        ['A2', 'light', 'core'],
        ['D4', 'light', 'atom'],
        ['C3', 'dark', 'rune'],
    ];

    it('offers a Seed on an empty square, marked by the piece its allies make, and Grows only your own pieces', () => {
        const s = lightWithFire(board);
        const moves = Axis.legalActions(s).map(a => toMove(s, a)!).filter(Boolean);
        const on = (name: string) => moves.filter(m => m.target && Axis.coordName(m.target) === name).map(m => `${m.kind} ${m.mark}`);
        // A1, B1 and A2 are around B2: three allies make a Core.
        expect(on('B2')).toEqual(['seed seed-core']);
        expect(on('A1')).toEqual(['grow grow-rune']);
        expect(on('A2')).toEqual(['grow grow-core']);
        expect(on('D4')).toEqual(['grow grow-atom']);
        // No die goes on their pieces.
        expect(on('C3')).toEqual([]);
        expect(moves.filter(m => m.kind === 'grow').every(m => s.board[m.target!.row][m.target!.col].piece?.owner === 'light')).toBe(true);
    });

    it('says what each Grow does by the tier it Grows', () => {
        const s = lightWithFire(board);
        const grow = (name: string) => toMove(s, { type: 'grow', dieId: 0, target: at(name) })!;
        expect(moveResult(s, grow('A1'))).toBe('Rune → Spar · + rays');
        expect(moveResult(s, grow('B1'))).toBe('Spar → Core · + and × rays');
        expect(moveResult(s, grow('A2'))).toBe('Core → Atom · + and × rays');
        expect(moveResult(s, grow('D4'))).toBe('+ and × rays, warping');
        expect(moveTitle(s, grow('D4'))).toBe('Grow D4 · + and × rays, warping');
    });

    it("offers a Spin on each of your pieces, saying where it lands and acts", () => {
        const s = lightWithFire(board, {}, 'spin');
        const spins = Axis.legalActions(s).map(a => toMove(s, a)!).filter(m => m?.kind === 'spin');
        expect(spins.map(m => Axis.coordName(m.target!)).sort()).toEqual(['A1', 'A2', 'B1', 'D4']);
        expect(spins.every(m => m.mark === 'spin')).toBe(true);
        // A1's quadrant turns clockwise: A2 → B2 → B1 → A1 → A2.
        expect(moveTitle(s, spins.find(m => Axis.coordName(m.target!) === 'A1')!)).toBe('Spin A1 · a quarter turn · the Rune acts from A2');
        expect(MOVE_UI.spin.brief(Axis.DEFAULT_OPTIONS)).toContain('without rising');
    });

    it('says what a Seed draws on, and that it sends no rays', () => {
        const o = Axis.DEFAULT_OPTIONS;
        expect(MOVE_UI.seed.brief(o)).toContain('eight squares around it, any element, and your Atoms across the edges');
        expect(MOVE_UI.seed.brief(o)).toContain('3 a Core, 4+ an Atom');
        expect(MOVE_UI.seed.brief(o)).toContain('no rays');
        expect(MOVE_UI.grow.brief(o)).toContain('A Rune + rays');
        expect(MOVE_UI.grow.brief(o)).toContain('warp');
        expect(MOVE_UI.nuke.brief(o)).toContain('an Atom 3 and a broken step');
    });
});
