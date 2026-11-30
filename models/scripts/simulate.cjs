// Bot-versus-bot games under each rule set, with the numbers the rulebooks report.
// Usage (after `npm run build` in models):
//   node models/scripts/simulate.cjs [games per row] [--rows all|rules|v316|v315|playtest|pull|population|fours|drift|start|limit|split] [--json out.json]
const { Axis } = require('../dist');

const args = process.argv.slice(2);
const GAMES = Number(args.find(a => /^\d+$/.test(a))) || 150;
const flag = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const jsonOut = flag('--json');
const only = flag('--rows') ?? 'all';

const draft = Axis.CURRENT_DRAFT;
const current = Axis.PRESETS[draft];
/** The current draft, and each of its rules changed on its own. */
const RULE_ROWS = [
	[draft, current],
	[`${draft} + rays lift lower tiers only`, { ...current, plusReach: 'lower' }],
	[`${draft} × rays reach any tier`, { ...current, waveReach: 'any' }],
	[`${draft} three tiers`, { ...current, tiers: 3 }],
	[`${draft} cycle limit 20`, { ...current, cycleCap: 20 }],
	[`${draft} no wrapping`, { ...current, wrapWaves: false }],
];
/** The studies below were run on v3.14 (Seed a Rune that waves, Warp, whole waves). */
const v314 = Axis.PRESETS['v3.14'];
/** The Pull: the draft's (counting tiers, at most 3), its cap, and what it replaced. */
const PULL_ROWS = [
	[`v3.14 (Pull counts tiers, up to 3)`, v314],
	[`v3.14 Pull up to 2`, { ...v314, pullCap: 2 }],
	[`v3.14 Pull up to 4`, { ...v314, pullCap: 4 }],
	[`v3.14 Pull up to 5`, { ...v314, pullCap: 5 }],
	[`v3.14 Pull up to 4, Force to win 10`, { ...v314, pullCap: 4, forceTarget: 10 }],
	[`v3.14 Pull counts pieces, up to 4 (before)`, { ...v314, pullTiers: false, pullCap: 4 }],
	[`v3.14 Force per Hack`, { ...v314, hackForce: 1 }],
];
/** A Pull by population: your pieces on the die's element, each 1 whatever its tier, less nothing of theirs. */
const POPULATION_ROWS = [
	['v3.14 (Pull counts tiers, less theirs, up to 3)', v314],
	['Population, up to 4', { ...v314, pull: 'population', pullTiers: false, pullCap: 4 }],
	['Population, up to 3', { ...v314, pull: 'population', pullTiers: false, pullCap: 3 }],
	['Population, up to 2', { ...v314, pull: 'population', pullTiers: false, pullCap: 2 }],
	['Population, up to 4, Wild on your best element', { ...v314, pull: 'population', pullTiers: false, pullCap: 4, wildPull: 'best' }],
	['Population counting tiers, up to 3', { ...v314, pull: 'population', pullCap: 3 }],
];
/** No arbitrary cap: a Pull free (16) or at most 4, against Forcebreak at 9, 12 and 16. */
const FOURS_ROWS = [
	[`v3.14 (cap 3, Forcebreak 9)`, v314],
	['No cap, Forcebreak 9', { ...v314, pullCap: 16 }],
	['No cap, Forcebreak 12', { ...v314, pullCap: 16, forceTarget: 12 }],
	['No cap, Forcebreak 16', { ...v314, pullCap: 16, forceTarget: 16 }],
	['Cap 4, Forcebreak 9', { ...v314, pullCap: 4 }],
	['Cap 4, Forcebreak 12', { ...v314, pullCap: 4, forceTarget: 12 }],
	['Cap 4, Forcebreak 16', { ...v314, pullCap: 4, forceTarget: 16 }],
];
/** A passive Pull, the board's drift at each cycle's end, with a Pull by pieces (no cap: an element has four squares) or tiers; Forcebreak at 9 or less. */
const pieces = { ...v314, pullTiers: false, pullCap: 16 };
const DRIFT_ROWS = [
	[`v3.14 (Pull by tiers, cap 3; no drift)`, v314],
	['Pull by pieces, no drift', pieces],
	['Pull by pieces, drift 1 to more Atoms', { ...pieces, drift: 'atom-lead' }],
	['Pull by pieces, drift by Atoms ahead', { ...pieces, drift: 'atoms' }],
	['Pull by pieces, drift by pieces ahead', { ...pieces, drift: 'pieces' }],
	['Pull by pieces, drift by Atoms ahead, Forcebreak 8', { ...pieces, drift: 'atoms', forceTarget: 8 }],
	['Pull by pieces, drift 1 to more Atoms, Forcebreak 8', { ...pieces, drift: 'atom-lead', forceTarget: 8 }],
	['Pull by tiers, no cap, drift 1 to more Atoms', { ...v314, pullCap: 16, drift: 'atom-lead' }],
];
/** The start: an Atom each (the draft), or an Atom and a Rune each; random or mirrored; and a random first lead. */
const START_ROWS = [
	['v3.14 (an Atom each)', v314],
	['An Atom and a Rune each', { ...v314, startRune: true }],
	['An Atom and a Rune each, mirrored', { ...v314, startRune: true, startAtoms: 'mirrored' }],
	['An Atom each, random first lead', { ...v314, firstLead: 'random' }],
	['An Atom and a Rune each, random first lead', { ...v314, startRune: true, firstLead: 'random' }],
];
/** Grow, Hack and Pull once a cycle (`moveLimit`): each of them once, or one of the three. */
const LIMIT_ROWS = [
	['v3.14 (only the Pull once a cycle)', v314],
	['Grow, Hack and Pull each once a cycle', { ...v314, moveLimit: 'each' }],
	['One Grow, Hack or Pull a cycle', { ...v314, moveLimit: 'one' }],
];
/** Split waves: a Seed, Grow or Warp sends + rays, a Hack × rays from your own piece; with and without the once-a-cycle limits. */
const SPLIT_ROWS = [
	['v3.14 (whole waves)', v314],
	['Split waves', { ...v314, waves: 'split' }],
	['Split waves, Grow, Hack and Pull each once a cycle', { ...v314, waves: 'split', moveLimit: 'each' }],
	['Split waves, one Grow, Hack or Pull a cycle', { ...v314, waves: 'split', moveLimit: 'one' }],
];
/** v3.15 (Grow and Hack as + and − energy, each once a cycle, a Nuke on any piece, rays beside their source) against v3.14, and its rules changed one at a time. */
const v315 = Axis.PRESETS['v3.15'];
/** v3.15 as first drafted: Grow, Hack and Pull once a cycle each, a Pull less theirs, rays kept off the edges, Forcebreak 9, random regions. */
const first = { ...v315, forceTarget: 9, layout: 'random', pull: 'advantage', pullCap: 16, pullLimit: 'cycle', moveLimit: 'each', wrapWaves: false };
const V315_ROWS = [
	['v3.14', v314],
	['v3.15 first form', first],
	['v3.15 first form, rays wrap round the edges', { ...first, wrapWaves: true }],
	['v3.15 first form, rays along their lines', { ...first, rayReach: 'line', wrapWaves: true }],
	['v3.15 first form, no once-a-cycle limit', { ...first, moveLimit: 'none' }],
	['v3.15 first form, × reaches the struck tier or lower', { ...first, waveReach: 'equal' }],
	['v3.15 first form, Forcebreak 8', { ...first, forceTarget: 8 }],
	['v3.15 first form, random first lead', { ...first, firstLead: 'random' }],
];
/** The playtest setup that became v3.15's default (Forcebreak 8, a Pull by population, at most 4, with every die, no once-a-cycle limit, rays round the edges, quadrant regions), against v3.15's first form, and its rules changed back one at a time. */
const yours = v315;
const PLAYTEST_ROWS = [
	['v3.15 first form', first],
	['v3.15', yours],
	['Playtest, random regions', { ...yours, layout: 'random' }],
	['Playtest, Grow, Hack, Pull once a cycle each', { ...yours, moveLimit: 'each', pullLimit: 'cycle' }],
	['Playtest, Pull once a cycle', { ...yours, pullLimit: 'cycle' }],
	['Playtest, Pull less theirs (advantage)', { ...yours, pull: 'advantage' }],
	['Playtest, no wrapping', { ...yours, wrapWaves: false }],
	['Playtest, Forcebreak 9', { ...yours, forceTarget: 9 }],
	['Playtest, random first lead', { ...yours, firstLead: 'random' }],
];
/** v3.16's Seed (a new piece, its tier by your pieces around it, no rays) against v3.15 (a Grow on an empty square: a Rune and its + rays), with its variants. */
const V316_ROWS = [
	['v3.15', v315],
	[draft, current],
	[`${draft} F · Contested`, { ...current, seedCount: 'difference' }],
	[`${draft} G · Warp`, { ...current, warpSquares: 'any' }],
	[`${draft} H · Warp, not theirs`, { ...current, warpSquares: 'not-theirs' }],
	[`${draft} B · Readable (no wrapping)`, { ...current, wrapWaves: false }],
	[`${draft} C · Controlled`, { ...current, moveLimit: 'each', pullLimit: 'cycle' }],
];
const ROWS =
	only === 'v316'
		? V316_ROWS
		: only === 'playtest'
		? PLAYTEST_ROWS
		: only === 'v315'
		? V315_ROWS
		: only === 'split'
		? SPLIT_ROWS
		: only === 'limit'
		? LIMIT_ROWS
		: only === 'start'
		? START_ROWS
		: only === 'drift'
		? DRIFT_ROWS
		: only === 'fours'
		? FOURS_ROWS
		: only === 'population'
		? POPULATION_ROWS
		: only === 'pull'
		? PULL_ROWS
		: only === 'rules'
		? RULE_ROWS
		: [
				...Object.entries(Axis.VARIANTS).map(([name, change]) => [`${draft} ${name}`, { ...current, ...change }]),
				[`${draft} Force to win 8`, { ...current, forceTarget: 8 }],
				[`${draft} Force to win 10`, { ...current, forceTarget: 10 }],
				...RULE_ROWS.slice(1),
			];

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
const LABEL = { seed: 'Seed', 'seed-spar': 'Spar Seed', grow: 'Grow', hack: 'Hack', warp: 'Warp', nuke: 'another Nuke', pull: 'Pull' };

