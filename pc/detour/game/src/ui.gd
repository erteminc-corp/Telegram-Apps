class_name Ui
extends CanvasLayer
## Menus, settings and the gauges. Works with mouse, keyboard and gamepad.

signal start
signal resume
signal home
signal exit
signal changed(key: String)
signal restart
signal sound(name: String)
signal refit(car: String) ## the garage shows or changed a car
signal story_done
var note := 0 ## the paper that was just found

const INK := Color(.93, .92, .88)
const DIM := Color(.62, .63, .64)
const AMBER := Color(1, .66, .30)
const RED := Color(.93, .23, .16)
const TABS := ["t_game", "t_screen", "t_gfx", "t_sound", "t_ctl"]

## A setting: name on the left, < value > on the right. Left and right change it.
class Row extends Button:
	var key: String; var opts: Array = []; var span := []; var name_: String; var value := Label.new(); var bar := ColorRect.new(); var on_change: Callable; var note := ""; var suffix := ""
	func _init() -> void:
		custom_minimum_size = Vector2(0, 46); alignment = HORIZONTAL_ALIGNMENT_LEFT; size_flags_horizontal = Control.SIZE_EXPAND_FILL
		value.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 0); value.offset_right = -18; value.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; value.vertical_alignment = VERTICAL_ALIGNMENT_CENTER; value.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(value)
		bar.mouse_filter = Control.MOUSE_FILTER_IGNORE; bar.color = AMBER; bar.visible = false; add_child(bar); resized.connect(show_value)
	func at() -> int:
		for i in opts.size():
			if opts[i][0] == Conf.v[key]: return i
		return 0
	func show_value() -> void:
		text = name_
		if not span.is_empty():
			value.text = "%d%s" % [Conf.v[key], suffix]; bar.visible = true; bar.size = Vector2(maxf(2, 220 * (float(Conf.v[key]) - span[0]) / (span[1] - span[0])), 3); bar.position = Vector2(size.x - 330, size.y / 2 - 1)
		elif not opts.is_empty(): value.text = ("‹   %s   ›" if has_focus() or is_hovered() else "%s") % opts[at()][1]
	func move(d: int) -> void:
		if not span.is_empty(): Conf.v[key] = clampi(int(Conf.v[key]) + d * int(span[2]), span[0], span[1])
		elif opts.size() > 1: Conf.v[key] = opts[posmod(at() + d, opts.size())][0]
		else: return
		show_value(); on_change.call(key)
	func _gui_input(e: InputEvent) -> void:
		if opts.is_empty() and span.is_empty(): return
		if e.is_action_pressed("ui_left", true): move(-1); accept_event()
		elif e.is_action_pressed("ui_right", true): move(1); accept_event()
		elif not span.is_empty() and (e is InputEventMouseButton or e is InputEventMouseMotion) and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
			var x: float = e.position.x - (size.x - 330)
			if x > -20: var q: int = clampi(roundi((span[0] + x / 220 * (span[1] - span[0])) / span[2]) * int(span[2]), span[0], span[1]); if q != Conf.v[key]: Conf.v[key] = q; show_value(); on_change.call(key)
	func _pressed() -> void:
		if span.is_empty() and not opts.is_empty(): move(-1 if get_local_mouse_position().x > size.x - value.get_minimum_size().x - 40 and get_local_mouse_position().x < size.x - value.get_minimum_size().x / 2 - 18 and is_hovered() and not Input.is_action_pressed("ui_accept") else 1)

var video: Video
var root := Control.new()
var screen := ""
var film: ShaderMaterial
var stats := {}
var _film := ColorRect.new()
var gauges := Gauges.new()
var _hud := Control.new(); var _speed := Label.new(); var _unit := Label.new(); var _score := Label.new(); var _dist := Label.new(); var _toast := Label.new(); var _fps := Label.new()
var _panel: Control; var _note: Label; var _tab := 0; var _back := ""; var _binding: Row; var _toast_t := 0.0; var _focus := {}
var _veil := ColorRect.new(); var _veil_text := Label.new()

