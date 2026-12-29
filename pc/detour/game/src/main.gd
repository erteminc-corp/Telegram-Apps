extends Node3D
## The game itself: rules, camera, what happens when things meet.

const HARD := {easy = [.6, 360.0, 0.0, 1.0], normal = [1.0, 240.0, 0.0, 1.0], hard = [1.5, 140.0, .2, 4.0 / 3]} ## damage, seconds to full heat, heat at the start, points
enum { MENU, DRIVE, PAUSE, OVER }

var mode := MENU
var video := Video.new(); var sound := Sound.new(); var ui := Ui.new(); var city := City.new(); var car := Car.new(); var crowd := Crowd.new(); var props := Props.new(); var fx := Fx.new(); var cam := Camera3D.new()
var st := {}
var _ver := -1; var _road := MeshInstance3D.new(); var _time := 0.0; var _yaw := 0.0; var _cam_ready := false; var _intro := 0.0; var _acc := 0.0; var _pad := false; var _ready_ := false; var _blood := 0.0; var _wait := 0.0; var _veil := 1.0; var _over_t := 0.0; var _was_max := 0

func _tex(n: String) -> Texture2D: return load("res://textures/%s.png" % n)

func _mat(shader: String, params := {}) -> ShaderMaterial:
	var m := ShaderMaterial.new(); m.shader = load("res://shaders/%s.gdshader" % shader)
	for k: String in params: m.set_shader_parameter(k, params[k])
	return m

