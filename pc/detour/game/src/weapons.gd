class_name Weapons
extends Node3D
## Machine gun and rocket tube on the roof, saws on the bumper. They pick their own targets and only ever shoot the infected.

signal boom(x: float, y: float, z: float, r: float)
signal clip(empty: bool) ## the magazine ran out / is full again

const RANGE := 30.0
class Rocket:
	var from: Vector3; var to: Vector3; var t := 0.0; var len_: float; var node: Node3D

var crowd: Crowd; var fx: Fx; var sound: Sound; var town: Town
var ammo := 100; var mag := 100; var reload := 0.0; var reload_time := 6.5
var rocket := 0.0; var rocket_time := 16.0 ## seconds until the next rocket is ready
var has_rocket := false; var has_blades := false
var _turret := Node3D.new(); var _pitch := Node3D.new(); var _tube := Node3D.new(); var _barrel: Node3D; var _bar := Node3D.new(); var _discs: Array[Node3D] = []; var _flash := OmniLight3D.new(); var _blaze := MeshInstance3D.new()
var _yaw := 0.0; var _elev := 0.0; var _cool := 0.0; var _think := 0.0; var _aim: Crowd.Agent; var _kick := 0.0; var _spin := 0.0; var _fl := 0.0; var _seek := 0.0
var _trace := MultiMesh.new(); var _lines: Array = []; var _rockets: Array[Rocket] = []; var _shell: ArrayMesh
var _mat := StandardMaterial3D.new(); var _car: Car; var _loop := AudioStreamPlayer.new()

func setup(world: Node3D) -> void:
	set_meta("keep", true); _mat.vertex_color_use_as_albedo = true; _mat.roughness = .42; _mat.metallic = .55; var g := Color(.09, .095, .10); var l := Color(.22, .22, .22); var o := Color(.14, .16, .10); var A := Kit.at
	add_child(_turret); _turret.add_child(_pitch); _pitch.position.y = .30
	_put(Kit.new().cyl(.13, .17, .05, l, A.call(0, .025, 0), 20).cyl(.05, .06, .26, g, A.call(0, .16, 0), 14).box(.13, .05, .13, g, A.call(0, .275, 0)), _turret)
	var k := Kit.new().box(.095, .13, .52, g, A.call(0, .02, .02)).box(.075, .035, .40, l, A.call(0, .10, .0)).box(.03, .05, .16, o, A.call(0, -.02, -.33)).box(.05, .11, .04, o, A.call(0, -.06, -.40, .3)).box(.16, .20, .26, o, A.call(-.15, -.02, .02)).box(.17, .025, .27, g, A.call(-.15, .085, .02)).box(.05, .03, .12, Color(.55, .40, .12), A.call(-.07, .085, .05, 0, 0, -.5)).box(.32, .30, .02, o, A.call(0, .05, .30))
	k.box(.10, .10, .03, g, A.call(0, .06, .305)); _put(k, _pitch); _barrel = Node3D.new(); _pitch.add_child(_barrel); var b := Kit.new().cyl(.017, .019, .78, g, A.call(0, .04, .66, PI / 2), 12).cyl(.034, .034, .40, l, A.call(0, .04, .50, PI / 2), 12).cyl(.030, .024, .10, g, A.call(0, .04, 1.06, PI / 2), 12)
	for i in 6: b.cyl(.036, .036, .015, g, A.call(0, .04, .34 + i * .062, PI / 2), 12)
	_put(b, _barrel); _flash.position = Vector3(0, .1, 1.25); _flash.light_color = Color(1, .72, .36); _flash.omni_range = 9; _flash.light_specular = .05; _flash.visible = false; _flash.light_volumetric_fog_energy = 1.5; _pitch.add_child(_flash)
	var sm := ShaderMaterial.new(); sm.shader = load("res://shaders/muzzle.gdshader"); var q := QuadMesh.new(); q.size = Vector2(.5, .5); _blaze.mesh = q; _blaze.material_override = sm; _blaze.position = Vector3(0, .04, 1.22); _blaze.visible = false; _blaze.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; _pitch.add_child(_blaze)
	_tube.position = Vector3(.24, .06, -.05); _pitch.add_child(_tube); _put(Kit.new().cyl(.075, .075, 1.02, o, A.call(0, 0, .02, PI / 2), 18, false).cyl(.062, .062, 1.0, Color(.02, .02, .02), A.call(0, 0, .02, PI / 2), 18).cyl(.11, .078, .14, o, A.call(0, 0, -.55, -PI / 2), 18, false).cyl(.085, .085, .05, g, A.call(0, 0, .50, PI / 2), 18, false).box(.12, .04, .10, g, A.call(-.10, -.02, .0)).box(.03, .09, .05, g, A.call(.03, .11, .15)), _tube)
	add_child(_bar); _shell = Kit.new().cyl(.045, .045, .42, o, A.call(0, 0, 0, PI / 2), 12).cyl(.005, .06, .20, Color(.35, .08, .04), A.call(0, 0, .30, PI / 2), 12).box(.22, .012, .12, l, A.call(0, 0, -.18)).box(.012, .22, .12, l, A.call(0, 0, -.18)).mesh(_mat)
	var bm := BoxMesh.new(); bm.size = Vector3(.028, .028, 1); var tm := StandardMaterial3D.new(); tm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; tm.albedo_color = Color(5, 2.6, .8); tm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD; bm.material = tm; _trace.transform_format = MultiMesh.TRANSFORM_3D; _trace.mesh = bm; _trace.instance_count = 24; _trace.visible_instance_count = 0; var mi := MultiMeshInstance3D.new(); mi.multimesh = _trace; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; mi.custom_aabb = AABB(Vector3(-1e5, -20, -1e5), Vector3(2e5, 60, 2e5)); world.add_child(mi)
	_loop.stream = load("res://audio/saw.ogg"); _loop.stream.loop = true; _loop.bus = "SfxNear"; _loop.volume_db = -60; add_child(_loop)

