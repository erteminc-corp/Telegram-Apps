class_name Conf
## The player's settings and record. Kept in the user's folder next to the save data.

const PATH := "user://settings.cfg"
const OVERRIDE := "user://override.cfg"
const PRESETS := {
	low = {shadow = 1, gi = 0, ao = 0, ssr = 0, fog = 0, far = 70, crowd = 30, parts = 0, detail = 0, tex = 2},
	medium = {shadow = 2, gi = 0, ao = 1, ssr = 1, fog = 1, far = 90, crowd = 45, parts = 1, detail = 1, tex = 3},
	high = {shadow = 3, gi = 1, ao = 2, ssr = 2, fog = 2, far = 110, crowd = 60, parts = 2, detail = 2, tex = 4},
	ultra = {shadow = 4, gi = 2, ao = 3, ssr = 3, fog = 3, far = 140, crowd = 90, parts = 2, detail = 2, tex = 4},
}
const KEYS := {left = KEY_A, right = KEY_D, gas = KEY_W, brake = KEY_S, hand = KEY_SPACE, horn = KEY_H, camera = KEY_C, pause = KEY_ESCAPE}

static var v := {
	lang = "", diff = "normal", cam = "mid", weather = "auto", unit = "km", shake = 100, blood = true, paint = 0, assist = true, hints = true, hud = true, fps = false,
	window = "borderless", size = "", screen = 0, vsync = "on", cap = 0, idle = true, preset = "high", bright = 100, fov = 54,
	up = "auto", quality = "quality", sharp = 40, scale = 100, aa = "taa", fg = "", mult = 2, latency = 1,
	shadow = 3, gi = 1, ao = 2, ssr = 2, fog = 2, far = 110, crowd = 60, parts = 2, detail = 2, tex = 4, bloom = true, grain = 40, vignette = true,
	master = 90, music = 65, sfx = 90, voice = 90, amb = 80, ui = 70, night = false, mute = true, device = "Default",
	sens = 50, dead = 15, vib = 80, invert = false, keys = {}, best = 0, first = true,
}

static func read() -> void:
	var f := ConfigFile.new()
	if f.load(PATH) == OK:
		for k: String in v:
			var q: Variant = f.get_value("game", k, v[k])
			if typeof(q) == typeof(v[k]): v[k] = q
	for k: String in KEYS:
		if not v.keys.has(k): v.keys[k] = KEYS[k]

static func write() -> void:
	var f := ConfigFile.new()
	for k: String in v: f.set_value("game", k, v[k])
	f.save(PATH)

static func preset(name: String) -> void:
	v.preset = name
	if PRESETS.has(name): v.merge(PRESETS[name], true)

## Frame generation belongs to the swap chain, so its library is chosen before the window opens.
static func write_override() -> void:
	var f := ConfigFile.new(); f.load(OVERRIDE); f.set_value("vendor_upscaling", "frame_generation", v.fg); f.save(OVERRIDE)
