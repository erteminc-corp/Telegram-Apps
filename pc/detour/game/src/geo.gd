class_name Geo
extends RefCounted
## Collects quads for one surface.

var p := PackedVector3Array()
var n := PackedVector3Array()
var u := PackedVector2Array()
var u2 := PackedVector2Array()
var c := PackedColorArray()
var x := PackedInt32Array()
var size2 := false ## also store the size of the face in UV2 (windows need it)

func quad(a: Vector3, b: Vector3, d: Vector3, e: Vector3, nn: Vector3, uv: Vector4, col: Color, top: Color = col, dim := Vector2.ZERO) -> void:
	var o := p.size()
	p.append(a); p.append(b); p.append(d); p.append(e)
	n.append(nn); n.append(nn); n.append(nn); n.append(nn)
	c.append(col); c.append(col); c.append(top); c.append(top)
	u.append(Vector2(uv.x, uv.y)); u.append(Vector2(uv.z, uv.y)); u.append(Vector2(uv.z, uv.w)); u.append(Vector2(uv.x, uv.w))
	if size2: u2.append(dim); u2.append(dim); u2.append(dim); u2.append(dim)
	x.append(o); x.append(o + 2); x.append(o + 1); x.append(o); x.append(o + 3); x.append(o + 2)

func arrays() -> Array:
	var a := []
	a.resize(Mesh.ARRAY_MAX)
	a[Mesh.ARRAY_VERTEX] = p; a[Mesh.ARRAY_NORMAL] = n; a[Mesh.ARRAY_TEX_UV] = u; a[Mesh.ARRAY_COLOR] = c; a[Mesh.ARRAY_INDEX] = x
	if size2: a[Mesh.ARRAY_TEX_UV2] = u2
	return a

## Flat quad on the ground.
func flat(x0: float, x1: float, z0: float, z1: float, y: float, col: Color, k := 1.0 / 3.0) -> void:
	quad(Vector3(x0, y, z1), Vector3(x1, y, z1), Vector3(x1, y, z0), Vector3(x0, y, z0), Vector3.UP, Vector4(x0 * k, z1 * k, x1 * k, z0 * k), col)

## Local frame of a wall: u to the right, y up, n outwards.
class Frame:
	const K := 1.0 / 2.4
	var o: Vector3
	var ax: Vector3
	var nz: Vector3
	func _init(ox: float, oz: float, ux: float, uz: float, nx: float, nzz: float) -> void:
		o = Vector3(ox, 0, oz); ax = Vector3(ux, 0, uz); nz = Vector3(nx, 0, nzz)
	func at(a: float, y: float, d: float) -> Vector3:
		return Vector3(o.x + ax.x * a + nz.x * d, y, o.z + ax.z * a + nz.z * d)
	func face(g: Geo, u0: float, u1: float, y0: float, y1: float, d: float, col: Color, top: Color = col) -> void:
		if u1 - u0 < 1e-3 or y1 - y0 < 1e-3: return
		g.quad(at(u0, y0, d), at(u1, y0, d), at(u1, y1, d), at(u0, y1, d), nz, Vector4(u0 * K, y0 * K, u1 * K, y1 * K), col, top)
	func face_uv(g: Geo, u0: float, u1: float, y0: float, y1: float, d: float, col: Color, uv: Vector4) -> void:
		g.quad(at(u0, y0, d), at(u1, y0, d), at(u1, y1, d), at(u0, y1, d), nz, uv, col, col, Vector2(u1 - u0, y1 - y0))
	## Box standing proud of the wall; the hidden back face is skipped.
	func box(g: Geo, u0: float, u1: float, y0: float, y1: float, d0: float, d1: float, col: Color, under := true) -> void:
		var a := at(u0, y0, d1); var b := at(u1, y0, d1); var c := at(u1, y1, d1); var d := at(u0, y1, d1)
		var a0 := at(u0, y0, d0); var b0 := at(u1, y0, d0); var c0 := at(u1, y1, d0); var e0 := at(u0, y1, d0)
		var x0 := u0 * K; var x1 := u1 * K; var v0 := y0 * K; var v1 := y1 * K; var w0 := d0 * K; var w1 := d1 * K
		g.quad(a, b, c, d, nz, Vector4(x0, v0, x1, v1), col)
		g.quad(b, b0, c0, c, ax, Vector4(w1, v0, w0, v1), col)
		g.quad(a0, a, d, e0, -ax, Vector4(w0, v0, w1, v1), col)
		g.quad(d, c, c0, e0, Vector3.UP, Vector4(x0, w1, x1, w0), col)
		if under: g.quad(a0, b0, b, a, Vector3.DOWN, Vector4(x0, w0, x1, w1), Color(col.r * 0.72, col.g * 0.72, col.b * 0.72, col.a))
	## n-sided tube between two local points.
	func pipe(g: Geo, from: Vector3, to: Vector3, r: float, col: Color, sides := 6) -> void:
		var a := at(from.x, from.y, from.z); var b := at(to.x, to.y, to.z); var d := (b - a).normalized()
		var s := (Vector3.RIGHT if absf(d.y) > 0.9 else Vector3.UP).cross(d).normalized(); var t := d.cross(s); var l := a.distance_to(b)
		for i in sides:
			var w0 := TAU * i / sides; var w1 := TAU * (i + 1) / sides; var e0 := s * cos(w0) * r + t * sin(w0) * r; var e1 := s * cos(w1) * r + t * sin(w1) * r
			g.quad(a + e0, a + e1, b + e1, b + e0, (e0 + e1).normalized(), Vector4(0, 0, 0.1, l), col)
	func disc(g: Geo, a: float, y: float, d: float, r: float, col: Color, k := 10) -> void:
		for i in range(0, k, 2):
			var w := TAU / k; g.quad(at(a, y, d), at(a + cos(w * i) * r, y + sin(w * i) * r, d), at(a + cos(w * (i + 1)) * r, y + sin(w * (i + 1)) * r, d), at(a + cos(w * (i + 2)) * r, y + sin(w * (i + 2)) * r, d), nz, Vector4(0, 0, 1, 1), col)
