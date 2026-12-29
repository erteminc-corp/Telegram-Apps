class_name Props
extends Node3D
## Loose street objects: bins, bags, boxes, leaves, abandoned cars, street lamps.

signal knocked(type: StringName, x: float, z: float, speed: float)
signal lamp_hit(x: float, z: float)
signal fixed(k: Kitbox)
signal wreck_hit(speed: float, w: Wreck, x: float, z: float)

class Body:
	var type: StringName; var pos: Vector3; var q: Quaternion; var v := Vector3.ZERO; var w := Vector3.ZERO; var awake := false; var block: Block; var col: Color; var cd := 0.0
class Wreck:
	var x: float; var z: float; var yaw: float; var vx := 0.0; var vz := 0.0; var w := 0.0; var block: Block; var col: Color; var cd := 0.0; var alarm := 0.0; var armed := false; var police := false; var drive := 0.0; var turn := 0.0; var smash := 0.0 ## drive: seconds it still runs wild
class Kitbox:
	var pos: Vector3; var yaw: float; var block: Block; var key: Vector3i
class Post:
	var l: Block.Lamp; var a := 0.0; var v := 0.0; var f := Vector3.FORWARD; var down := false; var on := 1.0
class Kind:
	var mm: MultiMesh; var e: Vector3; var m: float; var n: int; var count := 0

const BIN := [Color(.12, .3, .16), Color(.09, .13, .24), Color(.2, .2, .21), Color(.36, .26, .05), Color(.3, .09, .07)]
const PAINT := [Color(.32, .05, .04), Color(.35, .36, .37), Color(.05, .08, .16), Color(.03, .03, .035), Color(.5, .49, .45), Color(.09, .17, .13), Color(.42, .3, .08)]
const LEAVES := 420
const POSTS := 260

var town: Town
var bodies: Array[Body] = []
var wrecks: Array[Wreck] = []
var posts: Array[Post] = []
var kits: Array[Kitbox] = []
var dark := 0.0 ## 1 during a blackout
var cam := Vector3.ZERO
var cam_dir := Vector2(0, 1)
var far := 90.0
var leaves := LEAVES
var lamp_lights: Array[SpotLight3D] = []
var _kinds := {}
var _known := {}
var _felled := {}
var _pole: MultiMesh; var _bulb: MultiMesh; var _shell: MultiMesh; var _trim: MultiMesh; var _leaf: MultiMesh
var _lp := PackedVector3Array(); var _lv := PackedVector3Array(); var _lr := PackedVector3Array(); var _lw := PackedVector3Array(); var _ls := PackedFloat32Array(); var _la := PackedByteArray()
var _t := 0.0
var _kit: MultiMesh; var _kit_lights: Array[OmniLight3D] = []; var _taken := {}; var _glows: Array[Vector3] = []
var _noise: Texture2D

func _mat(rough: float, metal := 0.0) -> ShaderMaterial:
	var m := ShaderMaterial.new(); m.shader = load("res://shaders/prop.gdshader"); m.set_shader_parameter("noise_tex", _noise); m.set_shader_parameter("rough", rough); m.set_shader_parameter("metal", metal); return m

func _multi(mesh: Mesh, n: int, colors := true, shadow := true) -> MultiMesh:
	var mm := MultiMesh.new(); mm.transform_format = MultiMesh.TRANSFORM_3D; mm.use_colors = colors; mm.mesh = mesh; mm.instance_count = n; mm.visible_instance_count = 0
	var i := MultiMeshInstance3D.new(); i.multimesh = mm; i.layers = 2; i.gi_mode = GeometryInstance3D.GI_MODE_DYNAMIC; i.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if shadow else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; i.custom_aabb = AABB(Vector3(-1e5, -10, -1e5), Vector3(2e5, 60, 2e5)); add_child(i); return mm

func _kind(name: StringName, k: Kit, e: Vector3, m: float, n: int, rough: float, metal := 0.0) -> void:
	var q := Kind.new(); q.mm = _multi(k.mesh(_mat(rough, metal)), n, true, m >= 1); q.e = e; q.m = m; q.n = n; _kinds[name] = q

