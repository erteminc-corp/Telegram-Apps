class_name Events
extends Node3D
## Things that happen on the way: hordes, supply drops, people to pick up, giants, blackouts, thick fog, explosions.

signal begun(kind: String)
signal ended(kind: String, ok: bool, pay: int)

const TIME := {horde = 45.0, drop = 65.0, rescue = 75.0, giant = 90.0, dark = 26.0, mist = 32.0, burst = 2.2, army = 75.0, heli = 34.0, stalker = 100.0}
const PAY := {horde = 60, drop = 90, rescue = 80, giant = 0, dark = 30, mist = 30, burst = 0, army = 110, heli = 0, stalker = 70}
const HORDE := 10

var crowd: Crowd; var props: Props; var fx: Fx; var sound: Sound; var video: Video; var town: Town; var car: Car
var kind := ""
var left := 0.0 ## seconds
var count := 0
var goal := Vector3.INF
var fires: Array = [] ## [place, seconds]
var acts := Acts.new(); var helping := false ## the shot came from somebody else
var _next := 28.0; var _bag: Array = []; var _who: Crowd.Agent; var _hold := 0.0; var _fall := 0.0; var _t := 0.0; var _wreck: Props.Wreck
var _crate := Node3D.new(); var _chute := MeshInstance3D.new(); var _lamp := OmniLight3D.new(); var _burn := AudioStreamPlayer3D.new()

func setup() -> void:
	var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.roughness = .75; m.cull_mode = BaseMaterial3D.CULL_DISABLED; var A := Kit.at; var w := Color(.36, .27, .16); var k := Kit.new().box(1.1, .8, .8, w, A.call(0, .45, 0)); var d := Color(.22, .16, .10); var g := Color(.10, .17, .11)
	for y: float in [.1, .45, .8]: k.box(1.14, .08, .84, d, A.call(0, y, 0))
	for e: float in [-.5, .5]: k.box(.09, .84, .85, d, A.call(e, .45, 0))
	k.box(.12, .86, .86, g, A.call(-.2, .46, 0)).box(.12, .86, .86, g, A.call(.2, .46, 0)); var i := MeshInstance3D.new(); i.mesh = k.mesh(m); i.layers = 2; _crate.add_child(i)
	var c := Kit.new(); const N := 24; const R := 6
	for r in R + 1:
		var a := r * PI * .46 / R
		for q in N: var b := q * TAU / N; var s := 1 + .05 * cos(b * 12) * sin(a); c.p.append(Vector3(sin(a) * cos(b) * 2.7 * s, cos(a) * 2.0 + 3.2, sin(a) * sin(b) * 2.7 * s)); c.n.append(Vector3(sin(a) * cos(b), cos(a), sin(a) * sin(b))); c.c.append(Color(.42, .44, .38) if q % 4 < 2 else Color(.45, .10, .06)); c.u.append(Vector2.ZERO)
	for r in R: for q in N: var a := r * N + q; var b := r * N + (q + 1) % N; c.x.append_array([a, b, a + N, b, b + N, a + N])
	for q in 8: var b := q * TAU / 8; var to := Vector3(cos(b) * 2.6, 3.4, sin(b) * 2.6); var from := Vector3(cos(b) * .4, .85, sin(b) * .3); c.cyl(.012, .012, from.distance_to(to), Color(.6, .6, .55), Transform3D(Basis(Quaternion(Vector3.UP, (to - from).normalized())), (from + to) / 2), 4)
	_chute.mesh = c.mesh(m); _chute.layers = 2; _crate.add_child(_chute); _crate.visible = false; add_child(_crate); _lamp.light_color = Color(1, .12, .07); _lamp.omni_range = 13; _lamp.visible = false; _lamp.light_volumetric_fog_energy = 4; add_child(_lamp)
	_burn.stream = load("res://audio/fire.ogg"); _burn.stream.loop = true; _burn.bus = "AmbNear"; _burn.unit_size = 7; _burn.max_distance = 60; add_child(_burn)
	acts.setup(self); add_child(acts)

func reset() -> void:
	acts.reset()
	kind = ""; _next = 28; fires.clear(); goal = Vector3.INF; _who = null; _wreck = null; _crate.visible = false; _lamp.visible = false; video.thick = 0; props.dark = 0; _bag.clear()

## What the gauges show: name, place (or INF), share of the time left, progress.
func state() -> Dictionary:
	return {} if kind in ["", "burst"] else {kind = kind, goal = goal, left = left / float(TIME[kind]), count = count}