static func _box(c: Color, left := 0.0) -> StyleBoxFlat:
	var s := StyleBoxFlat.new(); s.bg_color = c; s.border_color = AMBER; s.border_width_left = int(left); s.content_margin_left = 18; s.content_margin_right = 18; s.content_margin_top = 6; s.content_margin_bottom = 6; return s

func setup(v: Video) -> void:
	video = v; layer = 10; film = ShaderMaterial.new(); film.shader = load("res://shaders/film.gdshader"); _film.material = film; _film.mouse_filter = Control.MOUSE_FILTER_IGNORE; _film.set_anchors_preset(Control.PRESET_FULL_RECT); add_child(_film)
	var font := FontVariation.new(); var f: FontFile = load("res://fonts/Oswald.ttf"); f.fallbacks = [load("res://fonts/NotoSansSC.otf")]; font.base_font = f
	var th := Theme.new(); th.default_font = font; th.default_font_size = 24; root.theme = th
	th.set_stylebox("normal", "Button", _box(Color(0, 0, 0, 0))); th.set_stylebox("hover", "Button", _box(Color(1, 1, 1, .07), 3)); th.set_stylebox("focus", "Button", _box(Color(1, .66, .3, .13), 3)); th.set_stylebox("pressed", "Button", _box(Color(1, .66, .3, .22), 3)); th.set_stylebox("disabled", "Button", _box(Color(0, 0, 0, 0)))
	th.set_color("font_color", "Button", INK); th.set_color("font_hover_color", "Button", Color.WHITE); th.set_color("font_focus_color", "Button", Color.WHITE); th.set_color("font_pressed_color", "Button", Color.WHITE); th.set_color("font_disabled_color", "Button", DIM); th.set_color("font_color", "Label", INK)
	root.set_anchors_preset(Control.PRESET_FULL_RECT); root.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(root); _build_hud()
	_veil.color = Color(.012, .016, .024); _veil.set_anchors_preset(Control.PRESET_FULL_RECT); root.add_child(_veil); _veil_text.set_anchors_and_offsets_preset(Control.PRESET_CENTER); _veil_text.grow_horizontal = Control.GROW_DIRECTION_BOTH; _veil_text.add_theme_color_override("font_color", DIM); _veil.add_child(_veil_text)

func _label(l: Label, size: int, col: Color, preset: int, off: Vector2) -> Label:
	l.add_theme_font_size_override("font_size", size); l.add_theme_color_override("font_color", col); l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, .6)); l.add_theme_constant_override("shadow_offset_y", 2); l.set_anchors_and_offsets_preset(preset); l.position += off
	if preset in [Control.PRESET_TOP_RIGHT, Control.PRESET_BOTTOM_RIGHT]: l.grow_horizontal = Control.GROW_DIRECTION_BEGIN; l.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	elif preset in [Control.PRESET_CENTER_TOP, Control.PRESET_CENTER_BOTTOM]: l.grow_horizontal = Control.GROW_DIRECTION_BOTH; l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	if preset in [Control.PRESET_BOTTOM_RIGHT, Control.PRESET_CENTER_BOTTOM]: l.grow_vertical = Control.GROW_DIRECTION_BEGIN
	return l

func _build_hud() -> void:
	_hud.set_anchors_preset(Control.PRESET_FULL_RECT); _hud.mouse_filter = Control.MOUSE_FILTER_IGNORE; root.add_child(_hud); _hud.visible = false
	for q: Array in [[_dist, 40, INK, Control.PRESET_TOP_LEFT, Vector2(48, 26)], [_score, 22, DIM, Control.PRESET_TOP_LEFT, Vector2(50, 82)], [_speed, 92, INK, Control.PRESET_BOTTOM_RIGHT, Vector2(-48, -62)], [_unit, 24, DIM, Control.PRESET_BOTTOM_RIGHT, Vector2(-50, -40)]]: _hud.add_child(q[0]); _label(q[0], q[1], q[2], q[3], q[4])
	gauges.set_anchors_preset(Control.PRESET_FULL_RECT); gauges.mouse_filter = Control.MOUSE_FILTER_IGNORE; gauges.font = root.theme.default_font; _hud.add_child(gauges)
	root.add_child(_toast); _label(_toast, 28, INK, Control.PRESET_CENTER_BOTTOM, Vector2(0, -150)); root.add_child(_fps); _label(_fps, 18, DIM, Control.PRESET_CENTER_TOP, Vector2(0, 6))

