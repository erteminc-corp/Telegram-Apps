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
	var y := 0.0
	var yaw: float
	var type: StringName
	var seed01: float

var i: int
var j: int
var rect: Vector4
var reach: Vector4 ## rect and the bridge or tunnel that belongs to it
var emitters: Array[Emitter] = []
var lamps: Array[Lamp] = []
var spawns: Array[Spawn] = []
var cars: Array[Spawn] = []
var kits: Array[Spawn] = [] ## repair boxes
var beacons: Array[Vector3] = [] ## blue lamps that flash
var fires: Array[Vector3] = [] ## burning barrels
var style := 0
var glows: Array[Vector3] = [] ## lamps in tunnels and under bridges
var town: Town
var body: ArrayMesh
var detail_mesh: ArrayMesh
var metal_mesh: ArrayMesh
var shadow_mesh: ArrayMesh
var ready := false

var r: U.Rng
var brick := Geo.new(); var plaster := Geo.new(); var concrete := Geo.new()
var detail := Geo.new(); var metal := Geo.new(); var glass := Geo.new(); var sign := Geo.new(); var paving := Geo.new(); var paint := Geo.new(); var earth := Geo.new(); var shadow := Geo.new(); var road := Geo.new(); var marks := Geo.new()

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
	var tower := style == Town.PANEL
	if style == Town.CENTRE and w > 5.5: # shop beside shop
		var m := maxi(1, int(w / 8.5))
		for k in m: var o := f.at(w * k / m, 0, 0); _shop(Geo.Frame.new(o.x, o.z, f.ax.x, f.ax.z, f.nz.x, f.nz.z), w / m)
	elif t < (.12 if tower else .46) and w > 5.5: _shop(f, w)
	elif t < .62 and w > 5.0:
		var u0 := w / 2 - 1.5; var u1 := w / 2 + 1.5; strip.call(0.0, u0, 0.0, GF); strip.call(u1, w, 0.0, GF); strip.call(u0, u1, 2.9, GF); _shutter(f, u0, u1, 2.6)
		if r.next() < .55: _tag(f, w / 2, .25, 2.2, 10 if r.next() < .6 else 11, -.112, .8)
		elif r.next() < .5: _tag(f, w / 2, .1, 1.9, 9 if r.next() < .5 else 8, -.112)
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
				if r.next() < .30: _tag(f, m, .75, 1.0, 14, -.24, .8)
				elif r.next() < .25: _tag(f, m, .85, 1.0, 9, -.24)
				if r.next() < .7: f.box(sign, m - .12, m + .12, 2.42, 2.52, .1, .2, Color(1.6, .9, .4, 0)) # light over the door
			else:
				var u0 := m - ww / 2; var u1 := m + ww / 2; var free := (bw - ww) / 2
				if free > .5 and r.next() < .34: _tag(f, a + free * .5, 1.05, minf(1.0, free * 1.4), 12 if r.next() < .55 else 13)
				if r.next() < .10: _tag(f, a + free * .5, .35, 1.6, 8)
				strip.call(a, u0, 0.0, GF); strip.call(u1, a + bw, 0.0, GF); strip.call(u0, u1, 0.0, 1.15); strip.call(u0, u1, 2.85, GF); _window(wall, f, u0, u1, 1.15, 2.85, tint, h, trim, 1, _pane())
				var u := u0 + .12
				while u < u1: f.box(metal, u, u + .018, 1.12, 2.88, .03, .05, BAR, false); u += .15
				f.box(metal, u0 - .03, u1 + .03, 2.0, 2.03, .025, .055, BAR)
		if r.next() < .4 and n > 1: _vent(f, ((d + 1) % n) * bw + .32, 2.95, h)
	var n := maxi(1, int(w / bay)); var bw := w / n; var bal := int(r.next() * n) if r.next() < .55 or tower else -1
	for k in floors:
		var y := GF + k * FH; var y0 := y + .85; var y1 := minf(y0 + wh, y + FH - .35); strip.call(0.0, w, y, y0); strip.call(0.0, w, y1, y + FH)
		for q in n:
			var a := q * bw; var m := a + bw / 2; var u0 := m - ww / 2; var u1 := m + ww / 2; strip.call(a, u0, y0, y1); strip.call(u1, a + bw, y0, y1); _window(wall, f, u0, u1, y0, y1, tint, h, trim, ornate, _pane())
			if ornate > .6: f.box(detail, u0 - .14, u1 + .14, y1 + .03, y1 + .2, 0, .12, mul(trim, .85))
			if tower and q % 3 == bal % 3: _loggia(f, u0 - .5, u1 + .5, y + .1, tint)
			elif q == bal: _balcony(f, u0 - .35, u1 + .35, y + .55)
			elif r.next() < .17: _ac(f, minf(u1 + .1, w - .6), y0 - .8)
		if tower: # joints between the panels
			f.box(detail, 0, w, y - .03, y + .03, 0, .015, mul(tint, .45), false)
			for q in range(1, n): f.box(detail, q * bw - .025, q * bw + .025, y, y + FH, 0, .015, mul(tint, .45), false)
		elif ornate > .3: f.box(detail, 0, w, y - .09, y + .09, 0, .09, mul(trim, .7))
	f.box(detail, 0, w, h - .32, h - .1, 0, .26, mul(trim, .75)); f.box(detail, 0, w, h - .1, h + .06, 0, .42, mul(trim, .85))
	if ornate > .5:
		var u := .2
		while u < w - .2: f.box(detail, u, u + .16, h - .55, h - .32, 0, .22, mul(trim, .7)); u += .5
	strip.call(0.0, w, h, h + .7)
	var pu := .14 if r.next() < .5 else w - .14; f.pipe(detail, Vector3(pu, .25, .1), Vector3(pu, h - .3, .1), .055, Color(.13, .135, .13)); var hh := 2.0
	while hh < h: f.box(metal, pu - .08, pu + .08, hh, hh + .05, 0, .17, Color(.2, .2, .2, 0), false); hh += 3
	if style == Town.CENTRE and r.next() < .6: _neon(f, w * (.2 + r.next() * .6), h)
	if r.next() < .3: # projecting sign
		var s := int(r.next() * SIGNS); var uu := (s % 2) / 2.0; var v := (s >> 1) / 8.0; const Y := 4.3; const N0 := .2; const N1 := 1.45; const H := .32; var e := .5 + r.next() * .5; var un := w * (.3 + r.next() * .4); var uv := Vector4(uu, v + .125, uu + .5, v); var c := Color(e, e, e)
		f.box(detail, un - .05, un + .05, Y - .02, Y + H + .02, N0 - .02, N1 + .02, Color(.05, .05, .05)); sign.quad(f.at(un + .055, Y, N1), f.at(un + .055, Y, N0), f.at(un + .055, Y + H, N0), f.at(un + .055, Y + H, N1), f.ax, uv, c); sign.quad(f.at(un - .055, Y, N0), f.at(un - .055, Y, N1), f.at(un - .055, Y + H, N1), f.at(un - .055, Y + H, N0), -f.ax, uv, c)

