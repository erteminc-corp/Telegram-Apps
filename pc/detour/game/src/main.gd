extends Node3D
## The game itself: rules, camera, what happens when things meet.

const HARD := {easy = [.6, 360.0, 0.0, 1.0], normal = [1.0, 240.0, 0.0, 1.0], hard = [1.5, 140.0, .2, 4.0 / 3]} ## damage, seconds to full heat, heat at the start, points
enum { MENU, DRIVE, PAUSE, OVER }

var mode := MENU
var video := Video.new(); var sound := Sound.new(); var ui := Ui.new(); var city := City.new(); var car := Car.new(); var crowd := Crowd.new(); var props := Props.new(); var fx := Fx.new(); var weapons := Weapons.new(); var events := Events.new(); var cam := Camera3D.new()
var st := {}
var _look := Vector2.ZERO; var _held := false; var _orbit := 0.0; var _tale := ""; var _cash := 0.0; var _saved := 0.0; var _roof := 0.0; var _arm := 9.0
var _ver := -1; var _time := 0.0; var _yaw := 0.0; var _cam_ready := false; var _intro := 0.0; var _acc := 0.0; var _pad := false; var _ready_ := false; var _blood := 0.0; var _wait := 0.0; var _veil := 1.0; var _over_t := 0.0; var _was_max := 0

var _show: Array[SpotLight3D] = [] ## the lights of the garage

func _tex(n: String) -> Texture2D: return load("res://textures/%s.png" % n)

func _mat(shader: String, params := {}) -> ShaderMaterial:
	var m := ShaderMaterial.new(); m.shader = load("res://shaders/%s.gdshader" % shader)
	for k: String in params: m.set_shader_parameter(k, params[k])
	return m

func _ready() -> void:
	get_viewport().disable_3d = true; Conf.read(); Save.read(); I18n.use(Conf.v.lang); get_tree().auto_accept_quit = false; process_mode = Node.PROCESS_MODE_ALWAYS; var noise := _tex("noise"); add_child(video); video.setup(noise); add_child(ui); ui.setup(video); video.apply_window(); get_window().size_changed.connect(_scale); _scale(); ui.veil(1, I18n.t("loading")); await get_tree().process_frame; await get_tree().process_frame
	var mats := {shadow = _mat("shadow"), glass = _mat("glass", {noise_tex = noise}), detail = _mat("detail", {noise_tex = noise}), sign = _mat("sign", {noise_tex = noise, atlas = _tex("signs")}), marks = _mat("marks", {noise_tex = noise, atlas = _tex("marks")}), paint = _mat("paint", {noise_tex = noise}), paving = _mat("ground", {noise_tex = noise, tex_c = _tex("paving_c"), tex_n = _tex("paving_n"), tile = 3.0, puddles = .55, base = Vector3(.62, .62, .62), tinted = true})}
	mats.metal = mats.detail; mats.road = _mat("ground", {noise_tex = noise, tex_c = _tex("asphalt_c"), tex_n = _tex("asphalt_n"), tile = 2.6, base = Vector3(.50, .50, .51)})
	mats.earth = _mat("ground", {noise_tex = noise, tex_c = _tex("asphalt_c"), tex_n = _tex("asphalt_n"), tile = 1.7, base = Vector3(2.6, 2.6, 2.6), puddles = .7, tinted = true}); mats.cobble = _mat("ground", {noise_tex = noise, tex_c = _tex("paving_c"), tex_n = _tex("paving_n"), tile = 1.25, puddles = .9, base = Vector3(.40, .39, .38)})
	for k: String in ["brick", "plaster", "concrete"]: mats[k] = _mat("wall", {noise_tex = noise, tex_c = _tex(k + "_c"), tex_n = _tex(k + "_n")})
	city.setup(mats); add_child(city); add_child(car)
	var folk := Models.people(load("res://shaders/people.gdshader"), noise); car.driver.setup(folk[0]); car.setup(noise, _tex("beam")); crowd.setup(folk); add_child(crowd); props.setup(noise); props.fx = fx; add_child(props); fx.sky = video.sky_mat; fx.setup(noise, _tex("blood")); add_child(fx); add_child(sound); sound.setup(); cam.near = .1; cam.far = 400; add_child(cam); cam.make_current()
	for i in 2: var l := SpotLight3D.new(); l.light_color = [Color(1, .90, .78), Color(.55, .75, 1)][i]; l.light_energy = [16, 12][i]; l.light_specular = 0; l.spot_range = 16; l.spot_angle = 42; l.shadow_enabled = i == 0; l.shadow_bias = .10; l.shadow_normal_bias = 3.0; l.light_volumetric_fog_energy = .2; l.visible = false; add_child(l); _show.append(l)
	weapons.crowd = crowd; weapons.fx = fx; weapons.sound = sound; weapons.setup(self); add_child(events); events.crowd = crowd; events.props = props; events.fx = fx; events.sound = sound; events.video = video; events.car = car; events.setup(); notes.car = car; notes.crowd = crowd; notes.setup(); add_child(notes); refit(Save.v.car)
	_wire(); _actions(); reset(); sound.volumes(); video.apply(city, crowd, props, fx, car); fx.weather = Conf.v.weather
	if OS.is_debug_build(): print("set up ", Time.get_ticks_msec())
	while not city.near_ready(): city.tick(1, car.x, car.z, 0, 0); ui.veil(1, "%s  %d%%" % [I18n.t("loading"), int(city.progress() * 100)]); await get_tree().process_frame
	crowd.populate(car, 14, 60); _ready_ = true; get_viewport().disable_3d = false; var args := OS.get_cmdline_user_args(); var i := args.find("--smoke"); var j := args.find("--shots")
	if i >= 0: _trial.smoke(self, args[i + 1])
	elif j >= 0: _trial.shots(self, args[j + 1])
	elif args.has("--sim"): _trial.sim(self, "")
	elif args.has("--generate"): i = args.find("--generate"); _trial.generate(self, args[i + 1], args[i + 2])
	else: ui.go("menu")