func toast(s: String, sec := 1.8) -> void: _toast.text = s; _toast_t = sec
func veil(a: float, s := "") -> void: _veil.visible = a > 0; _veil.modulate.a = a; _veil_text.text = s

func hud(dt: float, st: Dictionary, speed: float) -> void:
	_toast_t -= dt; _toast.modulate.a = clampf(_toast_t * 3, 0, 1); _hud.visible = screen == "" and Conf.v.hud; _fps.visible = Conf.v.fps
	if Conf.v.fps: var shown := int(video.up.get_info().presented) if video.up and Conf.v.fg != "" else 0; _fps.text = "%d %s%s" % [Engine.get_frames_per_second(), I18n.t("fps"), "  →  %d" % shown if shown > 0 else ""]
	_score.text = "%s  %d" % [I18n.t("score"), int(st.score)]; _dist.text = far(st.dist); _speed.text = str(roundi(absf(speed) * (2.237 if Conf.v.unit == "mi" else 3.6))); _unit.text = I18n.t("mph" if Conf.v.unit == "mi" else "kmh")

static func far(m: float) -> String:
	if Conf.v.unit == "mi": return "%.2f %s" % [m / 1609.34, I18n.t("mi")]
	return "%.2f %s" % [m / 1000, I18n.t("km")] if m >= 1000 else "%d %s" % [m, I18n.t("m")]

func _button(text: String, f: Callable, size := 34) -> Button:
	var b := Button.new(); b.text = text; b.alignment = HORIZONTAL_ALIGNMENT_LEFT; b.add_theme_font_size_override("font_size", size); b.custom_minimum_size = Vector2(380, size + 24); _wire(b); b.pressed.connect(func() -> void: sound.emit("ui_ok"); f.call()); return b

func _wire(b: Button) -> void:
	b.focus_entered.connect(func() -> void: sound.emit("ui_move")); b.mouse_entered.connect(b.grab_focus)

