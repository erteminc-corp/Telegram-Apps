class_name Story
extends Control
## The backstory: six pictures with captions. Any key turns the page.

signal finished
const PAGES := 6
var _page := -1; var _t := 0.0; var _a := TextureRect.new(); var _b := TextureRect.new(); var _text := Label.new(); var _hint := Label.new(); var _dots := Label.new(); var ui: Ui

func _init(u: Ui) -> void: ui = u; set_anchors_preset(Control.PRESET_FULL_RECT); mouse_filter = Control.MOUSE_FILTER_STOP

func _ready() -> void:
	var back := ColorRect.new(); back.color = Color(.012, .016, .024); back.set_anchors_preset(Control.PRESET_FULL_RECT); add_child(back)
	for t: TextureRect in [_b, _a]: t.set_anchors_preset(Control.PRESET_FULL_RECT); t.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; t.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED; t.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(t)
	var g := Gradient.new(); g.set_color(0, Color(.012, .016, .024, 0)); g.set_color(1, Color(.012, .016, .024, .94)); var gt := GradientTexture2D.new(); gt.gradient = g; gt.fill_to = Vector2(0, 1); gt.width = 8; gt.height = 256; var shade := TextureRect.new(); shade.texture = gt; shade.expand_mode = TextureRect.EXPAND_IGNORE_SIZE; shade.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE); shade.offset_top = -460; shade.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(shade)
	_text.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE); _text.offset_left = 150; _text.offset_right = -480; _text.offset_top = -270; _text.offset_bottom = -70; _text.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM; _text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; _text.add_theme_font_size_override("font_size", 34); _text.add_theme_constant_override("line_spacing", 8); add_child(_text)
	_hint.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT); _hint.grow_horizontal = Control.GROW_DIRECTION_BEGIN; _hint.grow_vertical = Control.GROW_DIRECTION_BEGIN; _hint.offset_right = -80; _hint.offset_bottom = -72; _hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT; _hint.add_theme_color_override("font_color", Ui.DIM); add_child(_hint); turn(1)

func turn(by: int) -> void:
	if _page + by < 0: return
	if _page + by >= PAGES: Save.v.story = true; Save.write(); finished.emit(); return
	_page += by; _t = 0; _b.texture = _a.texture; _a.texture = load("res://textures/story_%d.jpg" % _page); _text.text = I18n.t("story_%d" % _page); _hint.text = "%d / %d\n%s" % [_page + 1, PAGES, I18n.t("story_hint")]; ui.sound.emit("ui_ok"); _process(0)

func _process(dt: float) -> void:
	_t += dt; _a.modulate.a = clampf(_t * 1.6, 0, 1); _text.modulate.a = clampf(_t * 1.6 - .5, 0, 1); var z := 1.02 + minf(_t, 14) * .0045; _a.pivot_offset = size * Vector2(.5, .45); _a.scale = Vector2(z, z)

func _input(e: InputEvent) -> void:
	if not e.is_pressed() or e.is_echo(): return
	if e.is_action("ui_cancel") or e is InputEventJoypadButton and e.button_index == JOY_BUTTON_B: _page = PAGES; turn(0)
	elif e.is_action("ui_left"): turn(-1)
	elif e is InputEventKey or e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT or e is InputEventJoypadButton: turn(1)
	else: return
	get_viewport().set_input_as_handled()
