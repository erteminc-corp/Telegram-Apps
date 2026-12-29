class_name Fx
extends Node3D
## Weather, smoke, sparks, blood.

signal thunder(delay: float, near: float)

const MAX := 420
class P:
	var pos: Vector3; var v: Vector3; var life: float; var age := 0.0; var s0: float; var s1: float; var a: float; var rot: float; var kind: int; var g: float

var weather := "auto"
var rain := .5
var wet := .7
var flash := 0.0
var wind := Vector2(1, .3)
var limit := MAX
var sky: ShaderMaterial
var town: Town
var _ps: Array[P] = []
var _mm := MultiMesh.new()
var _rain := MultiMesh.new(); var _splash := MultiMesh.new()
var _ri: MultiMeshInstance3D; var _si: MultiMeshInstance3D
var _acc := {}
var _target := .5; var _t_rain := 12.0; var _t_bolt := 9.0; var _seq: Array = []; var _bolt := 0.0; var _t := 0.0
var cover := 0.0 ## 1 under a roof: no rain on the camera
var _blasts: Array[OmniLight3D] = []; var _bl := 0
var _decals: Array[Decal] = []; var _dn := 0; var _splats: Array[Texture2D] = []

func _add(mm: MultiMesh, shader: String, noise: Texture2D, n: int) -> MultiMeshInstance3D:
	var q := QuadMesh.new(); var m := ShaderMaterial.new(); m.shader = load("res://shaders/%s.gdshader" % shader)
	if noise: m.set_shader_parameter("noise_tex", noise)
	q.material = m; mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_custom_data = true; mm.mesh = q; mm.instance_count = n
	var i := MultiMeshInstance3D.new(); i.multimesh = mm; i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; i.gi_mode = GeometryInstance3D.GI_MODE_DISABLED; i.custom_aabb = AABB(Vector3(-1e5, -100, -1e5), Vector3(2e5, 300, 2e5)); add_child(i); return i

func setup(noise: Texture2D, blood: Texture2D) -> void:
	_add(_mm, "smoke", noise, MAX); _mm.visible_instance_count = 0; _ri = _add(_rain, "rain", null, 4000); _si = _add(_splash, "splash", null, 1600)
	for m: MultiMesh in [_rain, _splash]:
		for i in m.instance_count: m.set_instance_transform(i, Transform3D.IDENTITY); m.set_instance_custom_data(i, Color(randf(), randf(), randf(), randf()))
	for k in 4: var l := OmniLight3D.new(); l.light_color = Color(1, .55, .22); l.omni_range = 26; l.visible = false; l.light_volumetric_fog_energy = 3; l.shadow_enabled = false; add_child(l); _blasts.append(l)
	var im := blood.get_image(); im.decompress(); var h := im.get_width() / 2
	for k in 4: var c := im.get_region(Rect2i(k % 2 * h, k / 2 * h, h, h)); c.generate_mipmaps(); _splats.append(ImageTexture.create_from_image(c))
	for k in 48: var d := Decal.new(); d.cull_mask = 1; d.visible = false; d.size = Vector3(1, .5, 1); d.upper_fade = .5; d.lower_fade = .5; d.texture_albedo = _splats[k % 4]; d.distance_fade_enabled = true; d.distance_fade_begin = 45; add_child(d); _decals.append(d)

func quality(drops: int, parts: int) -> void:
	_rain.visible_instance_count = drops; _splash.visible_instance_count = mini(1600, drops * 45 / 100); limit = mini(MAX, parts)

func add(pos: Vector3, v: Vector3, life: float, s0: float, s1: float, a: float, kind := 0, g := 0.0) -> void:
	if _ps.size() >= limit:
		if kind < 2: return
		_ps.pop_front()
	var p := P.new(); p.pos = pos; p.v = v; p.life = life; p.s0 = s0; p.s1 = s1; p.a = a; p.kind = kind; p.g = g; p.rot = randf() * TAU; _ps.append(p)

