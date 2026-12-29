class_name Lots
## What stands on the open blocks and at the kerbs: parks, a petrol station, a church, a building site,
## the police station, hulks of buses. Town.plan() says where, this draws it.

const RUST := Color(.20, .11, .07); const STEEL := Color(.16, .17, .17); const SOOT := Color(.045, .042, .04)
const TAINT := [Color(.34, .10, .07), Color(.10, .20, .30), Color(.36, .28, .10), Color(.12, .24, .16), Color(.40, .40, .38), Color(.42, .20, .07)]

static func at(x: float, z: float, a := 0.0) -> Geo.Frame: ## u along the length, n across it
	return Geo.Frame.new(x, z, cos(a), -sin(a), sin(a), cos(a))

## A box around the middle of a frame, all six sides.
static func cube(f: Geo.Frame, g: Geo, u: float, n: float, l: float, w: float, y0: float, y1: float, c: Color) -> void:
	f.box(g, u - l / 2, u + l / 2, y0, y1, n - w / 2, n + w / 2, c); var a := Geo.Frame.new(f.at(u, 0, n - w / 2).x, f.at(u, 0, n - w / 2).z, -f.ax.x, -f.ax.z, -f.nz.x, -f.nz.z); a.face(g, -l / 2, l / 2, y0, y1, 0, c)

static func build(b: Block, p: Dictionary) -> void:
	var q := b.rect; var kind: int = p.kind
	match kind:
		Town.PARK, Town.CHURCH: _lawn(b, q, kind == Town.PARK)
		Town.PARKING, Town.FUEL, Town.POLICE: _yard(b, q, b.paving if kind == Town.POLICE else b.road, kind == Town.PARKING)
		Town.SITE, Town.YARD, Town.MARKET: _yard(b, q, b.paving if kind == Town.MARKET else b.road, false)
	for i: Array in p.items: _item(b, i, p)
	for g: Geo in [b.detail, b.concrete, b.plaster, b.paving, b.earth]: solid(g)

## Shades were made by plain multiplication, which also thinned the alpha; only 0 means something there.
static func solid(g: Geo) -> void:
	for k in g.c.size(): var c := g.c[k]; if c.a > 0 and c.a != 1: c.a = 1; g.c[k] = c

static func _lawn(b: Block, q: Vector4, paths: bool) -> void:
	var y := Town.CURB + .004; var cx := (q.x + q.z) / 2; var cz := (q.y + q.w) / 2; const P := 2.4; var g := Color(.060, .075, .035); var s := Color(.50, .47, .42)
	for k in 2:
		var x0 := q.x if k == 0 else cx + P; var x1 := cx - P if k == 0 else q.z
		for m in 2: var z0 := q.y if m == 0 else cz + P; var z1 := cz - P if m == 0 else q.w; b.earth.flat(x0, x1, z0, z1, y + .03, g)
	b.paving.flat(cx - P, cx + P, q.y, q.w, y, s); b.paving.flat(q.x, cx - P, cz - P, cz + P, y, s); b.paving.flat(cx + P, q.z, cz - P, cz + P, y, s); var up := Geo.Frame.new(0, 0, 1, 0, 0, 1)
	for k in 90: # tufts and fallen leaves
		var x := lerpf(q.x, q.z, b.r.next()); var z := lerpf(q.y, q.w, b.r.next())
		if absf(x - cx) < P or absf(z - cz) < P: continue
		var w := b.r.next() * TAU; var h := .10 + b.r.next() * .18; var a := Vector3(cos(w), 0, sin(w)) * .16; var o := Vector3(x, y, z); b.detail.quad(o - a, o + a, o + a * 1.3 + Vector3(0, h, 0), o - a * 1.3 + Vector3(0, h, 0), Vector3.UP, Vector4(0, 0, 1, 1), g * 1.4); b.detail.quad(o + a, o - a, o - a * 1.3 + Vector3(0, h, 0), o + a * 1.3 + Vector3(0, h, 0), Vector3.UP, Vector4(0, 0, 1, 1), g * 1.4)
	for k in 10 if paths else 22: # benches, or gravestones
		var x := lerpf(q.x + 3, q.z - 3, b.r.next()); var e := 1.0 if k % 2 else -1.0
		if paths and absf(x - cx) > 4: b._spawn(b.spawns, x, cz + e * (P + .5), &"bench", 0.0 if e < 0 else PI)
		elif not paths and absf(x - cx) > 7: b._spawn(b.spawns, x, q.y + 3 + int(b.r.next() * (q.w - q.y - 6) / 2.4) * 2.4, &"stone", (b.r.next() - .5) * .3)

static func _yard(b: Block, q: Vector4, g: Geo, bays: bool) -> void:
	var y := Town.CURB + .002; g.flat(q.x, q.z, q.y, q.w, y, Color(.60, .60, .58))
	if not bays: return
	var x := q.x + 1.5; var n := 0
	while x < q.z - 1.5:
		for z: Array in [[q.y + .4, q.y + 5.2], [q.w - 5.2, q.w - .4]]:
			b.paint.flat(x - .05, x + .05, z[0], z[1], y + .008, Color(.62, .61, .56))
			if b.r.next() < .42 and x < q.z - 4.0 and x > q.x + 6: b._spawn(b.cars, x + 1.3, (z[0] + z[1]) / 2, &"car", (0.0 if b.r.next() < .5 else PI) + (b.r.next() - .5) * .16)
		x += 2.6; n += 1

static func tree(b: Block, x: float, z: float, s: float) -> void:
	var r := U.Rng.new(int(s * 1e9)); var f := at(x, z); var c := Color(.085, .066, .05); var y := Town.CURB; var h := 2.4 + r.next() * 1.2; var lean := Vector3((r.next() - .5) * .5, h, (r.next() - .5) * .5); f.pipe(b.detail, Vector3(0, y, 0), lean, .15 + s * .05, c, 6); f.pipe(b.detail, Vector3(0, y - .05, 0), lean * .12 + Vector3(0, y, 0), .24, c, 6); _twig(b, f, lean, Vector3(0, 1, 0), 1.9, .10, 0, r, c)

