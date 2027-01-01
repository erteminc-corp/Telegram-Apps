class_name Notes
extends Node3D
## Papers that people left behind. One waits somewhere ahead at a time, in a pale light; driving over it opens it.

const COUNT := 8

var car: Car; var town: Town; var crowd: Crowd
var at := Vector3.INF
var _wait := 34.0; var _t := 0.0; var _told := false; var _case := Node3D.new(); var _light := OmniLight3D.new()
signal found(n: int)
signal near

func setup() -> void:
	var m := StandardMaterial3D.new(); m.vertex_color_use_as_albedo = true; m.roughness = .75; var A := Kit.at; var lt := Color(.16, .085, .04); var br := Color(.42, .33, .14); var pp := Color(.80, .78, .70)
	var k := Kit.new().extrude(PackedVector2Array([Vector2(-.17, .0), Vector2(.17, .0), Vector2(.17, .20), Vector2(-.17, .20)]), .52, .03, lt).box(.05, .215, .355, Color(.09, .05, .025), A.call(-.15, .10, 0)).box(.05, .215, .355, Color(.09, .05, .025), A.call(.15, .10, 0)).box(.06, .05, .02, br, A.call(-.15, .13, .185)).box(.06, .05, .02, br, A.call(.15, .13, .185)).box(.21, .004, .297, pp, A.call(.03, .218, .01, 0, .35)).box(.21, .004, .297, pp, A.call(-.06, .222, .03, 0, -.2)).box(.21, .003, .297, pp * .9, A.call(.42, .006, .12, 0, .9)).box(.21, .003, .297, pp * .9, A.call(-.36, .006, .22, 0, 2.2))
	for q in 9: k.box(.13, .0015, .006, Color(.16, .16, .18), A.call(-.06 + .02 * sin(-.2), .2245, -.06 + q * .022, 0, -.2))
	var i := MeshInstance3D.new(); i.mesh = k.mesh(m); i.layers = 2; _case.add_child(i); add_child(_case); _light.light_color = Color(.72, .86, 1); _light.omni_range = 4.5; _light.light_volumetric_fog_energy = 5; _light.light_specular = .2; _light.position.y = .9; _case.add_child(_light); _case.visible = false

func reset() -> void: at = Vector3.INF; _wait = 34; _case.visible = false

func left() -> Array:
	return range(COUNT).filter(func(n: int) -> bool: return not Save.v.notes.has(n))

func tick(dt: float, live: bool) -> void:
	_t += dt
	if at == Vector3.INF:
		if not live: return
		_wait -= dt
		if _wait > 0 or left().is_empty(): return
		var s := crowd._spot(car.x, car.z, sin(car.yaw), cos(car.yaw), 45, 75); _wait = 2
		if s == Vector2.INF: return
		s = town.collide(s, .7); at = Vector3(s.x, town.ground(s.x, s.y), s.y); _case.position = at; _case.rotation.y = randf() * TAU; _case.visible = true; _told = false; return
	var l := car.local(at.x, at.z); var d := l.length(); _light.light_energy = 1.5 + .35 * sin(_t * 1.7)
	if d > 130: at = Vector3.INF; _case.visible = false; _wait = 6; return
	if d < 34 and live and not _told: _told = true; near.emit()
	if live and absf(l.x) < car.hw + .7 and absf(l.y) < car.hl + .7 and absf(at.y - car.y) < 1.6: at = Vector3.INF; _case.visible = false; _wait = 70 + randf() * 40; found.emit(left()[0])

