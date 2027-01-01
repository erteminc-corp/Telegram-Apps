class_name Crowd
extends Node3D
## People and the infected. Behaviour, poses for a 17-bone rig, falling after a hit.

enum { PEL, SPI, CHE, NEC, HEA, UAL, LAL, HAL, UAR, LAR, HAR, THL, CAL, FOL, THR, CAR_, FOR }
const PARENT := [-1, PEL, SPI, CHE, NEC, CHE, UAL, LAL, CHE, UAR, LAR, PEL, THL, CAL, PEL, THR, CAR_]
enum St { WALK, FLEE, WANDER, CHASE, ATTACK, CAUGHT, WAIT, TURN, FLY, DOWN }
const SKIN := [Color(.78, .56, .44), Color(.68, .47, .35), Color(.5, .33, .24), Color(.84, .64, .53), Color(.34, .22, .16)]
const ZSKIN := [Color(.42, .46, .36), Color(.5, .48, .4), Color(.36, .4, .38)]
const TOPS := [Color(.45, .1, .09), Color(.12, .2, .34), Color(.55, .52, .44), Color(.12, .13, .14), Color(.16, .28, .2), Color(.6, .42, .12), Color(.3, .22, .32), Color(.62, .6, .58), Color(.2, .32, .4)]
const PANTS := [Color(.1, .13, .2), Color(.09, .09, .1), Color(.27, .23, .17), Color(.18, .2, .22)]
const HAIR := [Color(.05, .035, .025), Color(.14, .08, .04), Color(.35, .24, .12), Color(.3, .3, .3), Color(.22, .07, .03)]

signal hit(a: Agent, speed: float)
signal killed(a: Agent, how: StringName) ## shot, blast or cut
signal rammed(a: Agent, speed: float) ## something too big to knock over
signal scream(a: Agent, caught: bool)
signal groan(a: Agent, attack: bool)
signal claw(a: Agent)
signal step(a: Agent)
signal turned(a: Agent)
signal fell(a: Agent, speed: float)

class Agent:
	var hp := 100.0; var cut := Vector2.ZERO; var brute := false; var lure := false ## lure: belongs to a random event
	var body: int; var male: bool; var zombie: bool; var state: int; var x: float; var y: float; var z: float; var yaw: float; var spd := 0.0; var want := 0.0; var phase: float; var t: float; var seed01: float; var runner: bool; var cw := 1
	var vx := 0.0; var vy := 0.0; var vz := 0.0; var rx := 0.0; var ry := 0.0; var rz := 0.0; var wx := 0.0; var wy := 0.0; var wz := 0.0; var blood := 0.0; var scale := 1.0; var foe: Agent; var voice := 1.0; var dead := false; var crawl := false
	var tx: float; var tz: float; var cd := 0.0; var nav := 0.0; var px: float; var pz: float; var free := true; var stuck := 0.0; var hold := 0.0; var danger := 0.0; var ax := 0.0; var az := 0.0; var h: PackedFloat32Array; var age := 0.0
	var arms := false; var aim := 0.0; var kick := 0.0 ## a soldier, where they point the rifle
	var stalk := false; var falls := false; var rises := false ## falls: came off a roof; rises: gets up again after it
	var skel: Skeleton3D; var mesh: MeshInstance3D; var far := false; var shown := false

var town: Town
var agents: Array[Agent] = []
var limit := 60
var heat := 0.0
var reach := 90.0
var lod := 26.0
var wrecks: Array = []
var horn := false
var blades := 0.0 ## how sharp the saws on the bumper are, 0 when there are none
var blade_w := 0.0 ## how far they reach to the sides
var gore := true
var cam := Vector3.ZERO
var cam_dir := Vector2(0, 1)
var _defs: Array[Dictionary]
var _pool: Array = []
var _fix: Array[Array] = []
var _r := RandomNumberGenerator.new()
var _frame := 0
var _time := 0.0

func setup(defs: Array[Dictionary]) -> void:
	_defs = defs
	for d in defs: # turns the arms of the modelling pose down to the sides
		var j: PackedVector3Array = d.joints; var a := atan2(j[UAL].y - j[LAL].y, j[LAL].x - j[UAL].x) - 1.42; _fix.append([Basis(Vector3.BACK, a), Basis(Vector3.BACK, -a)]); _pool.append([])

func _node(a: Agent) -> void:
	var free: Array = _pool[a.body]
	if free.is_empty():
		var s := Skeleton3D.new(); var j: PackedVector3Array = _defs[a.body].joints
		for i in 17: s.add_bone("b%d" % i); s.set_bone_parent(i, PARENT[i]); var o := j[i] - (j[PARENT[i]] if i else Vector3.ZERO); s.set_bone_rest(i, Transform3D(Basis.IDENTITY, o)); s.set_bone_pose_position(i, o)
		var m := MeshInstance3D.new(); s.add_child(m); m.skin = _defs[a.body].skin; m.skeleton = NodePath(".."); m.mesh = _defs[a.body].near; m.gi_mode = GeometryInstance3D.GI_MODE_DYNAMIC; add_child(s); free.append([s, m])
	var q: Array = free.pop_back(); a.skel = q[0]; a.mesh = q[1]; a.skel.visible = false; a.shown = false; _paint(a)