static func _twig(b: Block, f: Geo.Frame, o: Vector3, d: Vector3, l: float, w: float, n: int, r: U.Rng, c: Color) -> void:
	for k in 3 if n < 2 else 2:
		var a := r.next() * TAU; var v := (d + Vector3(cos(a), .25, sin(a)) * (.75 + r.next() * .35)).normalized(); var e := o + v * l * (.7 + r.next() * .5); f.pipe(b.detail, o, e, w, c, 4 if n < 1 else 3)
		if n < 2: _twig(b, f, e, v, l * .66, w * .55, n + 1, r, c)
		elif r.next() < .5: var q := f.at(e.x, e.y, e.z); var t := Vector3(r.next() - .5, r.next() - .5, r.next() - .5).normalized() * .22; var t2 := t.cross(Vector3.UP).normalized() * .16; b.detail.quad(q, q + t2, q + t + t2, q + t, Vector3.UP, Vector4(0, 0, 1, 1), Color(.22, .11, .03)); b.detail.quad(q + t2, q, q + t, q + t + t2, Vector3.UP, Vector4(0, 0, 1, 1), Color(.20, .10, .03))

static func _item(b: Block, i: Array, p: Dictionary) -> void:
	var x: float = i[1]; var z: float = i[2]; var a: float = i[3]; var y := Town.CURB if absf(z - b.rect.y) < 99 and x > b.rect.x - .1 and x < b.rect.z + .1 and z > b.rect.y - .1 else 0.0; var r := b.r; var D := b.detail; var M := b.metal
	match i[0]:
		&"tree": tree(b, x, z, a)
		&"fountain":
			var c := Color(.40, .40, .38)
			for k in 16:
				var w := k * TAU / 16; var v := (k + 1) * TAU / 16; var u0 := Vector3(cos(w), 0, sin(w)); var u1 := Vector3(cos(v), 0, sin(v)); var o := Vector3(x, 0, z)
				for q: Array in [[2.2, y, 2.2, .62, 1.0], [2.2, .62, 1.9, .62, 0.0], [.9, y, .5, 1.5, 1.0], [1.0, 1.5, 1.05, 1.62, 1.0], [1.05, 1.62, .2, 1.66, 0.0]]: var n := (u0 + u1).normalized() if q[4] > .5 else Vector3.UP; Block._face(b.concrete, o + u0 * q[0] + Vector3(0, q[1], 0), o + u1 * q[0] + Vector3(0, q[1], 0), o + u1 * q[2] + Vector3(0, q[3], 0), o + u0 * q[2] + Vector3(0, q[3], 0), n, c)
				Block._face(b.concrete, o + u0 * 1.9 + Vector3(0, .2, 0), o + u1 * 1.9 + Vector3(0, .2, 0), o + u1 * 1.9 + Vector3(0, .62, 0), o + u0 * 1.9 + Vector3(0, .62, 0), -(u0 + u1).normalized(), c * .6); b.road.quad(o + Vector3(0, .5, 0), o + u1 * 1.9 + Vector3(0, .5, 0), o + u0 * 1.9 + Vector3(0, .5, 0), o + Vector3(0, .5, 0), Vector3.UP, Vector4(0, 0, 1, 1), Color.WHITE)
			var f := at(x, z, .4); cube(f, b.concrete, 0, 0, .7, .7, 1.6, 2.5, c); f.pipe(b.concrete, Vector3(0, 2.5, 0), Vector3(0, 3.7, 0), .26, c, 10); f.pipe(b.concrete, Vector3(0, 3.5, 0), Vector3(.55, 3.1, .35), .09, c, 8); f.pipe(b.concrete, Vector3(0, 3.5, 0), Vector3(-.3, 4.3, .2), .09, c, 8); f.pipe(b.concrete, Vector3(0, 3.7, 0), Vector3(0, 4.05, 0), .15, c, 10)
		&"mast":
			var f := at(x, z); f.pipe(D, Vector3(0, y, 0), Vector3(0, 7.5, 0), .11, STEEL, 8)
			for e: float in [-1.0, 1.0]: f.box(D, e * .2, e * 1.3, 7.4, 7.5, -.05, .05, STEEL) if e > 0 else f.box(D, -1.3, -.2, 7.4, 7.5, -.05, .05, STEEL); cube(f, D, e * 1.2, 0, .5, .35, 7.36, 7.46, STEEL); Block._face(b.sign, f.at(e * 1.2 - .2, 7.35, .14), f.at(e * 1.2 + .2, 7.35, .14), f.at(e * 1.2 + .2, 7.35, -.14), f.at(e * 1.2 - .2, 7.35, -.14), Vector3.DOWN, Color(.8, .95, 1.2, 0))
			b.glows.append(Vector3(x, 7.2, z))
		&"booth": _hut(b, x, z, 3.0, 3.0, y, 2.6, Color(.34, .36, .34), true)
		&"cabin": _hut(b, x, z, 6.1, 2.5, y, 2.7, Color(.38, .27, .08), true)
		&"bus": _bus(b, x, z, a, y, float(i[4]))
		&"truck": _truck(b, x, z, a, y)
		&"store":
			var w: float = i[4]; var f := at(x, z, a); var o := f.at(-w / 2, 0, 4.0); var g := Geo.Frame.new(o.x, o.z, f.ax.x, f.ax.z, f.nz.x, f.nz.z); var half := w / 2; b._shop(g, half); var o2 := g.at(half, 0, 0); b._shop(Geo.Frame.new(o2.x, o2.z, f.ax.x, f.ax.z, f.nz.x, f.nz.z), half); var c := Color(.52, .52, .50)
			for s: Array in Block.sides(Vector4(x - w / 2, z - 4, x + w / 2, z + 4)): var h: Geo.Frame = s[0]; if h.nz.dot(f.nz) < .5: h.face(b.plaster, 0, s[1], 0, 3.9, 0, c * .7, c)
			for s: Array in Block.sides(Vector4(x - w / 2, z - 4, x + w / 2, z + 4)): s[0].box(D, 0, s[1], 3.9, 4.5, -.3, .15, Color(.42, .08, .05)); s[0].face(b.shadow, 0, s[1], 0, 4.4, -.3, Color.BLACK)
			D.flat(x - w / 2, x + w / 2, z - 4, z + 4, 4.45, Color(.12, .12, .12)); b.shadow.flat(x - w / 2, x + w / 2, z - 4, z + 4, 4.4, Color.BLACK)
		&"canopy":
			var f := at(x, z); var c := Color(.55, .55, .52); cube(f, D, 0, 0, 15, 8, 4.7, 5.5, c); cube(f, D, 0, 0, 15.1, 8.1, 4.95, 5.2, Color(.42, .08, .05)); b.shadow.flat(x - 7.5, x + 7.5, z - 4, z + 4, 5.4, Color.BLACK)
			for e: float in [-5.0, 5.0]:
				for q: float in [-2.6, 2.6]: cube(f, b.concrete, e, q, .42, .42, y, 4.7, c)
				for q: float in [-1.6, 1.6]: Block._face(b.sign, f.at(e - .9, 4.69, q + .25), f.at(e + .9, 4.69, q + .25), f.at(e + .9, 4.69, q - .25), f.at(e - .9, 4.69, q - .25), Vector3.DOWN, Color(.85, .95, 1.1, 0) if r.next() < .75 else Color(.02, .02, .02, 0))
				b.glows.append(f.at(e, 4.6, 0))
		&"pump":
			var f := at(x, z); cube(f, b.concrete, 0, 0, 1.3, 3.6, y, y + .18, Color(.5, .5, .48))
			for q: float in [-.8, .8]: cube(f, D, 0, q, .62, .85, y + .18, y + 1.75, Color(.46, .46, .44)); cube(f, D, 0, q, .66, .89, y + 1.5, y + 1.85, Color(.42, .08, .05)); f.face(b.sign, -.2, .2, y + 1.15, y + 1.38, q + .43, Color(.10, .30, .16, 0)); f.pipe(D, Vector3(.36, y + 1.2, q), Vector3(.52, y + .5, q + .2), .025, Color(.03, .03, .03), 5)
		&"pylon":
			var f := at(x, z); cube(f, D, 0, 0, .9, .3, y, 6.4, Color(.30, .06, .04))
			for k in 4: f.face(b.sign, -.36, .36, 5.3 - k * .7, 5.75 - k * .7, .16, Color(.55, .5, .35, 0) if k != 2 else Color(.05, .02, .02, 0)); at(x, z, PI).face(b.sign, -.36, .36, 5.3 - k * .7, 5.75 - k * .7, .16, Color(.55, .5, .35, 0) if k != 2 else Color(.05, .02, .02, 0))
		&"nave": _nave(b, x, z, 10.0, i[4])
		&"tower": _tower(b, x, z)
		&"frame":
			var nx: int = i[4]; var nz: int = i[5]; var c := Color(.46, .46, .44); var ax := (nx - 1) * 6.5; var az := (nz - 1) * 6.5; var f := at(x, z); var levels := 3 + int(r.next() * 3)
			for l in levels:
				var y0 := y + l * 3.6; var part := 1.0 if l < levels - 1 else .55; var len := ax * part + 1.6
				for q in nx:
					if l == levels - 1 and q > nx * part: continue
					for e in nz:
						cube(f, b.concrete, -ax / 2 + q * 6.5, -az / 2 + e * 6.5, .5, .5, y0, y0 + 3.6, c)
						for v: Vector2 in [Vector2(-.15, -.15), Vector2(.15, .15)]: if l == levels - 1: f.pipe(M, Vector3(-ax / 2 + q * 6.5 + v.x, y0 + 3.5, -az / 2 + e * 6.5 + v.y), Vector3(-ax / 2 + q * 6.5 + v.x, y0 + 4.5, -az / 2 + e * 6.5 + v.y), .02, Color(.2, .1, .05, 0), 3)
				cube(f, b.concrete, -ax / 2 - .8 + len / 2, 0, len, az + 1.6, y0 + 3.35, y0 + 3.6, c * .9)
				if l > 0: for e: float in [-1.0, 1.0]: for h: float in [.5, 1.0]: f.pipe(D, Vector3(-ax / 2 - .7, y0 + h, e * (az / 2 + .7)), Vector3(-ax / 2 - .8 + len, y0 + h, e * (az / 2 + .7)), .035, Color(.42, .30, .08), 4)
				b.shadow.flat(x - ax / 2 - .8, x - ax / 2 - .8 + len, z - az / 2 - .8, z + az / 2 + .8, y0 + 3.5, Color.BLACK)
			for k in 5: var w := r.next() * TAU; var o := at(x + (r.next() - .5) * ax, z + az / 2 + 2.4, w * .1); for m in 4: o.pipe(D, Vector3(-1.6, y + .12 + (m >> 1) * .2, m % 2 * .22), Vector3(1.6, y + .12 + (m >> 1) * .2, m % 2 * .22), .1, Color(.30, .13, .08), 7)
		&"crane":
			var f := at(x, z, a); var c := Color(.46, .30, .05); cube(f, b.concrete, 0, 0, 2.0, 2.0, y, y + .7, Color(.5, .5, .48)); const H := 27.0
			for u: float in [-.6, .6]: for n: float in [-.6, .6]: f.pipe(D, Vector3(u, y, n), Vector3(u, H, n), .06, c, 4)
			for k in 18: var h := .7 + k * 1.45; var s := 1.0 if k % 2 else -1.0; f.pipe(D, Vector3(-.6 * s, h, .6), Vector3(.6 * s, h + 1.45, .6), .035, c, 3); f.pipe(D, Vector3(.6 * s, h, -.6), Vector3(-.6 * s, h + 1.45, -.6), .035, c, 3); f.pipe(D, Vector3(.6, h, -.6 * s), Vector3(.6, h + 1.45, .6 * s), .035, c, 3); f.pipe(D, Vector3(-.6, h, .6 * s), Vector3(-.6, h + 1.45, -.6 * s), .035, c, 3)
			for n: float in [-.5, .5]: f.pipe(D, Vector3(-8, H, n), Vector3(24, H, n), .06, c, 4); f.pipe(D, Vector3(-8, H + 1.2, 0), Vector3(23, H + 1.2, 0), .06, c, 4)
			for k in 22: var u := -8 + k * 1.45; f.pipe(D, Vector3(u, H, -.5 if k % 2 else .5), Vector3(u + 1.45, H + 1.2, 0), .035, c, 3)
			cube(f, D, -7, 0, 2.4, 1.2, H - 1.6, H, Color(.4, .4, .38)); cube(f, D, 1.2, 0, 1.3, 1.2, H - 1.5, H - .1, c); f.pipe(D, Vector3(15, H, 0), Vector3(15, 12, 0), .02, SOOT, 3); f.box(b.sign, 23.8, 24.0, H + .1, H + .3, -.1, .1, Color(1.2, .05, .03, 0))
		&"stall":
			var f := at(x, z, 0.0 if a < .5 else PI); var c: Color = TAINT[int(a * 97) % 6]; var wood := Color(.26, .18, .11); cube(f, D, 0, .1, 3.0, 1.2, y + .75, y + .85, wood)
			for k in 7: var u := lerpf(-1.5, 1.5, k / 7.0); f.box(D, u, u + 3.0 / 7 - .02, y + .1, y + .75, .66, .69, wood * (.7 + r.next() * .5))
			for u: float in [-1.5, 1.5]: for n: float in [-.75, .75]: f.pipe(D, Vector3(u, y, n), Vector3(u, y + (2.2 if n > 0 else 2.6), n), .03, STEEL, 4)
			for k in 8: var u0 := lerpf(-1.7, 1.7, k / 8.0); var u1 := lerpf(-1.7, 1.7, (k + 1) / 8.0); var q := c if k % 2 else Color(.5, .48, .42); Block._face(D, f.at(u0, y + 2.15, 1.0), f.at(u1, y + 2.15, 1.0), f.at(u1, y + 2.62, -.85), f.at(u0, y + 2.62, -.85), Vector3(0, 1, .2), q); Block._face(D, f.at(u0, y + 2.14, 1.0), f.at(u1, y + 2.14, 1.0), f.at(u1, y + 2.61, -.85), f.at(u0, y + 2.61, -.85), Vector3(0, -1, -.2), q * .4); f.face(D, u0, u1, y + 1.95, y + 2.15, 1.0, q)
			for k in 6: var u := -1.25 + k * .5; if r.next() < .7: cube(f, D, u, .15, .42, .6, y + .85, y + .98 + r.next() * .1, TAINT[int(r.next() * 6)] * .9)
			if r.next() < .4: f.box(b.sign, -1.4, 1.4, y + 2.02, y + 2.05, .95, .98, Color(1.0, .55, .2, 0)); b.glows.append(f.at(0, y + 1.9, 1.2))
		&"boxes":
			var f := at(x, z)
			for l in int(i[4]):
				var c: Color = TAINT[int(r.next() * 6)] * .8; var y0 := y + l * 2.6; var s := (r.next() - .5) * .2; cube(f, D, s, 0, 6.05, 2.42, y0 + .02, y0 + 2.55, c * .8)
				for e: float in [0.0, PI]:
					var g := at(x, z, e); for k in 26: var u := -2.95 + k * .227; g.box(D, u + s, u + s + .11, y0 + .14, y0 + 2.42, 1.2, 1.25, c, false)
					g.box(D, -3.05 + s, 3.05 + s, y0 + 2.42, y0 + 2.58, 1.1, 1.26, c); g.box(D, -3.05 + s, 3.05 + s, y0, y0 + .16, 1.1, 1.26, c)
					var h := at(f.at(3.03 * cos(e), 0, 0).x, z, e + PI / 2); for u: float in [-.9, -.3, .3, .9]: h.pipe(M, Vector3(u, y0 + .1, .05), Vector3(u, y0 + 2.45, .05), .022, Color(.4, .4, .4, 0), 4)
			b.shadow.flat(x - 3, x + 3, z - 1.2, z + 1.2, y + 2.5, Color.BLACK)
		&"police": _police(b, x, z, a, i[4], i[5])
		&"bags":
			var f := at(x, z); for l in 4: for k in 9 - l % 2: var u := -1.9 + k * .47 + (l % 2) * .23; var c := Color(.33, .28, .19) * (.75 + r.next() * .4); f.box(D, u - .22, u + .22, y + l * .20, y + l * .20 + .185, -.32 + l * .05, .32 - l * .05, c); at(x, z, PI).box(D, -u - .22, -u + .22, y + l * .20, y + l * .20 + .185, -.1, .32 - l * .05, c)
			for k in 12: var w := k * TAU / 6; f.pipe(M, Vector3(-2 + k * .33, y + .95 + sin(w) * .16, cos(w) * .16), Vector3(-2 + (k + 1) * .33, y + .95 + sin(w + 1.05) * .16, cos(w + 1.05) * .16), .012, Color(.4, .4, .4, 0), 3)
		&"tent":
			var f := at(x, z); var c := Color(.16, .18, .11)
			for e: float in [0.0, PI]: var g := at(x, z, e); g.face(D, -2.7, 2.7, y, y + 1.7, 2.2, c); Block._face(D, g.at(-2.8, y + 1.65, 2.35), g.at(2.8, y + 1.65, 2.35), g.at(2.8, y + 3.0, 0), g.at(-2.8, y + 3.0, 0), g.nz + Vector3.UP * 1.6, c * 1.1)
			for e: float in [-1.0, 1.0]: var g := at(x + 2.7 * e, z, PI / 2 * e); g.face(D, -2.2, 2.2, y, y + 1.7, 0, c * .8); g.face(D, -.8, .8, y, y + 2.0, .02, SOOT); D.quad(g.at(-2.2, y + 1.7, 0), g.at(2.2, y + 1.7, 0), g.at(0, y + 3, 0), g.at(0, y + 3, 0), g.nz, Vector4(0, 0, 1, 1), c * .8); g.box(D, -.5, -.1, y + 2.15, y + 2.25, 0, .03, Color(.5, .05, .04)); g.box(D, -.35, -.25, y + 2.0, y + 2.4, 0, .03, Color(.5, .05, .04))
			b.shadow.flat(x - 2.6, x + 2.6, z - 2, z + 2, y + 2, Color.BLACK)
		&"flag": var f := at(x, z); f.pipe(D, Vector3(0, y, 0), Vector3(0, 9, 0), .06, Color(.5, .5, .5), 8); _flag(b, f)

