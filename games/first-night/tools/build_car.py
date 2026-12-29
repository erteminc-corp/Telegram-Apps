"""Models the survivor's off-road SUV (original design) and writes car.bin/json.
usage: python build_car.py <out dir> [preview prefix]"""
import sys, json, math
import numpy as np, bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
OUT = sys.argv[1]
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

FA, RA, WR, AR = -1.38, 1.34, .40, .50   # axles, wheel radius, arch radius
BELT = 1.13
def side(y, z):
    """half-width of the body skin"""
    x = .885
    x -= .055 * max(0, (z - .98) / .15)**2 * .6          # shoulder rolls in
    x -= .05 * max(0, (.62 - z) / .3)**1.5               # sill tucks under
    x += .012 * math.exp(-((z - .93) / .035)**2)         # swage line
    x -= .075 * max(0, (-1.55 - y) / .7)**2 + .05 * max(0, (y - 1.7) / .55)**2
    return x
def arch(yc, a0, a1, n=18): return [(yc + AR * math.cos(a), .42 + AR * math.sin(a)) for a in np.linspace(a0, a1, n)]
lo = .40
aa = math.asin((lo - .42) / AR)
prof = [(-2.12, .50), (-2.14, .60), (-2.15, .98), (-2.10, 1.055), (-1.6, 1.10), (-.86, 1.15), (-.74, BELT + .03), (2.08, BELT + .03), (2.13, 1.05), (2.13, .52), (2.06, lo + .06)]
prof += arch(RA, aa, math.pi - aa) + arch(FA, aa, math.pi - aa)
bm = bmesh.new(); f = bm.faces.new([bm.verts.new((1, y, z)) for y, z in prof])
ex = bmesh.ops.extrude_face_region(bm, geom=[f]); [setattr(v.co, 'x', -1) for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)]
for z in (.5, .56, .62, .72, .82, .88, .90, .93, .96, .99, 1.04, 1.09, 1.12): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1))
for y in (-2.0, -1.85, -1.7, -1.55, -.6, 0, .6, 1.7, 1.85, 2.0): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, y, 0), plane_no=(0, 1, 0))
for x in (-.6, -.3, 0, .3, .6): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(x, 0, 0), plane_no=(1, 0, 0))
for v in bm.verts:
    y, z = v.co.y, v.co.z; w = side(y, z); u = v.co.x; v.co.x = u * w
    if z > 1.0 and y < -.86: v.co.z += .022 * (1 - min(1, abs(u) * 1.1)**4)       # domed bonnet
    if y < -2.05: v.co.y -= .05 * (1 - u * u)                                    # curved nose
    if y > 2.05: v.co.y += .02 * (1 - u * u)
add(bm, 'paint', .022, 3, 38)
def strip(pts, w=.007, mat='dark', off=.0025):
    """panel gap following the body side"""
    bm = bmesh.new(); Q = []
    for (y0, z0), (y1, z1) in zip(pts, pts[1:]):
        n = max(2, int(math.hypot(y1 - y0, z1 - z0) / .05)); Q += [(y0 + (y1 - y0) * i / n, z0 + (z1 - z0) * i / n) for i in range(n)]
    Q.append(pts[-1]); L = []
    for i, (y, z) in enumerate(Q):
        a, b = Q[max(0, i - 1)], Q[min(len(Q) - 1, i + 1)]; dy, dz = b[0] - a[0], b[1] - a[1]; l = math.hypot(dy, dz) or 1; ny, nz = -dz / l * w / 2, dy / l * w / 2
        L.append([bm.verts.new((side(y + s * ny, z + s * nz) + off, y + s * ny, z + s * nz)) for s in (-1, 1)])
    for a, b in zip(L, L[1:]): bm.faces.new((a[0], a[1], b[1], b[0]))
    add(bm, mat, mirror=True)
