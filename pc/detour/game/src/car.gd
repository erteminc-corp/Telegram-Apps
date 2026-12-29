class_name Car
extends Node3D
## The player's car: arcade handling on real springs, damage, lights. Three models share the code.

signal crashed(impact: float, x: float, z: float)
signal shifted
signal landed(speed: float)

const LOOK := { ## colour, roughness, metalness, glow colour, glow, takes dirt
	paint = [0x65764c, .27, .2, 0, 0, 1], trim = [0x141516, .62, 0, 0, 0, 1], steel = [0x3a3c3f, .38, .75, 0, 0, 1], chrome = [0xaeb2b6, .16, 1, 0, 0, 0], glass = [0x0c1112, .03, 0, 0, 0, 0], lamp = [0xd8dcd8, .1, 0, 0xfff0d0, 7, 0], tail = [0x5a0605, .2, 0, 0xff1208, 1.6, 0], amber = [0xa04a08, .2, 0, 0xff7a10, .25, 0],
	tire = [0x131314, .78, 0, 0, 0, 1], fabric = [0x3a3026, .95, 0, 0, 0, 0], canvas = [0x5a4d32, .95, 0, 0, 0, 1], red = [0x7a1410, .45, 0, 0, 0, 1], led = [0xffffff, .2, 0, 0xdfeaff, 1.2, 0], plate = [0xb8b8b0, .5, 0, 0, 0, 1], dark = [0x0c0c0d, .75, 0, 0, 0, 0]}
const PAINTS := [0x65764c, 0x7a1512, 0x27415f, 0xb9b4a4, 0x17181a, 0xb0661a, 0x8a8f94, 0x3f2a4d, 0x1d4a3c, 0xc9c9c4, 0x8f3b12, 0x2b7f86]
const RIMS := [0xaeb2b6, 0x1b1c1e, 0xa8842c, 0x8a1814, 0xd8d8d2, 0x2c4d74]
const LIGHTS := [0xffe8c7, 0xf4f8ff, 0xffd24a, 0xbfe0ff]
## Top speed and pull in m/s and m/s², grip, weight, how far the springs sag, damping.
const SPECS := {
	jeep = {file = "car", hp = 100.0, top = 21.0, pull = 7.2, grip = 8.4, mass = 1.0, sag = .17, damp = .30, price = 0, hood = [1.42, .75], tone = 1.0},
	saloon = {file = "saloon", hp = 80.0, top = 25.5, pull = 8.8, grip = 9.6, mass = .72, sag = .12, damp = .32, price = 1800, hood = [1.16, .80], tone = 1.14},
	apc = {file = "apc", hp = 240.0, top = 17.5, pull = 5.8, grip = 7.4, mass = 2.6, sag = .13, damp = .42, price = 6500, hood = [2.05, 1.5], tone = .78}}
const EXTRA := {lamps = [.62, .92, 2.32], tail = [.75, .9, 2.7], roof = [0, 1.97, -1.62], bumper = [.62, 2.44], half = [.98, 2.3], pipe = [-.62, .36, 2.45], steers = 1}
const GRAV := 11.0
const DENTS := 10

static var _cache := {}

var town: Town
var id := ""
var spec: Dictionary = SPECS.jeep
var x := 0.0
var z := 0.0
var y := 0.0 ## height of the ground under the car at rest
var yaw := 0.0
var vx := 0.0
var vz := 0.0
var vy := 0.0
var speed := 0.0
var slip := 0.0
var steer := 0.0
var rpm := .2
var gear := 1
var gas := 0.0
var braking := false
var assist := true
var air := 0.0 ## seconds without touching the ground
var health := 1.0 ## a wounded engine pulls less
var hw := .98 ## half width and half length
var hl := 2.3
var base := 2.72
var track := .8
var top := 21.0
var pull := 7.2
var grip := 8.4
var push := 1.0 ## how little it cares about what it hits
var mat: ShaderMaterial
var head: Array[SpotLight3D] = []
var tail: OmniLight3D
var body := Node3D.new()
var info := {}