func _release(a: Agent) -> void:
	if a.skel == null: return
	a.skel.visible = false; _pool[a.body].append([a.skel, a.mesh]); a.skel = null; a.mesh = null

func _paint(a: Agent) -> void:
	if not a.mesh: return
	if a.arms or a.stalk:
		var c := Vector4(.085, .10, .05, .3) if a.arms else Vector4(.02, .02, .022, .3); a.mesh.set_instance_shader_parameter("cut", a.cut); a.mesh.set_instance_shader_parameter("skin", Vector4(.5, .36, .28, a.blood * .4) if a.arms else Vector4(.42, .42, .40, .2)); a.mesh.set_instance_shader_parameter("top", c); a.mesh.set_instance_shader_parameter("pants", Vector4(c.x * .85, c.y * .85, c.z * .85, 0.0 if a.arms else 1.0)); a.mesh.set_instance_shader_parameter("hair", Vector4(.05, .05, .04, .3)); return
	var r := U.Rng.new(int(a.seed01 * 1e9)); var s: Color = r.pick(ZSKIN if a.zombie else SKIN); var t: Color = r.pick(TOPS); var q: Color = r.pick(PANTS); var h: Color = r.pick(HAIR); var k := .7 if a.zombie else 1.0; r.next()
	a.mesh.set_instance_shader_parameter("cut", a.cut); a.mesh.set_instance_shader_parameter("skin", Vector4(s.r, s.g, s.b, a.blood)); a.mesh.set_instance_shader_parameter("top", Vector4(t.r * k, t.g * k, t.b * k, fposmod(a.seed01 * 7.3, 1))); a.mesh.set_instance_shader_parameter("pants", Vector4(q.r * k, q.g * k, q.b * k, 1 if a.zombie else 0)); a.mesh.set_instance_shader_parameter("hair", Vector4(h.r, h.g, h.b, r.next()))

func _make(x: float, z: float, zombie: bool, body := -1) -> Agent:
	var a := Agent.new(); a.body = _r.randi() % _defs.size() if body < 0 else body; a.male = _defs[a.body].male; a.zombie = zombie; a.state = St.WANDER if zombie else St.WALK; a.x = x; a.z = z; a.y = town.ground(x, z); a.yaw = _r.randf() * TAU; a.phase = _r.randf() * TAU; a.t = _r.randf() * 4; a.seed01 = _r.randf(); a.runner = zombie and _r.randf() < .16 + heat * .25; a.cw = 1 if _r.randf() < .5 else -1
	a.blood = .25 + _r.randf() * .75 if zombie else 0.0; a.scale = .95 + _r.randf() * .1; a.voice = 1 + _r.randf() * 6; a.crawl = zombie and _r.randf() < .07; a.tx = x; a.tz = z; a.px = x; a.pz = z; a.h = PackedFloat32Array()
	for q in 13: a.h.append(U.hash4(int(a.seed01 * 1e6), q))
	_node(a); agents.append(a); return a

## A giant that bullets wear down slowly.
func giant(x: float, z: float, body := -1) -> Agent:
	var a := _make(x, z, true, body); a.brute = true; a.hp = 1500; a.scale = 1.55; a.runner = false; a.crawl = false; a.state = St.CHASE; a.blood = .9; _paint(a); return a

## Someone who waits by the road and waves.
func survivor(x: float, z: float, body := -1) -> Agent:
	var a := _make(x, z, false, body); a.state = St.WAIT; a.lure = true; return a

func remove(a: Agent) -> void:
	if a in agents: agents.erase(a); _release(a)

## Damage from a gun. The dead fall the way the bullet flew.
func shoot(a: Agent, dmg: float, dx: float, dz: float) -> void:
	if a.dead or a.state >= St.TURN: return
	a.hp -= dmg; a.blood = minf(1, a.blood + .12); _paint(a); a.spd *= .5 if not a.brute else .94
	if a.hp <= 0: _throw(a, dx * 3, 1.2, dz * 3, 3); killed.emit(a, &"shot")

func blast(x: float, z: float, r: float) -> int:
	var n := 0
	for a in agents.duplicate():
		if not a.zombie or a.dead or a.state >= St.TURN: continue
		var dx: float = a.x - x; var dz: float = a.z - z; var l := sqrt(dx * dx + dz * dz)
		if l > r: continue
		a.hp -= 700 * (1 - .6 * l / r); a.blood = 1
		if a.hp > 0: _paint(a); continue
		var f := (1.3 - l / r) * 9; l = maxf(l, .2); n += 1
		if gore and l < r * .5 and randf() < .6: _slice(a, dx / l * f, dz / l * f, f * .8, .7 + randf() * .7)
		else: _paint(a); _throw(a, dx / l * f, f * .7, dz / l * f, f)
		killed.emit(a, &"blast")
	return n