## How much of a hunt it is right now, for the music.
func chase() -> float:
	if kind == "stalker": return 1.0
	if kind not in ["horde", "giant"] or goal == Vector3.INF: return 0.0
	return 1 - smoothstep(26, 60, Vector2(goal.x - car.x, goal.z - car.z).length())

func _ahead(near: float, far: float) -> Vector2:
	for k in 6:
		var s := crowd._spot(car.x, car.z, sin(car.yaw), cos(car.yaw), near, far)
		if s != Vector2.INF: return s
	return Vector2.INF

func begin(what := "") -> void:
	if what == "":
		if _bag.is_empty(): _bag = ["horde", "drop", "rescue", "giant", "dark", "mist", "burst", "army", "army", "heli", "stalker", "horde", "drop", "rescue", "burst", "army"]; _bag.shuffle()
		what = _bag.pop_back()
	left = TIME[what]; count = 0; _hold = 0; goal = Vector3.INF; var s := Vector2.INF
	match what:
		"horde":
			s = _ahead(38, 58); if s == Vector2.INF: _next = 3; return
			for k in 15: var q := town.collide(s + Vector2(randf() - .5, randf() - .5) * 9, .4); if town.open(q.x, q.y): var a := crowd._make(q.x, q.y, true); a.lure = true; a.crawl = false; a.runner = k % 4 == 0
			sound.play("giant", s.x, s.y, 2.4, {max = 90, rate = 1.5})
		"drop":
			s = _ahead(60, 95); if s == Vector2.INF: _next = 3; return
			_fall = 42; _crate.visible = true; _chute.visible = true; _chute.scale = Vector3.ONE; sound.here("radio", .8); sound._far_t = 0
		"rescue":
			s = _ahead(55, 90); if s == Vector2.INF: _next = 3; return
			_who = crowd.survivor(s.x, s.y); sound.here("radio", .8)
			for k in 4: var q := town.collide(s + Vector2(cos(k * 1.7), sin(k * 1.7)) * (11 + k), .4); if town.open(q.x, q.y): crowd._make(q.x, q.y, true)
		"giant":
			s = _ahead(38, 55); if s == Vector2.INF: _next = 3; return
			_who = crowd.giant(s.x, s.y); _who.lure = true; sound.play("giant", s.x, s.y, 3.5, {max = 120}); s = Vector2.INF
		"burst":
			_wreck = null
			for w in props.wrecks: var l := car.local(w.x, w.z); if l.y > 14 and l.y < 45 and absf(l.x) < 16 and town.ray(car.x, car.z, (w.x - car.x) / l.length(), (w.z - car.z) / l.length(), l.length()) > l.length() - 1.5: _wreck = w
			if not _wreck: _next = 4; return
			_wreck.alarm = 2.2
		"dark": sound.here("boom", .5)
		"army":
			s = _ahead(48, 78); if s == Vector2.INF: _next = 3; return
			acts.army(s); sound.here("radio", .8)
		"heli": acts.fly_in(); sound.here("radio", .8)
		"stalker":
			s = _ahead(34, 50); if s == Vector2.INF: _next = 3; return
			acts.hunt(s); s = Vector2.INF
	if s != Vector2.INF: goal = Vector3(s.x, town.ground(s.x, s.y), s.y)
	kind = what; begun.emit(what)

func _end(ok: bool) -> void:
	if kind == "stalker" and ok: kind = ""; _next = 25 + randf() * 25; goal = Vector3.INF; return # paid for as a kill
	if kind == "stalker" and acts.stalker: acts.stalker.lure = false
	var k := kind; kind = ""; _next = 24 + randf() * 26; goal = Vector3.INF; _lamp.visible = false; _crate.visible = false
	for a in crowd.agents: if a.zombie and not a.brute: a.lure = false
	if k == "rescue" and _who: crowd.remove(_who)
	if k == "giant" and _who: _who.lure = false
	_who = null; ended.emit(k, ok, PAY[k] if ok else 0)

## A zombie died; how does not matter here.
func felled(a: Crowd.Agent) -> void:
	if kind == "horde" and a.lure:
		count += 1
		if count >= HORDE: _end(true)
	elif kind == "army" and a in acts.attackers:
		count += 1
		if count >= Acts.GUARD: _end(true)
	elif kind == "giant" and a == _who: _end(true)

func ran_over(a: Crowd.Agent) -> void:
	if kind == "rescue" and a == _who: _who = null; _end(false)

