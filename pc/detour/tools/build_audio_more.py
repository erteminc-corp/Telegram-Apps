"""Second set of sounds: weapons with weight, soldiers, the city at night, calm and chase music.
Run after build_audio.py, with the same arguments: it adds files and rewrites audio.json."""
import os, sys
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_audio.py")).read(); exec(src[:src.index("def ogg(")])
idx = {}; loops = {}; tmp = tempfile.mkdtemp(); g = np.random.default_rng(909)


def ogg(name, x, q=5):
    w = f"{tmp}/x.wav"; sf.write(w, np.clip(x.T if x.ndim > 1 else x, -.97, .97), R); subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", w, "-c:a", "libvorbis", "-q:a", str(q), f"{OUT}/{name}.ogg"], check=True)


def put(name, xs, peak=.95):
    for i, x in enumerate(xs): x = trim(x, .006, .05); ogg(f"{name}_{i}", x / np.abs(x).max() * peak)
    idx[name] = len(xs)


def smp(n, k=1.0, sec=None):
    x = load(f"{SP}/{n}.flac"); x = speed(x, k) if k != 1 else x; x = x / np.abs(x).max(); return x if sec is None else np.pad(x, (0, max(0, int(sec * R) - len(x))))[:int(sec * R)]


def fit(x, n): return np.pad(x, (0, max(0, n - len(x))))[:n]
def T_(sec): return np.arange(int(sec * R)) / R
def drive(x, k): return np.tanh(x * k) / np.tanh(k)


# --- the roof gun: a crack, a punch in the chest, the bolt, a short answer from the walls
def gun(i, sec=.5, low=1.0, tail=.3, bolt=.35):
    t = T_(sec); n = len(t); w = g.normal(size=n)
    crack = filt(w, "high", 1800) * np.exp(-t * 170) * 1.5 + filt(w, "band", [500, 3800]) * np.exp(-t * 48) * 1.5
    punch = np.sin(2 * np.pi * (62 * t + 5.2 * (1 - np.exp(-t * 26)))) * np.exp(-t * 17) * 1.5 * low + fit(smp("drum_heavy_kick", 1.35 + i * .04), n) * 1.0 * low
    body = fit(smp("sn_dolf", .92 + i * .03), n) * .7 + fit(smp("drum_snare_hard", .74 + i * .02), n) * .55; y = drive(crack + punch + body * np.exp(-t * 13), 2.2)
    for d, a in ((.021, .30), (.047, .2), (.083, .13)): k = int(d * R); y[k:] += filt(y[:-k], "low", 2400) * a
    m = int(.034 * R); u = t[:n - m]; y[m:] += (np.sin(2 * np.pi * (2700 + 160 * i) * u) + .6 * np.sin(2 * np.pi * 4310 * u)) * np.exp(-u * 110) * bolt * .3 + filt(w[:n - m], "high", 3500) * np.exp(-u * 160) * bolt
    return drive(reverb(y, 1.0, tail, lp=3200, seed=60 + i), 1.5)


put("mgun", [gun(i) for i in range(6)])
tail = [reverb(np.pad(gun(i, .3), (0, int(.2 * R))), 2.8, .93, lp=1500, seed=80 + i) for i in range(2)]; put("mgun_tail", tail, .7)
put("rifle", [reverb(gun(i, .4, .6, .25, .2), 1.9, .42, lp=2600, seed=90 + i) for i in range(4)], .9)
def ting(f, d, sec=.5): t = T_(sec); return sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d * (1 + k * .5)) for k, (r, a) in enumerate(((1, 1), (1.51, .6), (2.32, .4), (3.1, .2))))
def shell(i):
    y = np.zeros(int(.7 * R))
    for k in range(4): p = int((.0 + .11 * k * (1 - .1 * k)) * R); s = ting(3900 + 330 * i + g.uniform(-200, 200), 60, .15) * .75**k; y[p:p + len(s)] += s
    return y
