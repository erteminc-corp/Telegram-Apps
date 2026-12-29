class_name Town
extends RefCounted
## Layout of the endless town: every street and block follows from its grid indices, so the
## same street is always there when you come back. One instance per thread, because of the caches.

const ROW := 47.0
const COL := 54.0
const SW := 1.75 ## pavement width
const CURB := 0.13
enum { NONE, OVER, UNDER }
const H := 4.5 ## height of a bridge, depth of an underpass
const RUN := 34.0 ## half the length of either, ramps included
const BW := 3.1 ## half the width between the parapets
const WALL := 0.3
const GAP := [0.0, 6.6, 12.0] ## half the opening under a bridge, half the length of a tunnel
const FLAT := [0.0, 8.0, 13.0]
const RAMP := 5.4 ## length of a jump ramp
const RAMP_H := 1.15
const RAMP_W := 1.45 ## half its width

var town_seed: int
var _rects := {}
var _zs := {}
var _xs := {}
## Wall normal of the last successful collide().
var n := Vector2.ZERO
var hit := false

func _init(s: int) -> void:
	town_seed = s

func z_street(j: int) -> float:
	var v: Variant = _zs.get(j)
	if v == null:
		v = j * ROW + (U.hash4(j, 0, 1, town_seed) - 0.5) * 9.0
		_zs[j] = v
	return v

## Every third street is an avenue, wide enough for a bridge or an underpass in the middle.
static func avenue(j: int) -> bool:
	return posmod(j, 3) == 1

func crossing(i: int, j: int) -> int:
	if posmod(i, 3) != 0 or not avenue(j): return NONE
	return OVER if U.hash4(i, j, 11, town_seed) < .5 else UNDER

static func profile(kind: int, d: float) -> float:
	return (H if kind == OVER else -H) * smoothstep(0, 1, clampf((RUN - d) / (RUN - FLAT[kind]), 0, 1))

## Bridge or underpass at a point: x = kind, y = x of its middle, z = z of its axis.
func span(x: float, z: float, m: float) -> Vector3:
	var j := roundi(z / ROW)
	if not avenue(j): return Vector3.ZERO
	var zc := z_street(j)
	if absf(z - zc) > BW + WALL + m: return Vector3.ZERO
	var i := roundi(x / (COL * 3)) * 3
	if absf(x - i * COL) > RUN + m: return Vector3.ZERO
	return Vector3(crossing(i, j), i * COL, zc)

var _ramps := {}
## Jump ramp in one of the two streets of a block: low end x, low end z, direction x, direction z. Zero when there is none.
func ramp(i: int, j: int) -> Vector4:
	var k := i * 65536 + j
	var v: Variant = _ramps.get(k)
	if v == null:
		if _ramps.size() > 4000: _ramps.clear()
		v = Vector4.ZERO; var h := U.hash4(i, j, 12, town_seed)
		if h < .42:
			var s := 1.0 if U.hash4(i, j, 13, town_seed) < .5 else -1.0; var o := (U.hash4(i, j, 14, town_seed) - .5) * 1.6; var b := block(i, j)
			if h < .28 and not avenue(j): v = Vector4(lerpf(b.x, b.z, .5) - s * RAMP / 2, z_street(j) + o, s, 0)
			elif h >= .28 and not (i == 0 and j == 0): v = Vector4(x_street(i, j) + o * .7, (b.y + 4.0) if s > 0 else (b.w - 4.0), 0, s)
		_ramps[k] = v
	return v

## Is this a plain street, free of bridges, tunnels and ramps?
func open(x: float, z: float) -> bool:
	if span(x, z, .6).x > 0: return false
	var j := row_of(z)
	for q: int in [j, j + 1]:
		var r := ramp(col_of(x, q), q)
		if r == Vector4.ZERO: continue
		var a := (x - r.x) * r.z + (z - r.y) * r.w; var b := (x - r.x) * r.w - (z - r.y) * r.z
		if a > -1 and a < RAMP + 1 and absf(b) < RAMP_W + .8: return false
	return true

