// Hook interface between the engine and the vendor upscalers (DLSS, FSR, XeSS).
// The engine patch copies this file to servers/rendering/vendor_upscaling_hooks.h.
#pragma once

#include "core/math/projection.h"
#include "core/math/transform_3d.h"
#include "core/templates/rid.h"
#include "servers/rendering/rendering_device_driver.h"

class VendorUpscalingHooks {
public:
	static inline VendorUpscalingHooks *singleton = nullptr;

	struct FrameInputs {
		RID color;
		RID depth;
		RID velocity;
		RID output;
		Size2i render_size;
		Size2i output_size;
		Vector2 jitter; // In render pixels.
		float z_near = 0.05f;
		float z_far = 100.0f;
		float fovy = 1.0f; // Radians.
		float aspect = 1.0f;
		float delta = 0.016f; // Seconds.
		float sharpness = 0.0f; // 0..1.
		Projection projection;
		Projection prev_projection;
		Transform3D camera;
		Transform3D prev_camera;
	};

	// Filled in by the D3D12 driver.
	struct D3D12Bridge {
		void *(*begin)(RenderingDeviceDriver *p_driver, RenderingDeviceDriver::CommandBufferID p_cmd, const RenderingDeviceDriver::TextureID *p_reads, uint32_t p_read_count, const RenderingDeviceDriver::TextureID *p_writes, uint32_t p_write_count) = nullptr;
		void (*end)(RenderingDeviceDriver *p_driver, RenderingDeviceDriver::CommandBufferID p_cmd) = nullptr;
		void *(*resource)(RenderingDeviceDriver::TextureID p_texture) = nullptr;
	};
	D3D12Bridge bridge;

	virtual bool is_upscaler_active() const = 0;
	// Returns false when the engine must use its own FSR 2 instead.
	virtual bool upscale(const FrameInputs &p_inputs) = 0;
	virtual void scene_finished(RID p_viewport_texture, const Size2i &p_size) = 0;

	virtual void frame_begin() = 0;
	virtual void simulation_end() = 0;

	virtual void d3d12_adapter_selected(void *p_adapter) = 0;
	virtual void d3d12_device_created(void *p_device) = 0;
	virtual void d3d12_device_destroying() = 0;
	// Returns nullptr when the engine must create the queue itself.
	virtual void *d3d12_create_queue(const void *p_desc) = 0;
	virtual bool d3d12_owns_swap_chain() const = 0;
	virtual void *d3d12_create_swap_chain(void *p_factory, void *p_queue, void *p_hwnd, const void *p_desc) = 0;
	virtual void d3d12_swap_chain_resizing(void *p_swap_chain) = 0;
	virtual void d3d12_swap_chain_released() = 0;
	virtual void present_begin() = 0;
	virtual void present_end() = 0;

	virtual ~VendorUpscalingHooks() {}
};