func _ready() -> void:
	get_viewport().disable_3d = true; Conf.read(); I18n.use(Conf.v.lang); get_tree().auto_accept_quit = false; process_mode = Node.PROCESS_MODE_ALWAYS; var noise := _tex("noise"); add_child(video); video.setup(noise); add_child(ui); ui.setup(video); video.apply_window(); get_window().size_changed.connect(_scale); _scale(); ui.veil(1, I18n.t("loading")); await get_tree().process_frame; await get_tree().process_frame
	var mats := {shadow = _mat("shadow"), glass = _mat("glass", {noise_tex = noise}), detail = _mat("detail", {noise_tex = noise}), sign = _mat("sign", {noise_tex = noise, atlas = _tex("signs")}), paint = _mat("paint", {noise_tex = noise}), paving = _mat("ground", {noise_tex = noise, tex_c = _tex("paving_c"), tex_n = _tex("paving_n"), tile = 3.0, puddles = .55, base = Vector3(.62, .62, .62), tinted = true})}
	mats.metal = mats.detail
	for k: String in ["brick", "plaster", "concrete"]: mats[k] = _mat("wall", {noise_tex = noise, tex_c = _tex(k + "_c"), tex_n = _tex(k + "_n")})
	city.setup(mats); add_child(city); var plane := PlaneMesh.new(); plane.size = Vector2(420, 420); _road.mesh = plane; _road.material_override = _mat("ground", {noise_tex = noise, tex_c = _tex("asphalt_c"), tex_n = _tex("asphalt_n"), tile = 2.6, base = Vector3(.50, .50, .51)}); _road.gi_mode = GeometryInstance3D.GI_MODE_STATIC; _road.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; add_child(_road)
	car.setup(Models.car(), noise, _tex("beam")); add_child(car); crowd.setup(Models.people(load("res://shaders/people.gdshader"), noise)); add_child(crowd); props.setup(noise); add_child(props); fx.sky = video.sky_mat; fx.setup(noise, _tex("blood")); add_child(fx); add_child(sound); sound.setup(); cam.near = .1; cam.far = 400; add_child(cam); cam.make_current()
	for n in car.find_children("*", "MeshInstance3D", true, false): n.layers = 2
	_wire(); _actions(); reset(); sound.volumes(); video.apply(city, crowd, props, fx, car); car.paint(Conf.v.paint); fx.weather = Conf.v.weather
	if OS.is_debug_build(): print("set up ", Time.get_ticks_msec())
	while not city.near_ready(): city.tick(1, car.x, car.z, 0, 0); await get_tree().process_frame
	crowd.populate(car, 14, 60); _ready_ = true; get_viewport().disable_3d = false; var args := OS.get_cmdline_user_args(); var i := args.find("--smoke"); var j := args.find("--shots")
	if i >= 0: _trial.smoke(self, args[i + 1])
	elif j >= 0: _trial.shots(self, args[j + 1])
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
	ui.start.connect(start); ui.resume.connect(resume); ui.home.connect(func() -> void: reset(); mode = MENU; _veil = 1; ui.go("menu")); ui.exit.connect(_quit); ui.restart.connect(func() -> void: Conf.write(); OS.set_restart_on_exit(true, OS.get_cmdline_args()); _quit()); ui.sound.connect(func(n: String) -> void: sound.here(n, 1, 1, "Ui")); ui.changed.connect(_setting)
	car.crashed.connect(func(i: float, x: float, z: float) -> void:
		sound.play("crash", x, z, clampf(i / 9, .15, 1), {gap = .2}); sound.play("thud", x, z, clampf(i / 8, .1, 1), {gap = .1}); shake(clampf(i / 10, 0, 1))
		if i > 3: fx.sparks(Vector3(x, .7, z), mini(30, int(i * 3)), car.vx, car.vz); rumble(clampf(i / 12, .2, 1), .25)
		if i > 5: sound.play("glass", x, z, clampf(i / 14, .3, .9), {gap = .8})
		if i > 4: hurt((i - 4) * 1.05))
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
	props.lamp_hit.connect(func(x: float, z: float) -> void: sound.play("crash", x, z, .8); sound.play("metal", x, z, .8, {rate = .7}); fx.sparks(Vector3(x, 2.6, z), 34, car.vx, car.vz); shake(.8); hurt(2); rumble(.8, .3))
	props.wreck_hit.connect(func(s: float, w: Props.Wreck, x: float, z: float) -> void:
		sound.play("crash", x, z, clampf(s / 11, .25, 1)); fx.sparks(Vector3(x, .7, z), mini(30, int(s * 3)), car.vx, car.vz); shake(clampf(s / 11, .2, 1)); rumble(.6, .2)
		if s > 4: hurt((s - 4) * .9)
		if w.armed and s > 2.5: w.armed = false; w.alarm = 12 + randf() * 14)
	crowd.hit.connect(func(a: Crowd.Agent, s: float) -> void:
		var g := clampf(s / 11, .35, 1); sound.play("flesh", a.x, a.z, g * 1.1); car.shove(.955); shake(.45)
		if Conf.v.blood: fx.splat(Vector3(a.x, .9, a.z), car.vx * .7, car.vz * .7, 12); _blood = minf(1, _blood + .07)
		if mode != DRIVE: return
		rumble(.7, .2)
		if a.zombie: st.kills += 1; st.score += 25 * level()[3]; hurt(.5)
		else: st.civ += 1; st.score = maxf(0, st.score - 100); ui.toast(I18n.t("human")); sound.play("manHit" if a.male else "womanScream", a.x, a.z))
	crowd.scream.connect(func(a: Crowd.Agent, caught: bool) -> void: sound.play("manScream" if a.male else "womanScream", a.x, a.z, 1.15 if caught else .85, {gap = .35, rate = .9 + a.seed01 * .22}))
	crowd.groan.connect(func(a: Crowd.Agent, attack: bool) -> void: sound.play("zombieAttack" if attack else "zombie", a.x, a.z, .95 if attack else .75, {gap = .25, rate = .82 + a.seed01 * .4}))
	crowd.claw.connect(func(a: Crowd.Agent) -> void: sound.play("metal", a.x, a.z, .4, {rate = .6 + randf() * .2}); hurt(1.5); shake(.2))
	crowd.step.connect(func(a: Crowd.Agent) -> void: sound.play("step", a.x, a.z, .55, {gap = .07, max = 24}))
	crowd.turned.connect(func(a: Crowd.Agent) -> void: sound.play("zombieAttack", a.x, a.z, .9))
	fx.thunder.connect(func(d: float, near: float) -> void: sound.later(d, func() -> void: sound._last.erase("thunder"); sound.here("thunder", .35 + near * .65, .85 + randf() * .25, "Amb")))