## A glazed-in balcony of a panel block, no two alike.
func _loggia(f: Geo.Frame, u0: float, u1: float, y: float, tint: Color) -> void:
	const D := 1.0; var c: Color = r.pick([mul(tint, .8), Color(.30, .38, .42), Color(.46, .36, .22), Color(.34, .42, .32), Color(.44, .44, .42)]); f.box(detail, u0, u1, y - .1, y, 0, D, Color(.4, .4, .38)); f.box(detail, u0, u1, y, y + 1.0, D - .06, D, c)
	for u: float in [u0, u1 - .06]: f.box(detail, u, u + .06, y, y + 1.0, 0, D, c, false)
	if r.next() < .45: # glazed
		for k in 5: var u := lerpf(u0, u1 - .05, k / 4.0); f.box(detail, u, u + .05, y + 1.0, y + 2.45, D - .06, D - .01, Color(.5, .5, .48), false)
		f.box(detail, u0, u1, y + 2.4, y + 2.5, 0, D, Color(.35, .35, .34)); var s := r.next(); var lit := _pane(); glass.quad(f.at(u0, y + 1.0, D - .05), f.at(u1, y + 1.0, D - .05), f.at(u1, y + 2.4, D - .05), f.at(u0, y + 2.4, D - .05), f.nz, Vector4(0, 0, 1, 1), Color(s, lit, 0, 0), Color(s, lit, 0, 0), Vector2(u1 - u0, 1.4))
	elif r.next() < .5: # washing left out
		var u := u0 + .15
		while u < u1 - .4: var w := .28 + r.next() * .3; f.box(detail, u, u + w, y + 1.15 - r.next() * .3, y + 1.9, D - .2, D - .18, mul(r.pick([Color(.7, .7, .68), Color(.45, .14, .12), Color(.18, .26, .42), Color(.6, .5, .3)]), .8), false); u += w + .1

## A tall sign of coloured tubes.
func _neon(f: Geo.Frame, u: float, h: float) -> void:
	var c: Color = r.pick([Color(1.0, .08, .10, 0), Color(.08, .55, 1.0, 0), Color(1.0, .30, .05, 0), Color(.15, .95, .45, 0), Color(.9, .12, .8, 0)]); var y0 := 4.6; var y1 := minf(h - .6, y0 + 3.5 + r.next() * 4); var on := 1.0 if r.next() < .75 else .02; c = mul(c, .55 * on)
	f.box(detail, u - .07, u + .07, y0, y1, .25, 1.35, Color(.04, .04, .045))
	for s: float in [-1.0, 1.0]:
		var o := u + s * .085
		for q: Array in [[y0 + .1, y0 + .16, .32, 1.28], [y1 - .16, y1 - .1, .32, 1.28], [y0 + .1, y1 - .1, .32, .38], [y0 + .1, y1 - .1, 1.22, 1.28]]: _face(sign, f.at(o, q[0], q[2]), f.at(o, q[0], q[3]), f.at(o, q[1], q[3]), f.at(o, q[1], q[2]), f.ax * s, c)
		var y := y1 - .4; var k := 0
		while y > y0 + .8: # strokes that look like letters from afar
			for m in 3: var a := r.next() < .5; var p := .48 + m * .22; _face(sign, f.at(o, y - .5, p), f.at(o, y - .5, p + (.06 if a else .22)), f.at(o, y - (.0 if a else .44), p + (.06 if a else .22)), f.at(o, y - (.0 if a else .44), p), f.ax * s, mul(Color(1, .85, .6, 0), .5 * on))
			y -= .72; k += 1
	if on > .5: glows.append(f.at(u, y0, 1.6))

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
	if not town.open(x, z): return
	for k in N:
		var a := k * TAU / N; var b := (k + 1) * TAU / N; var pa := Vector3(cos(a), 0, -sin(a)); var pb := Vector3(cos(b), 0, -sin(b)); var o := Vector3(x, 0, z)
		for s: Vector4 in [Vector4(0, .1, .02, 1), Vector4(.1, .2, .014, .5), Vector4(.2, .27, .02, 1.1), Vector4(.27, .31, .012, .15), Vector4(.31, .4, .018, .9)]:
			var y := Vector3(0, s.z, 0); detail.quad(o + pa * s.x + y, o + pa * s.y + y, o + pb * s.y + y, o + pb * s.x + y, Vector3.UP, Vector4(0, 0, 1, 1), mul(Color(.1, .1, .105), s.w * (.8 if k % 2 else 1.15)))
	_emit(Vector3(x, .05, z), Vector3.ZERO, 0, r.next())

func _spawn(to: Array[Spawn], x: float, z: float, type: StringName, yaw: float) -> void:
	if type != &"kit" and not town.open(x, z): return
	var s := Spawn.new(); s.x = x; s.z = z; s.type = type; s.yaw = yaw; s.seed01 = r.next(); to.append(s)

## A picture from the atlas on the ground; long ones take two cells.
func _mark(x: float, z: float, y: float, size: float, a: float, cell: int, long := false) -> void:
	var u := Vector3(cos(a), 0, sin(a)) * size * (1.0 if long else .5) * (1.6 if long else 1.0); var v := Vector3(-sin(a), 0, cos(a)) * size * .5 * (1.6 if long else 1.0); var c := Vector3(x, y, z); var blood := 1.0 if cell < 10 else 0.0; var e := .004; var u0 := (cell % 4) / 4.0; var v0 := (cell >> 2) / 4.0
	marks.quad(c - u + v, c + u + v, c + u - v, c - u - v, Vector3.UP, Vector4(u0 + e, v0 + .25 - e, u0 + (.5 if long else .25) - e, v0 + e), Color(1, blood, 0))