func setup(noise: Texture2D) -> void:
	_noise = noise; var k := Color(.55, .55, .55); var dk := Color(.05, .05, .05); var A := Kit.at
	var bin := Kit.new(); var tub := CylinderMesh.new(); tub.top_radius = .40; tub.bottom_radius = .31; tub.height = .92; tub.radial_segments = 4; tub.rings = 0; bin.add(tub, k, Transform3D(Basis(Vector3.UP, PI / 4).scaled(Vector3(1, 1, 1.12)), Vector3(0, .02, 0)))
	for y: float in [.2, .42]: bin.box(.58 - (.42 - y) * .12, .03, .66 - (.42 - y) * .12, Color(.42, .42, .42), A.call(0, y - .05, 0))
	bin.box(.62, .05, .70, Color(.44, .44, .44), A.call(0, .50, .01, -.05)).box(.5, .03, .5, k, A.call(0, .535, .02, -.05)).cyl(.025, .025, .5, dk, A.call(0, .45, -.38, 0, 0, PI / 2), 8).cyl(.1, .1, .05, dk, A.call(.25, -.43, -.27, 0, 0, PI / 2)).cyl(.1, .1, .05, dk, A.call(-.25, -.43, -.27, 0, 0, PI / 2)).box(.2, .2, .01, Color(.9, .9, .85), A.call(0, .12, .345, .1))
	_kind(&"bin", bin, Vector3(.3, .53, .35), 12, 200, .45)
	var can := Kit.new().cyl(.29, .25, .72, Color(.5, .51, .53), A.call(0, 0, 0), 24).cyl(.31, .31, .04, Color(.42, .43, .45), A.call(0, .37, 0), 24).cyl(.05, .3, .09, Color(.5, .51, .53), A.call(0, .43, 0), 24).box(.14, .03, .03, dk, A.call(0, .49, 0))
	for i in 20: var a := i * TAU / 20; can.box(.025, .62, .02, Color(.4, .41, .43), A.call(sin(a) * .275, 0, cos(a) * .275, 0, a))
	_kind(&"can", can, Vector3(.3, .42, .3), 9, 120, .32, .7)
	_kind(&"bag", Kit.new().blob(.3, Color(.035, .035, .04), .85).cyl(.09, .03, .14, Color(.03, .03, .035), A.call(.02, .3, .02, .2), 8), Vector3(.27, .22, .27), 4, 220, .22)
	var bn := Kit.new(); var wd := Color(.30, .20, .12)
	for q in 3: bn.box(1.7, .035, .11, wd, A.call(0, .02, -.14 + q * .13)); bn.box(1.7, .11, .035, wd, A.call(0, .18 + q * .14, -.24 - q * .03, .18))
	for e: float in [-.7, .7]: bn.box(.05, .42, .42, dk, A.call(e, -.2, -.02)); bn.box(.05, .5, .05, dk, A.call(e, .25, -.27, .18))
	_kind(&"bench", bn, Vector3(.86, .42, .28), 16, 60, .7); _kind(&"stone", Kit.new().box(.62, .8, .14, Color(.34, .34, .33), A.call(0, -.1, 0)).cyl(.31, .31, .14, Color(.34, .34, .33), A.call(0, .3, 0, PI / 2), 18).box(.8, .12, .3, Color(.28, .28, .27), A.call(0, -.5, 0)).box(.06, .34, .16, Color(.2, .2, .2), A.call(0, .22, 0)).box(.22, .06, .16, Color(.2, .2, .2), A.call(0, .27, 0)), Vector3(.35, .56, .12), 22, 90, .85)
	_kind(&"shroud", _sheet(), Vector3(.30, .15, .92), 26, 40, .82)
	_kind(&"box", Kit.new().box(.46, .34, .36, Color(.42, .3, .18), A.call(0, 0, 0)).box(.47, .02, .07, Color(.6, .5, .34), A.call(0, .165, 0)).box(.2, .01, .38, Color(.38, .27, .16), A.call(.3, .2, 0, 0, 0, .5)).box(.2, .01, .38, Color(.38, .27, .16), A.call(-.3, .2, 0, 0, 0, -.6)), Vector3(.23, .17, .18), 1.5, 240, .9)
	_kind(&"cone", Kit.new().cyl(.03, .15, .5, Color(.8, .2, .04), A.call(0, .04, 0), 18).cyl(.083, .113, .12, Color(.85, .85, .82), A.call(0, .09, 0), 18, false).box(.38, .04, .38, Color(.6, .14, .03), A.call(0, -.23, 0)), Vector3(.19, .25, .19), 2, 80, .55)
	_kind(&"bottle", Kit.new().cyl(.04, .04, .18, Color(.05, .13, .06), A.call(0, 0, 0), 10).cyl(.014, .036, .1, Color(.05, .13, .06), A.call(0, .13, 0), 10), Vector3(.04, .11, .04), .5, 170, .08)
	_kind(&"tin", Kit.new().cyl(.034, .034, .12, Color(.6, .12, .1), A.call(0, 0, 0), 12).cyl(.035, .035, .012, Color(.7, .7, .7), A.call(0, .06, 0), 12), Vector3(.034, .066, .034), .3, 170, .25, .6)
	var g := Color(.1, .12, .12); _pole = _multi(Kit.new().cyl(.09, .12, .7, g, A.call(0, .35, 0), 14).cyl(.045, .07, 4.6, g, A.call(0, 3, 0), 14).cyl(.11, .11, .04, g, A.call(0, .72, 0), 14).cyl(.03, .035, 1.1, g, A.call(0, 5.25, .5, 1.25), 10).box(.24, .1, .55, g, A.call(0, 5.38, 1.12, -.08)).cyl(.07, .07, .03, g, A.call(0, 4.5, 0), 14).mesh(_mat(.45, .5)), POSTS, false)
	var lm := ShaderMaterial.new(); lm.shader = load("res://shaders/lamp_head.gdshader"); _bulb = _multi(Kit.new().box(.19, .035, .46, Color.WHITE, A.call(0, 5.32, 1.13, -.08)).mesh(lm), POSTS, true, false)
	_saloon(); var gr := Color(.075, .15, .085); var ms := Color(.30, .62, .34, 1.0); var kb := Kit.new().box(.56, .34, .36, gr, A.call(0, .19, 0)).box(.59, .05, .39, Color(.055, .11, .065), A.call(0, .37, 0)).box(.16, .035, .03, dk, A.call(0, .435, 0)).box(.03, .05, .03, dk, A.call(.08, .41, 0)).box(.03, .05, .03, dk, A.call(-.08, .41, 0))
	for e: float in [-.2, .2]: kb.box(.045, .08, .02, Color(.35, .35, .33), A.call(e, .33, .19)); kb.box(.045, .3, .372, Color(.05, .10, .06), A.call(e * 1.25, .19, 0))
	for q: Array in [[Vector3(0, .19, .183), 0.0], [Vector3(0, .19, -.183), PI]]: # a spanner on both long sides
		var b := Basis(Vector3.UP, q[1]); var put := func(x: float, y: float, rz: float) -> Transform3D: return Transform3D(b * Basis(Vector3.BACK, rz), q[0] + b * Vector3(x, y, 0))
		kb.box(.15, .032, .012, ms, put.call(.0, .0, .7))
		for e: float in [-1.0, 1.0]: for d: float in [-.022, .022]: var u := Vector2(cos(.7), sin(.7)); kb.box(.05, .018, .012, ms, put.call(u.x * .092 * e - u.y * d, u.y * .092 * e + u.x * d, .7))
		for e: float in [-1.0, 1.0]: var u := Vector2(cos(.7), sin(.7)); kb.box(.022, .055, .012, ms, put.call(u.x * .072 * e, u.y * .072 * e, .7))
	var km := ShaderMaterial.new(); km.shader = load("res://shaders/kit.gdshader"); km.set_shader_parameter("noise_tex", noise); _kit = _multi(kb.mesh(km), 60, false)
	for i in 3: var l := OmniLight3D.new(); l.light_color = Color(.35, 1, .5); l.omni_range = 3.2; l.light_specular = .1; l.light_volumetric_fog_energy = 1.5; l.visible = false; add_child(l); _kit_lights.append(l)
	var lf := Kit.new() # a folded leaf
	for q: Array in [[-.5, 0.0], [0.0, .5]]:
		for t: Array in [[0, 0], [1, 0], [1, 1], [0, 1]]: var lx := lerpf(q[0], q[1], t[0]); lf.p.append(Vector3(lx, (float(t[1]) - .5) * .62, absf(lx) * .35)); lf.n.append(Vector3(signf(q[0] + q[1]) * -.33, 0, .94)); lf.c.append(Color.WHITE); lf.u.append(Vector2(lx + .5, t[1]))
	lf.x = PackedInt32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); var fm := ShaderMaterial.new(); fm.shader = load("res://shaders/leaf.gdshader"); fm.set_shader_parameter("noise_tex", noise); _leaf = _multi(lf.mesh(fm), LEAVES, true, false); _leaf.visible_instance_count = LEAVES
	_lp.resize(LEAVES); _lv.resize(LEAVES); _lr.resize(LEAVES); _lw.resize(LEAVES); _ls.resize(LEAVES); _la.resize(LEAVES); _lp.fill(Vector3(0, -99, 0))
	for i in LEAVES: var paper := i % 9 == 0; _ls[i] = .2 + randf() * .08 if paper else .075 + randf() * .06; _leaf.set_instance_color(i, Color(.62, .6, .55) if paper else [Color(.42, .2, .05), Color(.5, .3, .07), Color(.3, .13, .04), Color(.45, .38, .1), Color(.24, .17, .08)][randi() % 5]); _leaf.set_instance_transform(i, Transform3D(Basis(), Vector3(0, -99, 0)))
	for i in 10:
		var l := SpotLight3D.new(); l.rotation.x = -PI / 2; l.light_color = Color(1, .60, .28); l.spot_range = 15; l.spot_angle = 68; l.spot_attenuation = .9; l.spot_angle_attenuation = .7; l.shadow_bias = .06; l.shadow_normal_bias = 1.5; l.light_size = .12; l.light_specular = .01; l.light_volumetric_fog_energy = 1.6; l.visible = false; add_child(l); lamp_lights.append(l)

