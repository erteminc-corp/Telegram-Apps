"""Draws the six pictures of the backstory: small Blender scenes made of the game's own cars and people, inked like a comic.

    python build_story.py <page 0-5> <out.jpg> [scale]

Needs bpy, numpy, Pillow and OpenEXR (all from PyPI)."""
import json, math, os, random, sys, tempfile
import bpy, numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__)); MODELS = os.path.join(HERE, "..", "game", "models")
page, out = int(sys.argv[1]), sys.argv[2]; scale = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
R = random.Random(40 + page); bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene
_m = {}


def mat(col, rough=.7, metal=0.0, glow=0.0, noise=0.0):
    k = (tuple(col), rough, metal, glow, noise)
    if k in _m: return _m[k]
    m = bpy.data.materials.new("m"); m.use_nodes = True; t = m.node_tree; p = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    c = (*col, 1); p.inputs["Base Color"].default_value = c; p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
    if glow: p.inputs["Emission Color"].default_value = c; p.inputs["Emission Strength"].default_value = glow
    if noise:
        n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = noise; n.inputs["Detail"].default_value = 6; x = t.nodes.new("ShaderNodeMapRange"); x.inputs["From Min"].default_value = .35; x.inputs["From Max"].default_value = .65; x.inputs["To Min"].default_value = .45; x.inputs["To Max"].default_value = 1.25
        v = t.nodes.new("ShaderNodeVectorMath"); v.operation = "SCALE"; v.inputs[0].default_value = col; g = t.nodes.new("ShaderNodeNewGeometry")
        t.links.new(g.outputs["Position"], n.inputs["Vector"]); t.links.new(n.outputs["Fac"] if "Fac" in n.outputs else n.outputs[0], x.inputs["Value"]); t.links.new(x.outputs["Result"], v.inputs["Scale"]); t.links.new(v.outputs["Vector"], p.inputs["Base Color"])
    _m[k] = m; return m


def mesh(v, f, mats, idx=None, smooth=False, xf=None):
    me = bpy.data.meshes.new("x"); me.from_pydata(v, [], f)
    for q in mats: me.materials.append(q)
    if idx is not None: me.polygons.foreach_set("material_index", idx)
    if smooth: me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.update(); o = bpy.data.objects.new("x", me); S.collection.objects.link(o)
    if xf is not None: o.matrix_world = xf
    return o


def at(x, y, z, yaw=0.0, pitch=0.0, roll=0.0, s=1.0): return Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Rotation(roll, 4, "Y") @ Matrix.Scale(s, 4)


def box(x, y, z, w, d, h, m, yaw=0.0, pitch=0.0, roll=0.0, base=True):
    a, b, c = w / 2, d / 2, h / 2; o = c if base else 0
    v = [(i * a, j * b, k * c + o) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    return mesh(v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], [m], xf=at(x, y, z, yaw, pitch, roll))


def tube(x, y, z, r0, r1, h, m, yaw=0.0, pitch=0.0, n=28, cap=True):
    v = []; f = []
    for i in range(n): a = i * math.tau / n; v += [(math.cos(a) * r0, math.sin(a) * r0, 0), (math.cos(a) * r1, math.sin(a) * r1, h)]
    for i in range(n): j = (i + 1) % n; f.append((i * 2, j * 2, j * 2 + 1, i * 2 + 1))
    if cap: f += [tuple(i * 2 + 1 for i in range(n)), tuple(i * 2 for i in reversed(range(n)))]
    return mesh(v, f, [m], xf=at(x, y, z, yaw, pitch), smooth=False)


def ball(x, y, z, r, m, lump=.0, sub=4):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=(x, y, z), rotation=(R.random() * 6, R.random() * 6, 0)); o = bpy.context.object; o.data.materials.append(m)
    if lump:
        for v in o.data.vertices: d = v.co.normalized(); q = d * 2.1 + Vector((x, y, z)) * .7; v.co += d * r * lump * (math.sin(q.x * 3 + q.y * 2) + math.sin(q.y * 4.1 + q.z * 3) + math.sin(q.z * 5.3 + q.x * 2.7)) * .33
    o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)); return o


def cloud(x, y, z, r, n, m, spread=(1, 1, .6), sub=4):
    for i in range(n): q = R.random(); ball(x + (R.random() - .5) * 2 * r * spread[0], y + (R.random() - .5) * 2 * r * spread[1], z + (R.random() - .5) * 2 * r * spread[2], r * (.35 + .5 * q), m, .25, sub)


def lamp(kind, x, y, z, col, e, size=.3, to=None, spot=70.0, blend=.6):
    l = bpy.data.lights.new("l", kind); l.color = col; l.energy = e
    if kind == "SUN": l.angle = size
    elif kind == "AREA": l.size = size
    else: l.shadow_soft_size = size
    if kind == "SPOT": l.spot_size = math.radians(spot); l.spot_blend = blend
    o = bpy.data.objects.new("l", l); S.collection.objects.link(o); o.location = (x, y, z)
    if to is not None: o.rotation_euler = (Vector(to) - Vector((x, y, z))).to_track_quat("-Z", "Y").to_euler()
    return o