## A sheet of paper on the screen, or all sheets found so far when n is -1.
class Paper extends Control:
	signal closed
	var ui: Ui; var _n := -1; var _all := false; var _sheet := PanelContainer.new(); var _title := Label.new(); var _text := Label.new(); var _foot := Label.new(); var _t := 0.0; var _font: Font

	func _init(u: Ui, n: int) -> void: ui = u; _n = n; _all = n < 0; set_anchors_preset(Control.PRESET_FULL_RECT); mouse_filter = Control.MOUSE_FILTER_STOP

	func _ready() -> void:
		var shade := ColorRect.new(); shade.color = Color(.008, .012, .014, .86); shade.set_anchors_preset(Control.PRESET_FULL_RECT); add_child(shade); var f: FontFile = load("res://fonts/PTMono.ttf"); f.fallbacks = [load("res://fonts/NotoSansSC.otf")]; _font = f
		var back := TextureRect.new(); back.texture = load("res://textures/paper.jpg"); back.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; back.stretch_mode = TextureRect.STRETCH_SCALE; var box := VBoxContainer.new(); box.add_theme_constant_override("separation", 26); var pad := MarginContainer.new()
		for q: Array in [["left", 78], ["right", 70], ["top", 70], ["bottom", 60]]: pad.add_theme_constant_override("margin_" + q[0], q[1])
		_sheet.add_theme_stylebox_override("panel", StyleBoxEmpty.new()); _sheet.custom_minimum_size = Vector2(760, 860); _sheet.add_child(back); _sheet.add_child(pad); pad.add_child(box); add_child(_sheet)
		for l: Label in [_title, _text]: l.add_theme_font_override("font", _font); l.add_theme_color_override("font_color", Color(.10, .09, .085)); l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; box.add_child(l)
		_title.add_theme_font_size_override("font_size", 34); _text.add_theme_font_size_override("font_size", 25); _text.add_theme_constant_override("line_spacing", 9); _text.size_flags_vertical = Control.SIZE_EXPAND_FILL; _foot.add_theme_color_override("font_color", Ui.DIM); add_child(_foot); _foot.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM); _foot.grow_horizontal = Control.GROW_DIRECTION_BOTH; _foot.grow_vertical = Control.GROW_DIRECTION_BEGIN; _foot.offset_bottom = -34
		_sheet.set_anchors_and_offsets_preset(Control.PRESET_CENTER); _sheet.grow_horizontal = Control.GROW_DIRECTION_BOTH; _sheet.grow_vertical = Control.GROW_DIRECTION_BOTH
		if _all:
			_sheet.anchor_left = .64; _sheet.anchor_right = .64; var list := VBoxContainer.new(); list.add_theme_constant_override("separation", 6); add_child(list); list.set_anchors_and_offsets_preset(Control.PRESET_CENTER_LEFT); list.grow_vertical = Control.GROW_DIRECTION_BOTH; list.offset_left = 110; var h := Label.new(); h.text = "%s  %d / %d" % [I18n.t("notes"), Save.v.notes.size(), COUNT]; h.add_theme_font_size_override("font_size", 54); list.add_child(h)
			for n in COUNT:
				var b := ui._button(I18n.t("note_t%d" % n) if Save.v.notes.has(n) else I18n.t("note_none"), func() -> void: pass, 26); b.custom_minimum_size.x = 520; b.focus_entered.connect(show_note.bind(n)); list.add_child(b)
				if not Save.v.notes.has(n): b.modulate.a = .45
			var b := ui._button(I18n.t("back"), ui.back, 26); list.add_child(b); ui._first(list, 1)
		else: show_note(_n); _foot.text = "%s   %d / %d" % [I18n.t("note_hint"), Save.v.notes.size(), COUNT]

	func show_note(n: int) -> void:
		var have: bool = Save.v.notes.has(n); _sheet.visible = have; _foot.text = "" if have or not _all else I18n.t("notes_sub"); _t = 0
		if have: _title.text = I18n.t("note_t%d" % n); _text.text = I18n.t("note_%d" % n); _sheet.rotation = (fposmod(n * .37, 1) - .5) * .05; ui.sound.emit("paper")

	func _process(dt: float) -> void: _t += dt; _sheet.pivot_offset = _sheet.size / 2; _sheet.modulate = Color(.86, .84, .80, clampf(_t * 4, 0, 1)); var z := 1.0 + .03 * exp(-_t * 7); _sheet.scale = Vector2(z, z)

	func _input(e: InputEvent) -> void:
		if _all or _t < .45 or not e.is_pressed() or e.is_echo() or e is InputEventMouseMotion: return
		if e is InputEventKey or e is InputEventMouseButton or e is InputEventJoypadButton: get_viewport().set_input_as_handled(); closed.emit()
