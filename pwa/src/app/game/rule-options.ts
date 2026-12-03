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
}

/**
 * Every rule option the setup dialog offers, grouped, with its label and
 * choices: the one list the dialog draws and the codex names options by.
 */
export const OPTION_GROUPS = [
    {
        title: 'Winning and ending',
        fields: [
            { key: 'forceTarget', label: 'Force to win', range: { min: 2, max: 16 } },
            { key: 'cycleCap', label: 'Cycle limit', range: { min: Axis.CYCLE_CAP.min, max: Axis.CYCLE_CAP.max } },
        ],
    },
    {
        title: 'The board',
        fields: [
            {
                key: 'wrap',
                label: 'Rays wrap round the edges',
                choices: [
                    { value: 'all', label: 'All waves', title: 'v3.18: every ray reaches round the edges, so every square has eight around it' },
                    { value: 'atoms', label: "Only an Atom's", title: "Variant B: an Atom's nova or Nuke wraps; other waves stop at the edges, and Seeds still count round them" },
                    { value: 'none', label: 'None', title: 'Variant C: rays and Seeds stop at the edges (a corner has three squares around it, an edge five)' },
                ],
            },
            {
                key: 'orbit',
                label: "The ring turns at each cycle's end",
                choices: [
                    { value: 'ring', label: 'The ring', title: 'v3.18: the outer twelve squares turn one place clockwise with their pieces' },
                    { value: 'off', label: 'Still', title: 'Variant D: the board stays still' },
                ],
            },
            {
                key: 'layout',
                label: 'Elements',
                choices: [
                    { value: 'random', label: 'Random', title: "v3.18: each element's four squares scattered, a new board each game" },
                    { value: 'quadrants', label: 'Quadrants', title: 'Variant E: a quadrant to each element' },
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
                    { value: 'force', label: 'The Force', title: 'Variant F: the side the Force favors (an even Force alternates)' },
                ],
            },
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
