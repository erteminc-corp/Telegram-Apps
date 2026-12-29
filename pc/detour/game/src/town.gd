class_name Town
extends RefCounted
## Layout of the endless town: every street and block follows from its grid indices, so the
## same street is always there when you come back. One instance per thread, because of the caches.

const ROW := 47.0
const COL := 54.0
const SW := 1.75 ## pavement width
const CURB := 0.13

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

func z_width(j: int) -> float:
	return 9.4 + U.hash4(j, 0, 2, town_seed) * 2.6

func x_street(i: int, j: int) -> float:
	var k := i * 65536 + j
	var v: Variant = _xs.get(k)
	if v == null:
		v = i * COL + (U.hash4(i, j, 3, town_seed) - 0.5) * 24.0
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

func ground(x: float, z: float) -> float:
	var j := row_of(z)
	var b := block(col_of(x, j), j)
	return CURB if x > b.x - SW and x < b.z + SW and z > b.y - SW and z < b.w + SW else 0.0

## Pushes a circle out of the buildings. Sets hit and n.
func collide(p: Vector2, r: float) -> Vector2:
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
	return p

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

static func dist(b: Vector4, x: float, z: float) -> float:
	return Vector2(maxf(maxf(b.x - x, 0), x - b.z), maxf(maxf(b.y - z, 0), z - b.w)).length()