def _part(d, m, unit, names, look, xf):
    nv = m["nv"]; p = np.frombuffer(d, "<i2", nv * 3, m["pos"]).reshape(-1, 3) / unit; idx = np.frombuffer(d, "<u4", m["ni"], m["idx"]).reshape(-1, 3); v = np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1); mi = np.zeros(len(idx), int); mats = []
    for g in m["groups"]: mi[g[1] // 3:(g[1] + g[2]) // 3] = len(mats); mats.append(look[names[g[0]]])
    return mesh(v.tolist(), idx.tolist(), mats, mi.tolist(), True, xf)


def car(kind, x, y, yaw=0.0, paint=(.10, .13, .05), lights=True, glow=12.0, z=0.0, pitch=0.0, steer=0.0):
    """yaw 0 looks towards -y."""
    meta = json.load(open(f"{MODELS}/{kind}.json")); d = open(f"{MODELS}/{kind}.bin", "rb").read(); unit = meta.get("unit", 12000)
    look = {"paint": mat(paint, .35, noise=1.4), "trim": mat((.02, .02, .022), .6), "steel": mat((.12, .12, .13), .4, .6), "chrome": mat((.5, .5, .52), .2, .9), "glass": mat((.01, .014, .02), .08), "lamp": mat((1, .85, .6), .3, glow=glow if lights else 0), "tail": mat((1, .03, .01), .3, glow=glow * .7 if lights else 0), "amber": mat((1, .3, .02), .4, glow=glow * .2 if lights else 0),
        "tire": mat((.012, .012, .013), .9), "fabric": mat((.06, .04, .025), .9), "canvas": mat((.16, .13, .07), .9), "red": mat((.4, .02, .01), .5), "led": mat((1, .9, .7), .3, glow=glow * .5 if lights else 0), "plate": mat((.6, .6, .55), .5), "dark": mat((.008, .008, .009), .7)}
    base = at(x, y, z, yaw, pitch); _part(d, meta["parts"]["body"], unit, meta["materials"], look, base); s = meta["steer"]; _part(d, meta["parts"]["steer"], unit, meta["materials"], look, base @ Matrix.Translation((s[0], -s[2], s[1])))
    front = meta.get("steers", 1)
    for n, a in enumerate(meta["axles"]):
        for side in (-1, 1): _part(d, meta["parts"]["wheel"], unit, meta["materials"], look, base @ Matrix.Translation((side * meta["track"] if "track" in meta else side * .8, -a, meta["wheelRadius"])) @ Matrix.Rotation((math.pi if side < 0 else 0) + (steer if a > 0 else 0), 4, "Z"))
    if lights:
        q = meta.get("lamps", [.62, .92, 2.32])
        for side in (-1, 1): p = base @ Vector((side * q[0], -q[2] - .12, q[1])); t = base @ Vector((side * q[0] * 1.6, -q[2] - 12, .2)); lamp("SPOT", *p, (1, .82, .55), 1500, .05, t, 62, .5)
    return base


BONES = ["pelvis", "spine", "chest", "neck", "head", "uarm_l", "larm_l", "hand_l", "uarm_r", "larm_r", "hand_r", "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r"]; PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15]
_people = json.load(open(f"{MODELS}/people.json")); _pd = open(f"{MODELS}/people.bin", "rb").read()


def person(body, x, y, yaw=0.0, skin=(.42, .26, .18), top=(.08, .10, .16), pants=(.03, .035, .05), hair=(.02, .014, .01), z=0.0, eyes=0.0, turn=(0, 0, 0), limbs=None, bend=None, drop=0.0, s=1.0):
    """limbs: bone -> direction (x left, y up, z ahead); bend: bone -> euler, both in the person's own frame."""
    m = _people["chars"][body]; nv = m["nv"]; p = np.frombuffer(_pd, "<i2", nv * 3, m["pos"]).reshape(-1, 3) / 16000.0; J = np.array(m["joints"]); info = np.frombuffer(_pd, "u1", nv * 2, m["info"]).reshape(-1, 2)[:, 0]
    si = np.frombuffer(_pd, "u1", nv * 4, m["si"]).reshape(-1, 4); sw = np.frombuffer(_pd, "u1", nv * 4, m["sw"]).reshape(-1, 4).astype(float); sw /= np.maximum(1, sw.sum(1, keepdims=True)); idx = np.frombuffer(_pd, "<u2", m["ni"], m["idx"]).reshape(-1, 3)
    limbs = {"uarm_l": (.14, -1, .02), "uarm_r": (-.14, -1, .02), "larm_l": (.05, -1, .18), "larm_r": (-.05, -1, .18), **(limbs or {})}; bend = bend or {}; W = [None] * 17; P = np.zeros((17, 3)); child = {5: 6, 6: 7, 8: 9, 9: 10, 11: 12, 12: 13, 14: 15, 15: 16}
    for i, n in enumerate(BONES):
        q = PARENT[i]; W[i] = np.eye(3) if q < 0 else W[q].copy(); P[i] = J[i] if q < 0 else P[q] + W[q] @ (J[i] - J[q])
        if n in bend: e = bend[n]; W[i] = W[i] @ np.array((Matrix.Rotation(e[1], 3, "Y") @ Matrix.Rotation(e[0], 3, "X") @ Matrix.Rotation(e[2], 3, "Z")))
        if n in limbs: a = Vector(J[child[i]] - J[i]); W[i] = np.array(a.rotation_difference(Vector(limbs[n])).to_matrix())
    v = np.zeros((nv, 3))
    for k in range(4):
        for b in range(17):
            w = np.where(si[:, k] == b, sw[:, k], 0)[:, None]
            if w.any(): v += w * ((p - J[b]) @ W[b].T + P[b])
    v[:, 1] -= v[:, 1].min() + drop
    look = [mat(skin, .6, noise=9), mat(top, .85, noise=5), mat(pants, .85, noise=5), mat((.02, .018, .016), .5), mat(hair, .6), mat((1, .72, .25), .3, glow=eyes) if eyes else mat((.8, .8, .78), .2)]
    g = info[idx[:, 0]]; reg = np.clip(np.rint(g), 0, 5).astype(int); o = mesh(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), idx.tolist(), look, reg.tolist(), True, at(x, y, z, yaw, *turn[:2], s=s)); o["P"] = P.flatten().tolist(); return o, P, W


def spotp(o, P, i): q = P[i]; return o.matrix_world @ Vector((q[0], -q[2], q[1]))


