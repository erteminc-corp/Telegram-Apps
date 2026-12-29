class_name Block
extends RefCounted
## Builds one city block with the streets it owns. Runs on a worker thread.

const BRICK := [Color(.56, .27, .2), Color(.48, .3, .22), Color(.62, .42, .3), Color(.38, .24, .2), Color(.6, .52, .42)]
const PLASTER := [Color(.72, .62, .45), Color(.52, .58, .55), Color(.7, .68, .62), Color(.62, .46, .38), Color(.46, .5, .58), Color(.66, .56, .52)]
const CONCRETE := [Color(.55, .55, .53), Color(.46, .47, .48), Color(.6, .57, .52)]
const SIGNS := 16
const GF := 3.9 ## ground floor
const FH := 3.05 ## other floors
const BAR := Color(.08, .08, .08, 0.0) ## alpha 0 marks bare metal that rusts

class Emitter:
	var pos: Vector3
	var dir: Vector3
	var kind: int ## 0 manhole, 1 kitchen vent, 2 air conditioner
	var seed01: float
class Lamp:
	var pos: Vector3
	var dir: Vector3
	var seed01: float
	var key: Vector4i
class Spawn:
	var x: float
	var z: float
	var yaw: float
	var type: StringName
	var seed01: float

var i: int
var j: int
var rect: Vector4
var emitters: Array[Emitter] = []
var lamps: Array[Lamp] = []
var spawns: Array[Spawn] = []
var cars: Array[Spawn] = []
var body: ArrayMesh
var detail_mesh: ArrayMesh
var metal_mesh: ArrayMesh
var shadow_mesh: ArrayMesh
var ready := false

var r: U.Rng
var brick := Geo.new(); var plaster := Geo.new(); var concrete := Geo.new()
var detail := Geo.new(); var metal := Geo.new(); var glass := Geo.new(); var sign := Geo.new(); var paving := Geo.new(); var paint := Geo.new(); var shadow := Geo.new()

func _init(ii: int, jj: int) -> void:
	i = ii; j = jj

static func mul(c: Color, k: float) -> Color:
	return Color(c.r * k, c.g * k, c.b * k, c.a)

func _emit(p: Vector3, d: Vector3, kind: int, s: float) -> void:
	var e := Emitter.new(); e.pos = p; e.dir = d; e.kind = kind; e.seed01 = s; emitters.append(e)

func _tint(c: Color, y: float, h: float) -> Color:
	return mul(c, lerpf(.55, 1.0, clampf(y / 3.5, 0, 1)) * lerpf(1.0, .74, clampf((y - h + 1.2) / 1.2, 0, 1)))

func _window(wall: Geo, f: Geo.Frame, u0: float, u1: float, y0: float, y1: float, tint: Color, h: float, trim: Color, arch: float, lit: float) -> void:
	const D := .22
	const K := 1.0 / 2.4
	var a := _tint(tint, y0, h); var b := _tint(tint, y1, h); var ra := mul(a, .8)
	wall.quad(f.at(u0, y0, 0), f.at(u0, y0, -D), f.at(u0, y1, -D), f.at(u0, y1, 0), f.ax, Vector4(0, y0 * K, D * K, y1 * K), ra)
	wall.quad(f.at(u1, y0, -D), f.at(u1, y0, 0), f.at(u1, y1, 0), f.at(u1, y1, -D), -f.ax, Vector4(0, y0 * K, D * K, y1 * K), ra)
	wall.quad(f.at(u0, y1, -D), f.at(u1, y1, -D), f.at(u1, y1, 0), f.at(u0, y1, 0), Vector3.DOWN, Vector4(u0 * K, 0, u1 * K, D * K), mul(b, .6))
	var s := r.next(); var fate := r.next(); var gone := fate < .05
	glass.quad(f.at(u0, y0, -D), f.at(u1, y0, -D), f.at(u1, y1, -D), f.at(u0, y1, -D), f.nz, Vector4(0, 0, 1, 1), Color(s, lit, 1.0 if gone else 0.0, 0), Color(s, lit, 1.0 if gone else 0.0, 0), Vector2(u1 - u0, y1 - y0))
	var w := .055; var n1 := -D + .06; var m := (u0 + u1) / 2
	f.box(metal, u0, u0 + w, y0, y1, -D, n1, trim, false); f.box(metal, u1 - w, u1, y0, y1, -D, n1, trim, false); f.box(metal, u0, u1, y1 - w, y1, -D, n1, trim); f.box(metal, u0, u1, y0, y0 + w, -D, n1, trim, false); f.box(metal, m - .028, m + .028, y0, y1, -D, n1, trim, false)
	if arch > .35: var q := lerpf(y0, y1, .68); f.box(metal, u0, u1, q - .025, q + .025, -D, n1, trim)
	f.box(detail, u0 - .09, u1 + .09, y0 - .09, y0, 0, .13, mul(trim, .8))
	if fate > .93: # boarded up in a hurry
		var y := y0 - .05
		while y < y1 - .1:
			var hh := .16 + r.next() * .07; var sk := (r.next() - .5) * .12; var c := mul(Color(.42, .31, .19), .7 + r.next() * .5); f.box(detail, u0 - .12 + sk, u1 + .12 + sk, y, y + hh, .01, .04, c); y += hh + .02 + r.next() * r.next() * .5

