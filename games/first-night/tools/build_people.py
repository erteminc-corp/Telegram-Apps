"""Builds the crowd bodies from the CC0 MakeHuman/MPFB base mesh.
usage: python build_people.py <mpfb2 data dir> <out dir> [preview.png]"""
import sys, json, gzip, math
import numpy as np, bpy
from mathutils.bvhtree import BVHTree
from mathutils import Vector
D, OUT = sys.argv[1:3]
V, F, G = [], [], {}
g = None
for l in open(f'{D}/3dobjs/base.obj'):
    p = l.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f':
        f = [int(x.split('/')[0]) - 1 for x in p[1:]]; F.append(f); G.setdefault(g, []).append(f)
V = np.array(V)
def target(n):
    d = np.zeros_like(V)
    for l in gzip.open(f'{D}/targets/{n}.target.gz', 'rt'):
        p = l.split()
        if len(p) == 4 and p[0] != '#': d[int(p[0])] = [float(x) for x in p[1:]]
    return d
BN = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uarm_l', 'larm_l', 'hand_l', 'uarm_r', 'larm_r', 'hand_r', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']
def bone(n):
    s = n[-1] if n[-2:] in ('_l', '_r') else ''
    for a, b in [('Root', 'pelvis'), ('pelvis', 'pelvis'), ('spine_01', 'spine'), ('spine_02', 'spine'), ('spine_03', 'chest'), ('clavicle', 'chest'), ('neck', 'neck'), ('head', 'head'), ('upperarm', 'uarm_' + s), ('lowerarm', 'larm_' + s), ('thigh', 'thigh_' + s), ('calf', 'calf_' + s), ('foot', 'foot_' + s), ('ball', 'foot_' + s)]:
        if n.startswith(a): return BN.index(b)
    return BN.index('hand_' + s)
W = np.zeros((len(V), len(BN)))
for n, l in json.load(open(f'{D}/rigs/standard/weights.game_engine.json'))['weights'].items():
    for i, w in l:
        if i < len(V): W[i, bone(n)] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
print('weights cover', (W.sum(1) > .5).sum(), len(V))
JN = {'pelvis': 'pelvis', 'spine': 'spine-3', 'chest': 'spine-1', 'neck': 'neck', 'head': 'head', 'uarm': 'shoulder', 'larm': 'elbow', 'hand': 'hand', 'thigh': 'upper-leg', 'calf': 'knee', 'foot': 'ankle'}
def joint(P, b):
    a, _, s = b.partition('_'); n = 'joint-' + (s + '-' if s else '') + JN[a]
    return P[sorted({i for f in G[n] for i in f})].mean(0)
def normals(P, faces):
    N = np.zeros_like(P)
    for f in faces:
        n = np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]])
        if len(f) == 4: n = n + np.cross(P[f[2]] - P[f[0]], P[f[3]] - P[f[0]])
        N[f] += n
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
def noise(P, s, seed=0):
    r = np.random.default_rng(seed); o = 0
    for k in range(5): d = r.normal(size=3); o = o + np.sin(P @ d * s * (1 + k * .4) + r.uniform(0, 6)) / 5
    return o
bpy.ops.wm.read_factory_settings(use_empty=True)
CH = {
 'man':    dict(sex='male', age='young', wt='average', mu='average', hair='short', sleeve=1, coat=0),
 'heavy':  dict(sex='male', age='young', wt='max', mu='average', hair='bald', sleeve=0, coat=0),
 'old':    dict(sex='male', age='old', wt='average', mu='min', hair='short', sleeve=1, coat=1),
 'woman':  dict(sex='female', age='young', wt='average', mu='average', hair='long', sleeve=1, coat=0),
 'woman2': dict(sex='female', age='young', wt='average', mu='average', hair='bun', sleeve=0, coat=0, skirt=1),
}
blob, meta = b'', {'bones': BN, 'chars': {}}
def put(a):
    global blob; a = np.ascontiguousarray(a); o = len(blob); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); return o
