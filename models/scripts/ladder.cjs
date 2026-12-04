// The bot ladder: how much does thinking further ahead win?
//
//   node models/scripts/ladder.cjs [games] [--pairs random:greedy,greedy:s1,…] [--rules v3.19 | C] [--set orbit=ring,cycleCap=256] [--stats] [--workers 4]
//
// The rungs: random (any legal move), greedy (the app's bot, one move deep)
// and s1–s4 (`chooseSearchAction` looking 1–4 moves with dice ahead; s4 sees
// to the cycle's end). `--rules` takes the preset (v3.18) or a variant
// of the current draft by its letter (C for C · Orbit), and `--set`
// changes any option on top of it. `--stats` adds what each bot
// chose: its picks, what each die went to, its Pulls, Nukes and pairs, the
// tiers it Seeded and Grew, and the most Atoms it held. Each pairing plays `games` seeds twice, sides swapped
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
	// The moves each side made with dice, by kind.
	const mix = { light: {}, dark: {} };
	// How far each side has been behind on the Force, for comebacks.
	const behind = { light: 0, dark: 0 };
	// What each side chose (`--stats`).
	const stats = { light: newStats(), dark: newStats() };
	let pickIndex = 0;
	// Eight decisions a cycle at most (four picks, four moves), with room to spare.
	const cap = Math.max(3000, s.options.cycleCap * 12);
	for (let i = 0; i < cap && s.phase !== 'game-over'; i++) {
		const side = s.turn;
		const t = performance.now();
		const action = bot[side](s, rng[side]);
		time[side] += performance.now() - t;
		moves[side]++;
		const before = s;
		notePick(stats[side], before, action, pickIndex);
		s = Axis.applyAction(s, action);
		for (const side of ['light', 'dark']) behind[side] = Math.max(behind[side], -s.force * Axis.forceSign(side));
		pickIndex = noteEvents(stats, before, action, s, pickIndex);
		if (before.phase === 'act') mix[side][action.type] = (mix[side][action.type] ?? 0) + 1;
	}
	const ended = s.lastEvents.find(e => e.type === 'Game Ended');
	const count = Axis.pieceCount(s);
	const pieces = side => Object.values(count[side]).reduce((a, b) => a + b, 0);
	const end = { force: s.force, atoms: { light: count.light.atom, dark: count.dark.atom }, pieces: { light: pieces('light'), dark: pieces('dark') }, empty: s.board.flat().filter(c => !c.piece).length };
	return { winner: s.winner ?? 'draw', reason: ended?.payload.reason ?? 'unfinished', cycles: s.cycle, time, moves, mix, end, behind, stats };
}

// ─── Stats (`--stats`) ──────────────────────────────────────────────────────

const newStats = () => ({
	picks: 0, // picks with a choice (more than one face in the pool)
	wildOffered: 0,
	wildTaken: 0,
	firstPicks: 0,
	firstWildOffered: 0,
	firstWildTaken: 0,
	forced: 0,
	uses: { wild: {}, spin: {}, element: {} },
	pulls: 0,
	pullForce: 0,
	wildPulls: 0,
	nukes: 0,
	nukeForce: 0,
	spins: 0,
	doubleSpins: 0,
	spun: {},
	pairsHeld: 0,
	pairsNuked: 0,
	seeded: {},
	grown: {},
	mostAtoms: 0,
});
const bump = (o, k, n = 1) => (o[k] = (o[k] ?? 0) + n);
/** How the stats sort a face: a Wild, a Spin, or an element. */
const kind = face => (face === 'wild' || face === 'spin' ? face : 'element');
/** The dice an action plays. */
const diceOf = action => (action.dieIds ?? (action.dieId !== undefined ? [action.dieId] : []));

/**
 * A pick with a choice: whether a Wild was on offer and taken, and whether it
 * was the cycle's first. Played straight off the roll, a play is the pick.
 */
function notePick(st, before, action, pickIndex) {
	const offTheRoll = before.options.dice === 'roll';
	if ((before.phase === 'pick' && action.type === 'pick') || (offTheRoll && before.phase === 'act')) {
		const pool = before.dice.filter(d => d.owner === null && !d.used);
		if (new Set(pool.map(d => d.face)).size < 2) return;
		const taken = action.type === 'pick' ? [action.dieId] : diceOf(action);
		const wild = pool.some(d => d.face === 'wild' && taken.includes(d.id));
		const offered = pool.some(d => d.face === 'wild');
		st.picks++;
		if (offered) st.wildOffered++;
		if (wild) st.wildTaken++;
		if (pickIndex === 0) {
			st.firstPicks++;
			if (offered) st.firstWildOffered++;
			if (wild) st.firstWildTaken++;
		}
	}
	if (before.phase === 'act' && Axis.pairsOpen(before, before.turn)) {
		// A pair to hand (one element twice, or two Wilds): whether it went into a Nuke.
		const held = Axis.playableDice(before, before.turn);
		if (held.some((a, i) => held.slice(i + 1).some(b => Axis.pairOf(a.face, b.face)))) {
			st.pairsHeld++;
			if (action.type === 'nuke') st.pairsNuked++;
		}
	}
}

