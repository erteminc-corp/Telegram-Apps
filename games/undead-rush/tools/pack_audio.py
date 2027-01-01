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
songs(); voices()
