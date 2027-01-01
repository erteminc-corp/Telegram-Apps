class_name Trial
extends RefCounted
## Unattended runs: a smoke test for the build and pictures for review.

func _save(g: Node, dir: String, name: String) -> void:
	await RenderingServer.frame_post_draw; g.get_viewport().get_texture().get_image().save_png("%s/%s.png" % [dir, name]); print(name, " ", Time.get_ticks_msec())

## Lets the game run without drawing, except for the last frames before a picture.
## (The engine still draws while uploads are pending, hence disable_3d.)
func _frames(g: Node, n: int, drawn := 4) -> void:
	for i in n: RenderingServer.render_loop_enabled = i >= n - drawn; g.get_viewport().disable_3d = i < n - drawn; await g.get_tree().process_frame; if OS.has_environment("T"): if i >= n - drawn: print("f ", Time.get_ticks_msec(), " d", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), " p", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))

## Waits until every street in sight is built.
func _settle(g: Node) -> void:
	var calm := 0
	while calm < 20: await _frames(g, 1, 0); calm = 0 if g._wait > 0 or g.city.pending() > 0 else calm + 1

func smoke(g: Node, dir: String) -> void:
	seed(5); var r := {adapter = RenderingServer.get_video_adapter_name(), driver = RenderingServer.get_current_rendering_driver_name(), upscaling = g.video.up.get_info() if g.video.up else null, runs = [], done = false}
	var note := func() -> void: var f := FileAccess.open(dir + "/report.json", FileAccess.WRITE); f.store_string(JSON.stringify(r, "  ")); f.close()
	note.call(); Conf.preset("low"); g.video.apply(g.city, g.crowd, g.props, g.fx, g.car); g.ui.go("menu"); await _settle(g); await _frames(g, 90, 2); await _save(g, dir, "menu"); r.menu_ms = Time.get_ticks_msec(); note.call(); g.start(); g.auto = [0.0, 1.0, 0.0]
	for u: String in ["fsr", "xess", "dlss", "fsr2", "off"]:
		if u not in ["off", "fsr2"] and u not in g.video.upscalers(): r.runs.append([u, "not available"]); note.call(); continue
		Conf.v.up = u; g.video.apply(g.city, g.crowd, g.props, g.fx, g.car); await _frames(g, 40, 3); var t := Time.get_ticks_msec(); await _frames(g, 5, 5)
		r.runs.append([u, "%d ms per frame" % ((Time.get_ticks_msec() - t) / 5), g.video.up.get_info() if g.video.up else null]); await _save(g, dir, "drive_" + u); note.call()
	Save.v.guns = ["gun", "rocket", "blades"]; Save.v.cars = ["jeep", "saloon", "apc"]; g.refit("apc"); g._explode(g.car.at(0, .5, 12), 5, false); await _frames(g, 10, 3); await _save(g, dir, "fight"); r.fight = {hp = g.st.hp, kills = g.st.kills, ammo = g.weapons.ammo, nuts = g.st.gain}; note.call()
	g.hurt(9999); await _frames(g, 230, 2); await _save(g, dir, "over"); r.over = g.ui.screen; g.ui.home.emit(); await _settle(g); g.refit("saloon"); g.ui.go("garage"); await _frames(g, 6, 3); await _save(g, dir, "garage"); g.ui.go("story"); await _frames(g, 90, 2); await _save(g, dir, "story"); note.call()
	g.ui.settings("menu"); g.ui.tab(1); await _frames(g, 2, 2); await _save(g, dir, "settings"); r.dist = g.st.dist; r.people = g.crowd.agents.size(); r.done = true; note.call(); g.get_tree().quit()

## Frame generation is chosen when the engine starts, so each kind needs a run of its own.
func generate(g: Node, dir: String, kind: String) -> void:
	seed(5); Conf.preset("low"); Conf.v.up = kind; Conf.v.fg = kind; g.video.apply(g.city, g.crowd, g.props, g.fx, g.car); await _settle(g); g.start(); g.auto = [0.0, 1.0, 0.0]; await _frames(g, 60, 12); var r: Dictionary = g.video.up.get_info(); r.done = true
	await _save(g, dir, "generate_" + kind); var f := FileAccess.open(dir + "/generate-%s.json" % kind, FileAccess.WRITE); f.store_string(JSON.stringify(r, "  ")); f.close(); g.get_tree().quit()

