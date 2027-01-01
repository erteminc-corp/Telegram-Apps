class_name Acts
extends Node3D
## Scenes with people in them: soldiers holding a street, the helicopter, the one who follows you;
## and the small shocks in between: somebody falls off a roof, a shop window bursts, a car goes wild.

const GUARD := 16 ## infected that come at the soldiers

var ev: Events
var squad: Array[Crowd.Agent] = []
var attackers: Array[Crowd.Agent] = []
var stalker: Crowd.Agent
var copter := Node3D.new()
var scare := 16.0 ## seconds to the next shock
var _gear: MultiMesh; var _bags := MeshInstance3D.new(); var _cool := {}; var _muzzle: Array[OmniLight3D] = []; var _m := 0
var _rotor: MeshInstance3D; var _tail: MeshInstance3D; var _beam := SpotLight3D.new(); var _blink := OmniLight3D.new(); var _hum := AudioStreamPlayer3D.new(); var _at: Array = []; var _spot := Vector3.ZERO; var _fire := 0.0; var _gone := 0.0
var _wild: Props.Wreck; var _lamps: Array[SpotLight3D] = []; var _t := 0.0; var _mask: MeshInstance3D; var _coat: MeshInstance3D; var _trail: Array = []; var _line: MultiMesh

func setup(e: Events) -> void:
	ev = e; var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.roughness = .7; var A := Kit.at; var ol := Color(.10, .115, .06); var bk := Color(.025, .025, .028); var k := Kit.new()
	# what a soldier wears and carries, in the space of the person: helmet, vest, pack, rifle
	k.cyl(.075, .135, .075, ol, A.call(0, 1.755, .035), 16).cyl(.135, .142, .07, ol, A.call(0, 1.69, .03), 16).box(.02, .1, .02, bk, A.call(.11, 1.62, .06)).box(.02, .1, .02, bk, A.call(-.11, 1.62, .06)).box(.36, .40, .27, ol * .8, A.call(0, 1.27, -.02)).box(.27, .34, .13, Color(.08, .09, .05), A.call(0, 1.28, -.21, .08)).box(.30, .10, .10, Color(.06, .07, .04), A.call(0, 1.49, -.20)).cyl(.055, .055, .34, Color(.10, .105, .07), A.call(0, 1.10, -.21, 0, 0, PI / 2), 12)
	for q: float in [-.11, 0.0, .11]: k.box(.085, .13, .05, ol * .7, A.call(q, 1.16, .13))
	k.box(.045, .075, .40, bk, A.call(-.10, 1.40, .40)).cyl(.012, .012, .34, bk, A.call(-.10, 1.41, .74, PI / 2), 8).box(.035, .16, .05, bk, A.call(-.10, 1.30, .42, -.25)).box(.035, .10, .22, bk, A.call(-.10, 1.38, .12)).box(.03, .05, .10, bk, A.call(-.10, 1.47, .38))
	_gear = MultiMesh.new(); _gear.transform_format = MultiMesh.TRANSFORM_3D; _gear.mesh = k.mesh(m); _gear.instance_count = 12; _gear.visible_instance_count = 0; var i := MultiMeshInstance3D.new(); i.multimesh = _gear; i.layers = 2; i.custom_aabb = AABB(Vector3(-1e5, -10, -1e5), Vector3(2e5, 60, 2e5)); add_child(i)
	var s := Kit.new(); var r := U.Rng.new(5) # a low wall of sandbags, bent round the squad
	var bag := PackedVector2Array(); for q in 12: bag.append(Vector2(cos(q * TAU / 12) * .10, sin(q * TAU / 12) * .025 - .01 * cos(q * TAU / 6)))
	for l in 4:
		for q in 15 - l % 2: var a := (q + (l % 2) * .5 - 7) * .155; var c := Color(.20, .17, .115) * (.75 + r.next() * .4); c.a = 1; var o := s.p.size(); s.extrude(bag, .56, .09, c).shift(o, Transform3D(Basis(Vector3.UP, a + (r.next() - .5) * .16) * Basis(Vector3.BACK, (r.next() - .5) * .08), Vector3(sin(a) * 3.4, .095 + l * .165, cos(a) * 3.4 - 1.2)))
	s.box(.5, .32, .3, ol, A.call(-1.2, .16, -.4)).box(.5, .32, .3, ol, A.call(-1.1, .48, -.42, 0, .2)).box(.5, .32, .3, ol, A.call(1.5, .16, -.8, 0, .7)); _bags.mesh = s.mesh(m); _bags.layers = 2; _bags.visible = false; add_child(_bags)
	for q in 3: var l := OmniLight3D.new(); l.light_color = Color(1, .75, .4); l.omni_range = 9; l.light_energy = 0; l.light_volumetric_fog_energy = 2; add_child(l); _muzzle.append(l)
	_copter(m); var hm: StandardMaterial3D = m.duplicate(); hm.cull_mode = BaseMaterial3D.CULL_DISABLED; hm.roughness = .35; var iron := Color(.13, .13, .135); var rub := Color(.016, .016, .018)
	# the one who follows: an iron muzzle riveted round the jaw, a hood and a long rubber coat with the number 9 of the sample
	var h := Kit.new().cyl(.112, .104, .085, iron, A.call(0, 1.592, .060), 22, false).box(.115, .10, .05, iron, A.call(0, 1.59, .170)).box(.022, .15, .02, iron, A.call(0, 1.68, .162)).cyl(.110, .112, .024, Color(.08, .08, .08), A.call(0, 1.745, .050), 22, false)
	for q in 4: h.box(.010, .08, .012, bk, A.call(-.036 + q * .024, 1.59, .198))
	for q: float in [-1.0, 1.0]: h.cyl(.016, .016, .03, Color(.2, .2, .2), A.call(q * .112, 1.60, .06, 0, 0, PI / 2), 8)
	var o := h.p.size(); h.cyl(.06, .135, .13, rub, A.call(0, 1.79, .025), 22, false).cyl(.135, .16, .26, rub, A.call(0, 1.60, .025), 22, false)
	for q in range(o, h.p.size()): if h.p[q].z > .06 and h.p[q].y < 1.80: h.p[q].z = .05; h.p[q].x *= 1.05
	_mask = MeshInstance3D.new(); _mask.mesh = h.mesh(hm); _mask.layers = 2; _mask.visible = false; add_child(_mask)
	var g := Kit.new().cyl(.19, .235, .30, rub, A.call(0, 1.30, -.01), 24, false).cyl(.10, .19, .10, rub, A.call(0, 1.49, -.01), 24, false).cyl(.232, .39, .95, rub, A.call(0, .69, -.02), 24, false).cyl(.24, .24, .06, Color(.09, .055, .03), A.call(0, 1.155, -.01), 24, false).box(.07, .07, .02, iron, A.call(0, 1.155, .235)); var pale := Color(.35, .34, .28)
	for q: Array in [[0, 1.42, .07, .012], [0, 1.37, .07, .012], [0, 1.30, .07, .012], [-.03, 1.395, .012, .06], [.03, 1.36, .012, .13]]: g.box(q[2], q[3], .004, pale, A.call(q[0], q[1], -.232))
	_coat = MeshInstance3D.new(); _coat.mesh = g.mesh(hm); _coat.layers = 2; _coat.visible = false; add_child(_coat)
	for q: float in [-1.0, 1.0]: var l := SpotLight3D.new(); l.spot_range = 30; l.spot_angle = 26; l.light_color = Color(1, .92, .8); l.light_energy = 0; l.light_volumetric_fog_energy = .4; l.visible = false; add_child(l); _lamps.append(l)
	var tr := StandardMaterial3D.new(); tr.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED; tr.albedo_color = Color(5, 3.2, 1.2); tr.disable_fog = true; var bx := BoxMesh.new(); bx.size = Vector3(.025, .025, 1); bx.material = tr; _line = MultiMesh.new(); _line.transform_format = MultiMesh.TRANSFORM_3D; _line.mesh = bx; _line.instance_count = 24; _line.visible_instance_count = 0; var ti := MultiMeshInstance3D.new(); ti.multimesh = _line; ti.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; ti.custom_aabb = i.custom_aabb; add_child(ti)