## The same on a wall: middle, height of the lower edge, size.
func _tag(f: Geo.Frame, u: float, y: float, size: float, cell: int, d := .014, k := 1.0) -> void:
	var u0 := (cell % 4) / 4.0; var v0 := (cell >> 2) / 4.0; const E := .003
	marks.quad(f.at(u - size / 2, y, d), f.at(u + size / 2, y, d), f.at(u + size / 2, y + size, d), f.at(u - size / 2, y + size, d), f.nz, Vector4(u0 + E, v0 + .25 - E, u0 + .25 - E, v0 + E), Color(k, 1.0 if cell < 10 else 0.0, 0))

## Bodies under sheets on the pavement, with police tape round them.
func _scene(x: float, z: float, n: int) -> void:
	const Y := Town.CURB; var w := 1.0 + n * 1.0; var f := Geo.Frame.new(x, z + .1, 1, 0, 0, 1)
	for k in n: _spawn(spawns, x + .9 + k * 1.0, z + 1.05, &"shroud", PI * int(r.next() < .5) + (r.next() - .5) * .2); _mark(x + .9 + k * 1.0, z + 1.0, Y + .016, 1.2 + r.next() * .5, r.next() * TAU, r.range_i(2))
	for u: float in [0.0, w]: for d: float in [.0, 1.95]: f.pipe(metal, Vector3(u, Y, d), Vector3(u, Y + .95, d), .018, Color(.25, .25, .26, 0), 5); f.pipe(detail, Vector3(u, Y, d), Vector3(u, Y + .04, d), .14, Color(.06, .06, .06), 8)
	for q: Array in [[0.0, .0, w, .0], [0.0, 1.95, w, 1.95], [0.0, .0, 0.0, 1.95], [w, .0, w, 1.95]]:
		var a := f.at(q[0], Y + .88, q[1]); var b := f.at(q[2], Y + .88, q[3]); var m := maxi(4, roundi(a.distance_to(b) / .13)); var side := (b - a).normalized().cross(Vector3.UP)
		for k in m:
			var p := a.lerp(b, float(k) / m) - Vector3.UP * sin(PI * k / m) * .10; var e := a.lerp(b, float(k + 1) / m) - Vector3.UP * sin(PI * (k + 1) / m) * .10; var c := Color(.62, .46, .03) if k % 2 else Color(.02, .02, .02); var h := Vector3.UP * .07
			detail.quad(p - h, e - h, e, p, side, Vector4(0, 0, 1, 1), c); detail.quad(e - h, p - h, p, e, -side, Vector4(0, 0, 1, 1), c)

func _lamp(x: float, z: float, dx: float, dz: float, k: Vector4i) -> void:
	var l := Lamp.new(); l.pos = Vector3(x, 0, z); l.dir = Vector3(dx, 0, dz); l.seed01 = r.next(); l.key = k; lamps.append(l)

