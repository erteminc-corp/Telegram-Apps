class_name Garage
extends Control
## Cars, upgrades, looks and weapons. The car itself stands behind the panel, in the street.

const TABS := ["g_car", "g_look", "g_guns"]
const NAMES := {jeep = "c_jeep", saloon = "c_saloon", apc = "c_apc"}
var ui: Ui
var shown := "" ## the car on display, bought or not
static var tab := 0
var _keep := -1; var _list: VBoxContainer; var _note := Label.new(); var _title := Label.new(); var _sub := Label.new(); var _heads: Array[Button] = []; var _bars: Bars; var _flash := 0.0

## A thing to buy or change: name on the left, pips and price (or a value) on the right.
class Item extends Button:
	var name_ := ""; var level := -1; var price := -1; var value := ""; var note := ""; var on_move: Callable; var tint := Color.TRANSPARENT; var strong := false
	func _init() -> void: custom_minimum_size = Vector2(0, 50); size_flags_horizontal = Control.SIZE_EXPAND_FILL; clip_text = true
	func _gui_input(e: InputEvent) -> void:
		if not on_move.is_valid(): return
		if e.is_action_pressed("ui_left", true): on_move.call(-1); accept_event()
		elif e.is_action_pressed("ui_right", true): on_move.call(1); accept_event()
	func _draw() -> void:
		var f := get_theme_font("font"); var y := size.y / 2 + 9; draw_string(f, Vector2(18, y), name_, HORIZONTAL_ALIGNMENT_LEFT, -1, 24, Ui.AMBER if strong else Ui.INK); var x := size.x - 18
		if price >= 0:
			var c := Ui.INK if Save.v.coins >= price else Ui.RED; var s := str(price); x -= f.get_string_size(s, 0, -1, 24).x; draw_string(f, Vector2(x, y), s, HORIZONTAL_ALIGNMENT_LEFT, -1, 24, c); Gauges.nut(self, Vector2(x - 20, size.y / 2), 11, Ui.AMBER if Save.v.coins >= price else Ui.DIM)
		elif value != "": x -= f.get_string_size(value, 0, -1, 24).x; draw_string(f, Vector2(x, y), value, HORIZONTAL_ALIGNMENT_LEFT, -1, 24, Ui.DIM if not has_focus() else Ui.INK)
		if tint.a > 0: draw_rect(Rect2(x - 44, size.y / 2 - 10, 32, 20), tint); draw_rect(Rect2(x - 44, size.y / 2 - 10, 32, 20), Color(1, 1, 1, .25), false, 1)
		if level >= 0:
			for i in Save.MAX: var r := Rect2(size.x - 300 + i * 30, size.y / 2 - 5, 24, 10); draw_rect(r, Ui.AMBER if i < level else Color(1, 1, 1, .13))

## How the car compares: speed, pull, grip, strength.
class Bars extends Control:
	var rows := [] ## [name, value 0..1, text]
	func _draw() -> void:
		var f := get_theme_font("font")
		for i in rows.size(): var y := i * 34.0; draw_string(f, Vector2(0, y + 18), rows[i][0], HORIZONTAL_ALIGNMENT_LEFT, -1, 20, Ui.DIM); draw_rect(Rect2(190, y + 8, 260, 7), Color(1, 1, 1, .12)); draw_rect(Rect2(190, y + 8, 260 * clampf(rows[i][1], 0, 1), 7), Ui.INK); draw_string(f, Vector2(466, y + 18), rows[i][2], HORIZONTAL_ALIGNMENT_LEFT, -1, 20, Ui.INK)

func _init(u: Ui) -> void:
	ui = u; shown = Save.v.car; set_anchors_preset(Control.PRESET_FULL_RECT); mouse_filter = Control.MOUSE_FILTER_PASS