var _wheel_mat: ShaderMaterial; var _glass: ShaderMaterial
var _wheels: Array[Node3D] = []; var _spin: Array[MeshInstance3D] = []; var _coils: Array[Node3D] = []
var _pitch := 0.0; var _vp := 0.0; var _roll := 0.0; var _vr := 0.0; var _turn := 0.0; var _pvf := 0.0; var _pg := [0.0, 0.0, 0.0, 0.0]; var _fall := 0.0
var _names: Array; var _glow: Array = []; var _radius := .4; var _t := 0.0
var _noise: Texture2D; var _beam: Texture2D
var _dents: Array = []; var _lamp_ok := [1.0, 1.0]; var _axles: Array

func setup(noise: Texture2D, beam: Texture2D) -> void:
	_noise = noise; _beam = beam; add_child(body); use("jeep")

func use(which: String) -> void:
	if which == id: return
	id = which; spec = SPECS[which]; info = EXTRA.duplicate(); var m: Dictionary = _cache.get(which, {})
	if m.is_empty(): m = Models.car(spec.file); _cache[which] = m
	info.merge(m.meta, true); hw = info.half[0]; hl = info.half[1]; track = info.track; _axles = info.axles; base = float(_axles[-1]) - float(_axles[0]); _radius = info.wheelRadius; _names = info.materials
	for n in body.get_children(): if not n.has_meta("keep"): body.remove_child(n); n.free()
	for w in _wheels: w.free()
	for w in _coils: w.free()
	_wheels.clear(); _spin.clear(); _coils.clear(); head.clear(); _glow.clear(); mat = ShaderMaterial.new(); mat.shader = load("res://shaders/car.gdshader"); mat.set_shader_parameter("noise_tex", _noise)
	var c: Array = []; var d := PackedFloat32Array()
	for n: String in _names: var l: Array = LOOK[n]; var q := Color.hex(int(l[0]) << 8 | 255).srgb_to_linear(); c.append(Vector4(q.r, q.g, q.b, l[1])); d.append(l[5]); var g := Color.hex(int(l[3]) << 8 | 255).srgb_to_linear() * float(l[4]); _glow.append(Vector4(g.r, g.g, g.b, l[2]))
	mat.set_shader_parameter("part_c", c); mat.set_shader_parameter("part_e", _glow); mat.set_shader_parameter("part_d", d); _wheel_mat = mat.duplicate(); _wheel_mat.set_shader_parameter("wheel", true)
	_mesh(m.body, mat, body); _glass = ShaderMaterial.new(); _glass.shader = load("res://shaders/glass_car.gdshader"); _glass.set_shader_parameter("noise_tex", _noise); _mesh(m.glass, _glass, body).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for k in _axles.size() * 2:
		var w := Node3D.new(); var s := 1.0 if k % 2 == 0 else -1.0; w.position = Vector3(track * s, _radius, -float(_axles[k >> 1])); add_child(w); _wheels.append(w); var flip := Node3D.new(); w.add_child(flip); var i := _mesh(m.wheel, _wheel_mat, flip); _spin.append(i)
		if s < 0: flip.rotation.y = PI
		var coil := MeshInstance3D.new(); coil.mesh = _coil(); add_child(coil); _coils.append(coil); coil.layers = 2; coil.position = Vector3((track - .30) * s, _radius, -float(_axles[k >> 1]))
	for s: float in [-1.0, 1.0]:
		var p: Array = info.lamps; var l := SpotLight3D.new(); l.position = Vector3(float(p[0]) * s, p[1], maxf(p[2], float(info.bumper[1]) + .08)); l.rotation = Vector3(-.085, PI + s * .02, 0); l.light_color = Color(1, .91, .78); l.light_energy = 95; l.spot_range = 62; l.spot_angle = 36; l.spot_attenuation = 1.15; l.light_projector = _beam; l.shadow_enabled = Conf.v.shadow > 0; l.shadow_bias = .06; l.shadow_normal_bias = 1.2; l.light_size = .06; l.light_volumetric_fog_energy = .22; l.light_specular = .8; l.light_cull_mask = 0xFFFFF; body.add_child(l); head.append(l)
	var moon := OmniLight3D.new(); moon.position = Vector3(.6, info.half[1] * .5 + 2.4, -float(info.half[1]) * .7); moon.light_color = Color(.62, .74, 1); moon.omni_range = 6.5; moon.light_energy = 1.1; moon.light_specular = .3; moon.light_volumetric_fog_energy = 0; moon.light_cull_mask = 2; body.add_child(moon) # so that the car reads in a dark street
	tail = OmniLight3D.new(); tail.position = Vector3(0, info.tail[1], -float(info.tail[2]) - .1); tail.light_color = Color(1, .10, .05); tail.omni_range = 7; tail.light_energy = .6; tail.light_specular = .04; tail.light_volumetric_fog_energy = 2; body.add_child(tail)
	heal(0); stats({}); look({})
	for n in find_children("*", "MeshInstance3D", true, false): n.layers = 2

