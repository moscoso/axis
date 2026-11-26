/**
 * Every sound the 3D board plays. Each cue loads `sounds/meridian/<cue>.wav`
 * from `pwa/public`. The files there are generated placeholders: replace one
 * with a real sound of the same name (or change its `file` here to use .mp3 or
 * .ogg) and it is picked up on the next load. A missing file just plays nothing.
 */
export const SOUND_CUES = {
    'dice-throw': { file: 'dice-throw.wav', volume: 0.5, when: 'The dice leave the hand at the start of a round.' },
    'dice-hit': { file: 'dice-hit.wav', volume: 0.7, when: 'Each time a die knocks the tray or another die (scaled by impact).' },
    'die-draft': { file: 'die-draft.wav', volume: 0.6, when: 'A drafted die lifts out of the tray.' },
    'die-select': { file: 'die-select.wav', volume: 0.5, when: 'You select one of your dice.' },
    'rune-place': { file: 'rune-place.wav', volume: 0.8, when: 'A Rune lands on its square.' },
    'pulse': { file: 'pulse.wav', volume: 0.6, when: 'A new Rune pulses into the 8 squares around it.' },
    'charge': { file: 'charge.wav', volume: 0.6, when: 'A Rune flips to Active.' },
    'exhaust': { file: 'exhaust.wav', volume: 0.6, when: 'A Rune flips to Exhausted.' },
    'shatter': { file: 'shatter.wav', volume: 0.8, when: 'A Rune shatters.' },
    'overflow': { file: 'overflow.wav', volume: 0.6, when: 'A charge overflows from an Active Rune.' },
    'rift-move': { file: 'rift-move.wav', volume: 0.7, when: 'The Rift orb moves one step.' },
    'crux-charge': { file: 'crux-charge.wav', volume: 0.6, when: 'A Crux dial turns (v1.3).' },
    'rift-push': { file: 'rift-push.wav', volume: 0.6, when: 'A Light or Dark die pushes the Rift.' },
    'skip': { file: 'skip.wav', volume: 0.5, when: 'A die with no legal use is skipped.' },
    'round-start': { file: 'round-start.wav', volume: 0.6, when: 'A new round begins.' },
    'win': { file: 'win.wav', volume: 0.7, when: 'You win (or anyone wins, in pass and play).' },
    'lose': { file: 'lose.wav', volume: 0.7, when: 'The bot wins, or a draw.' },
} as const;

export type SoundCue = keyof typeof SOUND_CUES;

export interface PlayOptions {
    /** Multiplies the cue's volume. */
    volume?: number;
    /** Playback rate; 1 is normal pitch. */
    rate?: number;
    /** Seconds from now. */
    delay?: number;
}

const BASE = 'sounds/meridian/';
const MASTER = 0.7;

/**
 * Plays the cues through Web Audio. The context starts suspended and resumes on
 * the first pointer or key press, as browsers require. `stopAll` silences
 * anything still scheduled (used when an animation is cancelled).
 */
export class SoundBank {
    private ctx: AudioContext | null = null;
    private master: GainNode | null = null;
    private readonly buffers = new Map<SoundCue, AudioBuffer>();
    private readonly live = new Set<AudioBufferSourceNode>();
    private muted = false;
    private loading: Promise<void> | null = null;

    constructor() {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return;
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = MASTER;
        this.master.connect(this.ctx.destination);
        window.addEventListener('pointerdown', this.unlock, true);
        window.addEventListener('keydown', this.unlock, true);
        this.loading = this.load();
    }

    private readonly unlock = () => {
        if (this.ctx?.state === 'suspended') void this.ctx.resume();
    };

    private async load(): Promise<void> {
        const ctx = this.ctx;
        if (!ctx) return;
        await Promise.all(
            (Object.keys(SOUND_CUES) as SoundCue[]).map(async cue => {
                try {
                    const response = await fetch(BASE + SOUND_CUES[cue].file);
                    if (!response.ok) return;
                    this.buffers.set(cue, await ctx.decodeAudioData(await response.arrayBuffer()));
                } catch {
                    // A missing or undecodable placeholder plays nothing.
                }
            })
        );
    }

    setMuted(muted: boolean): void {
        this.muted = muted;
        if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : MASTER, this.ctx.currentTime, 0.02);
        if (muted) this.stopAll();
    }

    play(cue: SoundCue, options: PlayOptions = {}): void {
        const ctx = this.ctx;
        const buffer = this.buffers.get(cue);
        if (!ctx || !this.master || !buffer || this.muted || ctx.state !== 'running') return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = options.rate ?? 1;
        const gain = ctx.createGain();
        gain.gain.value = SOUND_CUES[cue].volume * (options.volume ?? 1);
        source.connect(gain).connect(this.master);
        source.onended = () => {
            this.live.delete(source);
            gain.disconnect();
        };
        this.live.add(source);
        source.start(ctx.currentTime + Math.max(0, options.delay ?? 0));
    }

    stopAll(): void {
        for (const source of this.live) {
            try {
                source.stop();
            } catch {
                // Already stopped.
            }
        }
        this.live.clear();
    }

    /** Resolves once every available cue has loaded (for tests). */
    ready(): Promise<void> {
        return this.loading ?? Promise.resolve();
    }

    dispose(): void {
        window.removeEventListener('pointerdown', this.unlock, true);
        window.removeEventListener('keydown', this.unlock, true);
        this.stopAll();
        void this.ctx?.close();
        this.ctx = null;
    }
}
