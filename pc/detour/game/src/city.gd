class_name City
extends Node3D
## Keeps the blocks around the car alive. Blocks are built on worker threads.

var town: Town
var blocks := {} ## Vector2i -> Block
var nodes := {} ## Vector2i -> Array of MeshInstance3D: body, detail, metal, shadow
var version := 0
var far := 90.0
var detail_shadows := true
var metal_range := 45.0
var mats: Dictionary
var _jobs := {} ## Vector2i -> [Block, task id]
var _wait := 0.0

func setup(materials: Dictionary) -> void:
	mats = materials; town = Town.new(1)

func restart(s: int) -> void:
	for k: Vector2i in _jobs: WorkerThreadPool.wait_for_task_completion(_jobs[k][1])
	_jobs.clear()
	for k: Vector2i in nodes.keys(): _drop(k)
	town = Town.new(s); version += 1; _full = false; _wait = 0

func _drop(k: Vector2i) -> void:
	for m: Node in nodes[k]: m.queue_free()
	nodes.erase(k); blocks.erase(k); version += 1

func pending() -> int:
	return _jobs.size()

func loaded() -> int:
	return blocks.size()

## Enough streets to start: the nearest blocks are always built first.
func near_ready() -> bool:
	return loaded() >= 6 and pending() == 0 and _full

## 0..1, how much of the streets in sight is built.
func progress() -> float:
	return float(loaded()) / maxf(1, loaded() + pending() + _left)

var _full := false; var _left := 0

func tick(dt: float, x: float, z: float, vx: float, vz: float) -> void:
	for k: Vector2i in _jobs.keys():
		var job: Array = _jobs[k]
		if WorkerThreadPool.is_task_completed(job[1]): WorkerThreadPool.wait_for_task_completion(job[1]); _jobs.erase(k); _show(k, job[0]); break # one block per frame
	_wait -= dt
	if _wait > 0: return
	_wait = .12; var reach := far + 18.0
	for k: Vector2i in blocks.keys():
		if Town.dist(blocks[k].reach, x, z) > reach + 30: _drop(k)
	var todo := []; var j0 := town.row_of(z); var rad := ceili(reach / Town.ROW)
	for j in range(j0 - rad, j0 + rad + 1):
		var i0 := town.col_of(x, j)
		for i in range(i0 - rad, i0 + rad + 1):
			var k := Vector2i(i, j)
			if blocks.has(k) or _jobs.has(k): continue
			var b := town.extent(i, j)
			if Town.dist(b, x, z) > reach: continue
			todo.append([Town.dist(b, x + vx, z + vz), k])
	_full = todo.is_empty(); todo.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0]); var room := maxi(2, OS.get_processor_count() / 2) - _jobs.size()
	_left = maxi(0, todo.size() - maxi(0, room))
	for q: Array in todo.slice(0, maxi(0, room)): var k: Vector2i = q[1]; var b := Block.new(k.x, k.y); _jobs[k] = [b, WorkerThreadPool.add_task(b.build.bind(town.town_seed, mats))]

func _show(k: Vector2i, b: Block) -> void:
	var out := []
	for part in 4:
		var m := MeshInstance3D.new(); m.mesh = [b.body, b.detail_mesh, b.metal_mesh, b.shadow_mesh][part]; m.gi_mode = GeometryInstance3D.GI_MODE_STATIC if part < 2 else GeometryInstance3D.GI_MODE_DISABLED
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_SHADOWS_ONLY if part == 3 else GeometryInstance3D.SHADOW_CASTING_SETTING_ON if part == 1 and detail_shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if part == 2: m.visibility_range_end = metal_range + 25
		add_child(m); out.append(m)
	blocks[k] = b; nodes[k] = out; version += 1

func apply() -> void:
	for k: Vector2i in nodes:
		nodes[k][1].cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if detail_shadows else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF; nodes[k][2].visibility_range_end = metal_range + 25