func _mesh(m: Mesh, k: Material, to: Node3D) -> MeshInstance3D:
	var i := MeshInstance3D.new(); i.mesh = m; i.material_override = k; i.gi_mode = GeometryInstance3D.GI_MODE_DYNAMIC; to.add_child(i); return i

static var _coil_mesh: ArrayMesh
## A spring one metre long; it is squeezed to the length of the suspension.
static func _coil() -> ArrayMesh:
	if _coil_mesh: return _coil_mesh
	var k := Kit.new(); const N := 90; const S := 6; const R := .062; const W := .011; var col := Color(.55, .10, .05)
	for i in N + 1:
		var a := i * TAU * 6.5 / N; var c := Vector3(cos(a) * R, float(i) / N, sin(a) * R); var o := Vector3(cos(a), 0, sin(a))
		for j in S: var b := j * TAU / S; var n := o * cos(b) + Vector3.UP * sin(b); k.p.append(c + (o * cos(b) + Vector3.UP * sin(b) * 2) * W); k.n.append(n); k.c.append(col); k.u.append(Vector2.ZERO)
		if i < N:
			for j in S: var p := i * S + j; var q := i * S + (j + 1) % S; k.x.append_array([p, p + S, q, q, p + S, q + S])
	k.cyl(.026, .026, 1.0, Color(.12, .12, .13), Kit.at(0, .5, 0), 10); var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.roughness = .4; m.metallic = .3; _coil_mesh = k.mesh(m); return _coil_mesh

## Upgrade levels 0..5: engine, wheels, armour, speed, accel.
func stats(lv: Dictionary) -> void:
	var e: float = lv.get("engine", 0)
	var g := func(k: String) -> float: return float(lv.get(k, 0))
	top = spec.top * (1 + .065 * g.call("speed") + .015 * e); pull = spec.pull * (1 + .09 * g.call("accel") + .04 * e); grip = spec.grip * (1 + .065 * g.call("wheels")); push = spec.mass * (1 + .16 * e)

static func max_hp(which: String, armour: int) -> float:
	return SPECS[which].hp * (1 + .2 * armour)

## paint, pattern, rims, lamps
func look(l: Dictionary) -> void:
	var c: Array = mat.get_shader_parameter("part_c"); var q := Color.hex(int(PAINTS[int(l.get("paint", 0)) % PAINTS.size()]) << 8 | 255).srgb_to_linear(); c[0] = Vector4(q.r, q.g, q.b, .27); mat.set_shader_parameter("part_c", c); mat.set_shader_parameter("pattern", int(l.get("pattern", 0)))
	var w: Array = c.duplicate(); var r := Color.hex(int(RIMS[int(l.get("rims", 0)) % RIMS.size()]) << 8 | 255).srgb_to_linear(); w[3] = Vector4(r.r, r.g, r.b, .2)
	if id == "apc" and int(l.get("rims", 0)) > 0: w[0] = w[3]
	_wheel_mat.set_shader_parameter("part_c", w); var t := Color.hex(int(LIGHTS[int(l.get("lamps", 0)) % LIGHTS.size()]) << 8 | 255)
	for h in head: h.light_color = t
	_lamp_tint = t.srgb_to_linear(); _lit = -1
