import { PlayerSide } from '../Player/Player';
import type { GameEvent } from './events';

/** A square of the 4×4 board: row 0 is Dark's back row, col 0 the A file. */
export interface Position {
	row: number;
	col: number;
}

/** The four elements. Each owns four squares of the board. */
export type Element = 'fire' | 'water' | 'earth' | 'air';
export const ELEMENTS: Element[] = ['fire', 'water', 'earth', 'air'];

/** A die face: one of the four elements, or the Wild, which counts as any element. */
export type Face = Element | 'wild';
/** The six faces of a die: one of each element and two Wilds. */
export const FACES: Face[] = ['fire', 'water', 'earth', 'air', 'wild', 'wild'];

export const isElement = (face: Face): face is Element => (ELEMENTS as Face[]).includes(face);

/**
 * A piece's tier, lowest to highest: Rune, Spar (the Gem before v3.13),
 * Core and Atom. With three tiers (`tiers: 3`, before v3.13) there
 * is no Core: a Spar grows straight into an Atom.
 */
export type Tier = 'rune' | 'spar' | 'core' | 'atom';
/** The tiers from lowest to highest. */
export const TIERS: Tier[] = ['rune', 'spar', 'core', 'atom'];

export interface Piece {
	owner: PlayerSide;
	tier: Tier;
	/**
	 * Chipped: the next hit breaks it, whatever hits it. Only a + ray heals it,
	 * and a chipped piece never waves (dice can't evolve it). Absent: healthy.
	 */
	chipped?: boolean;
	/** It moved in a Swap this cycle (with `swap`): it rests, and no Swap moves it again until the next cycle. */
	moved?: boolean;
}

export interface Cell {
	position: Position;
	/** The square's element. */
	element: Element;
	/** The Rune, Spar or Atom on the square, if any. */
	piece: Piece | null;
}

export interface Die {
	id: number;
	face: Face;
	/** Who picked it this cycle; null while it is still in the pool. */
	owner: PlayerSide | null;
	used: boolean;
	/** It was used for a Pull (with `pullLimit: 'cycle'`, one Pull a cycle). */
	pulled?: boolean;
	/** It Seeded, Grew or Hacked a piece, Warped a square or Swapped (for `moveLimit`). */
	use?: 'seed' | 'grow' | 'hack' | 'warp' | 'swap' | 'storm';
}

/** `setup`: no game dealt yet (a hosted table waiting for players). `act`: players use the dice they picked. */
export type Phase = 'setup' | 'pick' | 'act' | 'game-over';
/**
 * The shape of the four regions. Elements are shuffled onto the quadrants or
 * the pinwheel arms (and the arms spin either way); `random` scatters each
 * element's four squares anywhere.
 */
export type Layout = 'pinwheel' | 'random' | 'quadrants';
export type PickOrder = 'alternate' | 'snake';
/**
 * `forcebreak`: the Force at its end. `atommate`: four Atoms in a line.
 * `atoms`: the most Atoms when the game ends.
 */
export type WinReason = 'forcebreak' | 'atommate' | 'atoms';
/** What ended a game decided by Atoms. */
export type Ending = 'cycle-cap' | 'full-board' | 'deadlock';