## Underside of whatever is above a point, INF in the open.
func ceiling(x: float, z: float, y: float) -> float:
	var s := span(x, z, 0); var d := absf(x - s.y)
	if s.x == OVER and d < GAP[OVER] and y < H - 1.2: return H - .5
	if s.x == UNDER and d < GAP[UNDER] and y < -1.2: return -.45
	var j := row_of(z)
	for q: Array in plan(col_of(x, j), j).roof: var b: Vector4 = q[0]; if x > b.x and x < b.z and z > b.y and z < b.w and y < float(q[1]) - 1.5: return q[1]
	return INF

func z_width(j: int) -> float:
	if avenue(j): return 17.5
	return 9.4 + U.hash4(j, 0, 2, town_seed) * 2.6

func x_street(i: int, j: int) -> float:
	var k := i * 65536 + j
	var v: Variant = _xs.get(k)
	if v == null:
		v = i * COL if posmod(i, 3) == 0 and (avenue(j) or avenue(j + 1)) else i * COL + (U.hash4(i, j, 3, town_seed) - 0.5) * 24.0
		_xs[k] = v
	return v

func x_width(i: int, j: int) -> float:
	return 8.6 + U.hash4(i, j, 4, town_seed) * 2.6

func row_of(z: float) -> int:
	var j := floori(z / ROW)
	while z_street(j) > z: j -= 1
	while z_street(j + 1) <= z: j += 1
	return j

func col_of(x: float, j: int) -> int:
	var i := floori(x / COL)
	while x_street(i, j) > x: i -= 1
	while x_street(i + 1, j) <= x: i += 1
	return i

## Building footprint of a block (x0, z0, x1, z1); pavements run around it.
func block(i: int, j: int) -> Vector4:
	var k := i * 65536 + j
	var v: Variant = _rects.get(k)
	if v == null:
		if _rects.size() > 4000: _rects.clear()
		v = Vector4(x_street(i, j) + x_width(i, j) / 2, z_street(j) + z_width(j) / 2, x_street(i + 1, j) - x_width(i + 1, j) / 2, z_street(j + 1) - z_width(j + 1) / 2)
		_rects[k] = v
	return v

enum { OLD, PANEL, WORKS, CENTRE, HOUSES } ## kinds of district
enum { BUILT, PARK, PARKING, FUEL, CHURCH, SITE, MARKET, POLICE, YARD } ## what stands on a block
const LOTS := [[CHURCH, PARK, MARKET, POLICE], [PARK, PARKING, FUEL, MARKET], [SITE, YARD, FUEL, YARD], [POLICE, PARKING, SITE, PARK], [CHURCH, PARK, FUEL, MARKET]]

## District of a block: patches of about three by three blocks with ragged edges.
func style(i: int, j: int) -> int:
	var a := floori((i + 1 + (U.hash4(i, j, 21, town_seed) - .5) * 1.1) / 3.0); var b := floori((j + 1 + (U.hash4(i, j, 22, town_seed) - .5) * 1.1) / 3.0)
	if a == 0 and b == 0: return OLD
	var h := U.hash4(a, b, 20, town_seed); return OLD if h < .24 else PANEL if h < .44 else WORKS if h < .60 else CENTRE if h < .82 else HOUSES

var _plans := {}
## What stands on a block: kind, style, solid (stops everything), low (stops cars and walkers, not the eye),
## thin (posts and trunks), roof ([rect, height] of canopies), items ([name, x, z, turn, ...] for the builder).
func plan(i: int, j: int) -> Dictionary:
	var k := i * 65536 + j; var v: Variant = _plans.get(k)
	if v == null:
		if _plans.size() > 3000: _plans.clear()
		v = _draft(i, j); _plans[k] = v
	return v

