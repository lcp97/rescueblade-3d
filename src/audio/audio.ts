import { AMBIENCE_LOOP, Mix, Place, PLACES } from './ambience';
import type { Track } from './music';

/**
 * Original RescueBlade sounds through Web Audio.
 *
 * The original plays effects on numbered "puppetSound" channels and skips a
 * sound when its channel is busy (soundBusy). The same rule is kept here, so
 * splashes and warning beeps do not pile up. The bell is positional.
 */

export type SoundName =
  | 'engine'
  | 'seaking'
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
  'seaking',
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

/** Sounds that go round without a pause, stored without loss (see scripts/make-sounds.py). */
const LOSSLESS: ReadonlySet<SoundName> = new Set<SoundName>(['engine', 'seaking', 'sub-engine', 'hose', 'flames', 'steam', 'zap', 'unscrew']);

/** The music at full volume, next to the effects, and how far it steps back while somebody talks on the radio. */
const MUSIC_GAIN = 0.75;
const MUSIC_DUCK = 0.45;
/** Music is decoded at this rate: half the memory of 48 kHz, and nothing is missed under a rotor. */
const MUSIC_RATE = 32000;
/** The looped files start with a moment of silence from the MP3 coder: go round from here instead. */
const LOOP_FROM = 0.15;

/** How the rotor is heard. */
export interface RotorSound {
  /** 0 idle .. 1 working hard. */
  load: number;
  /** 0 .. 1: the blades slapping their own wake, coming down or turning hard. */
  slap: number;
  /** 0 outside .. 1 behind the cabin's glass. */
  inside: number;
  /** Speed of the rotor, 1 when it is up to speed. */
  turn: number;
}

/** Another aircraft within earshot. */
export interface OtherRotor {
  x: number;
  y: number;
  z: number;
  /** Pitch: a smaller machine spins faster. */
  rate: number;
}