func _copter(m: Material) -> void:
	var c := Color(.09, .10, .075); var g := Color(.02, .025, .03); var bk := Color(.03, .03, .03); var A := Kit.at
	var side := PackedVector2Array([Vector2(3.1, .1), Vector2(3.0, .7), Vector2(2.2, 1.45), Vector2(1.2, 1.75), Vector2(-1.6, 1.75), Vector2(-2.4, 1.2), Vector2(-2.4, .2), Vector2(-1.4, -.25), Vector2(2.4, -.25)])
	var k := Kit.new().extrude(side, 1.9, .28, c).box(1.7, .62, .9, g, A.call(0, 1.02, 2.15, -.5)).box(1.96, .55, .9, g, A.call(0, .95, 1.0)).box(1.1, .5, 1.9, c, A.call(0, 1.95, -.4)).cyl(.09, .09, .6, bk, A.call(0, 2.3, -.2)).cyl(.16, .34, 5.2, c, A.call(0, 1.15, -4.8, -PI / 2 + .04), 14).box(.12, 1.7, .8, c, A.call(0, 1.95, -7.3, -.35)).box(2.0, .08, .5, c, A.call(0, 1.3, -6.7))
	for e: float in [-1.0, 1.0]: k.cyl(.05, .05, 3.6, bk, A.call(e * 1.15, -.95, .3, PI / 2), 8); for z: float in [-.7, 1.3]: k.cyl(.035, .035, .85, bk, A.call(e * .98, -.6, z, 0, 0, e * .4), 6)
	k.box(.9, .06, .3, c, A.call(1.2, .35, 0)).box(.16, .16, 1.3, bk, A.call(1.55, .25, .2)); var b := MeshInstance3D.new(); b.mesh = k.mesh(m); b.layers = 2; copter.add_child(b); var sm := StandardMaterial3D.new(); sm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; sm.albedo_color = Color(.02, .02, .02, .35); sm.cull_mode = BaseMaterial3D.CULL_DISABLED
	_rotor = MeshInstance3D.new(); _rotor.mesh = Kit.new().box(.28, .02, 11.4, Color.WHITE, A.call(0, 0, 0)).box(11.4, .02, .28, Color.WHITE, A.call(0, 0, 0)).cyl(5.7, 5.7, .005, Color.WHITE, A.call(0, 0, 0), 28).mesh(sm); _rotor.position = Vector3(0, 2.62, -.2); copter.add_child(_rotor); _tail = MeshInstance3D.new(); _tail.mesh = Kit.new().box(.02, 1.9, .14, Color.WHITE, A.call(0, 0, 0)).mesh(sm); _tail.position = Vector3(.16, 2.2, -7.4); copter.add_child(_tail)
	for q: GeometryInstance3D in [_rotor, _tail, b]: q.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_beam.spot_range = 46; _beam.spot_angle = 11; _beam.light_energy = 45; _beam.light_color = Color(.85, .93, 1); _beam.light_volumetric_fog_energy = .9; _beam.shadow_enabled = true; _beam.spot_attenuation = .7; add_child(_beam); _beam.visible = false; _blink.light_color = Color(1, .06, .03); _blink.omni_range = 7; _blink.position = Vector3(0, -.6, -1); copter.add_child(_blink)
	for q: Array in [[Color(.05, 1, .2), 1.3], [Color(1, .05, .03), -1.3]]: var l := OmniLight3D.new(); l.light_color = q[0]; l.omni_range = 3.5; l.light_energy = 1.6; l.position = Vector3(q[1], .5, 1.2); copter.add_child(l)
	var up := OmniLight3D.new(); up.light_color = Color(.6, .72, 1); up.omni_range = 11; up.light_energy = 1.3; up.light_volumetric_fog_energy = .2; up.position = Vector3(0, -4.5, 2); copter.add_child(up)
	_hum.stream = load("res://audio/heli.ogg"); _hum.stream.loop = true; _hum.bus = "SfxNear"; _hum.unit_size = 16; _hum.max_distance = 170; copter.add_child(_hum); copter.visible = false; add_child(copter)

