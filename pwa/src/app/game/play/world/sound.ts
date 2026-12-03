/**
 * Every sound the 3D board plays. Each cue loads `sounds/<cue>.wav`
 * from `pwa/public`. The files there are generated placeholders: replace one
 * with a real sound of the same name (or change its `file` here to use .mp3 or
 * .ogg) and it is picked up on the next load. A missing file just plays nothing.
 */
export const SOUND_CUES = {
    'dice-throw': { file: 'dice-throw.wav', volume: 0.5, when: 'The dice leave the hand at the start of a cycle.' },
    'dice-hit': { file: 'dice-hit.wav', volume: 0.7, when: 'Each time a die knocks the tray or another die (scaled by impact).' },
    'die-pick': { file: 'die-draft.wav', volume: 0.6, when: 'A picked die lifts out of the tray.' },
    'die-select': { file: 'die-select.wav', volume: 0.5, when: 'You select one of your dice.' },
    'seed': { file: 'seed.wav', volume: 0.8, when: 'A Seeded piece forms on its square.' },
    'wave': { file: 'pulse.wav', volume: 0.6, when: 'A piece waves; pitched up, a die is used on a piece.' },
    'grow': { file: 'evolve.wav', volume: 0.6, when: 'A Rune Grows into a Spar; lower, a Core gathers itself to become an Atom.' },
    'atom': { file: 'atom.wav', volume: 0.6, when: 'A Spar Grows into an Atom.' },
    'hack': { file: 'attack.wav', volume: 0.6, when: 'A ray drops a Spar to a Rune; lower, a dropped Atom lands as a Core.' },
    'void': { file: 'break.wav', volume: 0.8, when: 'A Rune is voided; an Atom splits when a ray drops it or it is Nuked.' },
    'warp': { file: 'warp.wav', volume: 0.6, when: 'Dice fly into a Nuked piece; slower, the ring turns.' },
    'force-gain': { file: 'force-gain.wav', volume: 0.6, when: 'Energy flies to the Force (a Pull, an Atom pulling).' },
    'force-move': { file: 'force-move.wav', volume: 0.55, when: 'The Force marble starts to move: a rising glass resonance.' },
    'force-tick': { file: 'force-tick.wav', volume: 0.45, when: 'The marble crosses a notch on its way (higher toward either end).' },
    'force-arrive': { file: 'force-arrive.wav', volume: 0.6, when: 'The marble settles on its notch: a deep chime.' },
    'force-shift': { file: 'force-shift.wav', volume: 0.55, when: 'A side takes the lead on the Force: the chord shifts.' },
    'force-victory': { file: 'force-victory.wav', volume: 0.7, when: 'The marble reaches an end (Forcebreak): a celestial crescendo.' },
    'commit': { file: 'commit.wav', volume: 0.7, when: 'You commit a move with the action button (or Enter, or a second tap): an activation.' },
    'cycle-start': { file: 'cycle-start.wav', volume: 0.6, when: 'A new cycle begins.' },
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

const BASE = 'sounds/';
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
