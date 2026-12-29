class_name Car
extends Node3D
## The player's car: arcade handling, suspension, lights.

signal crashed(impact: float, x: float, z: float)
signal shifted

const LOOK := { ## colour, roughness, metalness, glow colour, glow, takes dirt
	paint = [0x65764c, .27, .2, 0, 0, 1], trim = [0x141516, .62, 0, 0, 0, 1], steel = [0x3a3c3f, .38, .75, 0, 0, 1], chrome = [0xaeb2b6, .16, 1, 0, 0, 0], glass = [0x0c1112, .03, 0, 0, 0, 0], lamp = [0xd8dcd8, .1, 0, 0xfff0d0, 7, 0], tail = [0x5a0605, .2, 0, 0xff1208, 1.6, 0], amber = [0xa04a08, .2, 0, 0xff7a10, .25, 0],
	tire = [0x131314, .78, 0, 0, 0, 1], fabric = [0x3a3026, .95, 0, 0, 0, 0], canvas = [0x5a4d32, .95, 0, 0, 0, 1], red = [0x7a1410, .45, 0, 0, 0, 1], led = [0xffffff, .2, 0, 0xdfeaff, 1.2, 0], plate = [0xb8b8b0, .5, 0, 0, 0, 1], dark = [0x0c0c0d, .75, 0, 0, 0, 0]}
const PAINTS := [0x65764c, 0x7a1512, 0x27415f, 0xb9b4a4, 0x17181a, 0xb0661a]
const HL := 2.3
const HW := .98
const BASE := 2.72

var town: Town
var x := 0.0
var z := 0.0
var yaw := 0.0
var vx := 0.0
var vz := 0.0
var speed := 0.0
var slip := 0.0
var steer := 0.0
var rpm := .2
var gear := 1
var gas := 0.0
var braking := false
var assist := true
var mat: ShaderMaterial
var head: Array[SpotLight3D] = []
var tail: OmniLight3D

var _body := Node3D.new()
var _wheels: Array[Node3D] = []
var _spin: Array[MeshInstance3D] = []
var _wy := [0.0, 0.0, 0.0, 0.0]
var _y := 0.0; var _vy := 0.0; var _pitch := 0.0; var _vp := 0.0; var _roll := 0.0; var _vr := 0.0; var _turn := 0.0; var _pvf := 0.0
var _names: Array
var _glow: Array = []
var _radius := .4
var _t := 0.0

func setup(m: Dictionary, noise: Texture2D, beam: Texture2D) -> void:
	_names = m.meta.materials; _radius = m.meta.wheelRadius; mat = ShaderMaterial.new(); mat.shader = load("res://shaders/car.gdshader"); mat.set_shader_parameter("noise_tex", noise)
	var c: Array = []; var d := PackedFloat32Array()
	for n: String in _names: var l: Array = LOOK[n]; var q := Color.hex(int(l[0]) << 8 | 255).srgb_to_linear(); c.append(Vector4(q.r, q.g, q.b, l[1])); d.append(l[5]); var g := Color.hex(int(l[3]) << 8 | 255).srgb_to_linear() * float(l[4]); _glow.append(Vector4(g.r, g.g, g.b, l[2]))
	mat.set_shader_parameter("part_c", c); mat.set_shader_parameter("part_e", _glow); mat.set_shader_parameter("part_d", d)
	add_child(_body); _mesh(m.body, mat, _body); var gm := ShaderMaterial.new(); gm.shader = load("res://shaders/glass_car.gdshader"); gm.set_shader_parameter("noise_tex", noise); _mesh(m.glass, gm, _body).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for k in 4:
		var w := Node3D.new(); var s := 1.0 if k % 2 == 0 else -1.0; w.position = Vector3(m.meta.track * s, _radius, -float(m.meta.axles[k >> 1])); add_child(w); _wheels.append(w)
		var flip := Node3D.new(); w.add_child(flip); var i := _mesh(m.wheel, mat, flip); _spin.append(i)
		if s < 0: flip.rotation.y = PI
	for s: float in [-1.0, 1.0]:
		var l := SpotLight3D.new(); l.position = Vector3(.62 * s, .92, 2.32); l.rotation = Vector3(-.085, PI + s * .02, 0); l.light_color = Color(1, .91, .78); l.light_energy = 95; l.spot_range = 62; l.spot_angle = 36; l.spot_attenuation = 1.15; l.light_projector = beam; l.shadow_enabled = true; l.shadow_bias = .06; l.shadow_normal_bias = 1.2; l.light_size = .06; l.light_volumetric_fog_energy = .16; l.light_specular = .8; _body.add_child(l); head.append(l)
	tail = OmniLight3D.new(); tail.position = Vector3(0, .75, -2.75); tail.light_color = Color(1, .10, .05); tail.omni_range = 7; tail.light_energy = .6; tail.light_specular = .04; tail.light_volumetric_fog_energy = 2; _body.add_child(tail)

func _mesh(m: Mesh, k: Material, to: Node3D) -> MeshInstance3D:
	var i := MeshInstance3D.new(); i.mesh = m; i.material_override = k; i.gi_mode = GeometryInstance3D.GI_MODE_DYNAMIC; to.add_child(i); return i

func paint(k: int) -> void:
	var c: Array = mat.get_shader_parameter("part_c"); var q := Color.hex(int(PAINTS[k % PAINTS.size()]) << 8 | 255).srgb_to_linear(); c[0] = Vector4(q.r, q.g, q.b, .27); mat.set_shader_parameter("part_c", c)

func glow(n: String, k: float) -> void:
	var i := _names.find(n); var q := Color.hex(int(LOOK[n][3]) << 8 | 255).srgb_to_linear() * k; var v := Vector4(q.r, q.g, q.b, LOOK[n][2])
	if _glow[i].distance_squared_to(v) > .0004: _glow[i] = v; mat.set_shader_parameter("part_e", _glow)