func reset() -> void:
	squad.clear(); attackers.clear(); stalker = null; copter.visible = false; _beam.visible = false; _hum.stop(); _bags.visible = false; _gear.visible_instance_count = 0; _mask.visible = false; _coat.visible = false; _wild = null; scare = 14; _trail.clear(); _line.visible_instance_count = 0
	for l in _lamps: l.visible = false

func _alive(a: Crowd.Agent) -> bool: return a != null and a in ev.crowd.agents and not a.dead and a.state < Crowd.St.TURN

# --- soldiers

func army(s: Vector2) -> void:
	squad.clear(); attackers.clear(); _cool.clear(); var c := ev.crowd; var out := atan2(ev.car.x - s.x, ev.car.z - s.y); var to := out + (PI / 2 if randf() < .5 else -PI / 2) if ev.town.ray(s.x, s.y, sin(out + PI / 2), cos(out + PI / 2), 20) > 15 else out + PI
	_bags.position = Vector3(s.x, ev.town.ground(s.x, s.y), s.y); _bags.rotation.y = to; _bags.visible = true; var b := Basis(Vector3.UP, to)
	for i in 5: var p := b * Vector3((i - 2) * .95, 0, .9 - absf(i - 2) * .35); var a := c.survivor(s.x + p.x, s.y + p.z, 0); a.arms = true; a.aim = to + (i - 2) * .2; a.yaw = a.aim; a.scale = 1.0; c._paint(a); squad.append(a)
	_reinforce(s, to, 9)

