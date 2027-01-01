class_name Video
extends Node3D
## Lights, atmosphere and everything the graphics settings change.

const RATIO := {native = 1.0, quality = .667, balanced = .588, performance = .5, ultra = .333}
var env := Environment.new()
var sky_mat := ShaderMaterial.new()
var sun := DirectionalLight3D.new()
var up: Object ## the engine module, null in a stock build
var info := {}

func setup(noise: Texture2D) -> void:
	if Engine.has_singleton("Upscaling"): up = Engine.get_singleton("Upscaling"); info = up.get_info()
	sky_mat.shader = load("res://shaders/sky.gdshader"); sky_mat.set_shader_parameter("noise_tex", noise); var sky := Sky.new(); sky.sky_material = sky_mat; sky.process_mode = Sky.PROCESS_MODE_REALTIME; sky.radiance_size = Sky.RADIANCE_SIZE_256
	env.background_mode = Environment.BG_SKY; env.sky = sky; env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY; env.ambient_light_energy = 1.5; env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_AGX; env.tonemap_exposure = 1.38; env.glow_intensity = .75; env.glow_strength = 1.0; env.glow_bloom = .03; env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SCREEN; env.glow_hdr_threshold = 1.1
	for q: Array in [[0, .0], [1, .4], [2, .8], [3, 1.0], [4, .7], [5, .5], [6, .25]]: env.set_glow_level(q[0], q[1])
	env.fog_enabled = true; env.fog_mode = Environment.FOG_MODE_DEPTH; env.fog_light_energy = 1; env.fog_sky_affect = .0; env.fog_aerial_perspective = 0; env.adjustment_enabled = true; env.adjustment_contrast = 1.04; env.adjustment_saturation = .98
	var gr := Gradient.new(); gr.offsets = PackedFloat32Array([0, .18, .45, .75, 1]); gr.colors = PackedColorArray([Color(.004, .012, .016), Color(.168, .208, .214), Color(.440, .455, .435), Color(.775, .745, .690), Color(1, .975, .920)]); var gt := GradientTexture1D.new(); gt.gradient = gr; gt.width = 256; env.adjustment_color_correction = gt # cold green shadows, warm lights
	env.volumetric_fog_albedo = Color(.78, .84, .95); env.volumetric_fog_emission = Color(.05, .06, .09); env.volumetric_fog_emission_energy = .12; env.volumetric_fog_anisotropy = .55; env.volumetric_fog_ambient_inject = .25; env.volumetric_fog_sky_affect = .85; env.volumetric_fog_temporal_reprojection_enabled = true
	env.ssao_radius = 1.4; env.ssao_intensity = 2.2; env.ssao_light_affect = .15; env.ssil_radius = 6; env.ssil_intensity = 1.3; env.ssr_fade_in = .1; env.ssr_fade_out = 1.6; env.ssr_depth_tolerance = .35
	env.sdfgi_use_occlusion = true; env.sdfgi_bounce_feedback = .45; env.sdfgi_cascades = 4; env.sdfgi_min_cell_size = .25; env.sdfgi_y_scale = Environment.SDFGI_Y_SCALE_75_PERCENT; env.sdfgi_energy = 1.3; env.sdfgi_read_sky_light = true
	var w := WorldEnvironment.new(); w.environment = env; add_child(w)
	sun.light_color = Color(.62, .70, .88); sun.light_energy = .28; sun.rotation = Vector3(-.96, .65, 0); sun.light_angular_distance = 1.5; sun.light_specular = 0; sun.shadow_enabled = true; sun.directional_shadow_max_distance = 90; sun.directional_shadow_blend_splits = true; sun.shadow_bias = .05; sun.shadow_normal_bias = 1.5; sun.sky_mode = DirectionalLight3D.SKY_MODE_LIGHT_ONLY; sun.light_volumetric_fog_energy = .4; add_child(sun)

## The fog hides the end of the built streets, so the sky fades into the same colour at the horizon.
const FOG := Color(.086, .093, .114)
var thick := 0.0 ## 0 usual, 1 the thickest fog of a random event
func flash(k: float) -> void:
	var c := Color(FOG.r + k * .16, FOG.g + k * .19, FOG.b + k * .27); env.fog_light_color = c.linear_to_srgb(); sky_mat.set_shader_parameter("fog", Vector3(c.r, c.g, c.b)); var far: float = Conf.v.far
	env.fog_depth_begin = lerpf(5, 1, thick); env.fog_depth_end = far * lerpf(.70, .32, thick); env.volumetric_fog_density = lerpf(.020, .045, thick)
	sun.light_energy = .28 + k * 3.5; env.ambient_light_energy = 1.5 + k * 2.5

## Upscalers this machine can use, best first. "fsr2" is the version built into the engine.
func upscalers() -> Array:
	var out := []
	if up:
		info = up.get_info()
		if info.dlss: out.append("dlss")
		if info.xess and int(info.vendor) == 0x8086: out.append("xess")
		if info.fsr: out.append("fsr")
		if info.xess and not out.has("xess"): out.append("xess")
	out.append("fsr2"); return out

func generators() -> Array:
	var out := [""]
	if up:
		if info.dlss: out.append("dlss")
		if info.fsr: out.append("fsr")
		if info.xess: out.append("xess")
	return out

func chosen() -> String:
	var a := upscalers(); var c: String = Conf.v.up
	if c == "off": return "off"
	return c if c in a else a[0]