static func _hut(b: Block, x: float, z: float, w: float, d: float, y: float, h: float, c: Color, lit: bool) -> void:
	for s: Array in Block.sides(Vector4(x - w / 2, z - d / 2, x + w / 2, z + d / 2)):
		var f: Geo.Frame = s[0]; var l: float = s[1]; f.face(b.detail, 0, l, y, y + h, 0, c * .7, c); f.box(b.detail, -.05, l + .05, y + h, y + h + .16, -.2, .1, c * .7); f.face(b.shadow, 0, l, y, y + h, -.1, Color.BLACK); var u := l * .2; var v := l * .8; var e := .7 if lit and b.r.next() < .4 else 0.0
		b.glass.quad(f.at(u, y + 1.0, .02), f.at(v, y + 1.0, .02), f.at(v, y + 2.0, .02), f.at(u, y + 2.0, .02), f.nz, Vector4(0, 0, 1, 1), Color(b.r.next(), e, .2, 0), Color(b.r.next(), e, .2, 0), Vector2(v - u, 1.0)); f.box(b.detail, u - .05, v + .05, y + .94, y + 1.0, 0, .06, c * .5); f.box(b.detail, u - .05, v + .05, y + 2.0, y + 2.06, 0, .06, c * .5)
	b.detail.flat(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h + .15, c * .6)

