import { readText, writeText } from '../../storage';
import type { EnvironmentOptions } from './environment';

/**
 * The looks the 3D table can wear. A theme is chosen before the world is
 * built: the world, the board's materials and the environment read the active
 * theme as they construct, so switching themes rebuilds the world (the stage
 * does that). The HUD follows through CSS custom properties set on the page's
 * root element (`data-theme`, in the global styles).
 */
export type ThemeId = 'celestial' | 'sanctum' | 'abyss';

/** The themes, in the order the top bar cycles through them. */
export const THEMES: readonly { id: ThemeId; name: string; icon: string }[] = [
    { id: 'celestial', name: 'Celestial', icon: 'auto_awesome' },
    { id: 'sanctum', name: 'Sanctum', icon: 'account_balance' },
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
        /** Ambient occlusion's strength at desktop quality (0: none). */
        ao?: number;
        /** How much the screen's edges darken toward `vignetteColor` (0: none). */
        vignette?: number;
        vignetteColor?: string;
        /** How light is mapped to the screen (ACES when not given; Neutral keeps a bright scene's colors true). */
        toneMapping?: 'aces' | 'neutral' | 'agx';
        /**
         * What metal, glass and polished stone reflect: a sky (its zenith,
         * horizon and ground, and a sun toward the key light) instead of the
         * default neutral studio.
         */
        sky?: { zenith: string; horizon: string; ground: string; sun: string; sunIntensity: number };
    };
    /** The surroundings' palette (the Celestial environment's options; the Abyss draws its own). */
    environment?: EnvironmentOptions;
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
        /** The housing's surface: obsidian stone, brushed hull steel, or polished white marble. */
        surface: 'obsidian' | 'hull' | 'marble';
        tone: string;
        baseTone: string;
        /** The inlays, bands and fittings (gold, or steel). */
        trim: { color: string; emissive: string; emissiveIntensity: number; roughness: number };
        channel: string;
        floor: string;
        /** The lit line around the board's well, and the emblem's core. */
        lip: string;
        emblem: string;
        /** How brightly the squares glow from within (1 as tuned; a bright room needs more). */
        tileGlow?: number;
        /** The helix's frame raised into a plinth this high (0: a flat frame). */
        plinth?: number;
        /** The helix's steps in a lacquered color (its stone when not given). */
        steps?: string;
        /** The helix's strands as polished metal, Light's and Dark's (glowing in the sides' colors when not given). */
        strands?: { light: string; dark: string };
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
        /** The tray floor and its engraved compass (near-black and old gold when not given). */
        floor?: string;
        lines?: string;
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

/**
 * A temple above the clouds at daybreak: polished white marble and gold under
 * a cool blue sky light and a warm sun, a sea of pale cloud below. The board
 * sits in a deep navy well so its lit squares still lead.
 */