func apply_window() -> void:
	var c := Conf.v; var win := get_window(); var n := clampi(c.screen, 0, DisplayServer.get_screen_count() - 1)
	if DisplayServer.get_name() != "headless" and not OS.get_cmdline_user_args().has("--smoke") and not OS.get_cmdline_user_args().has("--shots") and not OS.get_cmdline_user_args().has("--generate"):
		var want: int = {window = Window.MODE_WINDOWED, borderless = Window.MODE_FULLSCREEN, exclusive = Window.MODE_EXCLUSIVE_FULLSCREEN}[c.window]
		if win.current_screen != n: win.mode = Window.MODE_WINDOWED; win.current_screen = n
		if win.mode != want and not (want == Window.MODE_WINDOWED and win.mode == Window.MODE_MAXIMIZED): win.mode = want
		if c.window == "window" and c.size != "": var p: PackedStringArray = c.size.split("x"); var s := Vector2i(int(p[0]), int(p[1])); if win.size != s: win.size = s; win.move_to_center()
	DisplayServer.window_set_vsync_mode({off = DisplayServer.VSYNC_DISABLED, on = DisplayServer.VSYNC_ENABLED, adaptive = DisplayServer.VSYNC_ADAPTIVE, fast = DisplayServer.VSYNC_MAILBOX}[c.vsync]); Engine.max_fps = c.cap

func apply(city: City, crowd: Crowd, props: Props, fx: Fx, car: Car) -> void:
	var c := Conf.v; var vp := get_viewport(); var u := chosen(); var ratio: float = RATIO[c.quality]
	vp.msaa_3d = Viewport.MSAA_DISABLED; vp.use_taa = false; vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_DISABLED
	if u == "off":
		vp.scaling_3d_mode = Viewport.SCALING_3D_MODE_BILINEAR; vp.scaling_3d_scale = c.scale / 100.0
		match c.aa:
			"fxaa": vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA
			"smaa": vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_SMAA
			"taa": vp.use_taa = true
			"msaa2": vp.msaa_3d = Viewport.MSAA_2X
			"msaa4": vp.msaa_3d = Viewport.MSAA_4X
	else: vp.scaling_3d_mode = Viewport.SCALING_3D_MODE_FSR2; vp.scaling_3d_scale = ratio; vp.fsr_sharpness = 2.0 * (1 - c.sharp / 100.0)
	vp.texture_mipmap_bias = 0; vp.anisotropic_filtering_level = c.tex
	if up: up.set_upscaler(u if u in ["dlss", "fsr", "xess"] else ""); up.set_frame_generation(c.fg != "", c.mult); up.set_low_latency(c.latency); up.reset_history()
	var far: float = c.far; env.fog_depth_curve = .80; env.fog_density = 1; flash(0)
	env.volumetric_fog_enabled = c.fog > 0; env.volumetric_fog_length = 70; RenderingServer.environment_set_volumetric_fog_volume_size([64, 64, 96, 144][c.fog], [48, 48, 72, 112][c.fog]); RenderingServer.environment_set_volumetric_fog_filter_active(c.fog > 1)
	env.ssao_enabled = c.ao > 0; RenderingServer.environment_set_ssao_quality([0, 1, 2, 3][c.ao], true, .5, 2, 50, 300); env.ssil_enabled = c.gi == 1; env.sdfgi_enabled = c.gi == 2; RenderingServer.environment_set_ssil_quality(RenderingServer.ENV_SSIL_QUALITY_MEDIUM, true, .5, 4, 50, 300); RenderingServer.gi_set_use_half_resolution(true)
	env.ssr_enabled = c.ssr > 0; env.ssr_max_steps = [32, 32, 64, 128][c.ssr]; RenderingServer.environment_set_ssr_half_size(c.ssr < 3); env.glow_enabled = c.bloom; env.adjustment_brightness = c.bright / 100.0
	var sz: int = [1024, 1024, 2048, 4096, 4096][c.shadow]; sun.shadow_enabled = c.shadow > 0; sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_4_SPLITS if c.shadow > 2 else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS; RenderingServer.directional_shadow_atlas_set_size(sz, false); vp.positional_shadow_atlas_size = sz; vp.set_positional_shadow_atlas_quadrant_subdiv(0, Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_1); vp.set_positional_shadow_atlas_quadrant_subdiv(1, Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_1); vp.set_positional_shadow_atlas_quadrant_subdiv(2, Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_4); vp.set_positional_shadow_atlas_quadrant_subdiv(3, Viewport.SHADOW_ATLAS_QUADRANT_SUBDIV_4)
	var soft: int = [0, 1, 2, 3, 4][c.shadow]; RenderingServer.directional_soft_shadow_filter_set_quality(soft); RenderingServer.positional_soft_shadow_filter_set_quality(soft)
	shadows(car)
	var with_shadow: int = [0, 0, 2, 4, 8][c.shadow]
	for i in props.lamp_lights.size(): props.lamp_lights[i].shadow_enabled = i < with_shadow
	props.lamp_count = [5, 7, 10][c.detail]; props.leaves = [120, 280, 420][c.parts]; props.far = far; city.far = far; city.detail_shadows = c.detail > 0 and c.shadow > 1; city.metal_range = [18.0, 32.0, 60.0][c.detail]; city.apply(); crowd.limit = c.crowd; crowd.reach = far; crowd.lod = [14.0, 24.0, 36.0][c.detail]; fx.quality([900, 2200, 4000][c.parts], [140, 280, 420][c.parts])

func shadows(car: Car) -> void:
	for l in car.head: l.shadow_enabled = Conf.v.shadow > 0