func _ready() -> void:
	var side := ColorRect.new(); side.color = Color(.012, .016, .024, .80); side.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE); side.offset_left = -780; add_child(side)
	var g := Gradient.new(); g.colors = [Color(.012, .016, .024, .85), Color(.012, .016, .024, 0)]; var gt := GradientTexture2D.new(); gt.gradient = g; var dark := TextureRect.new(); dark.texture = gt; dark.set_anchors_and_offsets_preset(Control.PRESET_LEFT_WIDE); dark.offset_right = 860; dark.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(dark)
	_title.add_theme_font_size_override("font_size", 64); _title.position = Vector2(80, 54); add_child(_title); _sub.add_theme_color_override("font_color", Ui.DIM); _sub.position = Vector2(84, 142); _sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; _sub.custom_minimum_size = Vector2(620, 0); _sub.size = Vector2(620, 60); add_child(_sub); _bars = Bars.new(); _bars.position = Vector2(84, 226); add_child(_bars)
	var arrows := HBoxContainer.new(); arrows.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT); arrows.offset_top = -96; arrows.offset_left = 70; arrows.offset_bottom = -40; add_child(arrows)
	for q: Array in [["‹", -1], ["›", 1]]: var b := Button.new(); b.text = "  %s  " % q[0]; b.add_theme_font_size_override("font_size", 44); b.focus_mode = Control.FOCUS_NONE; b.pressed.connect(turn.bind(q[1])); arrows.add_child(b)
	var hint := Label.new(); hint.text = I18n.t("g_hint"); hint.add_theme_color_override("font_color", Ui.DIM); arrows.add_child(hint)
	var head := HBoxContainer.new(); head.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT); head.offset_left = -750; head.offset_top = 40; add_child(head)
	for i in TABS.size(): var b := Button.new(); b.text = I18n.t(TABS[i]); b.add_theme_font_size_override("font_size", 28); b.focus_mode = Control.FOCUS_NONE; b.pressed.connect(open.bind(i)); head.add_child(b); _heads.append(b)
	var sc := ScrollContainer.new(); sc.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE); sc.offset_left = -750; sc.offset_right = -40; sc.offset_top = 112; sc.offset_bottom = -220; sc.follow_focus = true; sc.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED; add_child(sc); _list = VBoxContainer.new(); _list.size_flags_horizontal = Control.SIZE_EXPAND_FILL; _list.add_theme_constant_override("separation", 2); sc.add_child(_list)
	_note.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT); _note.offset_left = -732; _note.offset_right = -50; _note.offset_top = -204; _note.offset_bottom = -100; _note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART; _note.add_theme_color_override("font_color", Ui.DIM); _note.add_theme_font_size_override("font_size", 21); add_child(_note)
	var foot := HBoxContainer.new(); foot.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_RIGHT); foot.offset_left = -750; foot.offset_right = -40; foot.offset_top = -90; foot.offset_bottom = -34; add_child(foot); var a := ui._button(I18n.t("back"), ui.back, 26); a.custom_minimum_size.x = 200; foot.add_child(a); var c := ui._button(I18n.t("play"), func() -> void: if Save.v.cars.has(shown): Save.v.car = shown; Save.write(); ui.start.emit()); c.add_theme_font_size_override("font_size", 26); foot.add_child(c); fill()

func open(i: int) -> void: tab = posmod(i, TABS.size()); _keep = -1; ui.sound.emit("ui_ok"); fill()

func turn(by: int) -> void:
	var a: Array = Car.SPECS.keys(); shown = a[posmod(a.find(shown) + by, a.size())]; ui.sound.emit("ui_ok")
	if Save.v.cars.has(shown): Save.v.car = shown; Save.write()
	ui.refit.emit(shown); _keep = -1; fill()

func _done(ok: bool) -> void:
	ui.sound.emit("buy" if ok else "ui_back")
	if ok: ui.refit.emit(shown)
	else: _flash = .5
	_keep = get_viewport().gui_get_focus_owner().get_index() if get_viewport().gui_get_focus_owner() else -1; fill()

func _process(dt: float) -> void: _flash = maxf(0, _flash - dt); queue_redraw()

func _draw() -> void:
	var f := get_theme_font("font"); var s := str(Save.v.coins); var x := size.x - 820; draw_string(f, Vector2(x - f.get_string_size(s, 0, -1, 40).x, 84), s, HORIZONTAL_ALIGNMENT_LEFT, -1, 40, Ui.INK.lerp(Ui.RED, _flash * 2)); Gauges.nut(self, Vector2(x - f.get_string_size(s, 0, -1, 40).x - 28, 70), 15)

func _item(name_: String, note: String, act: Callable) -> Item:
	var b := Item.new(); b.name_ = name_; b.note = note; b.pressed.connect(act); b.focus_entered.connect(func() -> void: ui.sound.emit("ui_move"); _note.text = b.note; b.queue_redraw()); b.focus_exited.connect(b.queue_redraw); b.mouse_entered.connect(b.grab_focus); _list.add_child(b); return b

func _head(s: String) -> void:
	var l := Label.new(); l.text = s; l.add_theme_font_size_override("font_size", 28); l.add_theme_color_override("font_color", Ui.INK); l.custom_minimum_size.y = 56; l.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM; _list.add_child(l)

func _pick(key: String, vals: Array, tints: Array, note: String) -> void:
	var l := Save.look(shown); var at := int(l.get(key, 0)) % vals.size(); var move := func(d: int) -> void:
		var q: Dictionary = Save.v.look.get_or_add(shown, {}); q[key] = posmod(at + d, vals.size()); Save.write(); ui.sound.emit("ui_ok"); ui.refit.emit(shown); _keep = get_viewport().gui_get_focus_owner().get_index() if get_viewport().gui_get_focus_owner() else -1; fill()
	var b := _item(I18n.t("l_" + key), note, move.bind(1)); b.value = "‹  %s  ›" % vals[at]; b.on_move = move
	if not tints.is_empty(): b.tint = Color.hex(int(tints[at]) << 8 | 255)