## A body under a sheet: a cloth that lies over a head, a chest, legs and feet.
func _sheet() -> Kit:
	var k := Kit.new(); const NX := 14; const NZ := 34; var h := func(x: float, z: float) -> float:
		var y := 0.0
		for q: Array in [[0.0, .74, .125, .15, .24], [0.0, .36, .25, .34, .235], [.27, .30, .08, .36, .13], [-.27, .30, .08, .36, .13], [.10, -.26, .10, .52, .155], [-.10, -.26, .10, .52, .155], [.10, -.78, .07, .09, .25], [-.11, -.77, .07, .09, .24]]:
			var d := Vector2((x - q[0]) / q[2], (z - q[1]) / q[3]).length(); y = maxf(y, float(q[4]) * (sqrt(1 - d * d) if d < 1 else 0.0)); y = maxf(y, float(q[4]) * exp(-d * d * 1.1) * .80)
		var e := maxf(absf(x) / .40, absf(z) / .98); return y * smoothstep(1.02, .72, e) + sin(x * 21 + z * 5 + sin(z * 9) * 2) * .010 * smoothstep(1.0, .6, e) + sin(z * 31 + x * 13) * .006 - .15
	for a in NZ + 1:
		for b in NX + 1:
			var x := lerpf(-.42, .42, float(b) / NX); var z := lerpf(-1.0, 1.0, float(a) / NZ); var e := .012; k.p.append(Vector3(x + sin(z * 7) * .015, h.call(x, z), z + sin(x * 11) * .02)); k.n.append(Vector3(h.call(x - e, z) - h.call(x + e, z), 2 * e, h.call(x, z - e) - h.call(x, z + e)).normalized()); k.u.append(Vector2.ZERO)
			var s := smoothstep(.26, .05, Vector2(x + .04, (z - .60) * .8).length() + sin(x * 40) * .015 + sin(z * 33) * .015) + smoothstep(.17, .05, Vector2(x - .10, z - .15).length() + sin(z * 40) * .014); k.c.append(Color(.50, .49, .45).lerp(Color(.16, .012, .008), minf(1, s)))
	for a in NZ: for b in NX: var o := a * (NX + 1) + b; k.x.append_array([o, o + 1, o + NX + 1, o + 1, o + NX + 2, o + NX + 1])
	return k