interface Loop {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SoundName, AudioBuffer>();
  private channels = new Map<number, AudioBufferSourceNode>();
  private engine: (Loop & { name: SoundName; muffle: BiquadFilterNode; slap: GainNode }) | null = null;
  private other: (Loop & { panner: PannerNode }) | null = null;
  private readonly places = new Map<Place, AudioBuffer | null>();
  private readonly beds = new Map<Place, Loop>();
  private musicBus: GainNode | null = null;
  private track: Track | null = null;
  private tune: Loop | null = null;
  private tuneBuffer: { name: string; buffer: AudioBuffer } | null = null;
  private musicVolume = 0.6;
  private ambienceVolume = 1;
  private duckedUntil = 0;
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
      // Rotor, music, sea and an explosion at once must not clip: a limiter that only acts on the peaks.
      const limit = this.ctx.createDynamicsCompressor();
      limit.threshold.value = -4;
      limit.knee.value = 4;
      limit.ratio.value = 14;
      limit.attack.value = 0.002;
      limit.release.value = 0.18;
      this.master.connect(limit).connect(this.ctx.destination);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicVolume * MUSIC_GAIN;
      this.musicBus.connect(this.master);
      this.loading = this.load();
      this.startTune();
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
          const res = await fetch(`${this.baseUrl}sounds/${name}.${LOSSLESS.has(name) ? 'flac' : 'mp3'}`);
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
    this.setOther(null);
  }

  /** A loop at no volume yet. `from` and `length` say which part of the buffer goes round. */
  private loop(buffer: AudioBuffer, to: AudioNode, from = 0, length = buffer.duration): Loop {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = from;
    src.loopEnd = Math.min(buffer.duration, from + length);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(gain).connect(to);
    return { src, gain };
  }

  /** Lets a loop die away and stops it. */
  private fade(l: Loop, seconds: number): void {
    const t = this.ctx!.currentTime;
    l.gain.gain.setTargetAtTime(0, t, seconds / 3);
    l.src.stop(t + seconds * 1.5);
  }

  /** Remake: the music, one piece at a time; null lets it fade out. A new piece is fetched first. */
  setMusic(track: Track | null): void {
    if (track?.name === this.track?.name) return;
    this.track = track;
    if (this.tune) {
      this.fade(this.tune, 1.2);
      this.tune = null;
    }
    this.startTune();
  }

  setMusicVolume(v: number): void {
    this.musicVolume = v;
    // Nothing is fetched for a player who keeps it off.
    if (v === 0 && this.tune) {
      this.tune.src.stop();
      this.tune = null;
      this.tuneBuffer = null;
    }
    this.level();
    this.startTune();
  }

  private level(): void {
    if (!this.ctx || !this.musicBus) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.musicVolume * MUSIC_GAIN * (t < this.duckedUntil ? MUSIC_DUCK : 1), t, 0.15);
  }

  private async startTune(): Promise<void> {
    const { track } = this;
    if (!this.ctx || !this.musicBus || !track || this.musicVolume === 0 || this.tune) return;
    if (this.tuneBuffer?.name !== track.name) {
      this.tuneBuffer = null;
      try {
        const res = await fetch(`${this.baseUrl}music/${track.name}.mp3`);
        if (!res.ok) throw new Error(String(res.status));
        const buffer = await new OfflineAudioContext(2, 1, MUSIC_RATE).decodeAudioData(await res.arrayBuffer());
        // Another piece was asked for in the meantime.
        if (this.track?.name !== track.name) return;
        this.tuneBuffer = { name: track.name, buffer };
      } catch (err) {
        console.warn(`Music ${track.name} failed to load`, err);
        return;
      }
      if (this.tune || (this.musicVolume as number) === 0) return;
    }
    this.tune = this.loop(this.tuneBuffer!.buffer, this.musicBus, LOOP_FROM, track.loop);
    this.tune.gain.gain.value = 1;
    this.tune.src.start();
  }

  setAmbienceVolume(v: number): void {
    this.ambienceVolume = v;
  }

  /** Remake: the sea, the birds, the rain... each as loud as `mix` says. Called now and then; it glides. */
  setAmbience(mix: Mix): void {
    if (!this.ctx || !this.master) return;
    for (const p of PLACES) {
      const want = (mix[p] ?? 0) * this.ambienceVolume;
      let bed = this.beds.get(p);
      if (want > 0.01 && !bed) {
        const buffer = this.placeBuffer(p);
        if (!buffer) continue;
        bed = this.loop(buffer, this.master, LOOP_FROM, AMBIENCE_LOOP);
        // Not all from the top: two levels in a row do not start alike.
        bed.src.start(0, LOOP_FROM + Math.random() * (AMBIENCE_LOOP - 1));
        this.beds.set(p, bed);
      }
      if (!bed) continue;
      if (want <= 0.01) {
        this.fade(bed, 1);
        this.beds.delete(p);
      } else bed.gain.gain.setTargetAtTime(want, this.ctx.currentTime, 0.4);
    }
  }

  /** The loop of a place, fetched the first time a level needs it. */
  private placeBuffer(p: Place): AudioBuffer | null {
    const have = this.places.get(p);
    if (have !== undefined) return have;
    this.places.set(p, null);
    const { ctx } = this;
    void fetch(`${this.baseUrl}sounds/amb-${p}.mp3`)
      .then((res) => res.arrayBuffer())
      .then((data) => ctx!.decodeAudioData(data))
      .then((buffer) => this.places.set(p, buffer))
      .catch((err) => console.warn(`Sound of the ${p} failed to load`, err));
    return null;
  }

  /** Remake: the rotor of the nearest other aircraft, heard from where it is. */
  setOther(o: OtherRotor | null): void {
    const ctx = this.ctx;
    const buf = this.buffers.get('seaking');
    if (!ctx || !buf || !this.master) return;
    if (!o) {
      if (this.other) this.fade(this.other, 0.4);
      this.other = null;
      return;
    }
    if (!this.other) {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 130;
      panner.rolloffFactor = 1.5;
      panner.connect(this.master);
      this.other = { ...this.loop(buf, panner), panner };
      this.other.src.start();
    }
    const { panner, gain, src } = this.other;
    panner.positionX.value = o.x;
    panner.positionY.value = o.y;
    panner.positionZ.value = o.z;
    gain.gain.setTargetAtTime(0.9 * this.engineVolume, ctx.currentTime, 0.2);
    src.playbackRate.value = o.rate;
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
    // The music steps back for the voice.
    this.duckedUntil = ctx.currentTime + 3.2;
    this.level();
    setTimeout(() => this.level(), 3300);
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

  /**
   * The rotor (or the submarine's engine): its pitch and volume follow the
   * load, a second, deeper voice slaps when the blades cut their own wake,
   * and the cabin takes the edge off it all.
   */
  setEngine(on: boolean, { load, slap, inside, turn }: RotorSound, name: 'engine' | 'sub-engine' = 'engine'): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (!ctx || !buf || !this.master) return;
    if (this.engine && this.engine.name !== name) {
      this.engine.src.stop();
      this.engine = null;
    }
    if (on && !this.engine) {
      const muffle = ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.connect(this.master);
      const l = this.loop(buf, muffle);
      // The thump of the same loop, squeezed so that it hits.
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 150;
      band.Q.value = 0.9;
      const drive = ctx.createWaveShaper();
      drive.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 6));
      const slapGain = ctx.createGain();
      slapGain.gain.value = 0;
      l.src.connect(band).connect(drive).connect(slapGain).connect(muffle);
      l.src.start();
      this.engine = { ...l, name, muffle, slap: slapGain };
    }
    if (!this.engine) return;
    const e = this.engine;
    const t = ctx.currentTime;
    if (!on) {
      e.gain.gain.setTargetAtTime(0, t, 0.3);
      e.slap.gain.setTargetAtTime(0, t, 0.3);
      return;
    }
    const volume = this.engineVolume * Math.min(1, turn * 1.2);
    e.gain.gain.setTargetAtTime((0.35 + load * 0.2) * volume * (1 - 0.15 * inside), t, 0.1);
    e.slap.gain.setTargetAtTime(name === 'engine' ? slap * 0.3 * volume : 0, t, 0.12);
    e.muffle.frequency.setTargetAtTime(inside > 0.5 ? 1500 : 16000, t, 0.15);
    e.src.playbackRate.setTargetAtTime((0.92 + load * 0.2) * (0.4 + 0.6 * turn), t, 0.12);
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
