/**
 * Original RescueBlade sounds through Web Audio.
 *
 * The original plays effects on numbered "puppetSound" channels and skips a
 * sound when its channel is busy (soundBusy). The same rule is kept here, so
 * splashes and warning beeps do not pile up. The bell is positional.
 */

export type SoundName =
  | 'engine'
  | 'points'
  | 'splash'
  | 'refuel'
  | 'fuel-low'
  | 'mission-complete'
  | 'mission-failed'
  | 'bell'
  | 'hit'
  | 'hit-gull'
  | 'crash'
  | 'winch-down'
  | 'winch-up'
  | `guy-down-${1 | 2 | 3 | 4 | 5 | 6 | 7}`
  | 'guy-splash'
  | `oof-${1 | 2 | 3 | 4}`
  | 'grab-treasure'
  | 'get-treasure'
  | 'grab-fuel'
  | 'get-fuel'
  | 'get-tools'
  | `guy-up-${1 | 2 | 3 | 4 | 5 | 6 | 7}`
  | 'grab-gull';

const NAMES: SoundName[] = [
  'engine',
  'points',
  'splash',
  'refuel',
  'fuel-low',
  'mission-complete',
  'mission-failed',
  'bell',
  'hit',
  'hit-gull',
  'crash',
  'winch-down',
  'winch-up',
  'guy-down-1',
  'guy-down-2',
  'guy-down-3',
  'guy-down-4',
  'guy-down-5',
  'guy-down-6',
  'guy-down-7',
  'guy-splash',
  'oof-1',
  'oof-2',
  'oof-3',
  'oof-4',
  'grab-treasure',
  'get-treasure',
  'grab-fuel',
  'get-fuel',
  'get-tools',
  'guy-up-1',
  'guy-up-2',
  'guy-up-3',
  'guy-up-4',
  'guy-up-5',
  'guy-up-6',
  'guy-up-7',
  'grab-gull',
];

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SoundName, AudioBuffer>();
  private channels = new Map<number, AudioBufferSourceNode>();
  private engine: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private loading: Promise<void> | null = null;
  muted = false;
  private volume = 0.8;
  engineVolume = 1;
  private paused = false;

  constructor(private readonly baseUrl: string) {}

  /** Must be called from a user gesture (browsers block audio before one). */
  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
      this.loading = this.load();
    }
    if (this.ctx.state === 'suspended' && !this.paused) void this.ctx.resume();
  }

  /** Freezes every sound while the game is paused, as the original did (sound(n).pause()). */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  private async load(): Promise<void> {
    const ctx = this.ctx!;
    await Promise.all(
      NAMES.map(async (name) => {
        try {
          const res = await fetch(`${this.baseUrl}sounds/${name}.wav`);
          const buf = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(name, buf);
        } catch (err) {
          console.warn(`Sound ${name} failed to load`, err);
        }
      }),
    );
  }

  get ready(): Promise<void> {
    return this.loading ?? Promise.resolve();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
    return this.muted;
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.master && !this.muted) this.master.gain.value = v;
  }

  isBusy(channel: number): boolean {
    return this.channels.has(channel);
  }

  /**
   * Plays a sound on a channel. With `ifFree` the sound is skipped when the
   * channel is still playing (Lingo: if soundBusy(n) = 0 then puppetSound).
   */
  play(name: SoundName, channel: number, opts: { ifFree?: boolean; volume?: number; pan?: { x: number; y: number; z: number } } = {}): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf || !this.master) return;
    if (opts.ifFree && this.channels.has(channel)) return;
    this.channels.get(channel)?.stop();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = opts.volume ?? 1;
    let node: AudioNode = gain;
    if (opts.pan) {
      const p = ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 120;
      p.rolloffFactor = 1;
      p.positionX.value = opts.pan.x;
      p.positionY.value = opts.pan.y;
      p.positionZ.value = opts.pan.z;
      gain.connect(p);
      node = p;
    }
    src.connect(gain);
    node.connect(this.master);
    src.onended = () => {
      if (this.channels.get(channel) === src) this.channels.delete(channel);
    };
    this.channels.set(channel, src);
    src.start();
  }

  /** Stops every channel (Mission.ls does this when leaving a level). */
  stopAll(): void {
    for (const s of this.channels.values()) s.stop();
    this.channels.clear();
  }

  /** Looping engine whose pitch and volume follow the rotor load. */
  setEngine(on: boolean, load = 0): void {
    const ctx = this.ctx;
    const buf = this.buffers.get('engine');
    if (!ctx || !buf || !this.master) return;
    if (on && !this.engine) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.master);
      src.start();
      this.engine = { src, gain };
    }
    if (!this.engine) return;
    const t = ctx.currentTime;
    if (!on) {
      this.engine.gain.gain.setTargetAtTime(0, t, 0.3);
      return;
    }
    this.engine.gain.gain.setTargetAtTime((0.35 + load * 0.2) * this.engineVolume, t, 0.1);
    this.engine.src.playbackRate.setTargetAtTime(0.9 + load * 0.25, t, 0.1);
  }

  setListener(pos: { x: number; y: number; z: number }, forward: { x: number; y: number; z: number }): void {
    const l = this.ctx?.listener;
    if (!l || !l.positionX) return;
    l.positionX.value = pos.x;
    l.positionY.value = pos.y;
    l.positionZ.value = pos.z;
    l.forwardX.value = forward.x;
    l.forwardY.value = forward.y;
    l.forwardZ.value = forward.z;
    l.upX.value = 0;
    l.upY.value = 1;
    l.upZ.value = 0;
  }
}