func _setting(k: String) -> void:
	if k in ["window", "size", "screen", "vsync", "cap"]: video.apply_window()
	elif k == "keys": _actions()
	elif k in ["master", "music", "sfx", "voice", "amb", "ui", "night", "device"]:
		sound.volumes()
		if k == "voice": sound.here("womanScream", .5, 0, "VoiceNear")
		elif k == "sfx": sound.here("crash", .4)
	elif k == "paint": car.paint(Conf.v.paint)
	elif k == "weather": fx.weather = Conf.v.weather
	elif k in ["preset", "up", "quality", "sharp", "scale", "aa", "fg", "mult", "latency", "shadow", "gi", "ao", "ssr", "fog", "far", "crowd", "parts", "detail", "tex", "bloom", "bright"]: video.apply(city, crowd, props, fx, car)
	elif k == "blood" and not Conf.v.blood: _blood = 0

func rumble(k: float, sec: float) -> void:
	if _pad and Conf.v.vib > 0:
		for i in Input.get_connected_joypads(): Input.start_joy_vibration(i, k * Conf.v.vib / 100.0 * .6, k * Conf.v.vib / 100.0, sec)
func shake(k: float) -> void: st.shake = maxf(st.shake, k)
func hurt(v: float) -> void:
	if mode != DRIVE: return
	st.hp -= v * level()[0]; st.hurt = minf(1, st.hurt + v * .05); st.safe = 0.0
	if st.hp <= 0: finish()

func reset() -> void:
	st = {hp = 100.0, score = 0.0, dist = 0.0, kills = 0, civ = 0, t = 0.0, hurt = 0.0, safe = 0.0, shake = 0.0, far = 9.0, beat = 0.0, danger = 0.0, crow = 20.0}; city.restart(randi() % 1000000); var t := city.town
	for o: Variant in [car, crowd, props, fx, sound]: o.town = t
	props.clear(); crowd.clear(); fx.clear(); car.reset(t.x_street(0, 0), t.z_street(0) + 24); car.x = t.collide(Vector2(car.x, car.z), 1.2).x; _blood = 0; crowd.heat = level()[2]; _cam_ready = false; _wait = 1; _ver = -1

func start() -> void:
	if st.t > 0: reset(); _veil = 1
	mode = DRIVE; _intro = 1; ui.go(""); ui.toast(I18n.t("hint_pad") if _pad else _keys(I18n.t("hint_keys")), 6); sound.later(.2, func() -> void: sound.here("boom", .6, 1, "Amb"))

func _keys(s: String) -> String:
	for k: String in Conf.KEYS: s = s.replace("{%s}" % k, Ui.key_name(k))
	return s

func pause() -> void:
	if mode == DRIVE: mode = PAUSE; ui.stats = {score = int(st.score)}; ui.go("pause")
func resume() -> void: mode = DRIVE; ui.go("")
func finish() -> void:
	mode = OVER; _over_t = 1.6; sound.here("crash", 1); rumble(1, .6); var rec: bool = int(st.score) > Conf.v.best; ui.stats = {score = int(st.score), dist = st.dist, t = st.t, kills = st.kills, civ = st.civ, record = rec}
	if rec: Conf.v.best = int(st.score); Conf.write()

func _quit() -> void: Conf.write(); get_tree().quit()

