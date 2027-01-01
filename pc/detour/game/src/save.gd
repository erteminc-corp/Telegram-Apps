class_name Save
## What the player owns: money, cars, upgrades. Kept apart from the settings.

const PATH := "user://save.cfg"
const MAX := 5
const UPGRADES := ["engine", "wheels", "armour", "speed", "accel"]
const UP_COST := [150, 300, 550, 900, 1400]
const GUN_COST := [200, 380, 650, 1000, 1500]
const GUNS := {
	gun = {price = 0, levels = ["rate", "reload", "mag", "power"]},
	rocket = {price = 2400, levels = ["reload", "blast"]},
	blades = {price = 900, levels = ["sharp", "wide"]}}
## Values by level.
const RATE := [3.4, 4.5, 5.8, 7.2, 8.8, 10.5] ## rounds a second
const RELOAD := [6.5, 5.4, 4.4, 3.5, 2.7, 2.0]
const MAG := [100, 140, 180, 220, 260, 300]
const POWER := [34.0, 42.0, 51.0, 62.0, 78.0, 101.0]
const R_RELOAD := [16.0, 13.5, 11.0, 9.0, 7.0, 5.0]
const R_BLAST := [3.6, 4.1, 4.7, 5.4, 6.2, 7.0]
## What things pay. Difficulty multiplies all of it.
const PAY := {ram = 5, shot = 3, blast = 3, cut = 5, runner = 2, giant = 120, stalker = 260, km = 20, human = -15}

static var v := {coins = 0, total = 0, car = "jeep", cars = ["jeep"], up = {}, look = {}, guns = ["gun"], lv = {}, story = false, notes = []}

static func read() -> void:
	var f := ConfigFile.new()
	if f.load(PATH) != OK: return
	for k: String in v:
		var q: Variant = f.get_value("save", k, v[k])
		if typeof(q) == typeof(v[k]): v[k] = q
	v.cars = v.cars.filter(func(c: Variant) -> bool: return Car.SPECS.has(c)); if not v.cars.has("jeep"): v.cars.append("jeep")
	v.guns = v.guns.filter(func(c: Variant) -> bool: return GUNS.has(c)); if not v.guns.has("gun"): v.guns.append("gun")
	if not v.cars.has(v.car): v.car = "jeep"

static func write() -> void:
	var f := ConfigFile.new()
	for k: String in v: f.set_value("save", k, v[k])
	f.save(PATH)

static func ups(car: String) -> Dictionary: return v.up.get(car, {})
const LOOK := {jeep = {paint = 0}, saloon = {paint = 9, rims = 0}, apc = {paint = 0, rims = 1}} ## as sold
static func look(car: String) -> Dictionary: var q: Dictionary = LOOK[car].duplicate(); q.merge(v.look.get(car, {}), true); return q
static func gun(g: String, k: String) -> int: return clampi(int(v.lv.get(g + "_" + k, 0)), 0, MAX)
static func armour(car: String) -> int: return clampi(int(ups(car).get("armour", 0)), 0, MAX)

static func pay(price: int) -> bool:
	if v.coins < price: return false
	v.coins -= price; return true

static func earn(n: int) -> void:
	v.coins = maxi(0, v.coins + n); if n > 0: v.total += n

static func buy_up(car: String, k: String) -> bool:
	var d: Dictionary = v.up.get_or_add(car, {}); var l := int(d.get(k, 0))
	if l >= MAX or not pay(UP_COST[l]): return false
	d[k] = l + 1; write(); return true

static func buy_gun(g: String, k: String) -> bool:
	var l := gun(g, k)
	if l >= MAX or not pay(GUN_COST[l]): return false
	v.lv[g + "_" + k] = l + 1; write(); return true