func tick(dt: float, live: bool) -> void:
	_t += dt; video.thick = U.damp(video.thick, 1.0 if kind == "mist" else 0.0, .5, dt); props.dark = move_toward(props.dark, 1.0 if kind == "dark" else 0.0, dt * .8)
	var keep := []
	for f: Array in fires: # cars burn on for a while
		f[1] -= dt; if f[1] <= 0: continue
		keep.append(f); var p: Vector3 = f[0]
		if Vector2(p.x - car.x, p.z - car.z).length() < 60 and randf() < dt * 26: fx.fire(p, 0, 0, .75, 1.6); if randf() < .3: fx.add(p + Vector3(0, 1, 0), Vector3(randf() - .5, 2.2, randf() - .5), 3, .6, 3, .4, 1)
	fires = keep
	if fires.is_empty(): _burn.stop()
	else:
		_burn.position = fires[-1][0]; if not _burn.playing: _burn.play()
		if kind == "": _lamp.visible = true; _lamp.light_color = Color(1, .45, .14); _lamp.position = fires[-1][0] + Vector3(0, 1.6, 0); _lamp.light_energy = (4 + sin(_t * 17) + sin(_t * 29) * .8) * minf(1, float(fires[-1][1]) / 3)
	if fires.is_empty() and kind == "": _lamp.visible = false
	acts.tick(dt, live)
	if not live: return
	if kind == "":
		_next -= dt
		if _next <= 0: begin()
		return
	left -= dt; var d := Vector2(goal.x - car.x, goal.z - car.z).length() if goal != Vector3.INF else 999.0
	match kind:
		"drop":
			_fall = maxf(0, _fall - dt * 7); _crate.position = goal + Vector3(sin(_t) * .02 * _fall, _fall, 0); _crate.rotation.y = _fall * .05
			if _fall <= 0: _chute.scale = Vector3(1.1, maxf(.02, _chute.scale.y - dt * .8), 1.1); _chute.visible = _chute.scale.y > .05
			_flare(goal + Vector3(1.0, .1, .4), dt)
			if _fall < 1 and d < car.hl + 1.0 and absf(car.y - goal.y) < 2: var l := car.local(goal.x, goal.z); if absf(l.x) < car.hw + .8: _end(true); return
		"rescue":
			if not _who or _who.state != Crowd.St.WAIT or _who.dead: _who = null; _end(false); return
			goal = Vector3(_who.x, _who.y, _who.z); _flare(goal + Vector3(.7, .1, .5), dt)
			if d < 5.5 and absf(car.speed) < 1.8:
				_hold += dt; count = mini(100, int(_hold / 1.1 * 100))
				if _hold > 1.1: _end(true); return
			elif _hold > 0: _hold = 0; count = 0
			if fmod(left, 7) < dt: sound.play("womanScream" if not _who.male else "manScream", goal.x, goal.z, 1.2, {max = 90})
		"giant":
			if not _who or _who.dead or _who not in crowd.agents: _end(false); return
			goal = Vector3(_who.x, 0, _who.z)
			if fmod(left, 9) < dt: sound.play("giant", _who.x, _who.z, 2.2, {max = 70})
		"army":
			if acts.hold(dt) == 0: _end(false); return
		"stalker":
			match acts.chased(dt):
				1: _end(true); return
				2: var p: int = PAY.stalker; kind = ""; _next = 25 + randf() * 25; goal = Vector3.INF; ended.emit("away", true, p); return
			goal = Vector3(acts.stalker.x, 0, acts.stalker.z)
		"burst":
			if left <= 0:
				var p := Vector3(_wreck.x, .5, _wreck.z); kind = ""; _next = 14 + randf() * 14; _wreck.alarm = 0; _wreck.armed = false; fires.append([p, 26.0]); boom.emit(p, 6.5); return
	if left <= 0: _end(kind in ["dark", "mist", "heli"])
signal boom(p: Vector3, r: float)

func _flare(p: Vector3, dt: float) -> void:
	_lamp.visible = true; _lamp.light_color = Color(1, .12, .07); _lamp.position = p + Vector3(0, .8, 0); _lamp.light_energy = 5 + sin(_t * 21) * 1.2 + sin(_t * 33)
	if randf() < dt * 9: fx.add(p, Vector3(.4 + randf() * .4, 1.6 + randf(), randf() - .5), 3.2, .25, 2.4, .5, 5)
	if randf() < dt * 30: fx.sparks(p, 1, 0, 0)
