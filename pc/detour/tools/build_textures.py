"""Synthesises every texture of the PC version. usage: python build_textures.py <fonts dir> <out dir>
Surfaces come in pairs: <name>_c = colour + height in alpha, <name>_n = normal XY, roughness, occlusion."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
FONTS, OUT = sys.argv[1:3]
S = 1024
v, u = np.mgrid[0:S, 0:S] / S

def lerp(a, b, t): return a + (b - a) * t
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(seed, p, U=None, V=None):
    U, V = (u, v) if U is None else (U, V); t = np.random.default_rng(seed).random((p, p)); x, y = U * p, V * p; i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j
    a, b = a * a * a * (a * (a * 6 - 15) + 10), b * b * b * (b * (b * 6 - 15) + 10); q = lambda X, Y: t[Y % p, X % p]
    return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b)
def fbm(seed, base, octaves, U=None, V=None):
    s = w = 0; a = 1
    for o in range(octaves): s = s + noise(seed + o * 17, base << o, U, V) * a; w += a; a *= .5
    return s / w
def blur(h, r):
    k = np.exp(-(np.fft.fftfreq(S)[:, None]**2 + np.fft.rfftfreq(S)[None]**2) * 2 * (np.pi * r)**2); return np.fft.irfft2(np.fft.rfft2(h) * k, (S, S))
def save(name, col, h, rough, strength):
    """col: three channels 0..1 in sRGB; h: height 0..1; strength: slope of the normals."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength; l = 1 / np.sqrt(dx * dx + dy * dy + 1)
    ao = np.clip(1 - (blur(h, 5) - h) * 1.8 - (blur(h, 16) - h) * .9, 0, 1); hn = (h - h.min()) / (h.max() - h.min())
    im = lambda a: Image.fromarray((np.clip(np.stack(np.broadcast_arrays(*a), -1), 0, 1) * 255 + .5).astype(np.uint8))
    im([*col, hn]).save(f'{OUT}/{name}_c.png', optimize=True); im([-dx * l * .5 + .5, dy * l * .5 + .5, rough, ao]).save(f'{OUT}/{name}_n.png', optimize=True); print(name)
def cells(cols, rows, shift=0., seed=1):
    y = v * rows; j = np.floor(y).astype(int); x = u * cols + (j % 2) * shift; i = np.floor(x).astype(int) % cols; r = np.random.default_rng(seed).random((rows, cols, 4)); return x - np.floor(x), y - j, r[j % rows, i]
def cracks(seed, base, width, U=None, V=None):
    a = fbm(seed, base, 6, U, V); return 1 - smooth(0, width, np.abs(a - .5))

wx, wy = u + (fbm(1, 8, 4) - .5) * .012, v + (fbm(2, 8, 4) - .5) * .012
def warped(cols, rows, shift, seed):
    y = wy * rows; j = np.floor(y).astype(int); x = wx * cols + (j % 2) * shift; i = np.floor(x).astype(int); r = np.random.default_rng(seed).random((rows, cols, 4)); return x - np.floor(x), y - j, r[j % rows, i % cols]