## A burnt-out or left-behind city bus.
static func _bus(b: Block, x: float, z: float, a: float, y: float, _k: float) -> void:
	var r := b.r; var burnt := r.next() < .5; var c: Color = Color(.10, .075, .06) if burnt else r.pick([Color(.45, .33, .08), Color(.38, .10, .07), Color(.16, .24, .30)]); var f0 := at(x, z, a - PI / 2); var D := b.detail; const L := 5.2; const W := 1.24
	cube(f0, D, 0, 0, L * 2, W * 2, y + .34, y + 1.15, c); cube(f0, D, 0, 0, L * 2, W * 2, y + 2.35, y + 2.85, c * .9); cube(f0, D, 0, 0, L * 2 - .3, W * 2 - .3, y + 1.0, y + 2.4, SOOT); cube(f0, D, -2.0, 0, 2.4, 1.4, y + 2.85, y + 3.05, c * .7)
	for e: float in [0.0, PI]:
		var f := at(x, z, a - PI / 2 + e); f.box(D, -L, L, y + 1.1, y + 1.16, W - .02, W + .03, c * .5)
		for k in 8:
			var u := -L + .15 + k * 1.29; f.box(D, u - .10, u, y + 1.1, y + 2.4, W - .12, W, c * .9)
			if e == 0.0 and k in [1, 5]: f.face(D, u + .05, u + 1.1, y + .4, y + 2.3, W + .01, SOOT * 1.5); f.box(D, u + .55, u + .60, y + .4, y + 2.3, W, W + .03, c * .6); continue
			if not burnt or r.next() < .2: b.glass.quad(f.at(u + .02, y + 1.18, W - .05), f.at(u + 1.17, y + 1.18, W - .05), f.at(u + 1.17, y + 2.32, W - .05), f.at(u + .02, y + 2.32, W - .05), f.nz, Vector4(0, 0, 1, 1), Color(r.next(), 0, 1.0 if r.next() < .3 else 0.0, 0), Color(0, 0, 0, 0), Vector2(1.15, 1.14))
		for u: float in [-3.4, 3.1]:
			for q in 12: var w0 := q * TAU / 12; var w1 := (q + 1) * TAU / 12; Block._face(D, f.at(u, y + .46, W + .01), f.at(u, y + .46, W + .01), f.at(u + cos(w1) * .48, y + .46 + sin(w1) * .48, W + .01), f.at(u + cos(w0) * .48, y + .46 + sin(w0) * .48, W + .01), f.nz, Color(.02, .02, .02) if not burnt else Color(.12, .08, .06)); Block._face(D, f.at(u, y + .46, W + .03), f.at(u, y + .46, W + .03), f.at(u + cos(w1) * .24, y + .46 + sin(w1) * .24, W + .03), f.at(u + cos(w0) * .24, y + .46 + sin(w0) * .24, W + .03), f.nz, Color(.18, .17, .16))
		var g := Geo.Frame.new(f0.at(L * cos(e), 0, 0).x, f0.at(L * cos(e), 0, 0).z, f.nz.x, f.nz.z, f.ax.x, f.ax.z); g.face(b.glass, -1.0, 1.0, y + 1.2, y + 2.3, .02, Color(.3, 0, 1.0 if burnt else 0.0, 0)); g.box(D, -1.24, 1.24, y + .3, y + .5, 0, .1, SOOT); g.box(b.sign, -.7, .7, y + 2.42, y + 2.68, 0, .02, Color(.5, .24, .02, 0) if not burnt and e == 0.0 else Color(.01, .01, .01, 0))
		for u: float in [-.9, .9]: g.box(D, u - .13, u + .13, y + .62, y + .8, 0, .03, Color(.6, .6, .55) if e == 0.0 else Color(.3, .03, .02))
	b.shadow.flat(x - (L if absf(cos(a - PI / 2)) > .5 else W), x + (L if absf(cos(a - PI / 2)) > .5 else W), z - (W if absf(cos(a - PI / 2)) > .5 else L), z + (W if absf(cos(a - PI / 2)) > .5 else L), y + 2.8, Color.BLACK)

