extends Node3D
# Placeholder until the game is ported: checks that the engine module loads.
func _ready() -> void:
	var cam := Camera3D.new(); cam.position = Vector3(0, 2, 5); add_child(cam)
	var box := MeshInstance3D.new(); box.mesh = BoxMesh.new(); add_child(box)
	var args := OS.get_cmdline_user_args(); var i := args.find("--smoke")
	if i < 0: return
	for k in 30: await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png(args[i + 1] + "/shot.png")
	var info = Engine.get_singleton("Upscaling").get_info() if Engine.has_singleton("Upscaling") else null
	FileAccess.open(args[i + 1] + "/report.json", FileAccess.WRITE).store_string(JSON.stringify({"upscaling": info, "device": RenderingServer.get_video_adapter_name(), "api": RenderingServer.get_video_adapter_api_version()}, "  "))
	get_tree().quit()