func build(town_seed: int, mats: Dictionary) -> void:
	town = Town.new(town_seed); r = U.Rng.new(int(U.hash4(i, j, 7, town_seed) * 4294967295.0)); var b := town.block(i, j); rect = b; reach = town.extent(i, j); glass.size2 = true
	var plan := town.plan(i, j); style = plan.style; var lots: Array[Vector4] = []
	if plan.kind == Town.BUILT: _split(b, lots)
	else: var keep := style; style = Town.OLD; Lots.build(self, plan); style = keep
	if plan.kind == Town.BUILT and not plan.items.is_empty(): Lots.build(self, plan)
	for q in lots:
		if style == Town.HOUSES or (style == Town.WORKS and r.next() < .45): _yard(q, b); continue
		if style == Town.WORKS: _works(q, b); continue
		var kind := 0 if r.next() < .42 else 1 if r.next() < .7 else 2
		if style == Town.PANEL or (style == Town.CENTRE and kind == 0): kind = 2
		var wall: Geo = [brick, plaster, concrete][kind]; var tint: Color = mul(r.pick([BRICK, PLASTER, CONCRETE][kind]), .85 + r.next() * .35); var floors := 2 + int(r.next() * r.next() * 5.5 + r.next() * 1.4); if style == Town.PANEL: floors = 5 + int(r.next() * 4.5); tint = mul(r.pick([Color(.60, .58, .54), Color(.52, .56, .58), Color(.62, .55, .46), Color(.50, .54, .48)]), .85 + r.next() * .3)
		if style == Town.CENTRE: floors = 3 + int(r.next() * 5.5)

		var trim: Color = r.pick([Color(.62, .6, .55), Color(.3, .28, .25), Color(.45, .34, .24), Color(.5, .52, .52)]); var bay := 2.5 + r.next() * .9; var ww := 1.15 + r.next() * .5; var wh := 1.55 + r.next() * .35; var ornate := r.next(); if style == Town.PANEL: ornate = .1; bay = 3.2; ww = 1.5; wh = 1.5
		if style == Town.CENTRE and r.next() < .6: ornate = .05; bay = 2.6; ww = 2.2; wh = 2.1; trim = Color(.12, .13, .14)
		var h := GF + floors * FH; var s := -1; const E := .01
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
		if style == Town.CENTRE and r.next() < .4: _board(q, h)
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
	var xl := xc - xw / 2; var xr := town.x_street(i + 1, j) - town.x_width(i + 1, j) / 2; var gray := Color.WHITE; road.flat(xl, xc + xw / 2, zc + zw / 2, b.w, 0, gray)
	var holes := []; var hw := Town.BW + Town.WALL
	for q: int in [i, i + 1]:
		var kind := town.crossing(q, j); if kind == Town.UNDER: holes.append(q * Town.COL)
	var from := xl
	for h: float in holes:
		var h0 := clampf(h - Town.RUN, xl, xr); var h1 := clampf(h + Town.RUN, xl, xr)
		if h0 > from: road.flat(from, h0, zc - zw / 2, zc + zw / 2, 0, gray)
		road.flat(h0, h1, zc - zw / 2, zc - hw, 0, gray); road.flat(h0, h1, zc + hw, zc + zw / 2, 0, gray); from = h1
	if from < xr: road.flat(from, xr, zc - zw / 2, zc + zw / 2, 0, gray)
	if town.crossing(i, j) != Town.NONE: _span(town.crossing(i, j), i * Town.COL, zc)
	var kick := town.ramp(i, j)
	if kick != Vector4.ZERO: _ramp(kick)
	var x := o.x
	while x < o.z - 1.5:
		if r.next() < .86 and town.span(x, zc, 2).x == 0: paint.flat(x, x + 1.9, zc - .06, zc + .06, .008, worn)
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
	if r.next() < .5: # a repair box, usually by the kerb
		var side := 1.0 if r.next() < .5 else -1.0
		if r.next() < .5: _kit(o.x + lx * (.1 + r.next() * .8), zc + side * (hz - .5 - r.next()), 0)
		else: _kit(xc + side * (hx - .5 - r.next() * .6), o.y + lz * (.15 + r.next() * .7), 0)
	if town.crossing(i, j) != Town.NONE: _kit(i * Town.COL + (r.next() - .5) * 8, zc + (r.next() - .5) * 3, Town.H if town.crossing(i, j) == Town.OVER else -Town.H)
	# what is left of the evening: blood, drag marks, papers, a body under a sheet behind police tape
	if kick == Vector4.ZERO:
		for k in 2 + int(r.next() * 3): var long := r.next() < .4; _mark(xc + (r.next() - .5) * hx * 1.5, o.y + lz * r.next(), .010, 1.3 + r.next() * 1.3, r.next() * TAU, (6 if r.next() < .33 else 4) if long else r.range_i(4), long)
	for k in 3:
		var px := o.x + lx * r.next()
		if town.open(px, o.y): _mark(px, o.y + .85, CURB + .014, 1.1 + r.next() * .5, r.next() * TAU, 15 if r.next() < .6 else r.range_i(4), false)
	if r.next() < .45:
		var px := o.x + lx * (.15 + r.next() * .6)
		if town.open(px, o.y) and town.open(px + 3.4, o.y): _scene(px, o.y, 1 + r.range_i(3))
	# fires in barrels, where people stood until an hour ago
	if r.next() < .55:
		var bx := lerpf(o.x + .5, o.z - .5, r.next()); var f := Geo.Frame.new(bx, o.y + .75, 1, 0, 0, 1)
		if town.open(bx, o.y): f.pipe(detail, Vector3(0, CURB, 0), Vector3(0, CURB + .85, 0), .28, Color(.22, .10, .06), 12); f.pipe(detail, Vector3(0, CURB + .84, 0), Vector3(0, CURB + .88, 0), .30, Color(.10, .06, .05), 12); fires.append(Vector3(bx, CURB + .9, o.y + .75))
	Lots.solid(detail)
	body = ArrayMesh.new()
	for k: StringName in [&"road", &"earth", &"brick", &"plaster", &"concrete", &"glass", &"sign", &"paving", &"paint", &"marks"]: _surface(body, get(k), mats.cobble if k == &"road" and style == Town.OLD and U.hash4(i, j, 31, town_seed) < .6 else mats[k])
	detail_mesh = ArrayMesh.new(); _surface(detail_mesh, detail, mats.detail); metal_mesh = ArrayMesh.new(); _surface(metal_mesh, metal, mats.metal); shadow_mesh = ArrayMesh.new(); _surface(shadow_mesh, shadow, mats.shadow)
	brick = null; plaster = null; concrete = null; detail = null; metal = null; glass = null; sign = null; paving = null; paint = null; earth = null; shadow = null; road = null; marks = null; town = null; ready = true

func _surface(m: ArrayMesh, g: Geo, mat: Material) -> void:
	if g.x.is_empty(): return
	m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, g.arrays()); m.surface_set_material(m.get_surface_count() - 1, mat)

func _at(along: bool, t: float, off: float, type: StringName, yaw: float, o: Vector4, zl: float, xl: float) -> void:
	if along: _spawn(spawns, lerpf(o.x, o.z, t), o.y + off if off > 0 else zl + off, type, yaw)
	else: _spawn(spawns, o.x + off if off > 0 else xl + off, lerpf(o.y, o.w, t), type, yaw)

func _road(along: bool, type: StringName, t: float, k: float, o: Vector4, zc: float, hz: float, xc: float, hx: float) -> void:
	if along: _spawn(spawns, lerpf(o.x, o.z, t), zc + k * hz, type, r.next() * TAU)
	else: _spawn(spawns, xc + k * hx, lerpf(o.y, o.w, t), type, r.next() * TAU)

func _kit(x: float, z: float, y: float) -> void:
	_spawn(kits, x, z, &"kit", r.next() * TAU); kits[-1].y = y

## A hoarding on the roof.
func _board(q: Vector4, h: float) -> void:
	var x := (q.x + q.z) / 2; var z := (q.y + q.w) / 2; var f := Geo.Frame.new(x, z, 1, 0, 0, 1) if q.z - q.x > q.w - q.y else Geo.Frame.new(x, z, 0, -1, 1, 0); var w := minf(maxf(q.z - q.x, q.w - q.y) * .4, 5.0); var s := int(r.next() * SIGNS); var uu := (s % 2) / 2.0; var v := (s >> 1) / 8.0
	for u: float in [-w * .8, 0.0, w * .8]: f.pipe(detail, Vector3(u, h, 0), Vector3(u, h + 4.6, 0), .07, Color(.14, .14, .14), 4); f.pipe(detail, Vector3(u, h, -1.4), Vector3(u, h + 3.8, 0), .05, Color(.14, .14, .14), 4)
	for e: float in [0.0, 1.0]: var g := f if e == 0 else Geo.Frame.new(x, z, -f.ax.x, -f.ax.z, -f.nz.x, -f.nz.z); g.box(detail, -w - .1, w + .1, h + 1.4, h + 4.8, .05, .16, Color(.05, .05, .055)); g.face_uv(sign, -w, w, h + 1.5, h + 4.7, .17, Color(.42, .42, .42), Vector4(uu, v + .125, uu + .5, v))