static func _arc(s: PackedVector2Array, cx: float, cy: float, r: float) -> void:
	for i in 13: var a := PI - PI * i / 12; s.append(Vector2(cx + cos(a) * r, cy + sin(a) * r))

## A generic four-door saloon for abandoned cars.
func _saloon() -> void:
	var s := PackedVector2Array([Vector2(-2.2, .32), Vector2(-1.72, .27)]); _arc(s, -1.33, .33, .37); s.append(Vector2(.95, .27)); _arc(s, 1.35, .33, .37)
	for q: Array in [[2.12, .3], [2.2, .55], [2.17, .68], [2.08, .77], [1.9, .82], [1.0, .93], [-.2, .955], [-1.45, .96], [-2.12, .92], [-2.2, .75], [-2.22, .5]]: s.append(Vector2(q[0], q[1]))
	var W := Color.WHITE; var bl := Color(.03, .03, .035); var A := Kit.at; var b := Kit.new().extrude(s, 1.74, .07, W).box(1.12, .03, 1.05, W, A.call(0, 1.435, -.3))
	var t := Kit.new().extrude(PackedVector2Array([Vector2(1.02, .9), Vector2(.28, 1.36), Vector2(.05, 1.415), Vector2(-.2, 1.425), Vector2(-.85, 1.4), Vector2(-1.55, .93)]), 1.46, .09, Color(.03, .04, .045), .32, .92)
	t.box(1.7, .14, .1, bl, A.call(0, .42, 2.2)).box(1.7, .14, .1, bl, A.call(0, .42, -2.22)).box(.9, .12, .05, bl, A.call(0, .64, 2.17)).box(.5, .11, .02, Color(.75, .75, .7), A.call(0, .45, 2.26)).box(.5, .11, .02, Color(.75, .75, .7), A.call(0, .62, -2.24))
	for x: float in [-1.0, 1.0]:
		for q: Array in [[1.0, .92, .27, 1.38], [-.24, .94, -.3, 1.41], [-1.5, .95, -.86, 1.4]]: var dy: float = q[3] - q[1]; var dz: float = q[2] - q[0]; b.box(.05, Vector2(dy, dz).length(), .09, W, A.call(x * .665, (q[1] + q[3]) / 2, (q[0] + q[2]) / 2, atan2(dz, dy), 0, x * .16))
		b.box(.14, .1, .08, W, A.call(x * .93, .98, .78)); t.box(.34, .13, .06, Color(.6, .62, .62), A.call(x * .64, .64, 2.185)).box(.3, .15, .05, Color(.35, .02, .02), A.call(x * .66, .74, -2.225))
		for z: float in [.4, -.85]: t.box(.03, .03, .16, bl, A.call(x * .875, .8, z - .25))
		for z: float in [.92, -.26]: t.box(.006, .55, .008, bl, A.call(x * .872, .62, z))
		for z: float in [1.35, -1.33]: t.cyl(.325, .325, .2, Color(.025, .025, .027), A.call(x * .76, .325, z, 0, 0, PI / 2), 26).cyl(.2, .2, .205, Color(.35, .36, .37), A.call(x * .762, .325, z, 0, 0, PI / 2), 10).cyl(.06, .06, .215, bl, A.call(x * .762, .325, z, 0, 0, PI / 2), 8)
	var lb := Kit.new().box(1.1, .06, .26, bl, A.call(0, 1.49, -.3)).box(.40, .12, .24, Color(.02, .06, .35), A.call(-.33, 1.57, -.3)).box(.40, .12, .24, Color(.35, .02, .02), A.call(.33, 1.57, -.3)).box(.22, .11, .22, Color(.6, .6, .6), A.call(0, 1.565, -.3))
	for x: float in [-1.0, 1.0]: lb.box(.012, .20, 3.6, Color(.02, .05, .22), A.call(x * .878, .62, 0))
	_bar = _multi(lb.mesh(_mat(.2)), 24, false, false)
	for q in 2: for e in 2: var l := OmniLight3D.new(); l.light_color = [Color(.10, .22, 1), Color(1, .08, .05)][e]; l.omni_range = 15; l.light_volumetric_fog_energy = 5; l.light_specular = .4; l.visible = false; add_child(l); _flash.append(l)
	_shell = _multi(b.mesh(_mat(.28, .15)), 70); _trim = _multi(t.mesh(_mat(.18)), 70, false)

func clear() -> void:
	kits.clear(); _taken.clear(); _glows.clear(); dark = 0; bodies.clear(); wrecks.clear(); posts.clear(); _known.clear(); _felled.clear(); _lp.fill(Vector3(0, -99, 0))

