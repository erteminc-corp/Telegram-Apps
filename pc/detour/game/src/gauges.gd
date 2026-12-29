class_name Gauges
extends Control
## Everything that is drawn on the screen while driving, apart from speed and distance.

const INK := Ui.INK
const DIM := Ui.DIM
const AMBER := Ui.AMBER
const RED := Ui.RED
const GREEN := Color(.45, .85, .55)
var d := {} ## hp max ammo mag reload rocket has_rocket coins gain event yaw car
var font: Font
var _shown := 0.0; var _pop := 0.0; var _last := 0; var _hp := 1.0

func feed(dt: float, data: Dictionary) -> void:
	d = data
	if d.coins > _last: _pop = 1
	_last = d.coins; _pop = maxf(0, _pop - dt * 3); _shown = move_toward(_shown, d.coins, maxf(1, absf(d.coins - _shown) * dt * 8)); _hp = U.damp(_hp, clampf(d.hp / d.max, 0, 1), 3, dt); queue_redraw()

func text(s: String, p: Vector2, size_: int, c: Color, align := HORIZONTAL_ALIGNMENT_LEFT) -> void:
	var w := font.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, size_).x
	if align == HORIZONTAL_ALIGNMENT_RIGHT: p.x -= w
	elif align == HORIZONTAL_ALIGNMENT_CENTER: p.x -= w / 2
	draw_string(font, p + Vector2(0, 2), s, HORIZONTAL_ALIGNMENT_LEFT, -1, size_, Color(0, 0, 0, .6 * c.a)); draw_string(font, p, s, HORIZONTAL_ALIGNMENT_LEFT, -1, size_, c)

## Hexagon nut: the money of this town.
static func nut(on: CanvasItem, c: Vector2, r: float, col := AMBER) -> void:
	var p := PackedVector2Array(); var q := PackedVector2Array()
	for i in 7: var a := i * TAU / 6 + PI / 6; p.append(c + Vector2(cos(a), sin(a)) * r * .80)
	on.draw_polyline(p, col, r * .46, true)
	for i in 21: var a := i * TAU / 20; q.append(c + Vector2(cos(a), sin(a)) * r * .52)
	on.draw_polyline(q, Color(col.r * .55, col.g * .5, col.b * .45, col.a), r * .10, true)

static func spanner(on: CanvasItem, c: Vector2, r: float, col: Color) -> void:
	var u := Vector2(.707, -.707); on.draw_line(c - u * r * .5, c + u * r * .5, col, r * .34, true)
	for e: float in [-1.0, 1.0]:
		var p := PackedVector2Array(); var o := c + u * r * .82 * e
		for i in 11: var a := (-.72 + 1.44 * i / 10.0) * PI + u.angle() + (PI if e > 0 else 0.0); p.append(o + Vector2(cos(a), sin(a)) * r * .34)
		on.draw_polyline(p, col, r * .24, true)

func _bar(p: Vector2, w: float, h: float, k: float, c: Color) -> void:
	draw_rect(Rect2(p, Vector2(w, h)), Color(0, 0, 0, .5)); draw_rect(Rect2(p, Vector2(w * clampf(k, 0, 1), h)), c)

