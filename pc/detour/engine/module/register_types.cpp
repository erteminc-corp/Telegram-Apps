#include "register_types.h"

#include "vendor_upscaling.h"

#include "core/config/engine.h"
#include "core/config/project_settings.h"

void Upscaling::_bind_methods() {
	ClassDB::bind_method(D_METHOD("get_info"), &Upscaling::get_info);
	ClassDB::bind_method(D_METHOD("set_upscaler", "name"), &Upscaling::set_upscaler);
	ClassDB::bind_method(D_METHOD("get_upscaler"), &Upscaling::get_upscaler);
	ClassDB::bind_method(D_METHOD("set_frame_generation", "enabled", "multiplier"), &Upscaling::set_frame_generation);
	ClassDB::bind_method(D_METHOD("set_low_latency", "mode"), &Upscaling::set_low_latency);
	ClassDB::bind_method(D_METHOD("reset_history"), &Upscaling::reset_history);
}

Dictionary Upscaling::get_info() const {
	Dictionary info;
	info["available"] = false;
	return info;
}

bool Upscaling::set_upscaler(const String &p_name) {
	return p_name.is_empty();
}

void Upscaling::set_frame_generation(bool p_enabled, int p_multiplier) {}
void Upscaling::set_low_latency(int p_mode) {}
void Upscaling::reset_history() {}

static Upscaling *upscaling = nullptr;

void initialize_vendor_upscaling_module(ModuleInitializationLevel p_level) {
	// Runs before the rendering device exists, so the hooks see its creation.
	if (p_level != MODULE_INITIALIZATION_LEVEL_CORE) {
		return;
	}
	GDREGISTER_ABSTRACT_CLASS(Upscaling);
#if defined(WINDOWS_ENABLED) && defined(D3D12_ENABLED)
	upscaling = create_windows_upscaling();
#else
	upscaling = memnew(Upscaling);
#endif
	Engine::get_singleton()->add_singleton(Engine::Singleton("Upscaling", upscaling));
}

void uninitialize_vendor_upscaling_module(ModuleInitializationLevel p_level) {
	if (p_level != MODULE_INITIALIZATION_LEVEL_CORE || !upscaling) {
		return;
	}
	Engine::get_singleton()->remove_singleton("Upscaling");
	memdelete(upscaling);
	upscaling = nullptr;
}
