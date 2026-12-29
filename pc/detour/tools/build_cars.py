"""Models the two cars that can be bought (original designs): a small saloon and an eight-wheeled
armoured carrier. Same materials and file format as the off-roader from games/first-night/tools/build_car.py.
usage: python build_cars.py <saloon|apc> <out dir> [preview prefix]"""
import sys, json, math
import numpy as np, bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
KIND, OUT = sys.argv[1:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
M = ['paint', 'trim', 'steel', 'chrome', 'glass', 'lamp', 'tail', 'amber', 'tire', 'fabric', 'canvas', 'red', 'led', 'plate', 'dark']
mats = [bpy.data.materials.new(n) for n in M]
groups = {'body': [], 'wheel': [], 'steer': []}; cur = 'body'
def add(bm, mat, bevel=0, seg=2, ang=30, mirror=False, smooth=True, at=None):
    me = bpy.data.meshes.new('m')
    if at is not None: bm.transform(at)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = smooth
        if mat is not None: p.material_index = M.index(mat)
    ob = bpy.data.objects.new('o', me); bpy.context.collection.objects.link(ob)
    if mirror: md = ob.modifiers.new('mi', 'MIRROR'); md.use_mirror_merge = False
    if bevel: md = ob.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = seg; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(ang); md.harden_normals = True; md.use_clamp_overlap = True
    groups[cur].append(ob); return ob
def rot(r): return Matrix.Rotation(r[2], 4, 'Z') @ Matrix.Rotation(r[1], 4, 'Y') @ Matrix.Rotation(r[0], 4, 'X')
def box(c, s, mat, bevel=.01, r=(0, 0, 0), mirror=False, taper=None, seg=2):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        k = 1 if taper is None or v.co.z < 0 else taper; v.co = Vector((v.co.x * s[0] * k, v.co.y * s[1] * k, v.co.z * s[2]))
    return add(bm, mat, bevel, seg, mirror=mirror, at=Matrix.Translation(c) @ rot(r))
def cyl(a, b, r, mat, n=20, r2=None, bevel=0, mirror=False):
    a, b = Vector(a), Vector(b); d = b - a; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    return add(bm, mat, bevel, 2, mirror=mirror, at=Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4())
def lathe(prof, axis_at, axis, mat, n=32, mirror=False):
    """prof: (radius, height along axis)"""
    bm = bmesh.new(); rings = []
    for r, h in prof: rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), h)) for i in range(n)])
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    return add(bm, mat, mirror=mirror, at=Matrix.Translation(axis_at) @ Vector(axis).to_track_quat('Z', 'Y').to_matrix().to_4x4())
def tube(pts, r, mat, n=10, mirror=False, closed=False, rnd=.06, prof=None):
    """Round tube along a polyline with softened corners."""
    P = [Vector(p) for p in pts]; Q = []
    for i, p in enumerate(P):
        if not closed and i in (0, len(P) - 1): Q.append(p); continue
        a, b = P[i - 1], P[(i + 1) % len(P)]; da, db = (a - p), (b - p); k = min(rnd, da.length * .45, db.length * .45); s, e = p + da.normalized() * k, p + db.normalized() * k
        for t in (0, .25, .5, .75, 1): Q.append(s * (1 - t)**2 + p * 2 * t * (1 - t) + e * t * t)
    bm = bmesh.new(); rings = []; up = None; m = len(Q)
    for i, p in enumerate(Q):
        d = (Q[(i + 1) % m] - Q[i - 1]) if closed or 0 < i < m - 1 else (Q[1] - Q[0] if i == 0 else Q[-1] - Q[-2]); d.normalize()
        if up is None: up = d.orthogonal().normalized()
        up = (up - d * up.dot(d)).normalized(); sd = d.cross(up)
        rings.append([bm.verts.new(p + (up * math.cos(2 * math.pi * j / n) + sd * math.sin(2 * math.pi * j / n)) * r) for j in range(n)])
    for i in range(m if closed else m - 1):
        a, b = rings[i], rings[(i + 1) % m]
        for j in range(n): bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    if not closed: bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    return add(bm, mat, mirror=mirror)
def quad(pts, mat, mirror=False, thick=0):
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new(p) for p in pts])
    if thick:
        f.normal_update(); n = f.normal * thick; r = bmesh.ops.extrude_face_region(bm, geom=[f]); [setattr(v, 'co', v.co + n) for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]
    return add(bm, mat, .006 if thick else 0, 2, mirror=mirror)

def rail(pts, r=.012, mat='steel', mirror=False): return tube(pts, r, mat, 8, mirror, rnd=.04)
def bolts(pts, axis, r=.012, h=.012, mirror=True):
    for p in pts: p = Vector(p); cyl(p, p + Vector(axis) * h, r, 'steel', 6, mirror=mirror)
def tread(tw, r, n, rows, h, mat='tire'):
    """blocks on the tyre: rows of (x, width, phase, length, slant)"""
    for i in range(n):
        for x, w, ph, l, sl in rows:
            bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
            for v in bm.verts: v.co = Vector((v.co.x * w, v.co.y * l, v.co.z * h))
            add(bm, mat, 0, at=Matrix.Rotation((i + ph) * 2 * math.pi / n, 4, 'X') @ Matrix.Translation((x, 0, r)) @ Matrix.Rotation(sl, 4, 'Z'), smooth=False)