func _draft(i: int, j: int) -> Dictionary:
	var b := block(i, j); var st := style(i, j); var r := U.Rng.new(int(U.hash4(i, j, 23, town_seed) * 4294967295.0)); var w := b.z - b.x; var d := b.w - b.y; var cx := (b.x + b.z) / 2; var cz := (b.y + b.w) / 2
	var o := {kind = BUILT, style = st, solid = [] as Array[Vector4], low = [] as Array[Vector4], thin = [] as Array[Vector4], roof = [], items = []}
	if r.next() < .34 and w > 24 and d > 24 and not (i in [-1, 0] and j in [-1, 0]): o.kind = r.pick(LOTS[st])
	var at := func(x: float, z: float, a: float, c: float) -> Vector4: return Vector4(x - a / 2, z - c / 2, x + a / 2, z + c / 2)
	var side := 1.0 if r.next() < .5 else -1.0
	match o.kind:
		BUILT: o.solid.append(b)
		PARK:
			o.low.append(at.call(cx, cz, 4.4, 4.4)); o.items.append([&"fountain", cx, cz, 0.0])
			for q in mini(16, int(w * d / 85)):
				var x := lerpf(b.x + 1.5, b.z - 1.5, r.next()); var z := lerpf(b.y + 1.5, b.w - 1.5, r.next())
				if absf(x - cx) < 3.4 or absf(z - cz) < 3.4: continue
				o.thin.append(at.call(x, z, .5, .5)); o.items.append([&"tree", x, z, r.next()])
		PARKING:
			o.low.append(at.call(cx - w * .2 * side, cz, 10.6, 2.6)); o.items.append([&"bus", cx - w * .2 * side, cz, PI / 2, 1.0])
			for e: float in [-.25, .25]: o.thin.append(at.call(cx + w * e, cz + 3.0, .4, .4)); o.items.append([&"mast", cx + w * e, cz + 3.0, 0.0])
			var bx := b.z - 2.5 if side > 0 else b.x + 2.5; o.solid.append(at.call(bx, b.y + 2.5, 3.0, 3.0)); o.items.append([&"booth", bx, b.y + 2.5, 0.0])
		FUEL:
			var sz := b.w - 4.5 if side > 0 else b.y + 4.5; var sw := minf(w - 6, 18.0); o.solid.append(at.call(cx, sz, sw, 8.0)); o.items.append([&"store", cx, sz, 0.0 if side < 0 else PI, sw]); var z := cz - side * 3.5; o.roof.append([at.call(cx, z, 15.0, 8.0), 4.7]); o.items.append([&"canopy", cx, z, 0.0])
			for e: float in [-5.0, 5.0]: o.low.append(at.call(cx + e, z, 1.3, 3.6)); o.items.append([&"pump", cx + e, z, 0.0]); for q: float in [-1.0, 1.0]: o.thin.append(at.call(cx + e, z + q * 2.6, .45, .45))
			var px := b.x + 1.6; o.thin.append(at.call(px, cz - side * (d / 2 - 1.6), .9, .4)); o.items.append([&"pylon", px, cz - side * (d / 2 - 1.6), 0.0])
		CHURCH:
			var l := minf(d - 12, 20.0); o.solid.append(at.call(cx, cz + 3, 10.0, l)); o.items.append([&"nave", cx, cz + 3, 0.0, l]); var tz := cz + 3 - l / 2 - 2.6; o.solid.append(at.call(cx, tz, 5.4, 5.4)); o.items.append([&"tower", cx, tz, 0.0])
			for e: float in [-1.0, 1.0]:
				for q in 2: var x := cx + e * (w / 2 - 2.0 - r.next() * 1.5); var z := lerpf(b.y + 2, b.w - 2, (q + r.next()) / 2); o.thin.append(at.call(x, z, .5, .5)); o.items.append([&"tree", x, z, r.next()])
		SITE:
			var nx := clampi(int((w - 8) / 6.5), 2, 4); var nz := clampi(int((d - 8) / 6.5), 2, 3); var ax := (nx - 1) * 6.5; var az := (nz - 1) * 6.5; o.items.append([&"frame", cx, cz, 0.0, nx, nz]); o.roof.append([at.call(cx, cz, ax + 1.6, az + 1.6), 3.7])
			for q in nx: for e in nz: o.thin.append(at.call(cx - ax / 2 + q * 6.5, cz - az / 2 + e * 6.5, .55, .55))
			var mx := b.x + 2.2 if side > 0 else b.z - 2.2; o.low.append(at.call(mx, b.w - 2.2, 2.0, 2.0)); o.items.append([&"crane", mx, b.w - 2.2, r.next() * TAU]); var hx := b.x + 4.2 if side < 0 else b.z - 4.2; o.solid.append(at.call(hx, b.y + 1.6, 6.1, 2.5)); o.items.append([&"cabin", hx, b.y + 1.6, 0.0])
		MARKET:
			var nx := int((w - 3) / 7.6); var nz := int((d - 3) / 6.8)
			for q in nx: for e in nz:
				if r.next() < .16: continue
				var x := cx + (q - (nx - 1) / 2.0) * 7.6; var z := cz + (e - (nz - 1) / 2.0) * 6.8; o.low.append(at.call(x, z, 3.2, 1.7)); o.items.append([&"stall", x, z, r.next()])
		POLICE:
			var l := d * .46; var z := cz + side * (d / 2 - l / 2); o.solid.append(at.call(cx, z, w, l)); o.items.append([&"police", cx, z, 0.0 if side < 0 else PI, w, l]); var fz := z - side * (l / 2 + 7.5)
			for e: float in [-1.0, 1.0]: var x := cx + e * w * .22; o.low.append(at.call(x, fz - side * 2.5, 4.2, 1.0)); o.items.append([&"bags", x, fz - side * 2.5, 0.0])
			o.low.append(at.call(b.x + 5.5, fz, 7.2, 2.6)); o.items.append([&"truck", b.x + 5.5, fz, PI / 2]); o.low.append(at.call(b.z - 4.0, fz, 5.4, 4.4)); o.items.append([&"tent", b.z - 4.0, fz, 0.0]); o.thin.append(at.call(cx, fz, .4, .4)); o.items.append([&"flag", cx, fz, 0.0])
		YARD:
			var nx := int((w - 2) / 8.2); var nz := int((d - 1) / 7.2)
			for q in nx: for e in nz:
				if r.next() < .26: continue
				var x := cx + (q - (nx - 1) / 2.0) * 8.2; var z := cz + (e - (nz - 1) / 2.0) * 7.2; var up := 1 + int(r.next() * 2.6); var a: Vector4 = at.call(x, z, 6.1, 2.5)
				if up > 1: o.solid.append(a)
				else: o.low.append(a)
				o.items.append([&"boxes", x, z, r.next(), up])
	# hulks in the street: only in the half of it that belongs to this block, and only where there is room to pass
	if not (absi(i) < 2 and absi(j) < 2):
		var hz := z_width(j) / 2 - SW; var zc := z_street(j); var h := r.next(); var big: StringName = r.pick([&"bus", &"bus", &"truck", &"boxes"] if st != WORKS else [&"truck", &"boxes", &"boxes"]); var l: float = {bus = 10.6, truck = 7.2, boxes = 6.1}[String(big)]
		if hz > 3.4 and h < (.55 if avenue(j) else .30):
			var x := lerpf(b.x + l / 2, b.z - l / 2, r.next()); var z := zc + hz - 1.65; var free := absf(x - roundi(x / (COL * 3)) * COL * 3) > RUN + l or not avenue(j)
			for e: float in [-.5, -.25, 0.0, .25, .5]: free = free and open(x + e * l, z - 1.4) and open(x + e * l, z)
			if free: o.low.append(at.call(x, z, l, 2.6)); o.items.append([big, x, z, PI / 2, 1.0] if big != &"boxes" else [big, x, z, r.next(), 1])
	return o

