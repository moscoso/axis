// The bot ladder: how much does thinking further ahead win?
//
//   node models/scripts/ladder.cjs [games] [--pairs random:greedy,greedy:s1,…] [--rules v3.16 | B] [--set drift=none,cycleCap=256] [--workers 4]
//
// The rungs: random (any legal move), greedy (the app's bot, one move deep)
// and s1–s4 (`chooseSearchAction` looking 1–4 moves with dice ahead; s4 sees
// to the cycle's end). `--rules` takes a preset (v3.15, v3.16, …) or a
// variant of the current draft by its letter (B for B · Readable), and
// `--set` changes any option on top of it. Each pairing plays `games` seeds twice, sides swapped
// (a Duplicate match: same dice, each bot once as Light), so neither the dice
// nor the first lead favours either bot; a bot against itself (s4:s4) plays
// each seed once, and its row reads Light / draws / Dark. Build the engine first
// (`npm run build:models`).
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const os = require('node:os');
const { Axis } = require('../dist');

const BOTS = {
	random: (s, rng) => {
		const actions = Axis.legalActions(s);
		return actions[Math.floor(rng() * actions.length)];
	},
	greedy: (s, rng) => Axis.chooseBotAction(s, rng),
	s1: (s, rng) => Axis.chooseSearchAction(s, 1, rng),
	s2: (s, rng) => Axis.chooseSearchAction(s, 2, rng),
	s3: (s, rng) => Axis.chooseSearchAction(s, 3, rng),
	s4: (s, rng) => Axis.chooseSearchAction(s, 4, rng),
};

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

/** One game: `light` and `dark` are bot names. */
function play({ light, dark, seed, options }) {
	let s = Axis.createGame(seed, options);
	const rng = { light: mulberry32(seed * 7919 + 1), dark: mulberry32(seed * 7919 + 2) };
	const bot = { light: BOTS[light], dark: BOTS[dark] };
	const time = { light: 0, dark: 0 };
	const moves = { light: 0, dark: 0 };
	// The moves each side made with dice, by kind (a v3.16 Grow and Hack are both 'use' actions: told apart by their die's use).
	const mix = { light: {}, dark: {} };
	// How far each side has been behind on the Force, for comebacks.
	const behind = { light: 0, dark: 0 };
	// Eight decisions a cycle at most (four picks, four moves), with room to spare.
	const cap = Math.max(3000, s.options.cycleCap * 12);
	for (let i = 0; i < cap && s.phase !== 'game-over'; i++) {
		const side = s.turn;
		const t = performance.now();
		const action = bot[side](s, rng[side]);
		time[side] += performance.now() - t;
		moves[side]++;
		const before = s;
		s = Axis.applyAction(s, action);
		for (const side of ['light', 'dark']) behind[side] = Math.max(behind[side], -s.force * Axis.forceSign(side));
		if (before.phase === 'act') {
			const used = s.lastEvents.find(e => e.type === 'Die Used');
			const kind = used ? used.payload.use : action.type;
			mix[side][kind] = (mix[side][kind] ?? 0) + 1;
		}
	}
	const ended = s.lastEvents.find(e => e.type === 'Game Ended');
	const count = Axis.pieceCount(s);
	const pieces = side => Object.values(count[side]).reduce((a, b) => a + b, 0);
	const end = { force: s.force, atoms: { light: count.light.atom, dark: count.dark.atom }, pieces: { light: pieces('light'), dark: pieces('dark') }, empty: s.board.flat().filter(c => !c.piece).length };
	return { winner: s.winner ?? 'draw', reason: ended?.payload.reason ?? 'unfinished', cycles: s.cycle, time, moves, mix, end, behind };
}

if (!isMainThread) {
	parentPort.on('message', job => parentPort.postMessage({ job, result: play(job) }));
	return;
}

// ─── Main ────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flag = (name, fallback) => {
	const i = args.indexOf(`--${name}`);
	return i >= 0 ? args[i + 1] : fallback;
};
const games = Number(args.find(a => /^\d+$/.test(a)) ?? 100);
const rulesName = flag('rules', Axis.CURRENT_DRAFT);
const workers = Number(flag('workers', Math.max(1, os.cpus().length)));
const pairs = flag('pairs', 'random:greedy,greedy:s1,s1:s2,s2:s3,s3:s4,greedy:s4')
	.split(',')
	.map(p => p.split(':'));