func splat(pos: Vector3, vx: float, vz: float, n: int) -> void:
	for i in n: add(pos + Vector3(0, randf() * .6, 0), Vector3(vx * (.3 + randf() * .7) + (randf() - .5) * 4, 1 + randf() * 4, vz * (.3 + randf() * .7) + (randf() - .5) * 4), .9, .05 + randf() * .16, .08, .9, 3, 11)
	var d := _decals[_dn % _decals.size()]; _dn += 1; var x := pos.x + vx * .25; var z := pos.z + vz * .25; var s := 1.1 + randf() * 1.5; d.position = Vector3(x, town.ground(x, z, pos.y), z); d.rotation.y = atan2(vx, vz); d.size = Vector3(s, .5, s * (1.2 + Vector2(vx, vz).length() * .09)); d.visible = true

func sparks(pos: Vector3, n: int, vx: float, vz: float) -> void:
	for i in n: add(pos, Vector3(vx * .4 + (randf() - .5) * 7, randf() * 5, vz * .4 + (randf() - .5) * 7), .3 + randf() * .5, .05, .02, 1, 2, 12)

## Fire that licks upwards.
func fire(pos: Vector3, vx: float, vz: float, s := .5, wide := .3) -> void:
	add(pos + Vector3(randf() - .5, randf() * .3, randf() - .5) * wide, Vector3(vx + (randf() - .5) * .5, 1.4 + randf() * 1.3, vz + (randf() - .5) * .5), .45 + randf() * .4, s, s * .35, .8, 4)

func explosion(pos: Vector3, r: float) -> void:
	for i in 26: var a := randf() * TAU; var q := randf(); add(pos + Vector3(cos(a), randf() * .8, sin(a)) * r * .22, Vector3(cos(a) * r * q * 1.7, 1 + randf() * r * .9, sin(a) * r * q * 1.7), .45 + randf() * .55, r * .3, r * .55, 1, 4)
	for i in 16: var a := randf() * TAU; add(pos + Vector3(cos(a), .3, sin(a)) * r * .3, Vector3(cos(a) * r * .5, 1.5 + randf() * 2.2, sin(a) * r * .5), 2.6 + randf() * 2, r * .3, r * .95, .5, 1)
	sparks(pos + Vector3(0, .4, 0), 40, 0, 0)
	for i in 14: add(pos, Vector3((randf() - .5) * r * 5, 3 + randf() * 8, (randf() - .5) * r * 5), 1.1, .09, .05, 1, 2, 14)
	light(pos + Vector3(0, 1.6, 0), 60)

func light(pos: Vector3, e: float, tint := Color(1, .55, .22)) -> void:
	var l := _blasts[_bl % _blasts.size()]; _bl += 1; l.position = pos; l.light_energy = e; l.light_color = tint; l.visible = true

func clear() -> void:
	_ps.clear(); _acc.clear()
	for d in _decals: d.visible = false

func strike() -> void: _t_bolt = 0