func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST: _quit()
	elif what == NOTIFICATION_APPLICATION_FOCUS_OUT and _ready_:
		if Conf.v.idle and not OS.get_cmdline_user_args().has("--smoke"): pause()
		if Conf.v.mute: AudioServer.set_bus_mute(0, true)
	elif what == NOTIFICATION_APPLICATION_FOCUS_IN: AudioServer.set_bus_mute(0, false)

func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventJoypadButton or (e is InputEventJoypadMotion and absf(e.axis_value) > .4): _pad = true
	elif e is InputEventKey: _pad = false
	if e.is_action_pressed("g_pause") or (ui.screen != "" and e.is_action_pressed("ui_cancel")):
		if mode == DRIVE: pause()
		else: ui.back()
	elif mode == DRIVE and e.is_action_pressed("g_camera"): var a := ["near", "mid", "far", "hood"]; Conf.v.cam = a[(a.find(Conf.v.cam) + 1) % 4]
	elif e is InputEventKey and e.pressed and e.alt_pressed and e.keycode == KEY_ENTER: Conf.v.window = "window" if Conf.v.window != "window" else "borderless"; video.apply_window()

func _stick(a: int) -> float:
	var v := 0.0
	for i in Input.get_connected_joypads(): var q := Input.get_joy_axis(i, a); if absf(q) > absf(v): v = q
	var d: float = Conf.v.dead / 100.0 if a == JOY_AXIS_LEFT_X else .04; return 0.0 if absf(v) <= d else signf(v) * (absf(v) - d) / (1 - d)

var _trial := Trial.new() ## kept here: a freed object would drop its coroutine
var auto: Variant = null ## steering for the trial runs: [steer, gas, brake]
func _read() -> Array:
	if auto != null: return auto + [0.0]
	var k := Input.get_action_strength("g_left") - Input.get_action_strength("g_right"); var s := -_stick(JOY_AXIS_LEFT_X); s = signf(s) * pow(absf(s), 1.4); var f: float = .55 + Conf.v.sens / 100.0 * .9
	return [clampf((k + s) * f, -1, 1), maxf(Input.get_action_strength("g_gas"), _stick(JOY_AXIS_TRIGGER_RIGHT)), maxf(Input.get_action_strength("g_brake"), _stick(JOY_AXIS_TRIGGER_LEFT)), Input.get_action_strength("g_hand")]

func _process(raw: float) -> void:
	if not _ready_: return
	var dt := minf(raw, .05); Input.mouse_mode = Input.MOUSE_MODE_HIDDEN if ui.screen == "" or _pad else Input.MOUSE_MODE_VISIBLE
	if mode == PAUSE or _wait > 0: # new streets are being built
		if _wait > 0:
			city.tick(1, car.x, car.z, 0, 0)
			if city.near_ready(): _wait = 0; props.sync(city.blocks, car.x, car.z); _ver = city.version; crowd.populate(car, 14, 60)
	if mode != PAUSE and _wait <= 0:
		var slow := dt * (.35 if mode == OVER else 1.0); var n := 2 if slow > .026 else 1
		for i in n: _step(slow / n)
		_draw(slow); _veil = maxf(0, _veil - dt * 1.4)
		if mode == OVER: _over_t -= dt; if _over_t <= 0 and ui.screen == "": ui.go("over")
	ui.veil(_veil, I18n.t("loading") if _wait > 0 else ""); ui.hud(dt, st, car.speed); var hurt_: float = st.hurt + (.18 + .1 * sin(_time * 6) if mode == DRIVE and st.hp < 25 else 0.0); ui.film.set_shader_parameter("hurt", hurt_); ui.film.set_shader_parameter("grain", 0.0 if Conf.v.fg != "" else Conf.v.grain / 100.0 * .14); ui.film.set_shader_parameter("vignette", .42 if Conf.v.vignette else 0.0)
	sound.listener = cam.position; var vents := []
	for k: Vector2i in city.blocks:
		for e: Block.Emitter in city.blocks[k].emitters: if e.kind < 2 and e.pos.distance_squared_to(cam.position) < 500 and vents.size() < 3: vents.append(e.pos)
	sound.frame(dt, {rpm = car.rpm, gas = car.gas, speed = car.speed, slip = car.slip, rain = fx.rain, wind = .5 + .4 * sin(_time * .31), panic = lerpf(.75, .4, crowd.heat), alive = .25 if mode == OVER else 0.0 if mode == PAUSE else 1.0, menu = mode == MENU, danger = st.danger if mode == DRIVE else .2, shut = mode == PAUSE}, vents, props.wrecks); sound.horn(mode == DRIVE and Input.is_action_pressed("g_horn"))