def lamp(x, y, z, r, mirror=True):
    lathe([(0, 0), (r * .8, .004), (r, .02), (r * 1.1, .03), (r * 1.1, 0)], (x, y, z), (0, -1, 0), 'chrome', 24, mirror); lathe([(0, .034), (r * .6, .031), (r * .97, .022)], (x, y, z), (0, -1, 0), 'lamp', 24, mirror)

def saloon():
    global cur
    FA, RA, WR, AR, ZC, LO, BELT = -1.24, 1.20, .31, .365, .32, .25, .87
    def side(y, z):
        x = .80 - .10 * max(0, (z - .74) / .14)**2 * .35 - .06 * max(0, (.48 - z) / .24)**1.5 + .010 * math.exp(-((z - .70) / .025)**2)
        return x - .06 * max(0, (-1.45 - y) / .6)**2 - .05 * max(0, (y - 1.45) / .6)**2
    def arch(yc): a = math.asin((LO - ZC) / AR); return [(yc + AR * math.cos(t), ZC + AR * math.sin(t)) for t in np.linspace(a, math.pi - a, 18)]
    prof = [(-1.99, .40), (-2.02, .50), (-2.02, .72), (-1.98, .775), (-1.4, .825), (-.80, .865), (-.70, BELT + .01), (1.18, BELT + .01), (1.6, .865), (1.97, .845), (2.02, .80), (2.02, .42), (1.94, LO + .05)] + arch(RA) + arch(FA)
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((1, y, z)) for y, z in prof]); ex = bmesh.ops.extrude_face_region(bm, geom=[f]); [setattr(v.co, 'x', -1) for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)]
    cut = lambda co, no: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    for z in (.33, .42, .5, .6, .67, .69, .71, .73, .76, .79, .82, .85): cut((0, 0, z), (0, 0, 1))
    for y in (-1.9, -1.75, -1.6, -1.45, -.5, 0, .5, 1.5, 1.65, 1.8, 1.92): cut((0, y, 0), (0, 1, 0))
    for x in (-.8, -.5, -.25, 0, .25, .5, .8): cut((x, 0, 0), (1, 0, 0))
    for v in bm.verts:
        y, z, u = v.co.y, v.co.z, v.co.x; v.co.x = u * side(y, z)
        if z > .77 and (y < -.72 or y > 1.2): v.co.z += .02 * (1 - abs(u)**4)
        if y < -1.95: v.co.y -= .03 * (1 - u * u)
        if y > 1.95: v.co.y += .02 * (1 - u * u)
    add(bm, 'paint', .016, 3, 38)
    def strip(pts, w=.006):
        bm = bmesh.new(); L = []; Q = []
        for (y0, z0), (y1, z1) in zip(pts, pts[1:]): n = max(2, int(math.hypot(y1 - y0, z1 - z0) / .05)); Q += [(y0 + (y1 - y0) * i / n, z0 + (z1 - z0) * i / n) for i in range(n)]
        Q.append(pts[-1])
        for i, (y, z) in enumerate(Q):
            a, b = Q[max(0, i - 1)], Q[min(len(Q) - 1, i + 1)]; dy, dz = b[0] - a[0], b[1] - a[1]; l = math.hypot(dy, dz) or 1; ny, nz = -dz / l * w / 2, dy / l * w / 2
            L.append([bm.verts.new((side(y + s * ny, z + s * nz) + .0025, y + s * ny, z + s * nz)) for s in (-1, 1)])
        for a, b in zip(L, L[1:]): bm.faces.new((a[0], a[1], b[1], b[0]))
        add(bm, 'dark', mirror=True)
    strip([(-.62, .865), (-.64, .55), (-.58, .34), (.26, .34), (.26, .865)]); strip([(.29, .865), (.29, .34), (.70, .34), (.80, .50), (.98, .66), (1.06, .865)]); strip([(1.38, .80), (1.54, .80), (1.54, .66), (1.38, .66), (1.38, .80)], .004)
    for a, b in ((-.60, .24), (.31, .78), (-1.9, -1.58), (-.92, -.67), (1.56, 1.92)): box((side((a + b) / 2, .60) + .008, (a + b) / 2, .585), (.018, b - a, .035), 'chrome' if 0 else 'trim', .006, mirror=True)
    for y in (.13, .93): box((side(y, .78) + .012, y, .785), (.02, .15, .024), 'chrome', .008, mirror=True)
    for yc in (FA, RA):
        bm = bmesh.new(); R = []
        for a in np.linspace(-.18, math.pi + .18, 26): R.append([bm.verts.new((side(max(-1.6, min(1.6, yc)), .55) + dx, yc + (AR + dr) * math.cos(a), ZC + (AR + dr) * math.sin(a))) for dr, dx in ((-.008, -.03), (-.008, .012), (.012, .016), (.03, .004))])
        for a, b in zip(R, R[1:]):
            for i in range(3): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        add(bm, 'chrome', mirror=True); bm = bmesh.new(); R = []
        for a in np.linspace(-.15, math.pi + .15, 16): R.append([bm.verts.new((x, yc + (AR + .004) * math.cos(a), ZC + (AR + .004) * math.sin(a))) for x in (.35, .79)])
        for a, b in zip(R, R[1:]): bm.faces.new((a[0], b[0], b[1], a[1]))
        add(bm, 'dark', mirror=True)
    # cabin
    YB, YT, ZR, RB, RT, XB, XT = -.74, -.26, 1.385, 1.40, .98, .735, .60; Z0 = BELT; wx = lambda z: XB + (XT - XB) * (z - Z0) / (ZR - Z0)
    def pillar(a, b, w, d, mat='paint'):
        a, b = Vector(a), Vector(b); bm = bmesh.new(); vs = [[bm.verts.new((p.x + sx * w / 2, p.y + sy * d / 2, p.z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for p in (a, b)]
        for i in range(4): bm.faces.new((vs[0][i], vs[0][(i + 1) % 4], vs[1][(i + 1) % 4], vs[1][i]))
        bm.faces.new(vs[0]); bm.faces.new(vs[1]); add(bm, mat, .010, 3, mirror=True)
    pillar((XB - .025, YB + .03, Z0 - .02), (XT - .02, YT, ZR), .045, .06); pillar((XB - .025, .275, Z0 - .02), (XT - .02, .275, ZR), .04, .07, 'trim'); pillar((XB - .03, RB - .16, Z0 - .02), (XT - .025, RT - .04, ZR), .05, .24)
    def pane(y0, y1, yt0, yt1):
        a, b = Z0 + .005, ZR - .03; o = -.02; quad([(wx(a) + o, y0, a), (wx(a) + o, y1, a), (wx(b) + o, yt1, b), (wx(b) + o, yt0, b)], 'glass', True); tube([(wx(a) - .006, y0, a), (wx(a) - .006, y1, a), (wx(b) - .006, yt1, b), (wx(b) - .006, yt0, b)], .009, 'chrome', 6, True, True, .03)
    pane(YB + .10, .235, YT + .06, .235); pane(.315, RB - .30, .315, RT - .17)
    def screen(yb, yt, zb, zt, hb, ht, bow):
        bm = bmesh.new(); G = []
        for v in np.linspace(0, 1, 5): G.append([bm.verts.new(((hb + (ht - hb) * v) * u, yb + (yt - yb) * v + bow * (1 - u * u), zb + (zt - zb) * v)) for u in np.linspace(-1, 1, 11)])
        for a, b in zip(G, G[1:]):
            for i in range(10): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        add(bm, 'glass'); tube([(-hb, yb, zb), *[(hb * u, yb + bow * (1 - u * u), zb) for u in (-.5, 0, .5)], (hb, yb, zb), (ht, yt, zt), *[(ht * u, yt + bow * (1 - u * u), zt) for u in (.5, 0, -.5)], (-ht, yt, zt)], .012, 'trim', 6, False, True, .04)
    screen(YB, YT - .02, Z0 + .02, ZR - .02, XB - .06, XT - .05, -.04); screen(RB, RT + .02, Z0 + .02, ZR - .02, XB - .07, XT - .06, .03)
    bm = bmesh.new(); G = []
    for v in np.linspace(0, 1, 13): G.append([bm.verts.new((XT * u * 1.015, YT - .03 + (RT + .05 - YT) * v, ZR + .04 * (1 - abs(u)**3) + .02 * math.sin(math.pi * v))) for u in np.linspace(-1, 1, 17)])
    for a, b in zip(G, G[1:]):
        for i in range(16): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    ob = add(bm, 'paint'); md = ob.modifiers.new('s', 'SOLIDIFY'); md.thickness = .035; md.offset = -1; md = ob.modifiers.new('b', 'BEVEL'); md.width = .010; md.segments = 2; md.angle_limit = .6
    tube([(XT + .008, YT - .02, ZR), (XT + .008, RT + .02, ZR)], .009, 'chrome', 6, True)
    # inside
    box((0, .4, .45), (1.4, 2.2, .05), 'fabric', .01); box((0, -.60, .82), (1.36, .3, .2), 'dark', .05, seg=3); box((.33, -.5, .93), (.32, .16, .06), 'dark', .02)
    for x in (-.33, .33): box((x, .0, .60), (.46, .46, .15), 'fabric', .05, seg=3); box((x, .26, .88), (.44, .13, .52), 'fabric', .05, (-.2, 0, 0), seg=3); box((x, .32, 1.17), (.22, .08, .14), 'fabric', .03, (-.12, 0, 0), seg=3)
    box((0, .80, .60), (1.24, .42, .15), 'fabric', .05); box((0, 1.05, .86), (1.24, .12, .46), 'fabric', .05, (-.2, 0, 0)); cur = 'steer'
    tube([(.18 * math.cos(a), .18 * math.sin(a), 0) for a in np.linspace(0, 2 * math.pi, 20, endpoint=False)], .013, 'dark', 8, closed=True, rnd=.01)
    for a in (0, math.pi): box((.09 * math.cos(a), 0, 0), (.18, .03, .012), 'chrome', .004)
    cyl((0, 0, -.02), (0, 0, .02), .045, 'dark', 14); cur = 'body'; cyl((.33, -.32, .90), (.33, -.55, .82), .02, 'dark', 8)
    # nose
    box((0, -2.055, .645), (1.42, .03, .20), 'dark', .008); tube([(-.72, -2.07, .545), (.72, -2.07, .545), (.72, -2.07, .745), (-.72, -2.07, .745)], .012, 'chrome', 8, False, True, .03)
    for i in range(9): box((0, -2.072, .565 + i * .02), (.80, .02, .007), 'chrome', .002)
    for x in (.50, .635): lamp(x, -2.062, .645, .068 if x < .6 else .06)
    box((0, -2.13, .43), (1.62, .10, .10), 'chrome', .03, seg=3); box((.80, -2.02, .43), (.06, .26, .10), 'chrome', .025, (0, 0, -.12), True); box((0, -2.182, .43), (1.5, .015, .03), 'trim', .006)
    for x in (.42,): box((x, -2.18, .42), (.05, .05, .15), 'trim', .015, mirror=True)
    box((0, -2.19, .42), (.48, .01, .10), 'plate', .003); box((.60, -2.10, .52), (.16, .03, .035), 'amber', .008, mirror=True); box((0, -2.02, .34), (1.4, .10, .06), 'dark', .02)
    # home-made ram bar and mesh over the lamps
    rail([(-.60, -2.20, .40), (-.60, -2.24, .74), (-.52, -2.20, .84), (.52, -2.20, .84), (.60, -2.24, .74), (.60, -2.20, .40)], .021); rail([(-.60, -2.235, .60), (.60, -2.235, .60)], .016)
    for x in np.linspace(.36, .60, 5): rail([(x, -2.235, .60), (x, -2.21, .835)], .005, mirror=True)
    # bonnet: scoop, seams, washers
    box((0, -1.32, .868), (.46, .52, .05), 'trim', .02, (.05, 0, 0), taper=.8, seg=3); box((0, -1.575, .872), (.36, .02, .03), 'dark', .004)
    for i in range(20): y0, y1 = -1.93 + i * .056, -1.93 + (i + 1) * .056; zf = lambda y: float(np.interp(y, [-1.98, -1.4, -.8], [.775, .825, .865])) + .02 * (1 - (.6 / .8)**4) + .003; quad([(.60, y0, zf(y0)), (.606, y0, zf(y0)), (.606, y1, zf(y1)), (.60, y1, zf(y1))], 'dark', True)
    for x in (-.32, .26): tube([(x, YB - .04, Z0 + .03), (x + .18, YB - .01, Z0 + .07), (x + .34, YB, Z0 + .055)], .006, 'dark', 6); box((x + .2, YB - .01, Z0 + .065), (.44, .010, .014), 'dark', .003, (0, .08, 0))
    # tail
    for x, m, w in ((.58, 'tail', .16), (.435, 'amber', .11), (.33, 'lamp', .08)): box((x, 2.045, .655), (w, .03, .15), m, .012, mirror=True)
    box((.49, 2.035, .655), (.44, .02, .18), 'chrome', .01, mirror=True); box((0, 2.13, .43), (1.62, .10, .10), 'chrome', .03, seg=3); box((.80, 2.03, .43), (.06, .24, .10), 'chrome', .025, (0, 0, .12), True); box((0, 2.05, .655), (.46, .012, .11), 'plate', .004); box((0, 1.985, .875), (1.3, .16, .02), 'trim', .008, (-.2, 0, 0))
    for x in (.45,): box((x, 1.95, .90), (.03, .10, .06), 'trim', .006, mirror=True)
    # things a survivor would tie on: roof rack, tyre, cans, net over the rear glass
    zr = 1.50
    for y in (.0, .72): rail([(-.57, y, ZR + .01), (-.55, y, zr), (.55, y, zr), (.57, y, ZR + .01)], .012)
    for x in np.linspace(-.42, .42, 5): rail([(x, -.06, zr + .015), (x, .80, zr + .015)], .009)
    box((.26, .20, zr + .11), (.42, .40, .18), 'canvas', .035, seg=3); box((.26, .62, zr + .10), (.34, .22, .16), 'dark', .02); rail([(.04, .20, zr + .02), (.05, .20, zr + .21), (.47, .20, zr + .21), (.48, .20, zr + .02)], .006, 'fabric')
    lathe([(.17, -.07), (.22, -.085), (.285, -.075), (.30, -.03), (.30, .03), (.285, .075), (.22, .085), (.17, .07)], (-.24, .38, zr + .11), (0, 0, 1), 'tire', 32); lathe([(0, -.03), (.15, -.03), (.18, -.06), (.18, .06), (.15, .04), (0, .04)], (-.24, .38, zr + .11), (0, 0, 1), 'steel', 24)
    for x in np.linspace(-.5, .5, 7): rail([(x * 1.18, RB + .03, Z0 + .05), (x, RT + .07, ZR - .02)], .005, 'steel')
    for v in (.25, .5, .75): rail([(-.62 + v * .1, RB + .035 + (RT - RB + .04) * v, Z0 + .05 + (ZR - Z0 - .07) * v), (.62 - v * .1, RB + .035 + (RT - RB + .04) * v, Z0 + .05 + (ZR - Z0 - .07) * v)], .005, 'steel')
    box((.86, -.56, .95), (.14, .07, .10), 'chrome', .025, (0, 0, -.1), True, seg=3); rail([(.76, -.60, .89), (.84, -.57, .93)], .009, 'trim', True); tube([(.70, -.85, .88), (.72, -.70, 1.3), (.72, -.52, 1.72)], .003, 'dark', 5)
    box((.80, .02, .27), (.05, 1.5, .10), 'trim', .015, mirror=True); box((0, 0, .27), (1.3, 3.5, .06), 'dark', .02); rail([(-.42, .3, .20), (-.46, 1.1, .20), (-.46, 2.12, .22)], .022); lathe([(.024, 0), (.032, 0), (.032, .08), (.02, .08), (.02, 0)], (-.46, 2.08, .22), (0, 1, 0), 'chrome', 14); box((-.46, 1.62, .21), (.2, .4, .10), 'steel', .04)
    for y in (FA, RA): cyl((-.62, y, .31), (.62, y, .31), .028, 'dark', 8)
    cur = 'wheel'; T = .19
    lathe([(.185, -T / 2 + .015), (.21, -T / 2), (.275, -T / 2 + .003), (.298, -T / 2 + .02), (.304, 0), (.298, T / 2 - .02), (.275, T / 2 - .003), (.21, T / 2), (.185, T / 2 - .015)], (0, 0, 0), (1, 0, 0), 'tire', 48); tread(T, .304, 40, ((-.066, .036, 0, .030, .2), (-.022, .034, .5, .034, -.3), (.022, .034, .5, .034, .3), (.066, .036, 0, .030, -.2)), .014)
    lathe([(.186, -T / 2 + .015), (.194, -T / 2 + .006), (.165, 0), (.17, T / 2 - .045), (.194, T / 2 - .008), (.198, T / 2), (.186, T / 2 - .004), (.17, T / 2 - .025), (.12, T / 2 - .045), (.075, T / 2 - .03), (.07, T / 2 - .005), (.05, T / 2 + .012), (0, T / 2 + .016)], (0, 0, 0), (1, 0, 0), 'chrome', 40)
    for i in range(12): a = i * math.pi / 6; box((T / 2 - .036, .146 * math.cos(a), .146 * math.sin(a)), (.012, .034, .020), 'dark', .004, (a, 0, 0))
    for i in range(4): a = i * math.pi / 2 + .4; cyl((T / 2 - .02, .088 * math.cos(a), .088 * math.sin(a)), (T / 2 - .004, .088 * math.cos(a), .088 * math.sin(a)), .010, 'steel', 6)
    lathe([(0, -.02), (.12, -.02), (.12, 0), (0, 0)], (-.02, 0, 0), (1, 0, 0), 'steel', 24)
    return dict(axles=[FA, RA], wheelRadius=WR, track=.70, steer=[.33, .92, .32], lamps=[.56, .645, 2.10], tail=[.5, .655, 2.1], roof=[0, 1.44, -.18], bumper=[.42, 2.16], half=[.86, 2.12], pipe=[-.46, .22, 2.16], steers=1), (0, 2.6)

def apc():
    global cur
    ST = [(-2.72, .42, 1.00, .84, 1.06, .80, 1.10), (-2.10, .72, .56, 1.14, 1.10, .96, 1.40), (-1.42, .76, .50, 1.17, 1.10, .90, 1.70), (1.80, .76, .50, 1.17, 1.10, .90, 1.70), (2.34, .72, .56, 1.13, 1.10, .88, 1.63), (2.58, .66, .80, 1.05, 1.08, .84, 1.40)]
    bm = bmesh.new(); L = [[bm.verts.new((s * x, y, z)) for s, x, z in ((1, 0, zb), (1, xb, zb), (1, xm, zm), (1, xt, zt), (1, 0, zt), (-1, xt, zt), (-1, xm, zm), (-1, xb, zb))] for y, xb, zb, xm, zm, xt, zt in ST]
    for a, b in zip(L, L[1:]):
        for i in range(8): bm.faces.new((a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i]))
    bm.faces.new(L[0]); bm.faces.new(L[-1]); bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 1.0], cuts=3, use_grid_fill=True); add(bm, 'paint', .018, 2, 12)
    hx = lambda y, z: float(np.interp(z, [.5, 1.10, 1.70], [np.interp(y, [s[0] for s in ST], [s[k] for s in ST]) for k in (1, 3, 5)]))
    WY = (-1.76, -.74, .60, 1.62)
    # fenders over the wheels, with ribs
    for y0, y1 in ((-2.34, -.18), (.04, 2.22)):
        box((1.10, (y0 + y1) / 2, 1.055), (.34, y1 - y0, .035), 'paint', .01, mirror=True); box((1.262, (y0 + y1) / 2, 1.03), (.015, y1 - y0, .08), 'paint', .005, mirror=True)
        for y in (y0, y1): box((1.10, y + (.09 if y == y0 else -.09) * -1, .98), (.33, .20, .02), 'trim', .005, ((.75 if y == y0 else -.75), 0, 0), True)
    for i in range(4): y = WY[i]; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=.50, radius2=.50, depth=.05); add(bm, 'dark', at=Matrix.Translation((.785, y, .60)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'), mirror=True)
    # appliqué plates, weld seams, bolts
    def plate(y0, y1, z0, z1, t=.028, m='paint'):
        bm = bmesh.new(); vs = [bm.verts.new((hx(y, z) + o, y, z)) for o in (.004, t) for y, z in ((y0, z0), (y1, z0), (y1, z1), (y0, z1))]
        for q in ((0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): bm.faces.new([vs[i] for i in q])
        add(bm, m, .007, 2, mirror=True); n = Vector((1, 0, .4)).normalized(); bolts([(hx(y, z) + t - .002, y, z) for y in (y0 + .05, y1 - .05) for z in (z0 + .05, z1 - .05)], n)
    plate(-1.36, -.55, 1.16, 1.62); plate(-.50, .02, 1.14, 1.64, .036); plate(.07, .86, 1.16, 1.62); plate(.91, 1.74, 1.16, 1.62)
    for y in (-.95, .45, 1.32): lathe([(0, .02), (.055, .02), (.07, .012), (.07, 0)], (hx(y, 1.42) + .026, y, 1.42), (1, 0, .42), 'steel', 18, True); lathe([(0, .03), (.025, .03), (.025, .018)], (hx(y, 1.42) + .026, y, 1.42), (1, 0, .42), 'dark', 12, True)
    box((hx(-.24, 1.38) + .05, -.24, 1.40), (.02, .20, .03), 'steel', .008, (0, .42, 0), True)
    for y in (-.46, -.02): cyl((hx(y, 1.25) + .035, y, 1.22), (hx(y, 1.30) + .035, y, 1.31), .016, 'steel', 8, mirror=True)
    # bow: wave board, driver's visor, hatches, lamps behind bars
    box((0, -2.40, 1.265), (1.50, .56, .035), 'paint', .012, (.47, 0, 0)); 
    for x in (-.5, 0, .5): box((x, -2.41, 1.292), (.04, .52, .025), 'trim', .006, (.47, 0, 0))
    bolts([(x, y, 1.62 - (y + 1.62) * -.44) for x in (.25, .55, .8) for y in (-1.98, -1.52)], (0, -.4, .9))
    for x in (.42,):
        y, z = -1.78, 1.555; box((x, y, z), (.50, .05, .20), 'trim', .012, (-1.15, 0, 0), True); box((x, y - .014, z + .016), (.42, .03, .13), 'glass', .004, (-1.15, 0, 0), True); box((x, y + .13, z + .115), (.54, .16, .02), 'paint', .006, (.42, 0, 0), True)
    for x in (.40,): lathe([(0, .05), (.22, .05), (.26, .035), (.27, 0)], (x, -1.10, 1.70), (0, 0, 1), 'paint', 28, True); rail([(x - .08, -1.10, 1.745), (x - .08, -1.10, 1.79), (x + .08, -1.10, 1.79), (x + .08, -1.10, 1.745)], .010, mirror=True); [box((x + dx, -1.36, 1.735), (.12, .07, .07), 'dark', .01, mirror=True) for dx in (-.15, .0, .15)]
    for y in (1.05, 1.55): box((.42, y, 1.715), (.62, .40, .035), 'paint', .015, mirror=True); rail([(.30, y - .1, 1.73), (.30, y - .1, 1.775), (.30, y + .1, 1.775), (.30, y + .1, 1.73)], .010, mirror=True); [cyl((.72, y + d - .04, 1.725), (.72, y + d + .04, 1.725), .018, 'steel', 8, mirror=True) for d in (-.12, .12)]
    lathe([(.40, 0), (.44, .0), (.44, .05), (.40, .06), (.0, .06)], (0, -.28, 1.695), (0, 0, 1), 'steel', 36); bolts([(.42 * math.cos(a), -.28 + .42 * math.sin(a), 1.75) for a in np.linspace(0, 2 * math.pi, 18, endpoint=False)], (0, 0, 1), .012, .012, False)
    for x in (.86,):
        box((x, -2.36, 1.17), (.26, .16, .16), 'dark', .03, mirror=True, seg=3); lamp(x, -2.445, 1.17, .075); rail([(x - .13, -2.46, 1.08), (x - .13, -2.51, 1.17), (x - .13, -2.46, 1.27)], .009, mirror=True); rail([(x + .13, -2.46, 1.08), (x + .13, -2.51, 1.17), (x + .13, -2.46, 1.27)], .009, mirror=True)
        for z in (1.13, 1.21): rail([(x - .13, -2.505, z), (x + .13, -2.505, z)], .007, mirror=True)
        box((x + .19, -2.36, 1.18), (.06, .06, .07), 'amber', .012, mirror=True)
    for x in (.50,): rail([(x - .045, -2.66, .98), (x - .045, -2.76, .96), (x + .045, -2.76, .96), (x + .045, -2.66, .98)], .018, 'red', True); rail([(x - .045, 2.56, .90), (x - .045, 2.66, .88), (x + .045, 2.66, .88), (x + .045, 2.56, .90)], .018, 'red', True)
    box((0, -2.70, .90), (1.5, .05, .20), 'steel', .015, (.35, 0, 0)); cyl((-.16, -2.70, 1.0), (.16, -2.70, 1.0), .05, 'steel', 18)
    # sides: tools, cans, cable, rails
    for y in (-1.3, .05, 1.5): cyl((.94, y, 1.70), (.94, y, 1.80), .010, 'steel', 6, mirror=True)
    rail([(.94, -1.3, 1.80), (.94, 1.5, 1.80)], .012, mirror=True); cyl((1.05, .20, 1.13), (1.05, 1.30, 1.13), .016, 'canvas', 8); box((1.05, .05, 1.14), (.16, .24, .02), 'steel', .008)
    for i, y in enumerate((-1.18, -.96)): box((-1.09, y, 1.25), (.13, .19, .30), 'red' if i else 'canvas', .03, seg=3); rail([(-1.09, y - .05, 1.40), (-1.09, y - .05, 1.44), (-1.09, y + .05, 1.44), (-1.09, y + .05, 1.40)], .010, 'trim')
    for k in range(3): tube([(-1.02 - .025 * k, .2, 1.20 + .05 * k), (-1.02 - .025 * k, 1.5, 1.20 + .05 * k)], .012, 'steel', 8)
    lathe([(p * .15 + .10, -.09 + .18 * q) for p, q in ((0, 0), (.9, 0), (1, .2), (1, .8), (.9, 1), (0, 1))], (-.30, 2.02, 1.76), (0, 0, 1), 'canvas', 20); box((.05, .52, 1.80), (.66, .34, .18), 'canvas', .06, seg=3); box((-.52, .52, 1.79), (.32, .36, .17), 'dark', .02); rail([(-.15, .52, 1.70), (-.14, .52, 1.90), (.24, .52, 1.90), (.25, .52, 1.70)], .006, 'fabric')
    # stern: grilles, exhausts, lamps, ladder
    for x in (.40,):
        box((x, 2.12, 1.705), (.55, .34, .03), 'dark', .008, (-.13, 0, 0), True); [box((x, 1.99 + i * .045, 1.728 - i * .006), (.52, .014, .03), 'steel', .003, (.5, 0, 0), True) for i in range(7)]
        rail([(.93, 1.70, 1.42), (1.00, 1.85, 1.44), (1.00, 2.45, 1.44)], .045, mirror=True); lathe([(.05, 0), (.062, 0), (.062, .16), (.042, .16), (.042, 0)], (1.0, 2.38, 1.44), (0, 1, 0), 'steel', 16, True); box((1.0, 2.05, 1.44), (.17, .42, .17), 'steel', .06, mirror=True, seg=3)
    for z, m in ((1.30, 'tail'), (1.18, 'amber')): lathe([(0, .03), (.03, .028), (.045, .018), (.05, 0)], (.70, 2.585, z - .06), (0, 1, 0), m, 18, True)
    box((.30, 2.59, 1.24), (.46, .012, .11), 'plate', .004); 
    for i in range(4): rail([(-.42, 2.60 - i * .05 * (i > 1), .86 + i * .2), (-.42, 2.66 - i * .05 * (i > 1), .86 + i * .2), (-.12, 2.66 - i * .05 * (i > 1), .86 + i * .2), (-.12, 2.60 - i * .05 * (i > 1), .86 + i * .2)], .011)
    tube([(-.80, 1.9, 1.62), (-.80, 1.95, 2.4), (-.80, 2.15, 3.1)], .006, 'dark', 5); tube([(.80, 1.75, 1.62), (.80, 1.8, 2.2), (.80, 1.95, 2.7)], .005, 'dark', 5); box((.80, -1.95, 1.50), (.05, .05, .14), 'trim', .01, mirror=True); box((1.10, -1.92, 1.60), (.17, .05, .22), 'trim', .02, mirror=True, seg=3); quad([(1.02, -1.892, 1.50), (1.18, -1.892, 1.50), (1.18, -1.892, 1.70), (1.02, -1.892, 1.70)], 'chrome', True)
    box((0, 0, .50), (1.3, 4.0, .10), 'dark', .03)
    for y in WY: cyl((.60, y, .48), (.92, y, .46), .06, 'dark', 12, mirror=True); cyl((.80, y + .10, .52), (.80, y + .03, .98), .04, 'steel', 10, mirror=True)
    cur = 'wheel'; T = .32
    lathe([(.25, -T / 2 + .02), (.29, -T / 2), (.39, -T / 2 + .006), (.43, -T / 2 + .04), (.44, 0), (.43, T / 2 - .04), (.39, T / 2 - .006), (.29, T / 2), (.25, T / 2 - .02)], (0, 0, 0), (1, 0, 0), 'tire', 44); tread(T, .44, 20, ((-.078, .165, 0, .050, .55), (.078, .165, .5, .050, -.55)), .045)
    lathe([(.25, -T / 2 + .02), (.255, 0), (.262, T / 2 - .012), (.25, T / 2 - .006), (.235, T / 2 - .05), (.17, T / 2 - .10), (.12, T / 2 - .06), (.11, T / 2 - .01), (.08, T / 2 + .02), (0, T / 2 + .025)], (0, 0, 0), (1, 0, 0), 'paint', 36)
    for i in range(10): a = i * math.pi / 5; cyl((T / 2 - .075, .15 * math.cos(a), .15 * math.sin(a)), (T / 2 - .045, .15 * math.cos(a), .15 * math.sin(a)), .013, 'steel', 6)
    for i in range(12): a = i * math.pi / 6; cyl((T / 2 - .012, .225 * math.cos(a), .225 * math.sin(a)), (T / 2 + .004, .225 * math.cos(a), .225 * math.sin(a)), .009, 'steel', 6)
    lathe([(0, -.05), (.20, -.05), (.20, -.02), (0, -.02)], (-.02, 0, 0), (1, 0, 0), 'dark', 24); cur = 'steer'; cyl((0, 0, -.01), (0, 0, .01), .05, 'dark', 8); cur = 'body'
    return dict(axles=list(WY), wheelRadius=.46, track=1.0, steer=[.42, 1.3, 1.5], lamps=[.86, 1.17, 2.5], tail=[.7, 1.2, 2.6], roof=[0, 1.755, .28], bumper=[.92, 2.74], half=[1.2, 2.66], pipe=[1.0, 1.44, 2.55], steers=2), (0, 3.4)

INFO, VIEW = {'saloon': saloon, 'apc': apc}[KIND]()
dg = bpy.context.evaluated_depsgraph_get(); dg.update()
def collect(name):
    P, Nn, Mi = [], [], []
    for ob in groups[name]:
        ev = ob.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles(); co = np.array([v.co[:] for v in me.vertices]); cn = np.array([n.vector[:] for n in me.corner_normals]); mi = [p.material_index for p in me.polygons]
        for t in me.loop_triangles:
            c = co[list(t.vertices)]
            if np.linalg.norm(np.cross(c[1] - c[0], c[2] - c[0])) < 1e-9: continue
            P.append(c); Nn.append(cn[list(t.loops)]); Mi.append(mi[t.polygon_index])
        ev.to_mesh_clear()
    return np.array(P), np.array(Nn), np.array(Mi)
raw = {k: collect(k) for k in groups}; UNIT = 9000
bp = raw['body'][0]; tree = BVHTree.FromPolygons(bp.reshape(-1, 3).tolist(), np.arange(len(bp) * 3).reshape(-1, 3).tolist())
g = np.random.default_rng(0); dirs = g.normal(size=(28, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); dirs = [Vector(d) for d in dirs]
blob = b''; meta = {'materials': M, 'unit': UNIT, 'parts': {}, **INFO}
for name, (P, N, m) in raw.items():
    o = np.argsort(m, kind='stable'); P, N, m = P[o], N[o], m[o]; v = np.concatenate([P.reshape(-1, 3), N.reshape(-1, 3), np.repeat(m, 3)[:, None]], 1)
    _, ui, inv = np.unique(np.round(v * np.array([5000] * 3 + [60] * 3 + [1])).astype(int), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); u = v[ui]; ao = np.ones(len(u))
    if name == 'body':
        for i, q in enumerate(u):
            n = Vector(q[3:6]); p = Vector(q[:3]) + n * .006; h = t = 0
            for d in dirs:
                c = d.dot(n)
                if c > .05:
                    t += c
                    if tree.ray_cast(p, d, .45)[0]: h += c
                    elif d.z < 0: h += c * min(1, -d.z) * .5
            ao[i] = 1 - h / max(t, 1e-6)
    conv = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    p, n = conv(u[:, :3]), conv(u[:, 3:6]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; idx = inv.reshape(-1, 3)
    def put(a):
        global blob; a = np.ascontiguousarray(a); q = len(blob); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); return q
    gr = []
    for i in range(len(M)):
        w = np.flatnonzero(m == i)
        if len(w): gr.append([i, int(w[0] * 3), int(len(w) * 3)])
    meta['parts'][name] = dict(nv=len(p), ni=int(idx.size), pos=put(np.round(p * UNIT).astype('<i2')), nor=put(np.concatenate([np.round(n * 127), np.round(ao * 127)[:, None]], 1).astype('i1')), idx=put(idx.astype('<u4')), groups=gr); print(name, len(p), 'verts', len(idx), 'tris', p.min(0).round(2), p.max(0).round(2))
open(f'{OUT}/{KIND}.bin', 'wb').write(blob); json.dump(meta, open(f'{OUT}/{KIND}.json', 'w'), separators=(',', ':')); print(len(blob), 'bytes')
if len(sys.argv) > 3:
    col = dict(paint=(.16, .2, .13), trim=(.02, .02, .022), steel=(.12, .12, .13), chrome=(.7, .7, .72), glass=(.02, .03, .03), lamp=(.9, .9, .85), tail=(.6, .01, .01), amber=(.9, .3, .02), tire=(.015, .015, .015), fabric=(.12, .1, .08), canvas=(.3, .26, .16), red=(.35, .03, .02), led=(.9, .95, 1), plate=(.8, .8, .75), dark=(.012, .012, .014))
    for mt in mats:
        mt.use_nodes = True; b = mt.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col[mt.name], 1); b.inputs['Roughness'].default_value = dict(paint=.3, chrome=.15, glass=.05, steel=.4).get(mt.name, .6); b.inputs['Metallic'].default_value = dict(chrome=1, steel=.8).get(mt.name, 0)
        if mt.name == 'glass': b.inputs['Alpha'].default_value = .45
    S = bpy.context.scene
    for ob in groups['wheel']:
        for y in INFO['axles']:
            for s in (1, -1): o2 = ob.copy(); S.collection.objects.link(o2); o2.matrix_world = Matrix.Translation((INFO['track'] * s, y, INFO['wheelRadius'])) @ Matrix.Rotation(0 if s > 0 else math.pi, 4, 'Z')
        ob.hide_render = True
    for ob in groups['steer']: ob.matrix_world = Matrix.Translation((INFO['steer'][0], -INFO['steer'][2], INFO['steer'][1])) @ Matrix.Rotation(1.1, 4, 'X')
    bm = bmesh.new(); bmesh.ops.create_grid(bm, size=20); me = bpy.data.meshes.new('g'); bm.to_mesh(me); S.collection.objects.link(bpy.data.objects.new('g', me)); w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .75, 1)
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3; sun.data.angle = .3; sun.rotation_euler = (.8, .2, -.6); S.collection.objects.link(sun); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; cam.data.lens = 50
    S.render.engine = 'CYCLES'; S.cycles.samples = 16; S.render.resolution_x = 900; S.render.resolution_y = 560; k = 1.0 if KIND == 'saloon' else 1.3
    for i, l in enumerate(((4.0 * k, -5.0 * k, 2.2 * k), (-3.8 * k, 5.4 * k, 2.5 * k))):
        cam.location = l; cam.rotation_euler = (Vector((0, 0, .75 * k)) - Vector(l)).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = f'{sys.argv[3]}{i}.png'; bpy.ops.render.render(write_still=True)
