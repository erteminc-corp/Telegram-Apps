"""What is inside the cars: dashboard with dials, wheel, seats, doors, belts, levers, clutter; and the
gloved hands on the wheel. Used by build_jeep.py and build_cars.py, whose helpers it borrows (`use`).
Blender axes: x to the driver's side, -y forward, z up."""
import math
import numpy as np, bpy, bmesh
from mathutils import Vector, Matrix
EXTRA = ['dash', 'leather', 'liner', 'dial', 'needle', 'carpet', 'mirror']
PARTS = ('cabin', 'needle', 'wiper', 'hand')
G = {}
def use(g): G.update(g); globals().update({k: g[k] for k in ('add', 'rot', 'box', 'cyl', 'lathe', 'tube', 'quad')})
def at(part): G['set_cur'](part)

def prism(prof, x0, x1, mat, bevel=.006, seg=2, mirror=False):
    """A closed outline (y, z) pulled along x."""
    bm = bmesh.new(); a = [bm.verts.new((x0, y, z)) for y, z in prof]; b = [bm.verts.new((x1, y, z)) for y, z in prof]; n = len(prof)
    for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(a); bm.faces.new(b); return add(bm, mat, bevel, seg, 25, mirror=mirror)
def sheet(rows, mat, thick=.008, mirror=False):
    """A grid of points made solid."""
    bm = bmesh.new(); V = [[bm.verts.new(p) for p in r] for r in rows]
    for a, b in zip(V, V[1:]):
        for i in range(len(a) - 1): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    ob = add(bm, mat, mirror=mirror); md = ob.modifiers.new('s', 'SOLIDIFY'); md.thickness = thick; md.offset = 0; return ob
