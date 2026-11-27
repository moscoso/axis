import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Meridian } from 'axis-models';

export const FACE_ICON: Record<Meridian.Face, string> = {
    fire: 'local_fire_department',
    water: 'water_drop',
    earth: 'landscape',
    air: 'air',
    light: 'light_mode',
    dark: 'dark_mode',
    wild: 'contrast',
};

@Component({
    selector: 'app-meridian-die',
    standalone: true,
    template: `
        <button
            type="button"
            class="die"
            [attr.data-face]="face()"
            [class.selected]="selected()"
            [class.used]="used()"
            [class.compact]="compact()"
            [disabled]="!clickable()"
            [attr.aria-label]="face() + ' die' + (used() ? ', used' : '')"
            (click)="picked.emit()">
            <span class="material-symbols-outlined" aria-hidden="true">{{ icon[face()] }}</span>
            <span class="name">{{ face() }}</span>
        </button>
    `,
    styles: `
        .die {
            --c: #fff;
            display: inline-flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            width: 64px;
            height: 64px;
            border-radius: 12px;
            border: 2px solid var(--c);
            background: color-mix(in srgb, var(--c) 14%, #0b1020);
            color: var(--c);
            box-shadow: 0 0 10px color-mix(in srgb, var(--c) 40%, transparent);
            cursor: default;
            transition: transform 120ms ease, box-shadow 120ms ease, opacity 120ms ease;
        }
        .die:not(:disabled) { cursor: pointer; }
        .die:not(:disabled):hover { transform: translateY(-2px); }
        .die.selected {
            transform: translateY(-3px);
            box-shadow: 0 0 0 3px #fff, 0 0 18px var(--c);
        }
        /* A chosen die sways and its light swells and ebbs, like the 3D dice. */
        .die.selected { animation: chosen 2.6s ease-in-out infinite; }
        @keyframes chosen {
            0%, 100% { transform: translateY(-3px) rotate(-4deg); filter: brightness(1.05); }
            50% { transform: translateY(-3px) rotate(4deg); filter: brightness(1.4); }
        }
        @media (prefers-reduced-motion: reduce) { .die.selected { animation: none; } }
        .die.used { opacity: 0.3; box-shadow: none; }
        .die.compact { width: 46px; height: 46px; border-radius: 10px; }
        .compact .material-symbols-outlined { font-size: 22px; }
        .compact .name { font-size: 0.5rem; }
        .material-symbols-outlined { font-size: 28px; }
        .name { font-size: 0.62rem; letter-spacing: 0.08em; text-transform: uppercase; }
        [data-face='fire'] { --c: var(--color-fire); }
        [data-face='water'] { --c: var(--color-water); }
        [data-face='earth'] { --c: var(--color-earth); }
        [data-face='air'] { --c: var(--color-air); }
        [data-face='light'] { --c: var(--color-light); }
        [data-face='dark'] { --c: var(--color-dark); }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianDie {
    readonly face = input.required<Meridian.Face>();
    readonly selected = input(false);
    readonly used = input(false);
    readonly clickable = input(false);
    /** Smaller die for the 3D HUD. */
    readonly compact = input(false);
    readonly picked = output<void>();

    readonly icon = FACE_ICON;
}