/** Playtest knobs from the rulebook's open decisions. */
export interface Options {
	/** Forcebreak: the Force reaching this on your side wins. The track ends there. */
	forceTarget: number;
	layout: Layout;
	/**
	 * alternate: pick lead, other, lead, other, then act in the reverse order.
	 * snake: pick lead, other, other, lead, then act lead, other, lead, other.
	 */
	pickOrder: PickOrder;
	/** Force steps toward the hacker per knock-down (a Break; 0: none). A chip alone never moves the Force. */
	hackForce: number;
	/**
	 * Which knock-downs move the Force: `all` (by a die or a ray), `waves`
	 * (a ray's only), or `per-wave` (one `hackForce` for each wave that
	 * knocks anything down, however many).
	 */
	knockForce: 'all' | 'waves' | 'per-wave';
	/** Atommate: four of your Atoms in a full row, column or long diagonal win at once. */
	atommate: boolean;
	/** Atommate takes four healthy Atoms: a chipped Atom breaks the line. */
	atommateHealthy: boolean;
	/** Before v3.15: a die Seeds only on its own element's squares (a Wild anywhere), a pair's Spar only on its element's (two Wilds anywhere). */
	seedOnElement: boolean;
	/** A pair (two of an element, an element and a Wild, or two Wilds) can Seed a Spar, with both dice in one action. */
	sparSeed: boolean;
	/**
	 * How far a Pull moves the Force. `flat`: `pullForce` for each die.
	 * `population`: your pieces on the die's element's squares. `advantage`:
	 * your pieces there minus theirs. A Wild uses your best element. A Pull
	 * of 0 or less can't be made.
	 */
	pull: 'flat' | 'population' | 'advantage';
	/** Flat Pulls: the Force for each die. */
	pullForce: number;
	/** The most a population or advantage Pull moves the Force (1 to 16: 16 is no cap, four Atoms on an element being the most there is). */
	pullCap: number;
	/** A population or advantage Pull counts tiers (a Rune 1, a Spar 2, a Core 3, an Atom 4) instead of pieces. */
	pullTiers: boolean;
	/**
	 * The board's drift, a passive Pull: at the end of each cycle the Force
	 * moves toward the side ahead on the board. `atom-lead`: 1 toward the side
	 * with more Atoms. `atoms`: by the difference in Atoms. `pieces`: by the
	 * difference in pieces. `none`: no drift.
	 */
	drift: 'none' | 'atom-lead' | 'atoms' | 'pieces';
	/** Population and advantage count healthy pieces only. */
	pullHealthyOnly: boolean;
	/** Which dice can Pull: any, elemental dice only, or Wilds only. */
	pullDice: 'any' | 'elemental' | 'wild';
	/** What a Wild Pulls (population and advantage Pulls): a flat `one`, always open; or its `best` element, as an elemental die there would. */
	wildPull: 'one' | 'best';
	/** How often you can Pull: once a cycle, or with every die. */
	pullLimit: 'cycle' | 'die';
	/** v3.10: both your dice can Pull together, as one action. */
	pullBoth: boolean;
	/**
	 * Free play (`none`): any move with any die, the same twice if you like
	 * (only the Pull is held, by `pullLimit`). `each`: each move once a
	 * cycle, one Seed, one Grow, one Hack, one Pull (and one Warp, with Warp
	 * on). Rays still Grow and Hack freely.
	 */
	moveLimit: 'none' | 'each';
	/**
	 * How waves and Hacks work. `whole`: a Seed, Grow or Warp sends the whole
	 * wave (+ rays lift your pieces, × rays Hack theirs), and a die on an
	 * enemy piece Hacks it. `split`: a Seed, Grow or Warp sends only its +
	 * rays; a Hack is a die on your own piece (an Atom too), which sends only
	 * its × rays and stays as it is, offered when they reach an enemy piece.
	 */
	waves: 'whole' | 'split';
	/**
	 * v3.15's actions, Grow and Hack as + and − energy. A die on an empty
	 * square or your own piece Grows: an empty square takes a Rune, a piece
	 * rises a tier (an Atom stays an Atom), and it sends only its + rays. A die
	 * on their piece Hacks it down a tier and sends × rays from its square.
	 * There is no Seed and no Warp, and a Nuke takes any piece of yours, for
	 * Force by its tier (a Rune 1 … an Atom 4), draining nothing. It sets
	 * `waves` aside.
	 */
	energy: boolean;
	/**
	 * v3.16's Seed (with `energy`), where v3.15 Grew on an empty square: a die
	 * on an empty square of its element (a Wild on any) Seeds a piece there,
	 * its tier set by your pieces on the eight squares around it, any element,
	 * round the edges with `wrapWaves`: none or one, a Rune; two, a Spar;
	 * three, a Core; four or more, an Atom. It draws energy in: no rays go
	 * out, the Force doesn't move, and the pieces around stay as they are.
	 * Grow then takes only your own pieces, and sends its + rays out.
	 */
	seed: boolean;
	/** What a Seed counts on the squares around it: your pieces (`allies`), or your pieces less theirs (`difference`). */
	seedCount: 'allies' | 'difference';
	/**
	 * Warp (a playtest option, with `energy`): one elemental die on a square
	 * of another element turns the square to the die's element, whatever
	 * stands on it (the piece keeps its tier and side). A Wild always matches,
	 * so it never Warps. `any` square, or `not-theirs` (never a square their
	 * piece stands on); `off`, no Warp. An element can then hold more than
	 * four squares. It moves no Force and sends no rays.
	 */
	warpSquares: 'off' | 'any' | 'not-theirs';
	/**
	 * Swap (a playtest option): one die moves your piece to one of the eight
	 * squares around it (round the edges with `wrapWaves`) of the die's
	 * element, a Wild to any of them. An empty square, it steps there; a
	 * piece there trades places with it: theirs too with `any`, only yours
	 * with `not-theirs`. Both pieces then rest until the next cycle. No rays,
	 * no Force; `off`, no Swap.
	 */
	swap: 'off' | 'any' | 'not-theirs';
	/**
	 * Orbit: at the end of each cycle the board's outer ring turns one square
	 * clockwise (as either side sees it). `ring`: its twelve squares turn
	 * with their pieces, each piece riding its own square (and keeping its
	 * element), so the board's pattern of elements turns round the centre.
	 * `pieces`: only the pieces move, each onto the next square's element.
	 * The four centre squares stay either way. A turn can make or break a
	 * line of four Atoms (both at once is a draw). `off`: no Orbit.
	 */
	orbit: 'off' | 'ring' | 'pieces';
	/**
	 * Fusion Seed (with v3.16's Seed): your pieces around a Seed feed it as
	 * before, and those on a square of another element than the Seed's pay
	 * for it, a tier each (a Rune is Voided). Those on its element feed it
	 * free.
	 */
	fusion: boolean;
	/**
	 * Storms (a playtest option): a pair of one element (or two Wilds, any
	 * element) raises a storm on that element, named by one of its squares:
	 * on every square of it your pieces Grow a tier and theirs are Hacked a
	 * tier (a Rune is Voided). No rays, no Force. It takes the Nuke's place:
	 * with Storms there is no Nuke.
	 */
	storms: boolean;
	/**
	 * A Wild's Hack (with v3.15's actions): `full`, as any die's, its × rays
	 * and all; `no-rays`, it drops its target but sends no × rays; `off`, a
	 * Wild only builds (it Seeds, Grows and Pulls, and joins a Nuke's pair),
	 * and only an element's die strikes, on its own squares.
	 */
	wildHack: 'full' | 'no-rays' | 'off';
	/**
	 * The broken step (a playtest option): Nuking one of your Atoms breaks a
	 * step off your side of the Force track for good, so your Forcebreak
	 * comes a step sooner (never below 4). `plus`: the Atom still gives its
	 * 4 Force; `trade`: it gives 2. Other Nukes break nothing. `off`: none.
	 */
	nukeStep: 'off' | 'plus' | 'trade';
	/**
	 * Grow by tier (a playtest option, with v3.15's actions): what a Grow
	 * does depends on the tier of the piece it Grows. A Rune just rises; a
	 * Spar rises and sends its + rays; a Core rises and sends + and × rays;
	 * an Atom goes nova: all eight squares around it, your pieces rising and
	 * theirs dropping a tier, and it stays. A Nuke of any of your pieces goes
	 * nova too, then the piece is gone, for its tier's Force (a Rune 1, a Spar 2,
	 * a Core 3, an Atom 3 and, with `nukeStep`, a broken step). A
	 * Wild's Grow drops none of theirs unless `wildHack` is `full`. Off:
	 * every Grow sends its + rays.
	 */
	growByTier: boolean;
	/** A ray that would lift your piece but reaches your Atom (which can't rise) pulls the Force 1 toward you instead: once for each Atom a wave reaches. */
	atomsPull: boolean;
	/** With `wrapWaves`, only an Atom's waves (a nova, a Nuke's) wrap round the board's edges; every other wave stops at them. */
	wrapAtomsOnly: boolean;
	/** A die can target their pieces (a Hack). Off, only your own pieces and empty squares take dice: you strike with your pieces' rays. */
	directHack: boolean;
	/**
	 * How far a ray reaches: along its `line` (up to three squares, through
	 * your Atoms with `conduction`), or only the square `beside` its source,
	 * so a wave touches its eight neighbours at most.
	 */
	rayReach: 'line' | 'beside';
	/** How many tiers a piece climbs: 4 (Rune, Spar, Core, Atom) or 3 (no Core). */
	tiers: 3 | 4;
	/**
	 * A hit on a healthy piece can chip it (v3.11, v3.12: the next hit
	 * breaks it, and a + ray heals it). Off, every hit knocks a piece down a
	 * tier at once (v3.10, v3.13).
	 */
	chips: boolean;
	/**
	 * Which enemy pieces a wave's × rays reach: `any` tier (with chips, an
	 * equal or higher tier is chipped and a lower one breaks), the source's
	 * tier or lower (`equal`, v3.13), or only `lower` tiers than the
	 * source's (v3.10: a Rune's × reaches nothing, and enemy Atoms are walls).
	 */
	waveReach: 'any' | 'equal' | 'lower';
	/** Which of your pieces a wave's + rays lift a tier: `any` below an Atom, or only those `lower` than the source. */
	plusReach: 'any' | 'lower';
	/** A die on an enemy piece, with chips: `chip` chips a healthy piece and Hacks a chipped one; `hack` Hacks it at once. */
	dieHack: 'chip' | 'hack';
	/** A chipped piece that breaks stays chipped on its new tier (a chipped Rune that breaks is gone). */
	chipsPersist: boolean;
	/** A + ray heals a chipped piece instead of growing it (otherwise it grows it, whole again). */
	healFirst: boolean;
	/** Rays pass through your chipped Atoms too. Otherwise a chipped Atom stops a ray, and a + ray heals it. */
	chippedConduct: boolean;
	/** Each side's starting Atom: two random squares, a random square and its mirror, or none. */
	startAtoms: 'random' | 'mirrored' | 'none';
	/** Each side also starts with a Rune, on a random empty square (with mirrored Atoms, its mirror). */
	startRune: boolean;
	/** Waves pass through their own side's Atoms (otherwise every Atom stops a ray). */
	conduction: boolean;
	/**
	 * Wave rays wrap around the board's edges, as on a torus: a ray leaving one
	 * edge comes back in at the other, for at most three steps. Atommate's lines
	 * do not wrap.
	 */
	wrapWaves: boolean;
	/** The game ends after this many cycles, `CYCLE_CAP.min` to `CYCLE_CAP.max`. */
	cycleCap: number;
	/** v3.10: the game also ends at the end of a cycle when the board is full, or nobody could ever use a die on the board again. */
	earlyEndings: boolean;
	/** Who leads each cycle: `alternate`; the side the Force favors (`force`); or the side it is against (`trailing`). An even Force alternates. */
	leadRule: 'force' | 'alternate' | 'trailing';
	/** Who leads cycle 1. */
	firstLead: 'random' | 'light';
}