def text(s, size, mat, m, depth=0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.resolution_u = 2; c.extrude = depth
    o = bpy.data.objects.new('t', c); me = o.to_mesh(); bm = bmesh.new(); bm.from_mesh(me); o.to_mesh_clear()
    for f in bm.faces:
        if f.normal.z < 0: f.normal_flip()
    me2 = bpy.data.meshes.new('t'); bm.transform(m); bm.to_mesh(me2); bm.free()
    for k in G['mats']: me2.materials.append(k)
    for p in me2.polygons: p.material_index = G['M'].index(mat); p.use_smooth = False
    ob = bpy.data.objects.new('o', me2); bpy.context.collection.objects.link(ob); G['groups'][G['get_cur']()].append(ob); return ob
def frame(c, tilt):
    """Matrix of a face that looks back at the driver: x = the driver's right, y = up, z = out of it."""
    up = Vector((0, -math.sin(tilt), math.cos(tilt))); r = Vector((-1, 0, 0)); n = r.cross(up)
    return Matrix.Translation(c) @ Matrix((r, up, n)).transposed().to_4x4()
def bar(m, a, w, l, mat, r):
    """A tick at angle a (clockwise from up)."""
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in ((-w / 2, r - l, 0), (w / 2, r - l, 0), (w / 2, r, 0), (-w / 2, r, 0))]; bm.faces.new(vs); add(bm, mat, at=m @ Matrix.Translation((0, 0, .003)) @ Matrix.Rotation(-a, 4, 'Z'), smooth=False)
DIALS = []
def dial(c, r, tilt, top, step, a0, a1, kind, label, red=None):
    m = frame(c, tilt); z = Matrix.Translation
    q = Vector(m.col[2][:3]); lathe([(0, 0), (r, 0), (r, .004), (r * 1.06, .010), (r * 1.10, .006), (r * 1.10, -.02)], c, q, 'dark', 32)
    lathe([(r * 1.0, .008), (r * 1.05, .013), (r * 1.10, .008)], c, q, 'chrome', 32)
    n = int(round(top / step)); sub = 2 if r > .03 else 1
    for i in range(n * sub + 1):
        k = i / (n * sub); a = a0 + (a1 - a0) * k; big = i % sub == 0; hot = red is not None and k * top >= red - 1e-6
        bar(m, a, r * (.045 if big else .028), r * (.20 if big else .12), 'needle' if hot else 'dial', r * .94)
        if big and r > .03 and (n < 9 or (i // sub) % 2 == 0): text(str(int(round(k * top))), r * .24, 'dial', m @ z((r * .60 * math.sin(a), r * .60 * math.cos(a), .003)))
    if r > .03: text(label, r * .17, 'dial', m @ z((0, -r * .42, .003)))
    else:
        text(label, r * .5, 'dial', m @ z((0, -r * .55, .003)))
    lathe([(0, .016), (r * .10, .015), (r * .12, .006)], c, q, 'dark', 12)
    DIALS.append(dict(at=[round(v, 4) for v in (c[0], c[2], -c[1])], tilt=tilt, r=r, a0=a0, a1=a1, kind=kind, top=top))
def needle(): at('needle'); bm = bmesh.new(); vs = [bm.verts.new(p) for p in ((-.022, -.010, -.18), (.022, -.010, -.18), (.009, -.010, .86), (-.009, -.010, .86))]; bm.faces.new(vs[::-1]); add(bm, 'needle', smooth=False); at('cabin')

def seat(x, y, z, mat, back=.60, lean=-.20, w=.48, belt=1, head=True):
    """z: top of the cushion."""
    box((x, y, z - .075), (w * .78, .47, .13), mat, .045, seg=4)
    for s in (-1, 1): box((x + s * w * .43, y - .01, z - .055), (w * .20, .46, .13), mat, .045, (0, 0, 0), seg=4)
    box((x, y - .235, z - .07), (w * .92, .10, .12), mat, .045, seg=4)
    c = lambda h, o: (x, y + .235 - math.sin(lean) * h + o, z + math.cos(lean) * h)
    box(c(back / 2, 0), (w * .70, .10, back), mat, .04, (lean, 0, 0), seg=4)
    for s in (-1, 1): p = c(back * .46, -.03); box((x + s * w * .41, p[1], p[2]), (w * .19, .14, back * .86), mat, .05, (lean, 0, 0), seg=4)
    for i in range(4): p = c(back * (.18 + .18 * i), -.052); box(p, (w * .52, .012, .010), 'dark', .003, (lean, 0, 0))
    for i in range(3): box((x, y - .13 + i * .13, z - .008), (w * .56, .009, .010), 'dark', .003)
    p = c(back / 2, .058); box(p, (w * .84, .02, back * .92), 'trim', .008, (lean, 0, 0)); p = c(back * .30, .074); box(p, (w * .6, .012, back * .34), 'leather', .006, (lean, 0, 0))
    if head:
        p = c(back + .12, -.012); box(p, (.26, .095, .17), mat, .04, (lean, 0, 0), seg=4)
        for s in (-1, 1): a, b = c(back - .03, 0), c(back + .06, -.005); cyl((x + s * .055, a[1], a[2]), (x + s * .055, b[1], b[2]), .006, 'chrome', 8)
    box((x, y, z - .165), (w * .86, .44, .035), 'trim', .008)
    for s in (-1, 1): box((x + s * w * .36, y, z - .20), (.03, .50, .05), 'steel', .005)
    if belt:
        s = belt * (1 if x > 0 else -1); a, b = c(back * .92, -.07), c(.02, -.08); X = x + s * .20
        sheet([[(X - .022, a[1] - .01, a[2]), (X + .022, a[1] - .01, a[2])], [(x - s * .02 - .022, c(back * .45, -.085)[1], c(back * .45, 0)[2]), (x - s * .02 + .022, c(back * .45, -.085)[1], c(back * .45, 0)[2])], [(x - s * .21 - .022, b[1], b[2] + .03), (x - s * .21 + .022, b[1], b[2] + .03)]], 'canvas', .003)
        box((x - s * .215, b[1] + .01, b[2] + .01), (.03, .035, .07), 'red', .006)

def glove():
    """A gloved fist round the rim: the rim runs along y through the origin, x points away from the hub, z to the driver."""
    at('hand'); K = 'leather'
    for i, (t, r) in enumerate(((-.034, .0088), (-.011, .0096), (.012, .0096), (.034, .0088))):
        tube([(.046, t, .020), (.040, t, -.014), (.018, t, -.0300), (-.010, t, -.0285), (-.024, t, -.010), (-.022, t, .006)], r, K, 8, rnd=.012); box((.045, t, -.004), (.013, .016, .024), 'dark', .005)
    box((.046, 0, .026), (.032, .090, .050), K, .014, (0, .25, 0), seg=3); box((.063, 0, .026), (.008, .066, .036), 'dark', .004, (0, .25, 0))
    tube([(.040, .020, .046), (.020, .042, .034), (-.002, .052, .020), (-.016, .046, .012)], .0105, K, 8, rnd=.015)
    lathe([(.030, 0), (.033, .012), (.033, .030), (.040, .050), (.047, .085), (.050, .120), (.046, .120)], (.052, -.004, .040), (.28, -.10, .95), K, 14); lathe([(.0345, 0), (.0365, .004), (.0365, .016), (.0345, .020)], (.0605, -.007, .068), (.28, -.10, .95), 'dark', 14); at('cabin')

def rim(R, r, mat='leather', spokes=3, hub=.06, horn='chrome', thin=False):
    at('steer'); tube([(R * math.cos(a), R * math.sin(a), 0) for a in np.linspace(0, 2 * math.pi, 40, endpoint=False)], r, mat, 10, closed=True, rnd=.004)
    for a in ((0, math.pi, math.pi / 2) if spokes == 3 else (.35, math.pi - .35) if spokes == 2 else (math.pi / 4, 3 * math.pi / 4, -math.pi / 4, -3 * math.pi / 4)):
        for d in ((-.012, .012) if thin else (0,)):
            c, s = math.cos(a), math.sin(a); m = lambda q, z: (q * c - d * s, q * s + d * c, z); tube([m(hub * .5, -.022), m(R * .55, -.020), m(R * .98, 0)], .006 if thin else .010, 'chrome' if thin else 'dark', 8, rnd=.03)
            if not thin: box(m(R * .62, -.013), (R * .62, .034, .010), 'dark', .004, (0, -.10, a))
    lathe([(0, .012), (hub * .7, .010), (hub * .95, .002), (hub, -.012), (hub * .9, -.05), (0, -.05)], (0, 0, 0), (0, 0, 1), 'dark', 28); lathe([(hub * .60, .012), (hub * .64, .016), (hub * .68, .012)], (0, 0, 0), (0, 0, 1), horn, 28)
    lathe([(0, .016), (hub * .30, .014), (hub * .36, .010)], (0, 0, 0), (0, 0, 1), horn, 6)
    for k in range(12): a = .5 + k * .16; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * r * 2.15, v.co.y * .004, v.co.z * r * 2.15))) for v in bm.verts]; add(bm, 'canvas', .002, 1, at=Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((R, 0, 0))) if k % 3 == 0 else bm.free()
    at('cabin')

def lever(base, top, knob, r=.008, mat='chrome', boot=True):
    tube([base, ((base[0] * .4 + top[0] * .6), base[1] * .35 + top[1] * .65, base[2] * .5 + top[2] * .5), top], r, mat, 10, rnd=.08); lathe([(0, -.028), (.014, -.026), (.022, -.008), (.024, .008), (.017, .022), (0, .027)], top, (0, .1, 1), knob, 16)
    if boot: lathe([(.058, -.01), (.055, .004), (.045, .012), (.047, .022), (.034, .032), (.036, .042), (.022, .054), (.010, .058)], base, Vector(top) - Vector(base), 'leather', 18)

