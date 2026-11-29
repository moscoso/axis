import { ATTACK_COLOR, EVOLVE_COLOR, FORCE_COLOR, WARP_COLOR } from './mark-colors';
import { TuningStore } from './tuning-store';

/**
 * The primary action button's look and feel, edited live in the debug panel
 * and kept in `localStorage`. Position and size are for the desktop dock;
 * on a phone the button sits in the action bar at its compact size.
 */
export interface ActionButtonTuning {
    /** The button's centre, as a percentage of the window's height. */
    y: number;
    /** A nudge left (+) or right (−) from the centre of the right-hand column, in px. */
    dx: number;
    width: number;
    height: number;
    /** How strongly it glows when a move is ready (0: no glow). */
    glow: number;
    /** The verb's size, relative to the default. */
    type: number;
    /** Every animation's length, relative to the default (Fast mode halves it again). */
    speed: number;
    evolve: string;
    attack: string;
    warp: string;
    pull: string;
    /** A Cast with no element (two Wilds) and the idle state. */
    cast: string;
    victory: string;
    /** Shows a sample state instead of the game's, to tune it (never kept). */
    sample: 'off' | 'ready' | 'victory' | 'idle' | 'waiting';
}

export const ACTION_BUTTON_DEFAULTS: Readonly<ActionButtonTuning> = {
    y: 58,
    dx: 0,
    width: 236,
    height: 100,
    glow: 1,
    type: 1,
    speed: 1,
    evolve: EVOLVE_COLOR,
    attack: ATTACK_COLOR,
    warp: WARP_COLOR,
    pull: FORCE_COLOR,
    cast: '#dfe3f5',
    victory: '#ffd36b',
    sample: 'off',
};

export const actionButtonTuning = new TuningStore<ActionButtonTuning>('meridian.action-button.v1', ACTION_BUTTON_DEFAULTS, {
    numbers: {
        y: { min: 30, max: 80, step: 1, label: 'Height on screen (%)' },
        dx: { min: -80, max: 80, step: 1, label: 'Nudge left (px)' },
        width: { min: 180, max: 320, step: 2, label: 'Width (px)' },
        height: { min: 72, max: 140, step: 2, label: 'Height (px)' },
        glow: { min: 0, max: 2, step: 0.05, label: 'Glow' },
        type: { min: 0.75, max: 1.4, step: 0.05, label: 'Type size' },
        speed: { min: 0.3, max: 2.5, step: 0.05, label: 'Animation length' },
    },
    colors: { evolve: 'Evolve', attack: 'Attack', warp: 'Warp', pull: 'Pull', cast: 'Cast (no element)', victory: 'Victory' },
    choices: { sample: { label: 'Show a sample', options: ['off', 'ready', 'victory', 'idle', 'waiting'] } },
    transient: ['sample'],
});