## A works hall: tall steel windows, gates, pipes, a saw-tooth roof, sometimes a stack.
func _works(q: Vector4, b: Vector4) -> void:
	var tint: Color = mul(r.pick([BRICK[3], BRICK[1], BRICK[0], Color(.42, .42, .40)]), .75 + r.next() * .3); var H := 6.0 + r.next() * 3.5; var wall := brick if r.next() < .75 else concrete; const E := .01; var s := -1; var iron := Color(.10, .11, .11)
	for fw: Array in sides(q):
		s += 1; var f: Geo.Frame = fw[0]; var w: float = fw[1]; var street: bool = [absf(q.w - b.w) < E, absf(q.y - b.y) < E, absf(q.z - b.z) < E, absf(q.x - b.x) < E][s]
		f.face(wall, 0, w, 0, H, 0, mul(tint, .5), tint); f.face(shadow, 0, w, 0, H, -.4, Color.BLACK); f.box(detail, 0, w, H - .25, H, 0, .2, mul(tint, .5))
		if not street: continue
		var n := maxi(1, int(w / 4.6)); var bw := w / n; var gate := int(r.next() * n)
		for k in n:
			var a := k * bw; f.box(wall, a - .2, a + .2, 0, H - .25, 0, .22, mul(tint, .85))
			if k == gate:
				var c: Color = r.pick([Color(.20, .26, .27), Color(.34, .17, .08), Color(.30, .28, .12)]); f.box(detail, a + .5, a + bw - .5, 0, 3.6, 0, .06, c)
				for m in 12: var u := lerpf(a + .5, a + bw - .6, m / 11.0); f.box(detail, u, u + .06, 0, 3.6, .06, .10, mul(c, .8), false)
				f.box(detail, a + .3, a + bw - .3, 3.6, 3.8, 0, .7, iron); f.box(sign, a + bw / 2 - .15, a + bw / 2 + .15, 3.95, 4.05, .1, .45, Color(1.1, .75, .4, 0) if r.next() < .6 else Color(.02, .02, .02, 0)); continue
			var u0 := a + .6; var u1 := a + bw - .6; var y0 := 1.6; var y1 := H - 1.0; var lit := _pane(); var sd := r.next(); f.box(detail, u0 - .1, u1 + .1, y0 - .12, y0, 0, .14, Color(.4, .4, .38)); glass.quad(f.at(u0, y0, .02), f.at(u1, y0, .02), f.at(u1, y1, .02), f.at(u0, y1, .02), f.nz, Vector4(0, 0, 1, 1), Color(sd, lit, 0, 0), Color(sd, lit, 0, 0), Vector2(u1 - u0, y1 - y0))
			for m in 6: var u := lerpf(u0, u1, m / 5.0); f.box(metal, u - .02, u + .02, y0, y1, .02, .06, Color(iron, 1), false)
			var y := y0
			while y < y1:
				f.box(metal, u0, u1, y - .02, y + .02, .02, .06, Color(iron, 1), false)
				if r.next() < .25: var m := int(r.next() * 5); f.box(detail, lerpf(u0, u1, m / 5.0), lerpf(u0, u1, (m + 1) / 5.0), y, minf(y + .8, y1), .03, .05, Color(.10, .10, .10) if r.next() < .6 else Color(.42, .31, .19), false)
				y += .8
		var py := H - 1.3 - r.next(); f.pipe(detail, Vector3(0, py + .6, .35), Vector3(w, py + .6, .35), .14, Color(.26, .15, .09), 8); f.pipe(detail, Vector3(0, py + .95, .3), Vector3(w, py + .95, .3), .07, Color(.30, .30, .29), 6)
		if r.next() < .5: _vent(f, w * (.2 + r.next() * .6), 1.9, H)
	detail.flat(q.x, q.z, q.y, q.w, H, Color(.13, .12, .12)); shadow.flat(q.x, q.z, q.y, q.w, H, Color.BLACK); var nt := maxi(1, int((q.z - q.x) / 5.0)); var tw := (q.z - q.x) / nt
	for k in nt: # saw teeth
		var x0 := q.x + k * tw; var x1 := x0 + tw; _face(detail, Vector3(x0, H, q.y), Vector3(x0, H, q.w), Vector3(x1 - .3, H + 1.9, q.w), Vector3(x1 - .3, H + 1.9, q.y), Vector3(-1.9, tw, 0).normalized(), Color(.17, .13, .11)); _face(glass, Vector3(x1 - .3, H, q.y), Vector3(x1 - .3, H, q.w), Vector3(x1 - .3, H + 1.9, q.w), Vector3(x1 - .3, H + 1.9, q.y), Vector3.RIGHT, Color(r.next(), _pane(), .3, 0))
		for z: float in [q.y, q.w]: _face(wall, Vector3(x0, H, z), Vector3(x1 - .3, H, z), Vector3(x1 - .3, H + 1.9, z), Vector3(x1 - .3, H + 1.9, z), Vector3(0, 0, signf(z - (q.y + q.w) / 2)), mul(tint, .7))
	if r.next() < .35:
		var o := Geo.Frame.new((q.x + q.z) / 2, (q.y + q.w) / 2, 1, 0, 0, 1); var top := H + 12 + r.next() * 8; var y := H - .2; var k := 0
		while y < top: var y2 := minf(top, y + 2.2); o.pipe(brick, Vector3(0, y, 0), Vector3(0, y2, 0), lerpf(1.25, .75, (y - H) / (top - H)), Color(.62, .6, .56) if k >= 4 and k % 2 == 0 else Color(.44, .24, .18), 12); y = y2; k += 1
		_emit(Vector3(o.o.x, top, o.o.z), Vector3.UP, 1, r.next())