func shots(g: Node, dir: String) -> void:
	print("ready ", Time.get_ticks_msec())
	seed(5); var args := OS.get_cmdline_user_args(); var p := args.find("--preset"); Conf.v.lang = "uk"; I18n.use("uk")
	if p >= 0: Conf.preset(args[p + 1])
	p = args.find("--up"); Conf.v.up = args[p + 1] if p >= 0 else "off"; Conf.v.grain = 30; g.video.apply(g.city, g.crowd, g.props, g.fx, g.car); g.ui.go("menu"); var part := OS.get_environment("PART")
	await _settle(g)
	if part.begins_with("look:"): await _look(g, dir, part.substr(5).split(",")); g.get_tree().quit(); return
	if part != "drive": await _frames(g, 90); await _save(g, dir, "menu"); g.ui.settings("menu")
	for i in (5 if part != "drive" else 0): g.ui.tab(i); await _frames(g, 3); await _save(g, dir, "settings%d" % i)
	if part == "menu": g.get_tree().quit(); return
	g.start(); g.auto = [0.0, 1.0, 0.0]
	for i in 6: g.auto = [sin(i * 2.1) * .12, .75, 0.0]; await _frames(g, 70); await _save(g, dir, "drive%d" % i)
	print("agents ", g.crowd.agents.size(), " dist ", g.st.dist, " hp ", g.st.hp); g.get_tree().quit()