put("casing", [shell(i) for i in range(4)], .6)
t = T_(2.0); w = g.normal(size=len(t)); y = drive(filt(w, "band", [250, 5000]) * np.exp(-t * 2.4) * (1 - np.exp(-t * 60)) * (1 + .4 * np.sin(2 * np.pi * 33 * t)) + filt(w, "low", 200) * np.exp(-t * 7) * 6 + fit(smp("bd_boom", 1.2), len(t)) * .9, 1.6); put("rocket", [reverb(y, 1.6, .25, lp=2600)])
def boom(i):
    t = T_(3.8); n = len(t); w = g.normal(size=n); y = fit(smp("bd_boom", .55 + .05 * i), n) * 1.6 + fit(smp("misc_cineboom", 1.1 + .06 * i), n) * 1.3 + w * np.exp(-t * 45) * .9 + filt(w, "low", 1300) * np.exp(-t * 5.5) * 1.5 + filt(w, "low", 160) * np.exp(-t * 1.9) * 5
    for _ in range(90): p = int(g.uniform(.15, 2.6) * R); m = 2400; y[p:p + m] += (g.normal(size=m) * np.exp(-np.arange(m) / g.uniform(40, 380)) * g.uniform(.05, .4) * np.exp(-p / R * .8))[:n - p]
    return reverb(drive(y, 1.7), 2.6, .3, lp=2400, seed=100 + i)
put("blast", [boom(i) for i in range(3)])
W = f"{AD}/attack/impact/"; flesh = sorted(glob.glob(W + "flesh*.ogg")); met = sorted(glob.glob(W + "shield_metal*.ogg"))
put("fall", [reverb(fit(smp("drum_tom_lo_hard", .55 + .06 * i), int(.9 * R)) + fit(load(flesh[i]) / np.abs(load(flesh[i])).max(), int(.9 * R)) * .8 + fit(smp("perc_snap", .7), int(.9 * R)) * .35, 1.0, .25, lp=2500, seed=i) for i in range(3)])
# --- the city at night
dead = sorted(glob.glob(f"{AD}/actor/fauna/**/*.ogg", recursive=True)); print(len(dead), "animals", [os.path.basename(x) for x in dead][:40])
def moan(i):
    t = T_(3.2 + .5 * i); n = len(t); f0 = 74 + 9 * i + 16 * np.sin(np.pi * t / t[-1]) + 3 * np.sin(2 * np.pi * 4.3 * t) * np.linspace(0, 1, n) + np.cumsum(g.normal(size=n)) * .004; p = 2 * np.pi * np.cumsum(f0) / R; s = sum(np.sin(k * p + k) / k**.8 for k in range(1, 26)); s = s + .5 * filt(g.normal(size=n), "high", 700)
    y = sum(filt(s, "band", [c * .85, c * 1.17]) * a for c, a in ((430 + 60 * i, 1), (960 - 50 * i, .55), (2450, .16))); return reverb(y * np.sin(np.pi * t / t[-1])**.8, 4.0, .72, lp=1300, seed=120 + i)
put("moan", [moan(i) for i in range(5)], .8)
door = smp("perc_door"); put("door", [reverb(np.concatenate([speed(door, .8 + .1 * i), np.zeros(int(.3 * R))]), 2.6, .5, lp=1800, seed=130 + i) for i in range(3)], .85)
def bang(i):
    y = np.zeros(int(2.2 * R)); d = fit(smp("drum_tom_lo_hard", .8 + .05 * i), int(.4 * R)) + .3 * fit(load(met[i]) / np.abs(load(met[i])).max(), int(.4 * R))
    for k in range(4 + i): p = int((k * g.uniform(.26, .4)) * R); y[p:p + len(d)] += d[:len(y) - p] * g.uniform(.5, 1)
    return reverb(y, 2.0, .45, lp=1500, seed=140 + i)
