import { Axis } from 'axis-models';
import { MOVE_UI, moveResult, toMove } from './moves';

/** Light to act with one Fire die, on a board of Fire squares, with `pieces` placed by name ("B2"), under v3.14 changed by `options`. */
function lightWithFire(pieces: [string, 'light' | 'dark', Axis.Tier][], options: Partial<Axis.Options>): Axis.State {
    const s = Axis.createGame(1, { ...Axis.PRESETS['v3.14'], startAtoms: 'none', startRune: false, firstLead: 'light', ...options });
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

describe('split waves in the moves the HUD offers (v3.14)', () => {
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

    it('says a Grow and a Seed send + rays, and a Hack comes from your own piece', () => {
        const o = Axis.normalizeOptions({ ...Axis.PRESETS['v3.14'], waves: 'split' });
        expect(MOVE_UI.grow.brief(o)).toContain('+ rays');
        expect(MOVE_UI.seed.brief(o)).toContain('+ rays');
        expect(MOVE_UI.hack.brief(o)).toContain('your own piece');
    });

    it('keeps whole waves as they were: a die Hacks their piece', () => {
        const s = lightWithFire(board, {});
        const hack = Axis.legalActions(s).find(a => a.type === 'hack')!;
        expect(hack.type === 'hack' && hack.target).toEqual({ row: 2, col: 2 });
        expect(toMove(s, hack)!.mark).toBe('hack-rune');
    });
});

describe('v3.15 in the moves the HUD offers', () => {
    const board: [string, 'light' | 'dark', Axis.Tier][] = [
        ['B2', 'light', 'atom'],
        ['C3', 'dark', 'rune'],
    ];

    it('offers a Grow on an empty square as a new Rune, on an Atom as + rays, and a Hack on their piece', () => {
        const s = lightWithFire(board, Axis.PRESETS['v3.15']);
        const moves = Axis.legalActions(s).map(a => toMove(s, a)!).filter(Boolean);
        const at = (row: number, col: number) => moves.filter(m => m.target?.row === row && m.target.col === col).map(m => m.mark);
        expect(at(0, 0)).toEqual(['grow-new']);
        expect(at(1, 1)).toEqual(['grow-atom']);
        expect(at(2, 2)).toEqual(['hack-rune']);
        expect(moves.some(m => m.kind === 'seed' || m.kind === 'warp')).toBe(false);
    });

    it('says once a cycle only when the setup holds moves to it, and a Nuke on any piece by its tier', () => {
        const o = Axis.PRESETS['v3.15'];
        expect(MOVE_UI.grow.brief(o)).not.toContain('once a cycle');
        expect(MOVE_UI.grow.brief({ ...o, moveLimit: 'each' })).toContain('once a cycle');
        expect(MOVE_UI.hack.brief(o)).toContain('× rays');
        expect(MOVE_UI.nuke.brief(o)).toContain('any piece of yours');
    });
});

describe('v3.16 in the moves the HUD offers', () => {
    it('offers a Seed on an empty square, marked by the piece its allies make, and Grows only your own pieces', () => {
        // Light's Runes on A1, B1, A2: three allies around B2 make a Core there.
        const board: [string, 'light' | 'dark', Axis.Tier][] = [
            ['A1', 'light', 'rune'],
            ['B1', 'light', 'rune'],
            ['A2', 'light', 'rune'],
            ['C3', 'dark', 'rune'],
        ];
        const s = lightWithFire(board, Axis.PRESETS['v3.16']);
        const moves = Axis.legalActions(s).map(a => toMove(s, a)!).filter(Boolean);
        const at = (row: number, col: number) => moves.filter(m => m.target?.row === row && m.target.col === col).map(m => `${m.kind} ${m.mark}`);
        expect(at(1, 1)).toEqual(['seed seed-core']);
        expect(at(0, 0)).toEqual(['grow grow-rune']);
        expect(at(2, 2)).toEqual(['hack hack-rune']);
        expect(moves.filter(m => m.kind === 'grow').every(m => s.board[m.target!.row][m.target!.col].piece)).toBe(true);
    });

    it('says what a Seed draws on, and that it sends no rays', () => {
        const o = Axis.PRESETS['v3.16'];
        expect(MOVE_UI.seed.brief(o)).toContain("its element's other squares");
        expect(MOVE_UI.seed.brief(o)).toContain('3 a Core)');
        expect(MOVE_UI.seed.brief(o)).toContain('no rays');
        expect(MOVE_UI.seed.brief({ ...o, seedAllies: 'around' })).toContain('eight squares around it, any element');
        expect(MOVE_UI.seed.brief({ ...o, seedAllies: 'around' })).toContain('4+ an Atom');
        expect(MOVE_UI.grow.brief(o)).not.toContain('empty square');
    });
});