func _draw() -> void:
	if d.is_empty(): return
	var h := size.y; var w := size.x; const X := 50.0; const W := 340.0; var k: float = clampf(d.hp / d.max, 0, 1); var c := RED if k < .3 else INK
	spanner(self, Vector2(X + 12, h - 68), 13, c); text(str(maxi(0, ceili(d.hp))), Vector2(X + 36, h - 58), 30, c); text("/ %d" % roundi(d.max), Vector2(X + 44 + font.get_string_size(str(maxi(0, ceili(d.hp))), 0, -1, 30).x, h - 58), 20, DIM)
	draw_rect(Rect2(X, h - 48, W, 10), Color(0, 0, 0, .5)); draw_rect(Rect2(X, h - 48, W * _hp, 10), Color(RED, .8)); draw_rect(Rect2(X, h - 48, W * k, 10), c)
	for i in range(1, 10): draw_rect(Rect2(X + W * i / 10 - 1, h - 48, 2, 10), Color(0, 0, 0, .35))
	var y := h - 122.0 # machine gun
	for i in 3: draw_rect(Rect2(X + 2 + i * 8, y - 14, 5, 13), AMBER); draw_colored_polygon(PackedVector2Array([Vector2(X + 2 + i * 8, y - 15), Vector2(X + 7 + i * 8, y - 15), Vector2(X + 4.5 + i * 8, y - 22)]), AMBER)
	if d.reload > 0: text(I18n.t("reloading"), Vector2(X + 36, y), 22, DIM); _bar(Vector2(X, y + 9), 200, 4, 1 - d.reload / d.reload_time, DIM)
	else: text(str(d.ammo), Vector2(X + 36, y), 30, INK); text("/ %d" % d.mag, Vector2(X + 44 + font.get_string_size(str(d.ammo), 0, -1, 30).x, y), 20, DIM); _bar(Vector2(X, y + 9), 200, 4, float(d.ammo) / d.mag, AMBER)
	if d.has_rocket:
		y -= 48; var rc := AMBER if d.rocket <= 0 else DIM; draw_colored_polygon(PackedVector2Array([Vector2(X + 2, y - 16), Vector2(X + 17, y - 16), Vector2(X + 26, y - 9), Vector2(X + 17, y - 2), Vector2(X + 2, y - 2)]), rc); draw_colored_polygon(PackedVector2Array([Vector2(X - 3, y - 20), Vector2(X + 5, y - 15), Vector2(X + 5, y - 3), Vector2(X - 3, y + 2)]), rc)
		text(I18n.t("ready") if d.rocket <= 0 else "%d" % ceili(d.rocket), Vector2(X + 36, y), 22, rc); _bar(Vector2(X, y + 9), 200, 4, 1 - d.rocket / d.rocket_time, rc)
	var s := str(roundi(_shown)); text(s, Vector2(w - 50, 66), 40, INK, HORIZONTAL_ALIGNMENT_RIGHT); nut(self, Vector2(w - 50 - font.get_string_size(s, 0, -1, 40).x - 26, 52), 15 + _pop * 5)
	if d.gain > 0: text("+%d" % d.gain, Vector2(w - 50, 98), 22, AMBER, HORIZONTAL_ALIGNMENT_RIGHT)
	var e: Dictionary = d.event
	if e.is_empty(): return
	var m := w / 2; text(I18n.t("e_" + e.kind), Vector2(m, 62), 32, INK, HORIZONTAL_ALIGNMENT_CENTER); var sub := I18n.t("s_" + e.kind)
	if e.kind == "horde": sub = sub % [e.count, Events.HORDE]
	elif e.kind == "army": sub = sub % [e.count, Acts.GUARD]
	text(sub, Vector2(m, 92), 21, DIM, HORIZONTAL_ALIGNMENT_CENTER); _bar(Vector2(m - 130, 104), 260, 4, e.left, AMBER)
	if e.kind == "rescue" and e.count > 0: _bar(Vector2(m - 130, 112), 260, 4, e.count / 100.0, GREEN)
	if e.goal != Vector3.INF: # arrow to the place
		var dx: float = e.goal.x - d.car.x; var dz: float = e.goal.z - d.car.y; var a := -U.angle_diff(atan2(dx, dz), d.yaw) - PI / 2; var o := Vector2(m, 160); var u := Vector2(cos(a), sin(a)); var v := u.orthogonal(); draw_colored_polygon(PackedVector2Array([o + u * 24, o - u * 13 + v * 15, o - u * 5, o - u * 13 - v * 15]), AMBER); text(Ui.far(Vector2(dx, dz).length()), Vector2(m, 212), 22, INK, HORIZONTAL_ALIGNMENT_CENTER)
