class_name Driver
extends Node3D
## The one behind the wheel: sits in the seat, holds the wheel, looks where the car goes.

enum {PEL, SPI, CHE, NEC, HEA, UAL, LAL, HAL, UAR, LAR, HAR, THL, CAL, FOL, THR, CAR_, FOR}
const NONE := Vector3(.001, .001, .001)
const SIZE := .95

var _s := Skeleton3D.new(); var _m := MeshInstance3D.new(); var _j: PackedVector3Array; var _b: Array[Basis] = []; var _p := PackedVector3Array(); var _info := {}; var _pel := Vector3.ZERO

func setup(def: Dictionary) -> void:
	_j = def.joints; add_child(_s); _b.resize(17); _p.resize(17)
	for i in 17: _s.add_bone("b%d" % i); _s.set_bone_parent(i, Crowd.PARENT[i]); var o := _j[i] - (_j[Crowd.PARENT[i]] if i else Vector3.ZERO); _s.set_bone_rest(i, Transform3D(Basis.IDENTITY, o)); _s.set_bone_pose_position(i, o)
	_s.add_child(_m); _m.skin = def.skin; _m.skeleton = NodePath(".."); _m.mesh = def.near; _m.layers = 2
	for q: Array in [["cut", Vector2.ZERO], ["skin", Vector4(.62, .43, .33, .1)], ["top", Vector4(.10, .075, .055, .1)], ["pants", Vector4(.05, .06, .08, 0)], ["hair", Vector4(.05, .035, .025, .3)]]: _m.set_instance_shader_parameter(q[0], q[1])

func sit(info: Dictionary) -> void:
	_info = info; var q: Array = info.seat; _pel = Vector3(q[0], minf(float(q[1]) + .07, float(info.roof_in) - .05 - .84 * SIZE), float(q[2]) + .05)

func show_head(on: bool) -> void:
	_m.set_instance_shader_parameter("skin", Vector4(.62, .43, .33, .1) if on else Vector4(.05, .03, .02, 0)) # what shows of the hands is glove
	for i: int in [NEC, HEA]: _s.set_bone_pose_scale(i, Vector3.ONE if on else NONE)

## Turns a chain of two bones so that its end reaches a point; `pole` is where the elbow or knee goes.
func _reach(up: int, low: int, end: int, to: Vector3, pole: Vector3, stretch := 1.0) -> void:
	var o := _p[up]; var l1 := _j[up].distance_to(_j[low]) * SIZE; var l2 := _j[low].distance_to(_j[end]) * SIZE; var d := to - o; var n := d.length(); var k := clampf(n / (l1 + l2) * 1.001, 1, stretch); l1 *= k; l2 *= k
	n = clampf(n, absf(l1 - l2) + .01, l1 + l2 - .001); d = d.normalized(); var side := (pole - d * pole.dot(d)).normalized(); var c := clampf((l1 * l1 + n * n - l2 * l2) / (2 * l1 * n), -1, 1); var mid := o + d * l1 * c + side * l1 * sqrt(1 - c * c); var tip := o + d * n
	_b[up] = Basis(Quaternion((_j[low] - _j[up]).normalized(), (mid - o).normalized())); _b[low] = Basis(Quaternion((_j[end] - _j[low]).normalized(), (tip - mid).normalized())); _p[low] = mid; _p[end] = tip; _b[end] = _b[low]

## look: where the head turns; l and r: the wrists, in the space of the car body.
func pose(look: float, l: Vector3, r: Vector3, gas: float, brake: float, sway: float) -> void:
	_b[PEL] = Basis.from_euler(Vector3(-.10, 0, 0)); _b[SPI] = Basis.from_euler(Vector3(-.10, look * .1, sway * .5)); _b[CHE] = Basis.from_euler(Vector3(.02, look * .2, sway)); _b[NEC] = Basis.from_euler(Vector3(.10, look * .5, sway * .4)); _b[HEA] = Basis.from_euler(Vector3(.02, look, 0)); _p[PEL] = _pel
	for i: int in [SPI, CHE, NEC, HEA, UAL, UAR, THL, THR]: var q: int = Crowd.PARENT[i]; _p[i] = _p[q] + _b[q] * ((_j[i] - _j[q]) * SIZE)
	_reach(UAL, LAL, HAL, l, Vector3(.75, -1, -.2), 1.25); _reach(UAR, LAR, HAR, r, Vector3(-.75, -1, -.2), 1.25)
	var f: Array = _info.pedal; var foot := func(x: float, d: float) -> Vector3: return Vector3(float(f[0]) + x, float(f[1]) + .05 - d * .02, minf(_pel.z + .84, float(f[2]) - .10 + d * .05))
	_reach(THL, CAL, FOL, foot.call(.16, 0), Vector3(.35, 1, .2)); _reach(THR, CAR_, FOR, foot.call(.0 if brake > .05 else -.12, maxf(gas, brake)), Vector3(-.25, 1, .2)); _b[FOL] = Basis.from_euler(Vector3(-.5, .15, 0)); _b[FOR] = Basis.from_euler(Vector3(-.5 + maxf(gas, brake) * .3, -.12, 0))
	_s.transform = Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * SIZE), Vector3.ZERO)
	for i in 17:
		var q: int = Crowd.PARENT[i]
		if q < 0: _s.set_bone_pose_position(i, _p[i] / SIZE); _s.set_bone_pose_rotation(i, _b[i].get_rotation_quaternion())
		else: var inv := _b[q].inverse(); _s.set_bone_pose_position(i, inv * (_p[i] - _p[q]) / SIZE); _s.set_bone_pose_rotation(i, (inv * _b[i]).get_rotation_quaternion())
	_s.set_bone_pose_scale(HAL, NONE); _s.set_bone_pose_scale(HAR, NONE)
