class_name Sound
extends Node3D
## Mixer: voices placed in space, layered engine, weather, music that tightens with danger.

const RPM := [800.0, 1250.0, 1850.0, 2600.0, 3400.0, 4400.0]
const LOOPS := ["rain", "wind", "panic", "skid", "roll", "spray", "roof"]
const VOICES := ["manScream", "womanScream", "manHit", "zombie", "zombieAttack", "giant", "roar", "moan"]

var town: Town
var listener := Vector3.ZERO
var _clips := {}
var _pool: Array[AudioStreamPlayer3D] = []
var _flat: Array[AudioStreamPlayer] = []
var _loops := {}
var _engine: Array[AudioStreamPlayer] = []
var _music := AudioStreamPlayer.new(); var _sync := AudioStreamSynchronized.new()
var _last := {}; var _pick := {}
var _steam: Array[AudioStreamPlayer3D] = []; var _alarms: Array[AudioStreamPlayer3D] = []; var _far: AudioStreamPlayer3D; var _horn := AudioStreamPlayer.new()
var _danger_low: AudioEffectLowPassFilter; var _limit: AudioEffectCompressor; var _muffle: AudioEffectLowPassFilter
var _g := {}
var _far_t := 25.0; var _night := 12.0; var _bell := 90.0
var _guns: Array[AudioStreamPlayer] = []; var _gun := 0; var _fire := 0.0; var _burst := 0; var _calm := AudioStreamPlayer.new(); var _chase := AudioStreamPlayer.new()

func _bus(name: String, to: String, effects: Array = []) -> void:
	var i := AudioServer.bus_count; AudioServer.add_bus(i); AudioServer.set_bus_name(i, name); AudioServer.set_bus_send(i, to)
	for e: AudioEffect in effects: AudioServer.add_bus_effect(i, e)

static func _low(hz: float) -> AudioEffectLowPassFilter:
	var f := AudioEffectLowPassFilter.new(); f.cutoff_hz = hz; f.resonance = .5; return f

static func _street(wet: float) -> AudioEffectReverb:
	var r := AudioEffectReverb.new(); r.room_size = .72; r.damping = .45; r.spread = 1; r.hipass = .12; r.dry = 1 - wet * .35; r.wet = wet; r.predelay_msec = 45; r.predelay_feedback = .25; return r

func _load(n: String) -> AudioStream:
	return load("res://audio/%s.ogg" % n)

func _loop(n: String) -> AudioStream:
	var s: AudioStreamOggVorbis = _load(n); s.loop = true; return s