func _throw(a: Agent, vx: float, vy: float, vz: float, spin: float) -> void:
	a.state = St.FLY; a.t = 0; a.foe = null; a.vx = vx; a.vy = vy; a.vz = vz; a.wx = (_r.randf() - .3) * spin; a.wy = (_r.randf() - .5) * spin; a.wz = (_r.randf() - .5) * spin * .7

## Cuts someone in two at a height of the rest pose. The lower half is a second body.
func _slice(a: Agent, vx: float, vz: float, up: float, h: float) -> void:
	a.cut = Vector2(h, 1); _paint(a); var b := Agent.new()
	for k: String in ["body", "male", "zombie", "x", "y", "z", "yaw", "phase", "seed01", "scale", "blood", "h", "t"]: b.set(k, a.get(k))
	b.cut = Vector2(h, -1); b.voice = 9; _node(b); agents.append(b); _throw(a, vx, maxf(1.5, up), vz, 9); _throw(b, vx * .55, up * .35, vz * .55, 3)

func clear() -> void:
	for a in agents: _release(a)
	agents.clear()

## Random spot on a street or pavement, INF when nothing fits.
func _spot(cx: float, cz: float, dx: float, dz: float, near: float, far: float) -> Vector2:
	for k in 14:
		var d := lerpf(near, far, _r.randf()); var a := atan2(dx, dz) + (_r.randf() - .5) * (1.5 if _r.randf() < .75 else TAU); var px := cx + sin(a) * d; var pz := cz + cos(a) * d; var q: Vector2
		if _r.randf() < .5: var j := town.row_of(pz + 20); q = Vector2(px, town.z_street(j) + (_r.randf() * 2 - 1) * (town.z_width(j) / 2 - .7))
		else: var j := town.row_of(pz); var i := town.col_of(px + 20, j); q = Vector2(town.x_street(i, j) + (_r.randf() * 2 - 1) * (town.x_width(i, j) / 2 - .7), pz)
		var e := q.distance_to(Vector2(cx, cz))
		if e < near or e > far + 25: continue
		town.collide(q, .5)
		if not town.hit and town.open(q.x, q.y): return q
	return Vector2.INF

func populate(car: Car, near: float, budget: int) -> void:
	var fx := sin(car.yaw); var fz := cos(car.yaw); var keep: Array[Agent] = []
	for a in agents:
		var dx := a.x - car.x; var dz := a.z - car.z; var d := Vector2(dx, dz).length(); var f := (dx * fx + dz * fz) / maxf(d, .01)
		if a.lure and d < reach + 40 or d < reach + 14 and not (d > 40 and f < -.2) and not (a.dead and a.t > 14 and f < .2): keep.append(a)
		else: _release(a)
	agents = keep
	while budget > 0 and agents.size() < limit:
		budget -= 1; var s := _spot(car.x, car.z, fx, fz, near, reach + 4)
		if s == Vector2.INF: break
		if budget < 1: # never pop up in plain sight
			var e := s - Vector2(car.x, car.z); var d := e.length()
			if d < reach * .9 and e.dot(Vector2(fx, fz)) / d > .6 and town.ray(car.x, car.z, e.x / d, e.y / d, d) >= d - .5: continue
		var roll := _r.randf(); var civ := .4 - heat * .2
		if roll < civ: _make(s.x, s.y, false)
		elif roll < civ + .16 and agents.size() < limit - 3: # someone already running for their life
			var p := _make(s.x, s.y, false); p.state = St.FLEE
			for k in 1 + _r.randi() % 3: var q := town.collide(s + Vector2(_r.randf() - .5, _r.randf() - .5) * 7, .4); var zo := _make(q.x, q.y, true); zo.state = St.CHASE; zo.foe = p; zo.runner = zo.runner or _r.randf() < .5; zo.crawl = false
		elif roll < civ + .3 and heat > .15:
			for k in 4:
				if agents.size() < limit: var q := town.collide(s + Vector2(_r.randf() - .5, _r.randf() - .5) * 6, .4); _make(q.x, q.y, true)
		else: _make(s.x, s.y, true)

## Next corner of the pavement loop around the block.
func _corner(a: Agent) -> void:
	var j := town.row_of(a.z); var b := town.block(town.col_of(a.x, j), j); var o := .55 + fposmod(a.seed01 * 3, 1) * .75
	var c := [Vector2(b.x - o, b.y - o), Vector2(b.z + o, b.y - o), Vector2(b.z + o, b.w + o), Vector2(b.x - o, b.w + o)]; var side := [absf(a.z - c[0].y), absf(c[1].x - a.x), absf(c[2].y - a.z), absf(a.x - c[0].x)]; var s := side.find(side.min()); var k := (s + 1) % 4 if a.cw > 0 else s; var t: Vector2 = c[k]
	if t.distance_to(Vector2(a.x, a.z)) < .9: t = c[(k + a.cw + 4) % 4]
	a.tx = t.x; a.tz = t.y