func go(name: String) -> void:
	if _panel:
		var f := get_viewport().gui_get_focus_owner()
		if f and _panel.is_ancestor_of(f): _focus[screen] = f.get_index()
		_panel.queue_free(); _panel = null
	screen = name; _binding = null
	if name == "": return
	if name in ["note", "notes"]:
		var p := Notes.Paper.new(self, note if name == "note" else -1); _panel = p; p.closed.connect(resume.emit); root.add_child(_panel); root.move_child(_panel, _veil.get_index()); return
	if name in ["garage", "story"]:
		var full: Control = Garage.new(self) if name == "garage" else Story.new(self); _panel = full; root.add_child(_panel); root.move_child(_panel, _veil.get_index())
		if full is Story: full.finished.connect(story_done.emit)
		return
	_panel = Control.new(); _panel.set_anchors_preset(Control.PRESET_FULL_RECT); root.add_child(_panel); root.move_child(_panel, _veil.get_index()); var box := VBoxContainer.new(); box.add_theme_constant_override("separation", 6)
	if name != "menu": var shade := ColorRect.new(); shade.color = Color(.012, .016, .024, .72 if name in ["pause", "over"] else .86); shade.set_anchors_preset(Control.PRESET_FULL_RECT); _panel.add_child(shade)
	if name in ["menu", "pause", "over"]:
		_panel.add_child(box); box.set_anchors_and_offsets_preset(Control.PRESET_CENTER_LEFT); box.grow_vertical = Control.GROW_DIRECTION_BOTH; box.offset_left = 110; var title := Label.new(); title.text = I18n.t({menu = "name", pause = "pause", over = "over"}[name]); title.add_theme_font_size_override("font_size", 124 if name == "menu" else 72); title.add_theme_constant_override("margin_left", 18); box.add_child(title); var sub := Label.new(); sub.add_theme_color_override("font_color", DIM); sub.add_theme_font_size_override("font_size", 26); box.add_child(sub); var gap := Control.new(); gap.custom_minimum_size.y = 34; box.add_child(gap)
		if name == "menu":
			sub.text = I18n.t("tag"); var list := [["play", start.emit], ["garage", go.bind("garage")], ["story", go.bind("story")], ["notes", go.bind("notes")], ["settings", settings.bind("menu")], ["credits", go.bind("credits")], ["exit", exit.emit]]
			for q: Array in list: box.add_child(_button(I18n.t(q[0]), q[1]))
			var coins := HBoxContainer.new(); var c := Label.new(); c.text = str(Save.v.coins); c.add_theme_font_size_override("font_size", 34); var nut := Control.new(); nut.custom_minimum_size = Vector2(40, 40); nut.draw.connect(func() -> void: Gauges.nut(nut, Vector2(16, 27), 14)); coins.add_child(nut); coins.add_child(c); _panel.add_child(coins); coins.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT); coins.grow_horizontal = Control.GROW_DIRECTION_BEGIN; coins.position += Vector2(-60, 40)
			if Conf.v.best > 0: var b := Label.new(); b.text = "%s  %d" % [I18n.t("best"), Conf.v.best]; b.add_theme_color_override("font_color", AMBER); _panel.add_child(b); _label(b, 26, AMBER, Control.PRESET_TOP_RIGHT, Vector2(-60, 98))
		elif name == "pause":
			sub.text = "%s  %d" % [I18n.t("score"), stats.get("score", 0)]
			for q: Array in [["resume", resume.emit], ["settings", settings.bind("pause")], ["quit", home.emit]]: box.add_child(_button(I18n.t(q[0]), q[1]))
		else:
			sub.text = I18n.t("record") if stats.get("record") else ""; sub.add_theme_color_override("font_color", AMBER); var grid := GridContainer.new(); grid.columns = 2; grid.add_theme_constant_override("h_separation", 60); box.add_child(grid)
			for q: Array in [["earned", "+%d" % stats.earned], ["score", str(stats.score)], ["distance", far(stats.dist)], ["time", "%d:%02d" % [int(stats.t) / 60, int(stats.t) % 60]], ["kills", str(stats.kills)], ["civ", str(stats.civ)]]:
				var a := Label.new(); a.text = I18n.t(q[0]); a.add_theme_color_override("font_color", DIM); grid.add_child(a); var b := Label.new(); b.text = q[1]; grid.add_child(b)
			var g2 := Control.new(); g2.custom_minimum_size.y = 26; box.add_child(g2)
			for q: Array in [["again", start.emit], ["garage", func() -> void: home.emit(); go("garage")], ["home", home.emit]]: box.add_child(_button(I18n.t(q[0]), q[1]))
		_first(box, _focus.get(name, -1))
	elif name == "credits":
		var sc := ScrollContainer.new(); sc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT); sc.offset_left = 110; sc.offset_right = -110; sc.offset_top = 90; sc.offset_bottom = -130; _panel.add_child(sc); var l := Label.new(); l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; l.size_flags_horizontal = Control.SIZE_EXPAND_FILL; l.text = FileAccess.get_file_as_string("res://CREDITS.md").replace("# ", "").replace("**", ""); l.add_theme_font_size_override("font_size", 22); sc.add_child(l); sc.focus_mode = Control.FOCUS_NONE; var b := _button(I18n.t("back"), back); b.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT); b.position += Vector2(92, -52); _panel.add_child(b); b.grab_focus()
	else: _settings()

