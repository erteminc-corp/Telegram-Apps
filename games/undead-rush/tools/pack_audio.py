"""Prepares downloaded recordings for the game.
usage: python pack_audio.py <folder with the originals> assets     (numpy, scipy, soundfile, librosa, ffmpeg)
Music: same loudness for every song, silence at the ends removed, 96 kbit/s. Voices: one sheet with an index, plus a loop of a distant crowd.
Where each recording comes from and its licence: CREDITS.md."""
import sys, os, re, json, glob, subprocess, tempfile
import numpy as np, soundfile as sf, librosa
from scipy.signal import butter, sosfilt
SRC, OUT = sys.argv[1:3]; R = 44100; rng = np.random.default_rng(7)
SONGS = {'mist-city': 'mist.ogg', 'different-world': 'ni_a_different_world_by_night.ogg', 'already-dead': 'ni_we_are_already_dead_loop_edit.ogg', 'soporific': 'km_Soporific.mp3', 'slow-burn': 'km_Slow_Burn.mp3', 'anamalie': 'km_Anamalie.mp3', 'roulette': 'km_Deadly_Roulette.mp3', 'dames': 'km_Dances_and_Dames.mp3', 'kamogawa': 'kamo.mp3', 'lightless-dawn': 'km_Lightless_Dawn.mp3'}
LUFS = -17
def songs():
    for name, f in SONGS.items():
        f = f'{SRC}/c/{f}'; log = subprocess.run(['ffmpeg', '-hide_banner', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr; i = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', log)[-1]); pk = float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', log)[-1]); g = min(LUFS - i, -1 - pk + 4)
        cut = 'silenceremove=start_periods=1:start_threshold=-55dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,areverse'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f, '-map_metadata', '-1', '-vn', '-af', f'{cut},volume={g:.2f}dB,alimiter=limit=0.89:level=false', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '96k', f'{OUT}/radio/{name}.mp3'], check=True); print(name, i, round(g, 1))
def load(f): x, _ = librosa.load(f, sr=R, mono=True); x, _ = librosa.effects.trim(x, top_db=38); return x
def low(x, k): return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)  # slower tape: deeper and longer
def filt(x, kind, f): return sosfilt(butter(2, f, kind, fs=R, output='sos'), x)
def fin(x, lv): x = filt(x, 'high', 70); n = 220; x[:n] *= np.linspace(0, 1, n); m = min(len(x), 2600); x[-m:] *= np.linspace(1, 0, m); return np.tanh(x / np.sqrt((x ** 2).mean()) * lv * 1.05)
def mp3(x, f, kb): t = tempfile.mktemp('.wav'); sf.write(t, x, R); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', t, '-c:a', 'libmp3lame', '-b:a', f'{kb}k', f], check=True); os.remove(t)
def voices():
    z = lambda i: load(f'{SRC}/z/zp/zombies/zombie-{i}.wav'); long = load(f'{SRC}/z/moans.ogg'); own = [long[a:b] for a, b in librosa.effects.split(long, top_db=26) if .6 * R < b - a < 5 * R]; print('moans', [round(len(o) / R, 1) for o in own])
    sheet = {'dGroan': [fin(low(z(i), k), .15) for i, k in ((16, .8), (17, .86), (18, .8), (15, .74), (20, .78), (21, .72), (23, .7), (1, .76))] + [fin(low(o, .9), .15) for o in own[:5]],
             'dSnarl': [fin(low(z(i), k), .2) for i, k in ((2, .8), (4, .84), (5, .78), (7, .82), (14, .8), (3, .8), (24, .72), (22, .8))],
             'dDie': [fin(low(z(i), k), .18) for i, k in ((10, .66), (8, .62), (12, .6), (13, .7), (6, .66), (9, .7))]}
    out, idx, t = [], {}, 0.
    for k, v in sheet.items():
        idx[k] = []
        for x in v: idx[k].append([round(t, 4), round(len(x) / R, 4)]); gap = np.zeros(int(.12 * R)); out += [x, gap]; t += (len(x) + len(gap)) / R
    mp3(np.concatenate(out), f'{OUT}/dead.mp3', 64); L = 14 * R; b = np.zeros((L, 2)); pool = sheet['dGroan'] + sheet['dSnarl'][:3]
    for i in range(70):
        x = low(pool[rng.integers(len(pool))], rng.uniform(.7, 1.05)); x = filt(x, 'low', rng.uniform(600, 1800)); p = rng.uniform(.1, .9); at = (rng.integers(L) + np.arange(len(x))) % L
        for c, g in ((0, 1 - p), (1, p)): np.add.at(b[:, c], at, x * g * rng.uniform(.3, 1))
    d = np.stack([np.roll(b[:, 1], int(.09 * R)), np.roll(b[:, 0], int(.13 * R))], 1); b = b + .4 * d + .25 * np.roll(d, int(.17 * R), 0); b = np.tanh(b / np.sqrt((b ** 2).mean()) * .15); p = int(.25 * R); mp3(np.concatenate([b[-p:], b, b[:p]]), f'{OUT}/crowd.mp3', 64)
    json.dump({'sprite': idx, 'crowd': [.25, 14.25]}, open(f'{OUT}/dead.json', 'w'))
