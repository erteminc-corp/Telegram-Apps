class_name Trial
extends RefCounted
## Unattended runs: a smoke test for the build and pictures for review.

func _save(g: Node, dir: String, name: String) -> void:
	await RenderingServer.frame_post_draw; g.get_viewport().get_texture().get_image().save_png("%s/%s.png" % [dir, name]); print(name, " ", Time.get_ticks_msec())

## Lets the game run without drawing, except for the last frames before a picture.
## (The engine still draws while uploads are pending, hence disable_3d.)
func _frames(g: Node, n: int, drawn := 4) -> void:
	for i in n: RenderingServer.render_loop_enabled = i >= n - drawn; g.get_viewport().disable_3d = i < n - drawn; await g.get_tree().process_frame; if OS.has_environment("T"): if i >= n - drawn: print("f ", Time.get_ticks_msec(), " d", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME), " p", RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME))

## Waits until every street in sight is built.
func _settle(g: Node) -> void:
	var calm := 0
	while calm < 20: await _frames(g, 1, 0); calm = 0 if g._wait > 0 or g.city.pending() > 0 else calm + 1

func smoke(g: Node, dir: String) -> void:
	seed(5); var r := {adapter = RenderingServer.get_video_adapter_name(), driver = RenderingServer.get_current_rendering_driver_name(), upscaling = g.video.up.get_info() if g.video.up else null, runs = [], done = false}
	var note := func() -> void: var f := FileAccess.open(dir + "/report.json", FileAccess.WRITE); f.store_string(JSON.stringify(r, "  ")); f.close()
	note.call(); Conf.preset("low"); g.video.apply(g.city, g.crowd, g.props, g.fx, g.car); g.ui.go("menu"); await _settle(g); await _frames(g, 90, 2); await _save(g, dir, "menu"); r.menu_ms = Time.get_ticks_msec(); note.call(); g.start(); g.auto = [0.0, 1.0, 0.0]
	for u: String in ["fsr", "xess", "dlss", "fsr2", "off"]:
		if u not in ["off", "fsr2"] and u not in g.video.upscalers(): r.runs.append([u, "not available"]); note.call(); continue
		Conf.v.up = u; g.video.apply(g.city, g.crowd, g.props, g.fx, g.car); await _frames(g, 40, 3); var t := Time.get_ticks_msec(); await _frames(g, 5, 5)
		r.runs.append([u, "%d ms per frame" % ((Time.get_ticks_msec() - t) / 5), g.video.up.get_info() if g.video.up else null]); await _save(g, dir, "drive_" + u); note.call()
	g.ui.settings("menu"); g.ui.tab(1); await _frames(g, 2, 2); await _save(g, dir, "settings"); r.dist = g.st.dist; r.people = g.crowd.agents.size(); r.done = true; note.call(); g.get_tree().quit()

## Frame generation is chosen when the engine starts, so each kind needs a run of its own.
func generate(g: Node, dir: String, kind: String) -> void:
	seed(5); Conf.preset("low"); Conf.v.up = kind; Conf.v.fg = kind; g.video.apply(g.city, g.crowd, g.props, g.fx, g.car); await _settle(g); g.start(); g.auto = [0.0, 1.0, 0.0]; await _frames(g, 60, 12); var r: Dictionary = g.video.up.get_info(); r.done = true
	await _save(g, dir, "generate_" + kind); var f := FileAccess.open(dir + "/generate_%s.json" % kind, FileAccess.WRITE); f.store_string(JSON.stringify(r, "  ")); f.close(); g.get_tree().quit()

func shots(g: Node, dir: String) -> void:
	print("ready ", Time.get_ticks_msec())
	seed(5); var args := OS.get_cmdline_user_args(); var p := args.find("--preset"); Conf.v.lang = "uk"; I18n.use("uk")
	if p >= 0: Conf.preset(args[p + 1])
	p = args.find("--up"); Conf.v.up = args[p + 1] if p >= 0 else "off"; Conf.v.grain = 30; g.video.apply(g.city, g.crowd, g.props, g.fx, g.car); g.ui.go("menu"); var part := OS.get_environment("PART")
	await _settle(g)
	if part != "drive": await _frames(g, 90); await _save(g, dir, "menu"); g.ui.settings("menu")
	for i in (5 if part != "drive" else 0): g.ui.tab(i); await _frames(g, 3); await _save(g, dir, "settings%d" % i)
	if part == "menu": g.get_tree().quit(); return
	g.start(); g.auto = [0.0, 1.0, 0.0]
	for i in 6: g.auto = [sin(i * 2.1) * .12, .75, 0.0]; await _frames(g, 70); await _save(g, dir, "drive%d" % i)
	print("agents ", g.crowd.agents.size(), " dist ", g.st.dist, " hp ", g.st.hp); g.get_tree().quit()