func _put(k: Kit, to: Node3D) -> void:
	var i := MeshInstance3D.new(); i.mesh = k.mesh(_mat); i.layers = 2; to.add_child(i)

## Mounts what the player owns on a car.
func fit(car: Car) -> void:
	_car = car; if get_parent() != car.body: car.body.add_child(self)
	var r: Array = car.info.roof; _turret.position = Vector3(r[0], r[1], r[2]); has_rocket = Save.v.guns.has("rocket"); has_blades = Save.v.guns.has("blades"); _tube.visible = has_rocket; _turret.scale = Vector3.ONE * (1.25 if car.id == "apc" else 1.0 if car.id == "jeep" else .85)
	mag = Save.MAG[Save.gun("gun", "mag")]; reload_time = Save.RELOAD[Save.gun("gun", "reload")]; rocket_time = Save.R_RELOAD[Save.gun("rocket", "reload")]
	for n in _bar.get_children(): _bar.remove_child(n); n.free()
	_discs.clear(); _bar.visible = has_blades; var sharp := Save.gun("blades", "sharp"); var wide := Save.gun("blades", "wide"); crowd.blades = 1.0 + sharp * .35 if has_blades else 0.0; crowd.blade_w = .06 + wide * .11
	if not has_blades: return
	var p: Array = car.info.bumper; var w := car.hw + .06 + wide * .11; var n := 4 + int(wide >= 3) * 2; var rad := w / n * 1.12; var g := Color(.10, .10, .105); var s := Color(.24, .245, .25); var dk := Color(.20, .205, .21); var A := Kit.at; _bar.position = Vector3(0, float(p[0]), float(p[1]) + .10)
	var k := Kit.new().box(w * 2, .07, .09, g, A.call(0, -.05, 0)).box(w * 2, .02, .05, Color(.5, .38, .05), A.call(0, -.005, .03))
	for e: float in [-.45, .45]: k.box(.07, .07, .34, g, A.call(e, -.05, -.16))
	for i in n * 2 + 1: k.cyl(.002, .020, .20, s, A.call(lerpf(-w, w, float(i) / (n * 2)), -.05, .13, PI / 2), 6)
	_put(k, _bar); _bar.get_child(-1).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF # they would cut the headlights in half
	for i in n: # saw blades with teeth
		var d := Node3D.new(); d.position = Vector3(lerpf(-w + rad * .8, w - rad * .8, float(i) / (n - 1)), .05 + .012 * (i % 2), .18); _bar.add_child(d); _discs.append(d); var q := Kit.new().cyl(rad, rad, .012, dk, A.call(0, 0, 0), 28).cyl(rad * .97, rad * .97, .014, Color(.055, .056, .060), A.call(0, 0, 0), 28).cyl(rad * .40, rad * .40, .018, Color(.16, .05, .025), A.call(0, 0, 0), 20).cyl(.045, .045, .09, g, A.call(0, -.02, 0), 12)
		for t in 16: var a := t * TAU / 16; q.box(.030, .010, .050, s, Transform3D(Basis(Vector3.UP, a) * Basis(Vector3.UP, .5), Vector3(sin(a), 0, cos(a)) * (rad + .008)))
		for t in 5: var a := t * TAU / 5; q.box(.03, .014, .03, Color(.012, .012, .012), A.call(sin(a) * rad * .66, 0, cos(a) * rad * .55, 0, a))
		_put(q, d); d.get_child(0).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