## Puts the car in a given place and takes one picture for each name.
func _look(g: Node, dir: String, names: PackedStringArray) -> void:
	Save.v.guns = ["gun", "rocket", "blades"]; Save.v.cars = ["jeep", "saloon", "apc"]; Save.v.coins = 4320; Save.v.story = true; Conf.v.weather = OS.get_environment("SKY") if OS.has_environment("SKY") else Conf.v.weather
	for full in names:
		var q := full.split("/"); var n := q[0]; var id := q[1] if q.size() > 1 else "jeep"; Save.v.car = id; g.mode = 0
		if n in ["garage", "story", "menu", "notes"]:
			g.reset(); await _settle(g); g.refit(id); g.ui.go(n); await _frames(g, 20, 0)
			if n == "garage": g.ui._panel.open(int(q[2]) if q.size() > 2 else 0)
			if q.size() > 3: # beaten up, to see the dents
				for i in 10: g.car.dent(g.car.at(randf() * 3 - 1.5, 0, 2.6).x, g.car.at(0, 0, 2.4).z, .5 + randf() * .5, .1 + randf() * .15)
				g.st.hp = g.st.max * .3
			if n == "story":
				for i in (int(q[1]) if q.size() > 1 else 0): g.ui._panel.turn(1); await _frames(g, 3, 0)
			await _frames(g, 60, 4); await _save(g, dir, full.replace("/", "_")); continue
		g.reset(); g.start(); var t: Town = g.city.town; var x := 0.0; var z: float = t.z_street(0) + 24; var yaw := 0.0; var gas := 1.0; var wait := 60
		match n:
			"bridge", "tunnel", "under", "top":
				var want := Town.UNDER if n == "tunnel" else Town.OVER; var i := 0
				while t.crossing(i, 1) != want: i += 3
				x = i * Town.COL - (Town.RUN + 22 if n in ["bridge", "tunnel"] else 0.0); z = t.z_street(1); yaw = PI / 2; wait = 110
				if n == "under": z -= 26; yaw = 0.0; wait = 60
				if n == "top": x -= 14; wait = 40
			"jump":
				for i in range(0, 60): if t.ramp(i, 0) != Vector4.ZERO: var r := t.ramp(i, 0); x = r.x - r.z * 14; z = r.y - r.w * 14; yaw = atan2(r.z, r.w); wait = 118; break
		g.car.reset(x, z); g.car.yaw = yaw; g._wait = 1; await _settle(g); g.crowd.populate(g.car, 14, 60); g._intro = 0; g.auto = [0.0, gas, 0.0]
		if n == "lot": # lot/<car>/<kind>/<district>: the nearest such block, seen from the street
			var best := Vector2i.ZERO; var far := 1e9
			for i in range(-30, 30): for j in range(-30, 30): var p := t.plan(i, j); var l := absf(i) + absf(j); if p.kind == int(q[2]) and p.style == int(q[3]) and l < far and l > 2: far = l; best = Vector2i(i, j)
			var b := t.block(best.x, best.y); x = b.x - 3.5; z = t.z_street(best.y); yaw = PI / 2; g._spy = [Vector3(b.x - 4.5, 4.6, b.y - 5.5), Vector3((b.x + b.z) / 2 + 2, 2.4, (b.y + b.w) / 2 - 4)]; gas = 0
			for it: Array in t.plan(best.x, best.y).items: if it[0] in [&"police", &"canopy"]: var fr := Lots.at(it[1], it[2], it[3]); var far_: float = it[5] / 2 + 13 if it[0] == &"police" else 11.0; g._spy = [fr.at(-6, 2.6, far_), fr.at(0, 4.5 if it[0] == &"police" else 2.6, 0)]
			g.car.reset(x, z); g.car.yaw = yaw; g._wait = 1; await _settle(g); g._intro = 0; g.auto = [0.0, 0.0, 0.0]; await _frames(g, 40, 4); print(full, best); await _save(g, dir, full.replace("/", "_")); g._spy = null; continue
		if n == "note": # note/<car>/<n>, or the case in the street when n is left out; zh/es/en last
			if q.size() > 3: I18n.use(q[3])
			Save.v.notes = [0, 1, 2, 4, 6]
			if q.size() > 2: g.ui.note = int(q[2]); g.mode = 2; Save.v.notes = range(8); g.ui.go("note"); await _frames(g, 40, 4)
			else:
				g.notes._wait = 0; g.auto = [0.0, 0.0, 0.0]
				while g.notes.at == Vector3.INF: await _frames(g, 5, 0)
				g._spy = [g.notes.at + Vector3(2.0, 1.4, 2.2), g.notes.at + Vector3(0, .2, 0)]; await _frames(g, 5, 4)
			await _save(g, dir, full.replace("/", "_")); g._spy = null; I18n.use("uk"); g.mode = 0; continue
		if n == "sheet": # the nearest police tape
			var far := 1e9
			for b: Props.Body in g.props.bodies: if b.type == &"shroud": var d := Vector2(b.pos.x - x, b.pos.z - z).length(); if d < far: far = d; g._spy = [b.pos + Vector3(2.4, 1.5, -3.6), b.pos + Vector3(0, 0, .3)]
			await _frames(g, 30, 4); print(full, " ", far); await _save(g, dir, full.replace("/", "_")); g._spy = null; continue
		if n == "act": # act/<car>/<event or shock>/<frames>: seen from close by
			var k := q[2]; var wait_ := int(q[3]) if q.size() > 3 else 150; g.events.reset(); g.auto = [0.0, 0.0, 0.0]; Save.v.guns = []; g.refit(id)
			if k in ["fall", "drop", "window", "wild"]:
				for i in 60: if g.events.acts.shock(k): print(k, " try ", i); break
			else:
				for i in 30: if g.events.kind == "": g.events.begin(k)
			var ac: Acts = g.events.acts; var who: Crowd.Agent = g.crowd.agents[-1]
			if k == "army": var d := ac._bags.position; var c := t.collide(Vector2(d.x + sin(ac._bags.rotation.y + PI) * 13, d.z + cos(ac._bags.rotation.y + PI) * 13), 1.5); g.car.reset(c.x, c.y); g.car.x = c.x; g.car.z = c.y
			for i in wait_: g.auto = [0.0, 0.0, 0.0]; await _frames(g, 1, 0)
			match k:
				"army": var o := ac._bags.transform; g._spy = [o * Vector3(-4.2, 2.3, -4.0), o * Vector3(.6, 1.1, 3)]
				"heli": var o := ac.copter.global_transform; g._spy = [o.origin + Vector3(12, -6, 9), o.origin]
				"stalker": who = ac.stalker; g._spy = [Vector3(who.x + sin(who.yaw + .5) * 4.2, 1.5, who.z + cos(who.yaw + .5) * 4.2), Vector3(who.x, 1.35, who.z)]
				"wild": var w: Props.Wreck = g.props.wrecks[-1]; g._spy = [Vector3(w.x + sin(w.yaw + .5) * 9, 2.2, w.z + cos(w.yaw + .5) * 9), Vector3(w.x, .8, w.z)]
				_: if not ac._at.is_empty(): var q0: Vector2 = ac._at[0]; var q1: Vector2 = q0 + ac._at[1] * 2.5 - Vector2(sin(g.car.yaw), cos(g.car.yaw)) * 6; g._spy = [Vector3(q1.x, 1.8, q1.y), Vector3(q0.x + ac._at[1].x, clampf(who.y + .8, 1, 9), q0.y + ac._at[1].y)]
			g._stay = true; await _frames(g, 5, 5); print(full, " ", g.crowd.agents.size(), " squad ", ac.squad.size()); await _save(g, dir, full.replace("/", "_")); g._spy = null; g._stay = false; continue
		Conf.v.cam = "cabin" if n == "cab" else "mid"
		if n == "cab": # cab/<car>/<turn of the head, percent of a radian>/<down>/<wheel, percent>
			var a: Array = Array(q.slice(2)).map(func(w: String) -> float: return float(w) / 100); g._look = Vector2(a[0] if a.size() > 0 else 0.0, a[1] if a.size() > 1 else 0.0); g.auto = [a[2] if a.size() > 2 else 0.0, .5, 0.0]; g._stay = true; await _frames(g, 50, 4); print(full); await _save(g, dir, full.replace("/", "_")); g._stay = false; continue
		if q.size() > 2 and q[2].is_valid_int(): wait = int(q[2])
		elif q.size() > 2: g.events.reset(); g.events.begin(q[2])
		if n == "kit" and not g.props.kits.is_empty():
			var k: Props.Kitbox = g.props.kits[0]
			for c: Props.Kitbox in g.props.kits: if c.pos.distance_to(Vector3(x, 0, z)) < k.pos.distance_to(Vector3(x, 0, z)): k = c
			var o := t.collide(Vector2(k.pos.x, k.pos.z), 2.0); g.car.reset(o.x, o.y); g.car.x = o.x; g.car.z = o.y - 6; g.auto = [0.0, 0.0, 0.0]; wait = 30
		if n == "hurt": for i in 12: g.car.dent(g.car.x + randf() - .5, g.car.z + 2.4, .8, .14)
		if n == "hurt": g.st.hp = g.st.max * .2
		if n == "over": g.hurt(9999); wait = 100
		if n == "boom": g._explode(Vector3(x, .4, z + 12), 5, false); wait = 14
		if n == "back": await _frames(g, wait, 0); g._look = Vector2(2.6, -.12); g.crowd.cam_dir *= -1; wait = 5
		await _frames(g, wait, 4); print(full, " x ", g.car.x, " z ", g.car.z, " y ", g.car.y, " v ", g.car.speed, " people ", g.crowd.agents.size(), " ammo ", g.weapons.ammo); await _save(g, dir, full.replace("/", "_"))