func _scale() -> void: var s := Vector2(get_window().size); get_window().content_scale_factor = maxf(.5, minf(s.x / 1920, s.y / 1080))

func _actions() -> void:
	const EXTRA := {left = KEY_LEFT, right = KEY_RIGHT, gas = KEY_UP, brake = KEY_DOWN}; const PAD := {hand = JOY_BUTTON_A, horn = JOY_BUTTON_X, camera = JOY_BUTTON_Y, pause = JOY_BUTTON_START}
	for k: String in Conf.KEYS:
		var n := "g_" + k
		if not InputMap.has_action(n): InputMap.add_action(n, .1)
		InputMap.action_erase_events(n); var codes: Array = [Conf.v.keys[k]]; if EXTRA.has(k) and not Conf.v.keys.values().has(EXTRA[k]): codes.append(EXTRA[k])
		for q: int in codes: var e := InputEventKey.new(); e.physical_keycode = q; InputMap.action_add_event(n, e)
		if PAD.has(k): var e := InputEventJoypadButton.new(); e.button_index = PAD[k]; InputMap.action_add_event(n, e)

func level() -> Array: return HARD.get(Conf.v.diff, HARD.normal)

func _wire() -> void:
	ui.start.connect(start); ui.resume.connect(resume); ui.home.connect(func() -> void: Save.write(); reset(); mode = MENU; _veil = 1; ui.go("menu")); ui.refit.connect(refit); ui.story_done.connect(func() -> void: ui.go("menu"); if _tale == "start": _tale = ""; start()); ui.exit.connect(_quit); ui.restart.connect(func() -> void: Conf.write(); OS.set_restart_on_exit(true, OS.get_cmdline_args()); _quit()); ui.sound.connect(func(n: String) -> void: sound.here(n, 1, 1, "Ui")); ui.changed.connect(_setting)
	car.crashed.connect(func(i: float, x: float, z: float) -> void:
		sound.play("crash", x, z, clampf(i / 9, .15, 1), {gap = .2}); sound.play("thud", x, z, clampf(i / 8, .1, 1), {gap = .1}); shake(clampf(i / 10, 0, 1)); car.dent(x, z, .55 + randf() * .4, i * .017)
		if i > 3: fx.sparks(Vector3(x, car.y + .7, z), mini(30, int(i * 3)), car.vx, car.vz); rumble(clampf(i / 12, .2, 1), .25)
		if i > 5: sound.play("glass", x, z, clampf(i / 14, .3, .9), {gap = .8})
		if i > 3: hurt((i - 3) * 1.3))
	car.landed.connect(func(v: float) -> void:
		sound.here("thud", clampf(v / 7, .15, 1), .7); shake(clampf(v / 9, .1, 1)); rumble(clampf(v / 9, .2, 1), .2)
		for i in int(clampf(v * 2, 2, 14)): fx.add(car.at((randf() - .5) * 2, .1, (randf() - .5) * 4), Vector3((randf() - .5) * 3, .6, (randf() - .5) * 3), .8, .2, 1.1, .2)
		if v > 5: sound.here("crash", clampf(v / 14, .2, .8)); fx.sparks(car.at(0, .15, 0), 16, car.vx, car.vz)
		if v > 8: hurt((v - 8) * 4))
	car.wiped.connect(func() -> void: if mode == DRIVE: sound.here("wiper", .30 if car.inside else .07))
	car.shifted.connect(func() -> void: if mode == DRIVE: sound.here("gear", .35))
	props.knocked.connect(func(t: StringName, x: float, z: float, s: float) -> void:
		var g := clampf(s / 9, .15, 1)
		match t:
			&"bin": sound.play("bin", x, z, g); sound.play("trash", x, z, g * .6)
			&"can": sound.play("metal", x, z, g)
			&"tin", &"bottle": sound.play("metal", x, z, g * .22, {rate = 1.9 + randf() * .4})
			&"bag": sound.play("trash", x, z, g * .8)
			_: sound.play("leaves", x, z, g * .8)
		if t == &"bin" or t == &"can": shake(g * .35); rumble(g * .3, .1))
	props.lamp_hit.connect(func(x: float, z: float) -> void: sound.play("crash", x, z, .8); sound.play("metal", x, z, .8, {rate = .7}); fx.sparks(Vector3(x, 2.6, z), 34, car.vx, car.vz); shake(.8); car.dent(x, z, .6, .06); hurt(2.5); rumble(.8, .3))
	props.wreck_hit.connect(func(s: float, w: Props.Wreck, x: float, z: float) -> void:
		sound.play("crash", x, z, clampf(s / 11, .25, 1)); fx.sparks(Vector3(x, .7, z), mini(30, int(s * 3)), car.vx, car.vz); shake(clampf(s / 11, .2, 1)); rumble(.6, .2); car.dent(x, z, .6 + randf() * .3, s * .014)
		if s > 3: hurt((s - 3) * 1.1)
		if w.armed and s > 2.5: w.armed = false; w.alarm = 12 + randf() * 14)
	props.fixed.connect(func(k: Props.Kitbox) -> void:
		if mode != DRIVE or st.hp > st.max - 1: return
		props.take(k); repair(.3); sound.here("repair", .8); fx.light(k.pos + Vector3(0, 1, 0), 5, Color(.35, 1, .5)))
	crowd.hit.connect(func(a: Crowd.Agent, s: float) -> void:
		var g := clampf(s / 11, .35, 1); sound.play("flesh", a.x, a.z, g * 1.1); car.shove(.955); shake(.45); car.dent(a.x, a.z, .7 + randf() * .4, .012)
		if Conf.v.blood: fx.splat(Vector3(a.x, a.y + .9, a.z), car.vx * .7, car.vz * .7, 12); _blood = minf(1, _blood + .07)
		if mode != DRIVE: return
		rumble(.7, .2)
		if a.zombie: _kill(a, Save.PAY.ram); hurt(.7)
		else: st.civ += 1; st.score = maxf(0, st.score - 100); money(Save.PAY.human); events.ran_over(a); ui.toast(I18n.t("human") % absi(Save.PAY.human)); sound.play("manHit" if a.male else "womanScream", a.x, a.z))
	crowd.killed.connect(func(a: Crowd.Agent, how: StringName) -> void:
		if how == &"cut": sound.play("cut", a.x, a.z, 1.1); car.shove(.972 + .005 * Save.gun("blades", "sharp")); shake(.25); _blood = minf(1, _blood + (.1 if Conf.v.blood else 0.0))
		elif how == &"shot": sound.play("flesh", a.x, a.z, .5)
		if Conf.v.blood and how != &"blast": fx.splat(Vector3(a.x, a.y + .9, a.z), a.vx * .7, a.vz * .7, 16 if how == &"cut" else 7)
		if mode == DRIVE and events.helping: events.felled(a)
		elif mode == DRIVE: _kill(a, Save.PAY.get(String(how), 3)))
	crowd.fell.connect(func(a: Crowd.Agent, v: float) -> void:
		sound.play("fall", a.x, a.z, 1.8, {max = 70}); if Conf.v.blood: fx.splat(Vector3(a.x, a.y + .3, a.z), 0, 0, 22)
		if Vector2(a.x - car.x, a.z - car.z).length() < 9: shake(.3))
	crowd.rammed.connect(func(a: Crowd.Agent, s: float) -> void: sound.play("crash", a.x, a.z, 1); sound.play("flesh", a.x, a.z, 1); shake(1); rumble(1, .3); car.dent(a.x, a.z, .9, .12); hurt(3 + s * .5))
	weapons.boom.connect(func(x: float, y: float, z: float, r: float) -> void: _explode(Vector3(x, y, z), r, false))
	weapons.clip.connect(func(empty: bool) -> void: sound.here("empty" if empty else "loaded", .6))
	events.boom.connect(func(p: Vector3, r: float) -> void: _explode(p, r, true))
	events.begun.connect(func(k: String) -> void: if k in ["dark", "mist", "horde", "giant", "stalker"]: st.danger = maxf(st.danger, .5))
	events.ended.connect(func(k: String, ok: bool, pay: int) -> void:
		if mode != DRIVE: return
		if ok:
			if pay > 0: money(pay); ui.toast("%s  +%d" % [I18n.t("ok_" + k), roundi(pay * level()[3])], 2.6); sound.here("buy", .8)
			if k in ["drop", "army"]: repair(.4 if k == "drop" else .25); weapons.ammo = weapons.mag; weapons.reload = 0
		elif k in ["drop", "rescue", "army", "stalker"]: ui.toast(I18n.t("no_" + k), 2.6))
	crowd.scream.connect(func(a: Crowd.Agent, caught: bool) -> void: sound.play("manScream" if a.male else "womanScream", a.x, a.z, 1.15 if caught else .85, {gap = .35, rate = .9 + a.seed01 * .22}))
	crowd.groan.connect(func(a: Crowd.Agent, attack: bool) -> void: sound.play("zombieAttack" if attack else "zombie", a.x, a.z, .95 if attack else .75, {gap = .25, rate = .82 + a.seed01 * .4}))
	crowd.claw.connect(func(a: Crowd.Agent) -> void: sound.play("metal", a.x, a.z, .4, {rate = .6 + randf() * .2}); hurt(4.0 if a.brute else 1.5); shake(.7 if a.brute else .2); car.dent(a.x, a.z, .8, .05 if a.brute else .01))
	crowd.step.connect(func(a: Crowd.Agent) -> void:
		if a.brute: sound.play("stomp", a.x, a.z, 1.5, {gap = .1, max = 60}); shake(.22 * clampf(1 - Vector2(a.x - car.x, a.z - car.z).length() / 24, 0, 1))
		else: sound.play("step", a.x, a.z, .55, {gap = .07, max = 24}))
	crowd.turned.connect(func(a: Crowd.Agent) -> void: sound.play("zombieAttack", a.x, a.z, .9))
	notes.near.connect(func() -> void: ui.toast(I18n.t("note_near"), 2.6))
	notes.found.connect(func(n: int) -> void: Save.v.notes.append(n); money(40); Save.write(); mode = PAUSE; ui.stats = {score = int(st.score)}; ui.note = n; ui.go("note"))
	fx.thunder.connect(func(d: float, near: float) -> void: sound.later(d, func() -> void: sound._last.erase("thunder"); sound.here("thunder", .35 + near * .65, .85 + randf() * .25, "Amb")))