def house(x, y, w, d, h, face, col=(.16, .13, .11), lit=.18, shop=True, warm=(1, .62, .25)):
    """face: direction of the windows, +1 looks to +x, -1 to -x, 0 to -y."""
    box(x, y, 0, w, d, h, mat(col, .9, noise=.8)); box(x, y, h, w + .5, d + .5, .35, mat((.09, .085, .085), .9)); dark = mat((.012, .016, .024), .15); frame = mat((.22, .20, .18), .8); L = d if face else w; n = max(1, int(L // 2.3)); fl = int((h - 4.2) // 3.1)
    def put(u, z, a, b, m, k=.06, deep=.12):
        if face: box(x + face * (w / 2 + k), y + u, z, deep, a, b, m)
        else: box(x + u, y - d / 2 - k, z, a, deep, b, m)
    for i in range(n):
        u = (i + .5) * L / n - L / 2
        for j in range(fl): z = 4.6 + j * 3.1; put(u, z - .1, 1.36, 2.0, frame, .03); on = R.random() < lit; put(u, z, 1.12, 1.8, mat(warm, .5, glow=2.2 + R.random() * 2) if on else dark, .07); put(u, z, .07, 1.8, frame, .11); put(u, z + 1.1, 1.12, .07, frame, .11); put(u, z - .22, 1.6, .12, frame, .12, .3)
        if shop: put(u, .5, 1.9, 2.5, mat((.02, .025, .03), .1) if R.random() > .25 else mat((.5, .4, .28), .5, glow=.5), .05); put(u, 0, 2.1, .5, mat((.07, .06, .055), .8), .08)
    if shop: put(0, 3.3, L * .96, .5, mat(R.choice([(.12, .03, .025), (.03, .06, .09), (.09, .07, .02)]), .8), .3, .7)


def street(w=11, near=-14, far=90, lit=.18, h=(12, 19), seed=0):
    R.seed(100 + page + seed)
    for s in (-1, 1):
        y = near
        while y < far: d = R.uniform(9, 14); hh = R.uniform(*h); house(s * (w / 2 + 4), y + d / 2, 8, d - .1, hh, -s, R.choice([(.20, .13, .10), (.17, .16, .15), (.13, .14, .16), (.22, .17, .11)]), lit); y += d
        box(s * (w / 2 - .9), (near + far) / 2, 0, 1.9, far - near, .14, mat((.13, .125, .12), .8, noise=3))


def ground(col=(.05, .05, .055), rough=.28): box(0, 60, -.5, 500, 500, .5, mat(col, rough, noise=.9))


def pole(x, y, side, col=(1, .55, .2), e=900):
    m = mat((.04, .04, .045), .5); tube(x, y, 0, .10, .06, 6.2, m); box(x + side * .8, y, 6.2, 1.8, .08, .08, m); box(x + side * 1.7, y, 6.1, .7, .25, .09, m); box(x + side * 1.7, y, 6.05, .55, .18, .05, mat(col, .5, glow=40)); lamp("SPOT", x + side * 1.7, y, 6.0, col, e, .12, (x + side * 1.7, y, 0), 118, .7)


haze = [.01, (.1, .12, .16)]


def fog(density, col): haze[:] = [density, col] # laid over the finished picture by distance


def sky(lo, hi, e=1.0):
    w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; t = w.node_tree; b = next(n for n in t.nodes if n.type == "BACKGROUND"); g = t.nodes.new("ShaderNodeTexCoord"); s = t.nodes.new("ShaderNodeSeparateXYZ"); r = t.nodes.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].color = (*lo, 1); r.color_ramp.elements[1].color = (*hi, 1); r.color_ramp.elements[1].position = .45
    t.links.new(g.outputs["Generated"], s.inputs[0]); t.links.new(s.outputs["Z"], r.inputs[0]); t.links.new(r.outputs[0], b.inputs[0]); b.inputs[1].default_value = e


def camera(pos, to, lens=28.0, roll=0.0, shift=-.09):
    """The caption covers the bottom of the picture, so the shift lifts what matters."""
    c = bpy.data.cameras.new("c"); c.lens = lens; c.shift_y = shift; c.clip_end = 900; o = bpy.data.objects.new("c", c); S.collection.objects.link(o); o.location = pos; o.rotation_euler = ((Vector(to) - Vector(pos)).to_track_quat("-Z", "Y").to_matrix() @ Matrix.Rotation(roll, 3, "Z")).to_euler(); S.camera = o


LIMP = {"uarm_l": (.10, -.85, .52), "uarm_r": (-.10, -.97, .20), "larm_l": (.0, -.55, .8), "larm_r": (-.02, -.9, .4)}


def zombie(x, y, yaw, k=None, eyes=7.0, **o):
    k = R.random() if k is None else k; b = R.choice(["man", "heavy", "old", "woman", "woman2"]); a = R.uniform(-.35, .35)
    reach = k > .6; l = {"uarm_l": (.12, -.25, 1), "uarm_r": (-.12, -.45, .9), "larm_l": (.0, .0, 1), "larm_r": (.05, -.2, 1)} if reach else dict(LIMP)
    l.update({"thigh_l": (.05, -1, .32), "calf_l": (.03, -1, -.05), "thigh_r": (-.10, -1, -.18), "calf_r": (-.02, -1, -.5)})
    return person(b, x, y, yaw, (.24, .27, .22), R.choice([(.20, .06, .05), (.06, .09, .15), (.22, .20, .16), (.07, .10, .06), (.14, .12, .10)]), R.choice([(.03, .035, .05), (.06, .05, .04), (.02, .02, .022)]), eyes=eyes, limbs=l, bend={"spine": (.22, 0, a * .3), "chest": (.18, a * .4, 0), "neck": (-.15, 0, a), "head": (.05, a, a * 1.2)}, **o)


def scene_0():
    """The plant by the canal: the batch goes down the drain."""
    sky((.95, .30, .07), (.05, .07, .16), 1.0); wall = (.17, .15, .15); stone = mat((.15, .14, .135), .9, noise=1.2)
    mesh([(-300, 6, -2.2), (300, 6, -2.2), (300, 34, -2.2), (-300, 34, -2.2)], [(0, 1, 2, 3)], [mat((.02, .035, .04), .06, noise=.5)])
    box(0, 40, -4, 300, 12, 4.6, stone); box(0, 33.7, .6, 300, .5, .5, mat((.11, .10, .10), .9)); box(0, 170, -1, 500, 250, 1, mat((.05, .05, .055), .8)); box(-1, 3, -4, 300, 6, 3, stone)
    house(-13, 58, 30, 14, 17, 0, wall, .5, False); house(17, 60, 26, 16, 23, 0, (.15, .15, .17), .4, False); house(44, 66, 20, 14, 13, 0, wall, .3, False); house(-44, 66, 26, 14, 11, 0, (.14, .13, .14), .3, False)
    for i, (x, y, h) in enumerate([(-22, 72, 46), (-10, 76, 54), (3, 73, 42)]):
        tube(x, y, 0, 2.7, 1.8, h, mat((.26, .13, .10), .9, noise=.6), n=40)
        for q in (.72, .84, .96): tube(x, y, h * q, 2.75 - .9 * q, 2.75 - .9 * q, 1.6, mat((.55, .52, .5), .8), n=40)
        sm = mat((.32, .28, .30), 1)
        for k in range(16): ball(x + 1.5 + k * 1.75 + R.uniform(-1, 1), y + R.uniform(-1, 1), h + 1.5 + k * 1.25 + R.uniform(-1, 1), 1.7 + k * .34, sm, .28)
    for x in (24, 31, 38): tube(x, 49, 0, 3, 3, 10, mat((.36, .36, .38), .4, .4), n=48); tube(x, 49, 10, 3, .4, 1.4, mat((.30, .30, .32), .4, .4), n=48)
    # the emblem of the plant: a crescent moon
    pts = []; n = 40
    for i in range(n + 1): a = math.radians(50 + 260 * i / n); pts.append((math.cos(a) * 3.1, math.sin(a) * 3.1))
    for i in range(n + 1): a = math.radians(310 - 260 * i / n); t = (i / n - .5) * 2; pts.append((math.cos(a) * 2.45 + 1.05, math.sin(a) * 2.42))
    mesh([(17 + p[0], 51.2, 18.4 + p[1]) for p in pts], [(i, i + 1, 2 * n - i, 2 * n + 1 - i) for i in range(n)], [mat((.55, 1, .75), .5, glow=9)])
    green = mat((.25, 1, .22), .25, glow=5)
    for x, r in ((-6.5, 1.5), (3.5, 1.05)): # pipes into the canal
        tube(x, 34.6, -.1 + r * .1, r, r, 2.8, mat((.13, .12, .11), .6, .3), pitch=math.pi / 2, n=40, cap=False); tube(x, 33.2, -.1 + r * .1, r * 1.14, r * 1.14, .5, mat((.18, .16, .14), .6, .3), pitch=math.pi / 2, n=40, cap=False)
        v = []; f = []; m = 14
        for i in range(m + 1):
            t = i / m
            for j in range(9): u = j / 8 * 2 - 1; v.append((x + u * r * .8 * (1 + t * .15) + .05 * math.sin(t * 9 + j), 31.9 - t * 1.5, -.2 - r * .3 - t * t * 1.9 + (1 - abs(u)) * .12))
        for i in range(m):
            for j in range(8): q = i * 9 + j; f.append((q, q + 1, q + 10, q + 9))
        mesh(v, f, [green], smooth=True); lamp("POINT", x, 28.6, .6, (.3, 1, .25), 900 * r, .8)
        for k in range(16): a = R.uniform(0, math.tau); q = R.uniform(.2, 1) ** .6; ball(x + math.cos(a) * q * 3.4 * r, 29.4 + math.sin(a) * q * 2 * r, -2.2, R.uniform(.15, .6), mat((.10, .45, .10), .3, glow=1.2), .2, 3)
        mesh([(x + math.cos(a * math.tau / 40) * r * (5.2 + math.sin(a * 1.7) * .9), 27 + math.sin(a * math.tau / 40) * r * (3.6 + math.sin(a * 2.3) * .5), -2.17) for a in range(40)], [tuple(range(40))], [mat((.12, .55, .12), .15, glow=.9)])
    lamp("SUN", 0, 0, 0, (1, .42, .16), 3.4, .02, (-1, -.55, -.33)); lamp("SUN", 0, 0, 0, (.35, .5, 1), .35, .3, (.4, 1, -.6)); fog(.0035, (.42, .16, .09)); camera((-3, -1, 2.6), (.5, 60, 20), 18.5, .02, -.10)


def scene_1():
    """Steam out of a manhole, the fog comes down the street."""
    sky((.035, .055, .09), (.010, .016, .035)); ground(); street(11, -6, 95, .28); iron = mat((.07, .07, .075), .45, .7)
    tube(.6, 3.2, -.02, .62, .62, .05, mat((.005, .02, .006), .9), n=48); tube(.6, 3.2, .0, .74, .74, .035, iron, n=48, cap=False)
    o = tube(1.75, 2.75, .10, .60, .60, .07, iron, pitch=.0, n=48)
    for i in range(-3, 4):
        for j in range(-3, 4):
            if i * i + j * j < 10: box(1.75 + i * .16, 2.75 + j * .16, .17, .09, .09, .02, iron, .785)
    tube(.6, 3.2, .03, .56, .56, .01, mat((.35, 1, .25), .5, glow=14), n=48); lamp("SPOT", .6, 3.2, .06, (.35, 1, .25), 1700, .4, (.6, 3.3, 6), 95, .8); lamp("POINT", .6, 3.2, .5, (.35, 1, .25), 130, .3)
    steam = mat((.62, .66, .66), 1)
    for k in range(34): t = k / 33; ball(.6 + math.sin(t * 5) * .35 + R.uniform(-.5, .5) * (.3 + t * 1.6), 3.3 + t * 1.5 + R.uniform(-.4, .4) * (.3 + t), .35 + t * 5.6, .26 + t * 1.0, steam, .3)
    for (x, y) in ((-1.8, 15), (1.4, 26), (-.5, 38)):
        for k in range(14): t = k / 13; ball(x + R.uniform(-.6, .6) * (.4 + t), y + R.uniform(-.5, .5), .3 + t * 5, .35 + t * 1.0, steam, .3)
        lamp("POINT", x, y - .4, .35, (.35, 1, .25), 260, .3)
    pole(-4.7, 11, 1); pole(4.7, 24, -1); pole(-4.7, 40, 1); lamp("AREA", 0, 60, 16, (.5, .65, 1), 5200, 12, (0, 20, 0))
    run = {"uarm_l": (.2, -.5, .9), "larm_l": (-.1, .6, .8), "uarm_r": (-.2, -.6, -.8), "larm_r": (0, -.4, .9), "thigh_l": (.05, -.9, -.45), "calf_l": (.03, -.35, -.95), "thigh_r": (-.05, -.6, .8), "calf_r": (0, -1, -.15)}
    person("woman", -2.7, 8.6, .15, top=(.42, .05, .04), pants=(.04, .05, .09), limbs=run, bend={"spine": (.15, 0, 0), "head": (0, .9, 0)}, drop=-.10); person("man", 3.0, 13.5, -.1, top=(.45, .42, .35), limbs={**run, "uarm_l": (.3, .5, .6), "larm_l": (-.4, .9, -.1)}, bend={"spine": (.1, 0, 0)}, drop=-.08); person("old", -3.6, 19, .3, top=(.10, .14, .2), limbs={"uarm_l": (.3, -.3, .7), "larm_l": (-.3, .9, .4), "uarm_r": (-.3, -.3, .7), "larm_r": (.3, .9, .4)}, bend={"spine": (.5, 0, 0), "chest": (.3, 0, 0), "head": (.3, 0, 0)})
    lamp("AREA", -5, -3, 6, (.5, .65, 1), 420, 4, (0, 9, 1)); fog(.030, (.10, .15, .19)); camera((-.55, -1.6, .85), (.35, 14, 3.7), 21, -.05)


def scene_2():
    """They get up again."""
    sky((.05, .055, .075), (.010, .014, .028)); ground(); street(12, -8, 80, .10, seed=3); pole(-5.1, 9, 1, e=1400); pole(5.1, 26, -1); lamp("AREA", 0, 34, 3.4, (1, .5, .18), 9000, 5, (0, 0, 1.3)); lamp("SPOT", 0, 30, 5, (1, .6, .28), 60000, 1.2, (0, 2, 0), 70, .8); lamp("AREA", 5, -4, 6, (.42, .6, 1), 520, 4, (0, 6, 1))
    car("saloon", 3.5, 15.5, 2.5, (.32, .30, .27), False); car("car", -3.9, 24, .5, (.18, .04, .03), False)
    # the nearest one is pushing itself up from the road
    person("man", -1.05, 2.7, -.35, (.26, .29, .23), (.24, .07, .05), (.03, .035, .05), eyes=10, limbs={"thigh_l": (.18, -.28, .95), "calf_l": (.05, -1, -.12), "thigh_r": (-.1, -.92, -.05), "calf_r": (-.05, -.22, -1), "uarm_l": (.25, -.75, .75), "larm_l": (.0, -.9, .3), "uarm_r": (-.3, -.95, .35), "larm_r": (-.1, -1, .15)}, bend={"spine": (.42, 0, .08), "chest": (.35, .15, 0), "neck": (-.35, 0, .1), "head": (-.35, .25, .25)})
    person("woman2", 2.2, 4.6, .5, (.24, .27, .22), (.34, .30, .24), (.05, .05, .08), eyes=9, limbs={**LIMP, "thigh_l": (.05, -1, .15), "calf_l": (0, -1, -.1), "thigh_r": (-.1, -1, -.12), "calf_r": (-.05, -1, -.25)}, bend={"spine": (.12, 0, .2), "chest": (.12, 0, .15), "neck": (0, 0, .3), "head": (.1, -.2, .45)})
    for i in range(24): y = 7 + i * 1.15 + R.uniform(-.5, .5); zombie(R.uniform(-4.1, 4.1), y, R.uniform(-.35, .35))
    for (x, y, a) in ((-3.1, 5.2, 1.2), (3.6, 8.2, -2), (.4, 6.9, .4)): # still asleep
        person(R.choice(["man", "woman", "old"]), x, y, a, (.26, .27, .23), R.choice([(.07, .09, .15), (.2, .18, .14)]), z=.24, turn=(-math.pi / 2, 0), limbs={"uarm_l": (.9, -.4, .1), "uarm_r": (-.8, -.6, .1), "larm_l": (.4, .9, .1), "larm_r": (-.3, -.9, .2), "thigh_l": (.25, -1, .05), "calf_l": (.1, -1, 0), "thigh_r": (-.3, -.9, .3), "calf_r": (.2, -1, -.2)})
    fog(.036, (.42, .20, .09)); camera((.30, -.7, .85), (.05, 9, 1.72), 23, .045)


def scene_3():
    """The way out is shut."""
    sky((.06, .05, .075), (.010, .014, .03)); ground(); con = mat((.27, .26, .25), .85, noise=2); red = mat((.5, .03, .02), .6); white = mat((.6, .58, .55), .7); R.seed(7)
    for s in (-1, 1): box(s * 19, 34, 0, 26, 8, 9.5, con); box(s * 6.6, 31, 0, 1.5, 3, 9.5, con)
    box(0, 33, 7.2, 14, 6, 2.6, con); box(0, 29.85, 7.5, 12, .2, 1.7, mat((.02, .05, .11), .5)); box(0, 90, 0, 200, 4, 5, con)
    for i in range(34): # razor wire
        a = i * .55; x = -17 + i; bpy.ops.mesh.primitive_torus_add(major_radius=.55, minor_radius=.018, major_segments=20, minor_segments=5, location=(x, 27.6, 10.1 if abs(x) > 6.5 else 10.4), rotation=(.2, math.pi / 2 + .25 * (-1) ** i, 0)); bpy.context.object.data.materials.append(mat((.4, .4, .42), .3, .8))
    for i in range(7): # concrete blocks with stripes
        x = -7.8 + i * 2.6 + R.uniform(-.15, .15); y = 12.5 + abs(i - 3) * -.55 + R.uniform(-.2, .2); a = R.uniform(-.12, .12); v = [(-1.15, -.42, 0), (1.15, -.42, 0), (1.15, .42, 0), (-1.15, .42, 0), (-1.15, -.14, .95), (1.15, -.14, .95), (1.15, .14, .95), (-1.15, .14, .95)]; mesh(v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], [con], xf=at(x, y, 0, a))
        for k in range(4): box(x - .85 + k * .57, y - .235, .62, .28, .03, .26, red if k % 2 == 0 else white, a, -.29)
    # no entry
    tube(-3.7, 8.4, 0, .05, .05, 2.6, mat((.3, .3, .3), .4, .6)); tube(-3.7, 8.3, 2.75, .72, .72, .05, red, pitch=math.pi / 2, n=48); tube(-3.7, 8.26, 2.75, .76, .76, .03, white, pitch=math.pi / 2, n=48, cap=False); box(-3.7, 8.22, 2.64, 1.0, .02, .22, white)
    car("apc", 1.0, 19.5, -1.02, (.13, .16, .07)); army = {"top": (.10, .13, .06), "pants": (.09, .11, .055), "skin": (.40, .26, .18)}; steel = mat((.10, .12, .06), .6); gun = mat((.02, .02, .022), .4, .5)
    for (x, y, a, k) in ((-3.2, 14.6, .15, 0), (4.4, 14.4, -.2, 1), (-6.6, 15.6, .5, 1), (7.6, 15.2, -.5, 0)):
        hold = {"uarm_l": (.10, -.72, .65), "larm_l": (-.75, .05, .75), "uarm_r": (-.22, -1, -.05), "larm_r": (.45, -.25, .85), "thigh_l": (.12, -1, .06), "thigh_r": (-.14, -1, -.05)}
        o, P, W = person("man" if k else "heavy", x, y, a, limbs=hold, bend={"head": (.08, .2 - .4 * k, 0)}, **army); h = spotp(o, P, 4); q = ball(h.x, h.y, h.z + .12, .17, steel, 0, 3); q.scale = (1, 1.12, .86); p = spotp(o, P, 10); r = spotp(o, P, 7); d = r - p; g = box((p.x + r.x) / 2, (p.y + r.y) / 2, (p.z + r.z) / 2, .05, .95, .09, gun, base=False); g.rotation_euler = (d.normalized()).to_track_quat("Y", "Z").to_euler(); b = P[2]; w = o.matrix_world @ Vector((b[0], -b[2], b[1])); box(w.x, w.y, w.z - .18, .44, .36, .46, mat((.06, .075, .04), .8), a)
    for (x, y) in ((-1.7, 9.2), (3.1, 9.6), (-6.4, 11.0), (6.8, 10.8)): # flares
        tube(x, y, .06, .035, .035, .32, mat((.5, .05, .04), .6), 1.0, 1.2); ball(x + .1, y - .1, .16, .07, mat((1, .25, .12), .3, glow=160), 0, 2); lamp("POINT", x + .1, y - .1, .35, (1, .10, .05), 260, .06)
        for k in range(9): t = k / 8; ball(x + .1 + t * 1.0 + R.uniform(-.1, .1), y + R.uniform(-.1, .1), .35 + t * 1.9, .08 + t * .26, mat((.5, .22, .2), 1), .3)
    for s in (-1, 1): lamp("SPOT", s * 7.5, 27, 10.6, (.75, .88, 1), 26000, .3, (s * 1.0, 6, 0), 46, .4); box(s * 7.5, 27.2, 10.3, .9, .4, .7, mat((.8, .92, 1), .4, glow=30))
    lamp("AREA", -6, -4, 7, (.5, .62, 1), 700, 5, (0, 12, 1)); fog(.020, (.11, .14, .22)); camera((-.9, 1.6, 2.15), (.75, 16, 3.35), 24, -.03, -.09)