## Plays for a while without pictures: every car, every event, bridges and tunnels, the garage, the end of the game.
func sim(g: Node, dir: String) -> void:
	seed(int(OS.get_environment("SEED")) if OS.has_environment("SEED") else 5); var r := {}; var note := func(k: String, v: Variant) -> void: r[k] = v; print(k, " ", v)
	g.ui.go("menu"); await _ticks(g, 30); g.ui.go("garage"); await _ticks(g, 3)
	for i in 3:
		for k in 3: g.ui._panel.open(k); await _ticks(g, 2)
		g.ui._panel.turn(1); await _ticks(g, 3)
	if OS.has_environment("MIX"): # records the whole mix in real time: driving, then the same with the gun firing
		Engine.max_fps = 60; g.start(); g.auto = [0.0, .7, 0.0]; var rec := AudioEffectRecord.new(); AudioServer.add_bus_effect(0, rec)
		for part in 2:
			rec.set_recording_active(true); var t := 0.0; var shot := 0.0
			while t < 6: g.weapons.reload = 9; await g.get_tree().process_frame; var d := g.get_process_delta_time(); t += d; shot -= d; if part == 1 and shot < 0: shot = .1; g.sound.gun()
			rec.set_recording_active(false); rec.get_recording().save_to_wav("/tmp/mix%d.wav" % part)
		g.get_tree().quit(); return
	if OS.has_environment("ECON"): await _economy(g); g.get_tree().quit(); return
	Save.v.coins = 99999; Save.v.guns = ["gun", "rocket", "blades"]; Save.v.cars = ["jeep", "saloon", "apc"]
	for id: String in ["jeep", "saloon", "apc"]:
		Save.v.car = id; g.mode = 0; g.reset(); while g._wait > 0: await _ticks(g, 1)
		g.start(); var t: Town = g.city.town; var axis := t.z_street(2 if id == "saloon" else 1); g.car.reset(-46, axis); g.car.yaw = PI / 2; var calm := 0; var gain: int = g.st.gain; var low := 99.0; var high := -99.0; var worst := 0.0; var tilt := 0.0; var air := 0.0
		for f in 60 * 40:
			# keeps to one long street: the avenue with bridges and tunnels, or a plain one with ramps
			var a := U.angle_diff(PI / 2, g.car.yaw); g.auto = [clampf(a * 1.6 + (g.car.z - axis) * .06, -1, 1), 1.0, 0.0]
			if g.st.hp < 30: g.st.hp = g.st.max
			if OS.has_environment("DBG") and f % 120 == 0: print(f, " ", snappedf(g.car.x, .1), " ", snappedf(g.car.z, .1), " y", snappedf(g.car.y, .1), " yaw", snappedf(g.car.yaw, .01), " v", snappedf(g.car.speed, .1), " ", g.events.kind, " m", g.mode, " w", g._wait, " a", g.car.air)
			if f % 420 == 60: g.events.reset(); g.events.begin(["horde", "army", "stalker", "heli", "drop", "rescue", "giant", "dark", "mist", "burst"][(f / 420 + (5 if id == "saloon" else 0)) % 10])
			if f % 300 == 200: g.events.acts.shock(["fall", "drop", "window", "wild", "chase"][(f / 300) % 5])
			await _ticks(g, 1); low = minf(low, g.car.y); high = maxf(high, g.car.y); worst = maxf(worst, absf(g.car.body.position.y - t.ground(g.car.x, g.car.z, g.car.y))); tilt = maxf(tilt, absf(g.car._pitch)); air = maxf(air, g.car.air)
			calm = calm + 1 if absf(g.car.speed) < .5 else 0
			if calm > 180: calm = 0; g.car.reset(g.car.x + 12, axis); g.car.yaw = PI / 2; print("stuck at ", g.car.x, " ", id)
		note.call(id, {dist = roundi(g.st.dist), kills = g.st.kills, gain = g.st.gain - gain, hp = roundi(g.st.hp), civ = g.st.civ, low = snappedf(low, .01), high = snappedf(high, .01), off_ground = snappedf(worst, .01), pitch = snappedf(tilt, .01), air = snappedf(air, .01), people = g.crowd.agents.size(), ammo = g.weapons.ammo})
	g.hurt(9999); await _ticks(g, 260); note.call("over", [g.mode, g.ui.screen, snappedf(g.car.speed, .01)]); g.ui.home.emit(); while g._wait > 0: await _ticks(g, 1)
	g.ui.go("story"); for i in 6: await _ticks(g, 3); g.ui._panel.turn(1)
	await _ticks(g, 5); note.call("screen", g.ui.screen); g.get_tree().quit()

