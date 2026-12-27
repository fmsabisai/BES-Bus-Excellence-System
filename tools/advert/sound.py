# The music, the sound effects and the mix for the BES advert. Everything is made here from numbers: no samples, no bought or borrowed music.
# python sound.py <folder with the voice files> <out folder>
import sys, json, numpy as np
from scipy import signal
from scipy.io import wavfile
V, OUT = sys.argv[1], sys.argv[2]; SR = 48000; BPM = 118; BEAT = 60 / BPM; BAR = 4 * BEAT; S16 = BEAT / 4; LEN = 45.0; N = int(LEN * SR)
CUT = [0, 2 * BAR, 5 * BAR, 7 * BAR, 10 * BAR, 12 * BAR, 15 * BAR, 18 * BAR]; rng = np.random.default_rng(7)
mus, fx, drum = (np.zeros((N, 2)) for _ in range(3)); send = np.zeros((N, 2))
def put(bus, t, x, g=1, pan=0, rev=0):
    i = int(round(t * SR))
    if i >= N or i < 0: return
    x = x[:N - i]; s = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * g * 1.414 if x.ndim == 1 else x * g; bus[i:i + len(s)] += s
    if rev: send[i:i + len(s)] += s * rev
T = lambda d: np.arange(int(d * SR)) / SR
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def bp(x, a, b, o=2): return signal.sosfilt(signal.butter(o, [a, b], 'band', fs=SR, output='sos'), x)
def lp(x, f, o=2): return signal.sosfilt(signal.butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return signal.sosfilt(signal.butter(o, f, 'high', fs=SR, output='sos'), x)
noise = lambda d: rng.standard_normal(int(d * SR))
def marimba(m, d=.9): t = T(d); f = hz(m); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 5.5) + .35 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * 16) + .12 * np.sin(2 * np.pi * f * 9.6 * t) * np.exp(-t * 38)) * np.minimum(t / .002, 1)
def kalimba(m, d=1.4): t = T(d); f = hz(m); return (np.sin(2 * np.pi * f * t + .8 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t * 14)) * np.exp(-t * 3.6) + .18 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 22)) * np.minimum(t / .002, 1)
def bell(m, d=1.6): t = T(d); f = hz(m); return (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 4) + .25 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 9)) * np.exp(-t * 4.2) * np.minimum(t / .001, 1)
def bass(m, d): t = T(d); f = hz(m) * (1 + .9 * np.exp(-t * 60)); x = np.sin(2 * np.pi * np.cumsum(f) / SR); return np.tanh(2.2 * x * np.exp(-t * 2.6)) * np.minimum(t / .003, 1) * np.minimum((d - t) / .02, 1)
def pad(ms, d, cut=1400, up=.5):
    t = T(d); o = np.zeros((len(t), 2))
    for m in ms:
        for k, c in enumerate([-.09, -.03, .04, .1]): x = signal.sawtooth(2 * np.pi * hz(m + c) * t + rng.random() * 6); o[:, k % 2] += x
    e = np.minimum(t / up, 1) * np.minimum((d - t) / .35, 1); return np.stack([lp(o[:, 0], cut), lp(o[:, 1], cut)], 1) * e[:, None] / len(ms) / 2
def kick(): t = T(.42); return np.tanh(1.8 * np.sin(2 * np.pi * np.cumsum(46 + 130 * np.exp(-t * 38)) / SR) * np.exp(-t * 8)) + .25 * noise(.42) * np.exp(-t * 400)
def clap(): t = T(.3); x = bp(noise(.3), 900, 4200); e = sum(np.where(t >= o, np.exp(-(t - o) * k), 0) for o, k in [(0, 180), (.011, 180), (.023, 22)]); return x * e
def shaker(a): t = T(.09); return hp(noise(.09), 6500) * np.exp(-((t - .022) / .02) ** 2) * a
def drumhit(f, d=.35, sl=0): t = T(d); return (np.sin(2 * np.pi * np.cumsum(f * (1 + .5 * np.exp(-t * 45))) / SR) * np.exp(-t * 11) + sl * bp(noise(d), 1200, 5200) * np.exp(-t * 60))
def crash(d=2.6): t = T(d); return hp(noise(d), 4200) * np.exp(-t * 2.1)
def boom(): t = T(2.2); return np.tanh(1.6 * np.sin(2 * np.pi * np.cumsum(30 + 70 * np.exp(-t * 9)) / SR) * np.exp(-t * 1.9))
def swoosh(d=.95, lo=300, hi=7000, peak=.62, l2r=True):
    n = int(d * SR); x = rng.standard_normal(n); t = np.linspace(0, 1, n); f = lo * (hi / lo) ** np.where(t < peak, t / peak, 1 - .75 * (t - peak) / (1 - peak)); y = np.zeros(n); lowv = bandv = 0.; q = .55
    c = 2 * np.sin(np.pi * np.minimum(f, SR / 6.5) / SR)
    for i in range(n): lowv += c[i] * bandv; h = x[i] - lowv - q * bandv; bandv += c[i] * h; y[i] = bandv
    e = np.where(t < peak, (t / peak) ** 2.4, ((1 - t) / (1 - peak)) ** 1.7); y = y * e; y /= np.abs(y).max(); p = t if l2r else 1 - t; return np.stack([y * np.cos(p * np.pi / 2), y * np.sin(p * np.pi / 2)], 1)