func _pane() -> float:
	return .45 + r.next() * .55 if r.next() < .24 else 0.0

func _ac(f: Geo.Frame, u: float, y: float) -> void:
	var c := Color(.62, .62, .58); f.box(detail, u - .42, u + .42, y, y + .58, .1, .42, c); f.disc(detail, u - .1, y + .29, .425, .24, Color(.04, .04, .045))
	for k in range(1, 4):
		var q := k * .07
		for s in 8: var a := s * TAU / 8; var b := (s + 1) * TAU / 8; f.pipe(metal, Vector3(u - .1 + cos(a) * q, y + .29 + sin(a) * q, .44), Vector3(u - .1 + cos(b) * q, y + .29 + sin(b) * q, .44), .008, Color(.3, .3, .3, 0), 3)
	for k in 5: f.box(metal, u + .2, u + .38, y + .1 + k * .08, y + .13 + k * .08, .42, .435, mul(c, .6), false)
	f.box(metal, u - .34, u - .3, y - .18, y, 0, .4, Color(.2, .2, .2, 0)); f.box(metal, u + .3, u + .34, y - .18, y, 0, .4, Color(.2, .2, .2, 0)); f.pipe(detail, Vector3(u + .4, y + .1, .05), Vector3(u + .4, y - 1.6, .05), .018, Color(.7, .7, .66), 4)
	_emit(f.at(u - .1, y + .3, .6), f.nz, 2, r.next())

func _vent(f: Geo.Frame, u: float, y: float, top: float) -> void:
	var c := Color(.36, .36, .35, 0); f.box(detail, u - .24, u + .24, y, y + .46, 0, .34, Color(c, 1))
	for k in 6: f.box(metal, u - .2, u + .2, y + .05 + k * .065, y + .075 + k * .065, .34, .37, mul(c, .5), false)
	f.box(detail, u - .15, u + .15, y + .46, top - .3, .03, .3, Color(c, 1)); var h := y + 1.2
	while h < top - .5: f.box(metal, u - .17, u + .17, h, h + .05, 0, .32, mul(c, 1.25), false); h += 1.4
	_emit(f.at(u, y + .2, .5), f.nz, 1, r.next())

func _balcony(f: Geo.Frame, u0: float, u1: float, y: float) -> void:
	var m := Color(.09, .1, .1, 0); const D := .85; f.box(detail, u0, u1, y - .14, y, 0, D, Color(.4, .4, .38))
	f.box(metal, u0, u1, y + .95, y + 1.0, D - .05, D, m); f.box(metal, u0, u0 + .04, y + .95, y + 1.0, 0, D, m); f.box(metal, u1 - .04, u1, y + .95, y + 1.0, 0, D, m)
	var u := u0 + .02
	while u < u1: f.box(metal, u, u + .018, y, y + .95, D - .035, D - .017, m, false); u += .16
	var d := .1
	while d < D: f.box(metal, u0, u0 + .018, y, y + .95, d, d + .018, m, false); f.box(metal, u1 - .018, u1, y, y + .95, d, d + .018, m, false); d += .18
	if r.next() < .45:
		u = u0 + .2
		while u < u1 - .4: var w := .3 + r.next() * .35; var h := .4 + r.next() * .5; f.box(detail, u, u + w, y + .98 - h, y + 1.02, D, D + .02, mul(r.pick([Color(.8, .8, .78), Color(.5, .15, .12), Color(.2, .3, .45), Color(.7, .6, .4)]), .8)); u += w + .08

