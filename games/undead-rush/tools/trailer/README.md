# Trailer

Scripted shots of the real game, stepped frame by frame through `#test`, then cut to music. Working folder: `/tmp/t`; the scripts read and write there.

1. `npx vite --port 5199`, then `CUT=1 node rec.cjs /tmp/t/fin 1920 1080 1 <shot names>`: frames plus a log of every sound.
2. `time.py` lays the shots on the beat (170 bpm), `cards.cjs` draws the captions.
3. `mix.py` rebuilds the sound from the logs, then a limiter writes `mix_m.wav`; `cut.py out.mp4` joins everything.

`ss.wav` is “Surf Shimmy” by Kevin MacLeod (incompetech.com), CC BY 4.0: keep the credit on the end card and in the video description. The two logo clips are not in the repository.