def pedals(x, y, z, n=3):
    for i in range(n):
        px = x + (.13, 0, -.13)[i]; h, w = ((.085, .065), (.075, .085), (.17, .05))[i]; box((px, y, z + .11), (w, .014, h), 'steel', .004, (-.55, 0, 0))
        for k in range(4): box((px, y + .009, z + .11 - h * .35 + k * h * .22), (w * .85, .008, .008), 'dark', .002, (-.55, 0, 0))
        tube([(px, y - .01, z + .11), (px, y - .06, z + .22), (px, y - .03, z + .36)], .008, 'dark', 6)

def door(P, y0, y1, xf, crank=True, crest='leather'):
    """Card on the inside of a door; xf(z) is the half width of the shell."""
    fl, be = P['floor'], P['belt']; xa, xb = xf(fl) - .035, xf(be) - .03; L = y1 - y0; ym = (y0 + y1) / 2; X = lambda z: xa + (xb - xa) * (z - fl) / (be - fl)
    sheet([[(X(z), y, z) for y in np.linspace(y0, y1, 3)] for z in (fl, fl + (be - fl) * .5, be + .012)], 'dash', .02, True)
    h = be - fl; box((X(be) - .012, ym, be + .004), (.055, L * .98, .035), 'dash', .012, mirror=True); z = fl + h * .62; box((X(z) - .012, ym, z), (.018, L * .90, h * .34), crest, .008, mirror=True, seg=3)
    box((X(z) - .045, ym + L * .06, fl + h * .56), (.075, L * .42, .05), crest, .02, mirror=True, seg=3)
    box((X(z) - .028, y0 + L * .22, fl + h * .82), (.012, .10, .035), 'dark', .004, mirror=True); box((X(z) - .038, y0 + L * .22, fl + h * .82), (.014, .075, .014), 'chrome', .005, (0, 0, .12), True)
    box((X(fl + .1) - .03, ym, fl + h * .18), (.05, L * .72, h * .26), 'dash', .012, mirror=True); box((X(fl + .1) - .032, ym, fl + h * .315), (.036, L * .66, .006), 'dark', .002, mirror=True)
    lathe([(0, .012), (.055, .012), (.062, .004), (.066, 0)], (X(fl + h * .3) - .03, y0 + .10, fl + h * .47), (-1, 0, 0), 'dark', 22, True)
    if crank: c = (X(z) - .03, ym - L * .16, fl + h * .66); lathe([(0, .016), (.018, .014), (.02, 0)], c, (-1, 0, 0), 'chrome', 14, True); tube([(c[0] - .012, c[1], c[2]), (c[0] - .022, c[1] + .06, c[2] - .05), (c[0] - .05, c[1] + .066, c[2] - .055)], .006, 'chrome', 8, True, rnd=.015); lathe([(0, .02), (.010, .018), (.011, 0)], (c[0] - .045, c[1] + .066, c[2] - .055), (-1, 0, 0), 'dark', 10, True)
    lathe([(0, .045), (.006, .043), (.005, 0)], (X(be) - .012, y1 - .06, be + .02), (0, 0, 1), 'chrome', 8, True)