func lights(k: float) -> void:
	for l in head: l.light_energy = 95 * k
	glow("lamp", 7 * k)

func reset(px: float, pz: float) -> void:
	x = px; z = pz; yaw = 0; vx = 0; vz = 0; speed = 0; steer = 0; _y = 0; _vy = 0; _pitch = 0; _roll = 0; _vp = 0; _vr = 0; _pvf = 0; slip = 0

## World position of a point given in car space.
func at(px: float, y: float, pz: float) -> Vector3:
	var s := sin(yaw); var c := cos(yaw); return Vector3(x + c * px + s * pz, y + _y, z - s * px + c * pz)

func shove(k: float) -> void:
	vx *= k; vz *= k

func tick(dt: float, in_steer: float, in_gas: float, in_brake: float, handbrake: float) -> void:
	_t += dt; var fx := sin(yaw); var fz := cos(yaw); var vf := vx * fx + vz * fz; var vs := vx * fz - vz * fx; var av := absf(vf)
	steer = U.damp(steer, in_steer * lerpf(.62, .13, clampf(av / 21, 0, 1)), 9, dt); gas = in_gas; var acc := 0.0; braking = false
	if in_gas > 0: acc += in_gas * (11.0 if vf < -.5 else 7.2 * (1 - clampf(vf / 21, 0, 1)**2))
	if in_brake > 0:
		if vf > .6: acc -= 13 * in_brake; braking = true
		else: acc -= 4.6 * in_brake * (1 - clampf(-vf / 7, 0, 1))
	if handbrake > 0: acc -= signf(vf) * 7 * handbrake * minf(1, av); braking = true
	acc -= vf * .12 + signf(vf) * (.15 if in_gas > 0 or in_brake > 0 else 1.1) * minf(1, av); vf += acc * dt
	var lim := (8.4 + handbrake * 9) / maxf(4, absf(vf)); var yr := clampf(vf * tan(steer) / BASE * (1 + handbrake * .8), -lim, lim) # left is positive
	if assist and absf(in_steer) < .06 and vf > 3: # lane help in narrow streets
		var d := U.angle_diff(roundf(yaw / (PI / 2)) * (PI / 2), yaw)
		if absf(d) < .33: yr += clampf(d * 1.5, -.35, .35)
	yaw += yr * dt; var nx := sin(yaw); var nz := cos(yaw); var wx := fx * vf + fz * vs; var wz := fz * vf - fx * vs; vf = wx * nx + wz * nz; vs = wx * nz - wz * nx
	vs *= exp(-(1.3 if handbrake > 0 else 3.2 if braking else 6.5) * dt); slip = absf(vs); vx = nx * vf + nz * vs; vz = nz * vf - nx * vs; x += vx * dt; z += vz * dt
	for o: float in [1.38, 0.0, -1.38]:
		var p := Vector2(x + nx * o, z + nz * o); var q := town.collide(p, .93)
		if not town.hit: continue
		var n := town.n; x += q.x - p.x; z += q.y - p.y; var into := vx * n.x + vz * n.y
		if into < 0:
			var t := o * (nx * n.y - nz * n.x); vx -= into * 1.22 * n.x; vz -= into * 1.22 * n.y; var fr := exp(-1.1 * dt - minf(.12, -into * .012)); vx *= fr; vz *= fr; yaw += clampf(t * into * .012, -.05, .05)
			if -into > 1.6: crashed.emit(-into, q.x - n.x * .93, q.y - n.y * .93)
	speed = vx * nx + vz * nz; var la := yr * speed; var lo := (speed - _pvf) / maxf(dt, 1e-3); _pvf = speed
	for i in 4: var p := _wheels[i].position; _wy[i] = U.damp(_wy[i], town.ground(x + nz * p.x + nx * p.z, z - nx * p.x + nz * p.z), 22, dt)
	var h := _wy; var ty: float = (h[0] + h[1] + h[2] + h[3]) / 4; var tp := atan2(h[2] + h[3] - h[0] - h[1], 2 * BASE) + clampf(-lo * .0042, -.05, .05); var tr := atan2(h[0] + h[2] - h[1] - h[3], 3.2) + clampf(la * .0075, -.07, .07)
	_vy += ((ty - _y) * 190 - _vy * 14) * dt; _y += _vy * dt; _vp += ((tp - _pitch) * 120 - _vp * 9) * dt; _pitch += _vp * dt; _vr += ((tr - _roll) * 110 - _vr * 8.5) * dt; _roll += _vr * dt
	position = Vector3(x, 0, z); rotation = Vector3(0, yaw, 0); _body.position.y = _y; _body.rotation = Vector3(_pitch, 0, _roll + sin(_t * 75) * .0007 * (1 + gas)); _turn += speed / _radius * dt * (0.0 if handbrake > 0 and av > 1 else 1.0)
	for i in 4: _wheels[i].position.y = _radius + _wy[i]; _wheels[i].rotation.y = steer if i < 2 else 0.0; _spin[i].rotation.x = _turn if i % 2 == 0 else -_turn
	const G := [0.0, 5.5, 10.0, 15.5, 30.0]; var ng := 1
	while ng < 4 and av > G[ng] + (0.0 if ng >= gear else -.6): ng += 1
	if ng != gear: shifted.emit(); gear = ng
	var want: float = .16 + clampf((av - G[gear - 1] * .72) / (G[gear] - G[gear - 1] * .72), 0, 1) * .72 + in_gas * .12; rpm = U.damp(rpm, want, 6.0 if in_gas > 0 else 3.5, dt)
	glow("tail", 9.0 if braking else 1.6); tail.light_energy = 3.2 if braking else .6
