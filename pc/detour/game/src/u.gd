class_name U
## Small maths helpers shared by the whole game.

static func smooth(a: float, b: float, x: float) -> float:
	return smoothstep(a, b, x)

## Frame-rate independent approach.
static func damp(a: float, b: float, k: float, dt: float) -> float:
	return lerpf(a, b, 1.0 - exp(-k * dt))

static func angle_diff(a: float, b: float) -> float:
	return wrapf(a - b, -PI, PI)

## Stable hash of integers to 0..1.
static func hash4(a: int, b: int = 0, c: int = 0, s: int = 0) -> float:
	var h := ((a * 374761393) ^ (b * 668265263) ^ (c * 2147483647) ^ (s * 1274126177)) & 0xFFFFFFFF
	h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
	h = ((h ^ (h >> 16)) * 2246822519) & 0xFFFFFFFF
	h ^= h >> 13
	return h / 4294967296.0

## Repeatable random numbers.
class Rng:
	var s: int
	func _init(from: int) -> void:
		s = from & 0xFFFFFFFF
	func next() -> float:
		s = (s + 0x6d2b79f5) & 0xFFFFFFFF
		var t := ((s ^ (s >> 15)) * (1 | s)) & 0xFFFFFFFF
		t = ((t + (((t ^ (t >> 7)) * (61 | t)) & 0xFFFFFFFF)) ^ t) & 0xFFFFFFFF
		return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0
	func pick(a: Array) -> Variant:
		return a[int(next() * a.size())]
	func range_i(n: int) -> int:
		return int(next() * n)