## A house or a small shed behind a fence.
func _yard(q: Vector4, b: Vector4) -> void:
	const E := .01; var works := style == Town.WORKS; var s := -1; earth.flat(q.x, q.z, q.y, q.w, Town.CURB + .01, Color(.075, .07, .045) if not works else Color(.12, .11, .10)); var fc: Color = Color(.40, .40, .38) if works else r.pick([Color(.30, .21, .13), Color(.40, .38, .33), Color(.16, .22, .17), Color(.24, .17, .12)]); var hh := 2.3 if works else 1.5
	for fw: Array in sides(q):
		s += 1; var f: Geo.Frame = fw[0]; var w: float = fw[1]
		if not [absf(q.w - b.w) < E, absf(q.y - b.y) < E, absf(q.z - b.z) < E, absf(q.x - b.x) < E][s]: continue
		if works:
			var n := maxi(1, int(w / 2.6))
			for k in n: # concrete slabs, wire on top
				var u0 := w * k / n; var u1 := w * (k + 1) / n; var tl := (r.next() - .5) * .08; f.box(concrete, u0 + .02, u1 - .02, 0, hh + tl, -.14, -.02, mul(fc, .8 + r.next() * .3)); f.box(concrete, u0 - .1, u0 + .1, 0, hh + .15, -.2, .03, mul(fc, .8))
				for m in 2: f.box(concrete, u0 + .3, u1 - .3, .35 + m * .95, 1.1 + m * .95, -.02, .01, mul(fc, .95), false)
			for m in 3: f.pipe(metal, Vector3(0, hh + .2 + m * .14, .05), Vector3(w, hh + .2 + m * .14, .05), .012, Color(.25, .2, .17, 0), 3)
		else:
			var gate := w * (.2 + r.next() * .5); var u := .05
			while u < w - .15:
				var gap := u > gate and u < gate + 1.2
				if not gap and r.next() > .05: var y := hh + sin(u * .9) * .04 + (r.next() - .5) * .06; f.box(detail, u, u + .16, .1, y, -.10, -.07, mul(fc, .7 + r.next() * .45), false)
				u += .20
			for y: float in [.4, 1.15]: f.box(detail, 0, gate, y, y + .08, -.16, -.10, mul(fc, .7), false); f.box(detail, gate + 1.2, w, y, y + .08, -.16, -.10, mul(fc, .7), false)
	var c := Vector4(q.x + 2.4, q.y + 2.4, q.z - 2.4, q.w - 2.4)
	if c.z - c.x < 4 or c.w - c.y < 4: return
	if works:
		if r.next() < .5: # tanks
			var f := Geo.Frame.new((q.x + q.z) / 2, (q.y + q.w) / 2, 1, 0, 0, 1); var R := minf(c.z - c.x, c.w - c.y) * .42; var th := 6 + r.next() * 3; f.pipe(detail, Vector3(0, 0, 0), Vector3(0, th, 0), R, Color(.42, .42, .40), 20); f.pipe(detail, Vector3(0, th, 0), Vector3(0, th + .1, 0), R + .1, Color(.25, .14, .08), 20); detail.flat(f.o.x - R * .7, f.o.x + R * .7, f.o.z - R * .7, f.o.z + R * .7, th + .02, Color(.2, .2, .2)); shadow.flat(f.o.x - R * .7, f.o.x + R * .7, f.o.z - R * .7, f.o.z + R * .7, th, Color.BLACK)
			for k in 14: f.box(metal, -.2, .2, .4 + k * .45, .44 + k * .45, R, R + .05, Color(.3, .3, .3, 0), false)
		else: Lots._hut(self, (c.x + c.z) / 2, (c.y + c.w) / 2, c.z - c.x, minf(6, c.w - c.y), 0, 3.4, Color(.30, .28, .25), true)
		return
	var kind := r.next(); var wall := plaster if kind < .5 else brick; var tint: Color = mul(r.pick(PLASTER if kind < .5 else BRICK), .8 + r.next() * .35); var floors := 1 if r.next() < .6 else 0; var h := 3.2 + floors * 2.8; var trim := Color(.55, .53, .48); var keep := style
	if c.z - c.x > 11: c.z = c.x + 9 + r.next() * 2
	if c.w - c.y > 11: c.y = c.w - 9 - r.next() * 2
	for fw: Array in sides(c):
		var f: Geo.Frame = fw[0]; var w: float = fw[1]; f.face(shadow, 0, w, 0, h, -.3, Color.BLACK); var n := maxi(1, int(w / 2.9)); var bw := w / n; var door := int(r.next() * n) if r.next() < .6 else -1
		for l in floors + 1:
			var y := l * 2.8 + (.4 if l == 0 else .4); var y0 := y + .8; var y1 := y0 + 1.35; var hi := h if l == floors else y + 2.8; var lo := 0.0 if l == 0 else y; f.face(wall, 0, w, lo, y0, 0, _tint(tint, lo, h), _tint(tint, y0, h)); f.face(wall, 0, w, y1, hi, 0, _tint(tint, y1, h), _tint(tint, hi, h))
			for k in n: var m := (k + .5) * bw; f.face(wall, k * bw, m - .6, y0, y1, 0, tint); f.face(wall, m + .6, (k + 1) * bw, y0, y1, 0, tint); _window(wall, f, m - .6, m + .6, y0, y1, tint, h, trim, .2, _pane()); if k == door and l == 0: f.box(detail, m - .5, m + .5, .3, 2.4, 0, .06, Color(.2, .1, .06)); f.box(detail, m - .9, m + .9, 0, .3, 0, 1.0, Color(.36, .35, .33)); f.box(detail, m - 1.0, m + 1.0, 2.6, 2.72, 0, 1.1, Color(.2, .12, .1)); f.box(sign, m - .1, m + .1, 2.48, 2.56, .3, .45, Color(1.2, .7, .3, 0) if r.next() < .6 else Color(.02, .02, .02, 0))
	Lots._roof(self, (c.x + c.z) / 2, (c.y + c.w) / 2, c.z - c.x, c.w - c.y, h, 2.0 + r.next(), r.pick([Color(.22, .09, .06), Color(.12, .12, .13), Color(.18, .14, .10)]), wall, tint); style = keep
	var ch := Geo.Frame.new(lerpf(c.x + 1, c.z - 1, r.next()), (c.y + c.w) / 2, 1, 0, 0, 1); ch.box(brick, -.35, .35, h, h + 4.0, -.35, .35, Color(.4, .26, .2)); Lots.tree(self, c.z + 1.1 if c.z + 1.6 < q.z else q.x + 1.2, q.y + 1.3, r.next())