put("bang", [bang(i) for i in range(3)], .85)
rub = smp("ambi_glass_rub"); put("creak", [reverb(filt(speed(rub, .30 + .07 * i), "band", [90, 1900])[:int(3.4 * R)] * np.hanning(min(int(3.4 * R), len(speed(rub, .30 + .07 * i)))), 3.0, .5, lp=1500, seed=150 + i) for i in range(3)], .75)
put("bell", [reverb(sum(a * np.sin(2 * np.pi * 131 * r * T_(6)) * np.exp(-T_(6) * d) for r, a, d in ((.5, .6, .35), (1, 1, .5), (1.19, .7, .7), (1.5, .4, .9), (2, .6, 1.1), (2.74, .3, 1.9), (3.9, .18, 3))), 4, .55, lp=2200)], .7)
piano = smp("ambi_piano"); rev = smp("drum_cymbal_soft", .6)[::-1]
put("sting", [reverb(np.concatenate([rev[-int(.9 * R):] * np.linspace(0, .5, int(.9 * R)), fit(sum(speed(piano, k) [:int(3 * R)] if len(speed(piano, k)) > 3 * R else fit(speed(piano, k), int(3 * R)) for k in ks) / 2 + fit(smp("bd_boom", .5), int(3 * R)) * .9, int(3.2 * R))]), 3.4, .45, lp=2600, seed=160 + i) for i, ks in enumerate(((.35, .371, .5), (.31, .47, .442), (.42, .445, .297)))], .85)
put("stomp", [reverb(fit(smp("bd_boom", .8 + .07 * i), int(.8 * R)) + fit(smp("drum_tom_lo_hard", .5), int(.8 * R)) * .5 + filt(g.normal(size=int(.8 * R)), "low", 700) * np.exp(-T_(.8) * 28) * .5, 1.2, .3, lp=1400, seed=170 + i) for i in range(3)])
fa = lambda n: (lambda x: x / np.abs(x).max())(load(next(p for p in dead if p.endswith("/" + n + ".ogg"))))
put("roar", [reverb(drive((speed(fa(a), .52 + .05 * i) * 1.2 + fit(speed(fa(b), .62), len(speed(fa(a), .52 + .05 * i))) * .7)[:int(3.6 * R)] * np.minimum(1, np.linspace(9, 0, int(3.6 * R)))[:len(speed(fa(a), .52 + .05 * i))], 2.2), 2.2, .35, lp=2200, seed=180 + i) for i, (a, b) in enumerate((("lion_attack1", "elephant_attack1"), ("lion_attack2", "elephant_attack2"), ("lion_select1", "elephant_death1")))])
put("wiper", [filt(g.normal(size=int(.55 * R)), "band", [500, 2600]) * np.sin(np.pi * T_(.55) / .55)**1.5 * (1 + .5 * np.sin(2 * np.pi * 41 * T_(.55)))], .35)
put("tick", [clip * np.exp(-T_(.09) * 60) for clip in (np.sin(2 * np.pi * 2100 * T_(.09)), np.sin(2 * np.pi * 1700 * T_(.09)))], .35)
put("paper", [filt(g.normal(size=int(.6 * R)), "high", 1500) * np.abs(np.interp(T_(.6), np.linspace(0, .6, 24), g.random(24)))**2.2 * np.sin(np.pi * T_(.6) / .6)], .5)


# --- music. Everything is written on a circle, so the end runs into the beginning.
def circ(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / R); return np.fft.irfft(np.fft.rfft(x) * (1 / (1 + (lo / np.maximum(f, 1e-3))**6)) * (1 / (1 + (f / hi)**6)), len(x))
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def key(m, v, sec=5.5): # felt piano
    t = T_(sec); f = hz(m); y = sum(np.sin(2 * np.pi * f * k * np.sqrt(1 + .0004 * k * k) * t + k) * np.exp(-t * (.55 + .42 * k) * (f / 220)**.35) / k**(1.7 - .5 * v) for k in range(1, 9)); y *= 1 - np.exp(-t * 260); y += filt(g.normal(size=len(t)), "low", 700) * np.exp(-t * 70) * .10; return y * v * np.minimum(1, (sec - t) * 4)
def lay(m, y, at, a=1.0): i = (int(at * R) + np.arange(len(y))) % len(m); np.add.at(m, i, y * a)
def loop(name, m, rms): m = np.tanh(m / np.sqrt((m**2).mean()) * rms); ogg(name, m, 5); loops[name] = m.shape[-1] / R