func _setting(k: String) -> void:
	if k in ["window", "size", "screen", "vsync", "cap"]: video.apply_window()
	elif k == "keys": _actions()
	elif k in ["master", "music", "sfx", "voice", "amb", "ui", "night", "device"]:
		sound.volumes()
		if k == "voice": sound.here("womanScream", .5, 0, "VoiceNear")
		elif k == "sfx": sound.here("crash", .4)
	elif k == "weather": fx.weather = Conf.v.weather
	elif k in ["preset", "up", "quality", "sharp", "scale", "aa", "fg", "mult", "latency", "shadow", "gi", "ao", "ssr", "fog", "far", "crowd", "parts", "detail", "tex", "bloom", "bright"]: video.apply(city, crowd, props, fx, car)
	elif k == "blood": crowd.gore = Conf.v.blood; RenderingServer.global_shader_parameter_set(&"g_gore", 1.0 if Conf.v.blood else 0.0); if not Conf.v.blood: _blood = 0

func rumble(k: float, sec: float) -> void:
	if _pad and Conf.v.vib > 0:
		for i in Input.get_connected_joypads(): Input.start_joy_vibration(i, k * Conf.v.vib / 100.0 * .6, k * Conf.v.vib / 100.0, sec)
func shake(k: float) -> void: st.shake = maxf(st.shake, k)
func hurt(v: float) -> void:
	if mode != DRIVE: return
	st.hp -= v * level()[0]; st.hurt = minf(1, st.hurt + v * .05); st.safe = 0.0
	if st.hp <= 0: finish()