## Everything that stops a wheel or a foot near a point.
func _stops(i: int, j: int) -> Array:
	var p := plan(i, j); var a: Variant = p.get("all")
	if a == null: a = p.solid + p.low + p.thin; p.all = a
	return a

## Height of the surface something at height y stands on.
func ground(x: float, z: float, y := 0.0) -> float:
	var s := span(x, z, -WALL)
	if s.x > 0:
		var k := int(s.x); var d := absf(x - s.y); var h := profile(k, d)
		if k == OVER: return h if d >= GAP[k] or y > H - 1.2 else 0.0
		return 0.0 if d < GAP[k] and y > -1.2 else h
	var j := row_of(z)
	var i := col_of(x, j)
	var b := block(i, j)
	if x > b.x - SW and x < b.z + SW and z > b.y - SW and z < b.w + SW: return CURB
	for q: int in [j, j + 1]: # the street below a block belongs to it
		var r := ramp(i if q == j else col_of(x, q), q)
		if r == Vector4.ZERO: continue
		var a := (x - r.x) * r.z + (z - r.y) * r.w
		if a > 0 and a < RAMP and absf((x - r.x) * r.w - (z - r.y) * r.z) < RAMP_W: var h := RAMP_H * a / RAMP; if y > h - .7: return h
	return 0.0