func _reinforce(s: Vector2, to: float, n: int) -> void:
	for i in n:
		var a := to + (randf() - .5) * 1.3; var d := 16 + randf() * 12; var q := ev.town.collide(s + Vector2(sin(a), cos(a)) * minf(d, ev.town.ray(s.x, s.y, sin(a), cos(a), d) - .8), .4)
		if Vector2(q.x - s.x, q.y - s.y).length() < 7: continue
		var z := ev.crowd._make(q.x, q.y, true); z.crawl = false; z.runner = randf() < .25; z.lure = true; z.state = Crowd.St.CHASE; attackers.append(z)

## Returns the soldiers still standing.
func hold(dt: float) -> int:
	var c := ev.crowd; attackers = attackers.filter(func(a: Crowd.Agent) -> bool: return _alive(a)); var up := squad.filter(func(a: Crowd.Agent) -> bool: return _alive(a) and a.state == Crowd.St.WAIT); var s := Vector2(_bags.position.x, _bags.position.z)
	if attackers.size() < 5 and ev.count < GUARD - 3: _reinforce(s, _bags.rotation.y, 4)
	for z in attackers: # they want the soldiers, unless the car is closer
		if (not z.foe or z.foe.state >= Crowd.St.TURN) and not up.is_empty(): z.foe = up[randi() % up.size()]
	for a: Crowd.Agent in up:
		var best: Crowd.Agent = null; var far := 27.0
		for z in attackers: var d := Vector2(z.x - a.x, z.z - a.z).length() * (1 + fposmod(z.seed01 * 7 + a.seed01, 1) * .5); if d < far: far = d; best = z
		if not best: continue
		a.aim = atan2(best.x - a.x, best.z - a.z); _cool[a] = float(_cool.get(a, randf())) - dt
		if _cool[a] < 0 and absf(U.angle_diff(a.aim, a.yaw)) < .2:
			_cool[a] = .13 if randf() < .7 else .7 + randf() * 1.3; a.kick = 1.0; _shot(Vector3(a.x + sin(a.yaw) * .9 - cos(a.yaw) * .1, a.y + 1.41, a.z + cos(a.yaw) * .9 + sin(a.yaw) * .1), best, 24, randf() < .55); ev.sound.play("rifle", a.x, a.z, 1.5, {max = 95, gap = .04, rate = .94 + randf() * .12})
	return up.size()

func _shot(m: Vector3, z: Crowd.Agent, dmg: float, hits: bool) -> void:
	var l := _muzzle[_m % 3]; _m += 1; l.position = m; l.light_energy = 6; var t := Vector3(z.x, z.y + 1.1, z.z) + Vector3(randf() - .5, randf() - .5, randf() - .5) * (.3 if hits else 1.6); var dir := (t - m).normalized(); _trail.append([m, dir, 0.0, m.distance_to(t) if hits else 30.0]); ev.fx.sparks(m, 1, dir.x * 6, dir.z * 6)
	if not hits: return
	if Conf.v.blood: for i in 2: ev.fx.add(t, Vector3(dir.x * 2 + randf() - .5, 1 + randf(), dir.z * 2 + randf() - .5), .5, .05, .10, .8, 3, 11)
	ev.helping = true; ev.crowd.shoot(z, dmg, dir.x, dir.z); ev.helping = false

# --- helicopter

func fly_in() -> void:
	var c := ev.car; copter.visible = true; _gone = 0; copter.position = Vector3(c.x + sin(c.yaw + .15) * 120, 30, c.z + cos(c.yaw + .15) * 120); _spot = Vector3(c.x, 0, c.z); _hum.play()