/** What the action's events say each side did; returns the next pick's place in the cycle. */
function noteEvents(stats, before, action, s, pickIndex) {
	for (const e of s.lastEvents) {
		const st = e.payload && e.payload.player ? stats[e.payload.player] : null;
		switch (e.type) {
			case 'Die Picked':
				pickIndex++;
				if (e.payload.forced) st.forced++;
				break;
			case 'Cycle Started':
				pickIndex = 0;
				break;
			case 'Die Used':
				bump(st.uses[kind(e.payload.face)], e.payload.use);
				bump(st.grown, e.payload.tier);
				break;
			case 'Piece Seeded':
				bump(st.uses[e.payload.wild ? 'wild' : 'element'], 'seed');
				bump(st.seeded, e.payload.tier);
				break;
			case 'Quadrant Spun':
				for (const f of e.payload.faces) bump(st.uses[kind(f)], 'spin');
				st.spins++;
				if (e.payload.turns === 2) st.doubleSpins++;
				bump(st.spun, e.payload.tier);
				break;
			case 'Dice Pulled':
				for (const f of e.payload.faces) bump(st.uses[kind(f)], 'pull');
				st.pulls++;
				st.pullForce += e.payload.force;
				if (e.payload.faces.includes('wild')) st.wildPulls++;
				break;
			case 'Atom Nuked':
				st.nukes++;
				st.nukeForce += e.payload.force;
				for (const f of e.payload.faces) bump(st.uses[kind(f)], 'nuke');
				break;
		}
	}
	const atoms = Axis.pieceCount(s);
	for (const side of ['light', 'dark']) stats[side].mostAtoms = Math.max(stats[side].mostAtoms, atoms[side].atom);
	return pickIndex;
}

/** Adds `b`'s counts into `a`. */
function mergeStats(a, b) {
	for (const [k, v] of Object.entries(b)) {
		if (k === 'mostAtoms') (a.atomsHeld ??= []).push(v);
		else if (typeof v === 'number') a[k] = (a[k] ?? 0) + v;
		else a[k] = mergeStats(a[k] ?? {}, v);
	}
	return a;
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
		if (!(key in Axis.DEFAULT_OPTIONS)) throw new Error(`No option named ${key}. The options: ${Object.keys(Axis.DEFAULT_OPTIONS).join(', ')}.`);
		const kind = typeof Axis.DEFAULT_OPTIONS[key];
		const value = kind === 'number' ? Number(raw) : raw;
		if (kind === 'number' && !Number.isFinite(value)) throw new Error(`${key} takes a number.`);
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

/** `--stats`: what each bot chose, pairing by pairing (a bot against itself: both sides together). */
function reportStats() {
	const pct = (x, n) => (n ? `${Math.round((100 * x) / n)}%` : '–');
	const share = o => {
		const t = Object.values(o).reduce((a, b) => a + b, 0);
		return Object.entries(o)
			.sort((x, y) => y[1] - x[1])
			.map(([k, v]) => `${k} ${pct(v, t)}`)
			.join(', ');
	};
	const tiers = o => {
		const t = Object.values(o).reduce((a, b) => a + b, 0);
		return ['rune', 'spar', 'core', 'atom'].map(k => `${k} ${pct(o[k] ?? 0, t)}`).join(', ');
	};
	console.log('\nWhat each bot chose (--stats):');
	for (const [a, b] of pairs) {
		const rows = results.filter(r => r.pair === `${a}:${b}`);
		for (const name of a === b ? [a] : [b, a]) {
			const c = {};
			let sides = 0;
			for (const r of rows) {
				for (const side of ['light', 'dark']) {
					if (a !== b && r[side] !== name) continue;
					mergeStats(c, r.stats[side]);
					sides++;
				}
			}
			const per = x => ((x ?? 0) / sides).toFixed(1);
			const held = c.atomsHeld ?? [];
			const atMost = k => held.filter(n => (k === 4 ? n >= 4 : n === k)).length;
			console.log(`  ${a}:${b} ${name}${a === b ? ', each side' : ''}:`);
			console.log(`    Wild dice went to: ${share(c.uses.wild ?? {})}; Spin dice: ${share(c.uses.spin ?? {})}; elemental dice: ${share(c.uses.element ?? {})}`);
			console.log(`    Picks: a Wild taken ${pct(c.wildTaken, c.wildOffered)} of the times one was on offer; first pick of a cycle a Wild ${pct(c.firstWildTaken, c.firstWildOffered)} of the times one was on offer; forced picks ${per(c.forced)} a game`);
			console.log(`    Pulls ${per(c.pulls)} a game, +${c.pulls ? (c.pullForce / c.pulls).toFixed(2) : 0} each, ${pct(c.wildPulls, c.pulls)} with a Wild; Nukes ${per(c.nukes)} a game, +${c.nukes ? (c.nukeForce / c.nukes).toFixed(1) : 0} each; a pair in hand ${per(c.pairsHeld)} times a game, Nuked ${pct(c.pairsNuked, c.pairsHeld)}`);
			console.log(`    Seeded: ${tiers(c.seeded ?? {})}; Grown from: ${tiers(c.grown ?? {})}`);
			console.log(`    Spins ${per(c.spins)} a game (${per(c.doubleSpins)} double), fired from: ${tiers(c.spun ?? {})}`);
			console.log(`    Most Atoms held at once, by game: 0–1 ${pct(atMost(0) + atMost(1), held.length)}, 2 ${pct(atMost(2), held.length)}, 3 ${pct(atMost(3), held.length)}, 4+ ${pct(atMost(4), held.length)}`);
		}
	}
}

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
	if (args.includes('--stats')) reportStats();
	console.log('\nGame ends (all pairings):');
	const reasons = {};
	for (const r of results) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
	console.log(Object.entries(reasons).map(([k, v]) => `${k} ${pct(v, results.length)}`).join(', '));
	console.log(`Cycles a game: ${(results.reduce((a, r) => a + r.cycles, 0) / results.length).toFixed(1)}`);
}