func tick(dt: float, cam: Vector3, blocks: Dictionary) -> void:
	for l in _blasts:
		if l.visible: l.light_energy *= exp(-7 * dt); l.visible = l.light_energy > .1
	_t += dt; var k := 1 + .4 * sin(_t * .31); wind = Vector2(.9 * k, .45 * k + .3 * sin(_t * .17)); _t_rain -= dt
	if _t_rain < 0: _t_rain = 14 + randf() * 22; _target = .8 + randf() * .2 if randf() < .35 else .15 + randf() * .4
	rain = U.damp(rain, 0.0 if weather == "dry" else .95 if weather == "storm" else _target, .22 if weather == "auto" else 1.5, dt)
	if weather == "dry" and rain < .02: rain = 0
	wet = U.damp(wet, clampf(.55 + rain * .5, 0, 1) if rain > .03 else .35, .15, dt); _ri.visible = rain > .02 and cover < .5; _si.visible = _ri.visible; _t_bolt -= dt
	if _t_bolt < 0:
		_t_bolt = 9 + randf() * 22 - rain * 5; var near := randf(); var a := randf() * TAU; sky.set_shader_parameter("bolt", Vector3(sin(a), .3, cos(a)).normalized()); sky.set_shader_parameter("bolt_seed", randf() * 9); _seq = [1.0, .15, .8, .3, .55, .1] if near > .4 else [.5, .1, .35]; _seq = _seq.map(func(v: float) -> float: return v * (.5 + near * .6)); _bolt = 1.0 if near > .3 else 0.0; thunder.emit(.3 + (1 - near) * 2.6, near)
	if not _seq.is_empty():
		flash = U.damp(flash, _seq[0], 45, dt)
		if randf() < dt * 17: _seq.pop_front()
	else: flash *= exp(-6 * dt); _bolt *= exp(-14 * dt)
	sky.set_shader_parameter("bolt_on", _bolt)
	for q: Array in [[&"g_rain", rain], [&"g_wet", wet], [&"g_flash", flash], [&"g_wind", wind]]: RenderingServer.global_shader_parameter_set(q[0], q[1])
	for b: Vector2i in blocks: # vents and manholes close to the camera breathe
		for e: Block.Emitter in blocks[b].emitters:
			var dx := e.pos.x - cam.x; var dz := e.pos.z - cam.z; var d2 := dx * dx + dz * dz
			if d2 > 1600 or e.pos.y > 16: continue
			var rate := (5.5 if e.kind == 0 else 4.0 if e.kind == 1 else 1.5 if e.seed01 < .5 else 0.0) * (.6 if d2 > 900 else 1.0); var t: float = _acc.get(e, e.seed01) + dt * rate
			while t > 1:
				t -= 1; var j := Vector3(randf() - .5, randf(), randf() - .5)
				if e.kind == 0: add(e.pos + Vector3(j.x * .4, .05, j.z * .4), Vector3(j.z * .2, .9 + j.y * .7, j.x * .2), 3.2 + randf() * 1.6, .5, 3.2, .34)
				elif e.kind == 1: add(e.pos, e.dir * 1.5 + Vector3(j.x * .3, .35 + j.y * .3, j.z * .3), 2.8, .35, 2.3, .36, 1 if e.seed01 > .7 else 0)
				else: add(e.pos, e.dir * .8 - Vector3(0, .1, 0), 1.7, .25, 1.1, .16)
			_acc[e] = t
	if _acc.size() > 900: _acc.clear()
	var live: Array[P] = []; var order := []
	for p in _ps:
		p.age += dt
		if p.age >= p.life: continue
		if p.kind < 2 or p.kind > 4: var q := minf(1, p.age * .5) * dt * .9; var d := exp(-.7 * dt); p.v = Vector3((p.v.x + wind.x * q) * d, p.v.y * exp(-.25 * dt), (p.v.z + wind.y * q) * d)
		p.v.y -= p.g * dt; p.pos += p.v * dt
		if p.g > 0 and p.pos.y < 2: var gy := town.ground(p.pos.x, p.pos.z, p.pos.y) + .03; if p.pos.y < gy: p.pos.y = gy; p.v.x = 0; p.v.z = 0; p.v.y = 0
		live.append(p); order.append([-p.pos.distance_squared_to(cam), p])
	_ps = live; order.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0]); var n := 0
	for o: Array in order:
		var p: P = o[1]; var t := p.age / p.life; var s := lerpf(p.s0, p.s1, sqrt(t)); var sm := p.kind < 2 or p.kind > 3; _mm.set_instance_transform(n, Transform3D(Basis.from_scale(Vector3(s, s, s)), p.pos)); _mm.set_instance_custom_data(n, Color(p.rot + (t * .8 if sm else 0.0), p.a * (clampf(t * (6.0 if p.kind != 4 else 20.0), 0, 1) * pow(1 - t, 1.3) if sm else 1 - t * t), p.kind, p.rot * 3 + (t * .6 if p.kind == 4 else 0.0))); n += 1
	_mm.visible_instance_count = n
