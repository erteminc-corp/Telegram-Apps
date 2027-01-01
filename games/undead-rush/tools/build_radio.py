"""Composes the radio stations. Everything is synthesised here, no samples.
usage: python build_radio.py <out dir>   (needs numpy, scipy, soundfile, ffmpeg)
Each tune is written into a ring buffer, so tails wrap round and the loop has no seam."""
import sys, os, subprocess, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
R = 44100; OUT = sys.argv[1]; rng = np.random.default_rng(66)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def filt(x, kind, f, o=2): return sosfilt(butter(o, f, kind, fs=R, output='sos'), x)
def ramp(n, a, d, s=0., r=.02):
    """attack, decay to s, short release"""
    t = np.arange(n) / R; e = np.minimum(1, t / max(a, 1e-4)) * (s + (1 - s) * np.exp(-np.maximum(0, t - a) / d)); k = min(n, int(r * R)); e[-k:] *= np.linspace(1, 0, k); return e
def saw(f, n, top=7000, ph=0., odd=False):
    t = np.arange(n) / R; x = np.zeros(n); kmax = max(1, int(min(top, 16000) / f))
    for k in range(1, kmax + 1, 2 if odd else 1): x += np.sin(2 * np.pi * f * k * t + ph * k) / k
    return x * .6
def sweep(x, f0, f1, d):
    """low-pass whose corner falls from f0 to f1: a blend of three fixed filters, cheap and smooth"""
    t = np.arange(len(x)) / R; fs = [f1, (f0 * f1) ** .5, f0]; y = [filt(x, 'low', min(f, 16000)) for f in fs]; p = 2 * np.exp(-t / d); a = np.clip(1 - p, 0, 1); c = np.clip(p - 1, 0, 1); return y[0] * a + y[1] * (1 - a - c) + y[2] * c
class Ring:
    def __init__(s, sec): s.n = int(round(sec * R)); s.b = np.zeros((s.n, 2))
    def add(s, t, x, g=1., pan=0.):
        i = (int(t * R) + np.arange(len(x))) % s.n; a = (pan + 1) * np.pi / 4
        for c, k in ((0, np.cos(a)), (1, np.sin(a))): np.add.at(s.b[:, c], i, x * g * k)
    def space(s, sec, wet, lp=5000, hp=180, seed=1, pre=.02):
        g = np.random.default_rng(seed); n = int(sec * R)
        for c in (0, 1):
            ir = filt(filt(g.normal(size=n) * np.exp(-6.5 * np.arange(n) / n), 'low', lp), 'high', hp); ir = np.concatenate([np.zeros(int(pre * R)), ir]); ir /= np.sqrt((ir ** 2).sum()); ir = ir[:s.n]
            s.b[:, c] += wet * np.fft.irfft(np.fft.rfft(s.b[:, c], s.n) * np.fft.rfft(ir, s.n), s.n)
        return s
    def echo(s, d, fb, wet, n=5):
        x = s.b.copy(); k = int(d * R)
        for i in range(1, n + 1): s.b += wet * fb ** (i - 1) * np.roll(x if i % 2 else x[:, ::-1], k * i, 0)
        return s
    def tone(s, kind, f, o=2):
        y = np.concatenate([s.b, s.b]); s.b = np.stack([filt(y[:, c], kind, f, o)[s.n:] for c in (0, 1)], 1); return s
def kick(f=46, d=.2, click=.3): n = int(.5 * R); t = np.arange(n) / R; return np.sin(2 * np.pi * (f * t + 7.5 * (1 - np.exp(-t * 38)) / 2.4)) * np.exp(-t / d) + click * filt(rng.normal(size=n), 'high', 2500) * np.exp(-t / .004)
def snare(d=.14, tone=185, hiss=.9): n = int(.6 * R); t = np.arange(n) / R; return hiss * filt(rng.normal(size=n), 'band', [900, 8500]) * np.exp(-t / d) + .7 * np.sin(2 * np.pi * tone * t * (1 + .25 * np.exp(-t * 40))) * np.exp(-t / .07)
def hat(d=.03): n = int(.3 * R); return filt(rng.normal(size=n), 'high', 7500) * np.exp(-np.arange(n) / R / d)
def save(name, r, rms, kb=80):
    b = r.b; b -= b.mean(0); k = rms / np.sqrt((b ** 2).mean()); b = np.tanh(b * k * 1.15) / 1.15; b *= min(1, .93 / np.abs(b).max())
    # two extra slices, before and after, so that the decoder's padding never lands on the loop
    p = int(.25 * R); b = np.concatenate([b[-p:], b, b[:p]]); t = tempfile.mktemp('.wav'); sf.write(t, b, R); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', t, '-c:a', 'libmp3lame', '-b:a', f'{kb}k', '-joint_stereo', '1', os.path.join(OUT, name + '.mp3')], check=True); os.remove(t); print(name, round(r.n / R, 4), 's  peak', round(np.abs(b).max(), 2), 'rms', round(float(np.sqrt((b ** 2).mean())), 3))