# brick: 8 x 24 courses, chipped edges, sooty and pale ones, lime runs
fx, fy, t = warped(8, 24, .5, 5); big, fine = fbm(3, 6, 6), fbm(9, 64, 4); chip = (fbm(12, 32, 4) - .5)
e = np.minimum(np.minimum(fx, 1 - fx) * 3, np.minimum(fy, 1 - fy)) + chip * .10; m = smooth(.045, .11, e); round_ = smooth(.04, .3, e)
tone = .60 + t[..., 0] * .34 - (t[..., 1] > .88) * .22 + (t[..., 1] < .06) * .16; b = tone + (fine - .5) * .5 - (big - .5) * .4; pit = smooth(.66, .75, fbm(14, 96, 3)) * m
mo = .60 + (fine - .5) * .45 - (big - .5) * .2; h = m * (.55 + t[..., 2] * .2 + round_ * .12) + fine * .16 - pit * .16 + (1 - m) * .1; salt = smooth(.58, .75, fbm(19, 5, 6)) * .22
save('brick', [lerp(mo, b, m) + salt, lerp(mo * .97, b * lerp(.70, .86, t[..., 0]), m) + salt, lerp(mo * .92, b * lerp(.60, .80, t[..., 0]), m) + salt], h, lerp(.95, .82, m) - pit * .05, 5.0)
# plaster: trowel marks, hairline cracks, patches where it fell off
n, k = fbm(21, 4, 7), fbm(33, 64, 4); cr = cracks(44, 5, .006) * smooth(.42, .6, n); peel = smooth(.655, .668, n + (k - .5) * .05); edge = smooth(.60, .655, n) * (1 - peel); fx, fy, t = warped(8, 24, .5, 6); jm = smooth(.05, .12, np.minimum(np.minimum(fx, 1 - fx) * 3, np.minimum(fy, 1 - fy)))
b = .88 + (k - .5) * .16 - (fbm(23, 9, 6) - .5) * .30 - edge * .10; pb = .40 + jm * .12 + (k - .5) * .3; trowel = noise(26, 24, u + v * .4, v * .3) * .05
save('plaster', [lerp(b, pb * 1.15, peel) - cr * .32, lerp(b * .985, pb * .86, peel) - cr * .32, lerp(b * .955, pb * .72, peel) - cr * .32], (1 - peel) * .75 + peel * jm * .28 + k * .10 + trowel - cr * .25, lerp(.86, .95, peel), 4.6)
# concrete: panels, form ties, rust streaks, air holes
n, k = fbm(61, 4, 7), fbm(63, 96, 3); px, py = (u * 2) % 1, (v * 2) % 1; j = smooth(.003, .010, np.minimum(np.minimum(px, 1 - px), np.minimum(py, 1 - py))); hole = 1 - smooth(.012, .016, np.hypot(np.abs(px - .5) - .3, np.abs(py - .5) - .32)); pit = smooth(.70, .76, fbm(66, 80, 2)); cr = cracks(68, 4, .004) * smooth(.5, .62, n)
run = smooth(.5, .8, noise(71, 48, u, v * .06)) * np.clip(1 - np.abs(py - .7) * 2.2, 0, 1); board = noise(73, 16, u * 0, v) * .06; b = (.74 + (n - .5) * .5 + (k - .5) * .14 + board) * lerp(.5, 1, j) - pit * .16 - hole * .4 - cr * .3
save('concrete', [b + run * .03, b - run * .05, b * .98 - run * .11], j * .6 - pit * .16 + k * .10 + board - hole * .4 - cr * .2, .84 + (k - .5) * .1, 4.4)
# asphalt: aggregate stones, tar, cracks, patches
g1, g2 = fbm(83, 160, 2), noise(85, 256); n = fbm(81, 5, 7); st = smooth(.52, .70, g1 * .6 + g2 * .4); cr = cracks(88, 4, .0045) * smooth(.45, .56, n); patch = smooth(.60, .607, fbm(90, 3, 4)); b = .36 + st * .30 + (g2 - .5) * .22 + (n - .5) * .22 - cr * .26 - patch * .09
save('asphalt', [b, b * .995, b * 1.02], st * .55 + g2 * .2 - cr * .7 + patch * .12 + n * .3, .92 - st * .10 - patch * .06, 3.6)
# paving slabs: worn corners, gum, grit in the joints
fx, fy, t = warped(6, 6, 0, 8); ch = fbm(101, 24, 5); e = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) + (ch - .5) * .035; m = smooth(.008, .026, e); sl = smooth(.0, .09, e); k = fbm(103, 96, 3); gum = smooth(.80, .83, noise(107, 40)) * m; cr = cracks(109, 6, .005) * (t[..., 1] > .72) * m
b = (.56 + t[..., 0] * .17 + (k - .5) * .34 + (fbm(111, 5, 6) - .5) * .34) * lerp(.42, 1, m) - gum * .16 - cr * .3; tilt = (fx - .5) * (t[..., 2] - .5) * .25 + (fy - .5) * (t[..., 3] - .5) * .25
save('paving', [b, b * .985, b * .95], m * (.5 + t[..., 0] * .12 + sl * .10) + k * .10 + tilt * m - cr * .2 + gum * .04, .86 - gum * .2, 4.8)
# four independent noise channels for the shaders
def small(seed, base, o): return np.clip((fbm(seed, base, o) - .5) * 1.75 + .5, 0, 1)[::2, ::2]
Image.fromarray((np.stack([small(201, 4, 7), small(202, 4, 7), small(203, 8, 6), small(204, 32, 4)], -1) * 255).astype(np.uint8)).save(f'{OUT}/noise.png', optimize=True)
# headlight cookie: two low beams with a cut-off and a kick to the right
n = 512; y, x = np.mgrid[0:n, 0:n] / n * 2 - 1; y = -y; s = 0
for o in (-.13, .13): s = s + np.exp(-(((x - o) / .62)**2 + ((y + .1) / .34)**2) * 1.6) * .62 + np.exp(-((x - o)**2 + (y + .05)**2) * 26) * .55
kick = np.clip(x, 0, 1) * .12; s *= lerp(.14, 1, 1 - smooth(-.02 + kick, .16 + kick, y)) * (.92 + .08 * np.sin(x * 40)) * (1 - smooth(.82, 1, np.hypot(x, y))); s = np.clip(s, 0, 1)
Image.fromarray((np.stack([s, s * .97, s * .90], -1) * 255).astype(np.uint8)).save(f'{OUT}/beam.png', optimize=True)
# blood decals: four splats in one image
def splat(seed):
    g = np.random.default_rng(seed); q = 512; y, x = np.mgrid[0:q, 0:q] / q * 2 - 1; a = np.arctan2(y, x); r = np.hypot(x, y); f = np.zeros((q, q)); R = .32 + .1 * sum(np.sin(a * k + g.random() * 6.3) / k for k in range(2, 9)); f = np.maximum(f, smooth(.03, -.02, r - R))
    for _ in range(90): w = g.random() * 6.283; d = .3 + g.random()**1.4 * .62; s = .004 + g.random()**3 * .045; c, si = np.cos(w), np.sin(w); X = (x - c * d) * c + (y - si * d) * si; Y = -(x - c * d) * si + (y - si * d) * c; f = np.maximum(f, smooth(1.1, .8, np.hypot(X / (s * (1 + d * 1.6)), Y / s)))
    return f