def scene_4():
    """Vira hands over the case."""
    sky((.05, .06, .09), (.012, .018, .035)); ground(rough=.2); con = mat((.20, .19, .19), .85, noise=1.3); house(-1, 21, 40, 9, 13, 0, (.16, .15, .16), .22, False); box(-6.2, 16.3, 0, 4.4, .3, 4.2, mat((.10, .10, .11), .5, .4))
    for i in range(12): box(-6.2, 16.12, .2 + i * .33, 4.2, .05, .05, mat((.05, .05, .055), .5, .4))
    box(-6.2, 15.4, 4.6, 5.2, 1.6, .18, con); lamp("AREA", -6.2, 15.3, 4.45, (1, .62, .28), 900, 1.6, (-6.2, 14.6, 0)); box(-6.2, 15.35, 4.45, 1.8, .2, .06, mat((1, .7, .4), .5, glow=14))
    car("car", 3.3, 9.4, -.62, (.10, .13, .055)); teal = (.18, 1, .72)
    # she
    vl = {"uarm_l": (.10, -.72, .66), "larm_l": (-.18, .10, 1), "uarm_r": (-.10, -.72, .66), "larm_r": (.18, .10, 1), "thigh_l": (.06, -1, .16), "calf_l": (.02, -1, -.05), "thigh_r": (-.06, -1, -.10), "calf_r": (-.02, -1, -.22)}
    o, P, W = person("woman", -1.16, 4.1, 1.32, (.55, .36, .27), (.72, .74, .76), (.05, .06, .09), (.10, .035, .015), limbs=vl, bend={"spine": (.06, 0, 0), "head": (.02, .0, .05)}); a = spotp(o, P, 7); b = spotp(o, P, 10); hip = spotp(o, P, 0)
    v = []; f = []; n = 30; white = mat((.72, .74, .76), .85) # the skirts of the lab coat
    for i in range(7):
        t = i / 6
        for j in range(n): q = .30 + (j / (n - 1)) * (math.tau - .6); r = .155 + t * .10 + .018 * math.sin(j * 1.9) * t; v.append((math.sin(q) * r * 1.12, -math.cos(q) * r, .10 - t * .62))
    for i in range(6):
        for j in range(n - 1): q = i * n + j; f.append((q, q + 1, q + n + 1, q + n))
    mesh(v, f, [white], smooth=True, xf=Matrix.Translation(hip) @ Matrix.Rotation(1.32, 4, "Z")); hd = spotp(o, P, 4); q = Matrix.Rotation(1.32, 3, "Z") @ Vector((0, .12, .10)); hr = ball(hd.x + q.x, hd.y + q.y, hd.z + .13, .075, mat((.10, .035, .015), .6), .1, 3)
    # the driver
    dl = {"uarm_l": (.12, -.70, .70), "larm_l": (-.12, .0, 1), "uarm_r": (-.12, -.78, .62), "larm_r": (.12, .02, 1), "thigh_l": (.12, -1, .12), "calf_l": (.04, -1, -.06), "thigh_r": (-.14, -1, -.12), "calf_r": (-.04, -1, -.16)}
    o2, P2, W2 = person("man", .36, 4.42, 1.32 + math.pi, (.45, .28, .20), (.09, .075, .05), (.035, .045, .075), (.03, .02, .012), limbs=dl, bend={"spine": (.05, 0, 0), "chest": (.04, 0, 0), "head": (.12, 0, 0)}); c = (spotp(o2, P2, 7) + spotp(o2, P2, 10)) / 2; m = ((a + b) / 2 + c) / 2; m.z += .03
    cy = 1.32; B = Matrix.Translation(m) @ Matrix.Rotation(cy, 4, "Z"); shell = mat((.30, .31, .33), .35, .7); inside = mat(teal, .3, glow=1.6)
    def cbox(x, y, z, w, d, h, mm, p=0.0): u, vv, ww = w / 2, d / 2, h / 2; mesh([(i * u, j * vv, k * ww) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], [mm], xf=B @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(p, 4, "Y"))
    cbox(0, 0, -.06, .50, .34, .12, shell); cbox(-.02, 0, .005, .44, .28, .015, mat((.03, .05, .05), .6)); cbox(.27, 0, .15, .03, .34, .34, shell, .28)
    for k in (-.14, -.045, .05, .145): t = tube(0, 0, 0, .026, .026, .17, inside, n=16); t.matrix_world = B @ Matrix.Translation((k * 1.1, 0, .0)); t = tube(0, 0, 0, .028, .028, .03, shell, n=16); t.matrix_world = B @ Matrix.Translation((k * 1.1, 0, .17))
    lamp("POINT", m.x, m.y, m.z + .30, teal, 30, .07); lamp("POINT", m.x, m.y - .3, m.z + .15, teal, 16, .1); lamp("AREA", -3.4, -.4, 3.4, (.55, .68, 1), 190, 2.5, (-.3, 4.3, 1.2)); lamp("SPOT", -3.6, 9.5, 4.6, (1, .55, .25), 1500, .3, (-.4, 4.2, 1.3), 60)
    fog(.030, (.07, .10, .15)); camera((-.62, .5, 1.36), (-.25, 6, 1.52), 28, .02)