## An army lorry with a canvas top.
static func _truck(b: Block, x: float, z: float, a: float, y: float) -> void:
	var f := at(x, z, a - PI / 2); var c := Color(.13, .15, .085); var D := b.detail; cube(f, D, 0, 0, 7.0, 1.0, y + .75, y + .95, SOOT); cube(f, D, -1.1, 0, 4.6, 2.5, y + .95, y + 1.75, c); var cv := Color(.20, .20, .13)
	cube(f, D, -1.1, 0, 4.6, 2.4, y + 1.75, y + 2.7, cv); cube(f, D, -1.1, 0, 4.6, 1.9, y + 2.7, y + 2.95, cv * 1.1)
	for k in 5: cube(f, D, -3.3 + k * 1.1, 0, .07, 2.48, y + 1.75, y + 2.76, cv * .7)
	cube(f, D, 2.15, 0, 1.5, 2.3, y + .8, y + 1.7, c); cube(f, D, 2.05, 0, 1.25, 2.1, y + 1.7, y + 2.45, SOOT * .8); cube(f, D, 2.05, 0, 1.3, 2.2, y + 2.45, y + 2.55, c); cube(f, D, 3.2, 0, .9, 1.7, y + .85, y + 1.6, c * .9); cube(f, D, 3.62, 0, .12, 2.4, y + .6, y + .85, STEEL)
	for n: float in [-1.0, 1.0]:
		for u: float in [1.45, 2.68]: cube(f, D, u, n, .09, .09, y + 1.7, y + 2.46, c)
		cube(f, D, 3.66, n * .65, .05, .24, y + 1.05, y + 1.28, Color(.6, .6, .55))
		for u: float in [-2.7, -1.5, 2.6]:
			var g := at(x, z, a - PI / 2 + (0.0 if n > 0 else PI)); var v := u * n
			for q in 14: var w0 := q * TAU / 14; var w1 := (q + 1) * TAU / 14; Block._face(D, g.at(v, y + .5, 1.2), g.at(v, y + .5, 1.2), g.at(v + cos(w1) * .5, y + .5 + sin(w1) * .5, 1.2), g.at(v + cos(w0) * .5, y + .5 + sin(w0) * .5, 1.2), g.nz, Color(.025, .025, .025)); Block._face(D, g.at(v + cos(w0) * .5, y + .5 + sin(w0) * .5, .85), g.at(v + cos(w1) * .5, y + .5 + sin(w1) * .5, .85), g.at(v + cos(w1) * .5, y + .5 + sin(w1) * .5, 1.2), g.at(v + cos(w0) * .5, y + .5 + sin(w0) * .5, 1.2), g.ax * cos((w0 + w1) / 2) + Vector3.UP * sin((w0 + w1) / 2), Color(.02, .02, .02))
			g.disc(D, v, y + .5, 1.21, .22, c * .8)
	var lx := 3.4 if absf(f.ax.x) > .5 else 1.2; var lz := 1.2 if absf(f.ax.x) > .5 else 3.4; b.shadow.flat(x - lx, x + lx, z - lz, z + lz, y + 2.6, Color.BLACK)

