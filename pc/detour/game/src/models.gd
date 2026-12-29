class_name Models
## Turns the packed vertex data of the car and the people into meshes.

static func json(path: String) -> Variant:
	return JSON.parse_string(FileAccess.get_file_as_string(path))

static func _part(d: PackedByteArray, m: Dictionary, names: Array, want: Callable, xf := Transform3D.IDENTITY) -> Array:
	var p := PackedVector3Array(); var n := PackedVector3Array(); var c := PackedColorArray(); var x := PackedInt32Array(); var pos: int = m.pos; var nor: int = m.nor; var idx: int = m.idx; var k1: float = 1.0 / float(m.get("unit", 12000))
	for g: Array in m.groups:
		var mat := int(g[0])
		if not want.call(names[mat]): continue
		var map := {}; var ids := d.slice(idx + int(g[1]) * 4, idx + (int(g[1]) + int(g[2])) * 4).to_int32_array()
		for t in range(0, ids.size(), 3):
			for q: int in [ids[t], ids[t + 2], ids[t + 1]]:
				var k: Variant = map.get(q)
				if k == null:
					k = p.size(); map[q] = k; var o := pos + q * 6; var e := nor + q * 4
					p.append(xf * Vector3(d.decode_s16(o), d.decode_s16(o + 2), d.decode_s16(o + 4)) * k1); n.append((xf.basis * Vector3(d.decode_s8(e), d.decode_s8(e + 1), d.decode_s8(e + 2))).normalized())
					var a := .25 + .75 * d.decode_s8(e + 3) / 127.0; c.append(Color(a, a, a, mat / 255.0))
				x.append(k)
	var out := []; out.resize(Mesh.ARRAY_MAX); out[Mesh.ARRAY_VERTEX] = p; out[Mesh.ARRAY_NORMAL] = n; out[Mesh.ARRAY_COLOR] = c; out[Mesh.ARRAY_INDEX] = x; return out

## Dictionary with body, glass and wheel meshes and the car's measures.
static func car(file := "car") -> Dictionary:
	var meta: Dictionary = json("res://models/%s.json" % file); var d := FileAccess.get_file_as_bytes("res://models/%s.bin" % file); var names: Array = meta.materials
	var solid := func(s: String) -> bool: return s != "glass"
	var clear := func(s: String) -> bool: return s == "glass"
	var out := {}
	for k: String in meta.parts: meta.parts[k].unit = meta.get("unit", 12000)
	var body := ArrayMesh.new(); body.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, _part(d, meta.parts.body, names, solid))
	var glass := ArrayMesh.new(); glass.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, _part(d, meta.parts.body, names, clear))
	var wheel := ArrayMesh.new(); wheel.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, _part(d, meta.parts.wheel, names, solid))
	for k: String in ["cabin", "steer", "needle", "wiper", "hand"]: var m := ArrayMesh.new(); m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, _part(d, meta.parts[k], names, solid)); out[k] = m
	if meta.has("alone"): var m := ArrayMesh.new(); m.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, _part(d, meta.parts.cabin, names, clear)); out.pane = m
	out.body = body; out.glass = glass; out.wheel = wheel; out.meta = meta; return out

static func _person(d: PackedByteArray, m: Dictionary, mat: Material) -> ArrayMesh:
	var nv := int(m.nv); var pos := int(m.pos); var nor := int(m.nor); var info := int(m.info); var si := int(m.si); var sw := int(m.sw); var idx := int(m.idx)
	var p := PackedVector3Array(); var n := PackedVector3Array(); var c := PackedColorArray(); var b := PackedInt32Array(); var w := PackedFloat32Array(); var rest := PackedFloat32Array(); var x := PackedInt32Array()
	p.resize(nv); n.resize(nv); c.resize(nv); b.resize(nv * 4); w.resize(nv * 4); rest.resize(nv * 3)
	for i in nv:
		var v := Vector3(d.decode_s16(pos + i * 6), d.decode_s16(pos + i * 6 + 2), d.decode_s16(pos + i * 6 + 4)) / 16000.0; p[i] = v; rest[i * 3] = v.x; rest[i * 3 + 1] = v.y; rest[i * 3 + 2] = v.z
		n[i] = Vector3(d.decode_s8(nor + i * 4), d.decode_s8(nor + i * 4 + 1), d.decode_s8(nor + i * 4 + 2)).normalized(); c[i] = Color(d[info + i * 2] / 8.0, d[info + i * 2 + 1] / 255.0, 0)
		var s := maxf(1, d[sw + i * 4] + d[sw + i * 4 + 1] + d[sw + i * 4 + 2] + d[sw + i * 4 + 3])
		for k in 4: b[i * 4 + k] = d[si + i * 4 + k]; w[i * 4 + k] = d[sw + i * 4 + k] / s
	for i in range(0, int(m.ni), 3): x.append(d.decode_u16(idx + i * 2)); x.append(d.decode_u16(idx + i * 2 + 4)); x.append(d.decode_u16(idx + i * 2 + 2))
	var a := []; a.resize(Mesh.ARRAY_MAX); a[Mesh.ARRAY_VERTEX] = p; a[Mesh.ARRAY_NORMAL] = n; a[Mesh.ARRAY_COLOR] = c; a[Mesh.ARRAY_BONES] = b; a[Mesh.ARRAY_WEIGHTS] = w; a[Mesh.ARRAY_CUSTOM0] = rest; a[Mesh.ARRAY_INDEX] = x
	var o := ArrayMesh.new(); o.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, a, [], {}, Mesh.ARRAY_CUSTOM_RGB_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT); o.surface_set_material(0, mat); o.custom_aabb = AABB(Vector3(-1.6, -1.6, -1.6), Vector3(3.2, 4, 3.2)); return o

## One entry per body type: near and far mesh, joints, sex, skin.
static func people(shader: Shader, noise: Texture2D) -> Array[Dictionary]:
	var meta: Dictionary = json("res://models/people.json"); var d := FileAccess.get_file_as_bytes("res://models/people.bin"); var out: Array[Dictionary] = []
	for k: String in meta.chars:
		var m: Dictionary = meta.chars[k]; var mat := ShaderMaterial.new(); mat.shader = shader; mat.set_shader_parameter("noise_tex", noise); mat.set_shader_parameter("mouth", m.height - .19)
		var joints := PackedVector3Array(); var skin := Skin.new()
		for q: Array in m.joints: joints.append(Vector3(q[0], q[1], q[2]))
		for i in joints.size(): skin.add_bind(i, Transform3D(Basis.IDENTITY, -joints[i]))
		out.append({near = _person(d, m, mat), far = _person(d, m.lod, mat), joints = joints, male = m.sex == "male", skin = skin})
	return out