## Where to run: away from danger, but only where the street is open.
func _open(a: Agent, dx: float, dz: float) -> void:
	var best := -9.0; var hx := sin(a.yaw); var hz := cos(a.yaw); var base := atan2(dx, dz); var tx := a.x + dx; var tz := a.z + dz
	for k in 12:
		var q := base + k * TAU / 12; var x := sin(q); var z := cos(q); var w := town.ray(a.x, a.z, x, z, 9); var s := x * dx + z * dz + minf(1, (w - .6) / 7) * 1.5 + (x * hx + z * hz) * .35
		if s > best: best = s; tx = a.x + x * maxf(1, w - .7); tz = a.z + z * maxf(1, w - .7)
	a.tx = tx; a.tz = tz

func tick(dt: float, car: Car, active: bool) -> void:
	_frame += 1; _time += dt; var n := agents.size(); var fx := sin(car.yaw); var fz := cos(car.yaw); var zombies: Array[Agent] = []; var humans: Array[Agent] = []; var grid := {}
	for a in agents:
		if a.dead or a.state == St.TURN or a.state == St.WAIT: continue
		if a.zombie: zombies.append(a)
		else: humans.append(a)
		if a.state != St.FLY:
			var k := Vector2i(floori(a.x), floori(a.z))
			if grid.has(k): grid[k].append(a)
			else: grid[k] = [a]
	for i in n:
		var a := agents[i]; a.t += dt; a.cd -= dt; var cdx := car.x - a.x; var cdz := car.z - a.z; var cd := sqrt(cdx * cdx + cdz * cdz)
		if a.state == St.FLY: _fly(a, dt); continue
		if a.state == St.DOWN: var k := exp(-4 * dt); a.rx = U.damp(a.rx, a.wx, 9, dt); a.rz = U.damp(a.rz, 0, 9, dt); a.x += a.vx * dt; a.z += a.vz * dt; a.vx *= k; a.vz *= k; continue
		if a.state == St.WAIT: a.yaw += clampf(U.angle_diff(a.aim if a.arms else atan2(cdx, cdz), a.yaw), -(6.0 if a.arms else 3.0) * dt, (6.0 if a.arms else 3.0) * dt); a.spd = 0; a.phase += dt * 5
		if a.state == St.TURN: # bitten: lies still, then gets up as one of them
			if a.t > 3.4 and not a.zombie: a.zombie = true; a.blood = .8; a.runner = _r.randf() < .6; _paint(a); turned.emit(a)
			a.rx = smoothstep(0, .7, a.t) * 1.5 if a.t < .7 else 1.5 * (1 - smoothstep(4, 5.4, a.t)) if a.t > 4 else 1.5
			if a.t > 5.5: a.state = St.WANDER; a.rx = 0
			continue
		var lx := -cdx * fz + cdz * fx; var lz := -cdx * fx - cdz * fz # car space: x to the side, z forward
		var level := absf(car.y - a.y) < 1.5; var saw := blades > 0 and a.zombie and lz > car.hl - .5 and lz < car.hl + .75 and absf(lx) < car.hw + .1 + blade_w
		if active and level and (saw or absf(lx) < car.hw + .24 and absf(lz) < car.hl + .24):
			if saw and a.brute:
				a.hp -= blades * 420 * dt; a.blood = 1
				if a.hp <= 0: _slice(a, car.vx, car.vz, 3, 1.1); killed.emit(a, &"cut"); continue
			elif saw and car.speed > -1:
				var w := Vector2(car.vx, car.vz); a.blood = 1; var o := (_r.randf() - .5) * 3
				if gore: _slice(a, w.x * .55 + fz * o, w.y * .55 - fx * o, 1.5 + w.length() * .16, .75 + _r.randf() * .55)
				else: _throw(a, w.x * .8 + fz * o, 3, w.y * .8 - fx * o, 6); _paint(a)
				killed.emit(a, &"cut"); continue
			if a.brute:
				if a.cd < 0 and absf(car.speed) > 4: a.cd = .6; a.hp -= absf(car.speed) * 26 * sqrt(car.push); var sp := car.speed; car.shove(.35); rammed.emit(a, absf(sp)); if a.hp <= 0: _throw(a, car.vx * 2, 4, car.vz * 2, 5); killed.emit(a, &"ram"); continue
			elif absf(car.speed) > 3.2:
				var s := Vector2(car.vx, car.vz).length(); var side := (1.0 if lx >= 0 else -1.0) * absf(lx) / car.hw * s * .32; a.state = St.FLY; a.t = 0; a.foe = null; a.vx = car.vx * (.75 + _r.randf() * .4) + fz * side; a.vz = car.vz * (.75 + _r.randf() * .4) - fx * side; a.vy = 1.6 + s * .2 * (.7 + _r.randf() * .6)
				a.wx = (_r.randf() - .3) * s * .9; a.wy = (_r.randf() - .5) * s * .8; a.wz = (_r.randf() - .5) * s * .7; a.blood = minf(1, a.blood + .45); _paint(a); hit.emit(a, s); continue
			if absf(lx) / car.hw > absf(lz) / car.hl: var e := (car.hw + .25 - absf(lx)) * (1.0 if lx >= 0 else -1.0); a.x += fz * e; a.z -= fx * e
			else: var e := (car.hl + .25 - absf(lz)) * (1.0 if lz >= 0 else -1.0); a.x += fx * e; a.z += fz * e
		var tx := a.tx; var tz := a.tz; var turn := 3.0
		if a.zombie:
			var f := a.foe
			if f and (f.zombie or f.dead or f.state == St.TURN): a.foe = null; f = null
			if not f and (i + _frame) % 24 == 0:
				var best := 15.0
				for p in humans:
					if p.state != St.FLY: var d := Vector2(p.x - a.x, p.z - a.z).length(); if d < best: best = d; a.foe = p
				f = a.foe
			var fd := Vector2(f.x - a.x, f.z - a.z).length() if f else 1e9; var gap := maxf(absf(lx) - car.hw, absf(lz) - car.hl)
			if active and (a.lure or a.brute or cd < (40.0 if horn else 26.0) and cd < fd + 4):
				var qx := clampf(lx, -car.hw, car.hw); var qz := clampf(lz, -car.hl, car.hl); a.state = St.CHASE; tx = car.x + fz * qx + fx * qz; tz = car.z - fx * qx + fz * qz; a.want = .7 if a.crawl else 4.6 if a.runner else 1.7 + a.seed01 * .9
				if a.brute: a.want = 3.8 + minf(4.4, cd * .12) if a.stalk else 3.3 + minf(2.2, cd * .05)
				if gap < (1.1 if a.brute else .75) and level:
					a.state = St.ATTACK; a.want = .2
					if a.cd < 0: a.cd = .7 + _r.randf() * .5; claw.emit(a)
			elif f:
				a.state = St.CHASE; tx = f.x; tz = f.z; a.want = .7 if a.crawl else 4.4 if a.runner else 2.0
				if fd < .75:
					if f.state != St.CAUGHT: f.state = St.CAUGHT; f.t = 0; scream.emit(f, true)
					a.want = 0; a.state = St.ATTACK; f.blood = minf(1, f.blood + dt * .5)
					if _frame % 12 == 0: _paint(f)
					if f.t > 2.6: f.state = St.TURN; f.t = 0; a.foe = null; a.state = St.WANDER
			else:
				a.state = St.WANDER; a.want = .35 if a.crawl else .55 + a.seed01 * .5
				if a.t > 5 + a.seed01 * 5 or Vector2(tx - a.x, tz - a.z).length() < .8:
					a.t = 0; var s := _spot(a.x, a.z, _r.randf() - .5, _r.randf() - .5, 4, 14)
					if s != Vector2.INF: a.tx = s.x; a.tz = s.y
			a.voice -= dt
			if a.voice < 0:
				a.voice = 2.5 + _r.randf() * 7
				if cd < 34: groan.emit(a, a.state == St.CHASE or a.state == St.ATTACK)
		elif a.state == St.WAIT: a.want = 0; tx = car.x; tz = car.z
		elif a.state == St.CAUGHT:
			a.want = 0
			if a.t > 4: a.state = St.FLEE
		else:
			if (i + _frame) % 6 == 0:
				a.danger = 0; a.ax = 0; a.az = 0
				for q in zombies: var dx := a.x - q.x; var dz := a.z - q.z; var d2 := dx * dx + dz * dz; if d2 < 121 and d2 > 1e-4: var d := sqrt(d2); var k := (11 - d) / 11; a.ax += dx / d * k; a.az += dz / d * k; a.danger += k
				var closing := (car.vx * -cdx + car.vz * -cdz) / maxf(cd, .1)
				if (cd < 16 and closing > 4 and absf(lx) < 3) or (horn and cd < 18): var s := (1.0 if lx >= 0 else -1.0) * 1.6; a.ax += fz * s; a.az -= fx * s; a.danger += 1.6
			if a.danger > .12:
				if a.state != St.FLEE and a.voice < 3: scream.emit(a, false); a.voice = 5 + _r.randf() * 6
				a.state = St.FLEE; a.t = 0
				if a.nav <= 0 or Vector2(a.tx - a.x, a.tz - a.z).length() < 1: var l := maxf(.01, Vector2(a.ax, a.az).length()); _open(a, a.ax / l, a.az / l)
				tx = a.tx; tz = a.tz
			elif a.state == St.FLEE and a.t > 5: a.state = St.WALK
			a.voice -= dt
			if a.state == St.FLEE:
				a.want = 4.3 + a.seed01 * 1.4; turn = 7
				if a.t > .1 and Vector2(tx - a.x, tz - a.z).length() < 1.5: _open(a, sin(a.yaw), cos(a.yaw))
				if a.voice < 0:
					a.voice = 4 + _r.randf() * 8
					if cd < 45: scream.emit(a, false)
			else:
				a.want = 1.3 + a.seed01 * .4
				if a.t > 1.5 or Vector2(tx - a.x, tz - a.z).length() < 1: a.t = 0; _corner(a)
		# walk around buildings instead of into them
		a.nav -= dt
		if a.nav <= 0 or (not a.free and Vector2(a.px - a.x, a.pz - a.z).length() < .5):
			a.nav = .24 + _r.randf() * .14; a.hold -= .28; var held := not a.free and a.hold > 0 and Vector2(a.px - a.x, a.pz - a.z).length() > .5 and not town.blocked_way(a.x, a.z, a.px, a.pz, .3); var w := town.way_to(a.x, a.z, tx, tz)
			if w.z > 0 or not held: a.px = w.x; a.pz = w.y; a.free = w.z > 0; a.hold = 3
		if not a.free: tx = a.px; tz = a.pz; turn = maxf(turn, 5)
		var da := U.angle_diff(atan2(tx - a.x, tz - a.z), a.yaw); a.yaw += clampf(da, -turn * dt, turn * dt); a.spd = U.damp(a.spd, a.want * (maxf(.35, cos(minf(1.5, absf(da)))) if a.want > 2 else 1.0), 5, dt)
		var sx := 0.0; var sz := 0.0; var gx := floori(a.x); var gz := floori(a.z)
		for ix in range(gx - 1, gx + 2):
			for iz in range(gz - 1, gz + 2):
				var cell: Variant = grid.get(Vector2i(ix, iz))
				if cell == null: continue
				for q: Agent in cell:
					if q == a or q == a.foe or q.foe == a: continue
					var dx := a.x - q.x; var dz := a.z - q.z; var d2 := dx * dx + dz * dz
					if d2 < .36 and d2 > 1e-5: var d := sqrt(d2); sx += dx / d * (.6 - d); sz += dz / d * (.6 - d)
		var mv := a.spd * dt * (.7 + .5 * absf(sin(a.phase)) if a.zombie and not a.runner and not a.crawl else 1.0); var ox := a.x + sx * 4 * dt; var oz := a.z + sz * 4 * dt; a.x = ox + sin(a.yaw) * mv; a.z = oz + cos(a.yaw) * mv
		for w: Props.Wreck in wrecks:
			var ex := a.x - w.x; var ez := a.z - w.z
			if ex * ex + ez * ez > 9: continue
			var c := cos(w.yaw); var s := sin(w.yaw); var u := ex * c - ez * s; var v := ex * s + ez * c; var pu := 1.2 - absf(u); var pv := 2.5 - absf(v)
			if pu <= 0 or pv <= 0: continue
			var du := pu * signf(u) if pu < pv else signf(u) * mv * .8; var dv := 0.0 if pu < pv else pv * signf(v); a.x += du * c + dv * s; a.z += -du * s + dv * c
		var q := town.collide(Vector2(a.x, a.z), .38, a.y)
		if town.hit:
			var wn := town.n; a.x = q.x; a.z = q.y
			if a.state == St.WANDER: a.t += dt * 6
			var side := 1.0 if sin(a.yaw) * wn.y - cos(a.yaw) * wn.x >= 0 else -1.0
			if sin(a.yaw) * wn.x + cos(a.yaw) * wn.y < 0: a.yaw += clampf(U.angle_diff(atan2(wn.y * side, -wn.x * side), a.yaw), -9 * dt, 9 * dt)
		# legs follow the distance really covered; whoever makes no headway picks another way
		var gone := minf(mv, Vector2(a.x - ox, a.z - oz).length()); a.stuck = a.stuck + dt if mv > .005 and gone < mv * .35 else maxf(0, a.stuck - dt * 2)
		if a.stuck > .4:
			a.stuck = 0; a.nav = 0
			if a.state == St.WANDER: a.t = 99
			elif a.state == St.WALK: a.cw = -a.cw; _corner(a)
		var foot := floori(a.phase / PI); a.phase += maxf(gone, mv * .25) * (5.0 if a.crawl else 2.35 if a.spd > 3 else 3.9) / a.scale; a.y = U.damp(a.y, town.ground(a.x, a.z, a.y), 14, dt)
		if (cd < 20 or a.brute and cd < 45) and a.spd > 2.4 and floori(a.phase / PI) != foot: step.emit(a)