def details():
    """Gun, drops on the roof, feet; and the loop of rain drumming on the car."""
    shot, _ = librosa.load(f'{SRC}/d/lmg.mp3', sr=R, mono=True); shot, _ = librosa.effects.trim(shot, top_db=45); win, _ = librosa.load(f'{SRC}/d/gutter.mp3', sr=R, mono=True); tin, _ = librosa.load('../first-night/assets/audio/sprite.mp3', sr=R, mono=True); J = json.load(open('../first-night/assets/audio/audio.json'))['sprite']
    gun = []
    for i, k in enumerate((1, .96, 1.04, .93, 1.02, .98)):
        x = low(shot, k)[:int(.42 * R)].copy(); x = filt(filt(x, 'high', 90), 'low', 5200 + 500 * (i % 3)); x *= np.exp(-np.arange(len(x)) / R / .11); x[-600:] *= np.linspace(1, 0, 600); gun.append(x / np.abs(x).max() * .8)
    peaks = librosa.onset.onset_detect(y=filt(win, 'high', 1200), sr=R, units='samples', backtrack=True); peaks = sorted([p for p in peaks if R < p < len(win) - R], key=lambda p: -np.abs(win[p:p + 2000]).max())[:60]; drops = []
    for i in range(12):  # a real drop plus a breath of sheet metal
        x = filt(win[peaks[i * 3]:][:int(.16 * R)].copy(), 'high', 500); n = len(x); o, l = J['bin'][i % 4]; m = tin[int(o * R):][:n] if i % 2 else tin[int(J['metal'][i % 6][0] * R):][:n]; m = filt(filt(m, 'high', 900), 'low', 4200); e = np.exp(-np.arange(n) / R / .03); x = x / np.abs(x).max() + .45 * m / max(1e-6, np.abs(m).max()); x = x * e; x[:40] *= np.linspace(0, 1, 40); drops.append(x / np.abs(x).max() * .6)
    step = lambda d: [load(f) for f in sorted(glob.glob(f'{SRC}/d/st/footsteps/{d}/*.ogg'))[:6]]; nz = lambda L, v: [x[:int(.5 * R)] / np.abs(x).max() * v for x in L]
    sheet = {'gun': gun, 'drop': drops, 'dStep': nz(step(DRY), .6), 'wStep': nz(step('water'), .6)}; out, idx, t = [], {}, 0.
    for k, v in sheet.items():
        idx[k] = []
        for x in v: idx[k].append([round(t, 4), round(len(x) / R, 4)]); gap = np.zeros(int(.1 * R)); out += [x, gap]; t += (len(x) + len(gap)) / R
    mp3(np.concatenate(out), f'{OUT}/detail.mp3', 80)
    w, _ = librosa.load(f'{SRC}/d/window.wav', sr=R, mono=False); w = np.atleast_2d(w); w = np.stack([filt(filt(c, 'high', 260), 'low', 5200) for c in (w[0], w[-1] if len(w) > 1 else np.roll(w[0], R * 3))], 1); L = len(w); f = int(.6 * R); body = w[:L - f].copy(); k = np.linspace(0, 1, f)[:, None]; body[:f] = body[:f] * np.sqrt(k) + w[L - f:] * np.sqrt(1 - k); body = body / np.sqrt((body ** 2).mean()) * .11; p = int(.25 * R); mp3(np.concatenate([body[-p:], np.tanh(body), body[:p]]), f'{OUT}/roof.mp3', 96)
    json.dump({'sprite': idx, 'roof': [.25, round(.25 + len(body) / R, 4)]}, open(f'{OUT}/detail.json', 'w'))
DRY = 'boots'
if __name__ == '__main__':
    for job in sys.argv[3:] or ['songs', 'voices', 'details']: globals()[job]()
