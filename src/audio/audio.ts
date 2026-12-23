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
  | 'explosion'
  | 'flames'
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
  | 'grab-gull'
  | 'hose'
  | 'thunder'
  | 'storm-wind'
  | 'crumpus'
  | `ouch-${1 | 2 | 3 | 4}`
  | 'zap'
  | 'heave'
  | 'heave-out'
  | 'valve-shut'
  | 'steam'
  | 'dug-out'
  | 'unscrew'
  | 'unscrewed'
  | 'whale'
  | 'slap-1'
  | 'slap-2'
  | 'claw-steal'
  | 'claw-back'
  | 'missile-1'
  | 'missile-2'
  | 'missile-hit'
  | 'enemy-plop'
  | 'help-me'
  | 'guy-free'
  | 'flee'
  | 'taunt'
  // From Bermuda Triangle.
  | 'eaten'
  | 'coconut'
  | 'bad-idea'
  | 'open-wide'
  | 'mouth-shut'
  | 'spit-out'
  | `bonk-${1 | 2 | 3}`
  | 'inhale'
  | 'exhale'
  | `gargle-${1 | 2}`
  | 'dome-donk'
  | 'dome-break'
  | 'gun-charge'
  | 'gun-fire'
  | 'abducted'
  | 'ufo-seen'
  | 'sub-engine'
  | 'snap';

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
  'explosion',
  'flames',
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
  'hose',
  'thunder',
  'storm-wind',
  'crumpus',
  'ouch-1',
  'ouch-2',
  'ouch-3',
  'ouch-4',
  'zap',
  'heave',
  'heave-out',
  'valve-shut',
  'steam',
  'dug-out',
  'unscrew',
  'unscrewed',
  'whale',
  'slap-1',
  'slap-2',
  'claw-steal',
  'claw-back',
  'missile-1',
  'missile-2',
  'missile-hit',
  'enemy-plop',
  'help-me',
  'guy-free',
  'flee',
  'taunt',
  'eaten',
  'coconut',
  'bad-idea',
  'open-wide',
  'mouth-shut',
  'spit-out',
  'bonk-1',
  'bonk-2',
  'bonk-3',
  'inhale',
  'exhale',
  'gargle-1',
  'gargle-2',
  'dome-donk',
  'dome-break',
  'gun-charge',
  'gun-fire',
  'abducted',
  'ufo-seen',
  'sub-engine',
  'snap',
];

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SoundName, AudioBuffer>();
  private channels = new Map<number, AudioBufferSourceNode>();
  private engine: { src: AudioBufferSourceNode; gain: GainNode; name: SoundName } | null = null;
  private alarm: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private gale: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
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

  /** Stops one channel (puppetSound(n, 0)). */
  stop(channel: number): void {
    this.channels.get(channel)?.stop();
    this.channels.delete(channel);
  }

  /** Stops every channel (Mission.ls does this when leaving a level). */
  stopAll(): void {
    for (const s of this.channels.values()) s.stop();
    this.channels.clear();
    this.setAlarm(false);
    this.setGale(0, 0);
  }

  /**
   * Remake: the gale at the end of the map howls (the storm wind of the
   * original, looped), louder and higher in a gust. Both from 0 to 1.
   */
  setGale(strength: number, gust: number): void {
    const ctx = this.ctx;
    const buf = this.buffers.get('storm-wind');
    if (!ctx || !buf || !this.master) return;
    if (strength > 0.01 && !this.gale) {
      const src = ctx.createBufferSource();
      src.buffer = windLoop(ctx, buf);
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.master);
      src.start();
      this.gale = { src, gain };
    }
    if (!this.gale) return;
    const t = ctx.currentTime;
    if (strength <= 0.01) {
      this.gale.gain.gain.setTargetAtTime(0, t, 0.2);
      this.gale.src.stop(t + 1.2);
      this.gale = null;
      return;
    }
    this.gale.gain.gain.setTargetAtTime(strength * (0.45 + 0.75 * gust), t, 0.12);
    this.gale.src.playbackRate.setTargetAtTime(0.85 + 0.4 * gust * strength, t, 0.2);
  }

  /** Remake: the click before and after a voice on the radio, with a breath of static. */
  radio(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.channels.get(RADIO_CHANNEL)?.stop();
    const src = ctx.createBufferSource();
    src.buffer = squelchBuffer(ctx);
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    src.connect(gain).connect(this.master);
    src.onended = () => {
      if (this.channels.get(RADIO_CHANNEL) === src) this.channels.delete(RADIO_CHANNEL);
    };
    this.channels.set(RADIO_CHANNEL, src);
    src.start();
  }

  /** Looping engine whose pitch and volume follow the rotor load; under water it is the submarine's. */
  setEngine(on: boolean, load = 0, name: 'engine' | 'sub-engine' = 'engine'): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf || !this.master) return;
    if (this.engine && this.engine.name !== name) {
      this.engine.src.stop();
      this.engine = null;
    }
    if (on && !this.engine) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.master);
      src.start();
      this.engine = { src, gain, name };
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

  /**
   * Remake: a cockpit siren for critical damage, a rising "whoop" every 0.8 s.
   * Synthesised once into a looping buffer, so pausing the audio context and
   * muting freeze it like every other sound.
   */
  setAlarm(on: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (on && !this.alarm) {
      const src = ctx.createBufferSource();
      src.buffer = sirenBuffer(ctx);
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.22;
      src.connect(gain).connect(this.master);
      src.start();
      this.alarm = { src, gain };
    } else if (!on && this.alarm) {
      const a = this.alarm;
      this.alarm = null;
      a.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      a.src.stop(ctx.currentTime + 0.2);
    }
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

let wind: AudioBuffer | null = null;

/** The steady part of the storm wind, its end faded into its start so it loops without a seam. */
function windLoop(ctx: AudioContext, from: AudioBuffer): AudioBuffer {
  if (wind && wind.sampleRate === from.sampleRate) return wind;
  const rate = from.sampleRate;
  const at = Math.round(rate * 0.2);
  const fade = Math.round(rate * 0.8);
  const n = Math.round(rate * 4.2);
  const s = from.getChannelData(0);
  const buf = ctx.createBuffer(1, n, rate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const k = Math.min(1, i / fade);
    d[i] = s[at + i] * Math.sqrt(k) + (k < 1 ? s[at + n + i] * Math.sqrt(1 - k) : 0);
  }
  wind = buf;
  return buf;
}

const RADIO_CHANNEL = 20;
let squelch: AudioBuffer | null = null;

/** Two short beeps into a tail of static, band-limited like a small loudspeaker. */
function squelchBuffer(ctx: AudioContext): AudioBuffer {
  if (squelch && squelch.sampleRate === ctx.sampleRate) return squelch;
  const rate = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.round(rate * 0.34), rate);
  const d = buf.getChannelData(0);
  let low = 0;
  let band = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate;
    const beep = t < 0.05 ? 1320 : t > 0.075 && t < 0.125 ? 1760 : 0;
    low += (Math.random() * 2 - 1 - low) * 0.42;
    band += (low - band) * 0.08;
    const hiss = t > 0.11 ? (low - band) * 0.9 * Math.min(1, (0.34 - t) / 0.12) : 0;
    d[i] = (beep ? Math.sin(2 * Math.PI * beep * t) * 0.6 : 0) + hiss;
  }
  squelch = buf;
  return buf;
}

let siren: AudioBuffer | null = null;

/** 0.5 s sweep from 560 to 1120 Hz, then 0.3 s of silence. */
function sirenBuffer(ctx: AudioContext): AudioBuffer {
  if (siren && siren.sampleRate === ctx.sampleRate) return siren;
  const rate = ctx.sampleRate;
  const on = 0.5;
  const buf = ctx.createBuffer(1, Math.round(rate * 0.8), rate);
  const d = buf.getChannelData(0);
  let phase = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate;
    if (t >= on) break;
    const f = 560 + 560 * (t / on);
    phase += (2 * Math.PI * f) / rate;
    const env = Math.min(1, t / 0.02, (on - t) / 0.06);
    // A soft square: a siren's buzz without the harshness of a pure square wave.
    d[i] = Math.tanh(3 * Math.sin(phase)) * 0.8 * env;
  }
  siren = buf;
  return buf;
}
