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
        title: 'The Force',
        fields: [
            {
                key: 'pull',
                label: 'A Pull moves the Force',
                choices: [
                    { value: 'count', label: 'By your pieces', title: "v3.20: by your pieces on the die's element (a Wild your best, a Spin 1)" },
                    { value: 'net', label: 'By your lead', title: "By how many more pieces you have than they do on the die's element (none when you aren't ahead)" },
                    { value: 'half', label: 'By half', title: "By half your pieces on the die's element, rounded up" },
                    { value: 'piece', label: 'Spend a piece', title: "Variant I: one die takes your piece off the board, for its tier (a Rune 1, a Spar 2, a Core 3; not an Atom). Then only Pulls move the Force: no Nukes, and Atoms don't pull" },
                ],
            },
            {
                key: 'atomPull',
                label: 'A ray at your Atom',
                choices: [
                    { value: 'on', label: 'Pulls 1', title: 'v3.20: a lifting ray at your Atom pulls the Force 1' },
                    { value: 'off', label: 'Passes by', title: 'Your Atoms pull nothing' },
                ],
            },
        ],
    },
    {
        title: 'The board',
        fields: [
            {
                key: 'orbit',
                label: "The ring turns at each cycle's end",
                choices: [
                    { value: 'off', label: 'Still', title: 'v3.20: the board stays still (a Spin die turns a quadrant)' },
                    { value: 'ring', label: 'The ring', title: 'Variant C: the outer twelve squares turn one place clockwise with their pieces' },
                ],
            },
            {
                key: 'layout',
                label: 'Elements',
                choices: [
                    { value: 'random', label: 'Random', title: "v3.20: each element's four squares scattered, a new board each game" },
                    { value: 'quadrants', label: 'Quadrants', title: 'Variant D: a quadrant to each element' },
                ],
            },
        ],
    },
    {
        title: 'Nuke',
        fields: [
            {
                key: 'nuke',
                label: 'A Nuke takes',
                choices: [
                    { value: 'any', label: 'Any piece', title: 'v3.20: any piece of yours, for Force by its tier' },
                    { value: 'atom', label: 'Atoms only', title: 'Variant H: only your Atoms can be Nuked' },
                ],
            },
        ],
    },
    {
        title: 'Rays',
        fields: [
            {
                key: 'conduct',
                label: 'A ray through your Core',
                choices: [
                    { value: 'rise', label: 'Lifts it', title: 'v3.20: a + ray lifts the Core to an Atom as it passes on' },
                    { value: 'pass', label: 'Passes on', title: 'Variant B: the Core passes the ray on and stays a Core' },
                ],
            },
        ],
    },
    {
        title: 'The cycle',
        fields: [
            {
                key: 'dice',
                label: 'The dice',
                choices: [
                    { value: 'snake', label: 'Off the roll', title: 'v3.20: no pick: lead, other, other, lead, each taking a die as they play it; your first die may go with a second' },
                    { value: 'draft', label: 'Drafted', title: 'Variant G: picked from the pool first (lead, other, other, lead), then played lead, other, lead, other' },
                ],
            },
            {
                key: 'leadRule',
                label: 'Each cycle, lead goes to',
                choices: [
                    { value: 'alternate', label: 'Alternate' },
                    { value: 'force', label: 'The Force', title: 'Variant E: the side the Force favors (an even Force alternates)' },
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
