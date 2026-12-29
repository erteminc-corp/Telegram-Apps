"""Second sound sheet for the phone version: weapons, events and loops taken from the PC version.

python3 tools/pack_audio.py <pc/detour/game/audio> assets/audio
"""
import json, subprocess, sys
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
RATE = 44100
# name: (how many variants, longest length in seconds, stereo width does not matter: everything is placed in space, so mono)
CLIPS = {"mgun": (6, .55), "rifle": (3, .9), "rocket": (1, 1.6), "blast": (3, 3.2), "giant": (1, 3), "roar": (3, 3.4), "sting": (3, 4.2), "coin": (3, .3), "buy": (1, .6), "repair": (1, 1.5),
         "empty": (1, .5), "loaded": (1, .4), "cut": (3, .4), "radio": (1, .9), "moan": (3, 4.2), "fall": (3, 1.1), "paper": (1, .6), "creak": (2, 3.6), "stomp": (3, .9), "skid": (0, 2.2), "horn": (0, 1), "bell": (1, 4)}
LOOPS = {"heli": 32, "saw": 32, "fire": 32, "chase": 56}


def pcm(name, ch=1, rate=RATE):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", f"{SRC}/{name}.ogg", "-ac", str(ch), "-ar", str(rate), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).copy()


def mp3(a, path, kbps, rate=RATE):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", str(a.shape[1]), "-i", "-", "-c:a", "libmp3lame", "-b:a", f"{kbps}k", path], input=np.clip(a, -1, 1).astype(np.float32).tobytes(), check=True)


meta, parts, at = {"sprite": {}, "loops": {}}, [], 0.0
for k, (n, longest) in CLIPS.items():
    rows = []
    for i in range(max(1, n)):
        a = pcm(f"{k}_{i}" if n else k)[: int(longest * RATE)]
        f = min(len(a) // 3, int(.12 * RATE)); a[-f:] *= np.linspace(1, 0, f)[:, None] ** 1.5
        a *= .92 / max(1e-3, float(np.abs(a).max()))
        rows.append([round(at, 4), round(len(a) / RATE, 4)]); gap = np.zeros((int(.12 * RATE), 1), np.float32); parts += [a, gap]; at += (len(a) + len(gap)) / RATE
    meta["sprite"][k] = rows
mp3(np.concatenate(parts), f"{OUT}/sprite2.mp3", 72)
for k, kbps in LOOPS.items():
    ch, rate = (2, 32000) if k == "chase" else (1, 32000)
    a = pcm("music_chase" if k == "chase" else k, ch, rate); d = len(a) / rate; w = int(.25 * rate); a *= .8 / float(np.abs(a).max())
    mp3(np.concatenate([a[-w:], a, a[:w]]), f"{OUT}/{k}.mp3", kbps, rate); meta["loops"][k] = [.25, .25 + round(d, 6)]
json.dump(meta, open(f"{OUT}/audio2.json", "w"), separators=(",", ":")); print(round(at, 1), "s")