/** The cycle limit's range. Nothing else ends a game decided by Atoms since v3.11, so there is always one. */
export const CYCLE_CAP = { min: 12, max: 256 } as const;

/**
 * The rules. `v3.17` is the current draft, the ring turns: v3.16 with Orbit
 * (at each cycle's end the outer ring of squares turns one square
 * clockwise, carrying its pieces), no drift (the Force moves only by Pulls
 * and Nukes), a Wild's Hack without × rays, the broken step (an Atom Nuke
 * brings your Forcebreak a step nearer for good), and 24 cycles at most.
 *
 * `v3.16`, the draft before, stays for comparison: Seed receives, Grow radiates.
 * Seed (a die on an empty square of its element: a new piece, its tier by
 * your pieces on the eight squares around it, 0–1 a Rune, 2 a Spar, 3 a
 * Core, 4+ an Atom; no rays, no Force), Grow (a die on your piece: a tier up, then + rays), Hack (a die
 * on their piece: a tier down, then × rays) and Pull (your pieces on the
 * die's element, at most 4), with any die, as often as your dice allow; a
 * Nuke spends a pair on any piece of yours for Force by its tier. Rays reach
 * only the eight squares around their source, round the edges, and drop or
 * lift any tier. The elements' squares are scattered at random over the
 * board by default (the layout is the table's choice: quadrants keep each
 * element to one). Four tiers with
 * no chips; the Force moves by Pulls, Nukes and the board's drift (1 toward
 * more Atoms at each cycle's end), and 8 on your side wins; an Atom and a
 * Rune each to start, mirrored through the centre.
 *
 * `v3.15`, the draft before, stays for comparison: a Grow on an empty square
 * makes a Rune and sends its + rays (no Seed). So does `v3.14`, the one
 * before that: Seed (a Rune, which waves), Grow, Hack, Warp and the Atom-only Nuke, with whole
 * waves running along their lines round the edges. The drafts before it
 * (v3.10 to v3.13) are in git history, tag `axis-presets-v3.10-v3.13`, and
 * their rulebooks in docs/.
 */