def cabin(kind):
    """Fills the cabin of 'jeep' or 'saloon'; returns what the game has to know."""
    J = kind == 'jeep'; DIALS.clear(); at('cabin')
    P = dict(floor=.70, belt=1.13, roof=1.745, xb=.80, xt=.700, xl=.80, cowl=-.755, top=-.44, xd=.38, wy=-.36, wz=1.175, seat=.965, sy=.02, rear=2.02, bp=.29) if J else dict(floor=.33, belt=.87, roof=1.342, xb=.705, xt=.565, xl=.74, cowl=-.735, top=-.26, xd=.33, wy=-.375, wz=.885, seat=.52, sy=.06, rear=1.38, bp=.275)
    fl, be, zr, xd = P['floor'], P['belt'], P['roof'], P['xd']; S = 'fabric' if J else 'leather'; cw = P['cowl']
    xf = lambda z: P['xl'] + (P['xb'] - P['xl']) * max(0, min(1, (z - fl) / (be - fl))) if z < be else P['xb'] + (P['xt'] - P['xb']) * (z - be) / (zr - be)
    # shell: floor, tunnel, bulkhead, lining
    box((0, (P['rear'] - .9) / 2 + .0, fl - .012), (2 * xf(fl) - .02, P['rear'] + .9, .03), 'carpet', .005); prism([(-.90, fl), (-.90, fl + .15), (-.4, fl + .13), (.7, fl + .11), (.8, fl)], -.11, .11, 'carpet', .03, 3)
    sheet([[(x, -.99, fl) for x in (-xf(fl), 0, xf(fl))], [(x, -1.0, fl + .16) for x in (-xf(fl), 0, xf(fl))], [(x, cw - .06, be - .02) for x in (-xf(be), 0, xf(be))]], 'carpet', .02)
    sheet([[(P['xt'] * u, P['top'] + .03 + (P['rear'] - .06 - P['top']) * v * (1 if J else .66), zr - .012 + .012 * (1 - u * u)) for u in np.linspace(-1, 1, 7)] for v in np.linspace(0, 1, 7)], 'liner', .010)
    for v in (.25, .5, .75): y = P['top'] + (P['rear'] - P['top']) * v * (1 if J else .66); box((0, y, zr - .016), (P['xt'] * 1.96, .012, .008), 'dash', .002)
    # dashboard
    zd = be + (.045 if J else .035); yf = -.53 if J else -.54; W = xf(be) - .015
    prism([(cw - .03, be - .01), (cw + .02, zd), (yf - .05, zd + .012), (yf, zd - .012), (yf - .005, zd - .06), (yf - .035, zd - .085), (yf - .02, zd - .20), (yf - .07, zd - .29), (cw - .05, zd - .31)], -W, W, 'dash', .010, 3)
    box((0, yf - .012, zd - .068), (2 * W - .01, .022, .012), 'chrome' if not J else 'trim', .003)
    # hood over the dials
    bw = .205; dc = yf + .012; dz = zd + (.030 if J else .012); th = .20
    prism([(yf - .16, zd - .01), (yf - .10, zd + .085), (yf + .015, zd + .100), (yf + .030, zd + .092), (yf - .012, zd + .080), (yf - .012, zd - .055), (yf - .05, zd - .06)], xd - bw, xd + bw, 'dash', .010, 3)
    for s in (-1, 1): prism([(yf - .14, zd - .02), (yf - .09, zd + .075), (yf + .012, zd + .098), (yf + .004, zd - .055), (yf - .04, zd - .06)], xd + s * bw - .012, xd + s * bw + .012, 'dash', .008, 3)
    m = frame((xd, yf - .004, zd + .016), .12); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * bw * 1.92, v.co.y * .135, v.co.z * .01))) for v in bm.verts]; add(bm, 'dark', .003, at=m)
    F = lambda dx, dy: tuple((m @ Vector((dx, dy, .006)))[:]); D = math.radians
    dial(F(.085, .002), .058, .12, 160 if J else 220, 20, D(-130), D(130), 'speed', 'km/h'); dial(F(-.085, .002), .058, .12, 6 if J else 8, 1, D(-130), D(130), 'rpm', 'x1000', 5 if J else 6)
    dial(F(0, .034), .024, .12, 4, 1, D(-60), D(60), 'fuel', 'FUEL'); dial(F(0, -.030), .024, .12, 4, 1, D(-60), D(60), 'hp', 'TEMP', 3)
    for i, mt in enumerate(('dial', 'amber', 'needle', 'tail', 'dial')): q = F(-.166 + (.332 if i > 2 else 0) , .045 - (i % 3) * .028); lathe([(0, .003), (.006, .002), (.007, 0)], q, m.col[2][:3], mt, 10)
    # middle: vents, radio, knobs, switches
    n = frame((0, yf - .018, zd - .145), .10); N = lambda a, b, c=.0: tuple((n @ Vector((a, b, c)))[:])
    def face(c, s, mat, bev=.004): bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2]))) for v in bm.verts]; add(bm, mat, bev, at=n @ Matrix.Translation(c))
    face((0, -.005, .004), (.25, .18, .02), 'dash', .008); face((0, .030, .014), (.19, .052, .014), 'dark', .004); face((0, .036, .0215), (.10, .024, .003), 'dark', .001); text('88.1 FM', .017, 'amber', n @ Matrix.Translation((0, .036, .0236)))
    for s in (-1, 1): lathe([(0, .020), (.010, .019), (.012, .004), (.014, 0)], N(s * .075, .030, .020), n.col[2][:3], 'chrome', 16); lathe([(0, .018), (.013, .017), (.016, .004), (.018, 0)], N(s * .075, -.045, .013), n.col[2][:3], 'dark', 16)
    lathe([(0, .018), (.013, .017), (.016, .004), (.018, 0)], N(0, -.045, .013), n.col[2][:3], 'dark', 16)
    for i in range(5): face((-.038 + i * .019, .010, .021), (.015, .008, .006), 'chrome' if i == 2 else 'steel', .001)
    for i in range(6): face((-.05 + i * .02, -.078, .014), (.014, .016, .012), 'dark' if i != 4 else 'tail', .002)
    for x in ((-W + .08), -.17, .17 if J else .10, W - .07):
        if abs(x - xd) < bw + .03: continue
        box((x, yf - .006, zd - .036), (.115, .02, .042), 'dark', .004)
        for k in range(4): box((x, yf + .003, zd - .050 + k * .0095), (.106, .008, .0025), 'trim', .001, (.4, 0, 0))
    x = -xd; box((x, yf - .030, zd - .165), (.34, .02, .13), 'dash', .008, (-.12, 0, 0)); box((x, yf - .017, zd - .118), (.05, .014, .014), 'chrome', .004)
    if J: rail = [(x - .13, yf - .01, zd - .055), (x - .13, yf + .035, zd - .050), (x + .13, yf + .035, zd - .050), (x + .13, yf - .01, zd - .055)]; tube(rail, .011, 'leather', 10, rnd=.03)
    # column, stalks, key
    w = Vector((xd, P['wy'], P['wz'])); tilt = 1.12 if J else 1.16; ax = Vector((0, math.sin(tilt), math.cos(tilt)))
    cyl(w - ax * .03, w - ax * .30, .030, 'dash', 16, .042, bevel=.006); cyl(w - ax * .28, w - ax * .60, .018, 'dark', 10)
    for s, u in ((1, .02), (-1, .03)): a = w - ax * .07; tube([a, a + Vector((s * .09, 0, u * .4)), a + Vector((s * .165, .01, u))], .0055, 'dark', 8, rnd=.03); cyl(a + Vector((s * .14, .008, u * .8)), a + Vector((s * .175, .010, u * 1.05)), .008, 'dark', 10)
    k = w - ax * .10 + Vector((-.045, 0, -.03)); lathe([(0, .012), (.010, .012), (.012, 0)], k, (-1, .3, 0), 'chrome', 12); box(k + Vector((-.022, .008, 0)), (.022, .004, .014), 'chrome', .001); tube([k + Vector((-.030, .008, -.004)), k + Vector((-.032, .010, -.05))], .0015, 'steel', 5); box(k + Vector((-.032, .010, -.068)), (.004, .022, .036), 'red', .002)
    pedals(xd - .02, -.82 if J else -.84, fl)
    # levers
    if J: lever((0, -.26, fl + .15), (.03, -.16, be - .02), 'dark'); lever((-.055, -.13, fl + .14), (-.075, -.06, be - .10), 'red', boot=False)
    else: lever((0, -.24, fl + .15), (.02, -.17, be - .10), 'chrome')
    h = (.0, .02, fl + .17); tube([h, (h[0], h[1] - .17, h[2] + .07)], .012, 'dark', 10); cyl((h[0], h[1] - .10, h[2] + .042), (h[0], h[1] - .19, h[2] + .079), .017, 'leather', 12, bevel=.004); lathe([(0, .008), (.007, .007), (.008, 0)], (h[0], h[1] - .19, h[2] + .079), (0, -.93, .38), 'chrome', 10)
    box((0, .20, fl + .16), (.19, .26, .12), 'dash', .02, seg=3); box((0, .20, fl + .225), (.17, .24, .03), 'leather', .012, seg=3)
    # seats, back seat, doors
    for s in (1, -1): seat(s * xd, P['sy'], P['seat'], S, .60 if J else .56, -.21, .48 if J else .45)
    if J: ry, rz = .98, .93; bw2 = 1.30
    else: ry, rz = .88, .50; bw2 = 1.20
    box((0, ry - .02, rz - .07), (bw2, .48, .15), S, .05, seg=4); box((0, ry + .23, rz + .24), (bw2, .13, .56 if J else .52), S, .05, (-.24, 0, 0), seg=4)
    for x in (-.32, 0, .32): box((x, ry - .02, rz + .006), (.012, .40, .012), 'dark', .003); box((x, ry + .165, rz + .24), (.012, .012, .44), 'dark', .003, (-.24, 0, 0))
    door(P, -.72, P['bp'] - .03, xf); door(P, P['bp'] + .04, 1.06 if J else 1.0, xf)
    box((xf(be + .3) - .055, P['bp'], (fl + zr) / 2), (.045, .10, zr - fl - .02), 'liner', .012, (0, -.03 if not J else -.05, 0), True)
    # screen pillars and header
    for a, b, r in (((xf(be) - .035, cw + .06, be), (P['xt'] - .02, P['top'] + .05, zr - .01), .020),): tube([a, b], r, 'liner', 10, True)
    box((0, P['top'] + .035, zr - .012), (2 * P['xt'] - .02, .07, .03), 'liner', .010)
    if J:
        # hold: panels, tail, things kept there
        sheet([[(xf(z) - .035, y, z) for y in (1.08, 1.6, 2.04)] for z in (fl, be + .01)], 'dash', .02, True); sheet([[(x, 2.045, z) for x in (-.72, 0, .72)] for z in (fl, be + .02)], 'dash', .02)
        box((-.40, 1.62, fl + .16), (.46, .36, .26), 'canvas', .02, seg=3); box((-.40, 1.62, fl + .295), (.48, .38, .03), 'canvas', .008); box((-.40, 1.435, fl + .20), (.05, .015, .05), 'steel', .004)
        for x in (.18, .40): box((x, 1.64, fl + .20), (.17, .32, .36), 'red' if x > .3 else 'canvas', .035, seg=3); tube([(x, 1.54, fl + .38), (x, 1.56, fl + .425), (x, 1.70, fl + .425), (x, 1.72, fl + .38)], .010, 'steel', 8)
        for s in (-1, 1): box((s * .55, P['bp'] + .5, zr - .05), (.02, .14, .02), 'leather', .006)
        tube([(.62, .29, 1.70), (.62, .33, 1.5), (.60, .34, 1.32)], .004, 'dark', 6)
    else:
        sheet([[(x, 1.06, fl + .42) for x in (-.6, 0, .6)], [(x, 1.10, be - .015) for x in (-.66, 0, .66)], [(x, 1.42, be + .01) for x in (-.66, 0, .66)]], 'dash', .015)
        for s in (-1, 1): lathe([(0, .014), (.07, .013), (.085, .004), (.09, 0)], (s * .42, 1.24, be), (0, -.05, 1), 'dark', 24)
        box((.05, 1.25, be + .03), (.24, .16, .05), 'canvas', .015, (0, 0, .3)); box((-.12, 1.22, be + .035), (.10, .14, .06), 'red', .02, (0, 0, -.4))
    # visors, mirror, lamp, handles
    for s in (1, -1):
        box((s * xd * .95, P['top'] + .13, zr - .020), (.34, .15, .014), 'liner', .006, (.02, 0, 0), seg=3); cyl((s * (xd * .95 - .17), P['top'] + .045, zr - .022), (s * (xd * .95 + .17), P['top'] + .045, zr - .022), .005, 'chrome', 6)
        tube([(s * (P['xt'] - .045), .42, zr - .02), (s * (P['xt'] - .06), .44, zr - .055), (s * (P['xt'] - .06), .60, zr - .055), (s * (P['xt'] - .045), .62, zr - .02)], .008, 'dash', 8, rnd=.03)
    my, mz = P['top'] + .015, zr - .085; tube([(0, my - .005, zr - .01), (0, my, mz + .02)], .006, 'dark', 8); box((0, my, mz), (.235, .020, .060), 'dark', .010, (.12, 0, .22), seg=3); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * .218, v.co.y * .002, v.co.z * .046))) for v in bm.verts]; add(bm, 'mirror', .0, at=Matrix.Translation((0, my, mz)) @ rot((.12, 0, .22)) @ Matrix.Translation((0, .0115, 0)))
    box((0, .10, zr - .020), (.10, .15, .018), 'dark', .005); box((0, .10, zr - .030), (.075, .11, .010), 'plate', .004)
    # small things of the one who lives here
    tube([(.02, my + .01, mz - .03), (.022, my + .014, mz - .10)], .0012, 'canvas', 4)
    if J: lathe([(.012, -.0015), (.016, -.0015), (.016, .0015), (.012, .0015), (.012, -.0015)], (.022, my + .014, mz - .115), (.4, 1, 0), 'chrome', 16); box((.028, my + .015, mz - .145), (.018, .003, .032), 'steel', .003)
    else:
        for i in (-1, 1): box((.022 + i * .014, my + .014 + i * .004, mz - .115 - i * .012), (.026, .026, .026), 'red', .005, (.4 * i, .3, .5))
    x = -xd; box((x + .02, yf - .10, zd + .014), (.20, .14, .003), 'plate', 0, (0, 0, .35)); box((x + .04, yf - .09, zd + .017), (.21, .145, .002), 'plate', 0, (0, 0, -.15)); box((x + .10, yf - .11, zd + .025), (.075, .11, .014), 'red', .003, (0, 0, .5))
    lathe([(0, -.045), (.028, -.045), (.036, .045), (.038, .048), (.034, .048), (.030, .03), (0, .03)], (.055, -.42, fl + .20) if J else (-.05, -.40, fl + .20), (0, .05, 1), 'plate', 18)
    x, y, z = -xd, P['sy'], P['seat']; box((x, y - .03, z + .06), (.27, .20, .13), 'red', .02, (0, 0, .15), seg=3); box((x, y - .03, z + .127), (.07, .022, .004), 'plate', 0, (0, 0, .15)); box((x, y - .03, z + .127), (.022, .07, .004), 'plate', 0, (0, 0, .15)); tube([(x - .05, y - .03, z + .125), (x - .045, y - .03, z + .155), (x + .045, y - .03, z + .155), (x + .05, y - .03, z + .125)], .007, 'dark', 8)
    if J: tube([(x - .13, yf + .16, fl + .02), (x + .10, yf + .10, fl + .03)], .035, 'canvas', 10)
    for i in range(3): lathe([(0, -.03), (.030, -.03), (.033, .0), (.030, .03), (0, .03)], (x + .10 - .09 * i, .36 - .5 * (i % 2) - .28, fl + .035), (1, .3 * i, 0), ('steel', 'canvas', 'red')[i], 14)
    needle(); rim(.185 if J else .180, .0145 if J else .0120, spokes=3 if J else 2, hub=.055, thin=not J); glove()
    # wipers: the arm stands along z at the pivot, the glass is behind it at +y
    at('wiper'); L = .47 if J else .43; tube([(0, -.012, 0), (0, -.030, .06), (0, -.018, L * .62)], .006, 'dark', 6); box((0, -.012, L * .60), (.012, .014, L * .80), 'dark', .003); box((0, -.004, L * .60), (.005, .010, L * .80), 'tire', .001); lathe([(0, -.030), (.014, -.026), (.016, 0)], (0, 0, 0), (0, 1, 0), 'dark', 12)
    lean = math.atan2(.315, .61) if J else math.atan2(.46, .475); at('body')
    eye = [xd, 1.605 if J else 1.195, -.13 if J else -.16]
    return dict(steer=[xd, P['wz'], -P['wy']], tilt=tilt, rim=.185 if J else .180, dials=list(DIALS), eye=eye, seat=[xd, P['seat'], -P['sy'] - (.10 if J else .11)], pedal=[xd, fl + .08, .80], wipers=[[.10, 1.155, .835, L], [-.52, 1.155, .815, L]] if J else [[.10, .885, .79, L], [-.46, .885, .765, L]], lean=lean, light=[xd - .15, P['wz'] + .02, .40], roof_in=zr)

