class_name Kit
extends RefCounted
## Puts simple solids together into one coloured mesh.

var p := PackedVector3Array(); var n := PackedVector3Array(); var c := PackedColorArray(); var x := PackedInt32Array(); var u := PackedVector2Array()

static func at(px: float, py: float, pz: float, rx := 0.0, ry := 0.0, rz := 0.0) -> Transform3D:
	return Transform3D(Basis.from_euler(Vector3(rx, ry, rz), EULER_ORDER_XYZ), Vector3(px, py, pz))

func add(m: PrimitiveMesh, col: Color, t: Transform3D) -> Kit:
	var a := m.get_mesh_arrays(); var o := p.size(); var v: PackedVector3Array = a[Mesh.ARRAY_VERTEX]; var q: PackedVector3Array = a[Mesh.ARRAY_NORMAL]
	for i in v.size(): p.append(t * v[i]); n.append((t.basis * q[i]).normalized()); c.append(col); u.append(Vector2.ZERO)
	for i: int in a[Mesh.ARRAY_INDEX]: x.append(o + i)
	return self

func box(w: float, h: float, d: float, col: Color, t: Transform3D) -> Kit:
	var m := BoxMesh.new(); m.size = Vector3(w, h, d); return add(m, col, t)

func cyl(top: float, bottom: float, h: float, col: Color, t: Transform3D, sides := 14, caps := true) -> Kit:
	var m := CylinderMesh.new(); m.top_radius = top; m.bottom_radius = bottom; m.height = h; m.radial_segments = sides; m.rings = 0; m.cap_top = caps; m.cap_bottom = caps; return add(m, col, t)

## Lumpy sack.
func blob(r: float, col: Color, sy: float) -> Kit:
	var m := SphereMesh.new(); m.radius = 1; m.height = 2; m.radial_segments = 20; m.rings = 12; var a := m.get_mesh_arrays(); var v: PackedVector3Array = a[Mesh.ARRAY_VERTEX]; var o := p.size()
	for q in v: var s := r * (1 + .1 * sin(q.x * 5 + 3) * sin(q.z * 5 + 1) + .05 * sin(q.y * 13 + q.x * 7) + .04 * sin(atan2(q.x, q.z) * 9) * clampf(q.y, 0, 1)); p.append(Vector3(q.x * s, maxf(q.y * s * sy, -r * sy * .8), q.z * s)); n.append((q + Vector3(sin(q.x * 9) * .2, 0, sin(q.z * 9) * .2)).normalized()); c.append(col); u.append(Vector2.ZERO)
	for i: int in a[Mesh.ARRAY_INDEX]: x.append(o + i)
	return self

## Side view (forward, up) pulled out to the given width with rounded edges.
func extrude(shape: PackedVector2Array, width: float, bevel: float, col: Color, taper := 0.0, taper_from := 0.0) -> Kit:
	var k := shape.size(); var nr := PackedVector2Array()
	if Geometry2D.is_polygon_clockwise(shape): shape.reverse()
	for i in k: var d := (shape[(i + 1) % k] - shape[i]).normalized() + (shape[i] - shape[(i + k - 1) % k]).normalized(); nr.append(Vector2(d.y, -d.x).normalized())
	var rings := [] # half width, outward offset, share of the side normal
	for s in 4: var a := s * PI / 6; rings.append([-(width / 2 - bevel + sin(PI / 2 - a) * bevel), sin(a) * bevel - bevel * .0, a])
	for s in 4: var a := (3 - s) * PI / 6; rings.append([width / 2 - bevel + sin(PI / 2 - a) * bevel, sin(a) * bevel, a])
	var o := p.size()
	for q in rings.size():
		var g: Array = rings[q]; var sx := -1.0 if q < 4 else 1.0
		for i in k: var e: Vector2 = shape[i] + nr[i] * float(g[1]); var w := 1 - maxf(0, e.y - taper_from) * taper; p.append(Vector3(float(g[0]) * w, e.y, e.x)); n.append(Vector3(sx * cos(g[2]), nr[i].y * sin(g[2]), nr[i].x * sin(g[2])).normalized()); c.append(col); u.append(Vector2.ZERO)
	for q in rings.size() - 1:
		for i in k: var a := o + q * k + i; var b := o + q * k + (i + 1) % k; x.append_array([a, a + k, b, b, a + k, b + k])
	var tri := Geometry2D.triangulate_polygon(shape); var last := o + (rings.size() - 1) * k
	for i in range(0, tri.size(), 3): x.append_array([o + tri[i], o + tri[i + 1], o + tri[i + 2], last + tri[i], last + tri[i + 2], last + tri[i + 1]])
	return self

## Moves everything added since vertex o.
func shift(o: int, t: Transform3D) -> Kit:
	for i in range(o, p.size()): p[i] = t * p[i]; n[i] = (t.basis * n[i]).normalized()
	return self

## Makes every triangle face the way its normals point.
func mesh(mat: Material = null) -> ArrayMesh:
	for i in range(0, x.size(), 3):
		var f := (p[x[i + 2]] - p[x[i]]).cross(p[x[i + 1]] - p[x[i]])
		if f.dot(n[x[i]] + n[x[i + 1]] + n[x[i + 2]]) < 0: var t := x[i + 1]; x[i + 1] = x[i + 2]; x[i + 2] = t
	var a := []; a.resize(Mesh.ARRAY_MAX); a[Mesh.ARRAY_VERTEX] = p; a[Mesh.ARRAY_NORMAL] = n; a[Mesh.ARRAY_COLOR] = c; a[Mesh.ARRAY_TEX_UV] = u; a[Mesh.ARRAY_INDEX] = x; var m := ArrayMesh.new(); m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a)
	if mat: m.surface_set_material(0, mat)
	return m