func _first(box: Control, i: int) -> void:
	var c := box.get_child(i) if i >= 0 and i < box.get_child_count() else null
	if c is Button: c.grab_focus(); return
	for q in box.get_children(): if q is Button: q.grab_focus(); return

func settings(from: String) -> void: _back = from; go("settings")

func back() -> void:
	sound.emit("ui_back")
	match screen:
		"settings": Conf.write(); go(_back)
		"note": resume.emit()
		"credits", "garage", "notes": go("menu"); refit.emit(Save.v.car)
		"pause": resume.emit()

func _changed(k: String) -> void:
	if k in ["shadow", "gi", "ao", "ssr", "fog", "far", "crowd", "parts", "detail", "tex"]: Conf.v.preset = "custom"
	if k == "preset": Conf.preset(Conf.v.preset)
	if k == "lang": I18n.use(Conf.v.lang)
	if k == "fg": Conf.write_override()
	sound.emit("ui_move"); changed.emit(k)
	if k in ["preset", "lang", "up", "window", "fg"]: _settings.call_deferred()
	elif Conf.v.preset == "custom": for r in _panel.find_children("*", "Button", true, false): if r is Row and r.key == "preset": r.show_value()

func _settings() -> void:
	var keep := ""; var old := get_viewport().gui_get_focus_owner()
	if old is Row: keep = old.key
	for c in _panel.get_children().slice(1): _panel.remove_child(c); c.queue_free()
	var head := HBoxContainer.new(); head.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE); head.offset_left = 92; head.offset_top = 60; head.add_theme_constant_override("separation", 8); _panel.add_child(head)
	for i in TABS.size(): var b := Button.new(); b.text = I18n.t(TABS[i]); b.add_theme_font_size_override("font_size", 32); b.focus_mode = Control.FOCUS_NONE; b.add_theme_color_override("font_color", AMBER if i == _tab else DIM); b.pressed.connect(tab.bind(i)); head.add_child(b)
	var sc := ScrollContainer.new(); sc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT); sc.offset_left = 92; sc.offset_right = -640; sc.offset_top = 140; sc.offset_bottom = -110; sc.follow_focus = true; sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED; _panel.add_child(sc); var box := VBoxContainer.new(); box.size_flags_horizontal = Control.SIZE_EXPAND_FILL; box.add_theme_constant_override("separation", 2); sc.add_child(box)
	_note = Label.new(); _note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; _note.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE); _note.offset_left = -560; _note.offset_right = -80; _note.offset_top = 150; _note.add_theme_color_override("font_color", DIM); _note.add_theme_font_size_override("font_size", 22); _panel.add_child(_note)
	var t := I18n.t; var yn := [[true, t.call("yes")], [false, t.call("no")]]; var lv := func(ks: Array) -> Array: return range(ks.size()).map(func(i: int) -> Array: return [i, t.call(ks[i])])
	var pc := func(vals: Array, suf: String) -> Array: return vals.map(func(x: int) -> Array: return [x, "%d%s" % [x, suf]])
	match _tab:
		0:
			var langs := []; for i in 4: langs.append([I18n.LANGS[i], I18n.NAMES[i]])
			if Conf.v.lang == "": Conf.v.lang = I18n.LANGS[I18n.at]
			_row(box, "lang", langs); _row(box, "diff", [["easy", t.call("easy")], ["normal", t.call("normal")], ["hard", t.call("hard")]], "diff_n"); _row(box, "weather", [["auto", t.call("w_auto")], ["dry", t.call("w_dry")], ["storm", t.call("w_storm")]]); _row(box, "cam", [["near", t.call("near")], ["mid", t.call("mid")], ["far", t.call("far_c")], ["hood", t.call("hood")], ["cabin", t.call("cabin")]]); _range(box, "fov", 40, 80, 2, "°"); _range(box, "shake", 0, 150, 10, "%"); _row(box, "unit", [["km", t.call("kmh")], ["mi", t.call("mph")]]); _row(box, "blood", yn); _row(box, "hud", yn); var r := _row(box, "fps", yn); r.name_ = t.call("show_fps"); r.show_value()
		1:
			_row(box, "window", [["window", t.call("w_window")], ["borderless", t.call("w_border")], ["exclusive", t.call("w_full")]])
			if Conf.v.window == "window":
				var sizes := [["", t.call("auto")]]; var full := DisplayServer.screen_get_size()
				for s: String in ["1280x720", "1600x900", "1920x1080", "2560x1440", "3440x1440", "3840x2160"]: if int(s.split("x")[0]) <= full.x and int(s.split("x")[1]) <= full.y: sizes.append([s, s.replace("x", " × ")])
				_row(box, "size", sizes)
			if DisplayServer.get_screen_count() > 1: _row(box, "screen", range(DisplayServer.get_screen_count()).map(func(i: int) -> Array: return [i, str(i + 1)]))
			_row(box, "vsync", [["off", t.call("off")], ["on", t.call("yes")], ["adaptive", t.call("v_adapt")], ["fast", t.call("v_fast")]]); _row(box, "cap", [[0, t.call("none")]] + pc.call([30, 60, 75, 90, 120, 144, 165, 240], "")); _row(box, "idle", yn); _range(box, "bright", 70, 140, 5, "%")
			var ups := video.upscalers(); var un := {dlss = "NVIDIA DLSS", fsr = "AMD FSR", xess = "Intel XeSS", fsr2 = "AMD FSR 2"}
			_row(box, "up", [["auto", "%s: %s" % [t.call("auto"), un[ups[0]]]]] + ups.map(func(x: String) -> Array: return [x, un[x]]) + [["off", t.call("off")]], "up_n")
			if video.chosen() == "off": _range(box, "scale", 50, 200, 5, "%"); _row(box, "aa", [["none", t.call("off")], ["fxaa", "FXAA"], ["smaa", "SMAA"], ["taa", "TAA"], ["msaa2", "MSAA ×2"], ["msaa4", "MSAA ×4"]])
			else: _row(box, "quality", [["native", t.call("q_native")], ["quality", t.call("q_quality")], ["balanced", t.call("q_balanced")], ["performance", t.call("q_performance")], ["ultra", t.call("q_ultra")]]); _range(box, "sharp", 0, 100, 5, "%")
			var gens := video.generators()
			if gens.size() > 1:
				un[""] = t.call("off"); _row(box, "fg", gens.map(func(x: String) -> Array: return [x, un[x]]), "fg_n"); var most := int(video.info.get("max_multiplier", 2))
				if Conf.v.fg != "" and most > 2: _row(box, "mult", range(2, most + 1).map(func(x: int) -> Array: return [x, "×%d" % x]))
				_row(box, "latency", [[0, t.call("off")], [1, t.call("yes")], [2, t.call("boost")]])
				if Conf.v.fg != String(video.info.get("frame_generation", "")): var b := _button(t.call("restart"), restart.emit, 24); b.add_theme_color_override("font_color", AMBER); box.add_child(b)
		2:
			var ps := [["low", t.call("low")], ["medium", t.call("medium")], ["high", t.call("high")], ["ultra", t.call("ultra")]]; if Conf.v.preset == "custom": ps.append(["custom", t.call("custom")])
			_row(box, "preset", ps); var four := ["off", "low", "medium", "high", "ultra"]; _row(box, "shadow", lv.call(four)); _row(box, "gi", lv.call(["off", "gi_ss", "gi_full"])); _row(box, "ao", lv.call(four.slice(0, 4))); _row(box, "ssr", lv.call(four.slice(0, 4))); _row(box, "fog", lv.call(four.slice(0, 4))); _row(box, "far", pc.call([70, 90, 110, 140, 170], " " + t.call("m"))); _row(box, "crowd", pc.call([30, 45, 60, 90, 120], "")); _row(box, "parts", lv.call(["low", "medium", "high"])); _row(box, "detail", lv.call(["low", "medium", "high"])); _row(box, "tex", [[0, t.call("off")], [1, "×2"], [2, "×4"], [3, "×8"], [4, "×16"]]); _row(box, "bloom", yn); _range(box, "grain", 0, 100, 10, "%"); _row(box, "vignette", yn)
		3:
			for k: String in ["master", "music", "sfx", "voice", "amb", "ui"]: _range(box, k, 0, 100, 5, "%")
			_row(box, "night", yn); _row(box, "mute", yn); _row(box, "device", Array(AudioServer.get_output_device_list()).map(func(x: String) -> Array: return [x, t.call("auto") if x == "Default" else x.left(38)]))
		4:
			_range(box, "sens", 10, 100, 5, "%"); _row(box, "assist", yn); _range(box, "dead", 0, 40, 5, "%"); _range(box, "vib", 0, 100, 10, "%")
			for k: String in Conf.KEYS: if k != "pause": var r := _row(box, k, []); r.value.text = key_name(k); r.set_meta("bind", k); r.pressed.connect(func() -> void: _binding = r; r.value.text = t.call("press"))
			box.add_child(_button(t.call("keys0"), func() -> void: Conf.v.keys = Conf.KEYS.duplicate(); changed.emit("keys"); _settings(), 24))
	var b := _button(t.call("back"), back, 28); b.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT); b.position += Vector2(92, -36); _panel.add_child(b); var target: Control = null
	for r in box.get_children(): if r is Row and (r.key == keep or target == null): target = r
	if target: target.grab_focus()