## Any quad: a and b along its foot, then the two above. Turned to face its normal.
static func _face(g: Geo, a: Vector3, b: Vector3, c: Vector3, d: Vector3, n: Vector3, col: Color, top: Variant = null) -> void:
	const K := 1.0 / 2.4
	if (b - a).cross(d - a).dot(n) < 0: var t := a; a = b; b = t; t = c; c = d; d = t
	var ax := Vector3.UP.cross(n).normalized() if absf(n.y) < .5 else Vector3.RIGHT; var uv := func(p: Vector3) -> Vector2: return Vector2(p.dot(ax), p.y if absf(n.y) < .5 else p.z) * K
	var o := g.p.size(); g.quad(a, b, c, d, n, Vector4.ZERO, col, col if top == null else top)
	for q in 4: g.u[o + q] = uv.call([a, b, c, d][q])

## A bridge over the crossing, or an underpass below it.
func _span(kind: int, cx: float, zc: float) -> void:
	const B := Town.BW; const W := Town.WALL; const R := Town.RUN
	var gap: float = Town.GAP[kind]; var c := Color(.62, .62, .60); var dark := Color(.34, .34, .33); var xs := []; var over := kind == Town.OVER; var P := func(x: float, y: float, z: float) -> Vector3: return Vector3(cx + x, y, zc + z)
	for q in 15: xs.append(-R + (R - gap) * q / 14.0)
	for q in range(1, 5): xs.append(lerpf(-gap, gap, q / 4.0))
	for q in range(1, 15): xs.append(gap + (R - gap) * q / 14.0)
	for q in xs.size() - 1:
		var a: float = xs[q]; var b: float = xs[q + 1]; var ha := Town.profile(kind, absf(a)); var hb := Town.profile(kind, absf(b)); var inside := absf(a + b) / 2 < gap; var up := Vector3(ha - hb, b - a, 0).normalized()
		_face(road, P.call(a, ha, B), P.call(b, hb, B), P.call(b, hb, -B), P.call(a, ha, -B), up, Color.WHITE)
		for e: float in [-1.0, 1.0]:
			var i0 := B * e; var i1 := (B + W) * e; var n := Vector3(0, 0, e); var ta := ha + .9 if over else .9; var tb := hb + .9 if over else .9
			if over:
				var la := ha - .5 if inside else 0.0; var lb := hb - .5 if inside else 0.0; _face(concrete, P.call(a, la, i1), P.call(b, lb, i1), P.call(b, tb, i1), P.call(a, ta, i1), n, mul(c, .8), c); _face(shadow, P.call(a, la, i0), P.call(b, lb, i0), P.call(b, tb, i0), P.call(a, ta, i0), n, Color.BLACK)
				_face(concrete, P.call(a, ha, i0), P.call(b, hb, i0), P.call(b, tb, i0), P.call(a, ta, i0), -n, mul(c, .7), c); _face(detail, P.call(a, ha + .55, i1 + .01 * e), P.call(b, hb + .55, i1 + .01 * e), P.call(b, hb + .62, i1 + .01 * e), P.call(a, ha + .62, i1 + .01 * e), n, Color(.5, .4, .1))
			elif inside:
				_face(concrete, P.call(a, ha, i0), P.call(b, hb, i0), P.call(b, -.45, i0), P.call(a, -.45, i0), -n, mul(c, .7), mul(c, .55)); continue
			else:
				_face(concrete, P.call(a, ha, i0), P.call(b, hb, i0), P.call(b, .9, i0), P.call(a, .9, i0), -n, mul(c, .6), c); _face(concrete, P.call(a, 0, i1), P.call(b, 0, i1), P.call(b, .9, i1), P.call(a, .9, i1), n, mul(c, .8), c); _face(shadow, P.call(a, ha, i1), P.call(b, hb, i1), P.call(b, .9, i1), P.call(a, .9, i1), n, Color.BLACK)
			_face(concrete, P.call(a, ta, i0), P.call(b, tb, i0), P.call(b, tb, i1), P.call(a, ta, i1), Vector3(up.x, up.y, 0) if over else Vector3.UP, mul(c, 1.1))
		if over:
			_face(shadow, P.call(a, ha - .1, B), P.call(b, hb - .1, B), P.call(b, hb - .1, -B), P.call(a, ha - .1, -B), up, Color.BLACK)
			if inside: _face(concrete, P.call(a, ha - .5, B + W), P.call(b, hb - .5, B + W), P.call(b, hb - .5, -B - W), P.call(a, ha - .5, -B - W), Vector3.DOWN, dark)
		if q % 2 == 0: _face(paint, P.call(a, ha + .012, .06), P.call(b, hb + .012, .06), P.call(b, hb + .012, -.06), P.call(a, ha + .012, -.06), up, Color(.62, .61, .56))
	for s: float in [-1.0, 1.0]:
		var x := gap * s; var n := Vector3(-s, 0, 0)
		if over: # abutments, girders
			_face(concrete, P.call(x, 0, -B - W), P.call(x, 0, B + W), P.call(x, Town.H - .5, B + W), P.call(x, Town.H - .5, -B - W), n, mul(c, .7), c); _face(shadow, P.call(x, 0, -B), P.call(x, 0, B), P.call(x, Town.H, B), P.call(x, Town.H, -B), n, Color.BLACK)
		else: # portal
			var y0 := -.45; var x1 := (gap + W) * s; _face(concrete, P.call(x1, y0, -B - W), P.call(x1, y0, B + W), P.call(x1, .9, B + W), P.call(x1, .9, -B - W), -n, c); _face(concrete, P.call(x, 0, -B - W), P.call(x, 0, B + W), P.call(x, .9, B + W), P.call(x, .9, -B - W), n, c); _face(concrete, P.call(x, .9, -B - W), P.call(x, .9, B + W), P.call(x1, .9, B + W), P.call(x1, .9, -B - W), Vector3.UP, mul(c, 1.1)); _face(concrete, P.call(x, y0, -B), P.call(x, y0, B), P.call(x1, y0, B), P.call(x1, y0, -B), Vector3.DOWN, dark)
			for q in 12: var z0 := lerpf(-B, B, q / 12.0); var z1 := lerpf(-B, B, (q + 1) / 12.0); _face(detail, P.call(x1 + .01 * s, y0, z0), P.call(x1 + .01 * s, y0, z1), P.call(x1 + .01 * s, y0 + .32, z1), P.call(x1 + .01 * s, y0 + .32, z0), -n, Color(.62, .47, .06) if q % 2 else Color(.05, .05, .05))
		for e: float in [-1.0, 1.0]: # noses of the parapets
			var z := (B + W / 2) * e; var f := Geo.Frame.new(cx + R * s, zc + z, 0, 1, s, 0); f.box(concrete, -W / 2, W / 2, 0, .9, -.1, .02, c)
			for q in 4: f.box(detail, -W / 2 - .02, W / 2 + .02, .12 + q * .19, .12 + q * .19 + .1, -.02, .04, Color(.55, .06, .04) if q % 2 else Color(.7, .7, .66))
	if over:
		for z: float in [-2.2, 0.0, 2.2]: var f := Geo.Frame.new(cx - gap, zc + z, 1, 0, 0, 1); f.box(concrete, 0, gap * 2, Town.H - .95, Town.H - .5, -.2, .2, dark)
		for z: float in [-1.1, 1.1]: _tube(cx - 1.2, cx + 1.2, Town.H - .54, zc + z)
	else:
		var hw := B + W; road.flat(cx - gap, cx + gap, zc - hw, zc + hw, 0, Color.WHITE); _face(concrete, P.call(-gap, -.45, B), P.call(gap, -.45, B), P.call(gap, -.45, -B), P.call(-gap, -.45, -B), Vector3.DOWN, dark); shadow.flat(cx - gap, cx + gap, zc - hw, zc + hw, -.2, Color.BLACK)
		for x: float in [-9.0, -3.0, 3.0, 9.0]: _tube(cx + x - .7, cx + x + .7, -.5, zc)
		for z: float in [-B + .12, B - .12]: # pipes and kerbs along the walls
			var f := Geo.Frame.new(cx - gap, zc + z, 1, 0, 0, 1); f.pipe(detail, Vector3(0, -1.0, 0), Vector3(gap * 2, -1.0, 0), .07, Color(.25, .12, .08)); f.pipe(detail, Vector3(0, -1.25, 0), Vector3(gap * 2, -1.25, 0), .04, Color(.2, .22, .22)); f.box(concrete, 0, gap * 2, -Town.H, -Town.H + .22, -.12, .12, mul(c, .8))