## Puts together the car the player drives, or the one on display in the garage.
func refit(which: String) -> void:
	car.use(which); car.stats(Save.ups(which)); car.look(Save.look(which)); crowd.gore = Conf.v.blood; RenderingServer.global_shader_parameter_set(&"g_gore", 1.0 if Conf.v.blood else 0.0); weapons.fit(car); st.max = Car.max_hp(which, Save.armour(which)); st.hp = st.max; video.shadows(car)

func money(n: int) -> void:
	n = roundi(n * level()[3]); Save.earn(n); st.gain = maxi(0, st.gain + n)
	if n > 2: sound.here("coin", .28, 0, "Ui")

func _kill(a: Crowd.Agent, pay: int) -> void:
	st.kills += 1; st.score += 25 * level()[3]; events.felled(a)
	if a.brute: var pay_: int = Save.PAY.stalker if a.stalk else Save.PAY.giant; money(pay_); ui.toast("%s  +%d" % [I18n.t("ok_stalker" if a.stalk else "ok_giant"), roundi(pay_ * level()[3])], 2.6)
	else: money(pay + (Save.PAY.runner if a.runner else 0))

func repair(share: float) -> void:
	var was := maxf(1, st.max - st.hp); var add := minf(st.max * share, st.max - st.hp); st.hp += add; car.heal((st.max - st.hp) / was); if add >= 1: ui.toast(I18n.t("fixed") % roundi(add))

func _explode(p: Vector3, r: float, harm: bool) -> void:
	fx.explosion(p, r); var l := car.local(p.x, p.z); var d := l.length(); sound._last.erase("blast"); sound.play("blast", p.x, p.z, 2.6, {max = 120, bus = "Sfx"}); shake(clampf(1.4 - d / 30, 0, 1)); rumble(clampf(1.2 - d / 25, 0, 1), .4); props.blast(p.x, p.z, r); crowd.blast(p.x, p.z, r)
	if harm and d < r + 2 and absf(car.y - p.y) < 2.5: var k := 1 - maxf(0, d - 2) / r; hurt(26 * k); car.dent(p.x, p.z, .8, .2 * k); car.vy += 3.5 * k / sqrt(car.push); car.vx -= sin(atan2(p.x - car.x, p.z - car.z)) * 5 * k / car.push; car.vz -= cos(atan2(p.x - car.x, p.z - car.z)) * 5 * k / car.push

func reset() -> void:
	var full := Car.max_hp(Save.v.car, Save.armour(Save.v.car)); st = {max = full, gain = 0, hp = full, score = 0.0, dist = 0.0, kills = 0, civ = 0, t = 0.0, hurt = 0.0, safe = 0.0, shake = 0.0, far = 9.0, beat = 0.0, danger = 0.0, crow = 20.0}; city.restart(randi() % 1000000); var t := city.town
	for o: Variant in [car, crowd, props, fx, sound, weapons, events, notes]: o.town = t
	events.reset(); notes.reset(); weapons.reset(); car.health = 1; _look = Vector2.ZERO; props.clear(); crowd.clear(); fx.clear(); car.reset(t.x_street(0, 0), t.z_street(0) + 24); car.x = t.collide(Vector2(car.x, car.z), 1.2).x; _blood = 0; crowd.heat = level()[2]; _cam_ready = false; _wait = 1; _ver = -1

