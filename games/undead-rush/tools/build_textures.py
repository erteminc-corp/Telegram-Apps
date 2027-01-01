"""Paints the texture sheet of the city. usage: python build_textures.py <dir with .ttf fonts> <out dir>
32 tiles of 512 px, 4 across: colour in world.webp, what glows in glow.webp. Layer numbers are repeated in tiles.ts."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
FONTS, OUT = sys.argv[1:3]
S, N = 1024, 512
R = np.random.default_rng(7)

def noise(beta=2.0, seed=0, n=S):
    """Tileable cloud noise, 0..1."""
    r = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n
    k = np.hypot(*np.meshgrid(f, f)); k[0, 0] = 1
    a = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) / k ** (beta / 2 + .0)).real
    a = (a - a.mean()) / a.std(); return np.clip(a * .2 + .5, 0, 1)
BIG, MID, FINE = noise(3, 1), noise(2, 2), noise(.6, 3)
def streaks(seed):
    """Rain and rust running down."""
    a = np.random.default_rng(seed).normal(size=(S, S)); f = np.fft.fftfreq(S) * S; fx, fy = np.meshgrid(f, f)
    k = 1 / (1 + (fx / 60) ** 2 + (fy / 3) ** 2); b = np.fft.ifft2(np.fft.fft2(a) * k).real; b = (b - b.mean()) / b.std(); return np.clip(b * .22 + .5, 0, 1)
ST1, ST2 = streaks(11), streaks(12)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def arr(im): return np.asarray(im.convert('RGB'), float) / 255
def img(a): return Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8'))
def flat(c): return np.ones((S, S, 3)) * np.array(c) / 255
def mixc(a, c, m): return a + (np.array(c) / 255 - a) * m[..., None]
def grime(a, k=1.): return a * (1 - k * (.30 * ss(.5, .8, BIG) + .22 * ss(.5, .85, ST1)))[..., None] * (.88 + .24 * FINE)[..., None]
font = lambda n, s: ImageFont.truetype(f'{FONTS}/{n}.ttf', s)
def bevel(mask, k=.35, r=2):
    """Light from above left, from a height mask."""
    h = np.asarray(Image.fromarray((mask * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r)), float) / 255
    return 1 + k * np.clip((np.roll(h, -2, 0) - np.roll(h, 2, 0)) + .6 * (np.roll(h, -2, 1) - np.roll(h, 2, 1)), -1, 1)

def brick(c1, c2, mortar, rows=32, cols=12, seed=0, worn=.5):
    r = np.random.default_rng(seed); h, w = S / rows, S / cols; col = np.zeros((S, S, 3)); m = np.zeros((S, S)); y, x = np.mgrid[0:S, 0:S]
    row = (y // h).astype(int); xx = (x + (row % 2) * w / 2) % S; c = (xx // w).astype(int); t = r.random((rows, cols)); q = t[row, c]
    fx, fy = xx % w, y % h; m = (np.minimum(fx, w - fx) > 2.2) & (np.minimum(fy, h - fy) > 2.2); m = m.astype(float)
    a = np.array(c1) / 255 + (np.array(c2) - np.array(c1))[None, None] / 255 * q[..., None]; a *= (.8 + .4 * r.random((rows, cols))[row, c])[..., None]
    a = np.where((r.random((rows, cols)) < .05)[row, c][..., None], a * .55, a); a = a * (.75 + .5 * MID)[..., None]
    a = a * m[..., None] + (np.array(mortar) / 255 * (.8 + .4 * FINE)[..., None]) * (1 - m[..., None]); a *= bevel(m, .5, 1.2)[..., None]
    return grime(a, worn)
def slabs(n, c, gap, seed=0, wear=1.):
    r = np.random.default_rng(seed); w = S / n; y, x = np.mgrid[0:S, 0:S]; t = r.random((n, n))[(y // w).astype(int), (x // w).astype(int)]
    fx, fy = x % w, y % w; d = np.minimum(np.minimum(fx, w - fx), np.minimum(fy, w - fy)); m = ss(1, 5, d); a = flat(c) * (.85 + .3 * t)[..., None] * (.8 + .4 * MID)[..., None]
    cr = np.abs(noise(2.6, seed + 90) - .5) < .006; a[cr] *= .55; a = a * m[..., None] + flat(gap) * (1 - m[..., None]); return grime(a, wear)
T, G = {}, {}
def put(i, a, g=None): T[i] = a; G[i] = np.zeros((S, S)) if g is None else g

# ---- ground and plain walls
a = flat((74, 75, 79)) * (.7 + .6 * MID)[..., None] * (.72 + .56 * noise(.05, 31))[..., None]; c = noise(2.5, 32); cr = ss(.008, .001, np.abs(c - .5)) * ss(.48, .6, BIG); a *= (1 - .6 * cr)[..., None]; p = ss(.64, .66, noise(2.9, 33)); put(0, a * (1 - .33 * p)[..., None])
put(1, slabs(8, (122, 118, 110), (52, 50, 48), 3))
g = flat((62, 74, 40)) * (.55 + .9 * noise(.5, 41))[..., None]; g = mixc(g, (92, 76, 52), ss(.5, .72, noise(2.4, 42))); put(2, g)
RED = brick((132, 62, 46), (104, 44, 36), (98, 88, 80), seed=1); put(3, RED)
DARK = brick((88, 64, 54), (64, 48, 44), (52, 48, 46), seed=2); put(4, DARK)
def stone(seed=5, c=(128, 122, 108)):
    r = np.random.default_rng(seed); a = np.zeros((S, S, 3)); m = np.zeros((S, S)); rows = 8; h = S // rows
    for j in range(rows):
        k = 4; w = S // k; o = (j % 2) * w // 2
        for i in range(k + 1):
            x0 = i * w - o; xs = slice(max(0, x0), min(S, x0 + w)); a[j * h:(j + 1) * h, xs] = np.array(c) / 255 * (.82 + .3 * r.random()); m[j * h + 4:(j + 1) * h - 4, max(0, x0 + 4):max(0, min(S, x0 + w - 4))] = 1
    a *= (.75 + .5 * MID)[..., None]; a *= (.45 + .55 * m)[..., None] * bevel(m, .6, 3)[..., None]; return grime(a, 1.1)
STONE = stone(); put(5, STONE)
pl = flat((138, 124, 100)) * (.82 + .3 * MID)[..., None]; hole = ss(.66, .68, noise(2.7, 51)); pl = pl * (1 - hole[..., None]) + RED * .9 * hole[..., None]; PLAS = grime(pl, 1.2); put(6, PLAS)
CONC = grime(flat((116, 116, 112)) * (.75 + .5 * MID)[..., None], 1.3); put(7, CONC)

# ---- walls with windows: 2 x 2 bays, each about 3 m wide and 3.4 m high
def windows(base, kind, frame, seed, sill=(150, 142, 126), broken=.2):
    r = np.random.default_rng(seed); im = img(base); d = ImageDraw.Draw(im); g = np.zeros((S, S)); gi = Image.new('L', (S, S)); gd = ImageDraw.Draw(gi); B = S // 2
    for j in range(2):
        for i in range(2):
            x, y = i * B, j * B; w, h = (250, 330) if kind != 'wide' else (380, 230); x0 = x + (B - w) // 2; y0 = y + (96 if kind != 'wide' else 120); x1, y1 = x0 + w, y0 + h
            if kind == 'arch':
                d.pieslice((x0 - 26, y0 - 90, x1 + 26, y0 + 130), 180, 360, fill=tuple(int(c * .9) for c in sill)); d.rectangle((x0 - 26, y0 + 18, x1 + 26, y1), fill=tuple(int(c * .9) for c in sill)); d.polygon([(x + B // 2 - 22, y0 - 96), (x + B // 2 + 22, y0 - 96), (x + B // 2 + 12, y0 - 40), (x + B // 2 - 12, y0 - 40)], fill=sill)
            elif kind == 'lintel': d.rectangle((x0 - 30, y0 - 46, x1 + 30, y0), fill=tuple(int(c * .85) for c in sill)); d.rectangle((x0 - 38, y0 - 54, x1 + 38, y0 - 42), fill=sill); d.line((x0 - 30, y0, x1 + 30, y0), fill=(30, 28, 26), width=5)
            d.rectangle((x0 - 6, y0, x1 + 6, y1), fill=(22, 21, 22)); d.rectangle((x0 + 6, y0 + 16, x1 - 2, y1), fill=frame)
            gx0, gy0, gx1, gy1 = x0 + 22, y0 + 32, x1 - 18, y1 - 12; cols, rows = (2, 2) if kind != 'wide' else (5, 3); pw, ph = (gx1 - gx0) / cols, (gy1 - gy0) / rows; drape = r.random() < .6
            for c in range(cols):
                for q in range(rows):
                    b = (gx0 + c * pw + 5, gy0 + q * ph + 5, gx0 + (c + 1) * pw - 5, gy0 + (q + 1) * ph - 5); dead = r.random() < broken; v = r.uniform(.8, 1.15)
                    d.rectangle(b, fill=(10, 11, 13) if dead else tuple(int(u * v) for u in (40, 50, 58))); gd.rectangle(b, fill=20 if dead else 205)
                    if not dead: d.polygon([(b[0], b[3]), (b[0], b[1] + ph * .35), (b[0] + pw * .6, b[1]), (b[2] - 12, b[1])], fill=tuple(int(u * v) for u in (58, 70, 78)))
                    else: d.polygon([(b[0], b[1]), (b[0] + pw * .5, b[1]), (b[0] + pw * .25, b[1] + ph * .3), (b[0], b[1] + ph * .6)], fill=(60, 72, 80))
            if drape and kind != 'wide':
                for s in (0, 1):
                    dx0 = gx0 + 6 if s == 0 else gx1 - 46; d.polygon([(dx0, gy0 + 6), (dx0 + 40, gy0 + 6), (dx0 + (16 if s == 0 else 40), gy1 - 8), (dx0 + (0 if s == 0 else 24), gy1 - 8)], fill=(92, 62, 52)); gd.polygon([(dx0, gy0 + 6), (dx0 + 40, gy0 + 6), (dx0 + (16 if s == 0 else 40), gy1 - 8), (dx0 + (0 if s == 0 else 24), gy1 - 8)], fill=110)
            d.rectangle((x0 - 24, y1, x1 + 24, y1 + 22), fill=sill); d.rectangle((x0 - 24, y1 + 22, x1 + 24, y1 + 32), fill=(28, 26, 25))
            if r.random() < .3:
                for k in range(3): yy = y0 + 70 + k * 84; sk = r.integers(-16, 16); d.polygon([(x0 - 20, yy), (x1 + 20, yy + sk), (x1 + 20, yy + sk + 44), (x0 - 20, yy + 44)], fill=tuple(int(v) for v in np.array((108, 82, 54)) * r.uniform(.7, 1.1))); gd.polygon([(x0 - 20, yy), (x1 + 20, yy + sk), (x1 + 20, yy + sk + 44), (x0 - 20, yy + 44)], fill=0)
    a = arr(im.filter(ImageFilter.GaussianBlur(.7))); drip = np.zeros((S, S))
    return grime(a, .7), np.asarray(gi, float) / 255
for i, k in [(8, (RED, 'lintel', (68, 62, 52), 61)), (9, (DARK, 'lintel', (40, 54, 48), 62)), (10, (STONE, 'arch', (52, 40, 32), 63)), (11, (PLAS, 'plain', (78, 40, 34), 64)), (12, (brick((118, 84, 58), (92, 66, 50), (70, 64, 58), seed=4), 'arch', (48, 46, 44), 65))]: put(i, *windows(*k))
y, x = np.mgrid[0:S, 0:S]; cor = .5 + .5 * np.sin(x / S * np.pi * 2 * 32)
wh = flat((92, 104, 104)) * (.6 + .5 * cor)[..., None] * (.8 + .4 * MID)[..., None]; wh = mixc(wh, (104, 58, 34), ss(.56, .72, ST2) * .8); put(13, *windows(wh, 'wide', (48, 46, 44), 66, (70, 70, 68), .45))

# ---- shop fronts: 6.4 m wide, 3.9 m high
def shop(i, body, frame, style, seed):
    r = np.random.default_rng(seed); im = img(body); d = ImageDraw.Draw(im); gi = Image.new('L', (S, S)); g = ImageDraw.Draw(gi); fr = lambda b, c=frame, w=14: d.rectangle(b, outline=c, width=w)
    d.rectangle((0, 0, S, 60), fill=tuple(int(c * .7) for c in frame)); d.rectangle((0, 52, S, 62), fill=(24, 22, 22)); base = 800
    for px in (0, S - 46): d.rectangle((px, 60, px + 46, S), fill=frame); d.rectangle((px + 10, 90, px + 36, S - 120), outline=tuple(int(c * .6) for c in frame), width=4)
    door = (400, 624) if style != 'left' else (70, 290)
    def pane(x0, x1, lit=230):
        d.rectangle((x0, 84, x1, base), fill=(30, 27, 24)); 
        for q in range(84, base, 4): t = (q - 84) / (base - 84); d.rectangle((x0, q, x1, q + 4), fill=tuple(int(v) for v in (150 - 70 * t, 112 - 62 * t, 66 - 40 * t))); g.rectangle((x0, q, x1, q + 4), fill=int(lit * (1 - .55 * t)))
        k = 0
        for sy in (360, 500, 640):  # shelves and goods, in silhouette
            d.rectangle((x0, sy, x1, sy + 8), fill=(40, 26, 18)); g.rectangle((x0, sy, x1, sy + 8), fill=20); px = x0 + 8
            while px < x1 - 30:
                w, h = r.integers(14, 42), r.integers(30, 96); c = tuple(int(v) for v in r.integers(40, 150, 3)); d.rectangle((px, sy - h, px + w, sy), fill=c); g.rectangle((px, sy - h, px + w, sy), fill=int(r.integers(30, 120))); px += w + int(r.integers(4, 26))
        if r.random() < .6:  # a hole in the glass
            cx, cy = r.integers(x0 + 60, x1 - 60), r.integers(300, 600); pts = [(cx + np.cos(t) * r.uniform(40, 130), cy + np.sin(t) * r.uniform(40, 150)) for t in np.linspace(0, 6.28, 13)[:-1]]; d.polygon(pts, fill=(14, 12, 12)); g.polygon(pts, fill=46)
            for q in pts: d.line((cx, cy, cx + (q[0] - cx) * 1.7, cy + (q[1] - cy) * 1.7), fill=(172, 168, 150), width=2)
        fr((x0 - 8, 76, x1 + 8, base + 8)); d.line((x0, 190, x1, 190), fill=frame, width=9); g.line((x0, 190, x1, 190), fill=0, width=9)
    if style == 'shutter':
        for px in (60, 540):
            for q in range(90, S - 40, 26): d.rectangle((px, q, px + 424, q + 22), fill=tuple(int(v) for v in np.array((112, 112, 104)) * r.uniform(.72, .95))); d.line((px, q + 23, px + 424, q + 23), fill=(44, 42, 40), width=5)
        f = font('permanent-marker', 120); d.text((100, 420), 'NO HOPE', font=f, fill=(150, 34, 26)); d.text((600, 600), 'EVAC >', font=font('permanent-marker', 100), fill=(190, 186, 170))
    elif style == 'boards':
        pane(70, S - 70, 90)
        for q in range(7): yy = 110 + q * 106; sk = int(r.integers(-36, 36)); c = tuple(int(v) for v in np.array((128, 98, 66)) * r.uniform(.6, 1.05)); P = [(40, yy), (S - 40, yy + sk), (S - 40, yy + sk + 72), (40, yy + 72)]; d.polygon(P, fill=c, outline=(36, 26, 20)); g.polygon(P, fill=0); [d.line((40, yy + e, S - 40, yy + sk + e), fill=tuple(int(v * .8) for v in c), width=2) for e in (22, 41, 57)]
        d.text((250, 430), 'KEEP OUT', font=font('permanent-marker', 120), fill=(164, 38, 28))
    else:
        if style == 'left': pane(330, S - 70)
        else: pane(70, 372); pane(652, S - 70)
        x0, x1 = door; d.rectangle((x0, 84, x1, S - 30), fill=(20, 18, 17)); fr((x0, 84, x1, S - 24), tuple(int(c * .85) for c in frame), 20); d.rectangle((x0 + 36, 210, x1 - 36, 680), fill=(112, 84, 52)); g.rectangle((x0 + 36, 210, x1 - 36, 680), fill=150); d.line((x0 + 36, 440, x1 - 36, 440), fill=frame, width=10); d.ellipse((x1 - 46, 700, x1 - 26, 720), fill=(190, 160, 84)); d.rectangle((x0 + 70, 300, x1 - 70, 360), fill=(196, 186, 160)); d.text((x0 + 76, 304), 'CLOSED' if r.random() < .6 else 'OPEN', font=font('oswald', 34), fill=(150, 30, 26))
        d.rectangle((50, base + 10, S - 50 if style == 'left' else 392, S - 30), fill=tuple(int(c * .8) for c in frame)) if style != 'left' else d.rectangle((314, base + 10, S - 54, S - 30), fill=tuple(int(c * .8) for c in frame))
        if style != 'left': d.rectangle((632, base + 10, S - 54, S - 30), fill=tuple(int(c * .8) for c in frame))
        for px in range(6): X = int(r.integers(80, 900)); Y = int(r.integers(230, 640)); w = int(r.integers(50, 92)); d.rectangle((X, Y, X + w, int(Y + w * 1.35)), fill=tuple(int(v) for v in r.integers(110, 210, 3))); g.rectangle((X, Y, X + w, int(Y + w * 1.35)), fill=16); d.rectangle((X + 8, Y + 10, X + w - 8, Y + w * .6), fill=tuple(int(v) for v in r.integers(40, 150, 3)))
    d.rectangle((0, S - 30, S, S), fill=(60, 58, 54)); put(i, grime(arr(im.filter(ImageFilter.GaussianBlur(.8))), .8), np.asarray(gi.filter(ImageFilter.GaussianBlur(1.5)), float) / 255)
for i, c in enumerate([(RED, (44, 82, 58), 'mid', 71), (DARK, (96, 34, 30), 'left', 72), (STONE, (52, 48, 44), 'mid', 73), (PLAS, (40, 66, 90), 'left', 74), (RED, (100, 74, 36), 'mid', 75), (DARK, (62, 60, 58), 'shutter', 76), (STONE, (78, 56, 40), 'boards', 77)]): shop(14 + i, c[0], c[1], c[2], c[3])

# ---- roof, metal, wood, container, rust
put(21, grime(flat((58, 56, 55)) * (.7 + .6 * MID)[..., None] * (1 - .35 * (np.abs(y % 256 - 128) > 123))[..., None], 1))
put(22, mixc(flat((96, 98, 100)) * (.8 + .4 * MID)[..., None], (112, 62, 34), ss(.5, .66, MID * .5 + ST2 * .5) * .9) * (.85 + .3 * FINE)[..., None])
r = np.random.default_rng(8); pk = (y // 128).astype(int); wood = flat((126, 96, 64)) * (.7 + .4 * r.random(8)[pk])[..., None]; gr = np.fft.ifft2(np.fft.fft2(r.normal(size=(S, S))) / (1 + (np.fft.fftfreq(S)[None] * S / 3) ** 2 + (np.fft.fftfreq(S)[:, None] * S / 90) ** 2)).real; gr = (gr - gr.mean()) / gr.std(); put(23, grime(wood * np.clip(1 + .13 * gr, .5, 1.5)[..., None] * (1 - .6 * (y % 128 < 6))[..., None], .9))
cc = ss(-.3, .3, np.sin(x / S * np.pi * 2 * 16)); put(24, mixc(flat((168, 168, 164)) * (.55 + .5 * cc)[..., None], (92, 52, 32), ss(.56, .7, ST1 * .6 + MID * .4)) * (.85 + .3 * FINE)[..., None])
# car paint: white where the coat is whole (tinted in the game), rust where it is not; the glow sheet holds the rust mask
ru = ss(.52, .64, ST1 * .55 + noise(2.2, 82) * .45); rc = flat((126, 64, 30)) * (.5 + .9 * noise(1.4, 83))[..., None]; rc = mixc(rc, (52, 30, 22), ss(.5, .75, MID)); pa = flat((214, 212, 206)) * (.84 + .22 * MID)[..., None]; pa = mixc(pa, (150, 120, 88), ss(.4, .56, ST1 * .55 + noise(2.2, 82) * .45) * .55); sc = ss(.004, .001, np.abs(noise(2.9, 84) - .5)) * .5; pa = mixc(pa, (110, 104, 98), sc); put(25, pa * (1 - ru[..., None]) + rc * ru[..., None], ru)

# ---- signs: 8 per tile, 64 px high
SG = [[('CAFE LUNA', 'lobster', (20, 92, 58), (236, 214, 120)), ('BARREL HOUSE', 'unifrakturcook', (28, 104, 70), (214, 200, 96)), ('PHARMACY', 'oswald', (224, 224, 212), (20, 120, 70)), ('MEAT & FISH', 'rye', (122, 28, 24), (238, 220, 176)), ('LIQUOR', 'bebas-neue', (18, 18, 24), (255, 82, 52)), ('GRAND DINER', 'limelight', (150, 30, 32), (250, 226, 160)), ('LAUNDRY', 'oswald', (44, 88, 130), (236, 236, 226)), ('PAWN SHOP', 'rye', (206, 160, 44), (42, 26, 18))],
      [('ODEON', 'limelight', (40, 12, 16), (255, 206, 92)), ('HOTEL', 'bebas-neue', (12, 26, 22), (86, 255, 170)), ('RECORDS', 'abril-fatface', (84, 32, 96), (250, 210, 90)), ('BAKERY', 'lobster', (224, 198, 148), (110, 44, 28)), ('TAILOR', 'abril-fatface', (30, 34, 44), (214, 190, 130)), ('HARDWARE', 'bebas-neue', (196, 84, 28), (250, 236, 200)), ('BOOKS', 'limelight', (26, 62, 52), (234, 218, 170)), ('FLOWERS', 'lobster', (196, 190, 168), (150, 40, 72))],
      [('POLICE', 'oswald', (26, 48, 104), (240, 240, 236)), ('HOSPITAL', 'oswald', (232, 232, 224), (176, 30, 30)), ('SOMNA', 'bebas-neue', (236, 238, 234), (18, 132, 140)), ('GARAGE', 'bebas-neue', (232, 176, 32), (26, 24, 24)), ('FUEL', 'bebas-neue', (186, 30, 30), (250, 244, 226)), ('WELCOME TO HARLOW', 'abril-fatface', (30, 70, 50), (240, 234, 208)), ('CITY POLICE  DO NOT CROSS', 'bebas-neue', (44, 74, 128), (222, 226, 230)), ('CINEMA', 'limelight', (20, 16, 40), (255, 90, 150))]]
for k, row in enumerate(SG):
    im = Image.new('RGB', (S, S)); d = ImageDraw.Draw(im); gi = Image.new('L', (S, S)); g = ImageDraw.Draw(gi)
    for j, (t, f, bg, fg) in enumerate(row):
        y0 = j * 128; d.rectangle((0, y0, S, y0 + 127), fill=bg); d.rectangle((8, y0 + 7, S - 9, y0 + 119), outline=tuple(int(a * .6 + b * .4) for a, b in zip(bg, fg)), width=4); light = sum(bg) > 420; g.rectangle((0, y0, S, y0 + 127), fill=150 if light else 46); s = 104
        while d.textbbox((0, 0), t, font=font(f, s))[2] > S - 70: s -= 4
        b = d.textbbox((0, 0), t, font=font(f, s)); p = ((S - b[0] - b[2]) // 2, y0 + 64 - (b[1] + b[3]) // 2); d.text((p[0] + 4, p[1] + 5), t, font=font(f, s), fill=tuple(int(c * .45) for c in bg)); d.text(p, t, font=font(f, s), fill=fg); g.text(p, t, font=font(f, s), fill=120 if light else 255)
    put(26 + k, arr(im) * (1 - .35 * ss(.5, .8, ST1) - .2 * ss(.55, .8, BIG))[..., None], np.asarray(gi, float) / 255 * (1 - .3 * ss(.5, .8, ST1)))
# ---- posters, barricade stripes, awnings: 2 x 2
im = Image.new('RGB', (S, S), (150, 140, 120)); d = ImageDraw.Draw(im); H = S // 2
for i in range(-8, 20): d.polygon([(i * 96, 0), (i * 96 + 48, 0), (i * 96 - 208, 256), (i * 96 - 256, 256)], fill=(198, 92, 30))
d.rectangle((H, 0, S, S), fill=(0, 0, 0))
im2 = Image.new('RGB', (H, 256), (222, 214, 196)); d2 = ImageDraw.Draw(im2); [d2.rectangle((i * 128, 0, i * 128 + 64, 256), fill=(150, 30, 30)) for i in range(4)]; im.paste(im2, (H, 0))
im3 = Image.new('RGB', (H, 256), (222, 214, 196)); d3 = ImageDraw.Draw(im3); [d3.rectangle((i * 128, 0, i * 128 + 64, 256), fill=(34, 110, 62)) for i in range(4)]; im.paste(im3, (H, 256))
d.rectangle((0, 256, H, H), fill=(206, 202, 192)); [d.rectangle((i * 170 - 85, 256, i * 170, H), fill=(170, 34, 30)) for i in range(5)]
for i, (bg, fg, t1, t2) in enumerate([((150, 34, 30), (246, 226, 170), 'NIGHT\nOF THE\nWOLF', 'IN CINEMAS'), ((24, 92, 98), (240, 236, 220), 'SOMNA', 'SLEEP WELL TONIGHT'), ((212, 168, 60), (40, 26, 22), 'MISSING', 'HAVE YOU SEEN HER'), ((222, 216, 200), (150, 30, 28), 'CURFEW', 'STAY INSIDE AFTER 8 PM')]):
    px = i * 256; d.rectangle((px, H, px + 255, S), fill=bg); d.rectangle((px + 12, H + 14, px + 243, S - 14), outline=fg, width=4); d.multiline_text((px + 128, H + 190), t1, font=font('bebas-neue', 78 if '\n' in t1 else 72), fill=fg, anchor='mm', align='center'); d.ellipse((px + 78, H + 300, px + 178, H + 400), fill=fg); d.ellipse((px + 96, H + 320, px + 160, H + 384), fill=bg); d.text((px + 128, S - 60), t2, font=font('oswald', 23), fill=fg, anchor='mm')
gp = np.zeros((S, S)); gp[H:] = .5; put(29, grime(arr(im), .8), gp)
# ---- leaves (the glow sheet is the cut-out mask)
im = Image.new('RGB', (S, S), (46, 50, 26)); d = ImageDraw.Draw(im); gi = Image.new('L', (S, S)); g = ImageDraw.Draw(gi); r = np.random.default_rng(9)
for k in range(2600):
    t, q = r.uniform(0, 6.28), np.sqrt(r.random()) * 440 * (1 + .1 * np.sin(k)); cx, cy = 512 + np.cos(t) * q, 512 + np.sin(t) * q * .94; s = r.uniform(12, 26); an = r.uniform(0, 6.28); v = .5 + .7 * (1 - cy / S) + r.uniform(-.15, .15); c = tuple(int(u * v) for u in ((92, 84, 34) if r.random() < .75 else (128, 76, 30))); P = [(cx + np.cos(an + b) * s * m, cy + np.sin(an + b) * s * m) for b, m in ((0, 1), (.7, .5), (2.4, .5), (3.14, 1), (3.9, .5), (5.6, .5))]; d.polygon(P, fill=c); g.polygon(P, fill=255)
put(30, arr(im), np.asarray(gi, float) / 255)
# ---- raw noise for the shaders: four independent clouds would not fit in RGB, so three
put(31, np.stack([ss(.05, .95, noise(2.6, 91)), ss(.05, .95, noise(1.6, 92)), ss(.05, .95, ST2)], -1))

def sheet(D, mode):
    out = Image.new(mode, (N * 4, N * 8))
    for i in range(32): a = (np.clip(D[i], 0, 1) * 255).astype('uint8'); out.paste(Image.fromarray(a).convert(mode).resize((N, N), Image.BOX), (i % 4 * N, i // 4 * N))
    return out
sheet(T, 'RGB').save(f'{OUT}/world.webp', quality=82, method=6); sheet(G, 'L').convert('RGB').save(f'{OUT}/glow.webp', quality=78, method=6)