var _lamp_tint := Color.WHITE; var _lit := -1.0

func glow(n: String, k: float, tint: Variant = null) -> void:
	var i := _names.find(n); var q: Color = (tint if tint != null else Color.hex(int(LOOK[n][3]) << 8 | 255).srgb_to_linear()) * k; var v := Vector4(q.r, q.g, q.b, LOOK[n][2])
	if _glow[i].distance_squared_to(v) > .0004: _glow[i] = v; mat.set_shader_parameter("part_e", _glow)

func lights(k: float) -> void:
	for i in 2: var f: float = _lamp_ok[i]; head[i].light_energy = 95 * k * (f if f > .5 else (.7 if sin(_t * 23 + sin(_t * 7) * 3) > .75 else .0))
	if absf(k - _lit) > .01: _lit = k; glow("lamp", 7 * k * (.4 + .3 * (_lamp_ok[0] + _lamp_ok[1])), _lamp_tint)

func reset(px: float, pz: float) -> void:
	x = px; z = pz; y = town.ground(px, pz) if town else 0.0; yaw = 0; vx = 0; vz = 0; vy = 0; speed = 0; steer = 0; _pitch = 0; _roll = 0; _vp = 0; _vr = 0; _pvf = 0; slip = 0; air = 0; _fall = 0; health = 1; _pg = [y, y, y, y]; heal(0)

## World position of a point given in car space.
func at(px: float, py: float, pz: float) -> Vector3:
	var s := sin(yaw); var c := cos(yaw); return Vector3(x + c * px + s * pz, y + py - sin(_pitch) * pz + sin(_roll) * px, z - s * px + c * pz)

## The same, turned round: where a place in the street is, seen from the car (x to the side, y forward).
func local(px: float, pz: float) -> Vector2:
	var s := sin(yaw); var c := cos(yaw); var dx := px - x; var dz := pz - z; return Vector2(dx * c - dz * s, dx * s + dz * c)

## Loses speed to something it ran into; heavy cars and strong engines lose less.
func shove(k: float) -> void:
	k = pow(k, 1 / push); vx *= k; vz *= k

## Pushes the bodywork in where it was hit.
func dent(px: float, pz: float, h: float, depth: float) -> void:
	var l := local(px, pz); var p := Vector3(clampf(l.x, -hw, hw), h, clampf(l.y, -hl, hl)); depth = minf(depth, .26) / sqrt(spec.mass)
	if absf(p.x) < hw * .75 and absf(p.z) < hl * .75: p.z = hl * signf(p.z) # hits come from outside
	for i in _dents.size(): if Vector3(_dents[i].x, _dents[i].y, _dents[i].z).distance_to(p) < .45: _dents[i].w = minf(.3, _dents[i].w + depth * .6); _show_dents(); return
	if _dents.size() >= DENTS: _dents.pop_front()
	_dents.append(Vector4(p.x, p.y, p.z, depth)); _show_dents()
	if p.z > hl * .6 and depth > .06 and randf() < .3: _lamp_ok[0 if p.x < 0 else 1] = 0.0; _lit = -1

## Beats the dents out again; k = share of the damage that stays.
func heal(k: float) -> void:
	for i in _dents.size(): _dents[i].w *= k
	_dents = _dents.filter(func(d: Vector4) -> bool: return d.w > .012)
	if k < .6: _lamp_ok = [1.0, 1.0]
	_lit = -1; _show_dents()

func _show_dents() -> void:
	var a := _dents.duplicate()
	while a.size() < DENTS: a.append(Vector4(0, -99, 0, 0))
	mat.set_shader_parameter("dent", a); _glass.set_shader_parameter("dent", a)

static func _rough(px: float, pz: float) -> float:
	return .011 * sin(px * 1.9 + pz * .7) * sin(pz * 2.3 - px * .4) + .016 * smoothstep(.93, 1.0, sin(px * .83 + 1.3) * sin(pz * .71)) * -1.5