func _step(dt: float) -> void:
	var live := mode == DRIVE; var inp: Array = _read() if live else [0.0, 0.0, .4 if mode == OVER and car.speed > .7 else 0.0, 0.0]; var ox := car.x; var oz := car.z; car.assist = Conf.v.assist and not _pad; car.tick(dt, inp[0], inp[1], inp[2], inp[3])
	if mode != MENU: st.t += dt
	city.tick(dt, car.x, car.z, car.vx * 1.5, car.vz * 1.5)
	if city.version != _ver: _ver = city.version; props.sync(city.blocks, car.x, car.z)
	props.tick(dt, car, fx.wind); crowd.wrecks = props.wrecks; crowd.horn = live and Input.is_action_pressed("g_horn"); crowd.tick(dt, car, mode != MENU); crowd.populate(car, 40, 1)
	if live:
		var d := Vector2(car.x - ox, car.z - oz).length()
		if d < 3: st.dist += d; st.score += d * .4 * level()[3]
		crowd.heat = clampf(level()[2] + st.t / level()[1], 0, 1); st.safe += dt
		if st.safe > 6 and st.hp < 100: st.hp = minf(100, st.hp + dt * 1.1)
		_blood *= exp(-dt * .006 * fx.rain); st.far -= dt
		if st.far < 0: st.far = 9 + randf() * 20; _faraway()
		var z := 0.0
		for a in crowd.agents: if a.zombie and not a.dead: z += maxf(0, 1 - Vector2(a.x - car.x, a.z - car.z).length() / 24)
		st.danger = U.damp(st.danger, clampf(z / 4 + (.4 if st.hp < 30 else 0.0), 0, 1), .7, dt); st.beat -= dt; st.crow -= dt
		if st.hp < 35 and st.beat < 0: st.beat = .62 + st.hp * .014; sound.here("heart", .9, 1)
		if st.crow < 0: st.crow = 25 + randf() * 40; sound.play("crow", car.x + 20 - randf() * 40, car.z + 25, .5, {bus = "Amb"})
	if st.hp < 45 and mode != MENU:
		_acc += dt * (14 if st.hp < 20 else 6)
		while _acc > 1: _acc -= 1; fx.add(car.at((randf() - .5) * .7, 1.15, 1.6), Vector3(car.vx * .5, 1, car.vz * .5), 2, .3, 1.8, .4, 1)
	var sp := absf(car.speed)
	if sp > 6 and randf() < dt * sp * 2.4: fx.add(car.at(.8 if randf() < .5 else -.8, .12, -1.75), Vector3(car.vx * .45 + randf() - .5, .9, car.vz * .45 + randf() - .5), .55, .25, 1.1 + sp * .03, .08 + fx.wet * .14)
	if car.slip > 2.5 and randf() < dt * 30: fx.add(car.at(.8 if randf() < .5 else -.8, .12, -1.4), Vector3(car.vx * .3, .7, car.vz * .3), .9, .3, 1.8, .16)
	if randf() < dt * (3 + inp[1] * 9): fx.add(car.at(-.62, .36, -2.45), Vector3(car.vx * .6 - sin(car.yaw) * .8, .25, car.vz * .6 - cos(car.yaw) * .8), 1.1, .1, .8, .16)