export const PRESETS: Record<'v3.14' | 'v3.15' | 'v3.16' | 'v3.17', Options> = {
	'v3.17': {
		forceTarget: 8,
		layout: 'random',
		pickOrder: 'snake',
		hackForce: 0,
		knockForce: 'all',
		atommate: true,
		atommateHealthy: false,
		seedOnElement: true,
		sparSeed: false,
		pull: 'population',
		pullForce: 1,
		pullCap: 4,
		pullTiers: false,
		drift: 'none',
		pullHealthyOnly: false,
		pullDice: 'any',
		wildPull: 'one',
		pullLimit: 'die',
		pullBoth: false,
		moveLimit: 'none',
		waves: 'whole',
		energy: true,
		seed: true,
		seedCount: 'allies',
		warpSquares: 'off',
		swap: 'off',
		orbit: 'ring',
		fusion: false,
		storms: false,
		wildHack: 'no-rays',
		nukeStep: 'plus',
		growByTier: false,
		directHack: true,
		atomsPull: false,
		wrapAtomsOnly: false,
		rayReach: 'beside',
		tiers: 4,
		chips: false,
		waveReach: 'any',
		plusReach: 'any',
		dieHack: 'hack',
		chipsPersist: true,
		healFirst: true,
		chippedConduct: false,
		startAtoms: 'mirrored',
		startRune: true,
		conduction: true,
		wrapWaves: true,
		cycleCap: 24,
		earlyEndings: false,
		leadRule: 'alternate',
		firstLead: 'light',
	},
	'v3.16': {
		forceTarget: 8,
		layout: 'random',
		pickOrder: 'snake',
		hackForce: 0,
		knockForce: 'all',
		atommate: true,
		atommateHealthy: false,
		seedOnElement: true,
		sparSeed: false,
		pull: 'population',
		pullForce: 1,
		pullCap: 4,
		pullTiers: false,
		drift: 'atom-lead',
		pullHealthyOnly: false,
		pullDice: 'any',
		wildPull: 'one',
		pullLimit: 'die',
		pullBoth: false,
		moveLimit: 'none',
		waves: 'whole',
		energy: true,
		seed: true,
		seedCount: 'allies',
		warpSquares: 'off',
		swap: 'off',
		orbit: 'off',
		fusion: false,
		storms: false,
		wildHack: 'full',
		nukeStep: 'off',
		growByTier: false,
		directHack: true,
		atomsPull: false,
		wrapAtomsOnly: false,
		rayReach: 'beside',
		tiers: 4,
		chips: false,
		waveReach: 'any',
		plusReach: 'any',
		dieHack: 'hack',
		chipsPersist: true,
		healFirst: true,
		chippedConduct: false,
		startAtoms: 'mirrored',
		startRune: true,
		conduction: true,
		wrapWaves: true,
		cycleCap: 16,
		earlyEndings: false,
		leadRule: 'alternate',
		firstLead: 'light',
	},
	'v3.15': {
		forceTarget: 8,
		layout: 'quadrants',
		pickOrder: 'snake',
		hackForce: 0,
		knockForce: 'all',
		atommate: true,
		atommateHealthy: false,
		seedOnElement: true,
		sparSeed: false,
		pull: 'population',
		pullForce: 1,
		pullCap: 4,
		pullTiers: false,
		drift: 'atom-lead',
		pullHealthyOnly: false,
		pullDice: 'any',
		wildPull: 'one',
		pullLimit: 'die',
		pullBoth: false,
		moveLimit: 'none',
		waves: 'whole',
		energy: true,
		seed: false,
		seedCount: 'allies',
		warpSquares: 'off',
		swap: 'off',
		orbit: 'off',
		fusion: false,
		storms: false,
		wildHack: 'full',
		nukeStep: 'off',
		growByTier: false,
		directHack: true,
		atomsPull: false,
		wrapAtomsOnly: false,
		rayReach: 'beside',
		tiers: 4,
		chips: false,
		waveReach: 'any',
		plusReach: 'any',
		dieHack: 'hack',
		chipsPersist: true,
		healFirst: true,
		chippedConduct: false,
		startAtoms: 'mirrored',
		startRune: true,
		conduction: true,
		wrapWaves: true,
		cycleCap: 16,
		earlyEndings: false,
		leadRule: 'alternate',
		firstLead: 'light',
	},
	'v3.14': {
		forceTarget: 9,
		layout: 'random',
		pickOrder: 'snake',
		hackForce: 0,
		knockForce: 'all',
		atommate: true,
		atommateHealthy: false,
		seedOnElement: true,
		sparSeed: false,
		pull: 'advantage',
		pullForce: 1,
		pullCap: 16,
		pullTiers: false,
		drift: 'atom-lead',
		pullHealthyOnly: false,
		pullDice: 'any',
		wildPull: 'one',
		pullLimit: 'cycle',
		pullBoth: false,
		moveLimit: 'none',
		waves: 'whole',
		energy: false,
		seed: false,
		seedCount: 'allies',
		warpSquares: 'off',
		swap: 'off',
		orbit: 'off',
		fusion: false,
		storms: false,
		wildHack: 'full',
		nukeStep: 'off',
		growByTier: false,
		directHack: true,
		atomsPull: false,
		wrapAtomsOnly: false,
		rayReach: 'line',
		tiers: 4,
		chips: false,
		waveReach: 'equal',
		plusReach: 'any',
		dieHack: 'hack',
		chipsPersist: true,
		healFirst: true,
		chippedConduct: false,
		startAtoms: 'mirrored',
		startRune: true,
		conduction: true,
		wrapWaves: true,
		cycleCap: 16,
		earlyEndings: false,
		leadRule: 'alternate',
		firstLead: 'light',
	},
};