def night():  # 92 bpm, D minor: an empty motorway and somebody in the mirror
    q = 60 / 92; bar = 4 * q; N = 32; L = N * bar; dr, sn, bs, ar, pd, ld = (Ring(L) for _ in range(6))
    CH = [(38, [62, 65, 69]), (38, [62, 65, 69]), (34, [58, 62, 65]), (31, [58, 62, 67]), (38, [62, 65, 69]), (38, [60, 65, 69]), (34, [58, 62, 65]), (33, [57, 61, 64])]
    K, S, H = kick(44, .24), snare(.11), [hat(.02), hat(.07)]
    for b in range(N):
        root, ch = CH[b % 8]; t0 = b * bar; full = 4 <= b < 28
        for s in range(8):
            m = root + (12 if s in (3, 6) else 0); n = int(q * .48 * R); x = sweep(saw(hz(m), n, 5000) + .6 * saw(hz(m) * 1.006, n, 5000, 1.) + .5 * np.sin(2 * np.pi * hz(m) * np.arange(n) / R), 1900 if full else 700, 170, .09) * ramp(n, .003, .3, .35); bs.add(t0 + s * q / 2, x, .36)
        n = int((bar + .9) * R)
        for i, m in enumerate(ch + [ch[0] - 12]):
            for d in (-.06, 0, .07): pd.add(t0, filt(saw(hz(m + d), n, 3500, rng.random() * 6), 'low', 900 + 500 * np.sin(b / N * 2 * np.pi)) * ramp(n, .5, 9, .8, .9), .075, (i - 1.5) * .45 + d * 4)
        if b >= 8 and b < 30:
            up = [ch[0], ch[1], ch[2], ch[0] + 12, ch[2], ch[1] + 12, ch[0] + 12, ch[2]]
            for s in range(16): n = int(.22 * R); ar.add(t0 + s * q / 4, sweep(saw(hz(up[s % 8] + 12), n, 8000, odd=True), 3800, 500, .05) * ramp(n, .002, .07), .2 * (.6 + .4 * ((s % 4) == 0)), .5 * np.sin(s * 1.1))
        if full or b >= 30:
            for s in ((0, 2, 2.75) if b % 2 else (0, 2)): dr.add(t0 + s * q, K, .72)
            for s in (1, 3): sn.add(t0 + s * q, S, .5)
            if b >= 8:
                for s in range(8): dr.add(t0 + s * q / 2, H[s % 2 and b % 4 == 3], .12 + .05 * (s % 2), .2)
            if b % 8 == 7:
                for k, m in enumerate((3.25, 3.5, 3.75)): dr.add(t0 + m * q, kick(110 - 22 * k, .13, .2), .6, -.4 + .4 * k)
    TUNE = [(0, 74, 3), (3, 72, 1), (4, 69, 4), (8, 70, 2), (10, 69, 1), (11, 65, 1), (12, 67, 4), (16, 69, 3), (19, 74, 1), (20, 77, 3), (23, 76, 1), (24, 74, 3), (27, 70, 1), (28, 73, 2), (30, 69, 2)]
    for rep in (12, 20):
        for s, m, l in TUNE: n = int((l * q + .25) * R); t = np.arange(n) / R; f = hz(m) * (1 + .004 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t * 2)); p = 2 * np.pi * np.cumsum(f) / R; x = sum(np.sin(k * p) / k ** 1.3 for k in range(1, 9)); ld.add(rep * bar + s * q, filt(x, 'low', 2600) * ramp(n, .04, 3, .6, .25), .17, .1)
    sn.space(.55, .9, 7000, 300, 3); ar.echo(q * .75, .5, .5).space(1.8, .25); ld.echo(q * .75, .45, .35).space(2.6, .5); pd.space(3, .5); dr.b += sn.b + bs.b + ar.b + pd.b + ld.b; save('night', dr, .17)