func reset() -> void:
	ammo = mag; reload = 0; rocket = minf(rocket_time, 6); _aim = null; _yaw = 0
	for r in _rockets: r.node.queue_free()
	_rockets.clear(); _lines.clear()

func _good(a: Crowd.Agent) -> bool:
	return a and is_instance_valid(a) and a.zombie and not a.dead and a.state < Crowd.St.TURN and a.cut == Vector2.ZERO and absf(a.y - _car.y) < 2.5

func _clear(x: float, z: float, d: float) -> bool:
	return town.ray(_car.x, _car.z, (x - _car.x) / d, (z - _car.z) / d, d) >= d - .4

## Is somebody healthy standing in the line of fire?
func _spares(x: float, z: float, d: float) -> bool:
	var ux := (x - _car.x) / d; var uz := (z - _car.z) / d
	for h in crowd.agents:
		if h.zombie or h.dead: continue
		var dx := h.x - _car.x; var dz := h.z - _car.z; var f := dx * ux + dz * uz
		if f > 0 and f < d and absf(dx * uz - dz * ux) < .45: return false
	return true

func _pick() -> void:
	var list := []
	for a in crowd.agents:
		if not _good(a): continue
		var d := Vector2(a.x - _car.x, a.z - _car.z).length()
		if d < RANGE and d > .5: list.append([d - (9.0 if a.state == Crowd.St.ATTACK or a.brute else 3.0 if a.runner else 0.0) - (2.0 if a == _aim else 0.0), a, d])
	list.sort_custom(func(p: Array, q: Array) -> bool: return p[0] < q[0]); _aim = null
	for q: Array in list.slice(0, 7): var a: Crowd.Agent = q[1]; if _clear(a.x, a.z, q[2]) and _spares(a.x, a.z, q[2]): _aim = a; return

func _rocket_target(r: float) -> Vector3:
	var best := 2; var at := Vector3.INF
	for a in crowd.agents:
		if not _good(a): continue
		var d := Vector2(a.x - _car.x, a.z - _car.z).length()
		if d < r + 2.5 or d > 34 or _car.local(a.x, a.z).y < d * .3: continue # only forwards
		var n := 0; var ok := true
		for b in crowd.agents:
			if b.dead: continue
			var e := Vector2(b.x - a.x, b.z - a.z).length()
			if not b.zombie and e < r + 1: ok = false; break
			if b.zombie and e < r and _good(b): n += 4 if b.brute else 1
		if ok and n > best and _clear(a.x, a.z, d): best = n; at = Vector3(a.x, a.y + .6, a.z)
	return at

