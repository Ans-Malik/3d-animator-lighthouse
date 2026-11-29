#!/usr/bin/env python3
"""Generate an ORIGINAL royalty-free soundtrack + SFX for the 15 s sample.
No copyrighted material; everything is synthesized here. Deterministic.
Outputs: sound/music.wav + sound/sfx/*.wav + sound/cues.json
"""
import json, math, os
import numpy as np

SR = 48000
OUT = os.path.dirname(os.path.abspath(__file__))
SND = os.path.join(OUT, "sound")
SFX = os.path.join(SND, "sfx")
os.makedirs(SFX, exist_ok=True)

LENGTH = 15.0

def save_wav(path, data):
    """data: float32 numpy array shape (n,) mono or (n,2) stereo in [-1,1]."""
    import wave
    data = np.clip(np.asarray(data, dtype=np.float32), -1.0, 1.0)
    if data.ndim == 1:
        data = np.stack([data, data], axis=1)
    pcm = (data * 32767.0).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())

def env(n, attack, release, sustain=1.0):
    """simple AR envelope over n samples."""
    a = int(attack * SR); r = int(release * SR)
    e = np.ones(n, dtype=np.float32) * sustain
    a = min(a, n); r = min(r, n - a)
    if a > 0: e[:a] *= np.linspace(0, 1, a, endpoint=False)
    if r > 0: e[n - r:] *= np.linspace(1, 0, r, endpoint=True)
    return e

def sine(freq, n, phase=0.0):
    t = np.arange(n) / SR
    return np.sin(2 * math.pi * freq * t + phase).astype(np.float32)

def noise(n, seed=0):
    rng = np.random.default_rng(seed)
    return rng.standard_normal(n).astype(np.float32)

# ---------- SFX ----------
def pop(path):
    n = int(0.14 * SR); t = np.arange(n) / SR
    # bright click + short bell body, energy in 1-8 kHz for phone speakers
    body = (0.5 * np.sin(2*math.pi*880*t) + 0.3*np.sin(2*math.pi*1320*t) + 0.2*np.sin(2*math.pi*2200*t)).astype(np.float32)
    click = noise(n, 1) * np.exp(-t / 0.004) * 0.4
    sig = (body * np.exp(-t / 0.045) + click) * 0.8
    save_wav(path, sig * env(n, 0.001, 0.06))

def click(path):
    n = int(0.05 * SR); t = np.arange(n) / SR
    # mechanical switch click, bright transient + tiny body
    sig = (noise(n, 2) * np.exp(-t / 0.006) * 0.6 + 0.3*np.sin(2*math.pi*1800*t)*np.exp(-t/0.01)).astype(np.float32)
    save_wav(path, sig * env(n, 0.0005, 0.03))

def typing(path, seconds=1.12):
    n = int(seconds * SR); sig = np.zeros(n, dtype=np.float32)
    rng = np.random.default_rng(3)
    # key taps roughly every ~0.085 s, like the on-screen typing; keep tails
    t = 0.0
    i = 0
    while t < seconds - 0.02:
        k = int(t * SR); ln = int(0.018 * SR)
        seg = (noise(ln, 100 + i) * np.exp(-np.arange(ln)/SR / 0.004) * 0.55
               + 0.25*np.sin(2*math.pi*2400*np.arange(ln)/SR)*np.exp(-np.arange(ln)/SR/0.005)).astype(np.float32)
        end = min(k + ln, n); sig[k:end] += seg[:end - k]
        # slightly irregular timing + tiny pauses between words
        t += 0.075 + 0.02 * rng.random() + (0.06 if i % 5 == 4 else 0.0)
        i += 1
    save_wav(path, sig * 0.9)

def notify(path):
    n = int(0.30 * SR); t = np.arange(n) / SR
    # two-tone chime, rising; 1-8 kHz content
    a = np.sin(2*math.pi*880*t) * np.exp(-t/0.12) * (t >= 0)
    b = np.sin(2*math.pi*1320*t) * np.exp(-(t-0.09)/0.14) * (t >= 0.09)
    sig = (0.55*a + 0.45*np.nan_to_num(b)).astype(np.float32)
    save_wav(path, sig * env(n, 0.002, 0.18))

def thud(path):
    n = int(0.22 * SR); t = np.arange(n) / SR
    # landing: low body (felt) + bright click on top (heard on phones); tail kept
    body = np.sin(2*math.pi*120*t + 6*np.exp(-t/0.02)) * np.exp(-t/0.09) * 0.6
    click = noise(n, 4) * np.exp(-t/0.005) * 0.4
    sig = (body + click).astype(np.float32)
    save_wav(path, sig * env(n, 0.001, 0.12))

def whoosh(path):
    n = int(0.45 * SR); t = np.arange(n) / SR
    nz = noise(n, 5)
    # crude band-pass via smoothing difference; air around 2-8 kHz, rising then falling
    sm = np.convolve(nz, np.ones(8)/8, mode="same")
    air = (nz - sm).astype(np.float32)
    shape = np.sin(math.pi * np.clip(t/0.45, 0, 1)) ** 1.5
    sig = air * shape * 0.5
    save_wav(path, sig * env(n, 0.02, 0.2))