func hover(dt: float, leave: bool) -> void:
	if not copter.visible: return
	var c := ev.car; var f := Vector3(sin(c.yaw), 0, cos(c.yaw)); var want := Vector3(c.x, 18 + c.y, c.z) + f * 30 + Vector3(cos(_t * .35), 0, sin(_t * .35)) * 9
	if leave: _gone += dt; want = copter.position + Vector3(sin(copter.rotation.y), .5, cos(copter.rotation.y)) * 60
	var d := want - copter.position; copter.position += d * (1 - exp(-(.45 if d.length() > 20 else .8) * dt)); var fy := Vector3(d.x, 0, d.z); if fy.length() > 2: copter.rotation.y = lerp_angle(copter.rotation.y, atan2(d.x, d.z), 1 - exp(-1.2 * dt))
	copter.rotation.x = U.damp(copter.rotation.x, clampf(fy.length() * .012, 0, .28), 1.5, dt); copter.rotation.z = sin(_t * .9) * .05; _rotor.rotation.y += dt * 27; _tail.rotation.x += dt * 41; _blink.light_energy = 5.0 if fposmod(_t, 1.1) < .09 else 0.0
	if _gone > 7: copter.visible = false; _beam.visible = false; _hum.stop(); return
	var best: Crowd.Agent = null; var far := 34.0
	for a in ev.crowd.agents: if a.zombie and _alive(a) and not a.stalk: var q := Vector2(a.x - c.x - f.x * 13, a.z - c.z - f.z * 13).length() + fposmod(a.seed01 * 9, 1) * 5; if q < far: far = q; best = a
	var aim := Vector3(best.x, best.y, best.z) if best else Vector3(c.x, c.y, c.z) + f * 15 + Vector3(sin(_t * .8) * 5, 0, cos(_t * .6) * 5); _spot = _spot.lerp(aim, 1 - exp(-3.2 * dt)); var from := copter.position + Vector3(0, -.7, 0) + Vector3(sin(copter.rotation.y), 0, cos(copter.rotation.y)) * 2.0
	_beam.visible = not leave; _beam.look_at_from_position(from, _spot, Vector3.RIGHT if absf((_spot - from).normalized().y) > .95 else Vector3.UP); _fire -= dt
	if best and not leave and _fire < 0 and _spot.distance_to(aim) < 2.0 and ev.town.ray(from.x, from.z, (aim.x - from.x) / maxf(.1, Vector2(aim.x - from.x, aim.z - from.z).length()), (aim.z - from.z) / maxf(.1, Vector2(aim.x - from.x, aim.z - from.z).length()), 6) > -1: _fire = .085 if randf() < .86 else .9; _shot(from + Vector3(.5, 0, 0), best, 30, randf() < .5); ev.sound.play("rifle", from.x, from.z, 1.3, {max = 95, gap = .05, rate = .74})

# --- the one who follows

func hunt(s: Vector2) -> void:
	stalker = ev.crowd.giant(s.x, s.y, 1); stalker.stalk = true; stalker.lure = true; stalker.hp = 2300; stalker.scale = 1.34; ev.crowd._paint(stalker); _gone = 0; ev.sound.here("sting", .9); ev.sound.play("roar", s.x, s.y, 3.2, {max = 130, gap = 0.0})

## 0 while it is after you, 1 killed, 2 shaken off
func chased(dt: float) -> int:
	if not _alive(stalker): return 1
	var d := Vector2(stalker.x - ev.car.x, stalker.z - ev.car.z).length(); _gone = _gone + dt if d > 62 else maxf(0, _gone - dt)
	if fmod(_t, 8.0) < dt: ev.sound.play("roar", stalker.x, stalker.z, 2.4, {max = 90})
	if _gone > 5: ev.crowd.remove(stalker); return 2
	if d > 38 and _gone > 1.5 and randf() < dt * .22: # it knows a short cut
		var s := ev.crowd._spot(ev.car.x, ev.car.z, sin(ev.car.yaw), cos(ev.car.yaw), 30, 46); if s != Vector2.INF: stalker.x = s.x; stalker.z = s.y; stalker.nav = 0; stalker.y = ev.town.ground(s.x, s.y); _gone = 0; ev.sound.here("sting", .7)
	return 0