func start() -> void:
	if not Save.v.story and OS.get_cmdline_user_args().is_empty(): _tale = "start"; ui.go("story"); return
	refit(Save.v.car)
	if st.t > 0: reset(); _veil = 1
	mode = DRIVE; _intro = 1; ui.go(""); ui.toast(I18n.t("hint_pad") if _pad else _keys(I18n.t("hint_keys")), 6); sound.later(.2, func() -> void: sound.here("boom", .6, 1, "Amb"))

func _keys(s: String) -> String:
	for k: String in Conf.KEYS: s = s.replace("{%s}" % k, Ui.key_name(k))
	return s

func pause() -> void:
	if mode == DRIVE: mode = PAUSE; ui.stats = {score = int(st.score)}; ui.go("pause")
func resume() -> void: mode = DRIVE; ui.go("")
func finish() -> void:
	mode = OVER; _over_t = 3.4; ui.toast("", 0); st.hp = 0; Save.write(); sound.here("crash", 1); sound.here("blast", .55, 1.2); sound.here("empty", .8, .6); rumble(1, .6); shake(1); car.health = 0; events.fires.append([car.at(0, .9, float(car.info.lamps[2]) * .75), 60.0]); fx.light(car.at(0, 2, 2), 40)
	for i in 14: fx.fire(car.at(0, 1, 1.6), car.vx * .5, car.vz * .5, 1.1, 1.4)
	for i in 10: fx.add(car.at((randf() - .5) * 1.4, 1, 1.5), Vector3(car.vx * .4 + randf() - .5, 2, car.vz * .4 + randf() - .5), 3, .7, 3.4, .5, 1)
	var rec: bool = int(st.score) > Conf.v.best; ui.stats = {earned = st.gain, score = int(st.score), dist = st.dist, t = st.t, kills = st.kills, civ = st.civ, record = rec}
	if rec: Conf.v.best = int(st.score); Conf.write()

func _quit() -> void: Conf.write(); Save.write(); get_tree().quit()

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST: _quit()
	elif what == NOTIFICATION_APPLICATION_FOCUS_OUT and _ready_:
		if Conf.v.idle and not OS.get_cmdline_user_args().has("--smoke"): pause()
		if Conf.v.mute: AudioServer.set_bus_mute(0, true)
	elif what == NOTIFICATION_APPLICATION_FOCUS_IN: AudioServer.set_bus_mute(0, false)

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseMotion and (_held or ui.screen == "garage" and e.button_mask != 0):
		var k: float = .0018 + Conf.v.sens / 100.0 * .0036
		if _held: _look = Vector2(wrapf(_look.x - e.relative.x * k, -PI, PI), clampf(_look.y + e.relative.y * k * .8, -.75, .95))
		else: _orbit -= e.relative.x * .006
	if e is InputEventJoypadButton or (e is InputEventJoypadMotion and absf(e.axis_value) > .4): _pad = true
	elif e is InputEventKey: _pad = false
	if e.is_action_pressed("g_pause") or (ui.screen != "" and e.is_action_pressed("ui_cancel")):
		if mode == DRIVE: pause()
		else: ui.back()
	elif mode == DRIVE and e.is_action_pressed("g_camera"): var a := ["mid", "far", "hood", "cabin", "near"]; Conf.v.cam = a[(a.find(Conf.v.cam) + 1) % 5]
	elif e is InputEventKey and e.pressed and e.alt_pressed and e.keycode == KEY_ENTER: Conf.v.window = "window" if Conf.v.window != "window" else "borderless"; video.apply_window()

func _stick(a: int) -> float:
	var v := 0.0
	for i in Input.get_connected_joypads(): var q := Input.get_joy_axis(i, a); if absf(q) > absf(v): v = q
	var d: float = Conf.v.dead / 100.0 if a == JOY_AXIS_LEFT_X else .04; return 0.0 if absf(v) <= d else signf(v) * (absf(v) - d) / (1 - d)

var notes := Notes.new()
var _trial := Trial.new() ## kept here: a freed object would drop its coroutine
var auto: Variant = null ## steering for the trial runs: [steer, gas, brake]
func _read() -> Array:
	if auto != null: return auto + [0.0]
	var k := Input.get_action_strength("g_left") - Input.get_action_strength("g_right"); var s := -_stick(JOY_AXIS_LEFT_X); s = signf(s) * pow(absf(s), 1.4); var f: float = .55 + Conf.v.sens / 100.0 * .9
	return [clampf((k + s) * f, -1, 1), maxf(Input.get_action_strength("g_gas"), _stick(JOY_AXIS_TRIGGER_RIGHT)), maxf(Input.get_action_strength("g_brake"), _stick(JOY_AXIS_TRIGGER_LEFT)), Input.get_action_strength("g_hand")]