at = np.block([[splat(1), splat(2)], [splat(3), splat(4)]]); nn = small(202, 4, 7).repeat(2, 0).repeat(2, 1)
Image.fromarray((np.stack([.20 + .10 * nn, .008 + 0 * nn, .006 + 0 * nn, at * (.80 + .2 * nn)], -1) * 255).clip(0, 255).astype(np.uint8)).save(f'{OUT}/blood.png', optimize=True)
# shop signs: 2 x 8 atlas, neon tubes, boxes and painted boards
NAMES = ["АПТЕКА", "ПРОДУКТИ", "КАВА", "БАР", "ГОТЕЛЬ", "РЕМОНТ ВЗУТТЯ", "ХІМЧИСТКА", "КНИГИ", "ПІЦА 24", "ЛОМБАРД", "КВІТИ", "ПЕРУКАРНЯ", "ПЕКАРНЯ", "ТЮТЮН", "КІНО", "СТОМАТОЛОГ"]
PAL = [("#07180f", "#54ffa0"), ("#3a0d08", "#ffd9a0"), ("#1c120a", "#ffb35c"), ("#120310", "#ff4f9a"), ("#0a1030", "#7db8ff"), ("#2a2412", "#ffe9b0"), ("#08202a", "#8af0ff"), ("#20140a", "#ffcf8a")]
at = Image.new('RGB', (2048, 2048))
for i, s in enumerate(NAMES):
    bg, fg = PAL[i % 8]; im = Image.new('RGB', (1024, 256), bg); d = ImageDraw.Draw(im); size = 150; font = ImageFont.truetype(f'{FONTS}/Oswald.ttf', size)
    while d.textlength(s, font) > 880: size -= 4; font = ImageFont.truetype(f'{FONTS}/Oswald.ttf', size)
    glow = Image.new('RGB', im.size); q = ImageDraw.Draw(glow); q.text((512, 128), s, fg, font, anchor='mm'); q.rounded_rectangle((22, 22, 1002, 234), 14, outline=fg, width=7); a = np.asarray(im, float); G = np.asarray(glow, float); H = np.asarray(glow.filter(ImageFilter.GaussianBlur(16)), float); w = np.asarray(glow.filter(ImageFilter.GaussianBlur(2)), float); a = a + H * .8; a = np.where(G.max(-1, keepdims=True) > 90, w * .75 + 255 * .25 * (G / 255), a)
    at.paste(Image.fromarray(a.clip(0, 255).astype(np.uint8)), (i % 2 * 1024, i // 2 * 256))
at.save(f'{OUT}/signs.png', optimize=True)