func _ticks(g: Node, n: int) -> void:
	for i in n: await g.get_tree().process_frame

## Money and damage a minute for a plain driver with the first car and nothing bought.
func _economy(g: Node) -> void:
	Save.v.guns = ["gun"]; Save.v.car = "jeep"; Save.v.lv = {}; Save.v.up = {}
	for run in 3:
		g.mode = 0; g.reset(); while g._wait > 0: await _ticks(g, 1)
		g.start(); var t: Town = g.city.town; var row := [2, 1, 3][run] as int; var axis := t.z_street(row); g.car.reset(-46, axis); g.car.yaw = PI / 2; var last: float = g.st.hp; var lost := 0.0; var calm := 0; var ev := {}
		for f in 60 * 120:
			var side := sin(f * .004) * 1.2; var a := U.angle_diff(PI / 2, g.car.yaw); g.auto = [clampf(a * 1.6 + (g.car.z - axis - side) * .06, -1, 1), .8, 0.0]; await _ticks(g, 1)
			if g.st.hp < last: lost += last - g.st.hp
			if g.events.kind != "": ev[g.events.kind] = true
			last = g.st.hp
			if g.st.hp < 40: g.st.hp = g.st.max; last = g.st.hp
			calm = calm + 1 if absf(g.car.speed) < .5 else 0
			if calm > 90: calm = 0; g.car.reset(g.car.x + 12, axis); g.car.yaw = PI / 2
		print("economy row ", row, ": nuts a minute ", g.st.gain / 2.0, " kills ", g.st.kills / 2.0, " damage ", lost / 2.0, " km ", g.st.dist / 2000.0, " civ ", g.st.civ, " ", ev.keys())