func _shop(f: Geo.Frame, w: float) -> void:
	var trim: Color = r.pick([Color(.08, .13, .11), Color(.2, .07, .05), Color(.1, .1, .12), Color(.3, .24, .16)]); var lit := .7 + r.next() * .3 if r.next() < .6 else 0.0; const D := .32; var h := GF; var top := h - .75
	f.box(detail, 0, .35, 0, h, -D, .04, trim); f.box(detail, w - .35, w, 0, h, -D, .04, trim); f.box(detail, .35, w - .35, top, h, -D, .05, trim); f.box(detail, .35, w - .35, 0, .5, -D, 0, mul(trim, .8))
	var door := .35 if r.next() < .5 else w - 1.6; var a := 1.65 if door < 1 else .35; var b := w - .35 if door < 1 else w - 1.7; var n := maxi(1, roundi((b - a) / 1.7)); var broken := r.next() < .25
	var room := r.next()
	for k in n:
		var u0 := lerpf(a, b, float(k) / n); var u1 := lerpf(a, b, float(k + 1) / n); var gone := 1.0 if broken and k == 0 else .5
		f.face_uv(glass, u0, u1, .5, top, -.14, Color(room, lit, gone, 1), Vector4((u0 - a) / (b - a), 0, (u1 - a) / (b - a), 1)); f.box(detail, u0 - .04, u0 + .04, .5, top, -.18, -.08, trim, false)
	f.face(detail, door, door + 1.25, 0, .12, -.2, mul(trim, .5)); f.face_uv(glass, door, door + 1.25, .12, 2.25, -.2, Color(room, lit * .8, .5, 1), Vector4(0, 0, .4, .8))
	for e: float in [door, door + 1.17]: f.box(detail, e, e + .08, 0, 2.3, -.24, -.14, trim, false)
	f.box(detail, door, door + 1.25, 2.25, top, -.24, -.1, trim); f.box(metal, door + .12, door + .16, .9, 1.3, -.14, -.09, Color(.6, .55, .4, 0))
	var s := int(r.next() * SIGNS); var on := 1.0 if r.next() < .72 else .06; var sw := minf(w - .8, 2.9); var c0 := (w - sw) / 2; var v := (s >> 1) / 8.0; var uu := (s % 2) / 2.0
	f.box(detail, c0 - .05, c0 + sw + .05, top + .03, h - .02, .05, .17, Color(.05, .05, .055)); f.face_uv(sign, c0, c0 + sw, top + .06, h - .05, .176, Color(on, on, on), Vector4(uu, v + .125, uu + .5, v))
	if broken: # glass on the pavement
		for k in 14: var q := f.at(a + r.next() * 1.8, Town.CURB + .012, .1 + r.next() * 1.1); var z := .03 + r.next() * .07; var w0 := r.next() * TAU; metal.quad(q, q + Vector3(cos(w0), .02, sin(w0)) * z, q + Vector3(cos(w0 - .9), .01, sin(w0 - .9)) * z, q + Vector3(cos(w0 - 1.6), 0, sin(w0 - 1.6)) * z * .6, Vector3.UP, Vector4(0, 0, 1, 1), Color(.35, .42, .42, 1))
	if r.next() < .45: # striped awning
		var n2 := roundi(w / .42); var ca: Color = r.pick([Color(.5, .1, .08), Color(.1, .25, .18), Color(.14, .2, .36), Color(.55, .4, .14)]); var y := top - .02; var nn := f.nz * .5 + Vector3.UP * .86
		for k in n2:
			var u0 := lerpf(.1, w - .1, float(k) / n2); var u1 := lerpf(.1, w - .1, float(k + 1) / n2); var c: Color = ca if k % 2 else Color(.6, .58, .52); var uv := Vector4(0, 0, 1, 1)
			detail.quad(f.at(u0, y - .55, 1.05), f.at(u1, y - .55, 1.05), f.at(u1, y, .05), f.at(u0, y, .05), nn, uv, c); detail.quad(f.at(u1, y - .56, 1.05), f.at(u0, y - .56, 1.05), f.at(u0, y - .01, .05), f.at(u1, y - .01, .05), -nn, uv, mul(c, .4)); f.face(detail, u0, u1, y - .75, y - .55, 1.05, mul(c, .9))