static func lvl(a: PackedStringArray) -> Array:
	var o := []; for i in a.size(): o.append([i, a[i]])
	return o

static func key_name(k: String) -> String:
	return OS.get_keycode_string(DisplayServer.keyboard_get_keycode_from_physical(Conf.v.keys[k]) if DisplayServer.get_name() != "headless" else Conf.v.keys[k])

func _row(box: Control, key: String, opts: Array, note := "") -> Row:
	var r := Row.new(); r.key = key; r.opts = opts; r.name_ = I18n.t(key); r.note = note; r.on_change = _changed; box.add_child(r); r.focus_entered.connect(func() -> void: r.show_value(); _note.text = (I18n.t(note) if note else "") + ("\n\n%s: %s" % [I18n.t("gpu"), RenderingServer.get_video_adapter_name()] if key == "up" else "")); r.focus_exited.connect(r.show_value); r.mouse_entered.connect(r.grab_focus); r.show_value(); return r

func _range(box: Control, key: String, a: int, b: int, step: int, suffix: String) -> void:
	var r := _row(box, key, []); r.span = [a, b, step]; r.suffix = suffix; r.show_value()

func tab(i: int) -> void: _tab = posmod(i, TABS.size()); sound.emit("ui_ok"); _settings()

func _input(e: InputEvent) -> void:
	if _binding and (e is InputEventKey or e is InputEventMouseButton) and e.is_pressed():
		if e is InputEventKey and e.physical_keycode != KEY_ESCAPE:
			var k: String = _binding.get_meta("bind")
			for o: String in Conf.v.keys: if Conf.v.keys[o] == e.physical_keycode: Conf.v.keys[o] = Conf.v.keys[k] # swap when taken
			Conf.v.keys[k] = int(e.physical_keycode); changed.emit("keys")
		_binding = null; get_viewport().set_input_as_handled(); _settings(); return
	if screen == "settings":
		if e is InputEventJoypadButton and e.pressed and e.button_index in [JOY_BUTTON_LEFT_SHOULDER, JOY_BUTTON_RIGHT_SHOULDER]: tab(_tab + (1 if e.button_index == JOY_BUTTON_RIGHT_SHOULDER else -1))
		elif e is InputEventKey and e.pressed and e.keycode in [KEY_Q, KEY_E]: tab(_tab + (1 if e.keycode == KEY_E else -1))