pop(os.path.join(SFX, "pop.wav"))
click(os.path.join(SFX, "click.wav"))
typing(os.path.join(SFX, "typing.wav"))
notify(os.path.join(SFX, "notify.wav"))
thud(os.path.join(SFX, "thud.wav"))
whoosh(os.path.join(SFX, "whoosh.wav"))

# ---------- original royalty-free music bed ----------
def music(seconds=LENGTH + 1.0):
    n = int(seconds * SR); t = np.arange(n) / SR
    bpm = 76.0; beat = 60.0 / bpm
    out = np.zeros((n, 2), dtype=np.float32)
    # gentle synth pad: slow chord progression (Am - F - C - G), warm, soft
    chords = [
        [220.0, 261.63, 329.63],   # Am
        [174.61, 220.0, 261.63],   # F
        [196.0, 246.94, 329.63],   # C-ish (G + B + E)
        [196.0, 246.94, 293.66],   # G
    ]
    bar = 4 * beat
    for i in range(n):
        ch = chords[int((t[i] % (4*bar)) // bar) % 4]
        # smooth crossfade between bars
        phase = (t[i] % bar) / bar
        fade = 0.5 - 0.5*math.cos(2*math.pi*phase)
        c0 = chords[(int((t[i] % (4*bar)) // bar) - 1) % 4]
        c1 = ch
        mixc = [(1-fade)*a + fade*b for a, b in zip(c0, c1)]
        v = 0.0
        for f in mixc:
            v += math.sin(2*math.pi*f*t[i]) + 0.15*math.sin(2*math.pi*2*f*t[i])
        v /= len(mixc)
        out[i, 0] += 0.16 * v
        out[i, 1] += 0.16 * v
    # soft kick on each beat
    kn = int(0.12 * SR); kt = np.arange(kn)/SR
    kick = (np.sin(2*math.pi*(55*kt + 120*np.exp(-kt/0.02))) * np.exp(-kt/0.10)).astype(np.float32)
    kick += (noise(kn, 6)*np.exp(-kt/0.004)*0.3).astype(np.float32)
    nb = int(seconds / beat) + 1
    for b in range(nb):
        k = int(b*beat*SR); end = min(k+kn, n)
        out[k:end] += (kick[:end-k] * 0.5)[:, None]
    # quiet hi-hat on off-beats (1-8 kHz), keep tails
    hn = int(0.03*SR); hkt = np.arange(hn)/SR
    hat = (noise(hn, 7) * np.exp(-hkt/0.008)).astype(np.float32)
    for b in range(nb*2):
        k = int((b*beat*0.5 + beat*0.5)*SR); end = min(k+hn, n)
        if k < n: out[k:end, 0] += hat[:end-k]*0.06; out[k:end, 1] += hat[:end-k]*0.06
    # master fade in/out
    fi = int(0.05*SR); fo = int(0.8*SR)
    out[:fi] *= np.linspace(0,1,fi,endpoint=False)[:,None]
    out[n-fo:] *= np.linspace(1,0,fo,endpoint=True)[:,None]
    # trim to `seconds`, slight width
    peak = float(np.max(np.abs(out))) or 1.0
    out = out / peak * 0.7
    return out

save_wav(os.path.join(SND, "music.wav"), music())

# ---------- cues.json ----------
cues = {
    "length": LENGTH,
    "target_lufs": -14,
    "music": {"file": "sound/music.wav", "start": 0.0, "gain_db": -14, "duck": False, "fade_out": 0.8},
    "sfx": [
        {"file": "sound/sfx/whoosh.wav", "at": 0.00, "gain_db": -10, "why": "camera slowly pulls back"},
        {"file": "sound/sfx/click.wav",  "at": 1.20, "gain_db": -8,  "why": "lighthouse lantern clicks on"},
        {"file": "sound/sfx/pop.wav",    "at": 1.00, "gain_db": -12, "why": "caption 'A'"},
        {"file": "sound/sfx/pop.wav",    "at": 1.18, "gain_db": -12, "why": "caption 'light'"},
        {"file": "sound/sfx/pop.wav",    "at": 1.36, "gain_db": -12, "why": "caption 'in'"},
        {"file": "sound/sfx/pop.wav",    "at": 1.52, "gain_db": -12, "why": "caption 'the'"},
        {"file": "sound/sfx/pop.wav",    "at": 1.70, "gain_db": -12, "why": "caption 'dark.'"},
        {"file": "sound/sfx/pop.wav",    "at": 9.60, "gain_db": -12, "why": "caption 'Still'"},
        {"file": "sound/sfx/pop.wav",    "at": 9.85, "gain_db": -12, "why": "caption 'here.'"},
    ],
}
with open(os.path.join(SND, "cues.json"), "w") as f:
    json.dump(cues, f, indent=2)

print("sound ->", SND)
