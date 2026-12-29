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

## Blocks whose walls could touch a circle of radius r.
func near(x: float, z: float, r: float) -> Array[Vector4]:
	var out: Array[Vector4] = []
	var m := r + SW
	for j in range(row_of(z - m), row_of(z + m) + 1):
		for i in range(col_of(x - m, j), col_of(x + m, j) + 1):
			var b := block(i, j)
			if x > b.x - m and x < b.z + m and z > b.y - m and z < b.w + m: out.append(b)
	return out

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
			var b := block(i, j)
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
			var b := block(i, j)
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
			var b := block(i, j)
			best = minf(best, enter(x, tx - x, b.x, b.z, z, tz - z, b.y, b.w))
	return best * far

## A block with everything that belongs to it, for the distance at which it is built.
func extent(i: int, j: int) -> Vector4:
	var b := block(i, j)
	return Vector4(minf(b.x, i * COL - RUN), b.y, b.z, b.w) if crossing(i, j) != NONE else b

static func dist(b: Vector4, x: float, z: float) -> float:
	return Vector2(maxf(maxf(b.x - x, 0), x - b.z), maxf(maxf(b.y - z, 0), z - b.w)).length()