function playOne(seed, options, t) {
	const rng = mulberry32(seed * 7919 + 13);
	let s = Axis.createGame(seed, options);
	const events = [...s.lastEvents];
	const m = { worstForce: { light: 0, dark: 0 } };
	for (let i = 0; i < 3000 && s.phase !== 'game-over'; i++) {
		const me = s.turn;
		let nukes = [];
		if (s.phase === 'act') {
			// A die in hand that couldn't Pull for want of territory (not for having Pulled already).
			for (const d of Axis.heldDice(s, me)) {
				const why = Axis.whyNoPull(s, me, d.face);
				if (why && !why.startsWith('You have already')) t.blockedPulls++;
			}
			const legal = Axis.legalActions(s);
			nukes = legal.filter(a => a.type === 'nuke');
			if (nukes.length) t.nukeChances++;
			// A strong chance: a Nuke worth +3 or more.
			if (nukes.some(a => Axis.nukeForceOf(s, me, a.target) >= 3)) t.strongChances++;
			if (legal.some(a => a.type === 'warp')) t.warpChances++;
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
		if (pick.type === 'nuke' && Axis.nukeForceOf(s, me, pick.target) >= 3) t.strongNukes++;
		if (pick.type === 'nuke') {
			if (next.phase === 'game-over' && next.winner === me && next.winReason === 'forcebreak') t.finishers++;
			else t.midgame++;
		}
		if (pick.type === 'warp' && next.phase === 'game-over' && next.winReason === 'atommate') t.warpMates++;
		s = next;
		events.push(...s.lastEvents);
		for (const side of ['light', 'dark']) m.worstForce[side] = Math.min(m.worstForce[side], s.force * sign(side));
	}
	return { s, events, m };
}

function tally(name, options) {
	const t = {
		rules: name, games: GAMES, light: 0, dark: 0, draw: 0, forcebreak: 0, atommate: 0, atoms: 0, cycles: 0,
		pulls: 0, pullForce: 0, maxPull: 0, blockedPulls: 0, forceByPull: 0, forceByNuke: 0, forceByCombat: 0,
		dieHacks: 0, waveChips: 0, waveBreaks: 0, dieChips: 0, dieBreaks: 0, heals: 0, growsByDie: 0, growsByRay: 0,
		atomsMade: 0, atomsDowngraded: 0, runesLost: 0, multiWaves: 0, largestWave: 0, conducted: 0, passes: 0, warps: 0,
		comebacks: 0, firstLeadWins: 0, atomsAtEnd: 0,
		nukes: 0, nukeForce: 0, maxNuke: 0, nukeChances: 0, nukeDenials: 0, finishers: 0, midgame: 0,
		rejected: 0, rejectGap: 0, rejections: {}, coresMade: 0, warpMates: 0, warpsAcross: 0, strongChances: 0, strongNukes: 0, warpChances: 0,
		undone: 0, hitBack: 0, growEmpty: 0, growPiece: 0, leadChanges: 0, by8: 0, by12: 0, forceAtEnd: 0,
		seeds: 0, seedAllies: 0, seedTier: { rune: 0, spar: 0, core: 0, atom: 0 },
		squareWarps: 0,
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
		const elementAt = p => s.board[p.row][p.col].element;
		let wave = null;
		const closeWave = () => {
			if (!wave) return;
			if (wave.enemy >= 2) t.multiWaves++;
			t.largestWave = Math.max(t.largestWave, wave.enemy);
			wave = null;
		};
		// A die's Hack its owner Grows straight back on their next turn, and whether that reply also Hacks the hacker.
		let pending = [];
		let reply = null;
		for (const e of events) {
			const p = e.payload;
			if (e.type === 'Turn Started' && p.phase === 'act') {
				reply = null;
				pending = pending.filter(h => !h.seen);
				for (const h of pending) if (h.owner === p.player) h.seen = true;
			} else if (e.type === 'Piece Hacked') {
				const key = p.position.row * 4 + p.position.col;
				if (reply && p.owner === reply.hacker && !reply.hit) {
					t.hitBack++;
					reply.hit = true;
				}
				pending = pending.filter(h => h.key !== key || p.to);
				if (p.cause === 'direct' && p.to) pending.push({ key, owner: p.owner, hacker: p.player, seen: false });
			} else if (e.type === 'Piece Grown') {
				const key = p.position.row * 4 + p.position.col;
				const h = pending.find(x => x.key === key && x.owner === p.player && x.seen);
				if (h) {
					t.undone++;
					pending = pending.filter(x => x !== h);
					reply = { hacker: h.hacker, hit: false };
				}
			}
			switch (e.type) {
				case 'Wave Fired':
					closeWave();
					wave = { enemy: 0 };
					t.conducted += p.rays.filter(r => Axis.atomsPassed(r) > 0).length;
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
				case 'Square Warped':
					closeWave();
					t.squareWarps++;
					break;
				case 'Atom Warped':
					closeWave();
					t.warps++;
					if (elementAt(p.from) !== elementAt(p.to)) t.warpsAcross++;
					break;
				case 'Die Used':
				case 'Piece Seeded':
				case 'Die Picked':
					closeWave();
					if (e.type === 'Piece Seeded' && p.grow) t.growEmpty++;
					// v3.16's Seed: its tier by the allies around it; a Seeded Core or Atom is made like a grown one.
					if (e.type === 'Piece Seeded' && p.allies) {
						t.seeds++;
						t.seedAllies += p.allies.length;
						t.seedTier[p.tier]++;
						if (p.tier === 'atom') t.atomsMade++;
						if (p.tier === 'core') t.coresMade++;
					}
					if (e.type === 'Die Used' && p.use === 'hack') t.dieHacks++;
					break;
				case 'Piece Chipped':
					if (p.cause === 'wave') { t.waveChips++; if (wave) wave.enemy++; } else t.dieChips++;
					break;
				case 'Piece Hacked':
					if (p.cause === 'wave') { t.waveBreaks++; if (wave) wave.enemy++; } else t.dieBreaks++;
					if (p.from === 'atom') t.atomsDowngraded++;
					if (!p.to) t.runesLost++;
					break;
				case 'Piece Healed':
					t.heals++;
					break;
				case 'Piece Grown':
					if (p.cause === 'direct') t.growPiece++;
					t[p.cause === 'direct' ? 'growsByDie' : 'growsByRay']++;
					if (p.to === 'atom') t.atomsMade++;
					if (p.to === 'core') t.coresMade++;
					break;
				case 'Turn Passed':
					t.passes++;
					break;
				case 'Force Moved': {
					const steps = Math.abs(p.to - p.from);
					if (p.cause === 'pull') t.forceByPull += steps;
					else if (p.cause === 'nuke') t.forceByNuke += steps;
					else t.forceByCombat += steps;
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
	['Rules', 'Nuke chances (+3 or more)', 'Nukes (+3 or more)', 'Taken (of +3 chances)', 'Avg Nuke', 'Max', 'Finishers / midgame', 'Denied in pick (+3)', 'Instead of a Nuke (share, avg preference)', 'Warp chances', 'Warps (across elements)', 'Warp Atommates'],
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
			per2(t.nukeDenials, t.games),
			t.rejected ? `${reasons} (+${(t.rejectGap / t.rejected).toFixed(1)})` : '–',
			per(t.warpChances, t.games),
			`${per2(t.warps, t.games)} (${per2(t.warpsAcross, t.games)})`,
			t.warpMates,
		];
	})
);
table(
	['Rules', 'Pulls', 'Avg Pull', 'Blocked Pulls', 'Force: Pull / Nuke / combat', 'Passes'],
	results.map(t => [t.rules, per(t.pulls, t.games), t.pulls ? (t.pullForce / t.pulls).toFixed(2) : '–', per(t.blockedPulls, t.games), `${per(t.forceByPull, t.games)} / ${per(t.forceByNuke, t.games)} / ${per(t.forceByCombat, t.games)}`, per(t.passes, t.games)])
);
table(
	['Rules', 'Die hacks', 'Grown straight back (hitting the hacker)', 'Chips (die / wave)', 'Breaks (die / wave)', 'Heals', 'Grows (die / ray)', 'Cores made', 'Atoms made', 'Atoms downgraded', 'Runes lost', 'Multi-target waves', 'Largest wave', 'Rays conducted', 'Atoms at end'],
	results.map(t => [t.rules, per(t.dieHacks, t.games), `${pct(t.undone, t.dieBreaks)} (${pct(t.hitBack, t.undone)})`, `${per(t.dieChips, t.games)} / ${per(t.waveChips, t.games)}`, `${per(t.dieBreaks, t.games)} / ${per(t.waveBreaks, t.games)}`, per(t.heals, t.games), `${per(t.growsByDie, t.games)} / ${per(t.growsByRay, t.games)}`, per(t.coresMade, t.games), per(t.atomsMade, t.games), per(t.atomsDowngraded, t.games), per(t.runesLost, t.games), per(t.multiWaves, t.games), t.largestWave, per(t.conducted, t.games), per(t.atomsAtEnd, t.games)])
);
table(
	['Rules', 'A game: Seeds or Grows on empty / Grows on pieces', 'Hacks', 'Pulls', 'Nukes', 'Passes', 'Force changes hands', 'Force at the end', 'Over by cycle 8 / 12', 'Light of decided', 'First lead of decided'],
	results.map(t => {
		const decided = t.light + t.dark;
		return [t.rules, `${per(t.growEmpty + t.seeds, t.games)} / ${per(t.growPiece, t.games)}`, per(t.dieHacks, t.games), per(t.pulls, t.games), per2(t.nukes, t.games), per(t.passes, t.games), per(t.leadChanges, t.games), per(t.forceAtEnd, t.games), `${pct(t.by8, t.games)} / ${pct(t.by12, t.games)}`, pct(t.light, decided), pct(t.firstLeadWins, decided)];
	})
);
// Warps of a square (variants G and H): how many a game.
if (results.some(t => t.squareWarps)) {
	table(['Rules', 'Warps a game'], results.filter(t => t.squareWarps).map(t => [t.rules, per(t.squareWarps, t.games)]));
}
// v3.16's Seeds, by the tier they made, and the allies each drew on.
if (results.some(t => t.seeds)) {
	table(
		['Rules', 'Seeds a game', 'Rune / Spar / Core / Atom', 'Allies a Seed'],
		results.filter(t => t.seeds).map(t => [t.rules, per(t.seeds, t.games), ['rune', 'spar', 'core', 'atom'].map(k => pct(t.seedTier[k], t.seeds)).join(' / '), per2(t.seedAllies, t.seeds)])
	);
}
if (jsonOut) require('fs').writeFileSync(jsonOut, JSON.stringify(results, null, 2));