def carve(raw, kind):
    """The hulls were modelled closed at the height of the window sills: opens them over the cabin."""
    x, y0, y1, z0, z1 = (.775, -.70, 2.0, 1.02, 1.17) if kind == 'jeep' else (.69, -.68, 1.10, .80, .90); P, N, m = raw['body']; out = []; paint = G['M'].index('paint')
    planes = [(0, -1, x), (0, 1, x), (1, 1, -y0), (1, -1, y1)] # axis, sign, offset: inside where sign * v + offset > 0
    for p, n, k in zip(P, N, m):
        c = p.mean(0); nn = np.cross(p[1] - p[0], p[2] - p[0]); nn /= np.linalg.norm(nn) + 1e-12
        if k != paint or abs(nn[2]) < .8 or not z0 < c[2] < z1: out.append((p, n, k)); continue
        poly = [(np.concatenate([a, b])) for a, b in zip(p, n)]
        for ax, s, o in planes:
            if not poly: break
            f = [s * v[ax] + o for v in poly]; ins, outs = [], []
            for i in range(len(poly)):
                a, b, fa, fb = poly[i], poly[(i + 1) % len(poly)], f[i], f[(i + 1) % len(poly)]
                (ins if fa >= 0 else outs).append(a)
                if fa * fb < 0: q = a + (b - a) * fa / (fa - fb); ins.append(q); outs.append(q)
            for i in range(1, len(outs) - 1): t = np.array([outs[0], outs[i], outs[i + 1]]); out.append((t[:, :3], t[:, 3:], k))
            poly = ins if len(ins) > 2 else []
    raw['body'] = (np.array([o[0] for o in out]), np.array([o[1] for o in out]), np.array([o[2] for o in out]))
    from bpy import context
    for ob in context.scene.objects: # the preview shows the cut too
        if ob in G['groups']['body'] and ob.type == 'MESH' and max(ob.dimensions) > 3.2: ob.hide_render = True
    me = bpy.data.meshes.new('h'); q = [o[0] for o in out if o[2] == paint]; me.from_pydata([tuple(v) for t in q for v in t], [], [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(q))]); [me.materials.append(k) for k in G['mats']]; context.collection.objects.link(bpy.data.objects.new('h', me))