func _wall(p: Vector2, r: float, a: Vector2, b: Vector2) -> Vector2:
	var c := Geometry2D.get_closest_point_to_segment(p, a, b); var d := p - c; var l := d.length()
	if l >= r or l < 1e-4: return p
	hit = true; n = d / l; return c + n * r

## Parapets, abutments and the sides of ramps. They only stop what is at their height.
func _rails(p: Vector2, r: float, y: float) -> Vector2:
	var s := span(p.x, p.y, r)
	if s.x > 0:
		var k := int(s.x); var d := absf(p.x - s.y); var h := profile(k, minf(d, RUN)); var inside: bool = d < GAP[k]; var lo := h; var hi := h + .9
		if k == OVER: lo = h - .5 if inside else 0.0
		else: hi = -.5 if inside else .9
		if y + .3 < hi and y + 1.4 > lo:
			for e: float in [-1.0, 1.0]: var w := s.z + e * (BW + WALL / 2); p = _wall(p, r + WALL / 2, Vector2(s.y - RUN, w), Vector2(s.y + RUN, w))
		lo = 0.0 if k == OVER else -.5; hi = H - .5 if k == OVER else .9
		if absf(d - GAP[k]) < r + 1 and y + .3 < hi and y + 1.4 > lo: var e: float = s.y + GAP[k] * (1.0 if p.x > s.y else -1.0); p = _wall(p, r, Vector2(e, s.z - BW - WALL), Vector2(e, s.z + BW + WALL))
	var j := row_of(p.y)
	for q: int in [j, j + 1]:
		var t := ramp(col_of(p.x, q), q)
		if t == Vector4.ZERO: continue
		var u := Vector2(t.z, t.w); var v := Vector2(t.w, -t.z); var o := Vector2(t.x, t.y); var a := (p - o).dot(u)
		if a < -r or a > RAMP + r or absf((p - o).dot(v)) > RAMP_W + r: continue
		var c := (p - o).dot(v)
		if a > RAMP and y + .4 < RAMP_H: p = _wall(p, r, o + u * RAMP - v * RAMP_W, o + u * RAMP + v * RAMP_W)
		elif a > RAMP * .45 and absf(c) > RAMP_W and y + .4 < RAMP_H * minf(1, a / RAMP): p = _wall(p, r, o + u * RAMP * .45 + v * RAMP_W * signf(c), o + u * RAMP + v * RAMP_W * signf(c))
	return p

## Pushes a circle out of the buildings. Sets hit and n.
func collide(p: Vector2, r: float, y := 0.0) -> Vector2:
	hit = false
	var j0 := row_of(p.y - r)
	var j1 := row_of(p.y + r)
	for j in range(j0, j1 + 1):
		for i in range(col_of(p.x - r, j), col_of(p.x + r, j) + 1):
			for b: Vector4 in _stops(i, j):
				if p.x <= b.x - r or p.x >= b.z + r or p.y <= b.y - r or p.y >= b.w + r: continue
				var c := Vector2(clampf(p.x, b.x, b.z), clampf(p.y, b.y, b.w))
				var d := p - c
				var l := d.length()
				if l >= r: continue
				if l < 1e-4: # the centre is inside: leave through the nearest wall
					var e0 := p.x - b.x
					var e1 := b.z - p.x
					var e2 := p.y - b.y
					var e3 := b.w - p.y
					var m := minf(minf(e0, e1), minf(e2, e3))
					if m == e0: n = Vector2(-1, 0); p.x = b.x - r
					elif m == e1: n = Vector2(1, 0); p.x = b.z + r
					elif m == e2: n = Vector2(0, -1); p.y = b.y - r
					else: n = Vector2(0, 1); p.y = b.w + r
				else:
					n = d / l
					p = c + n * r
				hit = true
	return _rails(p, r, y)

