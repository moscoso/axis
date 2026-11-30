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
            { key: 'cracks', label: 'Hits crack before they break', choices: ON_OFF },
            {
                key: 'plusReach',
                label: '+ rays lift',
                choices: [
                    { value: 'any', label: 'Any piece', title: 'Any of your pieces below an Atom, a tier' },
                    { value: 'lower', label: 'Lower tiers', title: "Only your pieces below the pulser's tier" },
                ],
            },
        ],
    },
    {
        title: 'Combat',
        fields: [
            {
                key: 'dieAttack',
                label: 'A die on their piece',
                when: o => o.cracks,
                choices: [
                    { value: 'crack', label: 'Cracks, then breaks', title: 'A healthy piece cracks; a cracked one breaks a tier down' },
                    { value: 'break', label: 'Breaks at once', title: 'v3.10: it drops a tier at once' },
                ],
            },
            {
                key: 'pulseReach',
                label: '× rays reach',
                choices: [
                    { value: 'equal', label: 'Its tier or lower', title: 'v3.13: enemy pieces of its tier or lower drop a tier; a higher one stands' },
                    { value: 'any', label: 'Any tier', title: 'A higher tier breaks a healthy lower one; anything else cracks it' },
                    { value: 'lower', label: 'Lower tiers', title: "v3.10: only lower tiers, which break; a Rune's × does nothing" },
                ],
            },
            { key: 'cracksPersist', label: 'A broken piece stays cracked', choices: ON_OFF, when: o => o.cracks },
            { key: 'healFirst', label: '+ rays heal before they evolve', choices: ON_OFF, when: o => o.cracks },
            { key: 'crackedConduct', label: 'Rays pass cracked Atoms', choices: ON_OFF, when: o => o.cracks && o.conduction },
            { key: 'attackForce', label: 'Force per knock-down', range: { min: 0, max: 3, none: 'None' } },
            {
                key: 'knockForce',
                label: 'Knock-downs that move it',
                choices: [
                    { value: 'all', label: 'Every one' },
                    { value: 'pulses', label: "Pulses' only" },
                    { value: 'per-pulse', label: 'One a pulse', title: 'One step for each pulse that breaks anything; none for a die' },
                ],
                when: o => o.attackForce > 0,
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
                    { value: 'advantage', label: 'Advantage', title: "Your pieces on the die's element, less theirs" },
                    { value: 'population', label: 'Population', title: "Your pieces on the die's element" },
                    { value: 'flat', label: 'Flat', title: 'v3.10: the same for every die' },
                ],
            },
            { key: 'pullForce', label: 'Force per flat Pull', range: { min: 0, max: 3 }, when: o => o.pull === 'flat' },
            { key: 'pullCap', label: 'Strongest Pull', range: { min: 1, max: 4 }, when: o => o.pull !== 'flat' },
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
        ],
    },
    {
        title: 'Pieces and pulses',
        fields: [
            { key: 'castOnElement', label: "Dice play only on their element's squares", choices: ON_OFF },
            { key: 'gemCast', label: 'A pair Casts a Spar', choices: ON_OFF },
            { key: 'conduction', label: 'Pulses pass your Atoms', choices: ON_OFF },
            { key: 'wrapPulses', label: 'Pulses and Warps wrap round the edges', choices: ON_OFF },
            {
                key: 'startAtoms',
                label: 'Starting Atoms',
                choices: [
                    { value: 'random', label: 'Random' },
                    { value: 'mirrored', label: 'Mirrored' },
                    { value: 'none', label: 'None' },
                ],
            },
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
                key: 'draftOrder',
                label: 'Draft order',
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