func tick(dt: float, in_steer: float, in_gas: float, in_brake: float, handbrake: float) -> void:
	_t += dt; var fx := sin(yaw); var fz := cos(yaw); var vf := vx * fx + vz * fz; var vs := vx * fz - vz * fx; var av := absf(vf); var on := 1.0 if air < .06 else 0.0; var g2 := grip / 8.4
	steer = U.damp(steer, in_steer * lerpf(.62, .13 * g2, clampf(av / 21, 0, 1)), 9, dt); gas = in_gas; var acc := 0.0; braking = false; var pw := lerpf(.55, 1.0, clampf(health * 2.5, 0, 1))
	if in_gas > 0: acc += in_gas * (11.0 if vf < -.5 else pull * pw * (1 - clampf(vf / (top * lerpf(.75, 1.0, pw)), 0, 1.2)**2))
	if in_brake > 0:
		if vf > .6: acc -= 13 * in_brake * g2; braking = true
		else: acc -= 4.6 * in_brake * (1 - clampf(-vf / 7, 0, 1))
	if handbrake > 0: acc -= signf(vf) * 7 * handbrake * minf(1, av); braking = true
	acc -= vf * .12 + signf(vf) * (.15 if in_gas > 0 or in_brake > 0 else 1.1) * minf(1, av); var hill: float = (float(_pg[0]) + float(_pg[1]) - float(_pg[2]) - float(_pg[3])) / 2 / base; acc -= GRAV * clampf(hill, -.5, .5) * .75; vf += acc * dt * on
	var lim := (grip + handbrake * 9) / maxf(4, absf(vf)); var yr := clampf(vf * tan(steer) / base * (1 + handbrake * .8), -lim, lim) * lerpf(.15, 1, on) # left is positive
	if assist and absf(in_steer) < .06 and vf > 3: # lane help in narrow streets
		var d := U.angle_diff(roundf(yaw / (PI / 2)) * (PI / 2), yaw)
		if absf(d) < .33: yr += clampf(d * 1.5, -.35, .35)
	yaw += yr * dt; var nx := sin(yaw); var nz := cos(yaw); var wx := fx * vf + fz * vs; var wz := fz * vf - fx * vs; vf = wx * nx + wz * nz; vs = wx * nz - wz * nx
	vs *= exp(-(1.3 if handbrake > 0 else 3.2 if braking else 6.5) * g2 * dt * on); slip = absf(vs) * on; vx = nx * vf + nz * vs; vz = nz * vf - nx * vs; x += vx * dt; z += vz * dt
	var r := hw * .95; var knock := Vector2.ZERO
	for o: float in [hl - r, 0.0, r - hl]:
		var p := Vector2(x + nx * o, z + nz * o); var q := town.collide(p, r, y)
		if not town.hit: continue
		var n := town.n; x += q.x - p.x; z += q.y - p.y; var into := vx * n.x + vz * n.y
		if into < 0:
			var t := o * (nx * n.y - nz * n.x); vx -= into * 1.22 * n.x; vz -= into * 1.22 * n.y; var fr := exp(-1.1 * dt - minf(.12, -into * .012)); vx *= fr; vz *= fr; yaw += clampf(t * into * .012, -.05, .05); knock += n * -into
			if -into > 1.6: crashed.emit(-into, q.x - n.x * r, q.y - n.y * r)
	speed = vx * nx + vz * nz; _springs(dt, clampf((speed - _pvf) / maxf(dt, 1e-3), -11, 9), yr * speed); _pvf = speed
	if knock.length() > 1: _vr -= clampf(knock.x * nz - knock.y * nx, -6, 6) * .16; _vp += clampf(-(knock.x * nx + knock.y * nz), -7, 9) * .10 # the body lurches when it hits something
	position = Vector3(x, 0, z); rotation = Vector3(0, yaw, 0); body.position.y = y; body.rotation = Vector3(_pitch, 0, _roll + sin(_t * 75) * .0007 * (1 + gas)); _turn += speed / _radius * dt * (0.0 if handbrake > 0 and av > 1 else 1.0)
	for i in _wheels.size():
		var w := _wheels[i]; var px := w.position.x; var pz := w.position.z; var hub := y - sin(_pitch) * pz + sin(_roll) * px; var g := town.ground(x + nz * px + nx * pz, z - nx * px + nz * pz, hub) + _rough(x + nz * px + nx * pz, z - nx * px + nz * pz)
		w.position.y = _radius + clampf(g, hub - float(spec.sag) * 1.1, hub + .17); w.rotation.y = steer * (1.0 if i < 2 else .55) if i < int(info.steers) * 2 else 0.0; w.rotation.z = clampf((hub - g) * .35 * signf(px), -.08, .08); _spin[i].rotation.x = _turn if i % 2 == 0 else -_turn
		var c := _coils[i]; c.position.y = w.position.y + .02; c.scale.y = maxf(.12, hub + _radius + .50 - c.position.y)
	const G := [0.0, .26, .48, .74, 2.0]; var ng := 1
	while ng < 4 and av / top > G[ng] + (0.0 if ng >= gear else -.03): ng += 1
	if ng != gear: shifted.emit(); gear = ng
	var want: float = .16 + clampf((av / top - G[gear - 1] * .72) / (minf(1.4, G[gear]) - G[gear - 1] * .72), 0, 1) * .72 + in_gas * (.12 + .2 * (1 - on)); rpm = U.damp(rpm, want, 6.0 if in_gas > 0 else 3.5, dt)
	glow("tail", 9.0 if braking else 1.6); tail.light_energy = 3.2 if braking else .6