## Parameter 0..1 at which a segment enters a box, or 2 when it misses.
static func enter(x: float, dx: float, x0: float, x1: float, z: float, dz: float, z0: float, z1: float) -> float:
	var a := 0.0
	var b := 1.0
	if absf(dx) < 1e-6:
		if x <= x0 or x >= x1: return 2.0
	else:
		var s := (x0 - x) / dx
		var t := (x1 - x) / dx
		a = maxf(a, minf(s, t)); b = minf(b, maxf(s, t))
	if absf(dz) < 1e-6:
		if z <= z0 or z >= z1: return 2.0
	else:
		var s := (z0 - z) / dz
		var t := (z1 - z) / dz
		a = maxf(a, minf(s, t)); b = minf(b, maxf(s, t))
	return a if a < b else 2.0

var _way := Vector4.ZERO
## First building in the straight way of a walker of radius r. The block goes to _way.
func blocked_way(x: float, z: float, tx: float, tz: float, r: float) -> bool:
	var best := 1.0
	var found := false
	var m := r + SW
	for j in range(row_of(minf(z, tz) - m), row_of(maxf(z, tz) + m) + 1):
		for i in range(col_of(minf(x, tx) - m, j), col_of(maxf(x, tx) + m, j) + 1):
			var q := plan(i, j)
			for l: Array[Vector4] in [q.solid, q.low]:
				for b in l:
					var t := enter(x, tx - x, b.x - r, b.z + r, z, tz - z, b.y - r, b.w + r)
					if t < best: best = t; _way = b; found = true
	return found

## Next point to walk to: the target, or the corner of the block in the way. z = 1 when free.
func way_to(x: float, z: float, tx: float, tz: float) -> Vector3:
	if not blocked_way(x, z, tx, tz, 0.3): return Vector3(tx, tz, 1)
	var b := _way
	var best := 1e9
	var out := Vector3(tx, tz, 0)
	for k in 4:
		var cx := b.z + 0.85 if k & 1 else b.x - 0.85
		var cz := b.w + 0.85 if k & 2 else b.y - 0.85
		var d := Vector2(cx - x, cz - z).length()
		if d < 0.35 or enter(x, cx - x, b.x - 0.3, b.z + 0.3, z, cz - z, b.y - 0.3, b.w + 0.3) <= 1.0: continue
		var c := d + Vector2(tx - cx, tz - cz).length()
		if c < best: best = c; out = Vector3(cx, cz, 0)
	return out

## Distance along a ray (unit direction) to the first building, up to far.
func ray(x: float, z: float, dx: float, dz: float, far: float) -> float:
	var tx := x + dx * far
	var tz := z + dz * far
	var best := 1.0
	for j in range(row_of(minf(z, tz) - SW), row_of(maxf(z, tz) + SW) + 1):
		for i in range(col_of(minf(x, tx) - SW, j), col_of(maxf(x, tx) + SW, j) + 1):
			for b: Vector4 in plan(i, j).solid: best = minf(best, enter(x, tx - x, b.x, b.z, z, tz - z, b.y, b.w))
	return best * far

## A block with everything that belongs to it, for the distance at which it is built.
func extent(i: int, j: int) -> Vector4:
	var b := block(i, j)
	return Vector4(minf(b.x, i * COL - RUN), b.y, b.z, b.w) if crossing(i, j) != NONE else b

static func dist(b: Vector4, x: float, z: float) -> float:
	return Vector2(maxf(maxf(b.x - x, 0), x - b.z), maxf(maxf(b.y - z, 0), z - b.w)).length()
