import { Axis } from 'axis-models';
import { MOVE_UI, moveResult, toMove } from './moves';

/** Light to act with one Fire die, on a board of Fire squares, with `pieces` placed by name ("B2"). */
function lightWithFire(pieces: [string, 'light' | 'dark', Axis.Tier][], options: Partial<Axis.Options>): Axis.State {
    const s = Axis.createGame(1, { startAtoms: 'none', startRune: false, firstLead: 'light', ...options });
    for (const cell of s.board.flat()) Object.assign(cell, { element: 'fire', piece: null });
    for (const [name, owner, tier] of pieces) s.board[Number(name[1]) - 1]['ABCD'.indexOf(name[0])].piece = { owner, tier };
    s.phase = 'act';
    s.turn = 'light';
    s.dice = [
        { id: 0, face: 'fire', owner: 'light', used: false },
        { id: 1, face: 'fire', owner: 'dark', used: true },
        { id: 2, face: 'fire', owner: 'light', used: true },
        { id: 3, face: 'fire', owner: 'dark', used: true },
    ];
    return s;
}

describe('split waves in the moves the HUD offers', () => {
    const board: [string, 'light' | 'dark', Axis.Tier][] = [
        ['B2', 'light', 'rune'],
        ['C3', 'dark', 'rune'],
    ];

    it('marks a Hack from your own piece as one, and names what its × rays reach', () => {
        const s = lightWithFire(board, { waves: 'split' });
        const hack = Axis.legalActions(s).find(a => a.type === 'hack')!;
        expect(hack).toEqual({ type: 'hack', dieId: 0, target: { row: 1, col: 1 } });
        const move = toMove(s, hack)!;
        expect(move.mark).toBe('hack-from');
        expect(moveResult(s, move)).toBe(`Hacks ${Axis.coordName({ row: 2, col: 2 })}`);
    });

    it('says a Grow and a Cast send + rays, and a Hack comes from your own piece', () => {
        const o = Axis.normalizeOptions({ waves: 'split' });
        expect(MOVE_UI.grow.brief(o)).toContain('+ rays');
        expect(MOVE_UI.rune.brief(o)).toContain('+ rays');
        expect(MOVE_UI.hack.brief(o)).toContain('your own piece');
    });

    it('keeps whole waves as they were: a die Hacks their piece', () => {
        const s = lightWithFire(board, {});
        const hack = Axis.legalActions(s).find(a => a.type === 'hack')!;
        expect(hack.type === 'hack' && hack.target).toEqual({ row: 2, col: 2 });
        expect(toMove(s, hack)!.mark).toBe('hack-rune');
    });
});
