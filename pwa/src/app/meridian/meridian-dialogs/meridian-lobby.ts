import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SidePreference } from 'axis-models';
import { MeridianController } from '../meridian.controller';

const PREFERENCE: Record<SidePreference, string> = { light: 'wants Light', dark: 'wants Dark', random: 'any side' };

/**
 * An online table before its game starts: its code and invite link, its two
 * seats, and what you can do there (sit down, seat the server bot, leave).
 * It closes by itself once both seats are taken and the game is dealt.
 */
@Component({
    selector: 'app-meridian-lobby',
    standalone: true,
    template: `
        @if (game.lobbyOpen()) {
            @let online = game.online;
            <div class="overlay">
                <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="lobby-title">
                    <h2 id="lobby-title">Table {{ online.room() }}</h2>
                    <p class="muted">Send the link to the other player. The game starts as soon as both seats are taken.</p>
                    <div class="field">
                        <input class="text" type="text" readonly aria-label="Invite link" [value]="link()" (focus)="$any($event.target).select()" />
                        <button type="button" class="btn" (click)="share()">{{ copied() ? 'Copied' : canShare ? 'Share' : 'Copy link' }}</button>
                    </div>
                    <ul class="seats">
                        @for (seat of seats(); track $index) {
                            <li>
                                @if (seat) {
                                    <b>{{ seat.user.name }}</b>
                                    @if (seat.user.id === online.me()?.id) {
                                        <span class="tag">You</span>
                                    }
                                    <span class="muted">{{ preference(seat.sidePreference) }}</span>
                                } @else {
                                    <span class="muted">Waiting for a player…</span>
                                }
                            </li>
                        }
                    </ul>
                    @if (online.status() !== 'online') {
                        <p class="muted">{{ online.status() === 'offline' ? 'Offline: trying to reconnect…' : 'Connecting…' }}</p>
                    }
                    @if (online.error(); as error) {
                        <p class="error" role="alert">{{ error }}</p>
                    }
                    <div class="row">
                        <button type="button" class="btn" (click)="game.leaveOnline()">Leave table</button>
                        @if (free()) {
                            @if (online.mySeat() === null) {
                                <button type="button" class="btn primary" (click)="online.sit(game.setup().humanSide)">Sit down</button>
                            } @else {
                                <button type="button" class="btn primary" (click)="online.addBot()">Play the server bot</button>
                            }
                        }
                    </div>
                </div>
            </div>
        }
    `,
    styleUrl: './meridian-lobby.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeridianLobby {
    readonly game = inject(MeridianController);
    readonly copied = signal(false);
    readonly canShare = typeof navigator.share === 'function';

    readonly seats = computed(() => this.game.online.table()?.seats ?? [null, null]);
    readonly free = computed(() => this.seats().some(seat => !seat));
    /** This page with the table's code: opening it joins the table and takes the free seat. */
    readonly link = computed(() => `${location.origin}${location.pathname}?room=${this.game.online.room() ?? ''}`);

    preference(pref: SidePreference | null): string {
        return pref ? PREFERENCE[pref] : PREFERENCE.random;
    }

    /** The phone's share sheet where there is one, else the clipboard. */
    async share(): Promise<void> {
        const url = this.link();
        if (this.canShare) {
            try {
                await navigator.share({ title: 'AXIS: Meridian', text: `Play Meridian with me at table ${this.game.online.room()}`, url });
                return;
            } catch {
                // Dismissed: fall back to copying.
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            this.copied.set(true);
            setTimeout(() => this.copied.set(false), 1800);
        } catch {
            // No clipboard (plain http): the link stays selectable in its box.
        }
    }
}
