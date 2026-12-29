"""Atlas of what happened in the streets: blood, handprints, painted warnings, notices.
python3 build_marks.py <folder with the fonts> <out.png>      4 x 4 cells of 512 px, RGBA."""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
fonts, out = sys.argv[1], sys.argv[2]
random.seed(9); np.random.seed(9); N = 512
sheet = Image.new("RGBA", (N * 4, N * 4), (0, 0, 0, 0))
def noise(w, h, cell):
    a = Image.fromarray((np.random.rand(max(2, h // cell + 2), max(2, w // cell + 2)) * 255).astype("uint8")).resize((w, h), Image.BICUBIC); return np.asarray(a) / 255.
def fbm(w, h): return sum(noise(w, h, c) * k for c, k in [(96, .5), (40, .27), (16, .15), (6, .08)])
def blood(mask, w, h, thick=1.0):
    """Turns a soft mask into blood: ragged edge, darker where it is thick, a dried rim."""
    m = np.asarray(mask.filter(ImageFilter.GaussianBlur(3))) / 255. * (.62 + .76 * fbm(w, h)); a = np.clip((m - .30) * 9, 0, 1); core = np.clip((m - .36) * 3, 0, 1); rim = np.exp(-((m - .36) / .05) ** 2)
    c = np.zeros((h, w, 4)); k = (.30 - .17 * core * thick) * (1 - .35 * rim); c[..., 0] = k; c[..., 1] = k * .045; c[..., 2] = k * .03; c[..., 3] = a * (.72 + .28 * core); return Image.fromarray((np.sqrt(c * np.array([1, 1, 1, 0]) + c ** 2 * np.array([0, 0, 0, 1])) * 255).astype("uint8"), "RGBA")
def drops(d, cx, cy, n, r0, r1, big, w=N, h=N):
    for _ in range(n):
        a = random.random() * math.tau; r = r0 + (r1 - r0) * random.random() ** 1.7; s = big * (1 - .75 * (r - r0) / (r1 - r0)) * random.random() + 2; x, y = cx + math.cos(a) * r, cy + math.sin(a) * r; l = s * (1 + random.random() * 1.6)
        d.line([(x, y), (x + math.cos(a) * l, y + math.sin(a) * l)], fill=255, width=int(s) + 1); e = (x + math.cos(a) * l, y + math.sin(a) * l); d.ellipse([e[0] - s * .36, e[1] - s * .36, e[0] + s * .36, e[1] + s * .36], fill=255); d.ellipse([x - s / 2, y - s / 2, x + s / 2, y + s / 2], fill=255)
def hand(d, x, y, s, a, smear=0):
    """A palm and five fingers, dragged down when smear > 0."""
    def p(u, v): return (x + (u * math.cos(a) - v * math.sin(a)) * s, y + (u * math.sin(a) + v * math.cos(a)) * s)
    d.ellipse([*map(lambda q: q, (p(0, 0)[0] - .40 * s, p(0, 0)[1] - .42 * s, p(0, 0)[0] + .40 * s, p(0, 0)[1] + .42 * s))], fill=230)
    for u, v, l in [(-.34, -.42, .46), (-.12, -.50, .60), (.10, -.50, .56), (.30, -.42, .42), (-.48, .02, .40)]:
        b = -.75 if u < -.4 else u * .5; e = (u + math.sin(b) * l, v - math.cos(b) * l); d.line([p(u, v), p(*e)], fill=230, width=int(s * .17)); q = p(*e); d.ellipse([q[0] - s * .085, q[1] - s * .085, q[0] + s * .085, q[1] + s * .085], fill=240)
        if smear: d.line([q, (q[0] + random.randint(-6, 6), q[1] + smear * (.7 + random.random() * .6))], fill=150, width=int(s * .13))
def cell(i, im): sheet.paste(im, ((i % 4) * N, (i // 4) * N))
for i in range(2):  # pools
    m = Image.new("L", (N, N)); d = ImageDraw.Draw(m)
    for k in range(9): a = random.random() * math.tau; r = random.random() * 85; s = 60 + random.random() * 65; d.ellipse([256 + math.cos(a) * r - s, 256 + math.sin(a) * r - s * .85, 256 + math.cos(a) * r + s, 256 + math.sin(a) * r + s * .85], fill=235)
    drops(d, 256, 256, 26, 150, 235, 18); cell(i, blood(m, N, N))
for i in range(2):  # splatter
    m = Image.new("L", (N, N)); d = ImageDraw.Draw(m); drops(d, 256, 256, 150, 10, 235, 40); d.ellipse([200, 205, 310, 300], fill=220); cell(2 + i, blood(m, N, N, .7))
m = Image.new("L", (N * 2, N)); d = ImageDraw.Draw(m)  # somebody was dragged
for k in range(26):
    y = 200 + random.gauss(56, 40); x0 = random.randint(0, 260); pts = [(x, y + math.sin(x * .008 + 1) * 26 + random.gauss(0, 2)) for x in range(x0, 620 + random.randint(-120, 340), 24)]; d.line(pts, fill=random.randint(110, 215), width=random.randint(5, 24))
d.ellipse([20, 160, 270, 370], fill=225)
fade = Image.fromarray(np.tile(np.clip(np.linspace(255 * 1.5, 0, N * 2), 0, 255).astype("uint8"), (N, 1))); m = Image.composite(m, Image.new("L", m.size), fade); im = blood(m, N * 2, N); sheet.paste(im, (0, N))
m = Image.new("L", (N * 2, N)); d = ImageDraw.Draw(m)  # bare feet
for k in range(9): x = 60 + k * 112; y = 215 if k % 2 else 305; s = max(70, 235 - k * 19); d.ellipse([x - 34, y - 17, x + 8, y + 17], fill=s); d.ellipse([x + 2, y - 22, x + 52, y + 22], fill=s); [d.ellipse([x + 54 + (6 if t < 3 else 0), y - 24 + t * 10, x + 67 + (6 if t < 3 else 0), y - 14 + t * 10], fill=s) for t in range(5)]
sheet.paste(blood(m, N * 2, N, .5), (N * 2, N))
m = Image.new("L", (N, N)); d = ImageDraw.Draw(m); drops(d, 256, 170, 130, 8, 160, 36)  # on a wall, running down
for k in range(24): x = 256 + random.gauss(0, 66); y = 150 + random.random() * 60; d.line([(x, y), (x + random.randint(-3, 3), y + 60 + random.random() ** 2 * 250)], fill=225, width=random.randint(3, 9))
cell(8, blood(m, N, N, .7))
m = Image.new("L", (N, N)); d = ImageDraw.Draw(m)
for x, y, s, a, q in [(120, 150, 78, -.3, 0), (260, 215, 80, .15, 190), (385, 140, 76, .35, 150), (190, 380, 70, -.1, 90)]: hand(d, x, y, s, a, q)
cell(9, blood(m, N, N, .4))
def spray(text, size, col, extra=None):
    """Aerosol lettering with soft edges and runs."""
    m = Image.new("L", (N, N)); d = ImageDraw.Draw(m); f = ImageFont.truetype(fonts + "/Oswald.ttf", size); y = 256 - len(text) * size * .60
    for t in text:
        x = 256 - d.textlength(t, font=f) / 2
        for ch in t:
            g = Image.new("L", (N, N)); ImageDraw.Draw(g).text((x, y + random.randint(-8, 8)), ch, font=f, fill=255); g = g.rotate(random.uniform(-5, 5), center=(x, y + size * .6), resample=Image.BICUBIC); m.paste(255, (0, 0), g); w = d.textlength(ch, font=f)
            if ch != " " and random.random() < .55: q = x + w * random.random(); d.line([(q, y + size * 1.1), (q, y + size * 1.25 + random.random() * 90)], fill=200, width=random.randint(3, 6))
            x += w
        y += size * 1.18
    if extra: extra(d)
    soft = np.asarray(m.filter(ImageFilter.GaussianBlur(9))) / 255.; hard = np.asarray(m.filter(ImageFilter.GaussianBlur(1.6))) / 255.; a = np.clip(hard * (.72 + .5 * fbm(N, N)) + soft * (np.random.rand(N, N) < .20) * .6, 0, 1); c = np.zeros((N, N, 4)); c[..., :3] = col; c[..., 3] = a * .92; return Image.fromarray((c * 255).astype("uint8"), "RGBA")
cell(10, spray(["ВОНИ", "НЕ СПЛЯТЬ"], 100, (.78, .76, .70)))
def ring(d):
    for k in range(3): d.arc([70 + k, 60 + k, 442 - k, 432 - k], 20, 372, fill=235, width=26)
cell(11, spray(["9"], 250, (.70, .12, .06), ring))
def paper(w, h, base):
    n = fbm(w, h); a = np.ones((h, w, 4)); a[..., :3] = np.array(base) * (.80 + .3 * n)[..., None]; e = np.minimum.reduce([np.tile(np.arange(w), (h, 1)), np.tile(np.arange(w)[::-1], (h, 1)), np.tile(np.arange(h)[:, None], (1, w)), np.tile(np.arange(h)[::-1][:, None], (1, w))]); a[..., 3] = e > 4 + 14 * np.clip(noise(w, h, 14) - .6, 0, 1); a[..., :3] *= (1 - .30 * np.clip((noise(w, h, 120) - .55) * 4, 0, 1))[..., None]; return Image.fromarray((np.clip(a, 0, 1) * 255).astype("uint8"), "RGBA")
def put(i, im): c = Image.new("RGBA", (N, N), (0, 0, 0, 0)); c.paste(im, ((N - im.width) // 2, (N - im.height) // 2)); cell(i, c)
def lines(d, x0, x1, y, n, step, col):
    for k in range(n): d.rectangle([x0, y + k * step, x1 - int(random.random() * .5 * (x1 - x0)) * (k == n - 1), y + k * step + 4], fill=col)
F = lambda s, b="PTS75F": ImageFont.truetype("%s/%s.ttf" % (fonts, b), s)
im = paper(360, 500, (.78, .60, .16)); d = ImageDraw.Draw(im); d.rectangle([14, 14, 346, 486], outline=(20, 18, 14, 255), width=7)
d.text((180, 62), "КАРАНТИН", font=F(56), fill=(20, 18, 14, 255), anchor="mm"); d.text((180, 116), "ЗОНА 9", font=F(48), fill=(20, 18, 14, 255), anchor="mm")
for k in range(3): a = -math.pi / 2 + k * math.tau / 3; x, y = 180 + math.cos(a) * 44, 252 + math.sin(a) * 44; d.ellipse([x - 48, y - 48, x + 48, y + 48], outline=(20, 18, 14, 255), width=15)
d.ellipse([162, 234, 198, 270], fill=(20, 18, 14, 255)); lines(d, 46, 314, 372, 5, 17, (40, 34, 20, 255)); put(12, im)
im = paper(360, 500, (.74, .72, .66)); d = ImageDraw.Draw(im); d.text((180, 52), "ЗНИК ЧОЛОВІК", font=F(46), fill=(120, 18, 12, 255), anchor="mm"); d.rectangle([80, 92, 280, 330], fill=(92, 92, 90, 255)); d.ellipse([140, 130, 220, 232], fill=(36, 36, 38, 255)); d.pieslice([92, 236, 268, 440], 180, 360, fill=(36, 36, 38, 255)); d.rectangle([80, 330, 280, 442], fill=(0, 0, 0, 0)); im2 = paper(360, 500, (.74, .72, .66)); im.paste(im2.crop((80, 331, 280, 442)), (80, 331)); d = ImageDraw.Draw(im); lines(d, 46, 314, 356, 4, 20, (60, 58, 54, 255))
for k in range(9): d.line([(30 + k * 34, 446), (30 + k * 34, 498)], fill=(120, 116, 104, 255), width=2)
put(13, im)
def cross(d): d.line([(70, 60), (440, 450)], fill=240, width=44); d.line([(445, 70), (75, 440)], fill=240, width=40)
cell(14, spray([], 10, (.68, .10, .05), cross))
c = Image.new("RGBA", (N, N), (0, 0, 0, 0))  # sheets of paper on the ground
for k in range(7):
    q = paper(104, 146, (.74, .73, .69)); d = ImageDraw.Draw(q); lines(d, 14, 90, 18, 9, 12, (90, 88, 84, 255)); q = q.rotate(random.random() * 360, expand=True, resample=Image.BICUBIC); c.alpha_composite(q, (random.randint(4, N - q.width - 4), random.randint(4, N - q.height - 4)))
cell(15, c)
a = np.asarray(sheet).astype(float); rgb = a[..., :3]; al = a[..., 3:] / 255  # colour bleeds outwards so that mipmaps keep clean edges
acc = Image.fromarray((rgb * al).astype("uint8")); w = Image.fromarray((al[..., 0] * 255).astype("uint8")); f = np.asarray(acc.filter(ImageFilter.GaussianBlur(14))).astype(float) / (np.asarray(w.filter(ImageFilter.GaussianBlur(14))).astype(float)[..., None] / 255 + 1e-3)
o = np.where(al > .05, rgb, np.clip(f, 0, 255)); Image.fromarray(np.dstack([o, a[..., 3]]).astype("uint8"), "RGBA").save(out, optimize=True)