static func _roof(b: Block, x: float, z: float, w: float, l: float, y: float, h: float, c: Color, wall: Geo, wc: Color) -> void: ## ridge along z
	for e: float in [-1.0, 1.0]:
		Block._face(b.detail, Vector3(x + e * (w / 2 + .4), y - .25, z - l / 2 - .4), Vector3(x + e * (w / 2 + .4), y - .25, z + l / 2 + .4), Vector3(x, y + h, z + l / 2 + .4), Vector3(x, y + h, z - l / 2 - .4), Vector3(e * h, w / 2, 0).normalized(), c * .8, c); Block._face(b.shadow, Vector3(x + e * w / 2, y - .2, z - l / 2), Vector3(x + e * w / 2, y - .2, z + l / 2), Vector3(x, y + h - .2, z + l / 2), Vector3(x, y + h - .2, z - l / 2), Vector3(e * h, w / 2, 0).normalized(), Color.BLACK)
		var g := Vector3(x, y + h - .1, z + e * l / 2); Block._face(wall, Vector3(x - w / 2, y, z + e * l / 2), Vector3(x + w / 2, y, z + e * l / 2), g, g, Vector3(0, 0, e), wc)
	for k in int(l / .5): for e: float in [-1.0, 1.0]: var q := z - l / 2 + k * .5; Block._face(b.metal, Vector3(x + e * (w / 2 + .38), y - .22, q), Vector3(x + e * (w / 2 + .38), y - .22, q + .05), Vector3(x + e * .05, y + h + .02, q + .05), Vector3(x + e * .05, y + h + .02, q), Vector3(e * h, w / 2, 0).normalized(), Color(c.r, c.g, c.b, 1) * .6)

