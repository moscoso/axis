// Bot-versus-bot games under each rule set, with the numbers the v3.11 rulebook reports.
// Usage (after `npm run build` in models): node models/scripts/simulate.cjs [games per row] [--json out.json]
const { Axis } = require('../dist');

const GAMES = Number(process.argv[2]) || 150;
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;

const ROWS = [
	['v3.10', Axis.PRESETS['v3.10']],
	...Object.entries(Axis.VARIANTS).map(([name, change]) => [`v3.11 ${name}`, { ...Axis.PRESETS['v3.11'], ...change }]),
	['v3.11 population Pull', { ...Axis.PRESETS['v3.11'], pull: 'population' }],
	['v3.11 Gem Cast on', { ...Axis.PRESETS['v3.11'], gemCast: true }],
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

function playOne(seed, options) {
	const rng = mulberry32(seed * 7919 + 13);
	let s = Axis.createGame(seed, options);
	const events = [...s.lastEvents];
	const m = { blockedPulls: 0, worstForce: { light: 0, dark: 0 } };
	for (let i = 0; i < 3000 && s.phase !== 'game-over'; i++) {
		if (s.phase === 'act') {
			// A die in hand that couldn't Pull for want of territory (not for having Pulled already).
			for (const d of Axis.heldDice(s, s.turn)) {
				const why = Axis.whyNoPull(s, s.turn, d.face);
				if (why && !why.startsWith('You have already')) m.blockedPulls++;
			}
		}
		s = Axis.applyAction(s, Axis.chooseBotAction(s, rng));
		events.push(...s.lastEvents);
		for (const side of ['light', 'dark']) m.worstForce[side] = Math.min(m.worstForce[side], s.force * sign(side));
	}
	return { s, events, m };
}

function tally(name, options) {
	const t = {
		rules: name, games: GAMES, light: 0, dark: 0, draw: 0, forcebreak: 0, atommate: 0, atoms: 0, cycles: 0,
		pulls: 0, pullForce: 0, maxPull: 0, blockedPulls: 0, forceByPull: 0, forceByWarp: 0, forceByCombat: 0,
		dieAttacks: 0, pulseCracks: 0, pulseBreaks: 0, dieCracks: 0, dieBreaks: 0, heals: 0, evolvesByDie: 0, evolvesByRay: 0,
		atomsMade: 0, atomsDowngraded: 0, runesLost: 0, multiPulses: 0, largestPulse: 0, conducted: 0, passes: 0, warps: 0,
		comebacks: 0, firstLeadWins: 0, atomsAtEnd: 0,
	};
	for (let seed = 0; seed < GAMES; seed++) {
		const { s, events, m } = playOne(seed, options);
		t[s.winner === 'draw' ? 'draw' : s.winner]++;
		if (s.winReason) t[s.winReason]++;
		t.cycles += s.cycle;
		t.blockedPulls += m.blockedPulls;
		const atoms = Axis.atomCount(s);
		t.atomsAtEnd += atoms.light + atoms.dark;
		const firstLead = events.find(e => e.type === 'Cycle Started').payload.lead;
		if (s.winner === firstLead) t.firstLeadWins++;
		// A comeback: the winner was 3 or more behind on the Force at some point.
		if (s.winner !== 'draw' && m.worstForce[s.winner] <= -3) t.comebacks++;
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
				case 'Die Used':
				case 'Piece Cast':
				case 'Piece Warped':
				case 'Die Drafted':
					closePulse();
					if (e.type === 'Die Used' && p.use === 'attack') t.dieAttacks++;
					if (e.type === 'Piece Warped') t.warps++;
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
					break;
				case 'Turn Passed':
					t.passes++;
					break;
				case 'Force Moved': {
					const steps = Math.abs(p.to - p.from);
					if (p.cause === 'pull') t.forceByPull += steps;
					else if (p.cause === 'warp') t.forceByWarp += steps;
					else t.forceByCombat += steps;
					break;
				}
			}
		}
		closePulse();
	}
	return t;
}

const pct = (n, of) => `${Math.round((100 * n) / of)}%`;
const per = (n, of) => (n / of).toFixed(1);
const results = [];
const started = Date.now();
for (const [name, options] of ROWS) {
	const t = tally(name, options);
	results.push(t);
	process.stderr.write(`${name}: ${((Date.now() - started) / 1000).toFixed(0)}s\n`);
}

const head = ['Rules', 'Light', 'Dark', 'Draw', 'Forcebreak', 'Atommate', 'Most Atoms', 'Cycles', 'First lead wins', 'Comebacks'];
console.log(`| ${head.join(' | ')} |\n| ${head.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`);
for (const t of results) {
	console.log(`| ${[t.rules, t.light, t.dark, t.draw, pct(t.forcebreak, t.games), pct(t.atommate, t.games), pct(t.atoms, t.games), per(t.cycles, t.games), pct(t.firstLeadWins, t.games), pct(t.comebacks, t.games)].join(' | ')} |`);
}
console.log('');
const head2 = ['Rules', 'Pulls', 'Avg Pull', 'Max Pull', 'Blocked Pulls', 'Force: Pull / Warp / combat', 'Warps', 'Passes'];
console.log(`| ${head2.join(' | ')} |\n| ${head2.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`);
for (const t of results) {
	console.log(`| ${[t.rules, per(t.pulls, t.games), t.pulls ? (t.pullForce / t.pulls).toFixed(2) : '–', t.maxPull, per(t.blockedPulls, t.games), `${per(t.forceByPull, t.games)} / ${per(t.forceByWarp, t.games)} / ${per(t.forceByCombat, t.games)}`, per(t.warps, t.games), per(t.passes, t.games)].join(' | ')} |`);
}
console.log('');
const head3 = ['Rules', 'Die attacks', 'Cracks (die / pulse)', 'Breaks (die / pulse)', 'Heals', 'Evolves (die / ray)', 'Atoms made', 'Atoms downgraded', 'Runes lost', 'Multi-target pulses', 'Largest pulse', 'Rays conducted', 'Atoms at end'];
console.log(`| ${head3.join(' | ')} |\n| ${head3.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`);
for (const t of results) {
	console.log(`| ${[t.rules, per(t.dieAttacks, t.games), `${per(t.dieCracks, t.games)} / ${per(t.pulseCracks, t.games)}`, `${per(t.dieBreaks, t.games)} / ${per(t.pulseBreaks, t.games)}`, per(t.heals, t.games), `${per(t.evolvesByDie, t.games)} / ${per(t.evolvesByRay, t.games)}`, per(t.atomsMade, t.games), per(t.atomsDowngraded, t.games), per(t.runesLost, t.games), per(t.multiPulses, t.games), t.largestPulse, per(t.conducted, t.games), per(t.atomsAtEnd, t.games)].join(' | ')} |`);
}
if (jsonOut) require('fs').writeFileSync(jsonOut, JSON.stringify(results, null, 2));