def sparkle(t0, n=14, d=1.1, g=.05, up=True):
    sc = [86, 88, 90, 93, 95, 98, 100, 102, 105, 107, 110]
    for i in range(n): k = i / n; m = sc[min(len(sc) - 1, int((k if up else 1 - k) * len(sc) + rng.random() * 1.5))]; put(fx, t0 + d * k ** .9 + rng.random() * .03, bell(m, 1.1), g * (.6 + .4 * rng.random()), rng.uniform(-.8, .8), .9)
def riser(t0, d, g): n = int(d * SR); t = np.linspace(0, 1, n); x = hp(rng.standard_normal(n), 900) * t ** 3; y = signal.sawtooth(2 * np.pi * np.cumsum(110 * 2 ** (t * 2.6)) / SR) * t ** 2 * .25; put(fx, t0, lp(y, 3000) + x * .5, g, 0, .4)

# ---- harmony: D, A, B minor, G ----
CH = [(38, [62, 66, 69, 74]), (45, [61, 64, 69, 73]), (47, [62, 66, 71, 74]), (43, [62, 67, 71, 74])]; ch = lambda b: CH[b % 4]
for b in range(22):
    r, c = ch(b); t = b * BAR; full = 5 <= b < 21; last = b >= 21
    if last: continue
    put(mus, t, pad(c, BAR + .35, 700 if b < 5 else 1500 if b < 18 else 2200, .7 if b < 5 else .15), .17 if b < 5 else .13, 0, .5)
    if b < 5: # quiet opening, tense while people wait
        for i, k in enumerate([0, 2, 1, 3, 2, 1, 3, 2]):
            if b < 2 or i % 2 == 0: put(mus, t + i * BEAT / 2, kalimba(c[k] + (12 if i == 3 else 0)), .15, -.4 + .1 * i, .6)
        if b < 2: put(mus, t, bass(r, BAR * .9), .2)
    else:
        for i, on in enumerate([1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0]): # marimba
            if on: k = [0, 2, 1, 3, 2, 0, 3, 1][i % 8]; put(mus, t + i * S16 + (S16 * .08 if i % 2 else 0), marimba(c[k] + 12), .15 * (1.2 if i % 4 == 0 else .85), -.35 if i % 2 else .35, .25)
        for p, l, o in [(0, 2.6, 0), (3, 2, 0), (6, 2, 12), (10, 1.6, 0), (11, 2, 7), (14, 1.7, 0)]: put(mus, t + p * S16, bass(r + (o if r + o < 57 else 0), l * S16), .17)
MEL = {0: [(0, 78), (3, 81), (6, 78), (8, 76), (10, 74)], 1: [(0, 76), (4, 73), (6, 76), (10, 81)], 2: [(0, 83), (3, 81), (6, 78), (10, 74), (12, 78)], 3: [(0, 79), (4, 78), (6, 74), (8, 76), (12, 71)]}
for b in list(range(5, 7)) + list(range(10, 12)) + list(range(15, 21)):
    for p, m in MEL[b % 4]: put(mus, b * BAR + p * S16, kalimba(m), .17 if b < 18 else .21, .15, .7); b >= 18 and put(mus, b * BAR + p * S16, bell(m + 12, .8), .025, -.3, .8)
