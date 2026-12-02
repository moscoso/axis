import { Axis } from 'axis-models';

type Key = keyof Axis.Options;

/** The options that are numbers, which the setup steps up and down. */
export type NumberOption = { [K in Key]: Axis.Options[K] extends number ? K : never }[Key];

export interface OptionChoice {
    readonly value: string | boolean;
    readonly label: string;
    /** What it means, on hover. */
    readonly title?: string;
}

/** One option in the setup: a choice (a toggle is On/Off), or a number in a range. */
export interface OptionField {
    readonly key: Key;
    readonly label: string;
    readonly choices?: readonly OptionChoice[];
    /** A number's range; `none` names 0 ("Off"). */
    readonly range?: { readonly min: number; readonly max: number; readonly none?: string };
    /** Shown only when this holds: an option that matters only under another. */
    readonly when?: (o: Axis.Options) => boolean;
}

export interface OptionGroup {
    readonly title: string;
    readonly fields: readonly OptionField[];
    /** v3.10's own rules: shown with that rule set, or while one is on. */
    readonly legacy?: boolean;
}

const ON_OFF = [
    { value: true, label: 'On' },
    { value: false, label: 'Off' },
] as const;

/**
 * Every rule option the setup dialog offers, grouped, with its label and
 * choices: the one list the dialog draws and the codex names options by.
 */