## Somewhere in the city: gunfire, breaking glass, a scream.
func _faraway() -> void:
	var a := randf() * TAU; var d := 34 + randf() * 20; var x := car.x + sin(a) * d; var z := car.z + cos(a) * d; var k := randf(); var o := {max = 90, bus = "Amb"}
	if k < .5:
		var t := 0.0
		for i in 2 + randi() % 5: sound.later(t, sound.play.bind("shot", x, z, 2.6, o)); t += .16 + randf() * .5
	else: sound.play("glass" if k < .75 else "womanScream" if randf() < .5 else "manScream", x, z, 2.2, o)

func _draw(dt: float) -> void:
	_time += dt; _camera(dt); var f := -cam.basis.z; var d := Vector2(f.x, f.z).normalized(); crowd.cam = cam.position; crowd.cam_dir = d; props.cam = cam.position; props.cam_dir = d; crowd.pose(); fx.tick(dt, cam.position, city.blocks); video.flash(fx.flash); st.hurt = maxf(0, st.hurt - dt * .9)
	car.lights((.5 if sin(_time * 31) > .3 else .1) if mode == OVER else 1.0); car.mat.set_shader_parameter("blood", _blood); car.mat.set_shader_parameter("damage", 1 - st.hp / 100.0); _road.position = Vector3(roundf(car.x), 0, roundf(car.z))

func _camera(dt: float) -> void:
	var sp := clampf(absf(car.speed) / 20, 0, 1); var t := city.town; st.shake = maxf(0, st.shake - dt * 2.2); var look: Vector3; cam.fov = float(Conf.v.fov) + sp * 5
	if mode == MENU:
		var a := car.yaw + PI + 2.55 + sin(_time * .11) * .35; var q := minf(6, t.ray(car.x, car.z, sin(a), cos(a), 7) - .5); cam.position = Vector3(car.x + sin(a) * q, 1.05, car.z + cos(a) * q); look = Vector3(car.x - cos(a) * -1.7, .95, car.z + sin(a) * -1.7); _yaw = a + PI; _cam_ready = false
	elif Conf.v.cam == "hood" and mode != OVER:
		cam.position = car.at(0, 1.42, .75); look = car.at(car.steer * 4, 1.15, 12); _yaw = car.yaw; _cam_ready = true
	else:
		if not _cam_ready: _yaw = car.yaw; _cam_ready = true
		_yaw += U.angle_diff(car.yaw, _yaw) * (1 - exp(-(2.0 if car.speed < -1.5 else 4.2) * dt)); var zoom: float = {near = .72, far = 1.2}.get(Conf.v.cam, 1.0); var far := (7.8 + sp * 1.4) * zoom; var bx := -sin(_yaw); var bz := -cos(_yaw); var w := minf(far, t.ray(car.x, car.z, bx, bz, far + 1) - .4); var h := 5.2 * zoom + sp * .5 + (far - w) * .35; var p := t.collide(Vector2(car.x + bx * w, car.z + bz * w), .35); var to := Vector3(p.x, h, p.y)
		if _intro > 0: _intro = maxf(0, _intro - dt * .8); var e := _intro * _intro * (3 - 2 * _intro); cam.position = cam.position.lerp(to, 1 - e * .985)
		else: cam.position = Vector3(to.x, U.damp(cam.position.y, to.y, 6, dt), to.z)
		look = Vector3(car.x - bx * (4.6 + sp * 2.5), .9, car.z - bz * (4.6 + sp * 2.5))
	if mode != MENU: var s: float = (st.shake * st.shake * .16 + sp * sp * .005) * Conf.v.shake / 100.0; var q := _time * 34; cam.position += Vector3(sin(q) * s, sin(q * 1.31 + 2) * s, 0); look.y += sin(q * .9) * s * 1.5
	cam.look_at(look)