def scene_5():
    """Drive."""
    sky((.10, .075, .08), (.012, .018, .04)); ground(rough=.22); street(13, -8, 85, .14, seed=11); car("car", .7, 4.4, math.pi + .10, (.10, .13, .055), steer=-.25)
    orange = mat((.95, .32, .02), .5); black = mat((.01, .01, .01), .6); post = mat((.25, .25, .26), .4, .5) # detour: just an arrow, it needs no words
    X, Y, a = -2.55, 7.2, .22
    for k in (-.8, .8): box(X + k * math.cos(a), Y + .06 + k * math.sin(a), 0, .09, .07, 2.7, post, a)
    box(X, Y, 1.35, 2.5, .05, 1.25, orange, a)
    M = at(X, Y, 1.98, a) @ Matrix.Translation((0, -.04, 0)); w = .13
    def flat(p): mesh([(x, 0, z) for x, z in p], [tuple(range(len(p)))], [black], xf=M)
    flat([(-.85, -.38), (-.85 + w * 2, -.38), (-.85 + w * 2, .12), (-.85, .12)]); flat([(-.85, .10), (-.85, .10 + w * 2), (.45, .10 + w * 2), (.45, .10)]); flat([(.40, -.14), (.40, .62), (.98, .23)])
    M = at(X, Y, 1.98, a) @ Matrix.Translation((0, -.035, 0)); flat([(-1.2, .55), (-1.2, .60), (1.2, .60), (1.2, .55)]); flat([(-1.2, -.60), (-1.2, -.55), (1.2, -.55), (1.2, -.60)])
    for k in (-.95, .95): ball(X + k * math.cos(a), Y + k * math.sin(a), 2.72, .11, mat((1, .35, .04), .3, glow=60), 0, 3); lamp("POINT", X + k, Y - .3, 2.75, (1, .4, .08), 60, .1)
    steel = mat((.50, .46, .40), .3, .9) # nuts on the road
    for (x, y, z, p, r) in ((-1.15, .95, .0, 0, .13), (-.80, 1.25, .0, 0, .11), (-1.38, 1.5, .0, 0, .12), (-1.0, 1.1, .085, .35, .12)):
        n = 6; v = []; f = []
        for i in range(n): t = i * math.tau / n; v += [(math.cos(t) * r, math.sin(t) * r, 0), (math.cos(t) * r, math.sin(t) * r, r * .8), (math.cos(t) * r * .5, math.sin(t) * r * .5, 0), (math.cos(t) * r * .5, math.sin(t) * r * .5, r * .8)]
        for i in range(n): q, k = i * 4, (i + 1) % n * 4; f += [(q, k, k + 1, q + 1), (q + 1, k + 1, k + 3, q + 3), (q + 3, k + 3, k + 2, q + 2)]
        mesh(v, f, [steel], xf=at(x, y, z + .005, R.random() * 2, p))
    for i in range(16): zombie(R.choice([-1, 1]) * R.uniform(.8, 5), 15 + i * 1.6, R.uniform(-.4, .4), eyes=12)
    for (x, y) in ((-5.6, 14), (5.6, 27)): pole(x, y, 1 if x < 0 else -1, e=1200)
    lamp("AREA", 0, 58, 9, (1, .45, .18), 16000, 10, (0, 10, 2)); lamp("AREA", -3, -5, 5, (.5, .64, 1), 420, 4, (.5, 5, 1)); lamp("POINT", .7, .9, 1.0, (1, .08, .03), 40, .3); fog(.026, (.30, .15, .10)); camera((-.75, -1.9, .95), (-.05, 9, 1.95), 23, -.04)