# --- shocks

## A wall of a house ahead: x, z of a point before it and its normal, or null.
func _wall(near: float, far: float) -> Variant:
	var c := ev.car; var f := Vector2(sin(c.yaw), cos(c.yaw)); var t := ev.town
	for k in 8:
		var d := lerpf(near, far, randf()); if t.ray(c.x, c.z, f.x, f.y, d + 1) < d: continue
		var p := Vector2(c.x, c.z) + f * d; var s := 1.0 if randf() < .5 else -1.0; var u := Vector2(f.y, -f.x) * s; var w := t.ray(p.x, p.y, u.x, u.y, 12)
		if w < 11.5 and w > 2 and t.plan(t.col_of(p.x + u.x * (w + 1), t.row_of(p.y + u.y * (w + 1))), t.row_of(p.y + u.y * (w + 1))).kind == Town.BUILT: return [p + u * (w - .6), -u]
	return null

func shock(what := "") -> bool:
	if what == "": what = ["fall", "fall", "drop", "window", "window", "wild", "chase"][randi() % 7]
	var c := ev.crowd; var s := ev.sound
	_at = []
	match what:
		"fall", "drop": # someone jumps, or one of them walks off the edge
			var w: Variant = _wall(17, 34); if w == null: return false
			_at = w; var dead := what == "drop"; var p: Vector2 = w[0] + w[1] * (.5 + randf() * .5); var a := c._make(p.x, p.y, dead); a.crawl = false; a.y = 11 + randf() * 5; a.falls = true; a.blood = .8 if dead else .1; c._paint(a); c._throw(a, w[1].x * (1.2 + randf()), 1.0, w[1].y * (1.2 + randf()), 3.5); a.rises = dead and randf() < .6
			if dead: s.play("zombieAttack", p.x, p.y, 1.6, {max = 80})
			else: s.play("manScream" if a.male else "womanScream", p.x, p.y, 2.4, {max = 90, gap = 0.0})
		"window":
			var w: Variant = _wall(9, 20); if w == null: return false
			_at = w; var p: Vector2 = w[0]; s.play("glass", p.x, p.y, 2.2, {max = 70, gap = 0.0}); s.here("sting", .55)
			for i in 26: ev.fx.add(Vector3(p.x, .8 + randf() * 1.6, p.y), Vector3(w[1].x * (2 + randf() * 4) + randf() - .5, randf() * 3, w[1].y * (2 + randf() * 4) + randf() - .5), .9, .04, .03, .8, 2, 12)
			for i in 3: var q := ev.town.collide(p + Vector2(w[1].y, -w[1].x) * (i - 1) * .8 + w[1] * .3, .4); var a := c._make(q.x, q.y, true); a.lure = true; a.crawl = false; a.runner = i < 2; a.state = Crowd.St.CHASE; a.spd = 4; a.yaw = atan2(w[1].x, w[1].y)
		"wild":
			if _wild: return false
			var car := ev.car; var f := Vector2(sin(car.yaw), cos(car.yaw)); var d := 52.0
			if ev.town.ray(car.x, car.z, f.x, f.y, d + 4) < d: return false
			var side := Vector2(f.y, -f.x) * (2.4 if randf() < .5 else -2.4); var p := Vector2(car.x, car.z) + f * d + side; p = ev.town.collide(p, 1.0)
			if not ev.town.open(p.x, p.y) or ev.props.wrecks.is_empty(): return false
			_wild = Props.Wreck.new(); _wild.x = p.x; _wild.z = p.y; _wild.yaw = car.yaw + PI + (randf() - .5) * .10; _wild.col = Props.PAINT[randi() % Props.PAINT.size()]; _wild.block = ev.props.wrecks[0].block; _wild.drive = 9; _wild.turn = (randf() - .5) * .10; ev.props.wrecks.append(_wild); s.play("skid", p.x, p.y, 2.0, {max = 90}); s.play("horn", p.x, p.y, 1.6, {max = 90})
		"chase": # a handful of people run for their lives, with the dead behind them
			var q := ev._ahead(26, 44); if q == Vector2.INF: return false
			for i in 3: var a := c._make(q.x + randf() * 2, q.y + randf() * 2, false); a.state = Crowd.St.FLEE; a.spd = 4
			for i in 5: var e := ev.town.collide(q + Vector2(sin(ev.car.yaw), cos(ev.car.yaw)) * (6 + randf() * 4) + Vector2(randf() - .5, randf() - .5) * 4, .4); var a := c._make(e.x, e.y, true); a.runner = true; a.crawl = false; a.state = Crowd.St.CHASE; a.spd = 4
	return true

