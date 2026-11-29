// Generates the Meridian placeholder sound cues as 16-bit mono WAV files, from
// sine tones and seeded noise only, so the output is the same on every run.
// Usage (from pwa/): node scripts/gen-meridian-sounds.mjs public/sounds/meridian [cue …]
// This overwrites every cue (or only the cues named), including any you have
// replaced with a real sound.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RATE = 22050;
const out = process.argv[2];
mkdirSync(out, { recursive: true });

let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const noise = () => rnd() * 2 - 1;

function render(seconds, fn) {
	const n = Math.floor(seconds * RATE);
	const data = new Float32Array(n);
	for (let i = 0; i < n; i++) data[i] = fn(i / RATE, i);
	return data;
}

/** One-pole low-pass, in place. */
function lowpass(data, cutoff) {
	const a = Math.exp((-2 * Math.PI * cutoff) / RATE);
	let y = 0;
	for (let i = 0; i < data.length; i++) data[i] = y = (1 - a) * data[i] + a * y;
	return data;
}

/** Crude band-pass: high-pass then low-pass. */
function bandpass(data, lo, hi) {
	const a = Math.exp((-2 * Math.PI * lo) / RATE);
	let prevX = 0;
	let prevY = 0;
	for (let i = 0; i < data.length; i++) {
		const x = data[i];
		prevY = a * (prevY + x - prevX);
		prevX = x;
		data[i] = prevY;
	}
	return lowpass(data, hi);
}

const env = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

/**
 * A struck glass or bell tone: inharmonic partials (ratios to `f`), each
 * with its own level and decay, the higher ones dying faster.
 */
const glass = (f, partials, t, attack = 0.002) =>
	partials.reduce((sum, [ratio, level, decay]) => sum + level * Math.sin(2 * Math.PI * f * ratio * t) * env(t, attack, decay), 0);
/** The partials of a small glass bowl and of a deep bell. */
const BOWL = [[1, 1, 0.5], [2.32, 0.45, 0.3], [4.25, 0.22, 0.16], [6.63, 0.1, 0.09]];
const BELL = [[0.5, 0.55, 1.1], [1, 1, 0.85], [1.19, 0.35, 0.6], [1.5, 0.3, 0.5], [2, 0.42, 0.4], [2.51, 0.16, 0.25], [3.01, 0.1, 0.18]];
const sine = (f, t) => Math.sin(2 * Math.PI * f * t);
const mix = (...parts) => {
	const n = Math.max(...parts.map(p => p.length));
	const d = new Float32Array(n);
	for (const p of parts) for (let i = 0; i < p.length; i++) d[i] += p[i];
	return d;
};

function normalize(data, peak = 0.8) {
	let max = 0;
	for (const v of data) max = Math.max(max, Math.abs(v));
	const k = max ? peak / max : 1;
	// Short fade at both ends so nothing clicks.
	const fade = Math.min(64, data.length / 4);
	for (let i = 0; i < data.length; i++) {
		const edge = Math.min(1, i / fade, (data.length - 1 - i) / fade);
		data[i] *= k * edge;
	}
	return data;
}

function wav(data) {
	const buf = Buffer.alloc(44 + data.length * 2);
	buf.write('RIFF', 0);
	buf.writeUInt32LE(36 + data.length * 2, 4);
	buf.write('WAVE', 8);
	buf.write('fmt ', 12);
	buf.writeUInt32LE(16, 16);
	buf.writeUInt16LE(1, 20);
	buf.writeUInt16LE(1, 22);
	buf.writeUInt32LE(RATE, 24);
	buf.writeUInt32LE(RATE * 2, 28);
	buf.writeUInt16LE(2, 32);
	buf.writeUInt16LE(16, 34);
	buf.write('data', 36);
	buf.writeUInt32LE(data.length * 2, 40);
	for (let i = 0; i < data.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i])) * 32767), 44 + i * 2);
	return buf;
}

