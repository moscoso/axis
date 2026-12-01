import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PlayerSide } from 'axis-models';
import { ICON } from './hud-text';

export interface ForceNotice {
    text: string;
    side: PlayerSide | null;
    id: number;
}

const NAME: Record<PlayerSide, string> = { light: 'Light', dark: 'Dark' };

/**
 * The Force at a glance, beside the track: who it favors and by how much,
 * who that makes lead the next cycle, and how far it is to a Forcebreak.
 * While a move is previewed it adds what the move would do to the Force; a
 * notice (a side seizing the Force) flashes across it.
 */
@Component({
    selector: 'app-hud-force-status',
    standalone: true,
    template: `
        <div class="chip" [class.light]="side() === 'light'" [class.dark]="side() === 'dark'">
            <div class="head">
                @if (side(); as s) {
                    <span class="material-symbols-outlined" aria-hidden="true">{{ icon[s] }}</span>
                }
                <b>{{ title() }}</b>
            </div>
            @if (leadLine(); as lead) {
                <div class="line">{{ lead }}</div>
            }
            <div class="line dim">{{ toWin() }}</div>
            @if (previewLine(); as p) {
                <div class="preview" [class.light]="p.side === 'light'" [class.dark]="p.side === 'dark'">
                    <span>{{ p.text }}</span>
                    @if (p.tag) {
                        <b [class.win]="p.win">{{ p.tag }}</b>
                    }
                </div>
            }
            @if (notice(); as n) {
                @for (id of [n.id]; track id) {
                    <div class="notice" [class.light]="n.side === 'light'" [class.dark]="n.side === 'dark'">{{ n.text }}</div>
                }
            }
        </div>
    `,
    styles: `
        :host { position: absolute; left: 0; top: 0; pointer-events: none; will-change: transform; z-index: 1; }
        .chip {
            --c: #e9e4ff;
            position: relative;
            font: 600 calc(10.5px * var(--s, 1)) / 1.35 Oxanium, system-ui, sans-serif;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            color: #cfd3e6;
            padding: 6px 10px 7px;
            border-radius: 8px;
            background: var(--hud-quiet, rgba(7, 8, 16, 0.72));
            box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 35%, transparent), 0 6px 18px rgba(0, 0, 0, 0.35);
            white-space: nowrap;
            text-align: right;
        }
        .light { --c: var(--force-light, #ffc978); }
        .dark { --c: var(--force-dark, #9a7bff); }
        .head { display: flex; align-items: center; justify-content: flex-end; gap: 5px; color: var(--c); }
        .head b { font: 800 calc(15px * var(--s, 1)) / 1.1 Orbitron, Oxanium, sans-serif; letter-spacing: 0.08em; }
        .head span { font-size: calc(17px * var(--s, 1)); }
        .dim { opacity: 0.62; }
        .preview { margin-top: 4px; padding-top: 4px; border-top: 1px dashed color-mix(in srgb, var(--c) 50%, transparent); color: #fff; }
        .preview b { display: block; color: var(--c); }
        .preview b.win { animation: wave 0.9s ease-in-out infinite alternate; }
        .notice {
            position: absolute; inset: 0; display: grid; place-items: center; padding: 0 10px; border-radius: 8px;
            font: 800 calc(11.5px * var(--s, 1)) / 1.2 Orbitron, sans-serif; color: #fff;
            background: color-mix(in srgb, var(--c) 30%, rgba(7, 8, 16, 0.92));
            box-shadow: 0 0 22px color-mix(in srgb, var(--c) 60%, transparent);
            animation: notice 2.4s ease forwards;
        }
        @keyframes notice { 0% { opacity: 0; transform: scale(1.1); } 10%, 75% { opacity: 1; transform: none; } 100% { opacity: 0; } }
        @keyframes wave { to { opacity: 0.55; } }
        @media (prefers-reduced-motion: reduce) { .notice, .preview b.win { animation: none; } }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HudForceStatus {
    /** The Force as the track shows it. */
    readonly value = input.required<number>();
    /** Each side's Forcebreak: the track's end, less the steps its Atom Nukes broke off. */
    readonly lightTarget = input.required<number>();
    readonly darkTarget = input.required<number>();
    /** Whether the Force decides the next cycle's lead (the lead rule). */
    readonly leadByForce = input(true);
    /** This cycle's lead: with an even Force, the other side leads next. */
    readonly lead = input<PlayerSide | null>(null);
    /** Over: no next cycle to lead. */
    readonly over = input(false);
    /** Where a previewed move would take the Force (null: no preview). */
    readonly preview = input<number | null>(null);
    readonly notice = input<ForceNotice | null>(null);

    readonly icon = ICON;

    readonly side = computed<PlayerSide | null>(() => (this.value() > 0 ? 'light' : this.value() < 0 ? 'dark' : null));

    readonly title = computed(() => {
        const s = this.side();
        return s ? `${NAME[s]} +${Math.abs(this.value())}` : 'Even';
    });

    readonly leadLine = computed(() => {
        if (!this.leadByForce() || this.over()) return null;
        if (this.side()) return 'Leads next cycle';
        const lead = this.lead();
        return lead ? `${NAME[lead === 'light' ? 'dark' : 'light']} leads next` : null;
    });

    private targetOf(side: PlayerSide): number {
        return side === 'light' ? this.lightTarget() : this.darkTarget();
    }

    readonly toWin = computed(() => {
        const s = this.side();
        if (!s) {
            const [light, dark] = [this.lightTarget(), this.darkTarget()];
            return light === dark ? `${light} each to Forcebreak` : `Light ${light}, Dark ${dark} to Forcebreak`;
        }
        const left = this.targetOf(s) - Math.abs(this.value());
        return left <= 0 ? 'Forcebreak' : `${left} to Forcebreak`;
    });

    readonly previewLine = computed(() => {
        const p = this.preview();
        const v = this.value();
        if (p === null || p === v) return null;
        const side: PlayerSide = p > v ? 'light' : 'dark';
        const at = p === 0 ? 'even' : `${NAME[p > 0 ? 'light' : 'dark']} ${Math.abs(p)}`;
        const win = p !== 0 && Math.abs(p) >= this.targetOf(p > 0 ? 'light' : 'dark');
        const takes = this.leadByForce() && p !== 0 && Math.sign(p) !== Math.sign(v);
        return { side, text: `+${Math.abs(p - v)} Force → ${at}`, tag: win ? 'Forcebreak · wins' : takes ? 'Takes the lead' : '', win };
    });
}
