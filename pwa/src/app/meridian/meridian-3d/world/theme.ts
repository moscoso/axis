/**
 * The looks the 3D table can wear. A theme is chosen before the world is
 * built: the world, the board's materials and the environment read the active
 * theme as they construct, so switching themes rebuilds the world (the stage
 * does that). The HUD follows through CSS custom properties set on the page's
 * root element (`data-theme`, in the global styles).
 */
export type ThemeId = 'celestial' | 'abyss';

/** The themes, in the order the top bar cycles through them. */
export const THEMES: readonly { id: ThemeId; name: string; icon: string }[] = [
    { id: 'celestial', name: 'Celestial', icon: 'auto_awesome' },
    { id: 'abyss', name: 'Abyss', icon: 'water' },
];

export const isThemeId = (v: unknown): v is ThemeId => THEMES.some(t => t.id === v);

export interface WorldTheme {
    id: ThemeId;
    renderer: {
        exposure: number;
        /** How much the room reflections light metal and glass. */
        envIntensity: number;
        /** Bloom strength, radius and threshold. */
        bloom: [number, number, number];
    };
    lights: {
        sky: string;
        ground: string;
        ambient: number;
        key: string;
        keyIntensity: number;
        rim: string;
        rimIntensity: number;
        back: string;
        backIntensity: number;
    };
    /** The board's and the Force track's housings. */
    table: {
        /** The housing's surface: obsidian stone, or brushed hull steel. */
        surface: 'obsidian' | 'hull';
        tone: string;
        baseTone: string;
        /** The inlays, bands and fittings (gold, or steel). */
        trim: { color: string; emissive: string; emissiveIntensity: number; roughness: number };
        channel: string;
        floor: string;
        /** The lit line around the board's well, and the emblem's core. */
        lip: string;
        emblem: string;
        /** The board's coordinates. */
        labels: string;
        trackGlass: { color: string; emissive: string; emissiveIntensity: number };
        trackWall: string;
    };
    /** The dice, the tray and the racks. */
    dice: {
        /** The fine metal edge of each die. */
        trim: string;
        /** The tray's and the racks' base. */
        base: string;
        /** The tray's walls. */
        walls: string;
        /** The racks' sockets. */
        fittings: string;
        /** The tray's inlay. */
        inlay: string;
    };
}

const CELESTIAL: WorldTheme = {
    id: 'celestial',
    renderer: { exposure: 1, envIntensity: 0.45, bloom: [0.7, 0.5, 0.93] },
    lights: {
        sky: '#8290e8',
        ground: '#120c22',
        ambient: 0.5,
        key: '#ffdcaa',
        keyIntensity: 2.3,
        rim: '#8a7dff',
        rimIntensity: 0.95,
        back: '#ffb867',
        backIntensity: 0.35,
    },
    table: {
        surface: 'obsidian',
        tone: '#ffffff',
        baseTone: '#8a8a9a',
        trim: { color: '#c99a4e', emissive: '#3a2408', emissiveIntensity: 0.35, roughness: 0.62 },
        channel: '#2a2f3e',
        floor: '#05060b',
        lip: '#ffc46e',
        emblem: '#ffd38a',
        labels: '#d9b46c',
        trackGlass: { color: '#06070d', emissive: '#000000', emissiveIntensity: 0 },
        trackWall: '#0d0e16',
    },
    dice: { trim: '#86683a', base: '#0c0d15', walls: '#3d3f4d', fittings: '#a07c3c', inlay: '#86652e' },
};

/**
 * An observation deck in a deep-sea station: brushed hull steel, cyan light
 * lines and amber running lights, over a sunken city.
 */
const ABYSS: WorldTheme = {
    id: 'abyss',
    renderer: { exposure: 1.05, envIntensity: 0.6, bloom: [0.55, 0.38, 0.9] },
    lights: {
        sky: '#7fdcff',
        ground: '#03141c',
        ambient: 0.6,
        key: '#d8f4ff',
        keyIntensity: 2.1,
        rim: '#2ccfff',
        rimIntensity: 1.15,
        back: '#ffb35c',
        backIntensity: 0.3,
    },
    table: {
        surface: 'hull',
        tone: '#ffffff',
        baseTone: '#7d8c96',
        trim: { color: '#86aabb', emissive: '#0d6f8c', emissiveIntensity: 0.55, roughness: 0.42 },
        channel: '#1c2a33',
        floor: '#02080c',
        lip: '#4fe3ff',
        emblem: '#ffc46e',
        labels: '#c9f6ff',
        trackGlass: { color: '#031820', emissive: '#0d93b5', emissiveIntensity: 0.55 },
        trackWall: '#0a1820',
    },
    dice: { trim: '#7d98a6', base: '#0a141b', walls: '#2b3a45', fittings: '#7593a3', inlay: '#5d7684' },
};

const WORLD_THEMES: Record<ThemeId, WorldTheme> = { celestial: CELESTIAL, abyss: ABYSS };

let active: WorldTheme = CELESTIAL;

/** The theme the world is being built in. */
export const worldTheme = (): WorldTheme => active;

/** Sets the theme the next world is built in (before constructing it). */
export function setWorldTheme(id: ThemeId): void {
    active = WORLD_THEMES[id];
}

const THEME_KEY = 'axis.meridian.theme';

/** The theme to start in: `?theme=` in the address, else the one last chosen, else Celestial. */
export function initialTheme(): ThemeId {
    const asked = new URLSearchParams(location.search).get('theme');
    if (isThemeId(asked)) return asked;
    try {
        const stored = localStorage.getItem(THEME_KEY);
        if (isThemeId(stored)) return stored;
    } catch {
        // Storage blocked: the default.
    }
    return 'celestial';
}

/** Remembers the chosen theme. */
export function storeTheme(id: ThemeId): void {
    try {
        localStorage.setItem(THEME_KEY, id);
    } catch {
        // Private mode or blocked storage: the choice just isn't remembered.
    }
}