## Four springs carry the body: it dives, squats, leans in bends, bounces over kerbs and leaves the ground.
func _springs(dt: float, along: float, across: float) -> void:
	var nx := sin(yaw); var nz := cos(yaw); var g := []; var sag: float = spec.sag; var k := GRAV / 4 / sag; var w0 := sqrt(4 * k); var c: float = float(spec.damp) * 2 * w0 / 4; var fa := base / 2; var touching := 0; var before := vy
	for i in 4:
		var px := track * (1.0 if i % 2 == 0 else -1.0); var pz := fa if i < 2 else -fa; var wx := x + nz * px + nx * pz; var wz := z - nx * px + nz * pz; g.append(town.ground(wx, wz, y - sin(_pitch) * pz + sin(_roll) * px) + _rough(wx, wz))
	const N := 4; var h := dt / N; var rp := fa * fa * .82; var rr := track * track * 1.15
	for s in N:
		var f := 0.0; var tp := 0.0; var tr := 0.0; touching = 0
		for i in 4:
			var px := track * (1.0 if i % 2 == 0 else -1.0); var pz := fa if i < 2 else -fa; var gi: float = lerpf(_pg[i], g[i], (s + 1.0) / N); var rate := clampf((float(g[i]) - float(_pg[i])) / maxf(dt, 1e-3), -9, 9); var e := y - sin(_pitch) * pz + sin(_roll) * px - gi; var ve := vy - _vp * pz + _vr * px - rate
			if e > sag: continue
			touching += 1; var q := GRAV / 4 - k * e - c * ve * (1.0 if ve > 0 else .8)
			if e < -.12: q += (-.12 - e) * k * 9 - minf(0, ve) * c * 3
			q = maxf(0, q); f += q; tp -= q * pz; tr += q * px
		var on := touching / 4.0
		vy += (f - GRAV) * h; _vp += ((tp - along * .62 * on) / rp - _vp * (.6 if touching else .9)) * h; _vr += ((tr + across * .42 * on) / rr - _vr * .6) * h
		if touching == 0: _vp -= _pitch * 1.6 * h; _vr -= _roll * 2.5 * h
		y += vy * h; _pitch = clampf(_pitch + _vp * h, -.6, .6); _roll = clampf(_roll + _vr * h, -.45, .45)
	var low: float = (float(g[0]) + float(g[1]) + float(g[2]) + float(g[3])) / 4 - .26
	if y < low: y = low; vy = maxf(vy, 0)
	_pg = g
	if touching == 0: air += dt; _fall = minf(_fall, before)
	else:
		if air > .18: landed.emit(-_fall)
		air = 0; _fall = 0