[scene_0, scene_1, scene_2, scene_3, scene_4, scene_5][page]()

# ---- render ----
W, H = int(1600 * scale), int(900 * scale); r = S.render; r.engine = "CYCLES"; r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100; c = S.cycles; c.samples = 72 if scale >= 1 else 40; c.use_denoising = True; c.max_bounces = 5; c.sample_clamp_indirect = 4; c.sample_clamp_direct = 30
S.view_settings.view_transform = "Standard"; L = S.view_layers[0]; L.use_pass_normal = True; L.use_pass_z = True; exr = os.path.join(tempfile.mkdtemp(), "p.exr")
r.image_settings.media_type = "MULTI_LAYER_IMAGE"; r.image_settings.file_format = "OPEN_EXR_MULTILAYER"; r.image_settings.color_depth = "32"; r.filepath = exr; bpy.ops.render.render(write_still=True)

import OpenEXR
from PIL import Image
with OpenEXR.File(exr, separate_channels=True) as fl: ch = {k: v.pixels for p in fl.parts for k, v in p.channels.items()}
def get(n, axes): return np.stack([next(v for k, v in ch.items() if n in k and k.endswith("." + a)) for a in axes], 2).astype(np.float32)
col = get("Combined", "RGB"); nor = get("Normal", "XYZ"); dep = np.minimum(next(v for k, v in ch.items() if "Depth" in k).astype(np.float32).reshape(H, W), 400)
if os.environ.get("KEEP"): np.savez(os.environ["KEEP"], col=col, nor=nor, dep=dep, haze=np.array([haze[0], *haze[1]]))