# doors, wings, fuel flap
strip([(-.70, 1.14), (-.70, .56), (-.62, .47), (.27, .47), (.27, 1.14)]); strip([(.31, 1.14), (.31, .47), (.72, .47), (.80, .62), (.93, .86), (1.1, .97), (1.13, 1.14)])
strip([(-.78, 1.1), (-.80, .75)]); strip([(1.52, 1.02), (1.72, 1.02), (1.72, .84), (1.52, .84), (1.52, 1.02)], .005)
# rubbing strip and door handles, hinges
for a, b in ((-.68, .25), (.33, .78)): box((side(0, .74) + .012, (a + b) / 2, .74), (.03, b - a, .055), 'trim', .01, mirror=True)
for y in (.14, .98):
    box((side(y, 1.03) + .004, y, 1.035), (.012, .20, .06), 'dark', .005, mirror=True); box((side(y, 1.03) + .026, y, 1.037), (.018, .17, .026), 'trim', .008, mirror=True)
for y in (-.70, .29):
    for z in (.62, .98): cyl((side(y, z) + .008, y - .03, z - .035), (side(y, z) + .008, y - .03, z + .035), .013, 'trim', 10, mirror=True)
# flares
for yc in (FA, RA):
    bm = bmesh.new(); R = []
    for a in np.linspace(-.12, math.pi + .12, 30):
        row = []
        for dr, dx in ((-.012, -.05), (-.012, .055), (.02, .068), (.062, .05), (.085, .004), (.085, -.03)):
            y, z = yc + (AR + dr) * math.cos(a), .42 + (AR + dr) * math.sin(a); row.append(bm.verts.new((side(max(-1.9, min(1.9, y)), .8) + dx, y, z)))
        R.append(row)
    for a, b in zip(R, R[1:]):
        for i in range(5): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    add(bm, 'trim', mirror=True)
    for a in np.linspace(.15, math.pi - .15, 8): cyl((side(yc, .8) + .05, yc + (AR + .04) * math.cos(a), .42 + (AR + .04) * math.sin(a)), (side(yc, .8) + .066, yc + (AR + .04) * math.cos(a), .42 + (AR + .04) * math.sin(a)), .009, 'steel', 6, mirror=True)
    # wheel well
    bm = bmesh.new(); R = []
    for a in np.linspace(-.1, math.pi + .1, 16): R.append([bm.verts.new((x, yc + (AR + .004) * math.cos(a), .42 + (AR + .004) * math.sin(a))) for x in (.35, .87)])
    for a, b in zip(R, R[1:]): bm.faces.new((a[0], b[0], b[1], a[1]))
    add(bm, 'dark', mirror=True)
# bonnet seams, bulge, vents, latches
for x in (.66,): 
    for i in range(24):
        y0, y1 = -2.02 + i * .0508, -2.02 + (i + 1) * .0508
        zf = lambda y: float(np.interp(y, [-2.10, -1.6, -.86], [1.055, 1.10, 1.15])) + .022 * (1 - (x / side(y, 1.05) * 1.1)**4) + .003
        quad([(x, y0, zf(y0)), (x + .008, y0, zf(y0)), (x + .008, y1, zf(y1)), (x, y1, zf(y1))], 'dark', True)