static func _nave(b: Block, x: float, z: float, w: float, l: float) -> void:
	var c := Color(.58, .55, .48); var q := Vector4(x - w / 2, z - l / 2, x + w / 2, z + l / 2); const H := 7.0; var k := -1
	for s: Array in Block.sides(q):
		k += 1; var f: Geo.Frame = s[0]; var u: float = s[1]; f.face(b.plaster, 0, u, 0, H, 0, c * .55, c); f.face(b.shadow, 0, u, 0, H, -.4, Color.BLACK); f.box(b.detail, 0, u, H - .3, H, 0, .25, c * .7); f.box(b.detail, 0, u, 0, .8, 0, .18, Color(.3, .3, .28))
		if k > 1:
			var n := int(u / 3.4)
			for m in n: # tall stained windows between buttresses
				var a := (m + .5) * u / n; var warm: Color = b.r.pick([Color(.30, .10, .04, 0), Color(.05, .10, .28, 0), Color(.26, .20, .05, 0)]) * (.16 if b.r.next() < .5 else .02); f.box(b.plaster, a - u / n / 2 - .25, a - u / n / 2 + .25, 0, H - 1.2, 0, .6, c * .8)
				for v in 6: var y0 := 2.0 + v * .62; var hw := .55 * (1.0 if v < 4 else .75 if v == 4 else .4); f.box(b.sign, a - hw, a + hw, y0, y0 + .58, .01, .02, Color(warm.b, warm.r, warm.g, 0) if v % 2 else warm); f.box(b.detail, a - hw - .1, a + hw + .1, y0 + .58, y0 + .62, 0, .07, c * .4)
				f.box(b.detail, a - .04, a + .04, 2.0, 5.6, 0, .08, c * .4)
	_roof(b, x, z, w, l, H, 4.2, Color(.13, .14, .15), b.plaster, c)

static func _tower(b: Block, x: float, z: float) -> void:
	var c := Color(.58, .55, .48); const W := 5.4; const H := 15.0
	for s: Array in Block.sides(Vector4(x - W / 2, z - W / 2, x + W / 2, z + W / 2)):
		var f: Geo.Frame = s[0]; f.face(b.plaster, 0, W, 0, H, 0, c * .55, c); f.face(b.shadow, 0, W, 0, H, -.3, Color.BLACK)
		for y: float in [5.0, 9.5, H - .35]: f.box(b.detail, -.2, W + .2, y, y + .3, 0, .28, c * .75)
		for e: float in [0.0, W]: f.box(b.plaster, e - .3, e + .3, 0, 9.5, 0, .22, c * .85)
		for v in 7: var hw := .8 * (1.0 if v < 5 else .75 if v == 5 else .42); f.face(b.detail, W / 2 - hw, W / 2 + hw, 10.2 + v * .55, 10.75 + v * .55, .02, SOOT * .5) # belfry
		for v in 8: f.box(b.detail, W / 2 - .7, W / 2 + .7, 10.4 + v * .42, 10.5 + v * .42, .02, .12, Color(.2, .16, .12))
		if f.nz.z < -.5: f.face(b.detail, W / 2 - 1.1, W / 2 + 1.1, 0, 3.0, .03, Color(.14, .08, .05)); f.box(b.detail, W / 2 - 1.3, W / 2 + 1.3, 3.0, 3.3, 0, .3, c * .7); f.box(b.detail, W / 2 - .03, W / 2 + .03, 0, 3.0, 0, .07, SOOT); f.disc(b.sign, W / 2, 7.6, .06, .95, Color(.35, .28, .14, 0), 20); f.box(b.detail, W / 2 - .03, W / 2 + .03, 7.6, 8.3, .06, .09, SOOT); f.box(b.detail, W / 2 - .5, W / 2, 7.57, 7.63, .06, .09, SOOT)
		Block._face(b.detail, f.at(-.3, H, .3), f.at(W + .3, H, .3), Vector3(x, H + 8, z), Vector3(x, H + 8, z), f.nz + Vector3.UP * .4, Color(.13, .14, .15)); Block._face(b.shadow, f.at(0, H, 0), f.at(W, H, 0), Vector3(x, H + 7.6, z), Vector3(x, H + 7.6, z), f.nz, Color.BLACK)
	var g := at(x, z); g.pipe(b.detail, Vector3(0, H + 7.8, 0), Vector3(0, H + 9.8, 0), .05, Color(.4, .32, .12), 6); g.pipe(b.detail, Vector3(-.45, H + 9.2, 0), Vector3(.45, H + 9.2, 0), .05, Color(.4, .32, .12), 6)