prev = []
for ci, (name, c) in enumerate(CH.items()):
    s, a = c['sex'], c['age']
    P = V + target(f'macrodetails/caucasian-{s}-{a}') + target(f"macrodetails/universal-{s}-{a}-{c['mu']}muscle-{c['wt']}weight")
    J = np.array([joint(P, b) for b in BN])
    out = []  # pieces: (verts, tris-or-quads, region, weights)
    def piece(faces, off, region, keep, smooth=0, wr=0., src=P):
        fs = [f for f in faces if all(keep[i] for i in f)]
        ids = sorted({i for f in fs for i in f}); m = {i: k for k, i in enumerate(ids)}
        N = normals(src, faces)[ids]; Q = src[ids].copy(); w = W[ids]
        fl = [[m[i] for i in f] for f in fs]
        if smooth:
            nb = [set() for _ in ids]
            for f in fl:
                for k in range(len(f)): nb[f[k]].add(f[k - 1]); nb[f[k - 1]].add(f[k])
            for _ in range(smooth): Q = Q * .5 + .5 * np.array([Q[list(n)].mean(0) for n in nb])
        o = off(src[ids]) if callable(off) else off
        Q = Q + N * (np.asarray(o) + wr * noise(src[ids], 2.4, region))[..., None]
        out.append((Q, fl, region, w)); return Q
    body, tight = G['body'], G['helper-tights']
    hd = W[:, BN.index('head')] + W[:, BN.index('neck')]
    arm = lambda s: W[:, BN.index('uarm_' + s)] + W[:, BN.index('larm_' + s)] + W[:, BN.index('hand_' + s)]
    sh, el, wr = J[BN.index('uarm_l')], J[BN.index('larm_l')], J[BN.index('hand_l')]
    ax = wr - sh; L = np.linalg.norm(ax); ax /= L
    Pm = P.copy(); Pm[:, 0] = abs(Pm[:, 0]); along = ((Pm - sh) @ ax) / L
    isarm = (arm('l') + arm('r')) > .5
    cut = .96 if c['sleeve'] else .33
    ny = J[BN.index('neck')][1]; hip = J[BN.index('pelvis')][1]; ank = J[BN.index('foot_l')][1]; knee = J[BN.index('calf_l')][1]
    hem = hip - (1.7 if c['coat'] else .5); foot = W[:, BN.index('foot_l')] + W[:, BN.index('foot_r')]
    # skin: head, neck, hands, bare arms (legs under a skirt)
    keep = ((P[:, 1] > ny - .75) & ~isarm) | (isarm & (along > cut - .06))
    if c.get('skirt'): keep = keep | ((P[:, 1] < hip - 1.2) & ~isarm & (foot < .6))
    piece(body, .0, 0, keep)
    # top
    keep = (~isarm & (P[:, 1] > hem) & (P[:, 1] < ny + .12)) | (isarm & (along < cut))
    loose = .34 if c['coat'] else .2
    piece(tight, lambda q: loose + .16 * np.clip((hip + 1.2 - q[:, 1]) / 1.6, 0, 1), 1, keep, 2, .07)
    # bottom
    if c.get('skirt'):
        sk = sorted({i for f in G['helper-skirt'] for i in f}); W[sk] = 0
        # the skirt follows pelvis at top and thighs lower down
        t = np.clip((hip - P[sk][:, 1]) / 5, 0, 1) * .75; x = np.clip(P[sk][:, 0] / 1.2 * .5 + .5, 0, 1)
        W[sk, 0] = 1 - t; W[sk, BN.index('thigh_l')] = t * x; W[sk, BN.index('thigh_r')] = t * (1 - x)
        piece(G['helper-skirt'], .1, 2, P[:, 1] > knee - .3, 0, .08)
    else:
        keep = (P[:, 1] < hip + 1.3) & (P[:, 1] > ank - .18) & ~isarm
        piece(tight, lambda q: .13 - .13 * np.clip((q[:, 1] - hip + .3) / .5, 0, 1) + .2 * np.clip((knee - q[:, 1]) / 2.6, 0, 1) + .08 * np.clip((q[:, 1] - knee) / 3, 0, 1), 2, keep, 1, .05)
    # shoes
    Q = piece(body, lambda q: .14, 3, (P[:, 1] < ank + .25) & ~isarm, 5)
    out[-1][0][:, 1] = np.where(out[-1][0][:, 1] < P[:, 1].min() + .3, P[:, 1].min() - .12, out[-1][0][:, 1])
    # hair
    eye = P[sorted({i for f in G['helper-l-eye'] for i in f})].mean(0); top = P[:13380][:, 1].max()
    if c['hair'] == 'long':
        hh = sorted({i for f in G['helper-hair'] for i in f}); W[hh] = 0; W[hh, 4] = np.clip((P[hh][:, 1] - ny + .6) / 1.2, 0, 1); W[hh, 2] = 1 - W[hh, 4]
        piece(G['helper-hair'], .03, 4, (P[:, 1] > ny - 1.6) & ~((P[:, 2] > eye[2] - .55) & (P[:, 1] < eye[1] + .75)), 0, .05)
    elif c['hair'] != 'bald':
        Z = P[:, 2]; back = J[4][2]
        line = np.where(Z > eye[2] - .75, eye[1] + .68, np.where(Z > back + .0, eye[1] + .1, eye[1] - .75))
        keep = (P[:, 1] > line) & (hd > .5) & (abs(P[:, 0]) < .86 * abs(P[body_ids := sorted({i for f in body for i in f})][hd[body_ids] > .5][:, 0]).max())
        piece(body, lambda q: .13 + .16 * np.clip((q[:, 1] - eye[1]) / 1.0, 0, 1), 4, keep, 1, .03)
        if c['hair'] == 'bun':
            th, ph = np.meshgrid(np.linspace(0, math.pi, 7), np.linspace(0, 2 * math.pi, 10, endpoint=False), indexing='ij')
            q = np.stack([np.sin(th) * np.cos(ph) * .42, np.cos(th) * .42, np.sin(th) * np.sin(ph) * .4], -1).reshape(-1, 3) + [0, top - .35, back - .55]
            fl = [[i * 10 + j, i * 10 + (j + 1) % 10, i * 10 + 10 + (j + 1) % 10, i * 10 + 10 + j] for i in range(6) for j in range(10)]
            w = np.zeros((70, len(BN))); w[:, 4] = 1; out.append((q, fl, 4, w))
    eyes = []
    for sd in 'lr':
        q = P[sorted({i for f in G[f'helper-{sd}-eye'] for i in f})]; cc, r = q.mean(0), (q[:, 1].max() - q[:, 1].min()) / 2
        th, ph = np.meshgrid(np.linspace(0, math.pi, 6), np.linspace(0, 2 * math.pi, 8, endpoint=False), indexing='ij')
        q = np.stack([np.sin(th) * np.cos(ph), np.cos(th), np.sin(th) * np.sin(ph)], -1).reshape(-1, 3) * r + cc
        fl = [[i * 8 + j, i * 8 + (j + 1) % 8, i * 8 + 8 + (j + 1) % 8, i * 8 + 8 + j] for i in range(5) for j in range(8)]
        w = np.zeros((48, len(BN))); w[:, 4] = 1; eyes.append((q, fl, 5, w))
    # ambient occlusion on the dense mesh, then decimate each piece
    AV, AF, o = [], [], 0
    for q, fl, r, w in out + eyes: AV.append(q); AF += [[i + o for i in f] for f in fl]; o += len(q)
    AV = np.concatenate(AV); tree = BVHTree.FromPolygons(AV.tolist(), AF)
    rg = np.random.default_rng(1); dirs = rg.normal(size=(40, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    def shade(q, fl):
        N = normals(q, fl)
        return N, np.array([1 - sum(1 for d in dirs if d @ n > .05 and tree.ray_cast(Vector(p + n * .06), Vector(d), 2.2)[0]) / max(1, sum(1 for d in dirs if d @ n > .05)) for p, n in zip(q, N)])
    base = P[:, 1].min() - .12; pcs = [(q, fl, r, w, *shade(q, fl)) for q, fl, r, w in out + eyes]
    for lod, cut in ((0, 1), (1, .17)):
      ver = {k: [] for k in 'pnrwa'}; tri = []; vo = 0
      budget = {0: 1700, 1: 1100, 2: 700, 3: 420, 4: 420, 5: 999}
      for q, fl, r, w, N, ao in pcs:
          me = bpy.data.meshes.new('m'); me.from_pydata(q.tolist(), [], fl); ob = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(ob)
          nt = sum(len(f) - 2 for f in fl)
          if nt > budget[r] * cut:
              md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = max(budget[r] * cut, 8) / nt; md.use_collapse_triangulate = True
          ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); ev.calc_loop_triangles()
          qv = np.array([v.co[:] for v in ev.vertices]); tr = np.array([t.vertices[:] for t in ev.loop_triangles])
          from scipy.spatial import cKDTree
          dd, ii = cKDTree(q).query(qv, 3); k = 1 / (dd + 1e-4); k /= k.sum(1, keepdims=True)
          n = (N[ii] * k[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
          ver['p'].append(qv); ver['n'].append(n); ver['r'].append(np.full(len(qv), r)); ver['w'].append((w[ii] * k[..., None]).sum(1)); ver['a'].append((ao[ii] * k).sum(1)); tri.append(tr + vo); vo += len(qv)
          bpy.data.objects.remove(ob)
      p, n, r, w, ao = [np.concatenate(ver[k]) for k in 'pnrwa']; tri = np.concatenate(tri)
      # metres, feet on the ground, centred
      ctr = np.array([0, base, J[0][2]]); p = (p - ctr) / 10; Jm = (J - ctr) / 10
      if ((lambda e: (np.cross(p[e[:, 1]] - p[e[:, 0]], p[e[:, 2]] - p[e[:, 0]]) * n[e[:, 0]]).sum())(tri)) < 0: tri = tri[:, ::-1]
      top4 = np.argsort(-w, 1)[:, :4]; tw = np.take_along_axis(w, top4, 1); tw /= tw.sum(1, keepdims=True); tw = np.round(tw * 255).astype(int); tw[:, 0] += 255 - tw.sum(1)
      rec = dict(sex=s, nv=len(p), ni=int(tri.size), height=round(float(p[:, 1].max()), 3), joints=np.round(Jm, 4).tolist(),
          pos=put(np.round(p * 16000).astype('<i2')), nor=put(np.concatenate([np.round(n * 127), np.zeros((len(n), 1))], 1).astype('i1')),
          info=put(np.stack([r, np.clip(ao, 0, 1) * 255], 1).astype('u1')), si=put(top4.astype('u1')), sw=put(tw.astype('u1')), idx=put(tri.astype('<u2')))
      meta['chars'].setdefault(name, {}).update({'lod': rec} if lod else rec); print(name, lod, len(p), 'verts', len(tri), 'tris', 'h', p[:, 1].max(), 'ao', ao.mean().round(2)); lod or prev.append((p, tri, r, ao))
open(f'{OUT}/people.bin', 'wb').write(blob); json.dump(meta, open(f'{OUT}/people.json', 'w'), separators=(',', ':')); print(len(blob))
if len(sys.argv) > 3:
    cols = [(.75, .5, .4), (.25, .3, .4), (.12, .13, .2), (.05, .05, .05), (.1, .06, .03), (.9, .9, .9)]
    mats = []
    for k in cols:
        m = bpy.data.materials.new('c'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*k, 1); mats.append(m)
    for i, (p, tri, r, ao) in enumerate(prev):
        for back in (0, 1):
            q = p.copy()
            if back: q[:, [0, 2]] *= -1
            me = bpy.data.meshes.new('x'); me.from_pydata([(x + i * 1.25 + back * 6.3, -z, y) for x, y, z in q], [], tri.tolist())
            for m in mats: me.materials.append(m)
            for pl in me.polygons: pl.material_index = int(r[pl.vertices[0]]); pl.use_smooth = True
            bpy.context.collection.objects.link(bpy.data.objects.new('x', me))
    S = bpy.context.scene; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); S.collection.objects.link(cam); S.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 12.8; cam.location = (5.6, -10, .95); cam.rotation_euler = (math.pi / 2, 0, 0)
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (.9, .3, .5); S.collection.objects.link(sun)
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.4, .45, .5, 1)
    S.render.engine = 'CYCLES'; S.cycles.samples = 16; S.render.resolution_x = 1900; S.render.resolution_y = 330; S.render.filepath = sys.argv[3]; bpy.ops.render.render(write_still=True)