box((0, -1.42, 1.135), (.62, .86, .05), 'paint', .022, (.055, 0, 0), taper=.86, seg=3)
for i in range(6): box((.42, -1.28 + i * .055, 1.137 + i * .0045), (.17, .022, .02), 'trim', .004, (.5, 0, 0), True)
for y in (-1.98,): box((.5, y, 1.09), (.045, .09, .025), 'steel', .006, (.08, 0, 0), True)
box((0, -.80, 1.158), (1.36, .11, .018), 'trim', .006)       # scuttle grille
for i in range(22): box((-.62 + i * .059, -.80, 1.169), (.03, .08, .008), 'dark', 0)
# --- cabin
YB, YT, ZR = -.76, -.44, 1.80; RB, RT = 2.08, 1.98; XB, XT = .835, .735
wx = lambda z: XB + (XT - XB) * (z - BELT) / (ZR - BELT)
def pillar(a, b, w, d, mat='paint'):
    a, b = Vector(a), Vector(b); m = (b - a); bm = bmesh.new(); 
    vs = [[bm.verts.new((p.x + sx * w / 2, p.y + sy * d / 2, p.z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for p in (a, b)]
    for i in range(4): bm.faces.new((vs[0][i], vs[0][(i + 1) % 4], vs[1][(i + 1) % 4], vs[1][i]))
    bm.faces.new(vs[0]); bm.faces.new(vs[1]); add(bm, mat, .014, 3, mirror=True)
Z0 = BELT
pillar((XB - .03, YB + .02, Z0), (XT - .03, YT, ZR), .07, .085); pillar((XB - .03, .29, Z0), (XT - .03, .29, ZR), .055, .11, 'trim')
pillar((XB - .03, 1.13, Z0), (XT - .03, 1.13, ZR), .06, .13); pillar((XB - .035, RB - .07, Z0), (XT - .035, RT - .06, ZR), .08, .15)
def pane(y0, y1, yt0, yt1): 
    a, b = Z0 + .02, ZR - .02; o = -.028; quad([(wx(a) + o, y0, a), (wx(a) + o, y1, a), (wx(b) + o, yt1, b), (wx(b) + o, yt0, b)], 'glass', True)
    e = .011; tube([(wx(a + e) - .012, y0 + e, a + e), (wx(a + e) - .012, y1 - e, a + e), (wx(b - e) - .012, yt1 - e, b - e), (wx(b - e) - .012, yt0 + e, b - e)], .012, 'trim', 6, True, True, .03)
pane(YB + .08, .235, YT + .05, .235); pane(.345, 1.065, .345, 1.065); pane(1.195, RB - .145, 1.195, RT - .135)
zs = np.linspace(0, 1, 7); 
def screen(yb, yt, zb, zt, hb, ht, bow):
    bm = bmesh.new(); G = []
    for v in np.linspace(0, 1, 5): G.append([bm.verts.new(((hb + (ht - hb) * v) * u, yb + (yt - yb) * v + bow * (1 - u * u), zb + (zt - zb) * v)) for u in np.linspace(-1, 1, 11)])
    for a, b in zip(G, G[1:]):
        for i in range(10): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    add(bm, 'glass'); tube([(-hb, yb, zb), *[(hb * u, yb + bow * (1 - u * u), zb) for u in (-.5, 0, .5)], (hb, yb, zb), (ht, yt, zt), *[(ht * u, yt + bow * (1 - u * u), zt) for u in (.5, 0, -.5)], (-ht, yt, zt)], .014, 'trim', 6, False, True, .04)
screen(YB - .015, YT - .02, Z0 + .035, ZR - .025, XB - .07, XT - .07, -.035); screen(RB + .005, RT + .015, Z0 + .10, ZR - .05, XB - .13, XT - .12, .01)
# roof
bm = bmesh.new(); G = []
for v in np.linspace(0, 1, 13):
    G.append([bm.verts.new((XT * u * 1.012, YT - .03 + (RT + .06 - YT) * v, ZR + .055 * (1 - abs(u)**3.2) + .02 * math.sin(math.pi * v) + (.010 if (i := int(round((u + 1) * 10))) % 4 == 2 and .08 < v < .95 else 0))) for u in np.linspace(-1, 1, 21)])
for a, b in zip(G, G[1:]):
    for i in range(20): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
ob = add(bm, 'paint'); md = ob.modifiers.new('s', 'SOLIDIFY'); md.thickness = .045; md.offset = -1; md = ob.modifiers.new('b', 'BEVEL'); md.width = .012; md.segments = 2; md.angle_limit = .6
tube([(XT + .012, YT - .02, ZR + .004), (XT + .012, RT + .02, ZR + .004)], .012, 'trim', 6, True)
# --- interior
box((0, .5, .72), (1.5, 2.6, .05), 'fabric', .01); box((0, -.62, 1.06), (1.5, .34, .26), 'dark', .06, seg=3); box((.36, -.52, 1.2), (.36, .2, .08), 'dark', .03)
for x in (-.38, .38):
    box((x, .02, .88), (.5, .5, .17), 'fabric', .05, seg=3); box((x, .30, 1.2), (.48, .15, .62), 'fabric', .05, (-.17, 0, 0), seg=3); box((x, .37, 1.58), (.25, .09, .17), 'fabric', .035, (-.12, 0, 0), seg=3)
box((0, .92, .88), (1.36, .48, .17), 'fabric', .05); box((0, 1.17, 1.2), (1.36, .14, .58), 'fabric', .05, (-.15, 0, 0))
box((0, .0, .86), (.2, .8, .16), 'dark', .03); cyl((0, -.18, .93), (.01, -.2, 1.1), .012, 'steel', 8); lathe([(0, -.03), (.025, -.02), (.03, 0), (.02, .025), (0, .03)], (.01, -.2, 1.11), (0, 0, 1), 'dark', 10)
cur = 'steer'; sw = Matrix.Translation((.38, -.33, 1.19)) 
bm = bmesh.new(); R = []
for i in range(28):
    a = 2 * math.pi * i / 28; R.append([bm.verts.new(((.185 + .017 * math.cos(b)) * math.cos(a), (.185 + .017 * math.cos(b)) * math.sin(a), .017 * math.sin(b))) for b in np.linspace(0, 2 * math.pi, 8, endpoint=False)])
for i in range(28):
    for j in range(8): bm.faces.new((R[i][j], R[(i + 1) % 28][j], R[(i + 1) % 28][(j + 1) % 8], R[i][(j + 1) % 8]))
add(bm, 'dark')
for a in (0, math.pi, -math.pi / 2): box((.09 * math.cos(a), .09 * math.sin(a), 0), (.18, .035, .014), 'dark', .005, (0, 0, a))
cyl((0, 0, -.02), (0, 0, .022), .055, 'dark', 16, bevel=.008); cur = 'body'
cyl((.38, -.34, 1.18), (.38, -.6, 1.08), .025, 'dark', 10)
# --- nose: grille, lamps, bumper
box((0, -2.185, .86), (1.02, .035, .27), 'dark', .01); 
for i in range(9): box((-.40 + i * .1, -2.21, .86), (.028, .035, .235), 'trim', .008)
tube([(-.51, -2.205, .73), (.51, -2.205, .73), (.51, -2.205, .99), (-.51, -2.205, .99)], .016, 'chrome', 8, False, True, .05)
for x in (.665,):
    y = -2.155; box((x, y, .865), (.27, .05, .29), 'trim', .03, mirror=True, seg=3)
    lathe([(.0, .0), (.05, .004), (.085, .02), (.105, .045), (.108, .06), (.118, .062), (.12, .045), (.12, .0)], (x, y - .015, .875), (0, -1, 0), 'chrome', 28, True)
    lathe([(0, .068), (.05, .066), (.085, .06), (.106, .05)], (x, y - .015, .875), (0, -1, 0), 'lamp', 28, True)
    lathe([(0, .02), (.028, .03), (.03, .055), (0, .06)], (x, y - .015, .875), (0, -1, 0), 'chrome', 12, True)
    box((x, y - .03, .735), (.2, .03, .04), 'amber', .01, mirror=True)
box((0, -2.29, .565), (1.80, .20, .17), 'steel', .03, seg=3); box((.83, -2.2, .575), (.16, .3, .15), 'steel', .03, (0, 0, -.35), True)
box((0, -2.392, .57), (.52, .012, .11), 'plate', .004); box((0, -2.387, .57), (.55, .012, .135), 'trim', .006)
for x in (.42,): cyl((x, -2.38, .5), (x, -2.38, .5 + .001), .001, 'steel', 6); tube([(x - .035, -2.38, .52), (x - .035, -2.47, .52), (x + .035, -2.47, .52), (x + .035, -2.38, .52)], .014, 'red', 8, True, False, .035)
for x in (.64,):
    lathe([(0, 0), (.055, .005), (.062, .04), (.055, .045)], (x, -2.385, .575), (0, -1, 0), 'trim', 18, True); lathe([(0, .04), (.05, .036)], (x, -2.385, .575), (0, -1, 0), 'lamp', 18, True)
tube([(-.52, -2.33, .62), (-.52, -2.42, .80), (-.46, -2.36, 1.03), (.46, -2.36, 1.03), (.52, -2.42, .80), (.52, -2.33, .62)], .027, 'steel', 12, rnd=.1); tube([(-.51, -2.415, .82), (.51, -2.415, .82)], .02, 'steel', 10)
for x in (.2,): tube([(x, -2.35, .64), (x, -2.425, .82), (x, -2.365, 1.03)], .018, 'steel', 8, True)
cyl((-.15, -2.33, .685), (.15, -2.33, .685), .045, 'steel', 18); 
for i in range(11): lathe([(.046, -.006), (.054, 0), (.046, .006)], (-.13 + i * .026, -2.33, .685), (1, 0, 0), 'chrome', 14)
for x in (.2,): box((x, -2.33, .69), (.09, .13, .13), 'dark', .015, mirror=True)
box((0, -2.2, .47), (1.3, .22, .02), 'steel', .005, (.35, 0, 0))
# --- roof rack, light bar, cargo
zr = 1.955; x0, y0, y1 = .66, -.36, 1.86
tube([(-x0, y0, zr), (x0, y0, zr), (x0, y1, zr), (-x0, y1, zr)], .017, 'trim', 8, False, True, .1); tube([(-x0, y0, zr + .1), (x0, y0, zr + .1), (x0, y1, zr + .1), (-x0, y1, zr + .1)], .014, 'trim', 8, False, True, .1)
for y in np.linspace(y0 + .12, y1 - .12, 6): cyl((x0, y, zr), (x0, y, zr + .1), .010, 'trim', 6, mirror=True)
for y in np.linspace(y0 + .1, y1 - .1, 11): box((0, y, zr), (1.3, .045, .014), 'trim', .004)
for y in (-.2, .75, 1.7): tube([(x0, y, zr), (XT - .01, y, ZR + .03)], .012, 'trim', 6, True)
box((0, y0 - .05, zr + .06), (1.06, .07, .085), 'dark', .012)
for i in range(12): lathe([(0, .012), (.024, .014), (.031, .03)], (-.473 + i * .086, y0 - .08, zr + .06), (0, -1, 0), 'led', 12)
quad([(-.515, y0 - .1, zr + .03), (.515, y0 - .1, zr + .03), (.515, y0 - .1, zr + .09), (-.515, y0 - .1, zr + .09)], 'led')
box((-.3, .28, zr + .15), (.56, .74, .27), 'dark', .03, seg=3); box((-.3, .28, zr + .295), (.58, .76, .035), 'trim', .012)
for y in (.05, .5): box((-.3, y, zr + .15), (.575, .035, .285), 'canvas', .004)
for i, y in enumerate((.12, .33)):
    box((.32, y, zr + .19), (.34, .155, .40), 'red', .035, seg=3); box((.32, y - .08, zr + .19), (.2, .012, .25), 'red', .01, (0, .7, 0)); tube([(.23, y, zr + .38), (.23, y, zr + .43), (.38, y, zr + .43), (.38, y, zr + .38)], .011, 'red', 6); cyl((.45, y, zr + .37), (.47, y, zr + .42), .025, 'trim', 10)
def roll(c, l, r, mat):
    p = [(0, -l / 2), (r * .5, -l / 2 + .01)] + [(r * (1 + .05 * math.sin(k * 2.1)), -l / 2 + .03 + (l - .06) * k / 12) for k in range(13)] + [(r * .5, l / 2 - .01), (0, l / 2)]
    lathe(p, c, (1, 0, 0), mat, 20)
roll((.02, 1.03, zr + .14), 1.16, .13, 'canvas'); roll((-.05, 1.30, zr + .125), 1.0, .115, 'fabric')
for x in (-.35, .35):
    for y, r in ((1.03, .14), (1.30, .125)): lathe([(r - .004, -.018), (r + .006, -.018), (r + .006, .018), (r - .004, .018)], (x, y, zr + (.14 if y < 1.2 else .125)), (1, 0, 0), 'dark', 20)
# shovel on the rack side, snorkel, aerial
cyl((.70, .55, zr + .06), (.70, 1.55, zr + .06), .014, 'canvas', 8); box((.70, .42, zr + .06), (.02, .26, .19), 'steel', .01, taper=.8)
tube([(-.90, -1.0, 1.0), (-.93, -.92, 1.02), (-.90, -.80, 1.14), (-.80, -.47, 1.82), (-.80, -.47, 1.9)], .034, 'trim', 12); box((-.80, -.50, 1.94), (.09, .13, .12), 'trim', .025, seg=3)
cyl((.80, -1.02, 1.1), (.80, -1.02, 1.16), .014, 'trim', 8); tube([(.80, -1.02, 1.14), (.80, -.9, 1.7), (.80, -.7, 2.25)], .0035, 'dark', 5)
# mirrors, wipers, steps, flaps
box((1.0, -.50, 1.23), (.17, .085, .23), 'trim', .03, (0, 0, -.12), True, seg=3); quad([(.935, -.452, 1.14), (1.07, -.437, 1.14), (1.07, -.437, 1.32), (.935, -.452, 1.32)], 'chrome', True); tube([(.86, -.55, 1.17), (.95, -.52, 1.17)], .016, 'trim', 8, True)
for x in (-.42, .30): tube([(x, YB - .05, Z0 + .06), (x + .2, YB + .0, Z0 + .13), (x + .42, YB + .015, Z0 + .10)], .007, 'dark', 6); box((x + .27, YB + .0, Z0 + .115), (.52, .012, .018), 'dark', .003, (0, .10, 0))
tube([(.87, -.84, .40), (.98, -.78, .37), (.98, .74, .37), (.87, .80, .40)], .034, 'steel', 12, True); box((.95, -.02, .405), (.09, 1.3, .012), 'trim', .004, mirror=True)
for y in np.linspace(-.55, .5, 14): box((.95, y, .415), (.075, .02, .01), 'steel', 0, mirror=True)
for y in (FA + .56, RA + .57): box((.78, y, .36), (.27, .015, .26), 'dark', .004, (.08, 0, 0), True)
# --- tail
for z, m in ((1.0, 'tail'), (.905, 'amber'), (.81, 'tail')): lathe([(0, .028), (.03, .026), (.042, .018), (.046, 0)], (.755, 2.125, z), (0, 1, 0), m, 18, True)
box((.755, 2.12, .905), (.13, .02, .31), 'trim', .012, mirror=True)
box((0, 2.22, .54), (1.76, .17, .15), 'steel', .03, seg=3); box((.55, 2.31, .55), (.14, .012, .05), 'tail', .005, mirror=True); box((-.42, 2.155, .72), (.5, .014, .115), 'plate', .004)
strip2 = [(-.62, 2.137, 1.12), (-.62, 2.137, .62), (.62, 2.137, .62), (.62, 2.137, 1.12)]; tube(strip2, .004, 'dark', 4, rnd=.04)
box((-.52, 2.15, .98), (.15, .03, .035), 'trim', .01); tube([(-.72, 2.13, .72), (-.72, 2.19, .74), (-.67, 2.12, 1.86), (-.67, 1.9, 1.97)], .013, 'steel', 8); tube([(-.46, 2.13, .72), (-.46, 2.19, .74), (-.42, 2.12, 1.86), (-.42, 1.9, 1.97)], .013, 'steel', 8)
for i in range(6): k = i / 5; cyl((-.72 + .05 * k, 2.185 - .06 * k, .84 + .95 * k), (-.46 + .04 * k, 2.185 - .06 * k, .84 + .95 * k), .010, 'steel', 8)
# exhaust, chassis, axles
tube([(-.55, .2, .33), (-.62, 1.0, .33), (-.62, 2.2, .36), (-.62, 2.34, .35)], .03, 'steel', 12); lathe([(.031, 0), (.036, 0), (.036, .06), (.028, .06), (.028, 0)], (-.62, 2.32, .35), (0, 1, 0), 'chrome', 16)
box((0, 0, .47), (1.45, 3.9, .16), 'dark', .02); box((.42, 0, .37), (.09, 4.0, .11), 'dark', .01, mirror=True)
for y in (FA, RA): cyl((-.7, y, .40), (.7, y, .40), .045, 'dark', 10); lathe([(0, -.14), (.09, -.11), (.13, 0), (.09, .11), (0, .14)], (.12, y, .40), (0, 1, 0), 'dark', 14); cyl((.52, y + .08, .42), (.50, y + .02, .95), .035, 'red', 10, mirror=True)
# --- wheel (centre at origin, outer face +X)
cur = 'wheel'; TW = .275
def wheel():
    lathe([(.235, -TW / 2 + .02), (.27, -TW / 2), (.345, -TW / 2 + .004), (.378, -TW / 2 + .03), (.386, -TW / 4), (.388, 0), (.386, TW / 4), (.378, TW / 2 - .03), (.345, TW / 2 - .004), (.27, TW / 2), (.235, TW / 2 - .02)], (0, 0, 0), (1, 0, 0), 'tire', 48)
    N = 30
    for i in range(N):
        a = 2 * math.pi * i / N
        for k, (x, w, da, l) in enumerate(((-.105, .062, 0, .05), (-.036, .056, .5, .046), (.036, .056, 0, .046), (.105, .062, .5, .05))):
            b = a + da * 2 * math.pi / N; m = Matrix.Rotation(b, 4, 'X') @ Matrix.Translation((x, 0, .388)) @ Matrix.Rotation((.35 if k in (1, 2) else 0) * (1 if k == 1 else -1), 4, 'Z')
            bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * w, v.co.y * l, v.co.z * .026))) for v in bm.verts]; add(bm, 'tire', 0, at=m, smooth=False)
        if i % 2 == 0:
            for sx in (-1, 1): bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * .012, v.co.y * .035, v.co.z * .05))) for v in bm.verts]; add(bm, 'tire', 0, at=Matrix.Rotation(a, 4, 'X') @ Matrix.Translation((sx * (TW / 2 - .004), 0, .352)), smooth=False)
    lathe([(.236, -TW / 2 + .02), (.246, -TW / 2 + .008), (.215, -TW / 2 + .03), (.205, 0), (.21, TW / 2 - .05), (.246, TW / 2 - .012), (.25, TW / 2 - .002), (.238, TW / 2 - .004), (.222, TW / 2 - .03)], (0, 0, 0), (1, 0, 0), 'steel', 40)
    for i in range(6):
        a = 2 * math.pi * i / 6
        for da in (-.13, .13):
            bm = bmesh.new(); vs = []
            for (r, w, x0, x1) in ((.045, .030, .02, .066), (.13, .021, .03, .075), (.226, .027, .05, .105)): vs.append([bm.verts.new((x, s * w + r * math.tan(da) * .9, r)) for x, s in ((x0, -1), (x1, -1), (x1, 1), (x0, 1))])
            for p, q in zip(vs, vs[1:]):
                for j in range(4): bm.faces.new((p[j], p[(j + 1) % 4], q[(j + 1) % 4], q[j]))
            add(bm, 'chrome', .006, 2, at=Matrix.Rotation(a, 4, 'X'))
        b = a + math.pi / 6; cyl((.06, .068 * math.cos(b), .068 * math.sin(b)), (.082, .068 * math.cos(b), .068 * math.sin(b)), .011, 'chrome', 6)
    lathe([(0, .108), (.03, .105), (.043, .092), (.048, .05), (.09, .045), (.092, .02)], (0, 0, 0), (1, 0, 0), 'trim', 20)
    lathe([(.0, -.02), (.17, -.02), (.172, -.005), (.17, .01), (.0, .01)], (0, 0, 0), (1, 0, 0), 'steel', 32); box((0, .15, .02), (.09, .07, .12), 'red', .015, seg=2)