func sync(blocks: Dictionary, cx: float, cz: float) -> void:
	var live := {}
	for k: Vector2i in blocks: live[blocks[k]] = true
	bodies = bodies.filter(func(b: Body) -> bool: return live.has(b.block)); wrecks = wrecks.filter(func(w: Wreck) -> bool: return live.has(w.block)); kits = kits.filter(func(k: Kitbox) -> bool: return live.has(k.block)); var count := {}
	for b in bodies: count[b.type] = count.get(b.type, 0) + 1
	for c: Block in live:
		if _known.has(c): continue
		for s in c.spawns:
			var d: Kind = _kinds[s.type]
			if count.get(s.type, 0) >= d.n: continue
			var q := town.collide(Vector2(s.x, s.z), .32)
			if q.distance_to(Vector2(cx, cz)) < 8.5: continue
			var lay := s.type == &"bottle" or s.type == &"tin" or (s.type == &"can" and s.seed01 > .7) or (s.type == &"bin" and s.seed01 > .86); var b := Body.new(); b.type = s.type; b.pos = Vector3(q.x, town.ground(q.x, q.y) + (d.e.z if lay else d.e.y), q.y); b.q = Quaternion.from_euler(Vector3(PI / 2 if lay else 0.0, s.yaw, 0)); b.block = c; var g := .8 + s.seed01 * .4
			b.col = BIN[int(s.seed01 * 4.99)] * 1.9 if s.type == &"bin" else Color(g, g, g); bodies.append(b); count[s.type] = count.get(s.type, 0) + 1
		for s in c.cars:
			if Vector2(s.x - cx, s.z - cz).length() < 9 or wrecks.size() >= 70: continue
			var w := Wreck.new(); w.x = s.x; w.z = s.z; w.yaw = s.yaw; w.block = c; w.col = PAINT[int(s.seed01 * 6.99)]; w.police = s.type == &"police" or fposmod(s.seed01 * 31, 1) < .10; if w.police: w.col = Color(.62, .63, .64)
			w.armed = fposmod(s.seed01 * 13, 1) < .3; wrecks.append(w)
		for n in c.kits.size():
			var key := Vector3i(c.i, c.j, n); var sp := c.kits[n]
			if _taken.get(key, -999.0) > _t - 240: continue
			var q := Vector2(sp.x, sp.z) if sp.y != 0 else town.collide(Vector2(sp.x, sp.z), .5)
			if sp.y == 0 and not town.open(q.x, q.y): continue
			var k := Kitbox.new(); k.pos = Vector3(q.x, town.ground(q.x, q.y, sp.y), q.y); k.yaw = sp.yaw; k.block = c; k.key = key; kits.append(k)
	_known = live; posts.clear(); _glows.clear(); _beacons.clear(); _fires.clear()
	for c: Block in live: _glows.append_array(c.glows); _beacons.append_array(c.beacons); _fires.append_array(c.fires)
	for c: Block in live:
		for l in c.lamps:
			if posts.size() >= POSTS: break
			var f: Post = _felled.get(l.key)
			if not f: f = Post.new(); f.l = l; f.on = 0.0 if l.seed01 < .1 else 1.0
			posts.append(f)

func _seen(x: float, z: float, m: float) -> bool:
	var dx := x - cam.x; var dz := z - cam.z; var l := dx * cam_dir.x + dz * cam_dir.y; return l > -m - 6 and l < far + 6 and absf(dx * cam_dir.y - dz * cam_dir.x) < maxf(0, l) * 1.7 + m + 6

## How bright a lamp burns now.
func power(s: Post) -> float:
	var f := s.l.seed01
	if s.down: return 0
	if dark > 0: return s.on * (1 - dark) * (1.0 if dark < .1 else .4 + .6 * absf(sin(_t * 40 + f * 20)))
	return s.on * (1.0 if f < .86 or sin(_t * 13 + f * 90) * sin(_t * 4.7 + f * 50) > -.25 else .12)