func _shutter(f: Geo.Frame, u0: float, u1: float, h: float) -> void:
	var c: Color = r.pick([Color(.26, .3, .32), Color(.34, .2, .14), Color(.2, .27, .22)])
	for k in int(h / .13): f.box(detail, u0, u1, k * .13, k * .13 + .1, -.2, -.13, c, false)
	f.face(detail, u0, u1, 0, h, -.2, mul(c, .4)); f.box(detail, u0 - .08, u0, 0, h, -.2, .03, mul(c, .7), false); f.box(detail, u1, u1 + .08, 0, h, -.2, .03, mul(c, .7), false); f.box(detail, u0 - .08, u1 + .08, h, h + .3, -.2, .08, mul(c, .8))

func _facade(f: Geo.Frame, w: float, floors: int, wall: Geo, tint: Color, trim: Color, bay: float, ww: float, wh: float, ornate: float) -> void:
	var h := GF + floors * FH; var t := r.next()
	var strip := func(u0: float, u1: float, y0: float, y1: float) -> void: f.face(wall, u0, u1, y0, y1, 0, _tint(tint, y0, h), _tint(tint, y1, h))
	if t < .46 and w > 5.5: _shop(f, w)
	elif t < .62 and w > 5.0:
		var u0 := w / 2 - 1.5; var u1 := w / 2 + 1.5; strip.call(0.0, u0, 0.0, GF); strip.call(u1, w, 0.0, GF); strip.call(u0, u1, 2.9, GF); _shutter(f, u0, u1, 2.6)
		if u0 > 1.4: _vent(f, u0 - .75, 1.9, h)
	else:
		var n := maxi(1, int(w / bay)); var bw := w / n; var d := int(r.next() * n)
		for k in n:
			var a := k * bw; var m := a + bw / 2
			if k == d:
				var u0 := m - .55; var u1 := m + .55; strip.call(a, u0, 0.0, GF); strip.call(u1, a + bw, 0.0, GF); strip.call(u0, u1, 2.45, GF); var dc: Color = r.pick([Color(.2, .1, .06), Color(.08, .14, .13), Color(.16, .16, .18)])
				f.face(detail, u0, u1, 0, 2.45, -.28, dc); wall.quad(f.at(u0, 0, 0), f.at(u0, 0, -.28), f.at(u0, 2.45, -.28), f.at(u0, 2.45, 0), f.ax, Vector4(0, 0, .1, 1), mul(tint, .45)); wall.quad(f.at(u1, 0, -.28), f.at(u1, 0, 0), f.at(u1, 2.45, 0), f.at(u1, 2.45, -.28), -f.ax, Vector4(0, 0, .1, 1), mul(tint, .45))
				for y0: float in [.2, 1.2]: f.box(detail, u0 + .1, u1 - .1, y0, y0 + .8, -.28, -.25, mul(dc, 1.3), false)
				f.box(detail, u0 - .15, u1 + .15, 0, .14, -.28, .35, Color(.35, .35, .34)); f.box(detail, u0 - .25, u1 + .25, 2.55, 2.67, 0, .7, Color(.3, .3, .3)); f.box(metal, u1 - .2, u1 - .16, 1.0, 1.12, -.25, -.19, Color(.5, .45, .3, 1))
				if r.next() < .7: f.box(sign, m - .12, m + .12, 2.42, 2.52, .1, .2, Color(1.6, .9, .4, 0)) # light over the door
			else:
				var u0 := m - ww / 2; var u1 := m + ww / 2; strip.call(a, u0, 0.0, GF); strip.call(u1, a + bw, 0.0, GF); strip.call(u0, u1, 0.0, 1.15); strip.call(u0, u1, 2.85, GF); _window(wall, f, u0, u1, 1.15, 2.85, tint, h, trim, 1, _pane())
				var u := u0 + .12
				while u < u1: f.box(metal, u, u + .018, 1.12, 2.88, .03, .05, BAR, false); u += .15
				f.box(metal, u0 - .03, u1 + .03, 2.0, 2.03, .025, .055, BAR)
		if r.next() < .4 and n > 1: _vent(f, ((d + 1) % n) * bw + .32, 2.95, h)
	var n := maxi(1, int(w / bay)); var bw := w / n; var bal := int(r.next() * n) if r.next() < .55 else -1
	for k in floors:
		var y := GF + k * FH; var y0 := y + .85; var y1 := minf(y0 + wh, y + FH - .35); strip.call(0.0, w, y, y0); strip.call(0.0, w, y1, y + FH)
		for q in n:
			var a := q * bw; var m := a + bw / 2; var u0 := m - ww / 2; var u1 := m + ww / 2; strip.call(a, u0, y0, y1); strip.call(u1, a + bw, y0, y1); _window(wall, f, u0, u1, y0, y1, tint, h, trim, ornate, _pane())
			if ornate > .6: f.box(detail, u0 - .14, u1 + .14, y1 + .03, y1 + .2, 0, .12, mul(trim, .85))
			if q == bal: _balcony(f, u0 - .35, u1 + .35, y + .55)
			elif r.next() < .17: _ac(f, minf(u1 + .1, w - .6), y0 - .8)
		if ornate > .3: f.box(detail, 0, w, y - .09, y + .09, 0, .09, mul(trim, .7))
	f.box(detail, 0, w, h - .32, h - .1, 0, .26, mul(trim, .75)); f.box(detail, 0, w, h - .1, h + .06, 0, .42, mul(trim, .85))
	if ornate > .5:
		var u := .2
		while u < w - .2: f.box(detail, u, u + .16, h - .55, h - .32, 0, .22, mul(trim, .7)); u += .5
	strip.call(0.0, w, h, h + .7)
	var pu := .14 if r.next() < .5 else w - .14; f.pipe(detail, Vector3(pu, .25, .1), Vector3(pu, h - .3, .1), .055, Color(.13, .135, .13)); var hh := 2.0
	while hh < h: f.box(metal, pu - .08, pu + .08, hh, hh + .05, 0, .17, Color(.2, .2, .2, 0), false); hh += 3
	if r.next() < .3: # projecting sign
		var s := int(r.next() * SIGNS); var uu := (s % 2) / 2.0; var v := (s >> 1) / 8.0; const Y := 4.3; const N0 := .2; const N1 := 1.45; const H := .32; var e := .5 + r.next() * .5; var un := w * (.3 + r.next() * .4); var uv := Vector4(uu, v + .125, uu + .5, v); var c := Color(e, e, e)
		f.box(detail, un - .05, un + .05, Y - .02, Y + H + .02, N0 - .02, N1 + .02, Color(.05, .05, .05)); sign.quad(f.at(un + .055, Y, N1), f.at(un + .055, Y, N0), f.at(un + .055, Y + H, N0), f.at(un + .055, Y + H, N1), f.ax, uv, c); sign.quad(f.at(un - .055, Y, N0), f.at(un - .055, Y, N1), f.at(un - .055, Y + H, N1), f.at(un - .055, Y + H, N0), -f.ax, uv, c)