D = 72; n = D * R; t = np.arange(n) / R # calm: the garage and the notes. Slow chords, a tune that never settles
bars = [(45, (57, 60, 64)), (41, (57, 60, 65)), (48, (55, 60, 64)), (43, (55, 59, 62)), (45, (57, 60, 64)), (41, (53, 57, 60)), (38, (53, 57, 62)), (40, (56, 59, 64)), (45, (57, 60, 67))]; tune = {0: [(0, 76), (3, 74), (5, 72)], 1: [(0, 69), (4, 72)], 2: [(0, 71), (2, 72), (5, 67)], 3: [(0, 69), (3, 67)], 4: [(0, 76), (3, 77), (5, 76)], 5: [(0, 72), (4, 69)], 6: [(1, 65), (3, 69), (5, 74)], 7: [(0, 71), (4, 68)], 8: [(1, 72), (4, 71)]}
L = np.zeros(n); Q = np.zeros(n)
for b, (root, ch) in enumerate(bars):
    a = b * 8.0; lay(L, key(root, .5, 7), a, .8); lay(Q, key(root - 12, .35, 7), a, .6)
    for k in range(8): m = (*ch, ch[1])[k % 4]; y = key(m, .24 + .06 * (k % 4 == 0)); lay(L, y, a + k + g.uniform(0, .03), .8 - .2 * (k % 2)); lay(Q, y, a + k + g.uniform(0, .03) + .011, .55 + .2 * (k % 2))
    for (k, m) in tune[b]: y = key(m, .42, 6); lay(L, y, a + k * 1.333, .7); lay(Q, y, a + k * 1.333 + .008, .95)
    e = np.clip(np.minimum((t - a + 1.5) % D, (a + 9.5 - t) % D) / 2.5, 0, 1) * (((t - a + 1.5) % D) < 11)
    for j, m in enumerate((root, *ch)): f = round(hz(m) * D) / D; L += e * np.sin(2 * np.pi * f * t + j) * .035; Q += e * np.sin(2 * np.pi * (f + 1 / D * 6) * t + 2 * j) * .035
hiss = circ(g.normal(size=n), 900, 5200) * .010; pop = circ((g.random(n) > .99997) * g.normal(size=n) * 2.0, 600, 5000) * .5; m = np.stack([reverb(L, 3.2, .38, True, 2600, 21), reverb(Q, 3.2, .38, True, 2600, 22)]) + hiss + pop; loop("music_calm", m, .13)
D = 48; n = D * R; t = np.arange(n) / R; beat = 60 / 125; out = [] # chase: a limping bass, scraped strings, metal
for s in (0, 1):
    m = np.zeros(n)
    for k in range(int(round(D / beat * 2))):
        p = k * beat / 2; st = k % 16; bar = k // 16
        if st in (0, 3, 6, 8, 11, 14): u = T_(.5); f = hz((28, 28, 29, 27)[bar % 4] + (12 if st == 14 else 0)); lay(m, np.tanh(4 * np.sin(2 * np.pi * f * u) + 2 * np.sin(4 * np.pi * f * u + s)) * np.exp(-u * 7), p, .55)
        if st in (0, 8): lay(m, fit(smp("bd_boom", 1.05), int(.8 * R)), p, .9)
        if st in (4, 12): lay(m, reverb(fit(smp("perc_impact1", .8), int(.5 * R)), .8, .4), p, .5)
        if k % 2 == 0 and bar % 4 != 3: u = T_(.16); f = hz((64, 65)[(k // 2) % 2] + (0, 0, 1, -1)[bar % 4]); lay(m, sum(np.sin(2 * np.pi * f * h * u * (1 + .002 * s)) / h for h in range(1, 12)) * np.exp(-u * 22) * (1 - np.exp(-u * 300)), p, .22)
        if st == 0 and bar % 2 == 1: q = circ(np.pad(speed(rub, .55 + .05 * s), (0, 10)), 200, 3000); lay(m, q[:int(3.5 * R)] / np.abs(q).max(), p, .35)
    e = .5 + .5 * np.sin(2 * np.pi * t / 12 - 1.5); f = np.round(np.array([hz(52), hz(53), hz(58), hz(64.5)]) * D) / D; m += sum(np.sin(2 * np.pi * x * t + 3 * np.sin(2 * np.pi * 5 * t) * .15 + j + s) + .5 * np.sin(4 * np.pi * x * t + j) for j, x in enumerate(f)) * .06 * e; out.append(reverb(m, 1.8, .25, True, 3200, 31 + s))
loop("music_chase", np.stack(out), .20)
p = f"{OUT}/audio.json"; d = json.load(open(p)); d["clips"].update(idx); d["loops"].update(loops); json.dump(d, open(p, "w"), indent=1); print(idx, loops)
