"""Builds the PC version's audio from source recordings (see ../game/CREDITS.md) and synthesis.
Every variant is a separate Ogg file, loops are cut exactly so that they repeat without a gap.
usage: python build_audio.py <0ad/audio dir> <sonic-pi samples dir> <out dir>"""
import sys, os, json, subprocess, glob, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly
AD, SP, OUT = sys.argv[1:4]
R = 44100
rng = np.random.default_rng(7)

def load(p, r=R):
    x, s = sf.read(p); x = x.mean(1) if x.ndim > 1 else x
    if s != r:
        g = np.gcd(s, r); x = resample_poly(x, r // g, s // g)
    return x
def filt(x, kind, f, o=2): return sosfilt(butter(o, f, kind, fs=R, output='sos'), x)
def speed(x, k): return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)
def trim(x, th=.02, pad=.03):
    e = np.abs(x) > np.abs(x).max() * th; i = np.flatnonzero(e)
    a = max(0, i[0] - int(.005 * R)); b = min(len(x), i[-1] + int(pad * R)); x = x[a:b].copy()
    n = min(len(x) // 4, int(.03 * R)); x[-n:] *= np.linspace(1, 0, n); return x
def norm(x, rms=.16, pk=.95):
    n = 1024; e = np.sqrt(np.convolve(x**2, np.ones(n) / n, 'same')); x = x * rms / (np.percentile(e, 85) + 1e-9)
    return np.tanh(x / pk) * pk
def reverb(x, sec=1.5, wet=.3, circ=False, lp=4000, seed=1):
    g = np.random.default_rng(seed); n = int(sec * R); ir = g.normal(size=n) * np.exp(-6.5 * np.arange(n) / n); ir = filt(ir, 'low', lp); ir /= np.sqrt((ir**2).sum())
    L = len(x) if circ else len(x) + n; N = L
    y = np.fft.irfft(np.fft.rfft(x, N) * np.fft.rfft(ir, N), N)
    z = np.zeros(L); z[:len(x)] = x; return z * (1 - wet) + y * wet
def ogg(name, x, q=6):
    t = tempfile.mktemp('.wav'); sf.write(t, np.clip(x, -1, 1), R, subtype='PCM_24')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', t, '-map_metadata', '-1', '-c:a', 'libvorbis', '-q:a', str(q), f'{OUT}/{name}.ogg'], check=True); os.remove(t)
def periodic(x, sec, xf=2.0):
    """Crossfade the end into the start: result loops seamlessly."""
    n = int(sec * R); f = int(xf * R)
    while len(x) < n + f: 
        k = np.linspace(0, 1, f); x = np.concatenate([x[:-f], x[-f:] * np.sqrt(1 - k) + x[:f] * np.sqrt(k), x[f:]])
    y = x[:n].copy(); k = np.linspace(0, 1, f); y[:f] = x[n:n + f] * np.sqrt(1 - k) + y[:f] * np.sqrt(k); return y
loops = {}
def loop(name, x, q=6): ogg(name, x.T, q); loops[name] = x.shape[-1] / R

D = f'{AD}/actor/human/death/'
bank = {}
def add(cat, x, rms=.16): bank.setdefault(cat, []).append(norm(trim(x), rms))
male = [38, 41, 46, 49, 50, 51, 52, 55, 58, 40, 42, 35, 34, 23, 39, 21]
for i in male: add('manScream', filt(load(f'{D}male_death_{i:02d}.ogg'), 'high', 110))
for i in [1, 2, 3, 4, 5, 6, 8, 11, 12]: add('womanScream', filt(load(f'{D}female_death_{i:02d}.ogg'), 'high', 160))
# extra women: brighter, longer takes
for i in [37, 55, 51]: add('womanScream', filt(speed(load(f'{D}male_death_{i:02d}.ogg'), 1.18), 'high', 220))
for i in [18, 19, 26, 36, 47, 57]: add('manHit', load(f'{D}male_death_{i:02d}.ogg'))
def zombie(x, k, rough, f):
    x = speed(x, k); t = np.arange(len(x)) / R
    j = np.cumsum(f * (1 + .25 * np.interp(t, np.linspace(0, t[-1], 24), rng.normal(size=24)))) / R
    am = 1 - rough * (.5 + .5 * np.sign(np.sin(2 * np.pi * j)) * np.abs(np.sin(2 * np.pi * j))**.5)
    env = np.sqrt(np.convolve(x**2, np.ones(900) / 900, 'same'))
    br = filt(rng.normal(size=len(x)), 'band', [350, 2600]) * env * .5
    y = np.tanh((x * am + br) * 3 / (np.abs(x).max() + 1e-9)); y = filt(filt(y, 'low', 3400), 'high', 70)
    return reverb(y, .5, .15)
for i, k, r, f in [(56, .62, .8, 31), (59, .6, .7, 27), (27, .55, .8, 36), (24, .5, .75, 29), (61, .52, .85, 24), (60, .5, .8, 33), (57, .5, .9, 28), (45, .48, .8, 38), (6, .45, .8, 26), (42, .5, .7, 34)]:
    add('zombie', zombie(load(f'{D}male_death_{i:02d}.ogg'), k, r, f))
for i, k in [(34, .62), (46, .6), (49, .66), (35, .6), (22, .55)]: add('zombieAttack', zombie(load(f'{D}male_death_{i:02d}.ogg'), k, .6, 45))
W = f'{AD}/attack/impact/'
for i in [1, 3, 5]:
    p = sorted(glob.glob(W + 'flesh*.ogg'))[i]; a = load(p); b = speed(load(sorted(glob.glob(f'{AD}/resource/gathering/gather_meat_*.ogg'))[i]), .8)
    n = max(len(a), len(b)); y = np.zeros(n); y[:len(a)] += a / abs(a).max(); y[:len(b)] += .7 * b / abs(b).max()
    t = np.arange(n) / R; y += np.sin(2 * np.pi * (75 * t - 60 * t**2)) * np.exp(-t * 18) * 1.3; add('flesh', y, .22)
met = sorted(glob.glob(W + 'shield_metal*.ogg')) + sorted(glob.glob(W + 'sling_metal*.ogg'))
for i in [0, 4, 8, 12, 16, 20]: add('metal', reverb(speed(load(met[i]), .72 + .05 * (i % 3)), .35, .15), .16)
for i in range(4): # wheelie bins: hollow plastic boom + rattle
    a = speed(load(sorted(glob.glob(W + 'shield_wood*.ogg'))[i * 3]), .6); t = np.arange(len(a)) / R
    a = a / abs(a).max() + .8 * np.sin(2 * np.pi * (118 + 9 * i) * t) * np.exp(-t * 14); add('bin', reverb(a, .3, .2), .18)
sie = sorted(glob.glob(W + 'siegeprojectilehit*.ogg'))
for i in range(3):
    a = load(sie[i]); b = speed(load(met[i * 7]), .55); n = max(len(a), len(b)); y = np.zeros(n); y[:len(a)] += a / abs(a).max(); y[:len(b)] += .8 * b / abs(b).max()
    y = y[:int(1.4 * R)]; add('crash', y, .24)
lv = sorted(glob.glob(f'{AD}/resource/foraging/leaves*.ogg'))
for i in [0, 3, 6]: add('leaves', load(lv[i])[:int(1.2 * R)], .08)
gr = sorted(glob.glob(f'{AD}/actor/singlesteps/fs_gravel*.ogg'))
for i in [0, 3]: add('trash', np.concatenate([load(gr[i]), load(gr[i + 1])]), .1)
for p in sorted(glob.glob(f'{AD}/ambient/weather/thunder*.ogg')): 
    x = load(p); print('thunder', len(x) / R)
    for a in range(0, 1): bank.setdefault('thunder', []).append(np.tanh(1.6 * trim(x[:int(12 * R)], .01, .5) / abs(x).max()))
def thunder(seed, near):
    g = np.random.default_rng(seed); n = int(7 * R); t = np.arange(n) / R; y = np.zeros(n)
    for _ in range(26):
        s = g.exponential(1.1) if near else g.uniform(0, 3.5); a = np.exp(-s * .5) * g.uniform(.3, 1); d = g.uniform(.3, 1.6); u = np.clip(t - s, 0, None)
        y += filt(g.normal(size=n), 'low', g.uniform(60, 260 if near else 130)) * (u > 0) * (1 - np.exp(-u * 60)) * np.exp(-u / d) * a * 6
    if near: y += filt(g.normal(size=n), 'high', 500) * np.exp(-t * 7) * .5 * (1 + (g.random(n) > .997) * 4)
    y *= np.clip((7 - t) / 2, 0, 1); return np.tanh(y / abs(y).max() * 2) * .9
bank['thunder'] += [thunder(3, True), thunder(5, False)]
# running feet on wet asphalt
def steps(kind, i): return load(f'{AD}/actor/singlesteps/{sorted(q for q in os.listdir(AD + "/actor/singlesteps") if q.startswith(kind) and q.endswith('.ogg'))[i]}')
for i in range(6):
    a = steps('fs_rock', i); b = steps('fs_sand', i); n = max(len(a), len(b)); y = np.zeros(n); y[:len(a)] += a / abs(a).max(); y[:len(b)] += .5 * filt(b / abs(b).max(), 'high', 1500); add('step', y[:int(.35 * R)], .1)
def shot(seed):
    g = np.random.default_rng(seed); n = int(.9 * R); t = np.arange(n) / R; w = g.normal(size=n)
    y = w * np.exp(-t * 260) * 1.6 + filt(w, 'low', 1800) * np.exp(-t * 34) * 1.5 + filt(w, 'low', 260) * np.exp(-t * 11) * 2.4 + np.sin(2 * np.pi * (95 * t - 70 * t**2)) * np.exp(-t * 16)
    for d, a in ((.09, .5), (.17, .34), (.31, .2)): k = int(d * R); y[k:] += filt(y[:-k], 'low', 1400) * a
    return np.tanh(y * .9)
for i in (1, 2, 3): add('shot', reverb(shot(i), 2.2, .45, lp=2600, seed=i), .12)
def glass(seed):
    g = np.random.default_rng(seed); n = int(1.3 * R); t = np.arange(n) / R; y = filt(g.normal(size=n), 'high', 2500) * np.exp(-t * 28)
    for k in range(70):
        s = g.exponential(.16); u = np.clip(t - s, 0, None); y += (t > s) * np.sin(2 * np.pi * g.uniform(2200, 9000) * u) * np.exp(-u * g.uniform(18, 70)) * g.uniform(.05, .35)
    return y
for i in (4, 5, 6): add('glass', reverb(glass(i), .6, .2, lp=7000), .12)
t = np.arange(int(.62 * R)) / R; y = np.zeros(len(t)) # heartbeat, with overtones a phone speaker can play
for q, a in ((0, 1), (.24, .75)): u = np.clip(t - q, 0, None); y += (t >= q) * a * (np.sin(2 * np.pi * (58 * u - 20 * u**2)) + .5 * np.sin(2 * np.pi * 116 * u) + .3 * np.sin(2 * np.pi * 190 * u) * np.exp(-u * 20)) * np.exp(-u * 15) * (1 - np.exp(-u * 400))
add('heart', y, .2)
x = load(f'{SP}/misc_cineboom.flac'); bank['boom'] = [np.tanh(1.3 * x[:int(5 * R)] / abs(x).max()) * np.clip(np.linspace(5, 0, len(x[:int(5 * R)])), 0, 1)]
x = load(f'{SP}/misc_crow.flac'); add('crow', reverb(x, 1.5, .4), .1)
# --- sprite
idx = {}
for c, xs in bank.items():
    for i, x in enumerate(xs): ogg(f'{c}_{i}', x)
    idx[c] = len(xs)
# --- weather
rn = sorted(glob.glob(f'{AD}/ambient/weather/rain*.ogg')); print(rn, [len(load(p)) / R for p in rn])
r1 = periodic(load(rn[0]), 18); r1 /= np.sqrt((r1**2).mean()); 
drops = np.zeros(len(r1)) # drops on a metal roof
for _ in range(900):
    p = rng.integers(len(drops)); n = 1500; f = rng.uniform(900, 3200); k = np.sin(2 * np.pi * f * np.arange(n) / R) * np.exp(-np.arange(n) / rng.uniform(80, 260)) * rng.exponential(.5)
    drops[(p + np.arange(n)) % len(drops)] += k
rm = np.tanh(r1 * .11 + drops * .16); loop('rain', np.stack([rm, np.roll(rm, len(rm) * 5 // 11)]))
w = load(sorted(glob.glob(f'{AD}/ambient/weather/wind_*.ogg') + glob.glob(f'{AD}/ambient/weather/windstorm*.ogg'))[0]); print('wind', len(w) / R)
w = periodic(w, min(20, len(w) / R - 3)); wm = np.tanh(w / np.sqrt((w**2).mean()) * .12); loop('wind', np.stack([wm, np.roll(wm, len(wm) * 3 // 7)]))
# --- distant panic: screams, alarms, sirens far away
n = 40 * R; bed = np.zeros(n)
voices = bank['manScream'] + bank['womanScream'] * 2 + bank['zombie']
for i in range(44):
    x = speed(voices[rng.integers(len(voices))], rng.uniform(.85, 1.15)); p = rng.integers(n); bed[(p + np.arange(len(x))) % n] += x * rng.uniform(.15, .7)
t = np.arange(n) / R
sir = np.sin(2 * np.pi * np.cumsum(700 + 260 * np.sin(2 * np.pi * t / 5)) / R) * (.5 + .5 * np.sin(2 * np.pi * t / 40 - 1.5))**2 * .16
al = np.sign(np.sin(2 * np.pi * 620 * t)) * ((t % .8) < .4) * ((t > 18) & (t < 30)) * .05
bed = filt(np.tile(bed + sir + al, 2), 'low', 1500)[n:]; bed = reverb(bed, 4, .75, True, 2200)
loop('panic', np.tanh(bed / np.sqrt((bed**2).mean()) * .11))
# --- engine: one four-stroke cycle sampled at two rpm
def engine(rpm, load_, sec=3.0):
    cyc = 120 / rpm; k = round(sec / cyc); n = int(k * cyc * R); ph = np.arange(n) / n * k; y = np.zeros(n); g = np.random.default_rng(3)
    amp = np.array([1, .82, .94, .78, 1.03, .86]); off = np.array([0, .005, -.004, .006, -.002, .003])
    for c in range(6):
        u = (ph - c / 6 - off[c]) % 1; tt = u * cyc; jit = 1 + .06 * g.normal(size=k + 2)[np.floor(ph).astype(int)]
        for f, d, a in [(58, 26, 1), (112, 38, .8), (190, 55, .5), (410, 90, .28 * load_), (900, 160, .16 * load_)]: y += a * amp[c] * jit * np.exp(-tt * d) * np.sin(2 * np.pi * f * tt)
    nz = np.fft.irfft(np.fft.rfft(g.normal(size=n)) * (lambda f: np.exp(-((f - 700) / 900)**2))(np.fft.rfftfreq(n, 1 / R)), n)
    y += nz / nz.std() * .10 * (1 + np.sin(2 * np.pi * ph * 3)) * load_; y += .12 * np.sin(2 * np.pi * ph * 12) ; return np.tanh(y / y.std() * .55) * .5
# four rpm layers so that none is stretched far; the overtones keep the engine audible on small speakers
def layer(rpm, load_):
    y = engine(rpm, load_); n = len(y); F = np.fft.rfftfreq(n, 1 / R); d = np.fft.irfft(np.fft.rfft(np.tanh(y * 5)) * np.exp(-((F - 620) / 520)**2), n); y = y + d * (.35 + .25 * load_); return np.tanh(y / y.std() * .3) * .8
for i, (rpm, ld) in enumerate([(800, .45), (1250, .65), (1850, .85), (2600, 1.1), (3400, 1.25), (4400, 1.4)]): loop(f'engine{i}', layer(rpm, ld))
# --- music: 96 s, stereo, exactly periodic
T = 96; n = T * R; t = np.arange(n) / R
def per(f): return round(f * T) / T
def tone(f, h, det=0.): return sum(a * np.sin(2 * np.pi * per(f * (k + 1) * (1 + det)) * t + rng.uniform(0, 6.28)) for k, a in enumerate(h))
def lfo(p, lo, hi, ph=0): return lo + (hi - lo) * (.5 + .5 * np.sin(2 * np.pi * t * p / T + ph))
def win(a, b, fi, fo):
    u = (t - a) % T; L = (b - a) % T or T; return np.clip(u / fi, 0, 1) * np.clip((L - u) / fo, 0, 1)
ch = []
notes = [(3, 74), (6.5, 77), (9, 76), (14, 70), (27, 74), (29, 73), (33.5, 69), (38, 70), (51, 81), (52.2, 80), (53.4, 74), (60, 77), (62, 76), (64, 73), (74, 62), (77, 74), (79, 75), (84, 69), (89.5, 70), (91, 68)]
for s in (0, 1):
    m = np.zeros(n)
    for f, d in [(36.71, .001), (36.71, -.0013), (55, .0011), (73.42, -.0009)]: m += tone(f, [1, .5, .33, .22, .15, .1, .07, .05], d * (1 if s else -1)) * lfo(5 + s, .5, 1, s * 1.7) * .16
    for a, b, f in [(0, 24, 233.08), (12, 36, 220), (22, 48, 311.13), (40, 66, 207.65), (48, 72, 293.66), (58, 86, 277.18), (70, 96, 466.16), (80, 8, 440)]:
        m += sum(tone(f, [1, .45, .3, .16, .1], d) for d in rng.normal(size=5) * .0045) * win(a, b, 9, 9) * .017 * lfo(330, .7, 1, s)
    for p, k in notes:
        f = 440 * 2**((k - 69) / 12) * (1 + rng.normal() * .003); u = (t - p) % T; e = np.exp(-u * 1.5) * (1 - np.exp(-u * 300)) * (u < 8)
        m += e * (np.sin(2 * np.pi * f * u) + .5 * np.sin(2 * np.pi * f * 2.004 * u) * np.exp(-u) + .28 * np.sin(2 * np.pi * f * 3.93 * u) * np.exp(-3 * u)) * .13
    for p in np.arange(44, 90, 1.2): # heartbeat
        for q, a in ((p, 1), (p + .27, .7)):
            u = np.clip(t - q, 0, None); m += (t > q) * a * np.sin(2 * np.pi * (52 * u - 18 * u**2 * (u < .4))) * np.exp(-u * 13) * .33 * np.clip((q - 44) / 14, 0, 1)
    for p in (23, 47, 70.5, 94): # reversed swells
        u = (p - t) % T; m += filt(rng.normal(size=n), 'band', [250, 1900]) * np.exp(-u * 1.3) * (u < 6) * .12
    for nm, p, k, g in [('ambi_haunted_hum', 8, .5, .5), ('ambi_glass_rub', 31, .37, .1), ('ambi_haunted_hum', 55, .63, .5), ('ambi_glass_rub', 82, .3, .1), ('ambi_dark_woosh', 44, .5, .45), ('ambi_dark_woosh', 0, .45, .45)]:
        x = speed(load(f'{SP}/{nm}.flac'), k * (1 + .004 * s)); x *= np.clip(np.linspace(0, 6, len(x)), 0, 1) * np.clip(np.linspace(6, 0, len(x)), 0, 1); m[(int(p * R) + np.arange(len(x))) % n] += x * g
    ch.append(reverb(m, 5, .5, True, 3500, seed=11 + s))
m = np.stack(ch); m = np.tanh(m / np.sqrt((m**2).mean()) * .17); loop('music', m)
# --- extras of the PC version
def circ(x, lo, hi): F = np.fft.rfftfreq(len(x), 1 / R); return np.fft.irfft(np.fft.rfft(x) * (1 / (1 + (lo / np.maximum(F, 1))**4)) * (1 / (1 + (F / hi)**4)), len(x))
g = np.random.default_rng(21); n = 4 * R; t = np.arange(n) / R # tyres sliding on wet asphalt: a narrow howl under a wide hiss
wob = 1 + .03 * np.sin(2 * np.pi * t * 1.5) + .02 * np.sin(2 * np.pi * t * 4.25 + 1); ph = 2 * np.pi * np.cumsum(wob) / R
y = sum(a * np.sin(ph * f + p) for f, a, p in ((742, 1, 0), (1113, .5, 2), (1484, .35, 4), (2226, .16, 1))) * (.75 + .25 * np.sin(2 * np.pi * t * 23)); y = y * .35 + circ(g.normal(size=n), 900, 5200) * .9; loop('skid', y / y.std() * .16)
y = circ(g.normal(size=n), 260, 3800) * (1 + .3 * np.sin(2 * np.pi * t * .75)); loop('roll', y / y.std() * .14)
y = circ(g.normal(size=n), 1600, 9000) * (1 + .5 * np.sin(2 * np.pi * t * 7) * np.sin(2 * np.pi * t * 1.25)); loop('spray', y / y.std() * .12)
y = circ(g.normal(size=n), 2400, 8000) * (.8 + .2 * np.sin(2 * np.pi * t * .5)) + circ(g.normal(size=n), 120, 500) * .5; loop('steam', y / y.std() * .1)
n = 12 * R; y = np.zeros(n) # single drops on the car's roof
for _ in range(1500):
    p = g.integers(n); m = 2600; q = np.arange(m) / R; f = g.uniform(240, 900); k = (np.sin(2 * np.pi * f * q) * np.exp(-q * g.uniform(60, 160)) + .5 * np.sin(2 * np.pi * f * 2.7 * q) * np.exp(-q * 220)) * g.exponential(.5); y[(p + np.arange(m)) % n] += k
loop('roof', np.tanh(np.stack([y, np.roll(y, n // 3)]) / y.std() * .13))
n = int(3.2 * R); t = np.arange(n) / R # car alarm
y = np.where((t % .4) < .2, np.sign(np.sin(2 * np.pi * 1050 * t)), np.sign(np.sin(2 * np.pi * 840 * t))) * (t < 1.6) + np.sign(np.sin(2 * np.pi * np.cumsum(500 + 900 * ((t * 2.5) % 1)) / R)) * (t >= 1.6); loop('alarm', circ(y, 500, 3600) * .28)
n = 12 * R; t = np.arange(n) / R; y = np.sin(2 * np.pi * np.cumsum(690 + 240 * np.sin(2 * np.pi * t / 4)) / R); y = np.tanh(y * 2) ; loop('siren', reverb(circ(y, 300, 1700), 3, .6, True, 1800) * .3)
n = 6 * R; t = np.arange(n) / R; y = np.zeros(n) # helicopter
for k in range(66): u = (t - k / 11) % 6; y += np.exp(-u * 42) * np.sin(2 * np.pi * (78 * u - 90 * u**2)) * (u < .2) * (1 if k % 2 else .86)
y += circ(g.normal(size=n), 200, 1800) * .12 * (1 + .8 * np.sin(2 * np.pi * 11 * t)); loop('heli', reverb(y / np.abs(y).max(), 2, .3, True, 1200) * .7)
n = R; t = np.arange(n) / R; loop('horn', circ(np.tanh(2 * (np.sign(np.sin(2 * np.pi * 415 * t)) * .6 + np.sign(np.sin(2 * np.pi * 332 * t)) * .6 + np.sin(2 * np.pi * 830 * t) * .3)), 260, 3400) * .4)
n = 2 * R; t = np.arange(n) / R; loop('hum', (np.sin(2 * np.pi * 100 * t) + .6 * np.sin(2 * np.pi * 200 * t + 1) + .4 * np.sin(2 * np.pi * 300 * t) + .25 * np.sin(2 * np.pi * 600 * t) * (1 + np.sin(2 * np.pi * 7 * t))) * .1)
def clunk(f, d, a=.3, s=0): u = np.arange(int(.35 * R)) / R; return (np.sin(2 * np.pi * (f * u - f * .6 * u**2)) * np.exp(-u * d) + a * circ(np.random.default_rng(s).normal(size=len(u)), 700, 5000) * np.exp(-u * d * 2.5))
for i in range(3): ogg(f'gear_{i}', clunk(95 + i * 9, 26, .8, i) * .5)
for i in range(3): ogg(f'thud_{i}', reverb(clunk(62 + i * 6, 17, .5, 9 + i), .4, .2) * .9)
ogg('ui_move_0', clunk(620, 90, .1) * .18); ogg('ui_ok_0', (clunk(330, 30, .2) + .6 * clunk(495, 24, 0)) * .28); ogg('ui_back_0', clunk(220, 34, .2) * .3)
idx.update(gear=3, thud=3, ui_move=1, ui_ok=1, ui_back=1)
# a second layer of the music, faded in with danger: low drums and a grinding bass on the same 96 seconds
T = 96; n = T * R; t = np.arange(n) / R; ch = []
for s in (0, 1):
    m = np.zeros(n); beat = .6
    for k in range(160):
        p = k * beat; st = k % 8
        if st in (0, 3, 6) or (k % 32 > 27): i = (int(p * R) + np.arange(R)) % n; u = np.arange(R) / R; m[i] += (np.sin(2 * np.pi * (70 * u - 34 * np.minimum(u, .5)**2)) * np.exp(-u * 7) + .4 * filt(g.normal(size=R), 'low', 900) * np.exp(-u * 26)) * (1 if st == 0 else .7)
        if st in (2, 5, 7): i = (int((p + (.3 if st == 5 else 0)) * R) + np.arange(R // 2)) % n; u = np.arange(R // 2) / R; m[i] += filt(g.normal(size=R // 2), 'band', [900, 4200]) * np.exp(-u * 30) * .35
    root = np.repeat([36.71, 36.71, 38.89, 34.65], n // 4); f = np.round(root * T) / T; q = 2 * np.pi * np.cumsum(f * (1 + (.0006 if s else -.0006) * 0)) / R; bass = np.tanh(3 * (np.sin(q) + .6 * np.sin(2 * q + s) + .4 * np.sin(3 * q))) * (.35 + .65 * np.abs(np.sin(np.pi * t / beat))**.6); m += circ(bass, 30, 420) * .5
    ch.append(reverb(m, 1.6, .25, True, 3000, seed=31 + s))
m = np.stack(ch); loop('music_danger', np.tanh(m / np.sqrt((m**2).mean()) * .19))
# --- weapons, workshop, money
g = np.random.default_rng(77); W = f'{AD}/attack/impact/'; met = sorted(glob.glob(W + 'shield_metal*.ogg')) + sorted(glob.glob(W + 'sling_metal*.ogg'))
def many(name, xs, rms):
    for i, x in enumerate(xs): ogg(f'{name}_{i}', norm(trim(x), rms))
    idx[name] = len(xs)
def gunshot(i): # short and dry: it is heard ten times a second
    n = int(.42 * R); t = np.arange(n) / R; w = g.normal(size=n); y = w * np.exp(-t * 420) * 1.8 + filt(w, 'low', 2600) * np.exp(-t * 55) * 1.6 + np.sin(2 * np.pi * (150 * t - 210 * t**2)) * np.exp(-t * 30) * 1.7 + filt(w, 'low', 500) * np.exp(-t * 20)
    k = int(.026 * R); y[k:] += np.sin(2 * np.pi * (2300 + i * 130) * t[:-k]) * np.exp(-t[:-k] * 95) * .14 + filt(w[:-k], 'high', 3000) * np.exp(-t[:-k] * 130) * .3; return reverb(np.tanh(y * 1.1), .5, .16, lp=3000, seed=40 + i)
many('mgun', [gunshot(i) for i in range(4)], .15)
def explosion(i):
    n = int(3.4 * R); t = np.arange(n) / R; w = g.normal(size=n); y = w * np.exp(-t * 60) + filt(w, 'low', 900) * np.exp(-t * 6) * 2 + filt(w, 'low', 150) * np.exp(-t * 2.2) * 5 + np.sin(2 * np.pi * (70 * t - 26 * np.minimum(t, 1)**2)) * np.exp(-t * 4) * 2.4
    for _ in range(60): p = int(g.uniform(.12, 1.6) * R); m = 1800; y[p:p + m] += g.normal(size=m) * np.exp(-np.arange(m) / g.uniform(60, 400)) * g.uniform(.05, .35) * np.exp(-p / R)
    return reverb(np.tanh(y * .9), 2.4, .35, lp=2400, seed=50 + i)
many('blast', [explosion(i) for i in range(3)], .26)
n = int(1.5 * R); t = np.arange(n) / R; w = g.normal(size=n); many('rocket', [filt(w, 'band', [300, 4200]) * (np.exp(-t * 2.6) * (1 - np.exp(-t * 90))) * (1 + .4 * np.sin(2 * np.pi * 31 * t)) * 1.4 + filt(w, 'low', 300) * np.exp(-t * 9) * 3], .2)
def tick(at, f, d, a=1., n=int(1.6 * R)): u = np.clip(np.arange(n) / R - at, 0, None); return (np.arange(n) / R >= at) * a * (np.sin(2 * np.pi * f * u) * np.exp(-u * d) + .7 * np.sin(2 * np.pi * f * 2.76 * u) * np.exp(-u * d * 1.6) + .5 * g.normal(size=n) * np.exp(-u * d * 5))
many('empty', [tick(0, 900, 70) + tick(.16, 420, 40, 1.2) + tick(.42, 610, 50, .8)], .11); many('loaded', [tick(0, 380, 40, 1.2) + tick(.10, 760, 60) + tick(.30, 1150, 55, 1.3)], .12)
many('repair', [sum(tick(k * .062, 1500 + 40 * (k % 3), 90, .6) for k in range(9)) + tick(.62, 988, 5, .8) + tick(.74, 1319, 4, .8)], .12) # ratchet, then two clear notes
many('coin', [tick(0, 1700 + 90 * i, 22, .7, int(.5 * R)) + tick(.05, 2300 + 120 * i, 18, .8, int(.5 * R)) for i in range(3)], .08); many('buy', [sum(tick(k * .07, 1250 + 210 * k, 14, .8) for k in range(5)) + tick(.36, 330, 18, 1.4)], .12)
flesh = sorted(glob.glob(W + 'flesh*.ogg')); many('cut', [np.convolve(speed(load(flesh[i]), 1.15), np.ones(4) / 4, 'same') / 1 + 0 for i in (0, 2, 4)], .2)
n = 2 * R; t = np.arange(n) / R; y = sum(a * np.sin(2 * np.pi * f * t + p) for f, a, p in ((186, 1, 0), (372, .5, 1), (1490, .22, 2), (2235, .18, .4), (3352, .10, 3))) * (1 + .25 * np.sin(2 * np.pi * 26 * t)) + circ(g.normal(size=n), 1800, 7000) * .35; loop('saw', y / y.std() * .13)
n = int(2.6 * R); t = np.arange(n) / R; f = np.cumsum(52 + 26 * np.exp(-t * 1.5) + 5 * np.sin(2 * np.pi * 9 * t)) / R; y = np.tanh(4 * (np.sin(2 * np.pi * f) + .7 * np.sin(4 * np.pi * f + 1) + .5 * np.sin(6 * np.pi * f))) * (1 + .5 * g.normal(size=n)); y = circ(y, 70, 1500) * np.sin(np.pi * np.minimum(1, t / 2.5))**.6; many('giant', [reverb(y, 1.6, .3, lp=1800)], .22)
n = 4 * R; t = np.arange(n) / R; y = circ(g.normal(size=n), 60, 900) * (1 + .5 * np.sin(2 * np.pi * 3.25 * t) * np.sin(2 * np.pi * 1.25 * t)) + (g.random(n) > .9993) * g.normal(size=n) * 14; loop('fire', circ(y / y.std(), 60, 5000) * .13)
n = int(1.1 * R); t = np.arange(n) / R; many('radio', [(np.sin(2 * np.pi * 1180 * t) * ((t > .12) & (t < .22)) + np.sin(2 * np.pi * 1480 * t) * ((t > .26) & (t < .38))) * .8 + filt(g.normal(size=n), 'band', [700, 3000]) * .25 * np.exp(-((t - .3) / .35)**2)], .09)
json.dump({'clips': idx, 'loops': loops}, open(f'{OUT}/audio.json', 'w'), indent=1); print(idx, loops)
