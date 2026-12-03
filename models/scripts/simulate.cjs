// Bot-versus-bot games under each rule set, with the numbers the rulebooks report.
// Usage (after `npm run build` in models):
//   node models/scripts/simulate.cjs [games per row] [--rows all|variants|rules] [--json out.json]
// `variants`: the current draft's playtest variants. `rules`: the draft with each of its options changed on its own.
// `all` (the default): both.
const { Axis } = require('../dist');

const args = process.argv.slice(2);
const GAMES = Number(args.find(a => /^\d+$/.test(a))) || 150;
const flag = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const jsonOut = flag('--json');
const only = flag('--rows') ?? 'all';

const draft = Axis.CURRENT_DRAFT;
const current = Axis.PRESETS[draft];
/** The current draft's variants, each one change. */
const VARIANT_ROWS = Object.entries(Axis.VARIANTS).map(([name, change]) => [`${draft} ${name}`, { ...current, ...change }]);
/** The current draft, and each of its options changed on its own (the variants aside). */
const RULE_ROWS = [
	[draft, current],
	[`${draft} Forcebreak 7`, { ...current, forceTarget: 7 }],
	[`${draft} Forcebreak 10`, { ...current, forceTarget: 10 }],
	[`${draft} cycle limit 16`, { ...current, cycleCap: 16 }],
	[`${draft} cycle limit 32`, { ...current, cycleCap: 32 }],
];
const ROWS_BY_NAME = { variants: VARIANT_ROWS, rules: RULE_ROWS, all: [...VARIANT_ROWS, ...RULE_ROWS.slice(1)] };
const ROWS = ROWS_BY_NAME[only];
if (!ROWS) throw new Error(`No rows named ${only}. Rows: ${Object.keys(ROWS_BY_NAME).join(', ')}.`);