def turret():
    """The carrier's driving place. It is shown on its own, with a stand-in for the bow, because the hull has no hollow."""
    DIALS.clear(); at('cabin'); xd = .42; fy = -1.95; D = math.radians; K = 'paint'
    X0, X1 = -.95, .98; z0, z1 = 1.36, 1.74; T = .06
    def wall(x0, x1, a, b, y=fy): box(((x0 + x1) / 2, y, (a + b) / 2), (x1 - x0, T, b - a), K, .008)
    wall(X0, X1, .75, z0); wall(X0, X1, z1, 1.95); wall(X0, -.72, z0, z1); wall(-.08, .08, z0, z1); wall(.76, X1, z0, z1)
    for a, b in ((-.72, -.08), (.08, .76)):
        tube([(a, fy + .035, z0), (b, fy + .035, z0), (b, fy + .035, z1), (a, fy + .035, z1)], .014, 'dark', 8, closed=True, rnd=.03); quad([(a, fy - .01, z0), (b, fy - .01, z0), (b, fy - .01, z1), (a, fy - .01, z1)], 'glass')
        box(((a + b) / 2, fy + .05, z1 + .045), (b - a + .04, .07, .05), 'leather', .02, seg=3)
        for x in np.linspace(a, b, 6): lathe([(0, .012), (.011, .010), (.012, 0)], (x, fy + .03, z0 - .035), (0, 1, 0), 'steel', 8); lathe([(0, .012), (.011, .010), (.012, 0)], (x, fy + .03, z1 + .095), (0, 1, 0), 'steel', 8)
    for s, X in ((1, X1), (-1, X0)):
        box((X, -1.05, 1.02), (T, 1.85, .60), K, .008); box((X, -1.05, 1.80), (T, 1.85, .34), K, .008); box((X, -1.72, 1.47), (T, .50, .40), K, .008); box((X, -.52, 1.47), (T, .80, .40), K, .008); quad([(X, -1.47, 1.32), (X, -.92, 1.32), (X, -.92, 1.63), (X, -1.47, 1.63)], 'glass')
        for y in (-1.6, -.8): box((X - s * .05, y, 1.45), (.06, .05, 1.0), 'steel', .01)
        tube([(X - s * .05, -1.85, 1.86), (X - s * .05, -.2, 1.86)], .018, 'dark', 8); tube([(X - s * .05, -1.85, 1.90), (X - s * .05, -.2, 1.90)], .012, 'red', 8)
    box((0, -1.05, 1.96), (1.98, 1.90, T), 'liner', .01); box((0, -.13, 1.35), (1.98, T, 1.3), K, .008); box((0, -1.05, .74), (1.98, 1.90, .05), 'steel', .01)
    for i in range(12): box((0, -1.95 + i * .15, .768), (1.9, .02, .008), 'chrome', .002)
    lathe([(.25, .0), (.30, .0), (.30, -.04), (.25, -.04), (.25, 0)], (xd, -1.10, 1.955), (0, 0, 1), 'steel', 32); box((-.25, -1.2, 1.92), (.10, .20, .04), 'dark', .01); box((-.25, -1.2, 1.897), (.07, .16, .012), 'tail', .005)
    for x in (.0,): tube([(x, -1.9, 1.90), (x, -.2, 1.90)], .02, 'steel', 8)
    # panel
    prism([(fy + .02, 1.30), (fy + .13, 1.31), (fy + .23, 1.24), (fy + .20, 1.00), (fy + .02, .97)], -.30, X1 - .06, 'dash', .012, 3)
    m = frame((xd, fy + .222, 1.165), .12); F = lambda a, b: tuple((m @ Vector((a, b, .004)))[:])
    dial(F(.10, .012), .058, .12, 120, 20, D(-130), D(130), 'speed', 'km/h'); dial(F(-.10, .012), .058, .12, 4, 1, D(-130), D(130), 'rpm', 'x1000', 3); dial(F(.235, .02), .030, .12, 4, 2, D(-60), D(60), 'fuel', 'FUEL'); dial(F(-.235, .02), .030, .12, 4, 1, D(-60), D(60), 'hp', 'TEMP', 3)
    n = m @ Matrix.Translation((.42, 0, 0))
    for i in range(12): q = n @ Vector((-.10 + (i % 6) * .04, .04 - (i // 6) * .055, .002)); lathe([(0, .012), (.008, .012), (.010, 0)], q, m.col[2][:3], 'steel', 10); cyl(q, q + Vector((0, .022, .012 if i % 3 else -.012)), .0035, 'chrome', 6); lathe([(0, .003), (.005, .002), (.006, 0)], q + Vector((0, .002, .024)), m.col[2][:3], ('dial', 'amber', 'needle')[i % 3], 8)
    box((-.62, fy + .13, 1.18), (.42, .20, .26), 'canvas', .015, seg=3); box((-.62, fy + .236, 1.22), (.20, .01, .06), 'dark', .004); text('446.06', .034, 'amber', frame((-.62, fy + .242, 1.22), 0)); [lathe([(0, .022), (.014, .020), (.016, 0)], (-.77 + i * .10, fy + .23, 1.11), (0, 1, 0), 'dark', 14) for i in range(4)]; tube([(-.44, fy + .22, 1.10), (-.40, fy + .30, 1.0), (-.35, fy + .26, .9), (-.46, fy + .30, .95), (-.42, fy + .40, 1.02)], .006, 'dark', 6)
    w = Vector((xd, -1.52, 1.09)); tilt = 1.05; ax = Vector((0, math.sin(tilt), math.cos(tilt))); cyl(w - ax * .03, w - ax * .45, .032, 'dash', 14)
    seat(xd, -1.02, .98, 'leather', .55, -.18, .50); seat(-.50, -1.02, .98, 'leather', .55, -.18, .50); pedals(xd, -1.80, .77)
    lever((.05, -1.42, .80), (.07, -1.36, 1.22), 'dark'); lever((-.06, -1.40, .80), (-.08, -1.36, 1.14), 'red', boot=False); lever((.74, -1.35, .80), (.75, -1.42, 1.15), 'steel', boot=False)
    for i, c in enumerate(('canvas', 'canvas', 'red')): box((-.80 + .02 * i, -.42, .86 + i * .18), (.26, .40, .16), c, .012)
    lathe([(0, -.17), (.05, -.17), (.055, .12), (.03, .16), (.02, .20), (0, .20)], (.86, -.50, 1.16), (0, 0, 1), 'red', 18)
    # the bow outside
    q = [(-.86, -2.02, 1.37), (.86, -2.02, 1.37), (1.0, -2.78, 1.10), (-1.0, -2.78, 1.10)]; quad(q, K, thick=.03)
    for x in (-.6, 0, .6): tube([(x, -2.05, 1.40), (x, -2.74, 1.13)], .012, 'trim', 8)
    for x in (-.86, .86): box((x, -2.42, 1.33), (.24, .22, .16), 'dark', .03, seg=3); tube([(x - .13, -2.56, 1.28), (x - .13, -2.50, 1.44), (x + .13, -2.50, 1.44), (x + .13, -2.56, 1.28)], .010, 'steel', 8, rnd=.03)
    needle(); rim(.215, .0150, spokes=4, hub=.06, horn='steel'); glove()
    at('wiper'); L = .22; tube([(0, -.012, 0), (0, -.026, .04), (0, -.018, L * .62)], .006, 'dark', 6); box((0, -.012, L * .60), (.012, .014, L * .8), 'dark', .003); at('body')
    return dict(steer=[xd, w.z, -w.y], tilt=tilt, rim=.215, dials=list(DIALS), eye=[xd, 1.585, .97], seat=[xd, .98, .90], pedal=[xd, .85, 1.78], wipers=[[.42, z0 + .01, -fy + .03, L]], lean=0, light=[xd, 1.32, 1.62], alone=1, roof_in=1.92)

COLOURS = dict(dash=(.045, .043, .040), leather=(.06, .035, .022), liner=(.22, .20, .17), dial=(.5, .9, .6), needle=(1, .15, .03), carpet=(.035, .032, .03), mirror=(.5, .5, .52))
def preview(groups, C):
    T = lambda p: Matrix.Translation((p[0], -p[2], p[1])); S = bpy.context.scene; w = T(C['steer']) @ Matrix.Rotation(-C['tilt'], 4, 'X')
    for ob in groups['steer']: ob.matrix_world = w
    for ob in groups['hand']:
        for a, s in ((0, 1), (math.pi, -1)): o2 = ob.copy(); S.collection.objects.link(o2); o2.matrix_world = w @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((C['rim'], 0, 0)) @ Matrix.Diagonal((1, s, 1, 1))
        ob.hide_render = True
    for ob in groups['needle']:
        for d in C['dials']: o2 = ob.copy(); S.collection.objects.link(o2); o2.matrix_world = T(d['at']) @ Matrix.Rotation(d['tilt'], 4, 'X') @ Matrix.Rotation(-d['a0'] * .5, 4, 'Y') @ Matrix.Diagonal((d['r'],) * 3 + (1,))
        ob.hide_render = True
    for ob in groups['wiper']:
        for q in C['wipers']: o2 = ob.copy(); S.collection.objects.link(o2); o2.matrix_world = T(q) @ Matrix.Rotation(-C['lean'], 4, 'X') @ Matrix.Rotation(1.0, 4, 'Y')
        ob.hide_render = True
    if C.get('alone'): [setattr(ob, 'hide_render', True) for ob in groups['body'] + groups['wheel']]
    S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.render.resolution_x = 960; S.render.resolution_y = 540; cam = bpy.data.objects.new('e', bpy.data.cameras.new('e')); S.collection.objects.link(cam); S.camera = cam; cam.data.lens_unit = 'FOV'; cam.data.angle = 1.5; cam.data.clip_start = .02
    if not S.world: wd = bpy.data.worlds.new('w'); S.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .75, 1)
    e = Vector((C['eye'][0], -C['eye'][2], C['eye'][1])); l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'POINT')); l.data.energy = 6; l.location = (0, .3, C['roof_in'] - .1); S.collection.objects.link(l); import sys
    for i, (p, d) in enumerate(((e, (0, -1, -.28)), (e, (-1, -.55, -.35)), ((-.2, 1.0 if not C.get('alone') else -.3, C['roof_in'] - .12), (.25, -1, -.35)))):
        cam.location = p; cam.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = f'{sys.argv[-1]}in{i}.png'; bpy.ops.render.render(write_still=True)