## Fluorescent lamp under a ceiling; some are dead.
func _tube(x0: float, x1: float, y: float, z: float) -> void:
	var on := r.next() < .8; var f := Geo.Frame.new(x0, z, 1, 0, 0, 1); f.box(detail, -.05, x1 - x0 + .05, y - .06, y, -.12, .12, Color(.3, .3, .3))
	_face(sign, Vector3(x0, y - .065, z + .07), Vector3(x1, y - .065, z + .07), Vector3(x1, y - .065, z - .07), Vector3(x0, y - .065, z - .07), Vector3.DOWN, Color(.9, .8, .55, 0) if on else Color(.02, .02, .02, 0))
	if on: glows.append(Vector3((x0 + x1) / 2, y - .1, z))

## Planks on a frame: something to jump from.
func _ramp(k: Vector4) -> void:
	const L := Town.RAMP; const T := Town.RAMP_H; const W := Town.RAMP_W
	var u := Vector3(k.z, 0, k.w); var v := Vector3(k.w, 0, -k.z); var P := func(a: float, b: float, y: float) -> Vector3: return Vector3(k.x, 0, k.y) + u * a + v * b + Vector3(0, y, 0)
	var nn := (Vector3.UP * L - u * T).normalized(); var f := Geo.Frame.new(0, 0, 1, 0, 0, 1)
	for q in 7:
		var b0 := lerpf(-W, W, q / 7.0) + .012; var b1 := lerpf(-W, W, (q + 1) / 7.0) - .012; var c := mul(Color(.40, .29, .17), .65 + r.next() * .6); var a0 := r.next() * .12
		for e in 6:
			var s0 := lerpf(a0, L, e / 6.0); var s1 := lerpf(a0, L, (e + 1) / 6.0); var cc := c
			if e == 5: cc = Color(.62, .47, .06) if q % 2 else Color(.06, .06, .06)
			_face(detail, P.call(s0, b0, T * s0 / L + .01), P.call(s0, b1, T * s0 / L + .01), P.call(s1, b1, T * s1 / L + .01), P.call(s1, b0, T * s1 / L + .01), nn, cc)
		_face(detail, P.call(L, b0, T - .07), P.call(L, b1, T - .07), P.call(L, b1, T + .01), P.call(L, b0, T + .01), u, mul(c, .8))
	for b: float in [-W + .06, 0.0, W - .06]:
		f.pipe(metal, P.call(.3, b, .03), P.call(L - .03, b, T - .08), .05, Color(.22, .20, .17, 0), 4)
		for a: float in [2.0, 3.6, L - .1]: f.pipe(metal, P.call(a, b, 0), P.call(a, b, T * a / L - .06), .045, Color(.2, .18, .15, 0), 4)
		f.pipe(metal, P.call(2.0, b, .05), P.call(3.6, b, T * 3.6 / L - .06), .03, Color(.2, .18, .15, 0), 4)
	for a: float in [2.0, 3.6, L - .1]: f.pipe(metal, P.call(a, -W + .06, .12), P.call(a, W - .06, .12), .04, Color(.2, .18, .15, 0), 4)
	f.pipe(metal, P.call(L - .1, -W + .06, .1), P.call(L - .1, W - .06, T - .1), .03, Color(.2, .18, .15, 0), 4)
	for b: float in [-W, W]: # skirts, so that nobody mistakes it for flat ground
		_face(detail, P.call(.2, b, .0), P.call(L, b, T - .16), P.call(L, b, T), P.call(.2, b, .05), v * signf(b), Color(.55, .06, .04)); _face(detail, P.call(.2, b, .0), P.call(L, b, T - .16), P.call(L, b, T), P.call(.2, b, .05), -v * signf(b), Color(.3, .04, .03))
	_face(shadow, P.call(0, -W, .0), P.call(0, W, .0), P.call(L, W, T - .05), P.call(L, -W, T - .05), nn, Color.BLACK)