/** A seeded random in [0, 1). */
function mulberry32(a) {
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const sign = side => (side === 'light' ? 1 : -1);
const LABEL = { seed: 'Seed', grow: 'Grow', nuke: 'another Nuke', pull: 'Pull', spin: 'Spin' };

function playOne(seed, options, t) {
	const rng = mulberry32(seed * 7919 + 13);
	let s = Axis.createGame(seed, options);
	const events = [...s.lastEvents];
	const m = { worstForce: { light: 0, dark: 0 } };
	for (let i = 0; i < 3000 && s.phase !== 'game-over'; i++) {
		const me = s.turn;
		let nukes = [];
		if (s.phase === 'act') {
			// A die in hand that couldn't Pull for want of territory.
			for (const d of Axis.heldDice(s, me)) if (Axis.whyNoPull(s, me, d.face)) t.blockedPulls++;
			const legal = Axis.legalActions(s);
			nukes = legal.filter(a => a.type === 'nuke');
			if (nukes.length) t.nukeChances++;
			// A strong chance: a Nuke worth the most a Nuke gives (+2).
			if (nukes.some(a => Axis.nukeForceOf(s, a.target) >= 2)) t.strongChances++;
		}
		const pick = Axis.chooseBotAction(s, rng);
		if (s.phase === 'pick' && pick.type === 'pick') {
			const die = s.dice.find(d => d.id === pick.dieId);
			if (Axis.deniesNuke(s, me, die)) t.nukeDenials++;
		}
		if (nukes.length && pick.type !== 'nuke') {
			// Why the bot passed the Nuke up: what it did instead, and by how much it preferred that.
			t.rejections[LABEL[pick.type]] = (t.rejections[LABEL[pick.type]] ?? 0) + 1;
			const score = a => Axis.evaluate(Axis.applyAction(s, a), me);
			t.rejectGap += score(pick) - Math.max(...nukes.map(score));
			t.rejected++;
		}
		const next = Axis.applyAction(s, pick);
		if (pick.type === 'nuke' && Axis.nukeForceOf(s, pick.target) >= 2) t.strongNukes++;
		if (pick.type === 'nuke') {
			if (next.phase === 'game-over' && next.winner === me && next.winReason === 'forcebreak') t.finishers++;
			else t.midgame++;
		}
		s = next;
		events.push(...s.lastEvents);
		for (const side of ['light', 'dark']) m.worstForce[side] = Math.min(m.worstForce[side], s.force * sign(side));
	}
	return { s, events, m };
}

function tally(name, options) {
	const t = {
		rules: name, games: GAMES, light: 0, dark: 0, draw: 0, forcebreak: 0, atommate: 0, atoms: 0, cycles: 0,
		pulls: 0, pullForce: 0, maxPull: 0, blockedPulls: 0, forceByPull: 0, forceByAtoms: 0, forceByNuke: 0, atomPulls: 0,
		waveBreaks: 0, growsByDie: 0, growsByRay: 0, conducted: 0,
		atomsMade: 0, atomsDowngraded: 0, runesLost: 0, multiWaves: 0, largestWave: 0, passes: 0,
		comebacks: 0, firstLeadWins: 0, atomsAtEnd: 0, brokenSteps: 0,
		nukes: 0, nukeForce: 0, maxNuke: 0, nukeChances: 0, nukeDenials: 0, finishers: 0, midgame: 0,
		rejected: 0, rejectGap: 0, rejections: {}, coresMade: 0, strongChances: 0, strongNukes: 0,
		leadChanges: 0, by8: 0, by12: 0, forceAtEnd: 0,
		spins: 0, doubleSpins: 0,
		seeds: 0, seedAllies: 0, seedTier: { rune: 0, spar: 0, core: 0, atom: 0 },
	};
	for (let seed = 0; seed < GAMES; seed++) {
		const { s, events, m } = playOne(seed, options, t);
		t[s.winner === 'draw' ? 'draw' : s.winner]++;
		if (s.winReason) t[s.winReason]++;
		t.cycles += s.cycle;
		if (s.cycle <= 8) t.by8++;
		if (s.cycle <= 12) t.by12++;
		t.forceAtEnd += Math.abs(s.force);
		// How often the Force changes hands: its side flips (passing through even counts once).
		let side = 0;
		for (const e of events) {
			if (e.type !== 'Force Moved' || e.payload.to === 0) continue;
			const now = Math.sign(e.payload.to);
			if (side && now !== side) t.leadChanges++;
			side = now;
		}
		const atoms = Axis.atomCount(s);
		t.atomsAtEnd += atoms.light + atoms.dark;
		const firstLead = events.find(e => e.type === 'Cycle Started').payload.lead;
		if (s.winner === firstLead) t.firstLeadWins++;
		// A comeback: the winner was 3 or more behind on the Force at some point.
		if (s.winner !== 'draw' && m.worstForce[s.winner] <= -3) t.comebacks++;
		let wave = null;
		const closeWave = () => {
			if (!wave) return;
			if (wave.enemy >= 2) t.multiWaves++;
			t.largestWave = Math.max(t.largestWave, wave.enemy);
			wave = null;
		};
		for (const e of events) {
			const p = e.payload;
			switch (e.type) {
				case 'Wave Fired':
					closeWave();
					wave = { enemy: 0 };
					// The squares its rays passed through: your Cores and Atoms conducting them.
					if (!p.blast) for (const ray of p.rays) t.conducted += Axis.passedThrough(ray);
					break;
				case 'Quadrant Spun':
					closeWave();
					t.spins++;
					if (p.turns === 2) t.doubleSpins++;
					break;
				case 'Dice Pulled':
					closeWave();
					t.pulls++;
					t.pullForce += p.force;
					t.maxPull = Math.max(t.maxPull, p.force);
					break;
				case 'Atom Nuked':
					closeWave();
					t.nukes++;
					t.nukeForce += p.force;
					t.maxNuke = Math.max(t.maxNuke, p.force);
					break;
				case 'Die Used':
				case 'Piece Seeded':
				case 'Die Picked':
					closeWave();
					// A Seed's tier comes from the allies around it; a Seeded Core or Atom is made like a grown one.
					if (e.type === 'Piece Seeded') {
						t.seeds++;
						t.seedAllies += p.allies.length;
						t.seedTier[p.tier]++;
						if (p.tier === 'atom') t.atomsMade++;
						if (p.tier === 'core') t.coresMade++;
					}
					break;
				case 'Piece Hacked':
					t.waveBreaks++;
					if (wave) wave.enemy++;
					if (p.from === 'atom') t.atomsDowngraded++;
					if (!p.to) t.runesLost++;
					break;
				case 'Piece Grown':
					t[p.cause === 'direct' ? 'growsByDie' : 'growsByRay']++;
					if (p.to === 'atom') t.atomsMade++;
					if (p.to === 'core') t.coresMade++;
					break;
				case 'Atom Pulled':
					t.atomPulls++;
					break;
				case 'Force Step Broken':
					t.brokenSteps++;
					break;
				case 'Turn Passed':
					t.passes++;
					break;
				case 'Force Moved': {
					// A Pull's Force Moved has no square; the Atoms a ray reached pull from the wave's.
					const steps = Math.abs(p.to - p.from);
					if (p.cause === 'nuke') t.forceByNuke += steps;
					else if (p.position) t.forceByAtoms += steps;
					else t.forceByPull += steps;
					break;
				}
			}
		}
		closeWave();
	}
	return t;
}

const pct = (n, of) => (of ? `${Math.round((100 * n) / of)}%` : '–');
const per = (n, of) => (n / of).toFixed(1);
const per2 = (n, of) => (n / of).toFixed(2);
const table = (head, rows) => {
	console.log(`| ${head.join(' | ')} |\n| ${head.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`);
	for (const r of rows) console.log(`| ${r.join(' | ')} |`);
	console.log('');
};

const results = [];
const started = Date.now();
for (const [name, options] of ROWS) {
	results.push(tally(name, options));
	process.stderr.write(`${name}: ${((Date.now() - started) / 1000).toFixed(0)}s\n`);
}

table(
	['Rules', 'Light', 'Dark', 'Draw', 'Forcebreak', 'Atommate', 'Most Atoms', 'Cycles', 'First lead wins', 'Comebacks'],
	results.map(t => [t.rules, t.light, t.dark, t.draw, pct(t.forcebreak, t.games), pct(t.atommate, t.games), pct(t.atoms, t.games), per(t.cycles, t.games), pct(t.firstLeadWins, t.games), pct(t.comebacks, t.games)])
);
table(
	['Rules', 'Nuke chances (+2)', 'Nukes (+2)', 'Taken (of +2 chances)', 'Avg Nuke', 'Max', 'Finishers / midgame', 'Steps broken', 'Denied in pick (+2)', 'Instead of a Nuke (share, avg preference)'],
	results.map(t => {
		const reasons = Object.entries(t.rejections)
			.sort((a, b) => b[1] - a[1])
			.slice(0, 3)
			.map(([k, n]) => `${k} ${pct(n, t.rejected)}`)
			.join(', ');
		return [
			t.rules,
			`${per2(t.nukeChances, t.games)} (${per2(t.strongChances, t.games)})`,
			`${per2(t.nukes, t.games)} (${per2(t.strongNukes, t.games)})`,
			pct(t.strongNukes, t.strongChances),
			t.nukes ? (t.nukeForce / t.nukes).toFixed(2) : '–',
			t.maxNuke || '–',
			`${t.finishers} / ${t.midgame}`,
			per2(t.brokenSteps, t.games),
			per2(t.nukeDenials, t.games),
			t.rejected ? `${reasons} (+${(t.rejectGap / t.rejected).toFixed(1)})` : '–',
		];
	})
);
table(
	['Rules', 'Pulls', 'Avg Pull', 'Blocked Pulls', 'Atoms pulled', 'Force: Pull / Atoms / Nuke', 'Passes'],
	results.map(t => [t.rules, per(t.pulls, t.games), t.pulls ? (t.pullForce / t.pulls).toFixed(2) : '–', per(t.blockedPulls, t.games), per(t.atomPulls, t.games), `${per(t.forceByPull, t.games)} / ${per(t.forceByAtoms, t.games)} / ${per(t.forceByNuke, t.games)}`, per(t.passes, t.games)])
);
table(
	['Rules', 'Grows (die / ray)', 'Squares conducted', 'Hacks', 'Cores made', 'Atoms made', 'Atoms downgraded', 'Runes lost', 'Multi-target waves', 'Largest wave', 'Atoms at end'],
	results.map(t => [t.rules, `${per(t.growsByDie, t.games)} / ${per(t.growsByRay, t.games)}`, per(t.conducted, t.games), per(t.waveBreaks, t.games), per(t.coresMade, t.games), per(t.atomsMade, t.games), per(t.atomsDowngraded, t.games), per(t.runesLost, t.games), per(t.multiWaves, t.games), t.largestWave, per(t.atomsAtEnd, t.games)])
);
table(
	['Rules', 'A game: Seeds / Grows', 'Spins (double)', 'Pulls', 'Nukes', 'Passes', 'Force changes hands', 'Force at the end', 'Over by cycle 8 / 12', 'Light of decided', 'First lead of decided'],
	results.map(t => {
		const decided = t.light + t.dark;
		return [t.rules, `${per(t.seeds, t.games)} / ${per(t.growsByDie, t.games)}`, `${per(t.spins, t.games)} (${per2(t.doubleSpins, t.games)})`, per(t.pulls, t.games), per2(t.nukes, t.games), per(t.passes, t.games), per(t.leadChanges, t.games), per(t.forceAtEnd, t.games), `${pct(t.by8, t.games)} / ${pct(t.by12, t.games)}`, pct(t.light, decided), pct(t.firstLeadWins, decided)];
	})
);
// Seeds, by the tier they made, and the allies each drew on.
table(
	['Rules', 'Seeds a game', 'Rune / Spar / Core / Atom', 'Allies a Seed'],
	results.map(t => [t.rules, per(t.seeds, t.games), ['rune', 'spar', 'core', 'atom'].map(k => pct(t.seedTier[k], t.seeds)).join(' / '), t.seeds ? per2(t.seedAllies, t.seeds) : '–'])
);
if (jsonOut) require('fs').writeFileSync(jsonOut, JSON.stringify(results, null, 2));
