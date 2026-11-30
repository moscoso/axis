import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * The button for the one action a dialog is there for (starting a game): a
 * dark stone cut like the game's Spar, long and pointed at both ends, in a gold
 * hairline with a lit line inside it. A light runs along that line. Pointing
 * at the button lengthens and sharpens the stone and lights it from below;
 * pressing it pulls the stone in and flashes it. It is a plain `<button>` in
 * every other way.
 *
 * The stone is three layers of one six-sided cut, each inset a little more
 * (`--t`): the gold, the lit line, the stone. `--d` is how deep the points
 * are cut and `--grow` how far the stone stops short of the button's ends;
 * changing those two is the whole morph.
 */
@Component({
    selector: 'button[appJewel]',
    standalone: true,
    template: `
        <span class="rim" aria-hidden="true"></span>
        <span class="edge" aria-hidden="true"></span>
        <span class="body" aria-hidden="true"></span>
        <span class="label"><ng-content /></span>
    `,
    styles: `
        :host {
            --d: 20px;
            --grow: 10px;
            position: relative;
            isolation: isolate;
            display: inline-grid;
            place-items: center;
            height: 56px;
            min-width: 280px;
            padding: 0 64px;
            border: 0;
            background: none;
            color: #dff3ff;
            font: 700 1.05rem var(--font-display);
            letter-spacing: 0.26em;
            text-transform: uppercase;
            cursor: pointer;
            filter: drop-shadow(0 0 7px rgba(70, 190, 255, 0.35));
            transition: filter 220ms ease, scale 120ms ease, color 220ms ease;
            -webkit-tap-highlight-color: transparent;
        }
        .rim, .edge, .body {
            position: absolute;
            z-index: -1;
            inset: 0 var(--grow);
            /* clip-path only hides the sheen as it crosses; without this it still widens the dialog (a scrollbar mid-hover). */
            overflow: hidden;
            /* 0.48 and 1.3 keep a layer's slanted sides parallel to the layer outside it. */
            clip-path: polygon(
                calc(var(--d) + var(--t) * 0.48) var(--t),
                calc(100% - var(--d) - var(--t) * 0.48) var(--t),
                calc(100% - var(--t) * 1.3) 50%,
                calc(100% - var(--d) - var(--t) * 0.48) calc(100% - var(--t)),
                calc(var(--d) + var(--t) * 0.48) calc(100% - var(--t)),
                calc(var(--t) * 1.3) 50%
            );
            transition: inset 240ms cubic-bezier(0.2, 0.9, 0.25, 1), clip-path 240ms cubic-bezier(0.2, 0.9, 0.25, 1), filter 220ms ease;
        }
        .rim {
            --t: 0px;
            background: linear-gradient(180deg, #f3deaa, #b78f47 45%, #6f5220 55%, #d8b673);
        }
        /* The lit line, and the light that runs along it. */
        .edge {
            --t: 1.5px;
            background: linear-gradient(100deg, #2a86b8 0 42%, #d6f8ff 50%, #2a86b8 58% 100%) 100% 0 / 260% 100%;
            animation: run 4.2s linear infinite;
        }
        /* The stone: dark glass with a hard horizon, its left point lit and its right point in shade. */
        .body {
            --t: 3.5px;
            background:
                linear-gradient(90deg, rgba(150, 215, 255, 0.1) 0 calc(var(--d) + 4px), transparent 0 calc(100% - var(--d) - 4px), rgba(0, 0, 0, 0.28) 0),
                linear-gradient(180deg, #223758 0%, #101b33 49%, #060b18 51%, #0d1930 100%);
        }
        /* The light inside it, from below. */
        .body::before {
            content: '';
            position: absolute;
            inset: 0;
            background: radial-gradient(70% 120% at 50% 115%, rgba(80, 200, 255, 0.6), transparent 70%);
            opacity: 0.35;
            transition: opacity 220ms ease;
        }
        /* A sheen that crosses it once when it is pointed at. */
        .body::after {
            content: '';
            position: absolute;
            inset: 0;
            background: linear-gradient(105deg, transparent 40%, rgba(200, 240, 255, 0.28) 50%, transparent 60%);
            translate: -110% 0;
        }
        .label {
            position: relative;
            /* Letter spacing trails the last letter; this puts the word back in the middle. */
            padding-left: 0.26em;
            text-shadow: 0 0 12px rgba(110, 220, 255, 0.5);
            transition: letter-spacing 240ms cubic-bezier(0.2, 0.9, 0.25, 1);
        }

        :host(:hover:not(:disabled)) {
            --d: 27px;
            --grow: 0px;
            color: #fff;
            filter: drop-shadow(0 0 16px rgba(110, 220, 255, 0.7));
        }
        :host(:hover:not(:disabled)) .edge { filter: brightness(1.6); }
        :host(:hover:not(:disabled)) .body::before { opacity: 0.8; }
        :host(:hover:not(:disabled)) .body::after { animation: sweep 650ms ease-out both; }
        :host(:hover:not(:disabled)) .label { letter-spacing: 0.34em; }

        :host(:active:not(:disabled)) {
            --d: 15px;
            --grow: 7px;
            scale: 0.97;
            filter: drop-shadow(0 0 22px rgba(170, 235, 255, 0.95));
        }
        :host(:active:not(:disabled)) .rim,
        :host(:active:not(:disabled)) .edge,
        :host(:active:not(:disabled)) .body { transition-duration: 90ms; }
        :host(:active:not(:disabled)) .edge { filter: brightness(2.2); }
        :host(:active:not(:disabled)) .body::before { opacity: 1; }

        :host(:focus-visible) { outline: 2px solid #bfeeff; outline-offset: 5px; border-radius: 8px; }
        :host(:disabled) { filter: grayscale(0.8) brightness(0.6); cursor: default; }
        :host(:disabled) .edge { animation: none; }

        @keyframes run {
            to { background-position: 0 0; }
        }
        @keyframes sweep {
            to { translate: 110% 0; }
        }
        /* A narrow phone: no wider than the row it fills. */
        @media (max-width: 380px) {
            :host { min-width: 0; padding: 0 32px; }
        }
        @media (prefers-reduced-motion: reduce) {
            :host, .rim, .edge, .body, .body::before, .label { transition: none; }
            .edge, :host(:hover:not(:disabled)) .body::after { animation: none; }
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JewelButton {}