func setup() -> void:
	_limit = AudioEffectCompressor.new(); _limit.threshold = -8; _limit.ratio = 1.15; _limit.attack_us = 4000; _limit.release_ms = 220; var hard := AudioEffectHardLimiter.new(); hard.ceiling_db = -.6; AudioServer.add_bus_effect(0, _limit); AudioServer.add_bus_effect(0, hard)
	_muffle = _low(20000); _danger_low = _low(1800); _bus("Game", "Master", [_muffle]); _bus("Music", "Master", [_danger_low]); _bus("Ui", "Master"); _bus("Sfx", "Game"); _bus("Voice", "Game"); _bus("Amb", "Game")
	var eq := AudioEffectEQ6.new()
	for q: Array in [[0, -6], [1, 5], [2, 3], [3, 2], [4, 1], [5, -2]]: eq.set_band_gain_db(q[0], q[1])
	var bite := AudioEffectEQ6.new() # less rumble, more crack: that is what small speakers and laptops can play
	for q: Array in [[0, -8], [1, -4], [2, 1], [3, 5], [4, 7], [5, 5]]: bite.set_band_gain_db(q[0], q[1])
	_bus("Motor", "Sfx", [eq]); _bus("Gun", "Sfx", [bite, _street(.12)]); _bus("Score", "Music")
	for b: String in ["Sfx", "Voice", "Amb"]: _bus(b + "Near", b, [_street(.16)]); _bus(b + "Far", b, [_street(.55)]); _bus(b + "Corner", b, [_low(1100), _street(.7)])
	var meta: Dictionary = Models.json("res://audio/audio.json")
	for k: String in meta.clips:
		var a := []
		for i in int(meta.clips[k]): a.append(_load("%s_%d" % [k, i]))
		_clips[k] = a
	for i in 30: var p := AudioStreamPlayer3D.new(); p.attenuation_model = AudioStreamPlayer3D.ATTENUATION_DISABLED; p.panning_strength = 1.1; add_child(p); _pool.append(p)
	for i in 16: var p := AudioStreamPlayer.new(); add_child(p); _flat.append(p)
	for i in 5: var p := AudioStreamPlayer.new(); p.bus = "Gun"; add_child(p); _guns.append(p)
	for q: Array in [[_calm, "music_calm"], [_chase, "music_chase"]]: q[0].stream = _loop(q[1]); q[0].bus = "Score"; q[0].volume_db = -80; add_child(q[0]); q[0].play()
	for n: String in LOOPS: var p := AudioStreamPlayer.new(); p.stream = _loop(n); p.volume_db = -80; p.bus = "Amb" if n in ["rain", "wind", "panic", "roof"] else "Sfx"; add_child(p); p.play(); _loops[n] = p
	for i in 6: var p := AudioStreamPlayer.new(); p.stream = _loop("engine%d" % i); p.volume_db = -80; p.bus = "Motor"; add_child(p); p.play(); _engine.append(p)
	for i in 3: _steam.append(_place("steam", "AmbNear", 5)); _alarms.append(_place("alarm", "SfxFar", 9))
	_far = _place("siren", "AmbCorner", 40); _horn.stream = _loop("horn"); _horn.bus = "SfxNear"; add_child(_horn)
	_sync.stream_count = 2; _sync.set_sync_stream(0, _loop("music")); _sync.set_sync_stream(1, _loop("music_danger")); _sync.set_sync_stream_volume(1, -60); _music.stream = _sync; _music.bus = "Music"; add_child(_music); _music.play()

func _place(n: String, bus: String, unit: float) -> AudioStreamPlayer3D:
	var p := AudioStreamPlayer3D.new(); p.stream = _loop(n); p.bus = bus; p.unit_size = unit; p.max_distance = unit * 14; p.attenuation_model = AudioStreamPlayer3D.ATTENUATION_INVERSE_DISTANCE; add_child(p); return p

func volumes() -> void:
	for q: Array in [["Master", "master"], ["Music", "music"], ["Sfx", "sfx"], ["Voice", "voice"], ["Amb", "amb"], ["Ui", "ui"]]: AudioServer.set_bus_volume_db(AudioServer.get_bus_index(q[0]), linear_to_db(pow(Conf.v[q[1]] / 100.0, 1.6) + 1e-5))
	# the engine cuts by 2.08 * (1 - 1 / ratio) dB for each dB over the threshold: above a ratio of 1.9 loud sounds end up quieter than soft ones
	_limit.threshold = -26.0 if Conf.v.night else -8.0; _limit.ratio = 1.5 if Conf.v.night else 1.15; _limit.gain = 9.0 if Conf.v.night else 0.0
	if Conf.v.device in AudioServer.get_output_device_list() and AudioServer.output_device != Conf.v.device: AudioServer.output_device = Conf.v.device

func _choose(k: String, i: int) -> AudioStream:
	if k not in _clips: var one: AudioStreamOggVorbis = _load(k).duplicate(); one.loop = false; _clips[k] = [one] # a loop, played once
	var a: Array = _clips[k]
	if i >= 0: return a[i % a.size()]
	var n: int = 0 if a.size() == 1 else (int(_pick.get(k, 0)) + 1 + randi() % (a.size() - 1)) % a.size(); _pick[k] = n; return a[n]