def blur(a, s):
    if a.ndim == 3: return np.stack([blur(a[..., i], s) for i in range(a.shape[2])], 2)
    k = np.exp(-.5 * (np.arange(-int(3 * s) - 1, int(3 * s) + 2) / s) ** 2); k /= k.sum(); n = len(k) // 2; a = np.pad(a, n, "edge"); a = np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), 0, a); return np.apply_along_axis(lambda v: np.convolve(v, k, "valid"), 1, a)


def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


u = W / 1600; col = np.nan_to_num(np.maximum(col, 0)); lit = np.minimum(col, 6); air = (1 - np.exp(-haze[0] * np.minimum(dep, 300)))[..., None]; col = col * (1 - air * .92) + (np.array(haze[1], np.float32) + blur(lit[::4, ::4], 14 * u).repeat(4, 0).repeat(4, 1)[:H, :W] * .5) * air; glow = blur(np.maximum(np.minimum(col, 8) - .9, 0), 16 * u) * .5 + blur(np.maximum(np.minimum(col, 8) - .9, 0), 5 * u) * .35; col = col + glow
lum = col @ np.array([.3, .56, .14], np.float32); key = np.exp(np.log(lum + 1e-3).mean()); ex = min(3.5, .125 / key); col *= ex; lum *= ex; t = lum * (1 + lum / 9) / (1 + lum); col = col / (lum[..., None] + 1e-5) * t[..., None]; col = np.clip(col, 0, 1.25) ** (1 / 2.2)
# paint: calm surfaces, then light in steps
flat = blur(col, 1.4 * u); g = flat @ np.array([.3, .56, .14], np.float32); blur0 = g; n = 7; g = np.clip(g + .16 * (g - .36), 0, None); st = g * n; q = (np.floor(st) + ss(.32, .68, st - np.floor(st))) / n; paint = flat * (.30 + .70 * (q + .02) / (blur0 + .02))[..., None]; m = paint.mean(2, keepdims=True); paint = m + (paint - m) * 1.22
# ink: outlines from depth and normals, black shadows, hatching between
def edge(a, k): return np.abs(np.roll(a, k, 0) - np.roll(a, -k, 0)) + np.abs(np.roll(a, k, 1) - np.roll(a, -k, 1))
k = max(1, round(u)); ld = np.log(dep + .3); e = ss(.035, .12, edge(ld, k)) ; ne = sum(edge(nor[..., i], k) for i in range(3)); near = 1 - ss(14, 70, dep); e = np.maximum(e * (.35 + .65 * near), ss(.55, 1.5, ne) * near * .8); e = np.clip(blur(e, .75 * u) * 1.45, 0, 1); bright = ss(.62, .95, g); e *= 1 - bright
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32) / u; wob = np.sin(yy * .021) * 2.4 + np.sin(xx * .017 + 2) * 2.4; h1 = np.abs(((xx + yy + wob) / 7.5) % 1 - .5) * 2; tone = ss(.30, .10, g); hatch = ss(1 - tone * .52, 1 - tone * .52 + .16, h1) * ss(.02, .2, tone) * .62; black = ss(.105, .045, g)
ang = math.radians(22); a1 = (xx * math.cos(ang) + yy * math.sin(ang)) / 6.5; a2 = (-xx * math.sin(ang) + yy * math.cos(ang)) / 6.5; dot = np.hypot(a1 % 1 - .5, a2 % 1 - .5); mid = ss(.28, .42, g) * ss(.72, .5, g); dots = ss(.30, .20, dot) * mid * .10
ink = np.array([.020, .026, .045], np.float32); cover = np.clip(1 - (1 - e) * (1 - hatch) * (1 - black * .92), 0, 1)[..., None]; im = paint * (1 - dots[..., None]); im = im * (1 - cover) + ink * cover
rng = np.random.default_rng(3); paper = blur(rng.normal(0, 1, (H, W)).astype(np.float32), .7) * .035; im = im * (1 + paper[..., None]); v = 1 - .30 * ((xx / 1600 - .5) ** 2 + (yy / 900 - .5) ** 2) * 2; im *= v[..., None]
Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8)).save(out, quality=88, optimize=True); print("saved", out)