func _fly(a: Agent, dt: float) -> void:
	a.vy -= 13 * dt; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; a.rx += a.wx * dt; a.ry += a.wy * dt; a.rz += a.wz * dt; var q := town.collide(Vector2(a.x, a.z), .35, a.y)
	if town.hit:
		var d := a.vx * town.n.x + a.vz * town.n.y; a.x = q.x; a.z = q.y
		if d < 0: a.vx -= 1.4 * d * town.n.x; a.vz -= 1.4 * d * town.n.y
	var g := town.ground(a.x, a.z, a.y)
	if a.y < g:
		a.y = g
		if a.falls and a.vy < -7: a.falls = false; fell.emit(a, -a.vy); a.vy *= .3
		if a.vy < -3: a.vy *= -.28; a.vx *= .6; a.vz *= .6; a.wx *= .4; a.wy *= .4; a.wz *= .4
		else: a.state = St.DOWN; a.t = 0; a.dead = true; a.vy = 0; a.rx = wrapf(a.rx, -PI, PI); a.rz = wrapf(a.rz, -PI, PI); a.wx = 1.52 if a.rx > 0 else -1.52
		if a.state == St.DOWN and a.rises: a.rises = false; a.dead = false; a.state = St.TURN; a.t = 1.6; a.ry = 0; a.rz = 0; a.rx = 1.5