static func sides(b: Vector4) -> Array:
	return [[Geo.Frame.new(b.x, b.w, 1, 0, 0, 1), b.z - b.x], [Geo.Frame.new(b.z, b.y, -1, 0, 0, -1), b.z - b.x], [Geo.Frame.new(b.z, b.w, 0, -1, 1, 0), b.w - b.y], [Geo.Frame.new(b.x, b.y, 0, 1, -1, 0), b.w - b.y]]

func _split(q: Vector4, lots: Array[Vector4]) -> void:
	var w := q.z - q.x; var d := q.w - q.y; var m := maxf(w, d)
	if m > 17 or (m > 12.5 and r.next() < .55):
		var k := .4 + r.next() * .2
		if w > d: var x := lerpf(q.x, q.z, k); _split(Vector4(q.x, q.y, x, q.w), lots); _split(Vector4(x, q.y, q.z, q.w), lots)
		else: var z := lerpf(q.y, q.w, k); _split(Vector4(q.x, q.y, q.z, z), lots); _split(Vector4(q.x, z, q.z, q.w), lots)
	else: lots.append(q)

func _manhole(x: float, z: float) -> void:
	const N := 14
	for k in N:
		var a := k * TAU / N; var b := (k + 1) * TAU / N; var pa := Vector3(cos(a), 0, -sin(a)); var pb := Vector3(cos(b), 0, -sin(b)); var o := Vector3(x, 0, z)
		for s: Vector4 in [Vector4(0, .1, .02, 1), Vector4(.1, .2, .014, .5), Vector4(.2, .27, .02, 1.1), Vector4(.27, .31, .012, .15), Vector4(.31, .4, .018, .9)]:
			var y := Vector3(0, s.z, 0); detail.quad(o + pa * s.x + y, o + pa * s.y + y, o + pb * s.y + y, o + pb * s.x + y, Vector3.UP, Vector4(0, 0, 1, 1), mul(Color(.1, .1, .105), s.w * (.8 if k % 2 else 1.15)))
	_emit(Vector3(x, .05, z), Vector3.ZERO, 0, r.next())