func tick(dt: float, car: Car, wind: Vector2) -> void:
	_t += dt; var fx := sin(car.yaw); var fz := cos(car.yaw); var sp := Vector2(car.vx, car.vz).length()
	for k: StringName in _kinds: _kinds[k].count = 0
	for b in bodies:
		var d: Kind = _kinds[b.type]; var dx := b.pos.x - car.x; var dz := b.pos.z - car.z; b.cd -= dt
		if dx * dx + dz * dz < 12:
			var lx := dx * fz - dz * fx; var lz := dx * fx + dz * fz; var r := minf(d.e.x, d.e.z) * .8; var ex := car.hw + r - absf(lx); var ez := car.hl + r - absf(lz)
			if ex > 0 and ez > 0 and absf(b.pos.y - car.y) < 1.4:
				if ez < ex: var s := ez * (1.0 if lz >= 0 else -1.0); b.pos.x += fx * s; b.pos.z += fz * s
				else: var s := ex * (1.0 if lx >= 0 else -1.0); b.pos.x += fz * s; b.pos.z -= fx * s
				if sp > .6:
					var k := .9 if d.m < 1 else 1.12; var sd := lx / car.hw * sp * .3; b.v = Vector3(car.vx * k + fz * sd, maxf(b.v.y, minf(6.5, sp * (.14 + randf() * .2))), car.vz * k - fx * sd); b.w = Vector3(fz, 0, -fx) * sp * (.5 + randf() * .5) + Vector3(randf() - .5, randf() - .5, randf() - .5) * sp * .7; b.awake = true
					if b.cd < 0:
						b.cd = .5; knocked.emit(b.type, b.pos.x, b.pos.z, sp)
						if d.m > 3: car.shove(1 - minf(.06, d.m * .004))
		if b.awake: _roll(b, d, dt)
		if d.count < d.n and _seen(b.pos.x, b.pos.z, 1.5): d.mm.set_instance_transform(d.count, Transform3D(Basis(b.q), b.pos)); d.mm.set_instance_color(d.count, b.col); d.count += 1
	for k: StringName in _kinds: _kinds[k].mm.visible_instance_count = _kinds[k].count
	var wn := 0; _kits(car); var m := car.push; var give := clampf(.65 / pow(m, .7), .1, .85)
	for w in wrecks: # heavy, but they give way
		w.cd -= dt; w.alarm = maxf(0, w.alarm - dt); var dx := w.x - car.x; var dz := w.z - car.z
		if dx * dx + dz * dz < 36 and absf(car.y) < 1.05:
			for a: float in [car.hl - .9, 0.0, .9 - car.hl]:
				for b: float in [1.35, 0.0, -1.35]:
					var px := w.x + sin(w.yaw) * b; var pz := w.z + cos(w.yaw) * b; var qx := car.x + fx * a; var qz := car.z + fz * a; var ex := px - qx; var ez := pz - qz; var l := sqrt(ex * ex + ez * ez); var o := car.hw + .78 - l
					if o <= 0 or l < 1e-3: continue
					var nx := ex / l; var nz := ez / l; var rv := (car.vx - w.vx) * nx + (car.vz - w.vz) * nz; w.x += nx * o * (1 - give); w.z += nz * o * (1 - give); car.x -= nx * o * give; car.z -= nz * o * give
					if rv > 0:
						if w.drive > 0: w.drive = 0; w.smash = rv
						w.vx += nx * rv * (1 - give) * 1.5; w.vz += nz * rv * (1 - give) * 1.5; w.w += b * (cos(w.yaw) * nx - sin(w.yaw) * nz) * rv * .18; car.shove(1 - minf(.5, rv * .035))
						if w.cd < 0 and rv > 1.5: w.cd = .5; wreck_hit.emit(rv, w, (px + qx) / 2, (pz + qz) / 2)
		if w.drive > 0: w.drive -= dt; w.yaw += w.turn * dt; w.vx = sin(w.yaw) * 17; w.vz = cos(w.yaw) * 17; w.w = 0
		if absf(w.vx) + absf(w.vz) + absf(w.w) > .01:
			var f := exp(-3.2 * dt); w.x += w.vx * dt; w.z += w.vz * dt; w.yaw += w.w * dt; w.vx *= f; w.vz *= f; w.w *= f
			for b: float in [1.35, -1.35]: var p := Vector2(w.x + sin(w.yaw) * b, w.z + cos(w.yaw) * b); var q := town.collide(p, .86); w.x += q.x - p.x; w.z += q.y - p.y; if town.hit and w.drive > 0 and absf(w.vx * town.n.x + w.vz * town.n.y) > 4: w.drive = 0; w.smash = 15; w.vx *= -.15; w.vz *= -.15; w.w = (randf() - .5) * 3
		if not _seen(w.x, w.z, 6): continue
		var c := cos(w.yaw) * .76; var s := sin(w.yaw) * .76; var g0 := town.ground(w.x + c, w.z - s); var g1 := town.ground(w.x - c, w.z + s); var t := Transform3D(Basis.from_euler(Vector3(0, w.yaw, (g0 - g1) / 1.52)), Vector3(w.x, (g0 + g1) / 2, w.z)); _shell.set_instance_transform(wn, t); _trim.set_instance_transform(wn, t); _shell.set_instance_color(wn, w.col); wn += 1
	_bars(car); _shell.visible_instance_count = wn; _trim.visible_instance_count = wn
	var ln := 0; var near := []
	for s in posts:
		var p := s.l.pos; var dx := p.x - car.x; var dz := p.z - car.z
		if not s.down and dx * dx + dz * dz < 12 and absf(car.y) < 2:
			var lx := dx * fz - dz * fx; var lz := dx * fx + dz * fz
			if absf(lx) < car.hw + .1 and absf(lz) < car.hl + .1:
				if sp > 3.5 or m > 2 and sp > 1.5: s.down = true; s.f = Vector3(car.vx, 0, car.vz) / sp; s.v = .8 + sp * .06; _felled[s.l.key] = s; lamp_hit.emit(p.x, p.z); car.shove(.82)
				else: var k := (car.hl + .1 - absf(lz)) * signf(lz); car.x -= fx * k; car.z -= fz * k; car.shove(.3)
		if s.down and s.a < 1.5: s.v += sin(s.a + .15) * 5 * dt; s.a = minf(1.5, s.a + s.v * dt)
		if not _seen(p.x, p.z, 7): continue
		var b := Basis(Vector3.UP, atan2(s.l.dir.x, s.l.dir.z))
		if s.a > 0: b = Basis(Vector3(s.f.z, 0, -s.f.x).normalized(), s.a) * b
		var t := Transform3D(b, p + Vector3(0, .05, 0)); var k := power(s); _pole.set_instance_transform(ln, t); _bulb.set_instance_transform(ln, t); _bulb.set_instance_color(ln, Color(k, k, k)); ln += 1
		if s.on > 0 and not s.down: var h := p + s.l.dir * 1.15; near.append([Vector2(h.x - cam.x - cam_dir.x * 14, h.z - cam.z - cam_dir.y * 14).length(), h + Vector3(0, 5.22, 0), k])
	for g in _glows: near.append([Vector2(g.x - cam.x - cam_dir.x * 14, g.z - cam.z - cam_dir.y * 14).length() * .8, g, .62 * (1 - dark)])
	_pole.visible_instance_count = ln; _bulb.visible_instance_count = ln; near.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0]); _lamps(near); _barrels(dt, car); _leaves(dt, car, wind, sp, fx, fz)