const SANCTUM: WorldTheme = {
    id: 'sanctum',
    renderer: {
        exposure: 0.85,
        envIntensity: 0.5,
        // A bright scene: only what is lit from within (squares, effects, the beam) may bloom.
        bloom: [0.45, 0.45, 2.4],
        vignette: 0.55,
        ao: 0.75,
        vignetteColor: '#1b2a66',
        toneMapping: 'neutral',
        sky: { zenith: '#3e5fae', horizon: '#c9d8f4', ground: '#7e8fb6', sun: '#fff1d6', sunIntensity: 3 },
    },
    environment: {
        background: '#3d5299',
        fogColor: '#7088c8',
        fogStart: 8,
        fogRange: 80,
        stone: [206, 211, 222],
        sky: {
            nadir: '#b9c9ee',
            horizon: '#6f8ad0',
            zenith: '#0c1844',
            nebulaCore: '#b9c9ff',
            nebulaVeil: '#4766b6',
            nebula: 0.4,
            warm: '#ffe2b0',
            warmAmount: 0.35,
            stars: 1100,
        },
        platform: { stone: '#ffffff', gold: '#d6aa5a', marble: true },
        // No obsidian monoliths or debris: the temple's ruins float there instead.
        monoliths: [],
        debris: { count: 0 },
        ringMetal: '#c9cfdc',
        // The beam rises from a mountain's peak instead of the obsidian tower.
        monument: { beam: '#ffe6b8', beamCore: '#ffffff', halo: '#fff0d6', tower: false, tip: 3, z: -52, scale: 1.4, glow: 0.25 },
        mountain: { height: 62, radius: 24, stone: '#9eabcb', path: '#ffd27a' },
        temple: {},
        clouds: [
            { y: -34, size: 150, scale: 0.011, coverage: 0.5, softness: 0.42, opacity: 0.95, inner: 60, outer: 145, wind: [0.0009, 0.0004], shadow: '#7487bb', light: '#f2f6ff', warm: 0.45, platformShadow: 0, minQuality: 0 },
            { y: -17, size: 80, scale: 0.02, coverage: 0.52, softness: 0.34, opacity: 0.75, inner: 26, outer: 75, wind: [-0.0016, 0.0007], shadow: '#8396c6', light: '#f6f8ff', warm: 0.5, platformShadow: 0.4, minQuality: 2 },
            { y: -6.5, size: 34, scale: 0.05, coverage: 0.5, softness: 0.3, opacity: 0.6, inner: 11, outer: 26, wind: [0.004, 0.0012], shadow: '#8c9dcb', light: '#ffffff', warm: 0.3, platformShadow: 0.5, minQuality: 1 },
        ],
        motes: { warm: '#fff0c8', cool: '#dfe8ff', brightness: 0.8 },
    },
    lights: {
        sky: '#cfdcff',
        ground: '#3a4878',
        ambient: 0.3,
        key: '#fff0dc',
        keyIntensity: 2.5,
        rim: '#b4ceff',
        rimIntensity: 0.7,
        back: '#ffe2ae',
        backIntensity: 0.3,
    },
    table: {
        surface: 'marble',
        tone: '#ffffff',
        baseTone: '#c3cbdb',
        trim: { color: '#e0b562', emissive: '#4a3008', emissiveIntensity: 0.18, roughness: 0.3 },
        channel: '#1a2452',
        floor: '#0a1030',
        lip: '#ffd27a',
        emblem: '#ffe2a0',
        plinth: 0.16,
        tileGlow: 1.7,
        steps: '#16214f',
        strands: { light: '#e6bb62', dark: '#8a7fd0' },
        labels: '#2a3874',
        trackGlass: { color: '#0a1234', emissive: '#1a2c70', emissiveIntensity: 0.3 },
        trackWall: '#121a44',
    },
    dice: { trim: '#e3bb6a', base: '#e9ebf1', walls: '#c9a35a', fittings: '#e0b562', inlay: '#c99a48', floor: '#121c4a', lines: '#c9a250' },
};

const WORLD_THEMES: Record<ThemeId, WorldTheme> = { celestial: CELESTIAL, sanctum: SANCTUM, abyss: ABYSS };

let active: WorldTheme = CELESTIAL;

/** The theme the world is being built in. */
export const worldTheme = (): WorldTheme => active;

/** Sets the theme the next world is built in (before constructing it). */
export function setWorldTheme(id: ThemeId): void {
    active = WORLD_THEMES[id];
}

const THEME_KEY = 'axis.theme';

/** The theme to start in: `?theme=` in the address, else the one last chosen, else Celestial. */
export function initialTheme(): ThemeId {
    const asked = new URLSearchParams(location.search).get('theme');
    if (isThemeId(asked)) return asked;
    const stored = readText(THEME_KEY);
    return isThemeId(stored) ? stored : 'celestial';
}

/** Remembers the chosen theme. */
export function storeTheme(id: ThemeId): void {
    writeText(THEME_KEY, id);
}