/** The current rules draft: the default for new games, and what the variants change. */
export const CURRENT_DRAFT = 'v3.17' as const;

export const DEFAULT_OPTIONS: Options = PRESETS[CURRENT_DRAFT];

/**
 * The current draft's playtest variants, each with one change, to compare in
 * playtests and simulations (A is the draft itself). B keeps rays (and a
 * Seed's reach) off the edges; C holds Seed, Grow, Hack and Pull to once a
 * cycle each; D Pulls less theirs (advantage); E wins by Forcebreak at 9;
 * F counts theirs around a Seed against yours (contested); G adds Warp (a
 * die turns a square of another element to its own), and H the same, never
 * on a square their piece stands on; I brings back v3.16's drift, J
 * keeps the ring still (no Orbit), K moves only the ring's pieces, not
 * its squares, L gives a Wild's Hack its × rays back, M keeps the
 * Force track whole (an Atom Nuke breaks no step), and N Grows by tier (a
 * Rune just rises, a Spar sends + rays, a Core + and ×, an Atom goes nova on
 * all eight squares around it, and a ray reaching your Atom pulls the
 * Force) with no die on their pieces; O is N with only an Atom's waves
 * wrapping round the edges.
 */
export const VARIANTS = {
	'A · Race': {},
	'B · Readable': { wrapWaves: false },
	'C · Controlled': { moveLimit: 'each', pullLimit: 'cycle' },
	'D · Advantage': { pull: 'advantage' },
	'E · Long': { forceTarget: 9 },
	'F · Contested': { seedCount: 'difference' },
	'G · Warp': { warpSquares: 'any' },
	'H · Warp, not theirs': { warpSquares: 'not-theirs' },
	'I · Drift': { drift: 'atom-lead' },
	'J · Still': { orbit: 'off' },
	'K · Pieces orbit': { orbit: 'pieces' },
	'L · Wild rays': { wildHack: 'full' },
	'M · Whole track': { nukeStep: 'off' },
	'N · Tiered Grow': { growByTier: true, directHack: false, atomsPull: true },
	'O · Atoms wrap': { growByTier: true, directHack: false, atomsPull: true, wrapAtomsOnly: true },
} as const satisfies Record<string, Partial<Options>>;