const cues = {
	// A die knocking the tray or another die: a short woody clack.
	'dice-hit': () => normalize(mix(
		bandpass(render(0.07, t => noise() * env(t, 0.001, 0.012)), 900, 4200),
		render(0.07, t => 0.5 * sine(1650, t) * env(t, 0.001, 0.015)),
	)),
	// The throw: a soft whoosh.
	'dice-throw': () => normalize(bandpass(render(0.32, t => noise() * Math.sin(Math.PI * Math.min(1, t / 0.32)) ** 2), 300, 1800), 0.5),
	'die-draft': () => normalize(render(0.16, t => sine(420 + 2600 * t, t) * env(t, 0.005, 0.06)), 0.55),
	'die-select': () => normalize(render(0.05, t => sine(1250, t) * env(t, 0.001, 0.012)), 0.45),
	'cast': () => normalize(mix(
		render(0.25, t => sine(150 - 220 * t, t) * env(t, 0.002, 0.07)),
		lowpass(render(0.05, t => noise() * env(t, 0.001, 0.01)), 2500),
	)),
	'pulse': () => normalize(mix(
		render(0.42, t => sine(196, t) * env(t, 0.03, 0.14)),
		lowpass(render(0.42, t => 0.35 * noise() * env(t, 0.05, 0.1)), 900),
	), 0.6),
	'evolve': () => normalize(render(0.45, t => (sine(660, t) + 0.6 * sine(990, t) * (t > 0.06 ? 1 : 0)) * env(t, 0.004, 0.13)), 0.55),
	'attack': () => normalize(render(0.3, t => Math.sign(sine(330 - 420 * t, t)) * 0.3 * env(t, 0.003, 0.08)), 0.45),
	'break': () => normalize(mix(
		bandpass(render(0.6, t => noise() * env(t, 0.001, 0.12)), 1800, 9000),
		render(0.6, () => (rnd() > 0.992 ? noise() : 0)),
	), 0.75),
	'atom': () => normalize(mix(
		...[0, 0.07, 0.14, 0.21].map((d, k) => render(0.5, t => (t < d ? 0 : sine([1568, 1976, 2349, 3136][k], t) * env(t - d, 0.002, 0.07)))),
	), 0.45),
	// The Force starts to move: a glass resonance that swells and rises.
	'force-move': () => normalize(render(0.6, t => {
		const phase = 520 * (t + (0.3 * t * t) / (2 * 0.6));
		const shimmer = 1 + 0.12 * Math.sin(2 * Math.PI * 9 * t);
		return BOWL.reduce((s, [r, l]) => s + l * Math.sin(2 * Math.PI * phase * r), 0) * env(t, 0.09, 0.2) * shimmer;
	}), 0.5),
	'warp': () => normalize(render(0.7, t => (sine(880, t) + 0.6 * sine(1318.5, t) + 0.35 * sine(1760, t)) * env(t, 0.003, 0.2)), 0.5),
	'force-gain': () => normalize(mix(
		bandpass(render(0.45, t => noise() * Math.sin(Math.PI * Math.min(1, t / 0.45))), 200, 2400),
		render(0.45, t => 0.4 * sine(110 + 220 * t, t) * env(t, 0.05, 0.2)),
	), 0.55),
	'skip': () => normalize(lowpass(render(0.24, t => Math.sign(sine(110, t)) * env(t, 0.005, 0.08)), 1400), 0.35),
	'cycle-start': () => normalize(render(1.3, t => (sine(98, t) + 0.6 * sine(98 * 2.76, t) * Math.exp(-t * 3) + 0.4 * sine(98 * 5.4, t) * Math.exp(-t * 6)) * env(t, 0.004, 0.45)), 0.6),
	'win': () => normalize(mix(
		...[523.3, 659.3, 784, 1046.5].map((f, k) => render(1.0, t => (t < k * 0.13 ? 0 : sine(f, t) * env(t - k * 0.13, 0.005, k === 3 ? 0.35 : 0.12)))),
	), 0.6),
	'lose': () => normalize(mix(
		...[392, 311.1, 261.6].map((f, k) => render(1.0, t => (t < k * 0.18 ? 0 : sine(f, t) * env(t - k * 0.18, 0.01, k === 2 ? 0.4 : 0.14)))),
	), 0.55),
	// The marble crosses a notch: a soft glass tick.
	'force-tick': () => {
		seed = 4242;
		return normalize(mix(
			render(0.2, t => glass(2093, [[1, 1, 0.045], [2.76, 0.35, 0.025], [5.4, 0.15, 0.012]], t, 0.0008)),
			bandpass(render(0.02, t => 0.3 * noise() * env(t, 0.0005, 0.004)), 3000, 9000),
		), 0.42);
	},
	// The marble lands: a deep bell, struck softly, over a low thump.
	'force-arrive': () => normalize(mix(
		render(1.5, t => glass(220, BELL, t, 0.003)),
		render(0.2, t => 0.6 * sine(70 - 40 * t, t) * env(t, 0.002, 0.05)),
	), 0.62),
	// A side takes the lead: one glass chord gives way to another, a step up.
	'force-shift': () => normalize(mix(
		...[523.3, 659.3, 784].map(f => render(1.0, t => 0.5 * glass(f, BOWL, t, 0.01) * (t < 0.3 ? 1 : Math.exp(-(t - 0.3) / 0.08)))),
		...[587.3, 740, 880, 1174.7].map(f => render(1.2, t => (t < 0.22 ? 0 : 0.45 * glass(f, BOWL, t - 0.22, 0.03)))),
	), 0.55),
	// Forcebreak: a rising glass arpeggio over a shimmering swell, then a low bell.
	'force-victory': () => {
		seed = 9091;
		return normalize(mix(
			...[523.3, 784, 1046.5, 1318.5, 1568, 2093].map((f, k) => render(2.4, t => (t < k * 0.11 ? 0 : 0.55 * glass(f, BOWL, t - k * 0.11)))),
			bandpass(render(2.4, t => 0.35 * noise() * Math.pow(Math.min(1, t / 1.1), 2) * Math.exp(-Math.max(0, t - 1.1) / 0.35)), 2500, 7500),
			render(2.4, t => (t < 0.66 ? 0 : 0.8 * glass(130.8, BELL, t - 0.66, 0.004))),
		), 0.7);
	},
	// The player commits a move: a low thump under a quick rising glass chord, released.
	'commit': () => {
		seed = 7777;
		return normalize(mix(
			render(0.22, t => 0.9 * sine(90 - 60 * t, t) * env(t, 0.002, 0.06)),
			...[392, 587.3, 784].map((f, k) => render(0.8, t => (t < k * 0.035 ? 0 : 0.5 * glass(f, BOWL, t - k * 0.035, 0.004)))),
			bandpass(render(0.3, t => 0.25 * noise() * env(t, 0.004, 0.06)), 1500, 6000),
		), 0.6);
	},
};

let total = 0;
const only = process.argv.slice(3);
for (const [name, make] of Object.entries(cues)) {
	if (only.length && !only.includes(name)) continue;
	const bytes = wav(make());
	writeFileSync(join(out, `${name}.wav`), bytes);
	total += bytes.length;
}
console.log(`wrote ${only.length || Object.keys(cues).length} cues, ${(total / 1024).toFixed(0)} KiB`);