for (const [a, b] of pairs) if (!BOTS[a] || !BOTS[b]) throw new Error(`No bot named ${BOTS[a] ? b : a}. The bots: ${Object.keys(BOTS).join(', ')}.`);
/** A preset by its name, or a variant of the current draft by its letter or name. */
function resolveRules(name) {
	if (Axis.PRESETS[name]) return { rules: name, options: Axis.PRESETS[name] };
	const variant = Object.entries(Axis.VARIANTS).find(([k]) => k === name || k.startsWith(`${name} `));
	if (variant) return { rules: `${Axis.CURRENT_DRAFT} ${variant[0]}`, options: { ...Axis.PRESETS[Axis.CURRENT_DRAFT], ...variant[1] } };
	throw new Error(`No rules named ${name}. Presets: ${Object.keys(Axis.PRESETS).join(', ')}; variants: ${Object.keys(Axis.VARIANTS).join(', ')}.`);
}
/** `--set key=value,…`: each a real option, with a value it can take. */
function overrides(text) {
	const out = {};
	for (const pair of text ? text.split(',') : []) {
		const [key, raw] = pair.split('=');
		if (!(key in Axis.DEFAULT_OPTIONS)) throw new Error(`No option named ${key}.`);
		const kind = typeof Axis.DEFAULT_OPTIONS[key];
		const value = kind === 'number' ? Number(raw) : kind === 'boolean' ? raw === 'true' : raw;
		if (kind === 'number' && !Number.isFinite(value)) throw new Error(`${key} takes a number.`);
		if (kind === 'boolean' && raw !== 'true' && raw !== 'false') throw new Error(`${key} takes true or false.`);
		const choices = Axis.OPTION_CHOICES[key];
		if (choices && !choices.includes(value)) throw new Error(`${key} takes ${choices.join(', ')}.`);
		out[key] = value;
	}
	return out;
}
const base = resolveRules(rulesName);
const changes = overrides(flag('set', ''));
const rules = Object.keys(changes).length ? `${base.rules} + ${Object.entries(changes).map(([k, v]) => `${k}=${v}`).join(', ')}` : base.rules;
const options = { ...base.options, ...changes };
// The cycle limit as the engine keeps it (clamped to its range).
const cycleCap = Axis.createGame(1, options).options.cycleCap;
if (changes.cycleCap !== undefined && changes.cycleCap !== cycleCap) throw new Error(`The engine keeps the cycle limit to ${Axis.CYCLE_CAP.min}–${Axis.CYCLE_CAP.max}.`);

// Each pairing: `games` seeds, each played twice with the sides swapped.
const jobs = [];
for (const [a, b] of pairs) {
	for (let seed = 1; seed <= games; seed++) {
		jobs.push({ pair: `${a}:${b}`, a, b, seed, light: a, dark: b, options });
		// A bot against itself plays the same game with the sides swapped: once is enough.
		if (a !== b) jobs.push({ pair: `${a}:${b}`, a, b, seed, light: b, dark: a, options });
	}
}

const results = [];
const started = Date.now();
let next = 0;
let done = 0;
const pool = Array.from({ length: Math.min(workers, jobs.length) }, () => new Worker(__filename));
const finished = new Promise(resolve => {
	for (const w of pool) {
		w.on('message', ({ job, result }) => {
			results.push({ ...job, ...result });
			done++;
			if (done % 50 === 0) process.stderr.write(`\r${done}/${jobs.length} games`);
			if (next < jobs.length) w.postMessage(jobs[next++]);
			else if (done === jobs.length) resolve();
		});
		w.on('error', e => {
			console.error(e);
			process.exit(1);
		});
		if (next < jobs.length) w.postMessage(jobs[next++]);
	}
});

finished.then(() => {
	for (const w of pool) w.terminate();
	process.stderr.write('\n');
	report();
});

/** The rating gap a score implies, as Elo would read it (capped where one side won every game). */
const eloGap = (score, n) => {
	const p = Math.min(Math.max(score, 0.5 / n), 1 - 0.5 / n);
	return Math.round(-400 * Math.log10(1 / p - 1));
};
const pct = (x, n) => `${Math.round((100 * x) / n)}%`;