wheel()

# --- collect
dg = bpy.context.evaluated_depsgraph_get(); dg.update()
def collect(name, extra=None):
    P, Nn, Mi, T = [], [], [], []; o = 0
    for ob in groups[name]:
        ev = ob.evaluated_get(dg); me = ev.to_mesh(); me.calc_loop_triangles()
        co = np.array([v.co[:] for v in me.vertices]); cn = np.array([n.vector[:] for n in me.corner_normals]); mi = [p.material_index for p in me.polygons]
        for t in me.loop_triangles:
            c = co[list(t.vertices)]
            if np.linalg.norm(np.cross(c[1] - c[0], c[2] - c[0])) < 1e-9: continue
            P.append(c); Nn.append(cn[list(t.loops)]); Mi.append(mi[t.polygon_index])
        ev.to_mesh_clear()
    return np.array(P), np.array(Nn), np.array(Mi)
sys.setrecursionlimit(9999)
raw = {k: collect(k) for k in groups}
# spare wheel on the tail door: a copy of the wheel turned to face backwards
P, N, m = raw['wheel']; Rz = np.array(Matrix.Rotation(math.pi / 2, 3, 'Z')); keep = ~((m == M.index('steel')) & (np.abs(P).max((1, 2)) < .18)) & (m != M.index('red'))
sp = (P[keep] @ Rz.T) * [1, 1, 1] + [.18, 2.30, .93]; B = raw['body']; raw['body'] = (np.concatenate([B[0], sp]), np.concatenate([B[1], N[keep] @ Rz.T]), np.concatenate([B[2], m[keep]]))
# AO
bp = raw['body'][0]; tree = BVHTree.FromPolygons(bp.reshape(-1, 3).tolist(), np.arange(len(bp) * 3).reshape(-1, 3).tolist())
g = np.random.default_rng(0); dirs = g.normal(size=(28, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); dirs = [Vector(d) for d in dirs]
blob = b''; meta = {'materials': M, 'parts': {}, 'axles': [FA, RA], 'wheelRadius': WR, 'track': .80, 'steer': [.38, 1.19, .33]}; tot = 0
for name, (P, N, m) in raw.items():
    o = np.argsort(m, kind='stable'); P, N, m = P[o], N[o], m[o]; v = np.concatenate([P.reshape(-1, 3), N.reshape(-1, 3), np.repeat(m, 3)[:, None]], 1)
    k = np.round(v * [2000] * 3 + 0, 0) if 0 else np.round(v * np.array([5000] * 3 + [60] * 3 + [1])).astype(int); _, ui, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); u = v[ui]
    ao = np.ones(len(u))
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
    gr = []; 
    for i in range(len(M)):
        w = np.flatnonzero(m == i)
        if len(w): gr.append([i, int(w[0] * 3), int(len(w) * 3)])
    meta['parts'][name] = dict(nv=len(p), ni=int(idx.size), pos=put(np.round(p * 12000).astype('<i2')), nor=put(np.concatenate([np.round(n * 127), np.round(ao * 127)[:, None]], 1).astype('i1')), idx=put(idx.astype('<u4')), groups=gr)
    print(name, len(p), 'verts', len(idx), 'tris'); tot += len(idx) * (4 if name == 'wheel' else 1)