func fill() -> void:
	for c in _list.get_children(): _list.remove_child(c); c.queue_free()
	for i in _heads.size(): _heads[i].add_theme_color_override("font_color", Ui.AMBER if i == tab else Ui.DIM)
	var t := I18n.t; var own: bool = Save.v.cars.has(shown); var u := Save.ups(shown); var sp: Dictionary = Car.SPECS[shown]; _title.text = t.call(NAMES[shown]); _sub.text = t.call(NAMES[shown] + "_n"); var lv := func(k: String) -> int: return int(u.get(k, 0))
	var top: float = sp.top * (1 + .065 * lv.call("speed") + .015 * lv.call("engine")); var pull: float = sp.pull * (1 + .09 * lv.call("accel") + .04 * lv.call("engine")); var grip: float = sp.grip * (1 + .065 * lv.call("wheels")); var hp := Car.max_hp(shown, lv.call("armour"))
	_bars.rows = [[t.call("b_top"), top / 36, "%d %s" % [roundi(top * (2.237 if Conf.v.unit == "mi" else 3.6)), t.call("mph" if Conf.v.unit == "mi" else "kmh")]], [t.call("b_pull"), pull / 15, "%.1f" % pull], [t.call("b_grip"), grip / 14, "%.1f" % grip], [t.call("b_hp"), hp / 480, str(roundi(hp))]]; _bars.queue_redraw(); _note.text = ""
	match tab:
		0:
			if not own:
				var b := _item(t.call("buy_car"), t.call("n_buy"), func() -> void:
					var ok := Save.pay(sp.price)
					if ok: Save.v.cars.append(shown); Save.v.car = shown; Save.write()
					_done(ok)); b.price = sp.price; b.strong = true
			else:
				for k: String in Save.UPGRADES:
					var l: int = lv.call(k); var b := _item(t.call("u_" + k), t.call("n_" + k), func() -> void: _done(Save.buy_up(shown, k))); b.level = l
					if l < Save.MAX: b.price = Save.UP_COST[l]
					else: b.value = t.call("max")
		1:
			var sp2 := func(k: String) -> Array: return Array(t.call(k).split("|"))
			_pick("paint", sp2.call("p_paint"), Car.PAINTS, t.call("n_look")); _pick("pattern", sp2.call("p_pattern"), [], t.call("n_look")); _pick("rims", sp2.call("p_rims"), Car.RIMS, t.call("n_look")); _pick("lamps", sp2.call("p_lamps"), Car.LIGHTS, t.call("n_look"))
		2:
			for g: String in Save.GUNS:
				_head(t.call("w_" + g))
				if not Save.v.guns.has(g):
					var b := _item(t.call("buy_gun"), t.call("w_" + g + "_n"), func() -> void:
						var ok := Save.pay(Save.GUNS[g].price)
						if ok: Save.v.guns.append(g); Save.write()
						_done(ok)); b.price = Save.GUNS[g].price; b.strong = true; continue
				for k: String in Save.GUNS[g].levels:
					var l := Save.gun(g, k); var b := _item(t.call("w_" + k), "%s\n%s" % [t.call("w_" + g + "_n"), _now(g, k, l)], func() -> void: _done(Save.buy_gun(g, k))); b.level = l
					if l < Save.MAX: b.price = Save.GUN_COST[l]
					else: b.value = t.call("max")
	var all := _list.get_children().filter(func(c: Node) -> bool: return c is Item); var f: Node = _list.get_child(_keep) if _keep >= 0 and _keep < _list.get_child_count() else null
	if not f is Item and not all.is_empty(): f = all[0]
	if f: f.grab_focus.call_deferred()

## Present value and what the next level brings.
func _now(g: String, k: String, l: int) -> String:
	var a: Array = {gun_rate = Save.RATE, gun_reload = Save.RELOAD, gun_mag = Save.MAG, gun_power = Save.POWER, rocket_reload = Save.R_RELOAD, rocket_blast = Save.R_BLAST}.get(g + "_" + k, []); if a.is_empty(): return ""
	var unit := I18n.t({rate = "un_rate", reload = "un_sec", mag = "un_mag", power = "un_power", blast = "m"}[k]); var f := func(x: Variant) -> String: return ("%d" % x if x is int or float(x) == floorf(x) else "%.1f" % x)
	return "%s %s" % [f.call(a[l]), unit] + ("  →  %s %s" % [f.call(a[l + 1]), unit] if l < Save.MAX else "")

func _input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo:
		if e.keycode == KEY_Q: turn(-1)
		elif e.keycode == KEY_E: turn(1)
		elif e.keycode == KEY_TAB: open(tab + 1); get_viewport().set_input_as_handled()
	elif e is InputEventJoypadButton and e.pressed:
		if e.button_index == JOY_BUTTON_LEFT_SHOULDER: turn(-1)
		elif e.button_index == JOY_BUTTON_RIGHT_SHOULDER: turn(1)
		elif e.button_index == JOY_BUTTON_Y: open(tab + 1)