function report() {
	console.log(`\nThe bot ladder: ${rules}, ${games} seeds a pairing, each played twice with the sides swapped (a bot against itself: once) (${((Date.now() - started) / 1000).toFixed(0)} s)\n`);
	console.log('| Stronger – weaker | Games | Stronger wins / draws / weaker wins | Stronger scores | Rating gap | Matches won by the stronger / split / weaker | Light wins | Forcebreak / Atommate / Most Atoms | Comebacks | Cycles: mean (median, 90% by, longest; reached the limit) | Time a move (stronger, weaker) |');
	console.log('| --- | ---: | --- | ---: | ---: | --- | ---: | --- | ---: | ---: | --- |');
	const chain = [];
	for (const [a, b] of pairs) {
		const pair = `${a}:${b}`;
		const rows = results.filter(r => r.pair === pair);
		const n = rows.length;
		// The second bot of a pair is the one expected to be stronger.
		const strong = b;
		const weak = a;
		const side = r => (r.light === strong ? 'light' : 'dark');
		let wins = 0;
		let draws = 0;
		let losses = 0;
		let light = 0;
		const time = { strong: 0, weak: 0 };
		const moves = { strong: 0, weak: 0 };
		const bySeed = new Map();
		for (const r of rows) {
			const s = side(r);
			const point = r.winner === 'draw' ? 0.5 : r.winner === s ? 1 : 0;
			if (point === 1) wins++;
			else if (point === 0.5) draws++;
			else losses++;
			if (r.winner === 'light') light++;
			bySeed.set(r.seed, (bySeed.get(r.seed) ?? 0) + point);
			const w = s === 'light' ? 'dark' : 'light';
			time.strong += r.time[s];
			time.weak += r.time[w];
			moves.strong += r.moves[s];
			moves.weak += r.moves[w];
		}
		const score = (wins + draws / 2) / n;
		const matches = [...bySeed.values()];
		const matchWon = matches.filter(x => x > 1).length;
		const matchSplit = matches.filter(x => x === 1).length;
		const matchLost = matches.filter(x => x < 1).length;
		const gap = eloGap(score, n);
		chain.push({ pair, gap });
		const ends = ['forcebreak', 'atommate', 'atoms'].map(k => pct(rows.filter(r => r.reason === k).length, n)).join(' / ');
		// Comebacks: of the decided games, how many the winner won from 3 or more behind on the Force.
		const decided = rows.filter(r => r.winner !== 'draw');
		const comebacks = decided.length ? pct(decided.filter(r => r.behind[r.winner] >= 3).length, decided.length) : '–';
		const sorted = rows.map(r => r.cycles).sort((x, y) => x - y);
		const at = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
		const capped = rows.filter(r => r.cycles >= cycleCap).length;
		const cycles = `${(rows.reduce((t, r) => t + r.cycles, 0) / n).toFixed(1)} (median ${at(0.5)}, 90% by ${at(0.9)}, longest ${sorted.at(-1)}; ${pct(capped, n)} reached ${cycleCap})`;
		// A bot against itself: Light / draws / Dark, and no gap or matches to speak of.
		const self = a === b;
		console.log(
			`| ${strong} – ${weak} | ${n} | ${wins} / ${draws} / ${losses} | ${self ? '–' : pct(wins + draws / 2, n)} | ${self ? '–' : `${gap > 0 ? '+' : ''}${gap}`} | ${self ? '–' : `${matchWon} / ${matchSplit} / ${matchLost}`} | ${pct(light, n - rows.filter(r => r.winner === 'draw').length)} of decided | ${ends} | ${comebacks} | ${cycles} | ${(time.strong / moves.strong).toFixed(1)} ms, ${(time.weak / moves.weak).toFixed(1)} ms |`,
		);
	}
	// What each bot does with its dice, a game.
	console.log('\nMoves a game with dice, by bot and pairing:');
	for (const [a, b] of pairs) {
		const rows = results.filter(r => r.pair === `${a}:${b}`);
		for (const name of a === b ? [a] : [b, a]) {
			// A bot against itself: both sides together, a side's share.
			const sides = r => (a === b ? ['light', 'dark'] : [r.light === name ? 'light' : 'dark']);
			const total = {};
			for (const r of rows) for (const side of sides(r)) for (const [k, v] of Object.entries(r.mix[side])) total[k] = (total[k] ?? 0) + v;
			const n = rows.length * (a === b ? 2 : 1);
			const per = Object.entries(total)
				.sort((x, y) => y[1] - x[1])
				.map(([k, v]) => `${k} ${(v / n).toFixed(1)}`)
				.join(', ');
			console.log(`  ${a}:${b} ${name}${a === b ? ', each side' : ''}: ${per}`);
		}
	}
	// Games that reached the cycle limit: where the Force stood and what the board held.
	const stuck = results.filter(r => r.cycles >= cycleCap);
	if (stuck.length) {
		const mean = f => (stuck.reduce((t, r) => t + f(r), 0) / stuck.length).toFixed(1);
		console.log(`\nAt the cycle limit (${stuck.length} games): the Force ${mean(r => Math.abs(r.end.force))} from the centre; Atoms ${mean(r => r.end.atoms.light)} Light, ${mean(r => r.end.atoms.dark)} Dark; pieces ${mean(r => r.end.pieces.light)} Light, ${mean(r => r.end.pieces.dark)} Dark; ${mean(r => r.end.empty)} empty squares.`);
	}
	console.log('\nGame ends (all pairings):');
	const reasons = {};
	for (const r of results) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
	console.log(Object.entries(reasons).map(([k, v]) => `${k} ${pct(v, results.length)}`).join(', '));
	console.log(`Cycles a game: ${(results.reduce((a, r) => a + r.cycles, 0) / results.length).toFixed(1)}`);
}
