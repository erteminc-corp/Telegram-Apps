#pragma once

#include "core/object/class_db.h"
#include "core/object/object.h"
#include "core/variant/dictionary.h"

// Script singleton "Upscaling". On systems without D3D12 every feature reports as unavailable.
class Upscaling : public Object {
	GDCLASS(Upscaling, Object);

	static inline Upscaling *singleton = nullptr;

protected:
	static void _bind_methods();

public:
	static Upscaling *get_singleton() { return singleton; }

	virtual Dictionary get_info() const;
	virtual bool set_upscaler(const String &p_name);
	virtual String get_upscaler() const { return String(); }
	virtual void set_frame_generation(bool p_enabled, int p_multiplier);
	virtual void set_low_latency(int p_mode);
	virtual void reset_history();

	Upscaling() { singleton = this; }
	~Upscaling() { singleton = nullptr; }
};

#if defined(WINDOWS_ENABLED) && defined(D3D12_ENABLED)
Upscaling *create_windows_upscaling();
#endif