export type VariantName = keyof typeof VARIANTS;

/** The values each option with a fixed set of choices may take. */
export const OPTION_CHOICES = {
	layout: ['pinwheel', 'random', 'quadrants'],
	pickOrder: ['alternate', 'snake'],
	knockForce: ['all', 'waves', 'per-wave'],
	pull: ['flat', 'population', 'advantage'],
	pullDice: ['any', 'elemental', 'wild'],
	wildPull: ['one', 'best'],
	pullLimit: ['cycle', 'die'],
	moveLimit: ['none', 'each'],
	waves: ['whole', 'split'],
	seedCount: ['allies', 'difference'],
	warpSquares: ['off', 'any', 'not-theirs'],
	swap: ['off', 'any', 'not-theirs'],
	orbit: ['off', 'ring', 'pieces'],
	wildHack: ['full', 'no-rays', 'off'],
	nukeStep: ['off', 'plus', 'trade'],
	rayReach: ['line', 'beside'],
	drift: ['none', 'atom-lead', 'atoms', 'pieces'],
	tiers: [3, 4],
	waveReach: ['any', 'equal', 'lower'],
	plusReach: ['any', 'lower'],
	dieHack: ['chip', 'hack'],
	startAtoms: ['random', 'mirrored', 'none'],
	leadRule: ['force', 'alternate', 'trailing'],
	firstLead: ['random', 'light'],
} as const satisfies { [K in keyof Options]?: readonly Options[K][] };

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(n)));