func _seen(a: Agent) -> bool:
	var dx := a.x - cam.x; var dz := a.z - cam.z; var l := dx * cam_dir.x + dz * cam_dir.y; return l > -9 and l < reach + 10 and absf(dx * cam_dir.y - dz * cam_dir.x) < maxf(0, l) * 1.6 + 9

## Shows the people in view and moves their bones. Distant ones are posed less often.
func pose() -> void:
	for i in agents.size():
		var a := agents[i]; var v := _seen(a)
		if v != a.shown: a.skel.visible = v; a.shown = v
		if not v: continue
		var d := Vector2(a.x - cam.x, a.z - cam.z).length(); var far := d > lod + (-2 if a.far else 2)
		if far != a.far: a.far = far; a.mesh.mesh = _defs[a.body].far if far else _defs[a.body].near
		_pose(a, d < 45 or (i + _frame) % 2 == 0)

static func _noise(t: float) -> float:
	return sin(t * 1.7) * sin(t * 2.9 + 1) + (sin(t * 7.1) * .3 if sin(t * .6) > .5 else 0.0)

func _pose(a: Agent, bones: bool) -> void:
	var s := sin(a.phase); var c := cos(a.phase); var hip := 0.0; var lean := 0.0; var roll := 0.0; var h := a.h; var tm := _time; var sd := a.seed01; var run := a.spd > 2.9; var e: Array[Vector3] = []; e.resize(17)
	match a.state:
		St.FLY:
			var t := a.t * 9 + sd * 9
			for q: Array in [[UAL, 1.5], [UAR, 1.5], [LAL, 1.0], [LAR, 1.0], [THL, .9], [THR, .9], [CAL, .8], [CAR_, .8], [SPI, .35], [NEC, .4]]: var i: int = q[0]; var m: float = q[1]; e[i] = Vector3(sin(t + i * 2.3) * m * .8 + (.6 if i == CAL or i == CAR_ else 0.0), 0, cos(t * .8 + i) * m * .5)
		St.DOWN, St.TURN:
			e[UAL] = Vector3(h[1] * -1.6, 0, .3 + h[2] * 1.1); e[UAR] = Vector3(h[3] * -1.6, 0, -.3 - h[4] * 1.1); e[LAL].x = -h[5] * 1.2; e[LAR].x = -h[6] * 1.2; e[THL] = Vector3(-h[7] * .7, 0, h[8] * .35); e[THR] = Vector3(-h[9] * .7, 0, -h[10] * .35); e[CAL].x = h[7] * 1.1; e[CAR_].x = h[9] * 1.1; e[HEA].y = (h[11] - .5) * 1.4
			if a.state == St.TURN and a.t > 3: var q := sin(a.t * 26) * .15; e[CHE] = Vector3(q, q, 0); e[NEC] = Vector3(-q * 2, q, 0)
		St.CAUGHT:
			var q := tm * 11 + sd * 9; e[SPI] = Vector3(-.25 + sin(q) * .14, sin(q * .7) * .3, 0); e[CHE].x = -.15; e[HEA] = Vector3(-.5, sin(q * .6) * .5, 0); e[UAL] = Vector3(-1.9 + sin(q) * .5, 0, .5); e[UAR] = Vector3(-1.7 + cos(q) * .6, 0, -.5); e[LAL].x = -.9 + sin(q * 1.3) * .5; e[LAR].x = -.9 + cos(q * 1.2) * .5; e[THL].x = -.3; e[CAL].x = .5; e[THR].x = .2; e[CAR_].x = .5; hip = -.07
		St.WAIT when a.arms:
			var q := a.kick * .06; e[UAR] = Vector3(-.95 + q, 0, .42); e[LAR].x = -1.15; e[UAL] = Vector3(-1.30 + q, 0, -.55); e[LAL].x = -.45; e[THL] = Vector3(-.28, 0, .10); e[CAL].x = .30; e[THR] = Vector3(.18, 0, -.10); e[CAR_].x = .14; e[SPI] = Vector3(.06 - q, 0, 0); e[HEA] = Vector3(.08, 0, 0); hip = -.05
		St.WAIT:
			var q := sin(a.phase * 1.6); e[UAL] = Vector3(-2.7 + q * .25, 0, .35 + q * .3); e[UAR] = Vector3(-2.6 - q * .25, 0, -.35 + q * .3); e[LAL].x = -.4 + q * .3; e[LAR].x = -.4 - q * .3; e[SPI] = Vector3(-.05, 0, q * .08); hip = -.02 + absf(q) * .04
		_:
			if a.crawl and a.zombie:
				lean = 1.42; hip = -.72; e[UAL] = Vector3(-2.5 + s * .6, 0, .3); e[UAR] = Vector3(-2.5 - s * .6, 0, -.3); e[LAL].x = -.7 - s * .5; e[LAR].x = -.7 + s * .5; e[NEC].x = -.6; e[HEA] = Vector3(-.45, sin(tm + sd * 9) * .3, 0); e[THL] = Vector3(.1 + s * .15, 0, .15); e[THR] = Vector3(.1 - s * .15, 0, -.15); e[CAL].x = .2; e[CAR_].x = .2
			elif a.zombie:
				var att := 1.0 if a.state == St.ATTACK else 0.0; var ch := 1.0 if a.state == St.CHASE else 0.0; var lim := .35 + h[1] * .65; var tw := sin(tm * (1.5 + h[2] * 2) + h[3] * 9); var jr := _noise(tm * 2.2 + sd * 40) * .5; var amp := .95 if run else .42; var up := -(.35 + ch * .95 + att * 1.15) - h[4] * .25; var kn := 1.5 if run else .75
				e[THL].x = -s * amp - .12; e[CAL].x = .18 + maxf(0, c) * kn; e[THR] = Vector3(s * amp * lim - .05, -.25 * (1 - lim), 0); e[CAR_].x = .12 + maxf(0, -c) * kn * lim; e[FOL].x = s * .2; e[FOR] = Vector3(-s * .2, -.3 * (1 - lim), 0)
				e[PEL] = Vector3(0, s * .12, (1 - lim) * .12 * c); e[SPI] = Vector3(.16 + h[5] * .22 + ch * .12, -s * .12, tw * .07); e[CHE] = Vector3(.14 + h[6] * .15, tw * .1 + att * sin(tm * 9 + h[1] * 9) * .25, (h[7] - .5) * .25); e[NEC] = Vector3(-.12, jr * .3, (h[8] - .5) * .7 + jr * .2); e[HEA] = Vector3(-.18 - ch * .12, jr * .6, (h[9] - .5) * .35)
				var f := sin(tm * 10 + h[1] * 9) * .45 * att; var g := cos(tm * 9 + h[2] * 9) * .45 * att; e[UAL] = Vector3(up + s * .12 + f + tw * .08, .1, .08); e[UAR] = Vector3(up * (.55 + h[10] * .5) - s * .12 + g, -.1, -.08); e[LAL].x = -.35 - h[11] * .5 - f; e[LAR].x = -.3 - h[12] * .7 - g; e[HAL].x = .5 + jr * .4; e[HAR].x = .6 - jr * .3; hip = -.03 - absf(s) * (.06 if run else .025); roll = tw * .04
			elif run:
				e[THL].x = -s - .22; e[THR].x = s - .22; e[CAL].x = .3 + maxf(0, c) * 1.65; e[CAR_].x = .3 + maxf(0, -c) * 1.65; e[FOL].x = .1 - s * .35; e[FOR].x = .1 + s * .35; e[PEL].y = s * .16; e[SPI] = Vector3(.12, -s * .2, 0); e[CHE] = Vector3(.1, -s * .18, 0); e[HEA] = Vector3(-.12, sin(tm * 1.7 + sd * 9) * .5, 0)
				e[UAL] = Vector3(s * 1.05, 0, .1); e[UAR] = Vector3(-s * 1.05, 0, -.1); e[LAL].x = -1.45 + s * .3; e[LAR].x = -1.45 - s * .3; lean = .12; hip = -.05 + absf(c) * .07
			else:
				e[THL].x = -s * .46; e[THR].x = s * .46; e[CAL].x = .08 + maxf(0, c) * .8; e[CAR_].x = .08 + maxf(0, -c) * .8; e[FOL].x = -s * .15; e[FOR].x = s * .15; e[PEL].y = s * .08; e[CHE] = Vector3(.03, -s * .12, 0); e[HEA] = Vector3(.02, sin(tm * .9 + sd * 9) * .45, 0); e[UAL].x = s * .45; e[UAR].x = -s * .45; e[LAL].x = -.25 - maxf(0, -s) * .3; e[LAR].x = -.25 - maxf(0, s) * .3; hip = -.015 - absf(s) * .025
	var pv: float = _defs[a.body].joints[PEL].y; var sc := a.scale; var b: Basis; var o: Vector3
	if a.state >= St.TURN: b = Basis.from_euler(Vector3(a.rx, a.yaw + a.ry, a.rz)); var down := .9 if a.state == St.FLY else absf(cos(a.rx)) * pv + absf(sin(a.rx)) * .13; o = Vector3(a.x, a.y + down, a.z) - b.y * pv * sc
	else: b = Basis.from_euler(Vector3(lean, a.yaw, roll)); var py := pv if lean > 1 else 0.0; o = Vector3(a.x, a.y + (py + hip) * sc, a.z) - b.y * py * sc
	a.skel.transform = Transform3D(b.scaled(Vector3(sc, sc, sc)), o)
	if not bones: return
	var fix: Basis = _fix[a.body][0]; var inv: Basis = _fix[a.body][1]
	for i in 17:
		var r := Basis.from_euler(e[i])
		match i:
			UAL: r = r * fix
			UAR: r = r * inv
			LAL, HAL: r = inv * r * fix
			LAR, HAR: r = fix * r * inv
		a.skel.set_bone_pose_rotation(i, r.get_rotation_quaternion())