func tick(dt: float, live: bool) -> void:
	_kick = maxf(0, _kick - dt * 9); _fl -= dt; _flash.visible = _fl > 0; _blaze.visible = _fl > 0; _barrel.position.z = -_kick * .05; _cool -= dt; _think -= dt; _seek -= dt
	if reload > 0:
		reload -= dt
		if reload <= 0: ammo = mag; clip.emit(false)
	if live and _think <= 0: _think = .16; _pick()
	if not live or not _good(_aim): _aim = null
	var want := 0.0; var up := .02; var d := 0.0
	if _aim: var muzzle := _car.at(_turret.position.x, _turret.position.y + .35, _turret.position.z); d = Vector2(_aim.x - muzzle.x, _aim.z - muzzle.z).length(); want = U.angle_diff(atan2(_aim.x - muzzle.x, _aim.z - muzzle.z), _car.yaw); up = atan2(_aim.y + (1.15 if not _aim.crawl else .3) * _aim.scale - muzzle.y, maxf(1, d))
	else: want = sin(Time.get_ticks_msec() * .0004) * .5
	var da := U.angle_diff(want, _yaw); _yaw = wrapf(_yaw + clampf(da, -7.5 * dt, 7.5 * dt), -PI, PI); _elev = U.damp(_elev, up, 10, dt); _turret.rotation.y = _yaw; _pitch.rotation.x = -_elev
	if _aim and absf(da) < .10 and reload <= 0 and _cool <= 0 and ammo > 0: _fire(d)
	if has_rocket and live:
		rocket = maxf(0, rocket - dt)
		if rocket <= 0 and _seek <= 0:
			_seek = .4; var r: float = Save.R_BLAST[Save.gun("rocket", "blast")]; var to := _rocket_target(r)
			if to != Vector3.INF: _launch(to)
	_fly(dt); var turning := has_blades and live; _spin += dt * (26 if turning else 0)
	for i in _discs.size(): _discs[i].rotation.y = _spin * (1 if i % 2 else -1)
	if turning != _loop.playing: _loop.playing = turning
	_loop.volume_db = -19; var n := 0; var keep := []
	for q: Array in _lines:
		q[2] += dt * 190; if q[2] > q[3]: continue
		keep.append(q); var dir: Vector3 = q[1]; var c: Vector3 = q[0] + dir * float(q[2]); var len_ := minf(5, float(q[3]) - float(q[2]) + 1); _trace.set_instance_transform(n, Transform3D(Basis.looking_at(dir, Vector3.UP if absf(dir.y) < .95 else Vector3.RIGHT).scaled_local(Vector3(1, 1, len_)), c)); n += 1
	_lines = keep; _trace.visible_instance_count = n

func _fire(d: float) -> void:
	ammo -= 1; _cool = 1.0 / float(Save.RATE[Save.gun("gun", "rate")]); _kick = 1; _fl = .035; _blaze.rotation.z = randf() * TAU; _flash.light_energy = 5 + randf() * 3; var a := _aim; var m := _pitch.global_transform * Vector3(0, .04, 1.15); var spread := .012 * d; var hit := randf() < .95 - d * .012
	var t := Vector3(a.x, a.y + (1.1 if not a.crawl else .3) * a.scale, a.z) + Vector3(randf() - .5, randf() - .5, randf() - .5) * (spread if hit else 1.6); var dir := (t - m).normalized()
	if _lines.size() < 24: _lines.append([m, dir, 1.0, m.distance_to(t) if hit else 34.0])
	sound.here("mgun", .42, .94 + randf() * .12)
	if randf() < .4: fx.add(m, dir * 1.5 + Vector3(0, .5, 0), .5, .08, .4, .18)
	if hit:
		var p: float = Save.POWER[Save.gun("gun", "power")]
		if Conf.v.blood: for i in 3: fx.add(t, Vector3(dir.x * 2 + randf() - .5, 1 + randf(), dir.z * 2 + randf() - .5), .5, .05, .10, .8, 3, 11)
		crowd.shoot(a, p, dir.x, dir.z)
	else: fx.sparks(Vector3(t.x, town.ground(t.x, t.z, a.y) + .05, t.z), 2, 0, 0)
	if ammo <= 0: reload = reload_time; clip.emit(true)

func _launch(to: Vector3) -> void:
	rocket = rocket_time; var r := Rocket.new(); r.from = _tube.global_transform * Vector3(0, 0, .6); r.to = to; r.len_ = r.from.distance_to(to); var n := MeshInstance3D.new(); n.mesh = _shell; n.layers = 2; crowd.add_child(n); r.node = n; _rockets.append(r); sound.here("rocket", .8); fx.light(r.from, 14)
	for i in 8: fx.add(_tube.global_transform * Vector3(0, 0, -.7), -(to - r.from).normalized() * (2 + randf() * 3) + Vector3(randf() - .5, randf() - .3, randf() - .5), 1.1, .2, 1.4, .4)

func _fly(dt: float) -> void:
	for r: Rocket in _rockets.duplicate():
		r.t += dt * lerpf(18, 46, minf(1, r.t / 14)); var k := minf(1, r.t / r.len_); var p := r.from.lerp(r.to, k); var dir := (r.to - r.from).normalized(); r.node.global_transform = Transform3D(Basis.looking_at(-dir, Vector3.UP), p)
		fx.fire(p - dir * .4, 0, 0, .22, .05); fx.add(p - dir * .5, Vector3(randf() - .5, .3, randf() - .5), 1.3, .12, .8, .3)
		if k >= 1: r.node.queue_free(); _rockets.erase(r); boom.emit(p.x, r.to.y - .6, p.z, float(Save.R_BLAST[Save.gun("rocket", "blast")]))