/**
 * `options` as a whole, valid rule set: a missing or ill-typed option, or a
 * choice that doesn't exist, takes its default; numbers stay in range (a
 * cycle limit of 0, "none" before v3.11, becomes the longest).
 */
export function normalizeOptions(options: Partial<Options> = {}): Options {
	const out = { ...DEFAULT_OPTIONS } as Record<string, unknown>;
	for (const [key, value] of Object.entries(options)) {
		if (!(key in DEFAULT_OPTIONS) || typeof value !== typeof DEFAULT_OPTIONS[key as keyof Options]) continue;
		const choices = (OPTION_CHOICES as Record<string, readonly unknown[]>)[key];
		if (choices && !choices.includes(value)) continue;
		out[key] = value;
	}
	const o = out as unknown as Options;
	return {
		...o,
		cycleCap: o.cycleCap <= 0 ? CYCLE_CAP.max : clamp(o.cycleCap, CYCLE_CAP.min, CYCLE_CAP.max),
		pullCap: clamp(o.pullCap, 1, 16),
		forceTarget: clamp(o.forceTarget, 1, 99),
	};
}

/**
 * What happened to a square, for highlights: a piece was `seeded`, `grown` a
 * tier, `healed`, `chipped`, `hacked` down a tier, `broken` (a Rune knocked
 * down), `warped` there (an Atom, from `from`), `nuked` (an Atom
 * sacrificed in a Nuke), `drained` by a Nuke beside it, or `pulled` (an
 * Atom a ray reached, which pulled the Force; `atomsPull`).
 */