print('car total tris', tot, 'bytes', len(blob)); open(f'{OUT}/car.bin', 'wb').write(blob); json.dump(meta, open(f'{OUT}/car.json', 'w'), separators=(',', ':'))
if len(sys.argv) > 2:
    col = dict(paint=(.16, .2, .13), trim=(.02, .02, .022), steel=(.12, .12, .13), chrome=(.7, .7, .72), glass=(.02, .03, .03), lamp=(.9, .9, .85), tail=(.6, .01, .01), amber=(.9, .3, .02), tire=(.015, .015, .015), fabric=(.12, .1, .08), canvas=(.3, .26, .16), red=(.35, .03, .02), led=(.9, .95, 1), plate=(.8, .8, .75), dark=(.012, .012, .014))
    for mt in mats:
        mt.use_nodes = True; b = mt.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col[mt.name], 1); b.inputs['Roughness'].default_value = dict(paint=.3, chrome=.15, glass=.05, steel=.4).get(mt.name, .6); b.inputs['Metallic'].default_value = dict(chrome=1, steel=.8).get(mt.name, 0)
        if mt.name == 'glass': b.inputs['Alpha'].default_value = .45
    S = bpy.context.scene
    for ob in groups['wheel']:
        for i, (x, y, r) in enumerate(((.80, FA, 0), (-.80, FA, math.pi), (.80, RA, 0), (-.80, RA, math.pi))):
            o2 = ob.copy(); S.collection.objects.link(o2); o2.matrix_world = Matrix.Translation((x, y, WR)) @ Matrix.Rotation(r, 4, 'Z')
        ob.matrix_world = Matrix.Translation((.18, 2.30, .93)) @ Matrix.Rotation(math.pi / 2, 4, 'Z')
    for ob in groups['steer']: ob.matrix_world = Matrix.Translation((.38, -.33, 1.19)) @ Matrix.Rotation(1.1, 4, 'X')
    bm = bmesh.new(); bmesh.ops.create_grid(bm, size=20); me = bpy.data.meshes.new('g'); bm.to_mesh(me); S.collection.objects.link(bpy.data.objects.new('g', me))
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .6, .75, 1)
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3; sun.data.angle = .3; sun.rotation_euler = (.8, .2, -.6); S.collection.objects.link(sun)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam; cam.data.lens = 50
    S.render.engine = 'CYCLES'; S.cycles.samples = 20; S.render.resolution_x = 900; S.render.resolution_y = 620
    for i, l in enumerate(((4.2, -5.6, 2.2), (-4.0, 5.8, 2.6))):
        cam.location = l; cam.rotation_euler = (Vector((0, 0, .95)) - Vector(l)).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = f'{sys.argv[2]}{i}.png'; bpy.ops.render.render(write_still=True)