export const OPTION_GROUPS = [
    {
        title: 'Winning and ending',
        fields: [
            { key: 'forceTarget', label: 'Force to win', range: { min: 2, max: 16 } },
            { key: 'atommate', label: 'Four Atoms in a line win (Atommate)', choices: ON_OFF },
            { key: 'atommateHealthy', label: 'Atommate needs healthy Atoms', choices: ON_OFF, when: o => o.atommate },
            { key: 'cycleCap', label: 'Cycle limit', range: { min: Axis.CYCLE_CAP.min, max: Axis.CYCLE_CAP.max } },
        ],
    },
    {
        title: 'Tiers',
        fields: [
            { key: 'tiers', label: 'Tiers', range: { min: 3, max: 4 } },
            { key: 'chips', label: 'Hits chip before they hack', choices: ON_OFF },
            {
                key: 'plusReach',
                label: '+ rays lift',
                choices: [
                    { value: 'any', label: 'Any piece', title: 'Any of your pieces below an Atom, a tier' },
                    { value: 'lower', label: 'Lower tiers', title: "Only your pieces below the source's tier" },
                ],
            },
        ],
    },
    {
        title: 'Combat',
        fields: [
            {
                key: 'dieHack',
                label: 'A die on their piece',
                when: o => o.chips,
                choices: [
                    { value: 'chip', label: 'Chips, then hacks', title: 'A healthy piece chips; a chipped one is hacked down a tier' },
                    { value: 'hack', label: 'Hacks at once', title: 'It drops a tier at once' },
                ],
            },
            {
                key: 'waveReach',
                label: '× rays reach',
                choices: [
                    { value: 'equal', label: 'Its tier or lower', title: 'v3.13: enemy pieces of its tier or lower drop a tier; a higher one stands' },
                    { value: 'any', label: 'Any tier', title: 'A higher tier hacks a healthy lower one; anything else chips it' },
                    { value: 'lower', label: 'Lower tiers', title: "Only lower tiers, which are hacked; a Rune's × does nothing" },
                ],
            },
            { key: 'chipsPersist', label: 'A hacked piece stays chipped', choices: ON_OFF, when: o => o.chips },
            { key: 'healFirst', label: '+ rays heal before they grow', choices: ON_OFF, when: o => o.chips },
            { key: 'chippedConduct', label: 'Rays pass chipped Atoms', choices: ON_OFF, when: o => o.chips && o.conduction },
            { key: 'hackForce', label: 'Force per Hack', range: { min: 0, max: 3, none: 'None' } },
            {
                key: 'knockForce',
                label: 'Hacks that move it',
                choices: [
                    { value: 'all', label: 'Every one' },
                    { value: 'waves', label: "Waves' only" },
                    { value: 'per-wave', label: 'One a wave', title: 'One step for each wave that hacks anything; none for a die' },
                ],
                when: o => o.hackForce > 0,
            },
        ],
    },
    {
        title: 'Pull',
        fields: [
            {
                key: 'pull',
                label: 'A Pull counts',
                choices: [
                    { value: 'advantage', label: 'Advantage', title: "Your pieces (or their tiers) on the die's element, less theirs" },
                    { value: 'population', label: 'Population', title: "Your pieces on the die's element" },
                    { value: 'flat', label: 'Flat', title: 'v3.10: the same for every die' },
                ],
            },
            { key: 'pullForce', label: 'Force per flat Pull', range: { min: 0, max: 3 }, when: o => o.pull === 'flat' },
            {
                key: 'drift',
                label: "The board's drift (each cycle's end)",
                choices: [
                    { value: 'none', label: 'None' },
                    { value: 'atom-lead', label: '1 to more Atoms', title: '1 toward the side with more Atoms' },
                    { value: 'atoms', label: 'Atoms ahead', title: 'By the difference in Atoms' },
                    { value: 'pieces', label: 'Pieces ahead', title: 'By the difference in pieces' },
                ],
            },
            { key: 'pullTiers', label: 'A Pull counts tiers (a Rune 1 … an Atom 4)', choices: ON_OFF, when: o => o.pull !== 'flat' },
            { key: 'pullCap', label: 'Strongest Pull (16: no cap)', range: { min: 1, max: 16 }, when: o => o.pull !== 'flat' },
            { key: 'pullHealthyOnly', label: 'Only healthy pieces count', choices: ON_OFF, when: o => o.pull !== 'flat' },
            {
                key: 'pullDice',
                label: 'Dice that Pull',
                choices: [
                    { value: 'any', label: 'Any', title: 'A Wild Pulls on your best element' },
                    { value: 'elemental', label: 'Elemental' },
                    { value: 'wild', label: 'Wilds only' },
                ],
            },
            {
                key: 'wildPull',
                label: 'A Wild Pulls',
                choices: [
                    { value: 'one', label: '+1', title: 'A flat 1, whatever the board' },
                    { value: 'best', label: 'Its best element', title: 'As an elemental die would there' },
                ],
                when: o => o.pull !== 'flat' && o.pullDice !== 'elemental',
            },
            {
                key: 'pullLimit',
                label: 'How often',
                choices: [
                    { value: 'cycle', label: 'Once a cycle' },
                    { value: 'die', label: 'Every die' },
                ],
            },
            {
                key: 'waves',
                label: 'Waves',
                choices: [
                    { value: 'whole', label: 'Whole', title: 'A Seed, Grow or Warp sends + and × rays; a die Hacks an enemy piece' },
                    { value: 'split', label: 'Split', title: 'A Seed, Grow or Warp sends + rays; a Hack sends × rays from your own piece' },
                ],
            },
            {
                key: 'moveLimit',
                label: 'Moves a cycle',
                choices: [
                    { value: 'none', label: 'Free play', title: 'Any move with any die, the same twice if you like (the Pull as above)' },
                    { value: 'each', label: 'Each once', title: 'Each move once a cycle: one Seed, one Grow, one Hack and one Pull (and one Warp)' },
                ],
            },
        ],
    },
    {
        title: 'Pieces and waves',
        fields: [
            {
                key: 'energy',
                label: 'Actions',
                choices: [
                    { value: true, label: 'Grow + / Hack ×', title: 'v3.15: an empty square or yours Grows (+ rays), theirs Hacks (× rays); a Nuke takes any piece' },
                    { value: false, label: 'Seed and Warp', title: 'v3.14: Seed a Rune (it waves), Grow, Hack, Warp, and the Atom-only Nuke' },
                ],
            },
            {
                key: 'seed',
                label: 'An empty square is Seeded',
                choices: [
                    { value: true, label: 'Seed', title: 'v3.16: a new piece by your pieces around it (0–1 a Rune, 2 a Spar, 3 a Core, 4+ an Atom), no rays; Grow takes only yours' },
                    { value: false, label: 'Grown', title: 'v3.15: a Grow there makes a Rune, and its + rays go out' },
                ],
            },
            {
                key: 'warpSquares',
                label: 'Warp a square',
                choices: [
                    { value: 'off', label: 'Off', title: 'v3.16: no Warp' },
                    { value: 'any', label: 'Any square', title: "Variant G: one elemental die turns a square of another element to its own, whatever stands there" },
                    { value: 'not-theirs', label: 'Not theirs', title: 'Variant H: the same, never a square their piece stands on' },
                ],
            },
            {
                key: 'swap',
                label: 'Swap a piece (bots only for now)',
                choices: [
                    { value: 'off', label: 'Off', title: 'v3.16: no Swap' },
                    { value: 'any', label: 'Any piece', title: "A die moves your piece to a square around it of the die's element, trading places with any piece there" },
                    { value: 'not-theirs', label: 'Not theirs', title: 'The same, never trading places with their pieces' },
                ],
            },
            {
                key: 'orbit',
                label: "Orbit: the outer ring turns at each cycle's end",
                choices: [
                    { value: 'ring', label: 'The ring', title: 'v3.17: its squares turn with their pieces, each piece keeping its element' },
                    { value: 'pieces', label: 'Pieces only', title: 'Variant K: the pieces move on, each onto the next square and its element' },
                    { value: 'off', label: 'Off', title: 'v3.16: the board stays still' },
                ],
            },
            {
                key: 'wildHack',
                label: "A Wild's Hack",
                choices: [
                    { value: 'no-rays', label: 'No rays', title: 'v3.17: it drops its target, but sends no × rays' },
                    { value: 'full', label: 'Full', title: 'Variant L: as any die, its target, then × rays' },
                    { value: 'off', label: 'None', title: 'A Wild only builds: it Seeds, Grows and Pulls; only an element strikes' },
                ],
            },
            {
                key: 'nukeStep',
                label: 'An Atom Nuke breaks a Force step',
                choices: [
                    { value: 'plus', label: 'Step + 4', title: 'v3.17: your Forcebreak comes a step sooner for good (never below 4), and the Atom still gives its 4 Force' },
                    { value: 'off', label: 'Off', title: 'Variant M: a Nuke gives its Force, nothing more' },
                    { value: 'trade', label: 'Step + 2', title: 'Your Forcebreak comes a step sooner for good (never below 4), and the Atom gives 2 Force' },
                ],
            },
            { key: 'growByTier', label: 'Grow by tier: a Rune just rises, a Spar sends + rays, a Core + and ×, an Atom goes nova on all eight around (draft)', choices: ON_OFF },
            { key: 'directHack', label: 'A die can target their pieces (Hack)', choices: ON_OFF },
            { key: 'atomsPull', label: 'Atoms pull: a ray reaching your Atom pulls the Force 1 (draft)', choices: ON_OFF },
            { key: 'wrapAtomsOnly', label: "Only an Atom's waves wrap round the edges (draft)", choices: ON_OFF },
            { key: 'fusion', label: 'Fusion Seed: allies on other elements pay a tier (bots only for now)', choices: ON_OFF },
            { key: 'storms', label: 'Storms: doubles fire an element, no Nuke (bots only for now)', choices: ON_OFF },
            {
                key: 'seedCount',
                label: 'A Seed counts',
                choices: [
                    { value: 'allies', label: 'Your pieces', title: 'v3.16: your pieces on the eight squares around it' },
                    { value: 'difference', label: 'Yours less theirs', title: 'Variant F: your pieces around it, less theirs there' },
                ],
            },
            {
                key: 'rayReach',
                label: 'Rays reach',
                choices: [
                    { value: 'beside', label: 'Beside', title: 'v3.15: only the eight squares around' },
                    { value: 'line', label: 'Along lines', title: 'v3.14: up to three squares, through your Atoms' },
                ],
            },
            { key: 'seedOnElement', label: "Dice Seed only on their element's squares (v3.14)", choices: ON_OFF },
            { key: 'sparSeed', label: 'A pair Seeds a Spar', choices: ON_OFF },
            { key: 'conduction', label: 'Waves pass your Atoms', choices: ON_OFF },
            { key: 'wrapWaves', label: 'Waves and Warps wrap round the edges', choices: ON_OFF },
            {
                key: 'startAtoms',
                label: 'Starting Atoms',
                choices: [
                    { value: 'random', label: 'Random' },
                    { value: 'mirrored', label: 'Mirrored' },
                    { value: 'none', label: 'None' },
                ],
            },
            { key: 'startRune', label: 'A Rune each at the start too', choices: ON_OFF },
        ],
    },
    {
        title: 'Lead',
        fields: [
            {
                key: 'leadRule',
                label: 'Each cycle, lead goes to',
                choices: [
                    { value: 'alternate', label: 'Alternate' },
                    { value: 'force', label: 'The Force', title: 'The side the Force favors (v3.10)' },
                    { value: 'trailing', label: 'Trailing', title: 'The side the Force is against' },
                ],
            },
            {
                key: 'firstLead',
                label: 'First lead',
                choices: [
                    { value: 'random', label: 'Random' },
                    { value: 'light', label: 'Light' },
                ],
            },
        ],
    },
    {
        title: 'Table',
        fields: [
            {
                key: 'pickOrder',
                label: 'Pick order',
                choices: [
                    { value: 'alternate', label: 'Alternate' },
                    { value: 'snake', label: 'Snake' },
                ],
            },
            {
                key: 'layout',
                label: 'Regions',
                choices: [
                    { value: 'quadrants', label: 'Quadrants' },
                    { value: 'pinwheel', label: 'Pinwheel' },
                    { value: 'random', label: 'Random' },
                ],
            },
        ],
    },
    {
        title: 'Older rules (v3.10)',
        legacy: true,
        fields: [
            { key: 'pullBoth', label: 'Pull with both dice at once', choices: ON_OFF },
            { key: 'earlyEndings', label: 'A full board or a deadlock ends the game', choices: ON_OFF },
        ],
    },
] as const satisfies readonly OptionGroup[];

// Every option has its place in the setup: the compiler names any that doesn't.
type Listed = (typeof OPTION_GROUPS)[number]['fields'][number]['key'];
type Unlisted = Exclude<Key, Listed>;
const everyOptionListed: [Unlisted] extends [never] ? true : Unlisted = true;
void everyOptionListed;

/** Each option's label, as the setup dialog names it. */
export const OPTION_LABEL = Object.fromEntries(OPTION_GROUPS.flatMap(g => g.fields.map(f => [f.key, f.label]))) as Record<Key, string>;