## One-shot on the car itself or in the menu.
func here(k: String, gain := 1.0, rate := 0.0, bus := "SfxNear") -> void:
	for p in _flat:
		if not p.playing: p.stream = _choose(k, -1); p.volume_db = linear_to_db(gain); p.pitch_scale = rate if rate > 0 else .95 + randf() * .1; p.bus = bus; p.play(); return

## The gun on the roof. It has players of its own, so nothing can crowd it out, and the rest steps back while it fires.
func gun(rate := 1.0) -> void:
	var p := _guns[_gun % 4]; _gun += 1; _burst += 1; _fire = 1; p.stream = _choose("mgun", -1); p.volume_db = -.5; p.pitch_scale = rate * (.96 + randf() * .08); p.play()
	if randf() < .5: later(.35 + randf() * .3, func() -> void: here("casing", .16, .85 + randf() * .3))

## One-shot at a place in the town. Round a corner it turns dull and mostly echo.
func play(k: String, x: float, z: float, gain := 1.0, o := {}) -> void:
	var now := Time.get_ticks_msec() / 1000.0
	if now - float(_last.get(k, -9)) < float(o.get("gap", .05)): return
	var d := Vector2(x - listener.x, z - listener.z).length()
	if d > float(o.get("max", 60)): return
	var g := gain / (1 + pow(d / 9, 1.7)); var kind: String = o.get("bus", "Voice" if k in VOICES else "Sfx"); var where := "Far" if d > 22 else "Near"
	if d > 5 and town.ray(listener.x, listener.z, (x - listener.x) / d, (z - listener.z) / d, d) < d - 1: g *= .7; where = "Corner"
	if g < .012: return
	for p in _pool:
		if p.playing: continue
		_last[k] = now; p.stream = _choose(k, o.get("i", -1)); p.bus = kind + where; p.volume_db = linear_to_db(g); p.pitch_scale = o.get("rate", .93 + randf() * .14); p.attenuation_filter_cutoff_hz = 20500; p.position = Vector3(x, 1.4, z); p.play(); return

func later(sec: float, f: Callable) -> void:
	get_tree().create_timer(sec, false).timeout.connect(f)

func horn(on: bool) -> void:
	if on != _horn.playing: _horn.playing = on

func _to(n: String, p: Node, v: float, k: float, dt: float) -> void:
	var g := U.damp(_g.get(n, 0.0), v, k, dt); _g[n] = g; p.volume_db = linear_to_db(g + 1e-5)