var _bar: MultiMesh; var _flash: Array[OmniLight3D] = []; var fx: Fx; var _beacons: Array[Vector3] = []; var _fires: Array[Vector3] = []; var _fire_lights: Array[OmniLight3D] = []
## Light bars of police cars. The two nearest still flash; so do the lamps at the station.
func _bars(car: Car) -> void:
	var n := 0; var near := []
	for w in wrecks:
		if not w.police or n >= 24: continue
		_bar.set_instance_transform(n, Transform3D(Basis(Vector3.UP, w.yaw), Vector3(w.x, town.ground(w.x, w.z), w.z))); n += 1; var d := Vector2(w.x - car.x, w.z - car.z).length(); if d < 60 and w.col.r > .3: near.append([d, Vector3(w.x, 1.75 + town.ground(w.x, w.z), w.z), w.yaw])
	_bar.visible_instance_count = n
	for p in _beacons: var d := Vector2(p.x - car.x, p.z - car.z).length(); if d < 60: near.append([d, p, 0.0])
	near.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	for m in 4:
		var q := m >> 1; var e := m % 2; var l := _flash[m]; l.visible = q < near.size()
		if l.visible: var t := fposmod(_t * 1.7 + q * .37 + e * .5, 1.0); l.position = near[q][1] + Basis(Vector3.UP, near[q][2]) * Vector3(e * .8 - .4, .1, 0); l.light_energy = (5.0 if t < .10 or (t > .18 and t < .28) else 0.0) * clampf((60 - float(near[q][0])) / 15, 0, 1)

## Barrels that burn by the kerb.
func _barrels(dt: float, car: Car) -> void:
	var near := []
	for p in _fires: var d := Vector2(p.x - car.x, p.z - car.z).length(); if d < 48: near.append([d, p])
	near.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	while _fire_lights.size() < 3: var l := OmniLight3D.new(); l.light_color = Color(1, .45, .14); l.omni_range = 9; l.light_volumetric_fog_energy = 2; l.light_specular = .2; l.shadow_enabled = false; add_child(l); _fire_lights.append(l)
	for i in 3:
		var l := _fire_lights[i]; l.visible = i < near.size()
		if l.visible: var p: Vector3 = near[i][1]; l.position = p + Vector3(sin(_t * 9 + i) * .05, .5, cos(_t * 11) * .05); l.light_energy = (2.4 + sin(_t * 17 + i * 3) * .4 + sin(_t * 29 + i) * .4) * clampf((48 - float(near[i][0])) / 12, 0, 1); if randf() < dt * 13: fx.fire(p, 0, 0, .26, .16)

var lamp_count := 8
func _lamps(near: Array) -> void:
	var edge: float = near[lamp_count][0] if near.size() > lamp_count else 60.0 # the last ones fade so that nothing pops
	for i in lamp_lights.size():
		var l := lamp_lights[i]; l.visible = i < lamp_count and i < near.size()
		if l.visible: var q: Array = near[i]; l.position = q[1]; l.light_energy = 11 * float(q[2]) * clampf((edge - float(q[0])) / 5, 0, 1)

## Repair boxes: shown, lit up a little, collected.
func _kits(car: Car) -> void:
	var n := 0; var close := []; var got: Kitbox = null
	for k in kits:
		var l := car.local(k.pos.x, k.pos.z)
		if absf(l.x) < car.hw + .55 and absf(l.y) < car.hl + .55 and absf(k.pos.y - car.y) < 1.6: got = k
		if n < 60 and _seen(k.pos.x, k.pos.z, 1): _kit.set_instance_transform(n, Transform3D(Basis(Vector3.UP, k.yaw), k.pos)); n += 1
		var d := l.length(); if d < 45: close.append([d, k.pos])
	_kit.visible_instance_count = n; close.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	for i in 3:
		var l := _kit_lights[i]; l.visible = i < close.size()
		if l.visible: l.position = close[i][1] + Vector3(0, .75, 0); l.light_energy = (.55 + .2 * sin(_t * 2 + i)) * clampf((45 - float(close[i][0])) / 12, 0, 1)
	if got: fixed.emit(got)

func take(k: Kitbox) -> void: _taken[k.key] = _t; kits.erase(k)

## Throws loose things and abandoned cars away from an explosion.
func blast(x: float, z: float, r: float) -> void:
	for b in bodies:
		var d := Vector2(b.pos.x - x, b.pos.z - z); var l := d.length(); var m: float = _kinds[b.type].m
		if l < r * 1.4: var f := (1.4 - l / r) * 11 / (1 + m * .06); d = d / maxf(l, .1); b.v = Vector3(d.x * f, f * .7, d.y * f); b.w = Vector3(randf() - .5, randf() - .5, randf() - .5) * f * 2; b.awake = true
	for w in wrecks:
		var d := Vector2(w.x - x, w.z - z); var l := d.length()
		if l < r * 1.3: var f := (1.3 - l / r) * 7; d = d / maxf(l, .1); w.vx += d.x * f; w.vz += d.y * f; w.w += (randf() - .5) * f * .6; w.col = w.col.lerp(Color(.02, .02, .02), .7)