func _process(raw: float) -> void:
	if not _ready_: return
	var dt := minf(raw, .05); _held = mode == DRIVE and ui.screen == "" and Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT); var want := Input.MOUSE_MODE_CAPTURED if _held else Input.MOUSE_MODE_HIDDEN if ui.screen == "" or _pad else Input.MOUSE_MODE_VISIBLE
	if Input.mouse_mode != want: Input.mouse_mode = want
	if mode == PAUSE or _wait > 0: # new streets are being built
		if _wait > 0:
			city.tick(1, car.x, car.z, 0, 0)
			if city.near_ready(): _wait = 0; props.sync(city.blocks, car.x, car.z); _ver = city.version; crowd.populate(car, 14, 60)
	if mode != PAUSE and _wait <= 0:
		var slow := dt * (.35 if mode == OVER else 1.0); var n := 2 if slow > .026 else 1
		for i in n: _step(slow / n)
		_draw(slow); _veil = maxf(0, _veil - dt * 1.4)
		if mode == OVER: _over_t -= dt; if _over_t <= 0 and ui.screen == "": ui.go("over")
	ui.veil(_veil, "%s  %d%%" % [I18n.t("loading"), int(city.progress() * 100)] if _wait > 0 else ""); if ui.screen == "": ui.gauges.feed(dt, {hp = st.hp, max = st.max, ammo = weapons.ammo, mag = weapons.mag, reload = weapons.reload, reload_time = weapons.reload_time, rocket = weapons.rocket, rocket_time = weapons.rocket_time, has_rocket = weapons.has_rocket, coins = Save.v.coins, gain = st.gain, event = events.state() if mode == DRIVE else {}, yaw = _yaw + _look.x, car = Vector2(car.x, car.z)})
	ui.hud(dt, st, car.speed); var hurt_: float = st.hurt + (.18 + .1 * sin(_time * 6) if mode == DRIVE and st.hp < st.max * .25 else 0.0); ui.film.set_shader_parameter("hurt", hurt_); ui.film.set_shader_parameter("grain", 0.0 if Conf.v.fg != "" else Conf.v.grain / 100.0 * .14); ui.film.set_shader_parameter("vignette", .42 if Conf.v.vignette else 0.0)
	sound.listener = cam.position; var vents := []
	for k: Vector2i in city.blocks:
		for e: Block.Emitter in city.blocks[k].emitters: if e.kind < 2 and e.pos.distance_squared_to(cam.position) < 500 and vents.size() < 3: vents.append(e.pos)
	sound.frame(dt, {tone = car.spec.tone, rpm = car.rpm, gas = car.gas, speed = car.speed, slip = car.slip, rain = fx.rain, wind = .5 + .4 * sin(_time * .31), panic = lerpf(.75, .4, crowd.heat), alive = maxf(0, _over_t / 3.4 - .5) if mode == OVER else 0.0 if mode == PAUSE else 1.0, menu = mode == MENU, danger = st.danger if mode == DRIVE else .2, shut = mode == PAUSE, inside = car.inside, calm = 1.0 if mode == MENU and ui.screen in ["garage", "story"] else 0.0, chase = events.chase() if mode == DRIVE else 0.0}, vents, props.wrecks); sound.horn(mode == DRIVE and Input.is_action_pressed("g_horn"))

func _step(dt: float) -> void:
	var live := mode == DRIVE; var inp: Array = _read() if live else [0.0, 0.0, .22 if mode == OVER and car.speed > .7 else 0.0, 0.0]; var ox := car.x; var oz := car.z; car.assist = Conf.v.assist and not _pad; car.health = st.hp / st.max; car.tick(dt, inp[0], inp[1], inp[2], inp[3])
	if mode != MENU: st.t += dt
	city.tick(dt, car.x, car.z, car.vx * 1.5, car.vz * 1.5)
	if city.version != _ver: _ver = city.version; props.sync(city.blocks, car.x, car.z)
	props.tick(dt, car, fx.wind); crowd.wrecks = props.wrecks; crowd.horn = live and Input.is_action_pressed("g_horn"); crowd.tick(dt, car, mode != MENU); crowd.populate(car, 40, 1); weapons.tick(dt, live); events.tick(dt, live); notes.tick(dt, live)
	if live:
		var d := Vector2(car.x - ox, car.z - oz).length()
		if d < 3:
			st.dist += d; st.score += d * .4 * level()[3]; _cash += d * Save.PAY.km / 1000.0
			if _cash >= 1: _cash -= 1; money(1)
		crowd.heat = clampf(level()[2] + st.t / level()[1], 0, 1); st.safe += dt
		_saved += dt; if _saved > 25: _saved = 0; Save.write()
		_blood *= exp(-dt * .006 * fx.rain); st.far -= dt
		if st.far < 0: st.far = 9 + randf() * 20; _faraway()
		var z := 0.0
		for a in crowd.agents: if a.zombie and not a.dead: z += maxf(0, 1 - Vector2(a.x - car.x, a.z - car.z).length() / 24)
		st.danger = U.damp(st.danger, clampf(z / 4 + (.4 if st.hp < st.max * .3 else 0.0), 0, 1), .7, dt); st.beat -= dt; st.crow -= dt
		if st.hp < st.max * .35 and st.beat < 0: st.beat = .62 + st.hp / st.max * 1.4; sound.here("heart", .9, 1)
		if st.crow < 0: st.crow = 25 + randf() * 40; sound.play("crow", car.x + 20 - randf() * 40, car.z + 25, .5, {bus = "Amb"})
	var hurt_: float = st.hp / st.max; var hood: Array = car.info.lamps
	if hurt_ < .5 and mode != MENU:
		_acc += dt * (18 if hurt_ < .25 else 7)
		while _acc > 1:
			_acc -= 1; fx.add(car.at((randf() - .5) * .7, float(hood[1]) + .25, float(hood[2]) * .72), Vector3(car.vx * .5, 1, car.vz * .5), 2, .3, 1.8, .4, 1)
			if hurt_ < .22: fx.fire(car.at((randf() - .5) * .6, float(hood[1]) + .1, float(hood[2]) * .78), car.vx * .8, car.vz * .8, .42 if mode == DRIVE else .75, .4)
	var sp := absf(car.speed)
	if sp > 6 and car.air == 0 and fx.cover < .5 and randf() < dt * sp * 2.4: fx.add(car.at(car.track if randf() < .5 else -car.track, .12, -car.base * .62), Vector3(car.vx * .45 + randf() - .5, .9, car.vz * .45 + randf() - .5), .55, .25, 1.1 + sp * .03, .08 + fx.wet * .14)
	if car.slip > 2.5 and randf() < dt * 30: fx.add(car.at(car.track if randf() < .5 else -car.track, .12, -car.base / 2), Vector3(car.vx * .3, .7, car.vz * .3), .9, .3, 1.8, .16)
	if mode != OVER and randf() < dt * (3 + inp[1] * 9): fx.add(car.at(car.info.pipe[0], car.info.pipe[1], -float(car.info.pipe[2])), Vector3(car.vx * .6 - sin(car.yaw) * .8, .25, car.vz * .6 - cos(car.yaw) * .8), 1.1, .1, .8, .16)

