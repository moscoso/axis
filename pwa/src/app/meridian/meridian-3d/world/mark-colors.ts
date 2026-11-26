/**
 * v3.5: each Rune and Crystal action's own color, shared by the board's
 * target marks, the preview chips and the HUD's legend so they always agree.
 * Activate is the charge green, Strike the exhaust orange and Shatter the
 * shatter red of the live effects; Detonate is released energy (gold), and
 * Transmute, which only ever lights your Crystals, an arcane ice blue.
 */
export const ACTION_COLOR = {
    activate: '#7dffb0',
    detonate: '#ffd25a',
    strike: '#ff9a4d',
    shatter: '#ff3355',
    transmute: '#8fe3ff',
} as const;

export type ActionKind = keyof typeof ACTION_COLOR;