func _runaway(dt: float) -> void:
	for l in _lamps: l.visible = _wild != null
	if not _wild: return
	var w := _wild; var f := Vector2(sin(w.yaw), cos(w.yaw))
	for i in 2: var l := _lamps[i]; l.position = Vector3(w.x + f.x * 2.35 + f.y * (i * 1.3 - .65), .75 + ev.town.ground(w.x, w.z), w.z + f.y * 2.35 - f.x * (i * 1.3 - .65)); l.rotation = Vector3(-.05, w.yaw + PI, 0); l.light_energy = 40
	for a in ev.crowd.agents:
		var dx := a.x - w.x; var dz := a.z - w.z
		if a.state < Crowd.St.TURN and not a.brute and dx * dx + dz * dz < 5 and w.drive > 0: ev.crowd._throw(a, w.vx * .9 + randf() - .5, 4 + randf() * 2, w.vz * .9 + randf() - .5, 8); ev.sound.play("flesh", a.x, a.z, 1.0); if Conf.v.blood: ev.fx.splat(Vector3(a.x, a.y + .9, a.z), w.vx * .7, w.vz * .7, 10)
	if w.drive > 0 and w not in ev.props.wrecks: _wild = null; return
	if w.drive <= 0:
		_wild = null
		if w.smash > 6: var p := Vector3(w.x + f.x * 1.6, .6, w.z + f.y * 1.6); ev.sound.play("crash", w.x, w.z, 2.0, {max = 90}); ev.sound.play("glass", w.x, w.z, 1.2); ev.fx.sparks(p, 40, 0, 0); w.alarm = 14; ev.sound.later(1.4 + randf() * 2, func() -> void: if w in ev.props.wrecks: ev.fires.append([p, 24.0]); ev.boom.emit(p, 5.0); w.alarm = 0)

## Where things made to fit the upright body go when they hang on one bone.
func _on(a: Crowd.Agent, bone: int) -> Transform3D:
	return a.skel.global_transform * a.skel.get_bone_global_pose(bone) * Transform3D(Basis(), -ev.crowd._defs[a.body].joints[bone])

func tick(dt: float, live: bool) -> void:
	_t += dt
	for a in squad: a.kick = maxf(0, a.kick - dt * 12)
	for l in _muzzle: l.light_energy = maxf(0, l.light_energy - dt * 90)
	var n := 0; var keep := []
	for q: Array in _trail:
		q[2] += dt * 170; if q[2] > q[3] or n >= 24: continue
		keep.append(q); var dir: Vector3 = q[1]; _line.set_instance_transform(n, Transform3D(Basis.looking_at(dir, Vector3.UP if absf(dir.y) < .95 else Vector3.RIGHT).scaled_local(Vector3(1, 1, 3)), q[0] + dir * float(q[2]))); n += 1
	_trail = keep; _line.visible_instance_count = n
	hover(dt, ev.kind != "heli"); _runaway(dt)
	if _bags.visible and ev.kind != "army" and Vector2(_bags.position.x - ev.car.x, _bags.position.z - ev.car.z).length() > 110: _bags.visible = false; squad.clear()
	if not live: return
	scare -= dt
	if scare < 0: scare = 13 + randf() * 17 if shock() else 1.5

## What people of these scenes wear; called when everybody stands where they will be drawn.
func dress() -> void:
	var n := 0
	for a in squad:
		if n >= 12 or not a.shown or a not in ev.crowd.agents or a.state != Crowd.St.WAIT: continue
		_gear.set_instance_transform(n, Transform3D(Basis(Vector3.UP, a.yaw).scaled(Vector3.ONE * a.scale), Vector3(a.x, a.y - .02, a.z) - Vector3(sin(a.yaw), 0, cos(a.yaw)) * a.kick * .03)); n += 1
	_gear.visible_instance_count = n; _mask.visible = _alive(stalker) and stalker.shown
	_coat.visible = _mask.visible
	if _mask.visible: _mask.global_transform = _on(stalker, Crowd.HEA); _coat.global_transform = _on(stalker, Crowd.SPI)
