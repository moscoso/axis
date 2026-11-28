// Finds the game positions the screenshots are taken in, by playing seeded
// bot games with the real engine (`axis-models`, built to models/dist). Each
// position is a seed, the options and the actions that reach it, which the
// page replays with `MeridianController.openPlaytest`. The same seeds always
// give the same positions.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Meridian } = require('axis-models');

/** A small seeded random source, so bot games repeat. */
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** The moves open to the side to act, by name, as the HUD names them. */
export function kindsOf(s) {
    const kinds = new Set();
    // The action types name the moves; only a Cast needs mapping to the HUD's name.
    const KIND = { 'cast-rune': 'rune', 'cast-gem': 'gem', evolve: 'evolve', attack: 'attack', warp: 'warp', pass: 'pass' };
    for (const a of Meridian.legalActions(s)) if (KIND[a.type]) kinds.add(KIND[a.type]);
    return kinds;
}

const held = s => Meridian.heldDice(s, s.turn);
const pairs = s => {
    const h = held(s);
    return h.length === 2 && !!Meridian.pairOf(h[0].face, h[1].face);
};
const acting = s => s.phase === 'act';

/** Every state of one bot game, with the actions between them. */
function playOut(seed, options) {
    const rng = mulberry32(seed);
    let s = Meridian.createGame(seed, options);
    const states = [s];
    const actions = [];
    for (let i = 0; i < 2000 && s.phase !== 'game-over'; i++) {
        const a = Meridian.chooseBotAction(s, rng);
        s = Meridian.applyAction(s, a);
        actions.push(a);
        states.push(s);
    }
    return { states, actions };
}

/**
 * The positions, each the first state (over seeds 1, 2, …) that meets its
 * test. `human` is the side the viewer plays: the side to act, except where
 * the shot is of the bot's turn.
 */
const WANTED = [
    { id: 'draft', label: 'Draft: cycle 1, the pool on offer', test: s => s.phase === 'draft' && s.cycle === 1, human: 'turn' },
    { id: 'act-split', label: 'Act: two dice that do not pair', test: s => acting(s) && s.cycle === 1 && held(s).length === 2 && !pairs(s), human: 'turn' },
    { id: 'act-pair', label: 'Act: two dice that pair (Gem open)', test: s => acting(s) && s.cycle <= 2 && pairs(s) && kindsOf(s).has('gem'), human: 'turn' },
    {
        id: 'act-rich',
        label: 'Act: mid-game, every move open',
        // Every move but Pass, from cycle 2 on; the richest found if none has them all.
        score: s => (acting(s) && s.cycle >= 2 && held(s).length === 2 ? kindsOf(s).size + (pairs(s) ? 0.5 : 0) : -1),
        target: 6.5,
        human: 'turn',
    },
    { id: 'last-die', label: 'Act: one die left in hand', test: s => acting(s) && s.cycle >= 2 && held(s).length === 1 && kindsOf(s).has('evolve'), human: 'turn' },
    { id: 'bot-turn', label: "The bot's turn, with your last move shown", test: s => acting(s) && s.cycle >= 2 && s.lastEvents.some(e => e.type === 'Die Used'), human: 'other' },
    { id: 'win-forcebreak', label: 'Game over: Forcebreak', test: s => s.phase === 'game-over' && s.winReason === 'forcebreak', human: 'winner' },
    { id: 'win-atommate', label: 'Game over: Atommate', test: s => s.phase === 'game-over' && s.winReason === 'atommate', human: 'winner' },
    { id: 'win-atoms', label: 'Game over: most Atoms', test: s => s.phase === 'game-over' && s.winReason === 'atoms' && s.winner !== 'draw', human: 'winner' },
];

/**
 * Finds every wanted position. Returns, for each, what the page needs to
 * replay it ({ seed, options, actions, human }) and a few facts for its caption.
 */
export function findPositions({ options = {}, maxSeeds = 400 } = {}) {
    const opts = { ...Meridian.PRESETS['v3.8'], ...options };
    const found = new Map();
    const best = new Map();
    for (let seed = 1; seed <= maxSeeds && found.size < WANTED.length; seed++) {
        const { states, actions } = playOut(seed, opts);
        states.forEach((s, i) => {
            for (const w of WANTED) {
                if (found.has(w.id)) continue;
                const pick = () => ({ seed, index: i, state: s, actions: actions.slice(0, i) });
                if (w.test?.(s)) found.set(w.id, pick());
                else if (w.score) {
                    const score = w.score(s);
                    if (score > (best.get(w.id)?.score ?? -1)) best.set(w.id, { score, ...pick() });
                    if (score >= w.target) found.set(w.id, best.get(w.id));
                }
            }
        });
    }
    const out = [];
    for (const w of WANTED) {
        const hit = found.get(w.id) ?? best.get(w.id);
        if (!hit) {
            console.warn(`No position found for ${w.id}`);
            continue;
        }
        const s = hit.state;
        const human = w.human === 'turn' ? s.turn : w.human === 'other' ? (s.turn === 'light' ? 'dark' : 'light') : s.winner === 'dark' ? 'dark' : 'light';
        out.push({
            id: w.id,
            label: w.label,
            seed: hit.seed,
            options: opts,
            actions: hit.actions,
            human,
            facts: {
                cycle: s.cycle,
                phase: s.phase,
                force: Meridian.forceText(s.force),
                held: s.phase === 'act' ? held(s).map(d => d.face) : [],
                moves: s.phase === 'act' ? [...kindsOf(s)] : [],
            },
        });
    }
    return out;
}

// Run on its own to list the positions: node positions.mjs
if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
    for (const p of findPositions()) console.log(p.id.padEnd(16), `seed ${p.seed}`.padEnd(9), `${p.actions.length} actions`.padEnd(12), JSON.stringify(p.facts));
}