# ---- drums ----
for b in range(5, 21):
    t = b * BAR; brk = b in (9, 14, 17)
    for q in range(4):
        if not (brk and q > 1): put(drum, t + q * BEAT, kick(), .31)
        if q % 2: put(drum, t + q * BEAT, clap(), .3, .05, .25)
    for i in range(16): put(drum, t + i * S16 + (S16 * .1 if i % 2 else 0), shaker(1 if i % 4 == 2 else .55), .16, .3)
    for p, f, sl in [(3, 190, .3), (6, 250, .2), (7, 190, .3), (11, 250, .2), (13, 165, .3), (14, 250, .3)]: put(drum, t + p * S16, drumhit(f, .3, sl), .15, -.35, .2)
    if brk:
        for i, f in enumerate([165, 165, 190, 190, 220, 250, 290, 330]): put(drum, t + BAR / 2 + i * S16, drumhit(f, .3, .5), .14 + .02 * i, -.5 + i / 7, .3)
# ---- sounds that belong to the picture ----
put(fx, 0, lp(bp(noise(5), 200, 900), 700) * np.sin(np.pi * T(5) / 5) ** 2, .05)                               # morning wind
sparkle(.5, 7, 1.6, .025); put(fx, CUT[1] - .62, swoosh(), .30, rev=.3)
k = 0; t = CUT[1] + .5; step = .5                                                                            # the clock goes faster and faster
while t < CUT[2] - .35: put(fx, t, bp(noise(.03), 1800 if k % 2 else 2600, 6000) * np.exp(-T(.03) * 160), .5 + .02 * k, -.4 if k % 2 else .4, .15); step *= .91; t += max(step, .075); k += 1
riser(CUT[2] - 2.0, 2.0, .22)
put(fx, CUT[2], boom(), .8); put(fx, CUT[2], crash(), .2, 0, .5); sparkle(CUT[2] + .1, 26, 1.8, .05); put(fx, CUT[2] + 1.25, swoosh(.8, 500, 8000), .16, rev=.3); sparkle(CUT[2] + 1.8, 9, .6, .035)
for i, c in enumerate(CUT[3:]): put(fx, c - .59, swoosh(l2r=i % 2 == 0), .30, rev=.3); put(fx, c, crash(1.6), .09, 0, .4); put(fx, c, boom()[:int(.9 * SR)] * np.linspace(1, 0, int(.9 * SR)), .32)
pop = lambda f: (lambda t: np.sin(2 * np.pi * np.cumsum(f * (1 + 1.2 * t / .09)) / SR) * np.exp(-t * 34))(T(.16))
for dt in (1.45, 3.05, 3.4, 3.75): put(fx, CUT[3] + dt, pop(620 + 90 * dt), .28, .2, .25)
sparkle(CUT[3] + 1.5, 9, .5, .04); sparkle(CUT[3] + 4.9, 10, .6, .04)
for j in range(2): put(fx, CUT[4] + .55 + .21 * j, lp(signal.square(2 * np.pi * 155 * T(.14)), 500) * np.sin(np.pi * T(.14) / .14), .10)
for m, o in [(86, 0), (90, .1), (93, .2)]: put(fx, CUT[4] + 1.0 + o, bell(m), .13, 0, .6)
for i in range(7): put(fx, CUT[5] + 1.0 + i * .42, bell([81, 83, 86, 88, 90, 93, 98][i], 1), .07, -.6 + i * .2, .7)
for i in range(34): put(fx, CUT[6] + .7 + i * .072, bell(93 + (i % 5) + i // 6, .3), .032 + i * .0008, np.sin(i), .3)
sparkle(CUT[6] + 3.2, 20, .9, .05); put(fx, CUT[6] + 3.2, crash(1.4), .08, 0, .5)
def horn(f1, f2, d): t = T(d); return lp(signal.sawtooth(2 * np.pi * f1 * t) + signal.sawtooth(2 * np.pi * f2 * t), 2100) * np.minimum(t / .015, 1) * np.minimum((d - t) / .05, 1)
put(fx, CUT[7] + .85, horn(370, 466, .13), .045, -.3, .5); put(fx, CUT[7] + 1.05, horn(370, 466, .26), .045, -.3, .5)
sparkle(CUT[7] + 1.4, 18, 1.2, .045); e = 21 * BAR
for m in (38, 50): put(mus, e, bass(m, 2.2), .33)
put(mus, e, pad([62, 66, 69, 74, 78], 2.2, 2600, .01) * np.exp(-T(2.2) * 1.5)[:, None], .26, 0, .8); put(fx, e, boom(), .5); put(fx, e, crash(2.2), .14, 0, .5); sparkle(e, 24, 1.5, .05)
for i, m in enumerate([74, 78, 81, 86, 90]): put(mus, e + i * .055, kalimba(m), .2, -.4 + .2 * i, .8)

# ---- room, voice, mix ----
d = T(2.0); ir = np.stack([lp(noise(2.0), 6500), lp(noise(2.0), 6500)], 1) * np.exp(-d * 3.4)[:, None]; ir[:int(.012 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum(0)); wet = np.stack([hp(signal.fftconvolve(send[:, i], ir[:, i])[:N], 220) for i in (0, 1)], 1) * .5
AT = dict(move=.75, wait=CUT[1] + .45, meet=CUT[2] + .85, seat=CUT[3] + .3, home=CUT[4] + .15, live=CUT[5] + .4, points=CUT[6] + .45, end=CUT[7] + 1.55); vo = np.zeros(N); info = {}
for k, t0 in AT.items():
    sr, x = wavfile.read(f'{V}/{k}.wav'); x = x.astype(float) / (32768 if x.dtype == np.int16 else 1); x = signal.resample_poly(x, SR // 1000, sr // 1000); w = np.where(np.abs(x) > .01)[0]; x = x[max(0, w[0] - 400):w[-1] + 3000]
    x = hp(x, 85); x += .35 * bp(x, 2600, 6500); env = np.sqrt(np.maximum(lp(x ** 2, 14), 1e-9)); x *= np.minimum(1, (env / .06) ** -.45); x /= np.sqrt((x[np.abs(x) > .02] ** 2).mean()); i = int(t0 * SR); vo[i:i + len(x)] += x[:N - i]; info[k] = [round(t0, 2), round(t0 + len(x) / SR, 2)]
    nxt = [c for c in CUT + [LEN] if c > t0][0]; print(k, info[k], 'next cut', round(nxt, 2), '' if info[k][1] < nxt + .05 else '  TOO LONG')
talk = np.abs(vo) > .03; g = lp(np.convolve(talk, np.ones(int(.25 * SR)), 'same') > 0, 3.2, 1); duck = 1 - .6 * np.clip(g, 0, 1); pump = np.ones(N)
for b in range(5, 21):
    for q in range(4): i = int((b * BAR + q * BEAT) * SR); n = int(.28 * SR); pump[i:i + n] = np.minimum(pump[i:i + n], .62 + .38 * np.linspace(0, 1, n) ** .7)
mix = (mus * pump[:, None] * 1.05 + drum * .85 + wet) * duck[:, None] + fx * (1 - .3 * np.clip(g, 0, 1))[:, None] + vo[:, None] * .2; mix[-int(.5 * SR):] *= np.linspace(1, 0, int(.5 * SR))[:, None] ** 1.3
mix = np.tanh(mix * 1.05 / .95) * .92; print('peak', np.abs(mix).max()); wavfile.write(f'{OUT}/mix.wav', SR, (mix / max(1, np.abs(mix).max()) * 32000).astype(np.int16)); json.dump(info, open(f'{OUT}/voice_at.json', 'w'))
m = mus * pump[:, None] * 1.05 + drum * .85 + wet + fx; wavfile.write(f'{OUT}/music_only.wav', SR, (m / np.abs(m).max() * 30000).astype(np.int16))
# measure: how far the voice is above everything else while someone speaks, and the balance of low, middle and high
bed = mus * pump[:, None] * 1.05 + drum * .85 + wet; bed = bed * duck[:, None] + fx * (1 - .3 * np.clip(g, 0, 1))[:, None]; rms = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9)
for k, (a, b) in info.items(): i, j = int(a * SR), int(b * SR); print(k, 'voice above music, dB', round(rms(vo[i:j] * .2) - rms(bed[i:j].mean(1)), 1), '| in the speech band', round(rms(bp(vo[i:j], 400, 4000) * .2) - rms(bp(bed[i:j].mean(1), 400, 4000)), 1))
a, b = int(CUT[3] * SR), int(CUT[7] * SR); full = m[a:b].mean(1); print('music low / mid / high dB', [round(rms(x) - rms(full), 1) for x in (lp(full, 200), bp(full, 200, 3000), hp(full, 5000))])