## Somewhere in the city: gunfire, breaking glass, a scream.
func _faraway() -> void:
	var a := randf() * TAU; var d := 34 + randf() * 20; var x := car.x + sin(a) * d; var z := car.z + cos(a) * d; var k := randf(); var o := {max = 90, bus = "Amb"}
	if k < .5:
		var t := 0.0
		for i in 2 + randi() % 5: sound.later(t, sound.play.bind("shot", x, z, 2.6, o)); t += .16 + randf() * .5
	else: sound.play("glass" if k < .75 else "womanScream" if randf() < .5 else "manScream", x, z, 2.2, o)

func _draw(dt: float) -> void:
	_time += dt; _camera(dt); var f := -cam.basis.z; var d := Vector2(f.x, f.z).normalized(); crowd.cam = cam.position; crowd.cam_dir = d; props.cam = cam.position; props.cam_dir = d; crowd.pose(); events.acts.dress(); fx.tick(dt, cam.position, city.blocks); video.flash(fx.flash); st.hurt = maxf(0, st.hurt - dt * .9)
	car.lights(((.5 if sin(_time * 31) > .3 else .1) if _over_t > 1 else .0) if mode == OVER else 1.0); car.mat.set_shader_parameter("blood", _blood); car.mat.set_shader_parameter("damage", 1 - st.hp / st.max)