def basement():  # 70 bpm with swing, C minor: last bar open in town
    q = 60 / 70; bar = 4 * q; N = 24; L = N * bar; dr, sn, bs, ep, hr, ns = (Ring(L) for _ in range(6)); sw = lambda s: (s // 2) * q + (s % 2) * q * .62
    CH = [(36, [58, 62, 63, 67]), (36, [58, 62, 63, 67]), (41, [56, 60, 63, 67]), (41, [56, 60, 62, 65]), (32, [56, 60, 63, 67]), (38, [56, 60, 62, 65]), (43, [53, 56, 59, 63]), (43, [53, 56, 59, 65])]
    def rhodes(m, sec, v): n = int(sec * R); t = np.arange(n) / R; f = hz(m); return v * (np.sin(2 * np.pi * f * t + (1.3 * v + .2) * np.exp(-t * 2.6) * np.sin(2 * np.pi * f * t)) + .22 * np.exp(-t * 14) * np.sin(2 * np.pi * f * 7.02 * t)) * np.exp(-t * 1.0) * (1 + .18 * np.sin(2 * np.pi * 4.6 * t)) * ramp(n, .004, 9, .9, .15)
    def bass(m, sec): n = int(sec * R); t = np.arange(n) / R; f = hz(m) * (1 + .012 * np.exp(-t * 30)); p = 2 * np.pi * np.cumsum(f) / R; return (np.sin(p) + .5 * np.sin(2 * p) * np.exp(-t * 5) + .22 * np.sin(3 * p) * np.exp(-t * 9)) * ramp(n, .006, .7, .15, .06)
    K, S, G = kick(50, .13, .12), filt(snare(.1, 200), 'low', 5200), filt(snare(.05, 220, .6), 'low', 4000)
    for b in range(N):
        root, ch = CH[b % 8]; t0 = b * bar
        for s in ((0, 5) if b % 2 else (0, 3)):
            for i, m in enumerate(ch): ep.add(t0 + sw(s) + i * .013, rhodes(m, 2.6, .55 if s else .75), .2, (i - 1.5) * .3)
        for s, m in ((0, 0), (3, 7), (4, 12 if b % 4 == 2 else 0), (7, [-1, 1][b % 2])): bs.add(t0 + sw(s), bass(root + m, q * (.9 if s != 7 else .35)), .55)
        if b >= 2:
            for s in ((0, 5) if b % 2 else (0, 3, 5)): dr.add(t0 + sw(s), K, .8)
            for s in (2, 6): sn.add(t0 + sw(s) + .012, S, .42)
            if b % 4 == 3: sn.add(t0 + sw(7), G, .25)
            for s in range(8): dr.add(t0 + sw(s), filt(hat(.05 if s % 2 else .025), 'low', 9500), .17 * (.7 + .5 * (s % 2)), .25)
    LINE = [(0, 75, 1.5), (1.5, 74, .5), (2, 72, 2), (5, 70, .5), (5.5, 72, .5), (6, 67, 2), (9, 68, 1), (10, 72, .5), (10.5, 75, 1.5), (12, 74, 3), (17, 72, .5), (17.5, 75, .5), (18, 79, 2), (20, 77, 1), (21, 75, .5), (21.5, 74, 1.5), (24, 71, 2), (26, 74, 1), (27, 68, 1), (28, 67, 3.5)]
    for rep in (8, 16):
        for s, m, l in LINE:
            n = int((l * q * .95 + .1) * R); t = np.arange(n) / R; f = hz(m) * (1 - .03 * np.exp(-t * 22)) * (1 + .007 * np.sin(2 * np.pi * 5.4 * t) * np.clip(t * 2 - .5, 0, 1)); p = 2 * np.pi * np.cumsum(f) / R; x = sum(np.sin(k * p) * np.exp(-((k * hz(m) - 1250) / 900) ** 2) for k in range(1, 12)) + .12 * np.sin(p); hr.add(rep * bar + s * q, x * ramp(n, .05, 2.5, .6, .12) + .02 * filt(rng.normal(size=n), 'band', [1500, 5000]) * ramp(n, .03, .3, .3), .135, -.15)
    for _ in range(int(L * 9)): n = 260; ns.add(rng.random() * L, filt(rng.normal(size=n), 'band', [1200, 7000]) * np.exp(-np.arange(n) / 26), .12 * rng.random() ** 3 + .01, rng.uniform(-.6, .6))
    ns.add(0, filt(rng.normal(size=ns.n), 'band', [300, 5000]), .006); sn.space(.9, .35, 4000); ep.space(1.6, .25, 3500); hr.echo(q * 1.5, .35, .22).space(2.4, .55, 4200); dr.b += sn.b + bs.b + ep.b + hr.b + ns.b; dr.tone('low', 9000); save('basement', dr, .16)

def rust():  # 66 bpm, dropped D: slow, heavy, rusty
    q = 60 / 66; bar = 4 * q; N = 20; L = N * bar; g1, g2, dr, sn, bs, cy, ld = (Ring(L) for _ in range(7))
    def string(f, sec, damp, seed):
        n = int(sec * R); P = R / f; k = int(P); g = np.random.default_rng(seed); x = np.zeros(n + k + 2); x[:k + 1] = filt(g.uniform(-1, 1, k + 1), 'low', 5000); fr = P - k; i = k + 1
        while i < n: e = min(n, i + k - 1); a = x[i - k:e - k]; b = x[i - k - 1:e - k - 1]; x[i:e] = damp * ((1 - fr) * (.5 * a + .5 * b) + fr * b); i = e
        return x[:n]
    def chord(m, sec, seed, mute=False): d = .93 if mute else .9975; n = int(sec * R); x = string(hz(m), sec, d, seed) + .8 * string(hz(m + 7) * 1.001, sec, d, seed + 1) + .6 * string(hz(m + 12) * .999, sec, d, seed + 2); return x * ramp(n, .002, 9, .9, .05)
    A = [(0, 26, 1.9, 0), (2, 26, .24, 1), (2.25, 26, .24, 1), (2.5, 29, .9, 0), (3.5, 31, .5, 0)]; B = [(0, 32, 1.4, 0), (1.5, 31, .5, 0), (2, 29, .9, 0), (3, 26, .24, 1), (3.25, 26, .24, 1), (3.5, 25, .5, 0)]; C = [(0, 26, 3.9, 0)]; D = [(0, 34, 1.9, 0), (2, 33, 1.9, 0)]
    form = [C, C, A, B, A, B, A, B, A, D, A, B, A, B, C, D, C, D, A, B]; K, S = kick(40, .26, .5), snare(.2, 165, 1.); n = int(2.8 * R); crash = filt(rng.normal(size=n), 'band', [3200, 12000]) * np.exp(-np.arange(n) / R / .8)
    for b, riff in enumerate(form):
        t0 = b * bar
        for j, (s, m, l, mu) in enumerate(riff):
            for r, sd in ((g1, 11), (g2, 77)): r.add(t0 + s * q + (.006 if sd == 77 else 0), chord(m, l * q, sd + b * 10 + j * 3, mu), 1.)
            n = int(l * q * R); bs.add(t0 + s * q, np.tanh(2 * (saw(hz(m), n, 900) + np.sin(2 * np.pi * hz(m) * np.arange(n) / R))) * ramp(n, .004, 2, .6, .03), .3)
        if b >= 2:
            soft = form[b] in (C, D) and 14 <= b < 18
            for s in ((0, 2.5) if soft else (0, .75, 2, 2.5)): dr.add(t0 + s * q, K, .9)
            for s in ((3,) if soft else (1, 3)): sn.add(t0 + s * q, S, .55)
            for s in range(4): dr.add(t0 + s * q, filt(hat(.12), 'low', 11000), .2, .3)
            if b % 4 == 2: cy.add(t0, crash, .22, -.3)
    for s, m, l in [(0, 62, 3), (3, 65, 1), (4, 68, 2), (6, 67, 2), (8, 62, 4), (12, 57, 2), (14, 61, 2)]:
        n = int((l * q + .3) * R); t = np.arange(n) / R; f = hz(m) * (1 + .006 * np.sin(2 * np.pi * 4.8 * t) * np.clip(t * 1.5 - .4, 0, 1)); p = 2 * np.pi * np.cumsum(f) / R; ld.add(14 * bar + s * q, filt(np.tanh(4 * sum(np.sin(k * p) / k for k in range(1, 7))), 'low', 2400) * ramp(n, .03, 4, .7, .3), .13)
    for r, pan in ((g1, 0), (g2, 1)): r.tone('high', 70); k = np.tanh(r.b.sum(1) * 9) + .35 * np.tanh(r.b.sum(1) * 30); r.b[:] = 0; r.b[:, pan] = k; r.b[:, 1 - pan] = .18 * k; r.tone('low', 3600, 4); r.tone('high', 95); r.b *= .22
    sn.space(1.1, .5, 6000); ld.echo(q * .75, .45, .4).space(3, .7); g1.b += g2.b; g1.space(.5, .12); dr.b += sn.b + g1.b + bs.b + cy.b + ld.b; save('rust', dr, .17)

def lullaby():  # 3/4, A minor: a music box left on the air by mistake
    q = 60 / 76; bar = 3 * q; N = 32; L = N * bar; bx, pn, dn, st = (Ring(L) for _ in range(4))
    def box(m, v): n = int(2.6 * R); t = np.arange(n) / R; f = hz(m) * (1 + rng.normal() * .0022); return v * sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d) for k, a, d in ((1, 1, 1.9), (3.01, .28, 5), (5.42, .16, 11), (8.1, .06, 24))) * ramp(n, .0015, 9, .9, .1)
    def felt(m, v): n = int(4 * R); t = np.arange(n) / R; f = hz(m); return v * sum(np.sin(2 * np.pi * f * k * (1 + .0003 * k * k) * t + k) / k ** 1.7 * np.exp(-t * (.7 + .45 * k)) for k in range(1, 9)) * ramp(n, .008, 9, .9, .3)
    CH = [(45, [60, 64]), (45, [60, 64]), (41, [57, 60]), (41, [57, 60]), (38, [57, 65]), (38, [57, 65]), (40, [56, 62]), (40, [56, 62]), (45, [60, 64]), (43, [59, 62]), (41, [57, 60]), (36, [55, 64]), (38, [57, 65]), (40, [56, 62]), (45, [60, 64]), (45, [60, 64])]
    MEL = [(0, 76, 2), (2, 77, 1), (3, 76, 3), (6, 72, 2), (8, 74, 1), (9, 72, 3), (12, 69, 2), (14, 71, 1), (15, 72, 2), (17, 74, 1), (18, 71, 3), (21, 68, 2), (24, 76, 2), (26, 81, 1), (27, 79, 3), (30, 77, 2), (32, 76, 1), (33, 72, 3), (36, 74, 1), (37, 77, 1), (38, 74, 1), (39, 71, 2), (41, 68, 1), (42, 69, 5)]
    for b in range(N):
        root, ch = CH[b % 16]; t0 = b * bar; pn.add(t0, felt(root, .5), .5, -.2)
        if b >= 4:
            for s in (1, 2):
                for m in ch: pn.add(t0 + s * q + rng.normal() * .008, felt(m, .22), .5, .15)
    for rep in (0, 16):
        for s, m, l in MEL: late = .03 * rng.random() + (.16 if s in (26, 41) else 0); bx.add((rep * 3 + s) * q + late, box(m + 12, .5), .34, .25); rep and bx.add((rep * 3 + s) * q + late, box(m, .25), .3, -.3)
    n = dn.n; t = np.arange(n) / R; w = lambda c: 2 * np.pi * c / L
    for m, a, c in ((33, .1, 1), (40, .05, 2), (45.15, .035, 3), (52, .018, 5)): f = round(hz(m) * L) / L; dn.b[:, 0] += a * np.sin(2 * np.pi * f * t) * (1 + .5 * np.sin(w(c) * t)); dn.b[:, 1] += a * np.sin(2 * np.pi * (f + 1 / L) * t) * (1 + .5 * np.cos(w(c) * t))
    st.add(0, filt(rng.normal(size=n), 'band', [700, 3800]) * (.012 + .05 * np.clip(np.sin(w(3) * t) * np.sin(w(7) * t) - .35, 0, 1)))
    code, at = '-.. --- -. - / ... .-.. . . .--.', 20 * bar
    for c in code:
        if c in '.-': l = .07 if c == '.' else .21; k = int(l * R); st.add(at, np.sin(2 * np.pi * 780 * np.arange(k) / R) * ramp(k, .004, 9, .95, .006), .03, .5); at += l + .07
        else: at += .21
    bx.space(3.2, .6, 6000, 300); pn.space(2.6, .5, 3000); dn.b += bx.b + pn.b; w0 = np.arange(n) + R * (.0011 * np.sin(w(40) * t) + .0016 * np.sin(w(13) * t))  # worn tape
    for c in (0, 1): dn.b[:, c] = np.interp(w0 % n, np.arange(n + 1), np.append(dn.b[:, c], dn.b[0, c]))
    dn.b += st.b; save('lullaby', dn, .13)

for f in (night, basement, rust, lullaby):
    if len(sys.argv) < 3 or f.__name__ in sys.argv[2:]: f()