## A heavy civic front: steps, columns, a clock, blue lamps, boarded doors.
static func _police(b: Block, x: float, z: float, a: float, w: float, l: float) -> void:
	var q := Vector4(x - w / 2, z - l / 2, x + w / 2, z + l / 2); var c := Color(.50, .47, .41); var front := at(x, z, a).nz; const H := 12.0
	for s: Array in Block.sides(q):
		var f: Geo.Frame = s[0]; var u: float = s[1]
		if f.nz.dot(front) < .5: b._facade(f, u, 2, b.concrete, c, Color(.4, .38, .34), 3.2, 1.3, 1.8, .8); f.face(b.concrete, 0, u, 10.0, H, 0, c, c); f.face(b.shadow, 0, u, 0, H, -.4, Color.BLACK); continue
		var m := u / 2; f.face(b.concrete, 0, u, 0, H, 0, c * .6, c); f.face(b.shadow, 0, u, 0, H, -.4, Color.BLACK); f.box(b.concrete, 0, u, 0, 1.0, 0, .3, c * .7)
		var n := int(u / 3.0)
		for k in n:
			var p := (k + .5) * u / n
			if absf(p - m) < 4.4: continue
			for y: float in [1.7, 5.6, 9.0]: var h := 2.2 if y < 8 else 1.5; b.glass.quad(f.at(p - .65, y, .03), f.at(p + .65, y, .03), f.at(p + .65, y + h, .03), f.at(p - .65, y + h, .03), f.nz, Vector4(0, 0, 1, 1), Color(b.r.next(), b._pane(), 0, 0), Color(0, 0, 0, 0), Vector2(1.3, h)); f.box(b.concrete, p - .85, p - .65, y - .1, y + h + .2, 0, .16, c * .9); f.box(b.concrete, p + .65, p + .85, y - .1, y + h + .2, 0, .16, c * .9); f.box(b.concrete, p - .95, p + .95, y + h, y + h + .25, 0, .26, c * .8); f.box(b.metal, p - .03, p + .03, y, y + h, .02, .07, Color(.1, .1, .1, 1)); f.box(b.metal, p - .65, p + .65, y + h * .5, y + h * .5 + .05, .02, .07, Color(.1, .1, .1, 1))
			if b.r.next() < .4: for k2 in 4: f.box(b.detail, p - .8, p + .8, 1.75 + k2 * .5, 2.0 + k2 * .5, .06, .1, Color(.42, .31, .19) * (.7 + b.r.next() * .5))
		for k in 4: f.box(b.concrete, m - 4.6 + k * .1, m + 4.6 - k * .1, k * .18, k * .18 + .18, 0, 2.4 - k * .35, c * .9)
		for e: float in [-3.6, -1.3, 1.3, 3.6]:
			for t in 12: var w0 := t * PI / 11 - .1; var w1 := (t + 1) * PI / 11 - .1; Block._face(b.concrete, f.at(m + e + cos(w0) * .42, .72, 1.1 + sin(w0) * .42), f.at(m + e + cos(w1) * .42, .72, 1.1 + sin(w1) * .42), f.at(m + e + cos(w1) * .36, 8.0, 1.1 + sin(w1) * .36), f.at(m + e + cos(w0) * .36, 8.0, 1.1 + sin(w0) * .36), f.ax * cos((w0 + w1) / 2) + f.nz * sin((w0 + w1) / 2), c * .85)
			f.box(b.concrete, m + e - .55, m + e + .55, 8.0, 8.35, .5, 1.7, c); f.box(b.concrete, m + e - .55, m + e + .55, .7, .95, .5, 1.7, c)
		f.box(b.concrete, m - 4.6, m + 4.6, 8.35, 9.5, 0, 1.9, c); Block._face(b.concrete, f.at(m - 4.8, 9.5, 1.9), f.at(m + 4.8, 9.5, 1.9), f.at(m, 11.6, 1.9), f.at(m, 11.6, 1.9), f.nz, c); Block._face(b.detail, f.at(m - 5, 9.5, 2.0), f.at(m, 11.75, 2.0), f.at(m, 11.75, 0), f.at(m - 5, 9.5, 0), Vector3.UP, c * .5); Block._face(b.detail, f.at(m + 5, 9.5, 2.0), f.at(m, 11.75, 2.0), f.at(m, 11.75, 0), f.at(m + 5, 9.5, 0), Vector3.UP, c * .5); f.disc(b.sign, m, 10.35, 1.95, .5, Color(.35, .30, .18, 0), 20); f.box(b.sign, m - 2.2, m + 2.2, 8.72, 9.12, 1.9, 1.93, Color(.10, .22, .60, 0))
		f.face(b.detail, m - 1.0, m + 1.0, .72, 4.0, .04, Color(.12, .07, .045)); f.box(b.detail, m - 1.2, m + 1.2, 4.0, 4.3, 0, .2, c * .6)
		for k in 5: var y := 1.1 + k * .55; f.box(b.detail, m - 1.2, m + 1.2, y, y + .22, .06, .11, Color(.42, .31, .19) * (.7 + b.r.next() * .5))
		for e: float in [-1.7, 1.7]: f.box(b.sign, m + e - .16, m + e + .16, 3.0, 3.4, .1, .4, Color(.10, .30, 1.0, 0)); f.box(b.detail, m + e - .2, m + e + .2, 3.4, 3.46, .05, .45, SOOT); b.beacons.append(f.at(m + e, 3.2, 1.3))
		f.box(b.concrete, 0, u, H - .5, H, 0, .45, c * .8)
	b.detail.flat(q.x, q.z, q.y, q.w, H, Color(.16, .15, .15)); b.shadow.flat(q.x, q.z, q.y, q.w, H, Color.BLACK)
	for k in 2: b._spawn(b.cars, x + (k * 2 - 1) * w * .10 + (b.r.next() - .5), at(x, z, a).at(0, 0, l / 2 + 5.0).z, &"police", PI / 2 + (b.r.next() - .5) * .9)

static func _flag(b: Block, f: Geo.Frame) -> void:
	for k in 6:
		var w0 := sin(k / 6.0 * 5) * .18; var w1 := sin((k + 1) / 6.0 * 5) * .18
		for s: float in [0.0, 1.0]: Block._face(b.detail, f.at(k * .3, 7.6 - k * .06, w0), f.at(k * .3 + .3, 7.54 - k * .06, w1), f.at(k * .3 + .3, 8.7 - k * .06, w1), f.at(k * .3, 8.76 - k * .06, w0), Vector3(0, 0, 1 - s * 2), Color(.10, .16, .28) if k < 3 else Color(.42, .36, .10))
