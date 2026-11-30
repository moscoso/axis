// Bot-versus-bot games under each rule set, with the numbers the rulebooks report.
// Usage (after `npm run build` in models):
//   node models/scripts/simulate.cjs [games per row] [--rows all|rules] [--json out.json]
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
	[`${draft} × rays reach any tier`, { ...current, pulseReach: 'any' }],
	[`${draft} three tiers`, { ...current, tiers: 3 }],
	[`${draft} cycle limit 20`, { ...current, cycleCap: 20 }],
	[`${draft} no wrapping`, { ...current, wrapPulses: false }],
];
const ROWS =
	only === 'rules'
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
const LABEL = { 'cast-rune': 'Cast', 'cast-gem': 'Spar Cast', evolve: 'Evolve', attack: 'Attack', warp: 'Warp', nuke: 'another Nuke', pull: 'Pull' };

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
		if (s.phase === 'draft' && pick.type === 'draft') {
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
		dieAttacks: 0, pulseCracks: 0, pulseBreaks: 0, dieCracks: 0, dieBreaks: 0, heals: 0, evolvesByDie: 0, evolvesByRay: 0,
		atomsMade: 0, atomsDowngraded: 0, runesLost: 0, multiPulses: 0, largestPulse: 0, conducted: 0, passes: 0, warps: 0,
		comebacks: 0, firstLeadWins: 0, atomsAtEnd: 0,
		nukes: 0, nukeForce: 0, maxNuke: 0, nukeChances: 0, nukeDenials: 0, finishers: 0, midgame: 0,
		rejected: 0, rejectGap: 0, rejections: {}, coresMade: 0, warpMates: 0, warpsAcross: 0, strongChances: 0, strongNukes: 0, warpChances: 0,
	};
	for (let seed = 0; seed < GAMES; seed++) {
		const { s, events, m } = playOne(seed, options, t);
		t[s.winner === 'draw' ? 'draw' : s.winner]++;
		if (s.winReason) t[s.winReason]++;
		t.cycles += s.cycle;
		const atoms = Axis.atomCount(s);
		t.atomsAtEnd += atoms.light + atoms.dark;
		const firstLead = events.find(e => e.type === 'Cycle Started').payload.lead;
		if (s.winner === firstLead) t.firstLeadWins++;
		// A comeback: the winner was 3 or more behind on the Force at some point.
		if (s.winner !== 'draw' && m.worstForce[s.winner] <= -3) t.comebacks++;
		const elementAt = p => s.board[p.row][p.col].element;
		let pulse = null;
		const closePulse = () => {
			if (!pulse) return;
			if (pulse.enemy >= 2) t.multiPulses++;
			t.largestPulse = Math.max(t.largestPulse, pulse.enemy);
			pulse = null;
		};
		for (const e of events) {
			const p = e.payload;
			switch (e.type) {
				case 'Pulse Fired':
					closePulse();
					pulse = { enemy: 0 };
					t.conducted += p.rays.filter(r => Axis.atomsPassed(r) > 0).length;
					break;
				case 'Dice Pulled':
					closePulse();
					t.pulls++;
					t.pullForce += p.force;
					t.maxPull = Math.max(t.maxPull, p.force);
					break;
				case 'Atom Nuked':
					closePulse();
					t.nukes++;
					t.nukeForce += p.force;
					t.maxNuke = Math.max(t.maxNuke, p.force);
					break;
				case 'Atom Warped':
					closePulse();
					t.warps++;
					if (elementAt(p.from) !== elementAt(p.to)) t.warpsAcross++;
					break;
				case 'Die Used':
				case 'Piece Cast':
				case 'Die Drafted':
					closePulse();
					if (e.type === 'Die Used' && p.use === 'attack') t.dieAttacks++;
					break;
				case 'Piece Cracked':
					if (p.cause === 'pulse') { t.pulseCracks++; if (pulse) pulse.enemy++; } else t.dieCracks++;
					break;
				case 'Piece Attacked':
					if (p.cause === 'pulse') { t.pulseBreaks++; if (pulse) pulse.enemy++; } else t.dieBreaks++;
					if (p.from === 'atom') t.atomsDowngraded++;
					if (!p.to) t.runesLost++;
					break;
				case 'Piece Healed':
					t.heals++;
					break;
				case 'Piece Evolved':
					t[p.cause === 'direct' ? 'evolvesByDie' : 'evolvesByRay']++;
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
		closePulse();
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
	['Rules', 'Nuke chances (+3 or more)', 'Nukes (+3 or more)', 'Taken (of +3 chances)', 'Avg Nuke', 'Max', 'Finishers / midgame', 'Denied in draft (+3)', 'Instead of a Nuke (share, avg preference)', 'Warp chances', 'Warps (across elements)', 'Warp Atommates'],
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
	['Rules', 'Die attacks', 'Cracks (die / pulse)', 'Breaks (die / pulse)', 'Heals', 'Evolves (die / ray)', 'Cores made', 'Atoms made', 'Atoms downgraded', 'Runes lost', 'Multi-target pulses', 'Largest pulse', 'Rays conducted', 'Atoms at end'],
	results.map(t => [t.rules, per(t.dieAttacks, t.games), `${per(t.dieCracks, t.games)} / ${per(t.pulseCracks, t.games)}`, `${per(t.dieBreaks, t.games)} / ${per(t.pulseBreaks, t.games)}`, per(t.heals, t.games), `${per(t.evolvesByDie, t.games)} / ${per(t.evolvesByRay, t.games)}`, per(t.coresMade, t.games), per(t.atomsMade, t.games), per(t.atomsDowngraded, t.games), per(t.runesLost, t.games), per(t.multiPulses, t.games), t.largestPulse, per(t.conducted, t.games), per(t.atomsAtEnd, t.games)])
);
if (jsonOut) require('fs').writeFileSync(jsonOut, JSON.stringify(results, null, 2));