## s: rpm gas speed slip rain wind panic alive menu danger shut
func frame(dt: float, s: Dictionary, vents: Array, wrecks: Array) -> void:
	var m: float = 0.0 if s.menu else s.alive; var rpm: float = (760 + s.rpm * 3500) * s.get("tone", 1.0); var load_: float = s.gas; var sp := absf(s.speed)
	for i in 6: # neighbouring layers cross-fade, each stays close to its own pitch
		var q: float = log(rpm / RPM[i]); var lo: float = log(RPM[i] / RPM[i - 1]) if i else 9.0; var hi: float = log(RPM[i + 1] / RPM[i]) if i < 5 else 9.0; var w := cos(minf(1, -q / lo if q < 0 else q / hi) * PI / 2); _to("e%d" % i, _engine[i], m * w * (.17 + .20 * load_), 20, dt); _engine[i].pitch_scale = clampf(rpm / RPM[i], .4, 2.5)
	var was := _fire; _fire = maxf(0, _fire - dt * 3.2)
	if was > .25 and _fire <= .25 and _burst > 1: _guns[4].stream = _choose("mgun_tail", -1); _guns[4].volume_db = -7; _guns[4].play(); _burst = 0
	var duck := clampf(_fire * 2, 0, 1); for b: String in ["Motor", "Amb", "Score"]: AudioServer.set_bus_volume_db(AudioServer.get_bus_index(b), (linear_to_db(pow(Conf.v.amb / 100.0, 1.6) + 1e-5) if b == "Amb" else 0.0) - duck * 4.5)
	var calm: float = s.get("calm", 0.0); var chase: float = s.get("chase", 0.0); _to("calm", _calm, calm * .9, 1.2, dt); _to("chase", _chase, chase * .62, 1.4, dt); _to("music", _music, (1 - calm) * (1 - chase * .85), 1.2, dt)
	if not s.menu and not s.shut: _city(dt)
	var roll := clampf(sp / 20, 0, 1); var skid := clampf((s.slip - 1.6) / 4, 0, 1); _to("roll", _loops.roll, m * roll * roll * .5, 8, dt); _loops.roll.pitch_scale = .6 + roll * .7; _to("spray", _loops.spray, m * roll * s.rain * .55, 6, dt); _to("skid", _loops.skid, m * skid * .8, 12, dt); _loops.skid.pitch_scale = .85 + clampf(sp / 25, 0, 1) * .35
	var shell := .5 if s.get("inside", false) else 1.0; _to("rain", _loops.rain, (minf(1, s.rain * 12) * .16 + s.rain * .8) * shell, 4, dt); _to("roof", _loops.roof, 0.0 if s.menu else s.rain * (.45 if shell == 1 else .85), 4, dt); _to("wind", _loops.wind, (.16 + s.wind * .3 + roll * .2) * shell, 4, dt); _to("panic", _loops.panic, s.panic, 1, dt)
	_sync.set_sync_stream_volume(1, linear_to_db(clampf((s.danger - .25) * 1.3, 0, 1) + 1e-3)); _danger_low.cutoff_hz = U.damp(_danger_low.cutoff_hz, 2600 + pow(s.danger, 1.4) * 15000, 1, dt); _muffle.cutoff_hz = U.damp(_muffle.cutoff_hz, 700.0 if s.shut else 6500.0 if s.get("inside", false) else 20000.0, 9, dt)
	for i in 3:
		var p := _steam[i]
		if i < vents.size(): p.position = vents[i]; p.volume_db = -9
		if p.playing != (i < vents.size()): p.playing = i < vents.size()
	var ringing := wrecks.filter(func(w: Props.Wreck) -> bool: return w.alarm > 0)
	for i in 3:
		var p := _alarms[i]
		if i < ringing.size(): p.position = Vector3(ringing[i].x, 1, ringing[i].z); p.volume_db = -7
		if p.playing != (i < ringing.size()): p.playing = i < ringing.size()
	_far_t -= dt # now and then a siren or a helicopter passes over the roofs
	if _far_t < 0:
		if _far.playing: _far.stop(); _far_t = 40 + randf() * 60
		else: _far.stream = _loop("heli" if randf() < .5 else "siren"); _far.play(); _far_t = 18 + randf() * 10; _far.set_meta("a", randf() * TAU)
	if _far.playing: var a: float = _far.get_meta("a"); var t := _far_t / 14 - 1; _far.position = listener + Vector3(sin(a) * 60 + cos(a) * t * 110, 45, cos(a) * 60 - sin(a) * t * 110); _far.volume_db = -14 - absf(t) * 16

## What the empty city does by itself: moans behind walls, doors, metal, once in a while a church bell.
func _city(dt: float) -> void:
	_night -= dt; _bell -= dt
	if _bell < 0: _bell = 150 + randf() * 200; var b := randf() * TAU; for i in 3 + randi() % 4: later(i * 3.4, func() -> void: play("bell", listener.x + sin(b) * 50, listener.z + cos(b) * 50, 4.0, {max = 99, bus = "Amb", gap = 0.0, rate = 1.0}))
	if _night > 0: return
	_night = 5 + randf() * 11; var a := randf() * TAU; var d := 18 + randf() * 26; var k := randf(); var o := {max = 90, bus = "Amb"}
	play("moan" if k < .46 else "bang" if k < .62 else "creak" if k < .78 else "door" if k < .92 else "glass", listener.x + sin(a) * d, listener.z + cos(a) * d, 2.6 if k < .46 else 2.1, o)