func _roll(b: Body, d: Kind, dt: float) -> void:
	b.v.y -= 12 * dt; b.pos += b.v * dt; var w := b.w.length()
	if w > 1e-3: b.q = (Quaternion(b.w / w, w * dt) * b.q).normalized()
	var p := town.collide(Vector2(b.pos.x, b.pos.z), d.e.x * .8, b.pos.y - d.e.y)
	if town.hit:
		b.pos.x = p.x; b.pos.z = p.y; var k := b.v.x * town.n.x + b.v.z * town.n.y
		if k < 0:
			b.v.x -= 1.35 * k * town.n.x; b.v.z -= 1.35 * k * town.n.y; b.w *= .7
			if k < -3 and b.cd < 0: b.cd = .3; knocked.emit(b.type, b.pos.x, b.pos.z, -k * .6)
	var m := Basis(b.q); var ys := Vector3(m.x.y, m.y.y, m.z.y); var g := town.ground(b.pos.x, b.pos.z, b.pos.y) + absf(ys.x) * d.e.x + absf(ys.y) * d.e.y + absf(ys.z) * d.e.z
	if b.pos.y >= g: return
	b.pos.y = g; var hit := -b.v.y
	if hit > 1.4:
		b.v.y = hit * .32
		if hit > 3 and b.cd < 0: b.cd = .3; knocked.emit(b.type, b.pos.x, b.pos.z, hit * .5)
	else: b.v.y = 0
	var f := exp(-2.6 * dt); b.v.x *= f; b.v.z *= f; b.w = b.w.lerp(Vector3(b.v.z, 0, -b.v.x) / d.e.x * .5, 1 - exp(-6 * dt)); var v2 := b.v.x * b.v.x + b.v.z * b.v.z
	if v2 < 2.5: # settle on the nearest flat side
		var k := ys.abs().max_axis_index(); var c := (m[k] * signf(ys[k])).cross(Vector3.UP); b.w = b.w.lerp(c * 9, 1 - exp(-10 * dt))
		if v2 < .02 and c.length_squared() < .02 and hit < .4: b.awake = false; b.w = Vector3.ZERO; b.v = Vector3.ZERO

func _leaves(dt: float, car: Car, wind: Vector2, sp: float, fx: float, fz: float) -> void:
	var gust := maxf(0, sin(_t * .37) * sin(_t * .23 + 1) - .35) * 4; _leaf.visible_instance_count = leaves
	for i in leaves:
		var p := _lp[i]; var dx := p.x - car.x; var dz := p.z - car.z; var f := dx * fx + dz * fz; var fresh := false
		if p.y < -50 or dx * dx + dz * dz > 46 * 46 or f < -20: # reuse it ahead of the car
			var first := p.y < -50; var d := 2 + randf() * 40 if first else 26 + randf() * 18; var an := car.yaw + (randf() - .5) * (6.0 if first else 1.1); var q := town.collide(Vector2(car.x + sin(an) * d, car.z + cos(an) * d), .15 + randf() * .8, car.y)
			p = Vector3(q.x, town.ground(q.x, q.y, car.y) + .012, q.y); _lv[i] = Vector3.ZERO; _lr[i] = Vector3(-PI / 2 + (randf() - .5) * .3, randf() * TAU, 0); _lw[i] = Vector3.ZERO; _la[i] = 0; fresh = true; dx = p.x - car.x; dz = p.z - car.z; f = dx * fx + dz * fz
		var lx := dx * fz - dz * fx
		if sp > 2.5 and absf(lx) < 2.1 and f > -4.6 and f < 2.6 and absf(p.y - car.y) < 2:
			var k := sp * dt * (1 - absf(lx) / 2.4) * .35; var s := signf(lx) * sp * .35; _lv[i] += Vector3((car.vx * .8 + fz * s + (randf() - .5) * sp) * k, (.5 + randf()) * sp * k * 1.4, (car.vz * .8 - fx * s + (randf() - .5) * sp) * k); _lw[i] = Vector3(randf() - .5, randf() - .5, randf() - .5) * 16; _la[i] = 1
		elif not _la[i] and gust > .2 and randf() < gust * dt * .5: _la[i] = 1; _lv[i] = Vector3(wind.x * 1.6, .5 + randf() * 1.4, wind.y * 1.6); _lw[i] = Vector3(randf() - .5, 0, randf() - .5) * 10
		if _la[i]:
			var t := _t * 3 + i; var dr := exp(-1.7 * dt); var v := _lv[i]; var r := _lr[i]; var w := _lw[i]; v = Vector3(v.x * dr + (wind.x * (.5 + gust) + sin(t) * 1.4) * dt, v.y * exp(-2.4 * dt) - 3.4 * dt + sin(t * 1.7) * dt, v.z * dr + (wind.y * (.5 + gust) + cos(t * .8) * 1.4) * dt); var q := town.collide(Vector2(p.x + v.x * dt, p.z + v.z * dt), .1, p.y)
			if town.hit: v.x *= .3; v.z *= .3
			p = Vector3(q.x, p.y + v.y * dt, q.y); r += w * dt; w *= exp(-.7 * dt); var g := town.ground(q.x, q.y, p.y) + .012
			if p.y < g:
				p.y = g; v.y = 0; var fr := exp(-6 * dt); v.x *= fr; v.z *= fr; w.x = 0; w.z = 0; r.x = U.damp(fmod(r.x, TAU), -PI / 2, 14, dt); r.z = U.damp(fmod(r.z, TAU), 0, 14, dt)
				if v.x * v.x + v.z * v.z < .02 and absf(r.x + PI / 2) < .1: _la[i] = 0
			_lv[i] = v; _lr[i] = r; _lw[i] = w
		elif not fresh: continue
		_lp[i] = p; var s2 := _ls[i]; _leaf.set_instance_transform(i, Transform3D(Basis.from_euler(_lr[i]).scaled(Vector3(s2, s2, s2)), p))
