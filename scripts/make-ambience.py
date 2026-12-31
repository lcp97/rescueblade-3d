"""Makes the sounds of the places: sea, rain, birds, night, cold wind, lava and the deep.

Usage: python3 scripts/make-ambience.py [name ...]
Needs numpy and ffmpeg with libmp3lame. Writes public/sounds/amb-<name>.mp3.

Everything is synthesised and seeded: the same script gives the same sound.
Each one goes round: noise is shaped in the frequency domain, calls and drops
wrap past the end, and so does the echo. The file goes on for TAIL seconds
past the loop, so the silence an MP3 has at its ends is never played (see
Ambience in src/audio/ambience.ts, which knows LOOP).
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

OUT = Path(__file__).resolve().parent.parent / 'public' / 'sounds'
SR = 32000
LOOP = 18.0
TAIL = 0.6
N = int(SR * LOOP)
T = np.arange(N) / SR
FREQ = np.fft.rfftfreq(N, 1 / SR)


def noise(rng, low, high, slope=0.0, steep=2.0):
    """Noise between two frequencies, falling by `slope` (1 = pink) in between."""
    spec = rng.normal(size=len(FREQ)) + 1j * rng.normal(size=len(FREQ))
    f = np.maximum(FREQ, 1)
    gain = f ** (-slope / 2) / np.sqrt(1 + (low / f) ** (2 * steep)) / np.sqrt(1 + (f / high) ** (2 * steep))
    gain[0] = 0
    x = np.fft.irfft(spec * gain, N)
    return x / np.sqrt(np.mean(x ** 2))


def wander(rng, turns, depth=1.0):
    """A slow curve round 0 that meets itself at the end: `turns` is its fastest swing per loop."""
    x = sum(rng.normal() * np.sin(2 * np.pi * (k * T / LOOP + rng.random())) / np.sqrt(k) for k in range(1, turns + 1))
    return depth * x / np.abs(x).max()


def add(out, at, sound, pan=0.0, gain=1.0):
    """Mixes a short sound in at `at` seconds, round the end if need be; pan -1..1."""
    i = (int(at * SR) + np.arange(len(sound))) % N
    a = (pan + 1) * np.pi / 4
    out[0, i] += sound * gain * np.cos(a)
    out[1, i] += sound * gain * np.sin(a)


def echo(rng, x, seconds, wet, dark=3500):
    """An open-air echo: noise that dies away, different on each side."""
    t = np.arange(N) / SR
    out = x.copy()
    for ch in range(2):
        tail = noise(rng, 200, dark) * np.exp(-t * 6.9 / seconds) * (t > 0.012)
        tail /= np.sqrt(np.sum(tail ** 2))
        out[ch] += wet * np.fft.irfft(np.fft.rfft(x[ch]) * np.fft.rfft(tail), N)
    return out


def sea(rng):
    out = np.zeros((2, N))
    hush = [noise(rng, 90, 700, 1), noise(rng, 90, 700, 1)]
    for ch in range(2):
        out[ch] += 0.25 * hush[ch] * (1 + 0.3 * wander(rng, 5))
    # Six waves of unlike size: each gathers, breaks bright, and drains away hissing.
    at = 0.0
    gaps = np.array([2.6, 3.4, 2.7, 3.6, 2.5, 3.2])
    gaps *= LOOP / gaps.sum()
    for gap in gaps:
        size = rng.uniform(0.6, 1.0)
        rise, fall = rng.uniform(1.1, 1.6), rng.uniform(2.6, 3.6)
        rel = (T - at + LOOP / 2) % LOOP - LOOP / 2
        swell = np.where(rel < 0, np.exp(-((rel / rise) ** 2) * 2.2), np.exp(-np.maximum(rel, 0) / fall * 2.4))
        crash = np.where(rel < 0, np.exp(-((rel / 0.35) ** 2) * 2), np.exp(-np.maximum(rel, 0) / 0.9))
        drain = np.where(rel > 0, (1 - np.exp(-np.maximum(rel, 0) / 0.5)) * np.exp(-np.maximum(rel, 0) / 1.5), 0)
        pan = rng.uniform(-0.6, 0.6)
        for ch, side in enumerate((1 - pan * 0.6, 1 + pan * 0.6)):
            out[ch] += size * side * (0.55 * swell * noise(rng, 120, 900, 1) + 0.5 * crash * noise(rng, 350, 3200, 1) + 0.16 * drain * noise(rng, 2200, 7500, 0.5))
        at += gap
    return out


def rain(rng):
    out = np.stack([0.5 * noise(rng, 900, 7000, 0.7) + 0.35 * noise(rng, 250, 1200, 1) for _ in range(2)])
    out *= 1 + 0.18 * wander(rng, 7)
    # Single drops close by, each a tiny ping.
    for _ in range(900):
        f = rng.uniform(1400, 5200)
        t = np.arange(int(SR * 0.012)) / SR
        add(out, rng.random() * LOOP, np.sin(2 * np.pi * f * t * (1 + 4 * t)) * np.exp(-t * 480), rng.uniform(-1, 1), rng.uniform(0.2, 1.3) ** 2)
    return out


def whistle(freqs, amps, seconds, harm=0.12):
    """A birdlike whistle through these pitches, with a little of the octave in it."""
    n = int(SR * seconds)
    x = np.linspace(0, 1, n)
    k = np.linspace(0, 1, len(freqs))
    f = np.interp(x, k, freqs)
    a = np.interp(x, k, amps) * np.minimum(1, np.minimum(x, 1 - x) * 12)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return a * (np.sin(ph) + harm * np.sin(2 * ph))


def birds(rng):
    calls = np.zeros((2, N))
    singers = [
        # base pitch, notes of the phrase, seconds a note, rest between notes
        (2600, [(1, 1.18, 1.05), (1.1, 0.92), (1.25, 1.3, 0.95)], 0.13, 0.07),
        (3600, [(1, 1.12)] * 5, 0.055, 0.05),
        (1750, [(1, 1.03, 0.86), (0.98, 0.84)], 0.27, 0.12),
        (4300, [(1.1, 0.88)] * 7, 0.035, 0.03),
        (2150, [(0.8, 1.2), (1.2, 1.18, 0.9)], 0.19, 0.05),
    ]
    for base, phrase, length, rest in singers:
        pan = rng.uniform(-0.9, 0.9)
        far = rng.uniform(0.35, 1.0)
        for at in np.sort(rng.random(rng.integers(3, 6)) * LOOP):
            t = at
            tune = rng.uniform(0.96, 1.05)
            for note in phrase:
                add(calls, t, whistle([base * tune * k for k in note], np.linspace(1, 0.7, len(note)), length), pan, 0.3 * far)
                t += length + rest
    # Leaves stirring in the breeze, and insects high above it all.
    out = echo(rng, calls, 1.3, 0.7)
    rustle = (0.55 + 0.45 * wander(rng, 6)) ** 2
    for ch in range(2):
        out[ch] += 0.035 * rustle * noise(rng, 1500, 6000, 1) + 0.006 * noise(rng, 5200, 6800) * (1 + 0.6 * np.sin(2 * np.pi * 23 * T))
    return out


def night(rng):
    out = np.zeros((2, N))
    # Crickets: trills of pulses, each insect with its own pitch, pace and place.
    for f, pace, trill, pan, gain in ((4350, 2.0, 3, -0.7, 0.20), (4710, 2.5, 4, 0.55, 0.14), (3980, 1.5, 3, 0.1, 0.09), (5200, 3.0, 2, 0.9, 0.06)):
        count = int(round(pace * LOOP))
        for i in range(count):
            for p in range(trill):
                t = np.arange(int(SR * 0.016)) / SR
                add(out, (i + rng.normal() * 0.02) / pace + p * 0.031, np.sin(2 * np.pi * f * t) * np.sin(np.pi * t / t[-1]) ** 1.2, pan, gain)
    # A frog or two by the water.
    for at in (2.2, 2.75, 9.1, 9.6, 10.1, 15.3):
        t = np.arange(int(SR * 0.2)) / SR
        croak = np.sin(2 * np.pi * (330 + 70 * t / 0.2) * t) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 42 * t))) * np.sin(np.pi * t / 0.2)
        add(out, at, np.convolve(croak, np.hanning(24) / 12, 'same'), -0.35, 0.09)
    out = echo(rng, out, 0.9, 0.35)
    for ch in range(2):
        out[ch] += 0.03 * noise(rng, 100, 900, 1.2) * (1 + 0.4 * wander(rng, 4))
    return out


def cold(rng):
    out = np.zeros((2, N))
    blow = (0.6 + 0.4 * wander(rng, 6)) ** 1.6
    for ch in range(2):
        out[ch] += 0.8 * blow * noise(rng, 130, 600, 1.2) + 0.12 * blow ** 2 * noise(rng, 1500, 5000, 1)
        # The whistle round the corners: narrow bands that come and go.
        for f in (410, 545, 730, 960):
            come = np.maximum(0, wander(rng, 9)) ** 1.5
            out[ch] += 0.3 * come * blow * noise(rng, f * 0.97, f * 1.03, 0, 9)
    return out


def lava(rng):
    out = np.zeros((2, N))
    rumble = noise(rng, 28, 95, 0.6, 3) * (0.7 + 0.3 * wander(rng, 8))
    for ch in range(2):
        out[ch] += 0.9 * rumble + 0.4 * noise(rng, 60, 260, 1) + 0.05 * noise(rng, 1200, 5000, 1) * (0.5 + 0.5 * wander(rng, 11)) ** 2
    # Thick bubbles: a blip that rises as it bursts.
    for _ in range(46):
        d = rng.uniform(0.07, 0.17)
        t = np.arange(int(SR * d)) / SR
        f0 = rng.uniform(70, 190)
        add(out, rng.random() * LOOP, np.sin(2 * np.pi * f0 * (t + 2.6 * t * t / d)) * np.exp(-t / d * 3) * np.minimum(1, t * 300), rng.uniform(-0.8, 0.8), rng.uniform(0.4, 1.6))
    return out


def deep(rng):
    out = np.zeros((2, N))
    for ch in range(2):
        out[ch] += 0.7 * noise(rng, 40, 210, 1, 3) * (1 + 0.3 * wander(rng, 5)) + 0.07 * noise(rng, 300, 900, 1)
    # Strings of bubbles going up past the ear.
    for _ in range(13):
        at, pan = rng.random() * LOOP, rng.uniform(-0.9, 0.9)
        for k in range(rng.integers(3, 11)):
            d = rng.uniform(0.025, 0.06)
            t = np.arange(int(SR * d)) / SR
            f0 = rng.uniform(380, 900) * (1 + k * 0.05)
            add(out, at + k * rng.uniform(0.05, 0.11), np.sin(2 * np.pi * f0 * (t + 4 * t * t)) * np.exp(-t / d * 4) * np.minimum(1, t * 600), pan, rng.uniform(0.12, 0.4))
    # Something big, far away.
    for at, f0, f1 in ((3.5, 210, 150), (12.0, 170, 235)):
        add(out, at, whistle([f0, (f0 + f1) / 2, f1], [0.6, 1, 0.4], 2.2, 0.3), rng.uniform(-0.5, 0.5), 0.16)
    return echo(rng, out, 2.6, 0.5, 900)


# How loud each is in the file (RMS, dB): about as loud as it should be next to the others.
PLACES = {'sea': (sea, -23), 'rain': (rain, -23), 'birds': (birds, -31), 'night': (night, -31), 'cold': (cold, -24), 'lava': (lava, -22), 'deep': (deep, -23)}


def main():
    for name in sys.argv[1:] or PLACES:
        make, level = PLACES[name]
        x = make(np.random.default_rng(sum(map(ord, name))))
        x -= x.mean(axis=1, keepdims=True)
        x *= 10 ** (level / 20) / np.sqrt(np.mean(x ** 2))
        x = np.tanh(x * 1.1) / 1.1
        x = np.concatenate([x, x[:, : int(TAIL * SR)]], axis=1)
        pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2').tobytes()
        out = OUT / f'amb-{name}.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-codec:a', 'libmp3lame', '-b:a', '72k', str(out)], input=pcm, check=True)
        print(f'{out.name}: peak {np.abs(x).max():.2f}, {out.stat().st_size // 1000} kB')


if __name__ == '__main__':
    main()