var _lean := 0.0; var _spy: Variant = null; var _stay := false ## for test pictures: the head stays turned
func _camera(dt: float) -> void:
	var seated: bool = Conf.v.cam == "cabin" and mode != OVER and mode != MENU; var up := Vector3.UP; cam.near = .1
	if seated != car.inside: car.view(seated)
	car.wipe(dt, fx.rain * (1 - fx.cover)); RenderingServer.global_shader_parameter_set(&"g_car", Vector4(car.x, car.z, sin(car.yaw), cos(car.yaw))); RenderingServer.global_shader_parameter_set(&"g_room", Vector4(car.hw, -car.hl * .9, car.hl * .42, car.y + float(car.info.roof[1])))
	var sp := clampf(absf(car.speed) / 20, 0, 1); var t := city.town; st.shake = maxf(0, st.shake - dt * 2.2); var look: Vector3; cam.fov = float(Conf.v.fov) + sp * 5; var size: float = car.hl / 2.3
	var stick := Vector2(-_stick(JOY_AXIS_RIGHT_X), _stick(JOY_AXIS_RIGHT_Y)) if mode == DRIVE else Vector2.ZERO # looking around: right mouse button or right stick
	if stick.length() > .1: _look = _look.lerp(Vector2(stick.x * PI * .95, stick.y * .8), 1 - exp(-6 * dt))
	elif not _held and not _stay: _look = _look * exp(-4.5 * dt) if _look.length() > .002 else Vector2.ZERO
	if mode == MENU and ui.screen == "garage":
		var a := car.yaw + .66 + sin(_time * .16) * .24 + _orbit; var q := minf(6.4 * size, t.ray(car.x, car.z, sin(a), cos(a), 11) - .4); cam.position = Vector3(car.x + sin(a) * q, 1.9 * size, car.z + cos(a) * q); cam.fov = 52; look = Vector3(car.x + cos(a) * q * .30, .80 * size, car.z - sin(a) * q * .30); _cam_ready = false
	elif mode == MENU:
		var a := car.yaw + PI + 2.55 + sin(_time * .11) * .35; var q := minf(6 * size, t.ray(car.x, car.z, sin(a), cos(a), 8) - .5); cam.position = Vector3(car.x + sin(a) * q, 1.05 * size, car.z + cos(a) * q); look = Vector3(car.x - cos(a) * -1.7, .95 * size, car.z + sin(a) * -1.7); _yaw = a + PI; _cam_ready = false
	elif Conf.v.cam == "cabin" and mode != OVER:
		if not _cam_ready: _yaw = car.yaw; _cam_ready = true
		_lean = U.damp(_lean, car.steer * .5, 5, dt); cam.fov += 8; cam.near = .04; _yaw = car.yaw; cam.transform = car.eye(dt, Vector2(_lean + clampf(_look.x, -2.5, 2.5), clampf(_look.y, -.7, .7))); var f := -cam.basis.z; look = cam.position + f * 10; up = cam.basis.y
	elif Conf.v.cam == "hood" and mode != OVER:
		var e: Array = car.spec.hood; cam.position = car.at(0, e[0], e[1]); var a := car.steer * .3 + _look.x; look = car.at(sin(a) * 12 + float(0), float(e[0]) - .27 - _look.y * 9, float(e[1]) + cos(a) * 11.3); _yaw = car.yaw; _cam_ready = true
	else:
		if not _cam_ready: _yaw = car.yaw; _cam_ready = true
		_yaw += U.angle_diff(car.yaw, _yaw) * (1 - exp(-(2.0 if car.speed < -1.5 else 4.2) * dt)); var zoom: float = float({near = .72, far = 1.2}.get(Conf.v.cam, 1.0)) * lerpf(1, size, .8); var far := (7.8 + sp * 1.4) * zoom; var high := 5.2 * zoom + sp * .5; var y0 := car.y + .9
		var turned := clampf(_look.length() * 1.6, 0, 1); var arm := Vector2(far, high - .9).length(); var el := clampf(atan2(high - .9, far) + _look.y, .04, 1.4); far = arm * cos(el); high = .9 + arm * sin(el); var a := _yaw + _look.x; var bx := -sin(a); var bz := -cos(a); var w := minf(far, t.ray(car.x, car.z, bx, bz, far + 1) - .4)
		if _look.length() > .04: # looking aside: keep corners, awnings and balconies out of the way, and come back out gently
			for q: float in [-.12, .12]: w = minf(w, t.ray(car.x, car.z, -sin(a + q), -cos(a + q), far + 1) - 1.5)
			w = maxf(1.6, w)
		_arm = w if w < _arm or _look == Vector2.ZERO else U.damp(_arm, w, 5, dt); w = minf(w, _arm)
		var h := high + (far - w) * .35; var p := t.collide(Vector2(car.x + bx * w, car.z + bz * w), .35, car.y + h - .6); var y := car.y + h; var top := INF
		for i in 6: var k := lerpf(-.35, 1.0, i / 5.0); top = minf(top, t.ceiling(car.x + (p.x - car.x) * k, car.z + (p.y - car.z) * k, car.y))
		_roof = U.damp(_roof, 1.0 if top < INF else 0.0, 9, dt) # duck under bridges and into tunnels
		if top < INF: y = minf(y, top - .5); p = Vector2(car.x, car.z).lerp(p, .86)
		else: y = maxf(y, t.ground(p.x, p.y, 99) + .6)
		var to := Vector3(p.x, y, p.y); var follow := U.damp(cam.position.y, to.y, 14.0 if top < INF else 7.0, dt)
		if _intro > 0: _intro = maxf(0, _intro - dt * .8); var e := _intro * _intro * (3 - 2 * _intro); cam.position = cam.position.lerp(to, 1 - e * .985)
		else: cam.position = Vector3(to.x, minf(follow, top - .3) if t.ceiling(p.x, p.y, car.y) < INF else follow, to.z)
		var ahead := (4.6 + sp * 2.5) * (1 - turned); look = Vector3(car.x - bx * ahead, lerpf(y0, car.y + 1.3, turned), car.z - bz * ahead); if _roof > .01: look.y += _roof * .5
	fx.cover = U.damp(fx.cover, 1.0 if t.ceiling(cam.position.x, cam.position.z, cam.position.y - 1.5) < INF else 0.0, 8, dt)
	if mode != MENU: var s: float = (st.shake * st.shake * .16 + sp * sp * .005) * Conf.v.shake / 100.0; var q := _time * 34; cam.position += Vector3(sin(q) * s, sin(q * 1.31 + 2) * s, 0); look.y += sin(q * .9) * s * 1.5
	_show[0].visible = mode == MENU and ui.screen == "garage"; _show[1].visible = _show[0].visible; cam.look_at(look, up)
	if _spy: cam.look_at_from_position(_spy[0], _spy[1])
	if _show[0].visible:
		var s := cam.basis.x; var c := Vector3(car.x, 1, car.z); _show[0].look_at_from_position(cam.position - s * 2.6 * size + Vector3(0, 2.2, 0), c); _show[1].look_at_from_position(c - (cam.position - c) * .9 + s * 3 * size + Vector3(0, 3.4, 0), c)