export type EffectKind = 'seeded' | 'grown' | 'healed' | 'hacked' | 'voided' | 'warped' | 'chipped' | 'nuked' | 'drained' | 'pulled';

/** One thing that happened to one square during the latest action (for UI highlights). */
export interface CellEffect {
	position: Position;
	kind: EffectKind;
	/** The piece's tier afterwards, when one is left on the square. */
	tier?: Tier;
	/** The piece is chipped afterwards. */
	chipped?: boolean;
	/** `nuked`: the Force the Nuke gives. */
	force?: number;
	/** `shifted`: the square the piece came from. */
	from?: Position;
	/** `warped` (a square, with `warpSquares`): its element before, and after. */
	was?: Element;
	element?: Element;
}

export interface LogEntry {
	cycle: number;
	player: PlayerSide | null;
	text: string;
}

export interface State {
	/** 4×4 grid, indexed board[row][col]. */
	board: Cell[][];
	/** The cycle. */
	cycle: number;
	/** The cycle's lead: picks first. */
	lead: PlayerSide;
	phase: Phase;
	/** This cycle's four dice. */
	dice: Die[];
	/** The side whose decision it is (a pick pick or an action). */
	turn: PlayerSide;
	/** Index into the current phase's order of play. */
	step: number;
	/** Runes broken: out of the game for good. */
	lost: Record<PlayerSide, number>;
	/** Steps broken off each side's Force target by its Atom Nukes (`nukeStep`): it wins at `forceTarget` less these, never below 4. */
	broken: Record<PlayerSide, number>;
	/** The Force: positive toward Light, negative toward Dark. */
	force: number;
	rngSeed: number;
	rngCursor: number;
	options: Options;
	/** Who plays each side when the game is hosted at a table; null in local play. */
	players: Record<PlayerSide, string> | null;
	winner: PlayerSide | 'draw' | null;
	winReason: WinReason | null;
	/**
	 * What the latest `applyAction` (or `createGame`) did, in resolution order,
	 * including the automatic steps after it: the forced last pick, the
	 * cycle's end and the next roll.
	 */
	lastEvents: GameEvent[];
	/** Per-square highlights for the same action, derived from `lastEvents`. */
	lastEffects: CellEffect[];
}

/** Actions are always taken by `state.turn`. */
export type Action =
	| { type: 'pick'; dieId: number }
	/** Seed a piece with one die on the empty square `target`: v3.16, its tier by your pieces around it; v3.14, a Rune, which waves. */
	| { type: 'seed'; dieId: number; target: Position }
	/** Warp (with `warpSquares`): one elemental die turns the square `target`, of another element, to its own. */
	| { type: 'warp-square'; dieId: number; target: Position }
	/** Swap (with `swap`): one die moves your piece on `target` to `to`, a square around it of the die's element, trading places with any piece there. */
	| { type: 'swap'; dieId: number; target: Position; to: Position }
	/** Storm (with `storms`): a pair of one element (or two Wilds) on `target`, a square of the element it names: every square of it fires. */
	| { type: 'storm'; dieIds: [number, number]; target: Position }
	/** Both dice, as a pair, Seed a Spar on the empty square `target` (with `sparSeed`). */
	| { type: 'seed-spar'; dieIds: [number, number]; target: Position }
	/** Grow your piece on `target` one tier with one die (v3.15, without Seed: or an empty square, a Rune). */
	| { type: 'grow'; dieId: number; target: Position }
	/** Hack the enemy piece on `target` one tier down with one die. */
	| { type: 'hack'; dieId: number; target: Position }
	/** Warp: one die of its element moves your Atom on `target` to `to`, an empty square beside it (round the edges), where it waves. */
	| { type: 'warp'; dieId: number; target: Position; to: Position }
	/** Nuke: a pair of its element sacrifices your Atom (with `energy`, any piece of yours) on `target` for Force, blasting its diagonals. */
	| { type: 'nuke'; dieIds: [number, number]; target: Position }
	/** Pull: one die (v3.10: or both at once) pulls the Force toward you. */
	| { type: 'pull'; dieIds: [number] | [number, number] };