func _spawn(to: Array[Spawn], x: float, z: float, type: StringName, yaw: float) -> void:
	var s := Spawn.new(); s.x = x; s.z = z; s.type = type; s.yaw = yaw; s.seed01 = r.next(); to.append(s)

func _lamp(x: float, z: float, dx: float, dz: float, k: Vector4i) -> void:
	var l := Lamp.new(); l.pos = Vector3(x, 0, z); l.dir = Vector3(dx, 0, dz); l.seed01 = r.next(); l.key = k; lamps.append(l)

func build(town_seed: int, mats: Dictionary) -> void:
	var town := Town.new(town_seed); r = U.Rng.new(int(U.hash4(i, j, 7, town_seed) * 4294967295.0)); var b := town.block(i, j); rect = b; glass.size2 = true
	var lots: Array[Vector4] = []; _split(b, lots)
	for q in lots:
		var kind := 0 if r.next() < .42 else 1 if r.next() < .7 else 2; var wall: Geo = [brick, plaster, concrete][kind]; var tint: Color = mul(r.pick([BRICK, PLASTER, CONCRETE][kind]), .85 + r.next() * .35); var floors := 2 + int(r.next() * r.next() * 5.5 + r.next() * 1.4)
		var trim: Color = r.pick([Color(.62, .6, .55), Color(.3, .28, .25), Color(.45, .34, .24), Color(.5, .52, .52)]); var bay := 2.5 + r.next() * .9; var ww := 1.15 + r.next() * .5; var wh := 1.55 + r.next() * .35; var ornate := r.next(); var h := GF + floors * FH; var s := -1; const E := .01
		for fw: Array in sides(q):
			s += 1; var f: Geo.Frame = fw[0]; var w: float = fw[1]
			var street: bool = [absf(q.w - b.w) < E, absf(q.y - b.y) < E, absf(q.z - b.z) < E, absf(q.x - b.x) < E][s]
			if street: _facade(f, w, floors, wall, tint, trim, bay, ww, wh, ornate); f.face(shadow, 0, w, 0, h + .6, -.4, Color.BLACK)
			else: f.face(wall, 0, w, 0, h + .7, 0, mul(tint, .7)); f.face(shadow, 0, w, 0, h, -.05, Color.BLACK)
			f.box(detail, 0, w, h + .7, h + .8, -.3, .06, mul(trim, .6))
		detail.flat(q.x, q.z, q.y, q.w, h + .1, Color(.16, .15, .15)); shadow.flat(q.x, q.z, q.y, q.w, h + .1, Color.BLACK)
		for k in 3:
			var f := Geo.Frame.new(lerpf(q.x + 1, q.z - 1.6, r.next()), lerpf(q.y + 1.6, q.w - 1, r.next()), 1, 0, 0, 1); var t := .8 + r.next() * 1.8; f.box(brick if r.next() < .5 else detail, 0, .8 + r.next() * .6, h, h + .7 + t, -.7, 0, Color(.4, .3, .27), false)
			if r.next() < .5: f.pipe(detail, Vector3(.3, h + .7 + t, -.35), Vector3(.3, h + 1.5 + t, -.35), .12, Color(.25, .25, .25))
		if r.next() < .55:
			var f := Geo.Frame.new(lerpf(q.x + 1, q.z - 1, r.next()), lerpf(q.y + 1, q.w - 1, r.next()), 1, 0, 0, 1); f.pipe(detail, Vector3(0, h, 0), Vector3(0, h + 4, 0), .03, Color(.2, .2, .2), 4)
			for k in 4: f.pipe(detail, Vector3(-.6 + k * .08, h + 2.6 + k * .4, 0), Vector3(.6 - k * .08, h + 2.6 + k * .4, 0), .018, Color(.2, .2, .2), 3)
	# pavement ring and kerb
	const SW := Town.SW
	const CURB := Town.CURB
	var o := Vector4(b.x - SW, b.y - SW, b.z + SW, b.w + SW); var pc := Color(.78, .77, .74)
	paving.flat(o.x, o.z, o.y, b.y, CURB, pc); paving.flat(o.x, o.z, b.w, o.w, CURB, pc); paving.flat(o.x, b.x, b.y, b.w, CURB, pc); paving.flat(b.z, o.z, b.y, b.w, CURB, pc)
	for fw: Array in sides(o): var f: Geo.Frame = fw[0]; f.face(paving, 0, fw[1], 0, CURB, 0, Color(.62, .62, .6)); f.box(paving, 0, fw[1], CURB, CURB + .012, -.16, 0, Color(.95, .94, .9), false)
	# streets owned by this block: the one below (z) and the one to the left (x)
	var zc := town.z_street(j); var zw := town.z_width(j); var xc := town.x_street(i, j); var xw := town.x_width(i, j); var hz := zw / 2 - SW; var hx := xw / 2 - SW; var worn := Color(.62, .61, .56); var lx := o.z - o.x; var lz := o.w - o.y
	var x := o.x
	while x < o.z - 1.5:
		if r.next() < .86: paint.flat(x, x + 1.9, zc - .06, zc + .06, .008, worn)
		x += 4.2
	var z := o.y
	while z < o.w - 1.5:
		if r.next() < .86: paint.flat(xc - .06, xc + .06, z, z + 1.9, .008, worn)
		z += 4.2
	if r.next() < .75:
		x = xc - hx + .2
		while x < xc + hx - .4: paint.flat(x, x + .45, o.y + 1.2, o.y + 3.4, .008, worn); x += .85
	_manhole(o.x + lx * (.15 + r.next() * .7), zc + (r.next() - .5) * hz)
	if r.next() < .75: _manhole(xc + (r.next() - .5) * hx, o.y + lz * (.2 + r.next() * .6))
	for t: float in [.2, .75]:
		x = o.x + lx * t; z = o.y - .22; detail.flat(x - .04, x + .66, z - .19, z + .19, .009, Color(.02, .02, .02))
		for k in 7: detail.flat(x + k * .09, x + k * .09 + .05, z - .16, z + .16, .014, Color(.16, .16, .17))
	var nx := maxi(1, roundi(lx / 21)); var nz := maxi(1, roundi(lz / 21))
	for k in nx: var up := posmod(k + i, 2) == 0; _lamp(o.x + lx * (k + .5) / nx, o.y + .3 if up else zc - hz - .3, 0, -1 if up else 1, Vector4i(i, j, 0, k))
	for k in nz: var up := posmod(k + j, 2) == 0; _lamp(o.x + .3 if up else xc - hx - .3, o.y + lz * (k + .5) / nz, -1 if up else 1, 0, Vector4i(i, j, 1, k))
	var upf := Geo.Frame.new(0, 0, 1, 0, 0, 1)
	for k in 3:
		x = o.x + lx * r.next(); var y := 6.5 + r.next() * 3.5; var x2 := x + (r.next() - .5) * 5; var prev := Vector3(x, y, zc - zw / 2)
		for s in 6: var t := (s + 1) / 6.0; var q := Vector3(lerpf(x, x2, t), y - sin(t * PI) * .5, zc - zw / 2 + zw * t); upf.pipe(detail, prev, q, .014, Color(.03, .03, .03), 3); prev = q
	# loose things
	for along: bool in [true, false]:
		for h in 2 + int(r.next() * 3):
			var t := .08 + r.next() * .84; var s := 1.0 if r.next() < .6 else -1.0; var dt := .9 / (lx if along else lz); var y := (PI if s > 0 else 0.0) if along else (-PI / 2 if s > 0 else PI / 2)
			for k in 1 + int(r.next() * 3): _at(along, t + k * dt, s * (.5 + r.next() * .2), &"bin" if r.next() < .7 else &"can", y + (r.next() - .5) * .5, o, zc - hz, xc - hx)
			for k in 3:
				if r.next() < .75: _at(along, t + (r.next() - .3) * 4 * dt, s * (.15 + r.next() * 1.2), r.pick([&"bag", &"bag", &"box", &"box", &"bottle"]), r.next() * TAU, o, zc - hz, xc - hx)
		for k in 5: _road(along, r.pick([&"bottle", &"tin", &"box", &"tin", &"bag"]), r.next(), r.next() * 1.8 - .9, o, zc, hz, xc, hx)
		if r.next() < .4:
			var t := r.next(); var side := 1.0 if r.next() < .5 else -1.0
			for k in 3: _road(along, &"cone", t + k * .04, side * (.85 - k * .25), o, zc, hz, xc, hx)
	if r.next() < .62: _spawn(cars, o.x + lx * (.2 + r.next() * .6), o.y - .35 if r.next() < .5 else zc - hz + .35, &"car", (PI / 2 if r.next() < .5 else -PI / 2) + (r.next() - .5) * .25)
	if r.next() < .5: _spawn(cars, o.x - .35 if r.next() < .5 else xc - hx + .35, o.y + lz * (.25 + r.next() * .5), &"car", (0.0 if r.next() < .5 else PI) + (r.next() - .5) * .25)
	body = ArrayMesh.new()
	for k: StringName in [&"brick", &"plaster", &"concrete", &"glass", &"sign", &"paving", &"paint"]: _surface(body, get(k), mats[k])
	detail_mesh = ArrayMesh.new(); _surface(detail_mesh, detail, mats.detail); metal_mesh = ArrayMesh.new(); _surface(metal_mesh, metal, mats.metal); shadow_mesh = ArrayMesh.new(); _surface(shadow_mesh, shadow, mats.shadow)
	brick = null; plaster = null; concrete = null; detail = null; metal = null; glass = null; sign = null; paving = null; paint = null; shadow = null; ready = true

func _surface(m: ArrayMesh, g: Geo, mat: Material) -> void:
	if g.x.is_empty(): return
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, g.arrays()); m.surface_set_material(m.get_surface_count() - 1, mat)

func _at(along: bool, t: float, off: float, type: StringName, yaw: float, o: Vector4, zl: float, xl: float) -> void:
	if along: _spawn(spawns, lerpf(o.x, o.z, t), o.y + off if off > 0 else zl + off, type, yaw)
	else: _spawn(spawns, o.x + off if off > 0 else xl + off, lerpf(o.y, o.w, t), type, yaw)

func _road(along: bool, type: StringName, t: float, k: float, o: Vector4, zc: float, hz: float, xc: float, hx: float) -> void:
	if along: _spawn(spawns, lerpf(o.x, o.z, t), zc + k * hz, type, r.next() * TAU)
	else: _spawn(spawns, xc + k * hx, lerpf(o.y, o.w, t), type, r.next() * TAU)
