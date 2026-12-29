// DLSS (through Streamline), FSR and XeSS for Godot's D3D12 renderer.
// All vendor libraries are loaded at run time. When one is missing or unsupported, the game keeps
// running with the engine's own FSR 2.

#ifndef NOMINMAX
#define NOMINMAX
#endif

#include "vendor_upscaling.h"

#include "core/config/project_settings.h"
#include "core/io/dir_access.h"
#include "core/io/file_access.h"
#include "core/os/mutex.h"
#include "core/os/os.h"
#include "core/version.h"
#include "servers/rendering/rendering_device.h"
#include "servers/rendering/vendor_upscaling_hooks.h"

#include <drivers/d3d12/godot_d3dx12.h>

#include <dxgi1_6.h>

#include <softpub.h>
#include <wincrypt.h>
#include <wintrust.h>
#include <wrl/client.h>

#include <sl.h>
#include <sl_dlss.h>
#include <sl_dlss_g.h>
#include <sl_pcl.h>
#include <sl_reflex.h>

#include <api/include/dx12/ffx_api_dx12.h>
#include <framegeneration/include/dx12/ffx_api_framegeneration_dx12.h>
#include <framegeneration/include/ffx_framegeneration.h>
#include <upscalers/include/ffx_upscale.h>

#include <xefg_swapchain_d3d12.h>
#include <xell_d3d12.h>
#include <xess_d3d12.h>

#include <string>

// The MinGW headers have no __uuidof() for this interface.
static const GUID IID_COMMAND_QUEUE = { 0x0ec870a6, 0x5d7e, 0x4c22, { 0x8c, 0xfc, 0x5b, 0xaa, 0xe0, 0x76, 0x16, 0xed } };

using Microsoft::WRL::ComPtr;

namespace {

#define LOG(m_text) print_line(String("[Upscaling] ") + (m_text))

enum Provider {
	PROVIDER_NONE,
	PROVIDER_DLSS,
	PROVIDER_FSR,
	PROVIDER_XESS,
};

const char *PROVIDER_NAMES[] = { "", "dlss", "fsr", "xess" };

Provider provider_from_name(const String &p_name) {
	for (int i = 1; i < 4; i++) {
		if (p_name == PROVIDER_NAMES[i]) {
			return Provider(i);
		}
	}
	return PROVIDER_NONE;
}

std::wstring to_wide(const String &p_text) {
	return std::wstring((const wchar_t *)p_text.utf16().get_data());
}

String library_path(const char *p_name) {
	return OS::get_singleton()->get_executable_path().get_base_dir().path_join(p_name).replace_char('/', '\\');
}

HMODULE load_library(const char *p_name) {
	const String path = library_path(p_name);
	if (!FileAccess::exists(path)) {
		LOG(vformat("%s is not next to the game.", p_name));
		return nullptr;
	}
	HMODULE module = LoadLibraryExW(to_wide(path).c_str(), nullptr, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_DEFAULT_DIRS);
	if (!module) {
		LOG(vformat("%s failed to load, error %d.", p_name, (int)GetLastError()));
	}
	return module;
}

// NVIDIA asks games to check that the Streamline library is genuine before loading it.
bool is_signed_by_nvidia(const String &p_path) {
	const std::wstring path = to_wide(p_path);
	WINTRUST_FILE_INFO file = {};
	file.cbStruct = sizeof(file);
	file.pcwszFilePath = path.c_str();
	WINTRUST_DATA data = {};
	data.cbStruct = sizeof(data);
	data.dwUIChoice = WTD_UI_NONE;
	data.fdwRevocationChecks = WTD_REVOKE_NONE;
	data.dwUnionChoice = WTD_CHOICE_FILE;
	data.pFile = &file;
	data.dwStateAction = WTD_STATEACTION_VERIFY;
	data.dwProvFlags = WTD_CACHE_ONLY_URL_RETRIEVAL;
	GUID action = { 0x00AAC56B, 0xCD44, 0x11d0, { 0x8C, 0xC2, 0x00, 0xC0, 0x4F, 0xC2, 0x95, 0xEE } }; // WINTRUST_ACTION_GENERIC_VERIFY_V2.
	bool valid = WinVerifyTrust(HWND(INVALID_HANDLE_VALUE), &action, &data) == ERROR_SUCCESS;
	if (valid) {
		valid = false;
		CRYPT_PROVIDER_DATA *provider = WTHelperProvDataFromStateData(data.hWVTStateData);
		CRYPT_PROVIDER_SGNR *signer = provider ? WTHelperGetProvSignerFromChain(provider, 0, FALSE, 0) : nullptr;
		CRYPT_PROVIDER_CERT *cert = signer ? WTHelperGetProvCertFromChain(signer, 0) : nullptr;
		if (cert) {
			wchar_t name[256] = {};
			CertGetNameStringW(cert->pCert, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nullptr, name, 256);
			valid = std::wstring(name).find(L"NVIDIA") == 0;
		}
	}
	data.dwStateAction = WTD_STATEACTION_CLOSE;
	WinVerifyTrust(HWND(INVALID_HANDLE_VALUE), &action, &data);
	return valid;
}

template <typename T>
bool load_symbol(HMODULE p_module, const char *p_name, T *&r_function) {
	r_function = (T *)(void *)GetProcAddress(p_module, p_name);
	return r_function != nullptr;
}

#define SYMBOL(m_module, m_name) load_symbol(m_module, #m_name, m_name)

/* Streamline: DLSS Super Resolution, DLSS Frame Generation, Reflex. */

struct Streamline {
	HMODULE module = nullptr;
	PFun_slInit *slInit = nullptr;
	PFun_slShutdown *slShutdown = nullptr;
	PFun_slIsFeatureSupported *slIsFeatureSupported = nullptr;
	PFun_slEvaluateFeature *slEvaluateFeature = nullptr;
	PFun_slFreeResources *slFreeResources = nullptr;
	PFun_slSetTagForFrame *slSetTagForFrame = nullptr;
	PFun_slUpgradeInterface *slUpgradeInterface = nullptr;
	PFun_slGetNativeInterface *slGetNativeInterface = nullptr;
	PFun_slSetConstants *slSetConstants = nullptr;
	PFun_slGetFeatureFunction *slGetFeatureFunction = nullptr;
	PFun_slGetNewFrameToken *slGetNewFrameToken = nullptr;
	PFun_slSetD3DDevice *slSetD3DDevice = nullptr;

	PFun_slDLSSSetOptions *slDLSSSetOptions = nullptr;
	PFun_slDLSSGSetOptions *slDLSSGSetOptions = nullptr;
	PFun_slDLSSGGetState *slDLSSGGetState = nullptr;
	PFun_slReflexSetOptions *slReflexSetOptions = nullptr;
	PFun_slReflexSleep *slReflexSleep = nullptr;
	PFun_slPCLSetMarker *slPCLSetMarker = nullptr;

	bool ready = false; // slInit and slSetD3DDevice succeeded.
	bool super_resolution = false;
	bool frame_generation = false;
	bool reflex = false;
	ComPtr<ID3D12Device> proxy_device;
	sl::FrameToken *token = nullptr;

	template <typename T>
	bool feature_function(sl::Feature p_feature, const char *p_name, T *&r_function) {
		void *function = nullptr;
		if (slGetFeatureFunction(p_feature, p_name, function) != sl::Result::eOk) {
			return false;
		}
		r_function = (T *)function;
		return r_function != nullptr;
	}

	static void log(sl::LogType p_type, const char *p_message) {
		if (p_type != sl::LogType::eInfo) {
			print_verbose(String("[Streamline] ") + String::utf8(p_message).strip_edges());
		}
	}

	bool load(bool p_frame_generation) {
		const String path = library_path("sl.interposer.dll");
		if (!FileAccess::exists(path)) {
			LOG("sl.interposer.dll is not next to the game, DLSS is off.");
			return false;
		}
		if (!is_signed_by_nvidia(path)) {
			LOG("sl.interposer.dll has no valid NVIDIA signature, DLSS is off.");
			return false;
		}
		module = load_library("sl.interposer.dll");
		if (!module) {
			return false;
		}
		if (!SYMBOL(module, slInit) || !SYMBOL(module, slShutdown) || !SYMBOL(module, slIsFeatureSupported) || !SYMBOL(module, slEvaluateFeature) || !SYMBOL(module, slFreeResources) || !SYMBOL(module, slSetTagForFrame) || !SYMBOL(module, slUpgradeInterface) || !SYMBOL(module, slGetNativeInterface) || !SYMBOL(module, slSetConstants) || !SYMBOL(module, slGetFeatureFunction) || !SYMBOL(module, slGetNewFrameToken) || !SYMBOL(module, slSetD3DDevice)) {
			LOG("sl.interposer.dll does not have the expected functions.");
			return false;
		}
		static std::wstring plugins;
		static std::wstring data;
		static const wchar_t *paths[1];
		plugins = to_wide(OS::get_singleton()->get_executable_path().get_base_dir().replace_char('/', '\\'));
		const String data_dir = OS::get_singleton()->get_user_data_dir().path_join("streamline");
		DirAccess::make_dir_recursive_absolute(data_dir);
		data = to_wide(data_dir.replace_char('/', '\\'));
		paths[0] = plugins.c_str();
		const sl::Feature features[] = { sl::kFeatureDLSS, sl::kFeatureReflex, sl::kFeaturePCL, sl::kFeatureDLSS_G };
		static CharString project_id;
		project_id = String(GLOBAL_GET("vendor_upscaling/nvidia_project_id")).utf8();
		sl::Preferences preferences;
		preferences.pathsToPlugins = paths;
		preferences.numPathsToPlugins = 1;
		preferences.pathToLogsAndData = data.c_str();
		preferences.logMessageCallback = log;
		preferences.flags = sl::PreferenceFlags::eDisableCLStateTracking | sl::PreferenceFlags::eUseManualHooking | sl::PreferenceFlags::eUseFrameBasedResourceTagging;
		preferences.featuresToLoad = features;
		preferences.numFeaturesToLoad = p_frame_generation ? 4 : 3;
		preferences.applicationId = (uint32_t)(int)GLOBAL_GET("vendor_upscaling/nvidia_application_id");
		preferences.engine = sl::EngineType::eCustom;
		preferences.engineVersion = GODOT_VERSION_NUMBER;
		preferences.projectId = project_id.get_data();
		preferences.renderAPI = sl::RenderAPI::eD3D12;
		const sl::Result result = slInit(preferences, sl::kSDKVersion);
		if (result != sl::Result::eOk) {
			LOG(vformat("slInit failed with %d.", (int)result));
			module = nullptr;
			return false;
		}
		return true;
	}

	void set_device(ID3D12Device *p_device, LUID p_luid, bool p_frame_generation) {
		if (!module) {
			return;
		}
		sl::Result result = slSetD3DDevice(p_device);
		if (result != sl::Result::eOk) {
			LOG(vformat("slSetD3DDevice failed with %d.", (int)result));
			return;
		}
		ready = true;
		sl::AdapterInfo adapter;
		adapter.deviceLUID = (uint8_t *)&p_luid;
		adapter.deviceLUIDSizeInBytes = sizeof(p_luid);
		result = slIsFeatureSupported(sl::kFeatureDLSS, adapter);
		super_resolution = result == sl::Result::eOk && feature_function(sl::kFeatureDLSS, "slDLSSSetOptions", slDLSSSetOptions);
		LOG(vformat("DLSS Super Resolution: %s (%d).", super_resolution ? "available" : "not available", (int)result));
		reflex = slIsFeatureSupported(sl::kFeatureReflex, adapter) == sl::Result::eOk && feature_function(sl::kFeatureReflex, "slReflexSetOptions", slReflexSetOptions) && feature_function(sl::kFeatureReflex, "slReflexSleep", slReflexSleep);
		feature_function(sl::kFeaturePCL, "slPCLSetMarker", slPCLSetMarker);
		if (p_frame_generation) {
			result = slIsFeatureSupported(sl::kFeatureDLSS_G, adapter);
			frame_generation = result == sl::Result::eOk && reflex && slPCLSetMarker && feature_function(sl::kFeatureDLSS_G, "slDLSSGSetOptions", slDLSSGSetOptions) && feature_function(sl::kFeatureDLSS_G, "slDLSSGGetState", slDLSSGGetState);
			LOG(vformat("DLSS Frame Generation: %s (%d).", frame_generation ? "available" : "not available", (int)result));
		}
		if (frame_generation) {
			ID3D12Device *proxy = p_device;
			p_device->AddRef();
			if (slUpgradeInterface((void **)&proxy) == sl::Result::eOk) {
				proxy_device.Attach(proxy);
			} else {
				p_device->Release();
				frame_generation = false;
			}
		}
	}

	void marker(sl::PCLMarker p_marker) {
		if (ready && token && slPCLSetMarker) {
			slPCLSetMarker(p_marker, *token);
		}
	}
};

/* AMD FSR: upscaler and frame generation. */

struct Fsr {
	HMODULE module = nullptr;
	PfnFfxCreateContext ffxCreateContext = nullptr;
	PfnFfxDestroyContext ffxDestroyContext = nullptr;
	PfnFfxConfigure ffxConfigure = nullptr;
	PfnFfxQuery ffxQuery = nullptr;
	PfnFfxDispatch ffxDispatch = nullptr;
	String version;
	ffxContext upscaler = nullptr;
	ffxContext swap_chain = nullptr;
	ffxContext generator = nullptr;
	Size2i render_size;
	Size2i output_size;
	Size2i generator_render_size;
	Size2i generator_output_size;

	static void log(uint32_t p_type, const wchar_t *p_message) {
		print_verbose(String("[FSR] ") + String::utf16((const char16_t *)p_message));
	}

	bool load() {
		module = load_library("amd_fidelityfx_loader_dx12.dll");
		if (!module) {
			return false;
		}
		ffxCreateContext = (PfnFfxCreateContext)(void *)GetProcAddress(module, "ffxCreateContext");
		ffxDestroyContext = (PfnFfxDestroyContext)(void *)GetProcAddress(module, "ffxDestroyContext");
		ffxConfigure = (PfnFfxConfigure)(void *)GetProcAddress(module, "ffxConfigure");
		ffxQuery = (PfnFfxQuery)(void *)GetProcAddress(module, "ffxQuery");
		ffxDispatch = (PfnFfxDispatch)(void *)GetProcAddress(module, "ffxDispatch");
		return ffxCreateContext && ffxDestroyContext && ffxConfigure && ffxQuery && ffxDispatch;
	}

	static FfxApiResource resource(void *p_resource, uint32_t p_state, uint32_t p_format, const Size2i &p_size, uint32_t p_usage) {
		FfxApiResource res = {};
		res.resource = p_resource;
		res.state = p_state;
		res.description.type = FFX_API_RESOURCE_TYPE_TEXTURE2D;
		res.description.format = p_format;
		res.description.width = p_size.x;
		res.description.height = p_size.y;
		res.description.depth = 1;
		res.description.mipCount = 1;
		res.description.flags = FFX_API_RESOURCE_FLAGS_NONE;
		res.description.usage = p_usage;
		return res;
	}
};

/* Intel XeSS: super resolution, frame generation, low latency. */

struct Xess {
	HMODULE module = nullptr;
	decltype(::xessGetVersion) *xessGetVersion = nullptr;
	decltype(::xessD3D12CreateContext) *xessD3D12CreateContext = nullptr;
	decltype(::xessD3D12Init) *xessD3D12Init = nullptr;
	decltype(::xessD3D12Execute) *xessD3D12Execute = nullptr;
	decltype(::xessSetVelocityScale) *xessSetVelocityScale = nullptr;
	decltype(::xessDestroyContext) *xessDestroyContext = nullptr;
	xess_context_handle_t context = nullptr;
	Size2i output_size;
	xess_quality_settings_t quality = XESS_QUALITY_SETTING_QUALITY;
	String version;

	HMODULE fg_module = nullptr;
	HMODULE ll_module = nullptr;
	decltype(::xellD3D12CreateContext) *xellD3D12CreateContext = nullptr;
	decltype(::xellDestroyContext) *xellDestroyContext = nullptr;
	decltype(::xellSetSleepMode) *xellSetSleepMode = nullptr;
	decltype(::xellSleep) *xellSleep = nullptr;
	decltype(::xellAddMarkerData) *xellAddMarkerData = nullptr;
	decltype(::xefgSwapChainD3D12CreateContext) *xefgSwapChainD3D12CreateContext = nullptr;
	decltype(::xefgSwapChainSetLatencyReduction) *xefgSwapChainSetLatencyReduction = nullptr;
	decltype(::xefgSwapChainD3D12InitFromSwapChainDesc) *xefgSwapChainD3D12InitFromSwapChainDesc = nullptr;
	decltype(::xefgSwapChainD3D12GetSwapChainPtr) *xefgSwapChainD3D12GetSwapChainPtr = nullptr;
	decltype(::xefgSwapChainD3D12TagFrameResource) *xefgSwapChainD3D12TagFrameResource = nullptr;
	decltype(::xefgSwapChainTagFrameConstants) *xefgSwapChainTagFrameConstants = nullptr;
	decltype(::xefgSwapChainSetPresentId) *xefgSwapChainSetPresentId = nullptr;
	decltype(::xefgSwapChainSetEnabled) *xefgSwapChainSetEnabled = nullptr;
	decltype(::xefgSwapChainSetNumInterpolatedFrames) *xefgSwapChainSetNumInterpolatedFrames = nullptr;
	decltype(::xefgSwapChainGetProperties) *xefgSwapChainGetProperties = nullptr;
	decltype(::xefgSwapChainDestroy) *xefgSwapChainDestroy = nullptr;
	xell_context_handle_t latency = nullptr;
	xefg_swapchain_handle_t swap_chain = nullptr;
	bool frame_generation = false;
	uint32_t max_interpolated = 1;

	bool load(ID3D12Device *p_device) {
		module = load_library("libxess.dll");
		if (!module || !SYMBOL(module, xessGetVersion) || !SYMBOL(module, xessD3D12CreateContext) || !SYMBOL(module, xessD3D12Init) || !SYMBOL(module, xessD3D12Execute) || !SYMBOL(module, xessSetVelocityScale) || !SYMBOL(module, xessDestroyContext)) {
			module = nullptr;
			return false;
		}
		xess_version_t v = {};
		xessGetVersion(&v);
		version = vformat("%d.%d.%d", v.major, v.minor, v.patch);
		const xess_result_t result = xessD3D12CreateContext(p_device, &context);
		if (result < 0) {
			LOG(vformat("XeSS %s is not available (%d).", version, (int)result));
			context = nullptr;
			return false;
		}
		LOG(vformat("XeSS %s: available.", version));
		return true;
	}

	bool load_frame_generation(ID3D12Device *p_device) {
		ll_module = load_library("libxell.dll");
		fg_module = load_library("libxess_fg.dll");
		if (!ll_module || !fg_module) {
			return false;
		}
		if (!SYMBOL(ll_module, xellD3D12CreateContext) || !SYMBOL(ll_module, xellDestroyContext) || !SYMBOL(ll_module, xellSetSleepMode) || !SYMBOL(ll_module, xellSleep) || !SYMBOL(ll_module, xellAddMarkerData)) {
			return false;
		}
		if (!SYMBOL(fg_module, xefgSwapChainD3D12CreateContext) || !SYMBOL(fg_module, xefgSwapChainSetLatencyReduction) || !SYMBOL(fg_module, xefgSwapChainD3D12InitFromSwapChainDesc) || !SYMBOL(fg_module, xefgSwapChainD3D12GetSwapChainPtr) || !SYMBOL(fg_module, xefgSwapChainD3D12TagFrameResource) || !SYMBOL(fg_module, xefgSwapChainTagFrameConstants) || !SYMBOL(fg_module, xefgSwapChainSetPresentId) || !SYMBOL(fg_module, xefgSwapChainSetEnabled) || !SYMBOL(fg_module, xefgSwapChainSetNumInterpolatedFrames) || !SYMBOL(fg_module, xefgSwapChainGetProperties) || !SYMBOL(fg_module, xefgSwapChainDestroy)) {
			return false;
		}
		const xell_result_t ll_result = xellD3D12CreateContext(p_device, &latency);
		if (ll_result != XELL_RESULT_SUCCESS) {
			LOG(vformat("XeLL is not available (%d).", (int)ll_result));
			latency = nullptr;
			return false;
		}
		set_latency(true, 0);
		frame_generation = create_context(p_device);
		LOG(vformat("XeSS Frame Generation: %s.", frame_generation ? "available" : "not available"));
		return frame_generation;
	}

	bool create_context(ID3D12Device *p_device) {
		const xefg_swapchain_result_t result = xefgSwapChainD3D12CreateContext(p_device, &swap_chain);
		if (result < 0) {
			LOG(vformat("XeSS Frame Generation context failed (%d).", (int)result));
			swap_chain = nullptr;
			return false;
		}
		return xefgSwapChainSetLatencyReduction(swap_chain, latency) >= 0;
	}

	void set_latency(bool p_enabled, uint32_t p_interval) {
		if (!latency) {
			return;
		}
		xell_sleep_params_t params = {};
		params.minimumIntervalUs = p_interval;
		params.bLowLatencyMode = p_enabled ? 1 : 0;
		xellSetSleepMode(latency, &params);
	}
};

// Matrices for SDKs that expect the row-vector convention, like DirectXMath.
void store_matrix(const Projection &p_matrix, float *r_out) {
	for (int i = 0; i < 4; i++) {
		for (int j = 0; j < 4; j++) {
			r_out[i * 4 + j] = p_matrix.columns[i][j];
		}
	}
}

sl::float4x4 sl_matrix(const Projection &p_matrix) {
	sl::float4x4 out;
	for (int i = 0; i < 4; i++) {
		out.row[i] = sl::float4(p_matrix.columns[i][0], p_matrix.columns[i][1], p_matrix.columns[i][2], p_matrix.columns[i][3]);
	}
	return out;
}

sl::float3 sl_vector(const Vector3 &p_vector) {
	return sl::float3(p_vector.x, p_vector.y, p_vector.z);
}

void ffx_vector(const Vector3 &p_vector, float *r_out) {
	r_out[0] = p_vector.x;
	r_out[1] = p_vector.y;
	r_out[2] = p_vector.z;
}

class WindowsUpscaling : public Upscaling, public VendorUpscalingHooks {
	GDSOFTCLASS(WindowsUpscaling, Upscaling);

	struct Job {
		WindowsUpscaling *owner = nullptr;
		FrameInputs inputs;
		RenderingDeviceDriver::TextureID color;
		RenderingDeviceDriver::TextureID depth;
		RenderingDeviceDriver::TextureID velocity;
		RenderingDeviceDriver::TextureID output;
		RenderingDeviceDriver::TextureID hudless;
		uint32_t frame = 0;
		bool generate = false;
		bool reset = false;
		Provider upscaler = PROVIDER_NONE;
		sl::FrameToken *token = nullptr;
	};

	struct Garbage {
		ffxContext fsr = nullptr;
		xess_context_handle_t xess = nullptr;
		uint32_t frame = 0;
	};

	ComPtr<ID3D12Device> device;
	ComPtr<IDXGIFactory2> sl_factory;
	DXGI_ADAPTER_DESC1 adapter = {};
	Streamline sl;
	Fsr fsr;
	Xess xess;
	bool fsr_ready = false;
	bool device_ready = false;

	Provider upscaler = PROVIDER_NONE;
	Provider fg_provider = PROVIDER_NONE;
	bool owns_swap_chain = false;
	IDXGISwapChain4 *swap_chain = nullptr; // Not owned.
	bool fg_wanted = false;
	int fg_multiplier = 2;
	int fg_max_multiplier = 2;
	bool fg_inputs = false; // The current frame gave the inputs that frame generation needs.
	bool fg_enabled = false; // State that the SDK has now.
	int fg_applied_multiplier = 0;
	int low_latency = 1;
	int applied_low_latency = -1;
	uint32_t applied_interval = UINT32_MAX;
	int presented = 0; // Frames shown by the last present, generated ones included.
	uint32_t frame = 1;
	int reset_frames = 2;
	int failures = 0;
	RID hudless[2];
	Size2i hudless_size;
	LocalVector<Garbage> garbage;
	String last_error;

	void fail(const String &p_text) {
		last_error = p_text;
		LOG(p_text);
	}

	static void run_job(RenderingDeviceDriver *p_driver, RenderingDeviceDriver::CommandBufferID p_cmd, void *p_userdata) {
		Job *job = (Job *)p_userdata;
		job->owner->execute(p_driver, p_cmd, *job);
		memdelete(job);
	}

	static void run_hudless(RenderingDeviceDriver *p_driver, RenderingDeviceDriver::CommandBufferID p_cmd, void *p_userdata) {
		Job *job = (Job *)p_userdata;
		job->owner->execute_hudless(p_driver, p_cmd, *job);
		memdelete(job);
	}

	void collect_garbage(bool p_all) {
		for (uint32_t i = 0; i < garbage.size();) {
			if (p_all || frame - garbage[i].frame > 6) {
				if (garbage[i].fsr) {
					fsr.ffxDestroyContext(&garbage[i].fsr, nullptr);
				}
				if (garbage[i].xess) {
					xess.xessDestroyContext(garbage[i].xess);
				}
				garbage.remove_at_unordered(i);
			} else {
				i++;
			}
		}
	}

	/* Contexts. They are created while the frame is recorded, before any command uses them. */

	bool prepare_fsr(const FrameInputs &p_inputs) {
		if (fsr.upscaler && fsr.output_size == p_inputs.output_size && fsr.render_size == p_inputs.render_size) {
			return true;
		}
		if (fsr.upscaler) {
			Garbage old;
			old.fsr = fsr.upscaler;
			old.frame = frame;
			garbage.push_back(old);
			fsr.upscaler = nullptr;
		}
		ffxCreateBackendDX12Desc backend = {};
		backend.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_BACKEND_DX12;
		backend.device = device.Get();
		ffxCreateContextDescUpscaleVersion version = {};
		version.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_UPSCALE_VERSION;
		version.header.pNext = &backend.header;
		version.version = FFX_UPSCALER_VERSION;
		ffxCreateContextDescUpscale desc = {};
		desc.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_UPSCALE;
		desc.header.pNext = &version.header;
		desc.flags = FFX_UPSCALE_ENABLE_HIGH_DYNAMIC_RANGE | FFX_UPSCALE_ENABLE_DEPTH_INVERTED | FFX_UPSCALE_ENABLE_AUTO_EXPOSURE;
		desc.maxRenderSize = { (uint32_t)p_inputs.render_size.x, (uint32_t)p_inputs.render_size.y };
		desc.maxUpscaleSize = { (uint32_t)p_inputs.output_size.x, (uint32_t)p_inputs.output_size.y };
		desc.fpMessage = Fsr::log;
		const ffxReturnCode_t result = fsr.ffxCreateContext(&fsr.upscaler, &desc.header, nullptr);
		if (result != FFX_API_RETURN_OK) {
			fsr.upscaler = nullptr;
			fail(vformat("FSR context failed (%d).", (int)result));
			return false;
		}
		fsr.render_size = p_inputs.render_size;
		fsr.output_size = p_inputs.output_size;
		ffxQueryGetProviderVersion query = {};
		query.header.type = FFX_API_QUERY_DESC_TYPE_GET_PROVIDER_VERSION;
		if (fsr.ffxQuery(&fsr.upscaler, &query.header) == FFX_API_RETURN_OK && query.versionName) {
			fsr.version = String::utf8(query.versionName);
		}
		reset_frames = 2;
		LOG(vformat("FSR %s: %dx%d to %dx%d.", fsr.version, p_inputs.render_size.x, p_inputs.render_size.y, p_inputs.output_size.x, p_inputs.output_size.y));
		return true;
	}

	bool prepare_xess(const FrameInputs &p_inputs) {
		const float ratio = float(p_inputs.output_size.y) / MAX(1, p_inputs.render_size.y);
		xess_quality_settings_t quality = XESS_QUALITY_SETTING_ULTRA_PERFORMANCE;
		if (ratio < 1.05f) {
			quality = XESS_QUALITY_SETTING_AA;
		} else if (ratio < 1.4f) {
			quality = XESS_QUALITY_SETTING_ULTRA_QUALITY_PLUS;
		} else if (ratio < 1.6f) {
			quality = XESS_QUALITY_SETTING_ULTRA_QUALITY;
		} else if (ratio < 1.85f) {
			quality = XESS_QUALITY_SETTING_QUALITY;
		} else if (ratio < 2.15f) {
			quality = XESS_QUALITY_SETTING_BALANCED;
		} else if (ratio < 2.6f) {
			quality = XESS_QUALITY_SETTING_PERFORMANCE;
		}
		if (xess.output_size == p_inputs.output_size && xess.quality == quality) {
			return true;
		}
		if (xess.output_size != Size2i()) {
			// The old context may still be in use on the GPU.
			Garbage old;
			old.xess = xess.context;
			old.frame = frame;
			garbage.push_back(old);
			xess.context = nullptr;
			xess.output_size = Size2i();
			if (xess.xessD3D12CreateContext(device.Get(), &xess.context) < 0) {
				xess.context = nullptr;
				fail("XeSS context failed.");
				return false;
			}
		}
		xess_d3d12_init_params_t params = {};
		params.outputResolution = { (uint32_t)p_inputs.output_size.x, (uint32_t)p_inputs.output_size.y };
		params.qualitySetting = quality;
		params.initFlags = XESS_INIT_FLAG_INVERTED_DEPTH | XESS_INIT_FLAG_ENABLE_AUTOEXPOSURE;
		const xess_result_t result = xess.xessD3D12Init(xess.context, &params);
		if (result < 0) {
			fail(vformat("XeSS init failed (%d).", (int)result));
			return false;
		}
		xess.output_size = p_inputs.output_size;
		xess.quality = quality;
		reset_frames = 2;
		LOG(vformat("XeSS %s: %dx%d to %dx%d.", xess.version, p_inputs.render_size.x, p_inputs.render_size.y, p_inputs.output_size.x, p_inputs.output_size.y));
		return true;
	}

	bool prepare_dlss(const FrameInputs &p_inputs) {
		const float ratio = float(p_inputs.output_size.y) / MAX(1, p_inputs.render_size.y);
		sl::DLSSOptions options;
		if (ratio < 1.05f) {
			options.mode = sl::DLSSMode::eDLAA;
		} else if (ratio < 1.6f) {
			options.mode = sl::DLSSMode::eMaxQuality;
		} else if (ratio < 1.85f) {
			options.mode = sl::DLSSMode::eBalanced;
		} else if (ratio < 2.5f) {
			options.mode = sl::DLSSMode::eMaxPerformance;
		} else {
			options.mode = sl::DLSSMode::eUltraPerformance;
		}
		options.outputWidth = p_inputs.output_size.x;
		options.outputHeight = p_inputs.output_size.y;
		options.colorBuffersHDR = sl::Boolean::eTrue;
		options.useAutoExposure = sl::Boolean::eTrue;
		const sl::Result result = sl.slDLSSSetOptions(sl::ViewportHandle(0), options);
		if (result != sl::Result::eOk) {
			fail(vformat("DLSS options failed (%d).", (int)result));
			return false;
		}
		return true;
	}

	bool set_sl_constants(const FrameInputs &p_inputs, bool p_reset) {
		Projection correction;
		correction.set_depth_correction(false, true, true);
		const Projection view_to_clip = correction * p_inputs.projection;
		const Projection clip_to_view = view_to_clip.inverse();
		const Projection clip_to_prev = (correction * p_inputs.prev_projection) * Projection(p_inputs.prev_camera.affine_inverse() * p_inputs.camera) * clip_to_view;
		sl::Constants constants;
		constants.cameraViewToClip = sl_matrix(view_to_clip);
		constants.clipToCameraView = sl_matrix(clip_to_view);
		constants.clipToLensClip = sl_matrix(Projection());
		constants.clipToPrevClip = sl_matrix(clip_to_prev);
		constants.prevClipToClip = sl_matrix(clip_to_prev.inverse());
		constants.jitterOffset = sl::float2(p_inputs.jitter.x, p_inputs.jitter.y);
		constants.mvecScale = sl::float2(1.0f, 1.0f); // Velocity is a part of the screen size.
		constants.cameraPinholeOffset = sl::float2(0.0f, 0.0f);
		constants.cameraPos = sl_vector(p_inputs.camera.origin);
		constants.cameraUp = sl_vector(p_inputs.camera.basis.get_column(1).normalized());
		constants.cameraRight = sl_vector(p_inputs.camera.basis.get_column(0).normalized());
		constants.cameraFwd = sl_vector(-p_inputs.camera.basis.get_column(2).normalized());
		constants.cameraNear = p_inputs.z_near;
		constants.cameraFar = p_inputs.z_far;
		constants.cameraFOV = p_inputs.fovy;
		constants.cameraAspectRatio = p_inputs.aspect;
		constants.depthInverted = sl::Boolean::eTrue;
		constants.cameraMotionIncluded = sl::Boolean::eTrue;
		constants.motionVectors3D = sl::Boolean::eFalse;
		constants.reset = p_reset ? sl::Boolean::eTrue : sl::Boolean::eFalse;
		return sl.slSetConstants(constants, *sl.token, sl::ViewportHandle(0)) == sl::Result::eOk;
	}

	static ffxReturnCode_t fsr_generate(ffxDispatchDescFrameGeneration *p_params, void *p_context) {
		WindowsUpscaling *self = (WindowsUpscaling *)p_context;
		return self->fsr.ffxDispatch(&self->fsr.generator, &p_params->header);
	}

	void configure_fsr_generator(bool p_enabled, void *p_hudless) {
		ffxConfigureDescFrameGeneration config = {};
		config.header.type = FFX_API_CONFIGURE_DESC_TYPE_FRAMEGENERATION;
		config.swapChain = swap_chain;
		config.frameGenerationCallback = fsr_generate;
		config.frameGenerationCallbackUserContext = this;
		config.frameGenerationEnabled = p_enabled;
		config.allowAsyncWorkloads = false;
		if (p_hudless) {
			config.HUDLessColor = Fsr::resource(p_hudless, FFX_API_RESOURCE_STATE_COMPUTE_READ, FFX_API_SURFACE_FORMAT_R8G8B8A8_UNORM, hudless_size, FFX_API_RESOURCE_USAGE_READ_ONLY);
		}
		config.generationRect = { 0, 0, fsr.generator_output_size.x, fsr.generator_output_size.y };
		config.frameID = frame;
		const ffxReturnCode_t result = fsr.ffxConfigure(&fsr.generator, &config.header);
		if (result != FFX_API_RETURN_OK) {
			fail(vformat("FSR frame generation setup failed (%d).", (int)result));
		}
		fg_enabled = p_enabled && result == FFX_API_RETURN_OK;
	}

	void destroy_fsr_generator() {
		if (!fsr.generator) {
			return;
		}
		if (fg_enabled && swap_chain) {
			configure_fsr_generator(false, nullptr);
		}
		if (fsr.swap_chain) {
			ffxDispatchDescFrameGenerationSwapChainWaitForPresentsDX12 wait = {};
			wait.header.type = FFX_API_DISPATCH_DESC_TYPE_FRAMEGENERATIONSWAPCHAIN_WAIT_FOR_PRESENTS_DX12;
			fsr.ffxDispatch(&fsr.swap_chain, &wait.header);
		}
		Garbage old;
		old.fsr = fsr.generator;
		old.frame = frame;
		garbage.push_back(old);
		fsr.generator = nullptr;
		fg_enabled = false;
	}

	bool prepare_fsr_generator(const FrameInputs &p_inputs) {
		if (fsr.generator && fsr.generator_output_size == p_inputs.output_size && fsr.generator_render_size == p_inputs.render_size) {
			return true;
		}
		destroy_fsr_generator();
		ffxCreateBackendDX12Desc backend = {};
		backend.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_BACKEND_DX12;
		backend.device = device.Get();
		ffxCreateContextDescFrameGenerationVersion version = {};
		version.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_FRAMEGENERATION_VERSION;
		version.header.pNext = &backend.header;
		version.version = FFX_FRAMEGENERATION_VERSION;
		ffxCreateContextDescFrameGenerationHudless hudless_desc = {};
		hudless_desc.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_FRAMEGENERATION_HUDLESS;
		hudless_desc.header.pNext = &version.header;
		hudless_desc.hudlessBackBufferFormat = FFX_API_SURFACE_FORMAT_R8G8B8A8_UNORM;
		ffxCreateContextDescFrameGeneration desc = {};
		desc.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_FRAMEGENERATION;
		desc.header.pNext = &hudless_desc.header;
		desc.flags = FFX_FRAMEGENERATION_ENABLE_DEPTH_INVERTED;
		desc.displaySize = { (uint32_t)p_inputs.output_size.x, (uint32_t)p_inputs.output_size.y };
		desc.maxRenderSize = { (uint32_t)p_inputs.render_size.x, (uint32_t)p_inputs.render_size.y };
		desc.backBufferFormat = FFX_API_SURFACE_FORMAT_R8G8B8A8_UNORM;
		const ffxReturnCode_t result = fsr.ffxCreateContext(&fsr.generator, &desc.header, nullptr);
		if (result != FFX_API_RETURN_OK) {
			fsr.generator = nullptr;
			fail(vformat("FSR frame generation context failed (%d).", (int)result));
			return false;
		}
		fsr.generator_output_size = p_inputs.output_size;
		fsr.generator_render_size = p_inputs.render_size;
		LOG("FSR Frame Generation: ready.");
		return true;
	}

	bool prepare_hudless(const Size2i &p_size) {
		RenderingDevice *rd = RenderingDevice::get_singleton();
		if (hudless_size == p_size && hudless[0].is_valid()) {
			return true;
		}
		for (RID &texture : hudless) {
			if (texture.is_valid()) {
				rd->free_rid(texture);
			}
			RenderingDevice::TextureFormat format;
			format.format = RenderingDevice::DATA_FORMAT_R8G8B8A8_UNORM;
			format.width = p_size.x;
			format.height = p_size.y;
			format.usage_bits = RenderingDevice::TEXTURE_USAGE_SAMPLING_BIT | RenderingDevice::TEXTURE_USAGE_STORAGE_BIT | RenderingDevice::TEXTURE_USAGE_CAN_COPY_TO_BIT;
			texture = rd->texture_create(format, RenderingDevice::TextureView());
			if (texture.is_null()) {
				return false;
			}
			rd->set_resource_name(texture, "Frame generation scene without HUD");
		}
		hudless_size = p_size;
		return true;
	}

	void free_hudless() {
		for (RID &texture : hudless) {
			if (texture.is_valid() && RenderingDevice::get_singleton()) {
				RenderingDevice::get_singleton()->free_rid(texture);
			}
			texture = RID();
		}
		hudless_size = Size2i();
	}

	bool can_generate() const {
		return owns_swap_chain && swap_chain && fg_wanted;
	}

	/* GPU work. */

	static sl::ResourceTag sl_tag(sl::Resource *p_resource, sl::BufferType p_type, sl::ResourceLifecycle p_life, const sl::Extent *p_extent) {
		return sl::ResourceTag(p_resource, p_type, p_life, p_extent);
	}

	static sl::Resource sl_resource(void *p_native, uint32_t p_state, const Size2i &p_size, DXGI_FORMAT p_format) {
		sl::Resource res(sl::ResourceType::eTex2d, p_native, p_state);
		res.width = p_size.x;
		res.height = p_size.y;
		res.nativeFormat = p_format;
		res.mipLevels = 1;
		res.arrayLayers = 1;
		return res;
	}

	void execute(RenderingDeviceDriver *p_driver, RenderingDeviceDriver::CommandBufferID p_cmd, const Job &p_job) {
		const FrameInputs &in = p_job.inputs;
		const RenderingDeviceDriver::TextureID reads[] = { p_job.color, p_job.depth, p_job.velocity };
		ID3D12GraphicsCommandList *list = (ID3D12GraphicsCommandList *)bridge.begin(p_driver, p_cmd, reads, 3, &p_job.output, 1);
		ID3D12Resource *color = (ID3D12Resource *)bridge.resource(p_job.color);
		ID3D12Resource *depth = (ID3D12Resource *)bridge.resource(p_job.depth);
		ID3D12Resource *velocity = (ID3D12Resource *)bridge.resource(p_job.velocity);
		ID3D12Resource *output = (ID3D12Resource *)bridge.resource(p_job.output);
		int result = 0;

		const FfxApiResource ffx_depth = Fsr::resource(depth, FFX_API_RESOURCE_STATE_COMPUTE_READ, FFX_API_SURFACE_FORMAT_R32_FLOAT, in.render_size, FFX_API_RESOURCE_USAGE_DEPTHTARGET);
		const FfxApiResource ffx_velocity = Fsr::resource(velocity, FFX_API_RESOURCE_STATE_COMPUTE_READ, FFX_API_SURFACE_FORMAT_R16G16_FLOAT, in.render_size, FFX_API_RESOURCE_USAGE_READ_ONLY);

		if (p_job.token) {
			sl::Resource r_color = sl_resource(color, D3D12_RESOURCE_STATE_NON_PIXEL_SHADER_RESOURCE, in.render_size, DXGI_FORMAT_R16G16B16A16_FLOAT);
			sl::Resource r_depth = sl_resource(depth, D3D12_RESOURCE_STATE_NON_PIXEL_SHADER_RESOURCE, in.render_size, DXGI_FORMAT_R32_FLOAT_X8X24_TYPELESS);
			sl::Resource r_velocity = sl_resource(velocity, D3D12_RESOURCE_STATE_NON_PIXEL_SHADER_RESOURCE, in.render_size, DXGI_FORMAT_R16G16_FLOAT);
			sl::Resource r_output = sl_resource(output, D3D12_RESOURCE_STATE_UNORDERED_ACCESS, in.output_size, DXGI_FORMAT_R16G16B16A16_FLOAT);
			const sl::Extent low = { 0, 0, (uint32_t)in.render_size.x, (uint32_t)in.render_size.y };
			const sl::Extent high = { 0, 0, (uint32_t)in.output_size.x, (uint32_t)in.output_size.y };
			const sl::ResourceTag tags[] = {
				sl_tag(&r_depth, sl::kBufferTypeDepth, sl::eOnlyValidNow, &low),
				sl_tag(&r_velocity, sl::kBufferTypeMotionVectors, sl::eOnlyValidNow, &low),
				sl_tag(&r_color, sl::kBufferTypeScalingInputColor, sl::eOnlyValidNow, &low),
				sl_tag(&r_output, sl::kBufferTypeScalingOutputColor, sl::eOnlyValidNow, &high),
			};
			const sl::ViewportHandle viewport(0);
			if (p_job.upscaler == PROVIDER_DLSS) {
				const sl::ResourceTag inputs[] = {
					sl_tag(&r_depth, sl::kBufferTypeDepth, p_job.generate ? sl::eOnlyValidNow : sl::eValidUntilEvaluate, &low),
					sl_tag(&r_velocity, sl::kBufferTypeMotionVectors, p_job.generate ? sl::eOnlyValidNow : sl::eValidUntilEvaluate, &low),
					sl_tag(&r_color, sl::kBufferTypeScalingInputColor, sl::eValidUntilEvaluate, &low),
					sl_tag(&r_output, sl::kBufferTypeScalingOutputColor, sl::eValidUntilEvaluate, &high),
				};
				result = (int)sl.slSetTagForFrame(*p_job.token, viewport, inputs, 4, list);
				if (result == 0) {
					const sl::BaseStructure *evaluate[] = { &viewport };
					result = (int)sl.slEvaluateFeature(sl::kFeatureDLSS, *p_job.token, evaluate, 1, list);
				}
			} else if (p_job.generate) {
				sl.slSetTagForFrame(*p_job.token, viewport, tags, 2, list);
			}
		}

		if (p_job.upscaler == PROVIDER_FSR) {
			ffxDispatchDescUpscale dispatch = {};
			dispatch.header.type = FFX_API_DISPATCH_DESC_TYPE_UPSCALE;
			dispatch.commandList = list;
			dispatch.color = Fsr::resource(color, FFX_API_RESOURCE_STATE_COMPUTE_READ, FFX_API_SURFACE_FORMAT_R16G16B16A16_FLOAT, in.render_size, FFX_API_RESOURCE_USAGE_READ_ONLY);
			dispatch.depth = ffx_depth;
			dispatch.motionVectors = ffx_velocity;
			dispatch.output = Fsr::resource(output, FFX_API_RESOURCE_STATE_UNORDERED_ACCESS, FFX_API_SURFACE_FORMAT_R16G16B16A16_FLOAT, in.output_size, FFX_API_RESOURCE_USAGE_UAV);
			dispatch.jitterOffset = { in.jitter.x, in.jitter.y };
			dispatch.motionVectorScale = { (float)in.render_size.x, (float)in.render_size.y };
			dispatch.renderSize = { (uint32_t)in.render_size.x, (uint32_t)in.render_size.y };
			dispatch.upscaleSize = { (uint32_t)in.output_size.x, (uint32_t)in.output_size.y };
			dispatch.enableSharpening = in.sharpness > 0.001f;
			dispatch.sharpness = in.sharpness;
			dispatch.frameTimeDelta = in.delta * 1000.0f;
			dispatch.preExposure = 1.0f;
			dispatch.reset = p_job.reset;
			dispatch.cameraNear = in.z_far; // Inverted depth: the planes are swapped.
			dispatch.cameraFar = in.z_near;
			dispatch.cameraFovAngleVertical = in.fovy;
			dispatch.viewSpaceToMetersFactor = 1.0f;
			result = (int)fsr.ffxDispatch(&fsr.upscaler, &dispatch.header);
		} else if (p_job.upscaler == PROVIDER_XESS) {
			xess.xessSetVelocityScale(xess.context, in.render_size.x, in.render_size.y);
			xess_d3d12_execute_params_t params = {};
			params.pColorTexture = color;
			params.pVelocityTexture = velocity;
			params.pDepthTexture = depth;
			params.pOutputTexture = output;
			params.jitterOffsetX = in.jitter.x;
			params.jitterOffsetY = in.jitter.y;
			params.exposureScale = 1.0f;
			params.resetHistory = p_job.reset ? 1 : 0;
			params.inputWidth = in.render_size.x;
			params.inputHeight = in.render_size.y;
			result = MIN(0, (int)xess.xessD3D12Execute(xess.context, list, &params));
		}

		if (p_job.generate && fg_provider == PROVIDER_FSR && fsr.generator) {
			ffxDispatchDescFrameGenerationPrepareV2 prepare = {};
			prepare.header.type = FFX_API_DISPATCH_DESC_TYPE_FRAMEGENERATION_PREPARE_V2;
			prepare.frameID = p_job.frame;
			prepare.commandList = list;
			prepare.renderSize = { (uint32_t)in.render_size.x, (uint32_t)in.render_size.y };
			prepare.jitterOffset = { in.jitter.x, in.jitter.y };
			prepare.motionVectorScale = { (float)in.render_size.x, (float)in.render_size.y };
			prepare.frameTimeDelta = in.delta * 1000.0f;
			prepare.reset = p_job.reset;
			prepare.cameraNear = in.z_far;
			prepare.cameraFar = in.z_near;
			prepare.cameraFovAngleVertical = in.fovy;
			prepare.viewSpaceToMetersFactor = 1.0f;
			prepare.depth = ffx_depth;
			prepare.motionVectors = ffx_velocity;
			ffx_vector(in.camera.origin, prepare.cameraPosition);
			ffx_vector(in.camera.basis.get_column(1).normalized(), prepare.cameraUp);
			ffx_vector(in.camera.basis.get_column(0).normalized(), prepare.cameraRight);
			ffx_vector(-in.camera.basis.get_column(2).normalized(), prepare.cameraForward);
			const ffxReturnCode_t code = fsr.ffxDispatch(&fsr.generator, &prepare.header);
			if (code != FFX_API_RETURN_OK) {
				last_error = vformat("FSR frame generation inputs failed (%d).", (int)code);
			}
		} else if (p_job.generate && fg_provider == PROVIDER_XESS && xess.swap_chain) {
			xefg_swapchain_d3d12_resource_data_t data = {};
			data.type = XEFG_SWAPCHAIN_RES_MOTION_VECTOR;
			data.validity = XEFG_SWAPCHAIN_RV_ONLY_NOW;
			data.resourceSize = { (uint32_t)in.render_size.x, (uint32_t)in.render_size.y };
			data.pResource = velocity;
			data.incomingState = D3D12_RESOURCE_STATE_NON_PIXEL_SHADER_RESOURCE;
			xess.xefgSwapChainD3D12TagFrameResource(xess.swap_chain, list, p_job.frame, &data);
			data.type = XEFG_SWAPCHAIN_RES_DEPTH;
			data.pResource = depth;
			xess.xefgSwapChainD3D12TagFrameResource(xess.swap_chain, list, p_job.frame, &data);
		}

		bridge.end(p_driver, p_cmd);

		if (result != 0) {
			failures++;
			last_error = vformat("%s failed (%d).", PROVIDER_NAMES[p_job.upscaler], result);
			if (failures == 1) {
				LOG(last_error);
			}
			if (failures > 30) {
				LOG("Too many failures, back to the built-in FSR 2.");
				upscaler = PROVIDER_NONE;
			}
		} else {
			failures = 0;
		}
	}

	void execute_hudless(RenderingDeviceDriver *p_driver, RenderingDeviceDriver::CommandBufferID p_cmd, const Job &p_job) {
		ID3D12GraphicsCommandList *list = (ID3D12GraphicsCommandList *)bridge.begin(p_driver, p_cmd, &p_job.hudless, 1, nullptr, 0);
		ID3D12Resource *texture = (ID3D12Resource *)bridge.resource(p_job.hudless);
		const Size2i size = p_job.inputs.output_size;
		if (fg_provider == PROVIDER_DLSS && p_job.token) {
			sl::Resource res = sl_resource(texture, D3D12_RESOURCE_STATE_NON_PIXEL_SHADER_RESOURCE, size, DXGI_FORMAT_R8G8B8A8_UNORM);
			const sl::Extent extent = { 0, 0, (uint32_t)size.x, (uint32_t)size.y };
			const sl::ResourceTag tag = sl_tag(&res, sl::kBufferTypeHUDLessColor, sl::eValidUntilPresent, &extent);
			sl.slSetTagForFrame(*p_job.token, sl::ViewportHandle(0), &tag, 1, list);
		} else if (fg_provider == PROVIDER_XESS && xess.swap_chain) {
			xefg_swapchain_d3d12_resource_data_t data = {};
			data.type = XEFG_SWAPCHAIN_RES_HUDLESS_COLOR;
			data.validity = XEFG_SWAPCHAIN_RV_UNTIL_NEXT_PRESENT;
			data.resourceSize = { (uint32_t)size.x, (uint32_t)size.y };
			data.pResource = texture;
			data.incomingState = D3D12_RESOURCE_STATE_NON_PIXEL_SHADER_RESOURCE;
			xess.xefgSwapChainD3D12TagFrameResource(xess.swap_chain, list, p_job.frame, &data);
		}
		bridge.end(p_driver, p_cmd);
	}

public:
	/* Renderer hooks. */

	bool is_upscaler_active() const override {
		return device_ready && (upscaler != PROVIDER_NONE || can_generate());
	}

	bool upscale(const FrameInputs &p_inputs) override {
		RenderingDevice *rd = RenderingDevice::get_singleton();
		Provider use = upscaler;
		if ((use == PROVIDER_FSR && !prepare_fsr(p_inputs)) || (use == PROVIDER_XESS && !prepare_xess(p_inputs)) || (use == PROVIDER_DLSS && !prepare_dlss(p_inputs))) {
			upscaler = PROVIDER_NONE;
			use = PROVIDER_NONE;
		}
		bool generate = can_generate() && prepare_hudless(p_inputs.output_size);
		if (generate && fg_provider == PROVIDER_FSR) {
			generate = prepare_fsr_generator(p_inputs);
		}
		const bool reset = reset_frames > 0;
		if (sl.ready && sl.token && (use == PROVIDER_DLSS || (generate && fg_provider == PROVIDER_DLSS))) {
			set_sl_constants(p_inputs, reset);
		}
		if (generate && fg_provider == PROVIDER_FSR) {
			configure_fsr_generator(true, bridge.resource(rd->vendor_get_texture_id(hudless[frame & 1])));
			generate = fg_enabled;
		}
		if (generate && fg_provider == PROVIDER_XESS) {
			xefg_swapchain_frame_constant_data_t constants = {};
			Projection correction;
			correction.set_depth_correction(false, true, true);
			store_matrix(Projection(p_inputs.camera.affine_inverse()), constants.viewMatrix);
			store_matrix(correction * p_inputs.projection, constants.projectionMatrix);
			constants.jitterOffsetX = p_inputs.jitter.x;
			constants.jitterOffsetY = p_inputs.jitter.y;
			constants.motionVectorScaleX = p_inputs.render_size.x;
			constants.motionVectorScaleY = p_inputs.render_size.y;
			constants.resetHistory = reset ? 1 : 0;
			constants.frameRenderTime = p_inputs.delta * 1000.0f;
			xess.xefgSwapChainTagFrameConstants(xess.swap_chain, frame, &constants);
		}
		fg_inputs = generate;
		if (reset_frames > 0) {
			reset_frames--;
		}
		if (use == PROVIDER_NONE && !generate) {
			return false;
		}

		Job *job = memnew(Job);
		job->owner = this;
		job->inputs = p_inputs;
		job->color = rd->vendor_get_texture_id(p_inputs.color);
		job->depth = rd->vendor_get_texture_id(p_inputs.depth);
		job->velocity = rd->vendor_get_texture_id(p_inputs.velocity);
		job->output = rd->vendor_get_texture_id(p_inputs.output);
		job->frame = frame;
		job->generate = generate;
		job->reset = reset;
		job->upscaler = use;
		job->token = sl.ready && (use == PROVIDER_DLSS || fg_provider == PROVIDER_DLSS) ? sl.token : nullptr;
		RenderingDevice::CallbackResource resources[4];
		const RID rids[] = { p_inputs.color, p_inputs.depth, p_inputs.velocity, p_inputs.output };
		for (int i = 0; i < 4; i++) {
			resources[i].rid = rids[i];
			resources[i].type = RenderingDevice::CALLBACK_RESOURCE_TYPE_TEXTURE;
			resources[i].usage = i < 3 ? RenderingDevice::CALLBACK_RESOURCE_USAGE_TEXTURE_SAMPLE : RenderingDevice::CALLBACK_RESOURCE_USAGE_STORAGE_IMAGE_READ_WRITE;
		}
		if (rd->driver_callback_add(run_job, job, VectorView<RenderingDevice::CallbackResource>(resources, 4)) != OK) {
			memdelete(job);
			fg_inputs = false;
			return false;
		}
		return use != PROVIDER_NONE;
	}

	void scene_finished(RID p_viewport_texture, const Size2i &p_size) override {
		if (!fg_inputs || p_size != hudless_size) {
			fg_inputs = false;
			return;
		}
		RenderingDevice *rd = RenderingDevice::get_singleton();
		const RID source = RSG_viewport_texture(p_viewport_texture);
		const RID target = hudless[frame & 1];
		if (source.is_null() || rd->texture_get_format(source).format != RenderingDevice::DATA_FORMAT_R8G8B8A8_UNORM || rd->texture_copy(source, target, Vector3(), Vector3(), Vector3(p_size.x, p_size.y, 1), 0, 0, 0, 0) != OK) {
			fg_inputs = false;
			return;
		}
		Job *job = memnew(Job);
		job->owner = this;
		job->inputs.output_size = p_size;
		job->hudless = rd->vendor_get_texture_id(target);
		job->frame = frame;
		job->token = sl.token;
		RenderingDevice::CallbackResource resource;
		resource.rid = target;
		resource.type = RenderingDevice::CALLBACK_RESOURCE_TYPE_TEXTURE;
		resource.usage = RenderingDevice::CALLBACK_RESOURCE_USAGE_TEXTURE_SAMPLE;
		if (rd->driver_callback_add(run_hudless, job, resource) != OK) {
			memdelete(job);
			fg_inputs = false;
		}
	}

	static RID RSG_viewport_texture(RID p_texture);

	void frame_begin() override {
		if (!device_ready) {
			return;
		}
		frame++;
		fg_inputs = false;
		collect_garbage(false);
		const int max_fps = OS::get_singleton() ? Engine::get_singleton()->get_max_fps() : 0;
		const uint32_t interval = max_fps > 0 ? 1000000 / max_fps : 0;
		if (sl.ready) {
			sl.token = nullptr;
			const uint32_t index = frame;
			sl.slGetNewFrameToken(sl.token, &index);
			// Frame generation needs Reflex.
			const int mode = MAX(low_latency, fg_provider == PROVIDER_DLSS && fg_wanted ? 1 : 0);
			if (sl.reflex && (mode != applied_low_latency || interval != applied_interval)) {
				sl::ReflexOptions options;
				options.mode = mode == 2 ? sl::ReflexMode::eLowLatencyWithBoost : (mode == 1 ? sl::ReflexMode::eLowLatency : sl::ReflexMode::eOff);
				options.frameLimitUs = mode > 0 ? interval : 0;
				sl.slReflexSetOptions(options);
				applied_low_latency = mode;
				applied_interval = interval;
			}
			if (sl.reflex && sl.token) {
				sl.slReflexSleep(*sl.token);
			}
			sl.marker(sl::PCLMarker::eSimulationStart);
		}
		if (xess.latency) {
			if (applied_interval != interval) {
				xess.set_latency(true, 0);
				applied_interval = interval;
			}
			xess.xellSleep(xess.latency, frame);
			xess.xellAddMarkerData(xess.latency, frame, XELL_SIMULATION_START);
		}
	}

	void simulation_end() override {
		sl.marker(sl::PCLMarker::eSimulationEnd);
		sl.marker(sl::PCLMarker::eRenderSubmitStart);
		if (xess.latency) {
			xess.xellAddMarkerData(xess.latency, frame, XELL_SIMULATION_END);
			xess.xellAddMarkerData(xess.latency, frame, XELL_RENDERSUBMIT_START);
		}
	}

	/* D3D12 hooks. */

	void d3d12_adapter_selected(void *p_adapter) override {
		if (device_ready || !p_adapter) {
			return;
		}
		((IDXGIAdapter1 *)p_adapter)->GetDesc1(&adapter);
		fg_provider = provider_from_name(GLOBAL_GET("vendor_upscaling/frame_generation"));
		if (adapter.VendorId == 0x10DE) {
			sl.load(fg_provider == PROVIDER_DLSS);
		} else if (fg_provider == PROVIDER_DLSS) {
			fg_provider = PROVIDER_NONE;
		}
	}

	void d3d12_device_created(void *p_device) override {
		if (device_ready) {
			return; // Local rendering devices do not use the upscalers.
		}
		device = (ID3D12Device *)p_device;
		sl.set_device(device.Get(), adapter.AdapterLuid, fg_provider == PROVIDER_DLSS);
		fsr_ready = fsr.load();
		LOG(vformat("FSR: %s.", fsr_ready ? "available" : "not available"));
		xess.load(device.Get());
		if (fg_provider == PROVIDER_XESS) {
			xess.load_frame_generation(device.Get());
		}
		owns_swap_chain = (fg_provider == PROVIDER_DLSS && sl.frame_generation) || (fg_provider == PROVIDER_FSR && fsr_ready) || (fg_provider == PROVIDER_XESS && xess.frame_generation);
		if (!owns_swap_chain) {
			fg_provider = PROVIDER_NONE;
		}
		device_ready = true;
	}

	void d3d12_device_destroying() override {
		if (!device_ready) {
			return;
		}
		device_ready = false;
		collect_garbage(true);
		if (fsr.upscaler) {
			fsr.ffxDestroyContext(&fsr.upscaler, nullptr);
			fsr.upscaler = nullptr;
		}
		if (xess.context) {
			xess.xessDestroyContext(xess.context);
			xess.context = nullptr;
		}
		if (xess.swap_chain) {
			xess.xefgSwapChainDestroy(xess.swap_chain);
			xess.swap_chain = nullptr;
		}
		if (xess.latency) {
			xess.xellDestroyContext(xess.latency);
			xess.latency = nullptr;
		}
		sl_factory.Reset();
		sl.proxy_device.Reset();
		if (sl.module) {
			sl.slShutdown();
			sl.module = nullptr;
			sl.ready = false;
		}
		device.Reset();
	}

	void *d3d12_create_queue(const void *p_desc) override {
		if (!sl.proxy_device) {
			return nullptr;
		}
		ID3D12CommandQueue *queue = nullptr;
		if (FAILED(sl.proxy_device->CreateCommandQueue((const D3D12_COMMAND_QUEUE_DESC *)p_desc, IID_COMMAND_QUEUE, (void **)&queue))) {
			return nullptr;
		}
		return queue;
	}

	bool d3d12_owns_swap_chain() const override {
		return owns_swap_chain;
	}

	void *d3d12_create_swap_chain(void *p_factory, void *p_queue, void *p_hwnd, const void *p_desc) override {
		if (swap_chain) {
			return nullptr; // Only the main window uses frame generation.
		}
		IDXGIFactory2 *factory = (IDXGIFactory2 *)p_factory;
		ID3D12CommandQueue *queue = (ID3D12CommandQueue *)p_queue;
		DXGI_SWAP_CHAIN_DESC1 desc = *(const DXGI_SWAP_CHAIN_DESC1 *)p_desc;
		ComPtr<IDXGISwapChain4> created;
		if (fg_provider == PROVIDER_DLSS) {
			if (!sl_factory) {
				IDXGIFactory2 *proxy = factory;
				factory->AddRef();
				if (sl.slUpgradeInterface((void **)&proxy) != sl::Result::eOk) {
					factory->Release();
					fail("Streamline could not wrap the DXGI factory.");
					return nullptr;
				}
				sl_factory.Attach(proxy);
			}
			ComPtr<IDXGISwapChain1> chain;
			if (FAILED(sl_factory->CreateSwapChainForHwnd(queue, (HWND)p_hwnd, &desc, nullptr, nullptr, chain.GetAddressOf()))) {
				fail("DLSS Frame Generation swap chain failed.");
				return nullptr;
			}
			chain.As(&created);
		} else if (fg_provider == PROVIDER_FSR) {
			ffxCreateBackendDX12Desc backend = {};
			backend.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_BACKEND_DX12;
			backend.device = device.Get();
			ffxCreateContextDescFrameGenerationSwapChainVersionDX12 version = {};
			version.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_FRAMEGENERATIONSWAPCHAIN_VERSION_DX12;
			version.header.pNext = &backend.header;
			version.version = FFX_FRAMEGENERATION_SWAPCHAIN_DX12_VERSION;
			ffxCreateContextDescFrameGenerationSwapChainForHwndDX12 create = {};
			create.header.type = FFX_API_CREATE_CONTEXT_DESC_TYPE_FRAMEGENERATIONSWAPCHAIN_FOR_HWND_DX12;
			create.header.pNext = &version.header;
			create.swapchain = created.GetAddressOf();
			create.hwnd = (HWND)p_hwnd;
			create.desc = &desc;
			create.dxgiFactory = factory;
			create.gameQueue = queue;
			const ffxReturnCode_t result = fsr.ffxCreateContext(&fsr.swap_chain, &create.header, nullptr);
			if (result != FFX_API_RETURN_OK) {
				fsr.swap_chain = nullptr;
				fail(vformat("FSR frame generation swap chain failed (%d).", (int)result));
				return nullptr;
			}
		} else if (fg_provider == PROVIDER_XESS) {
			if (!xess.swap_chain && !xess.create_context(device.Get())) {
				return nullptr;
			}
			xefg_swapchain_d3d12_init_params_t params = {};
			params.initFlags = XEFG_SWAPCHAIN_INIT_FLAG_INVERTED_DEPTH;
			params.maxInterpolatedFrames = XEFG_SWAPCHAIN_USE_MAX_SUPPORTED_INTERPOLATED_FRAMES;
			params.uiMode = XEFG_SWAPCHAIN_UI_MODE_AUTO;
			const xefg_swapchain_result_t result = xess.xefgSwapChainD3D12InitFromSwapChainDesc(xess.swap_chain, (HWND)p_hwnd, &desc, nullptr, queue, factory, &params);
			if (result < 0 || xess.xefgSwapChainD3D12GetSwapChainPtr(xess.swap_chain, IID_PPV_ARGS(created.GetAddressOf())) < 0) {
				fail(vformat("XeSS frame generation swap chain failed (%d).", (int)result));
				return nullptr;
			}
			xefg_swapchain_properties_t properties = {};
			if (xess.xefgSwapChainGetProperties(xess.swap_chain, &properties) >= 0) {
				fg_max_multiplier = CLAMP((int)properties.maxSupportedInterpolations, 1, 7) + 1;
			}
		}
		if (!created) {
			return nullptr;
		}
		swap_chain = created.Get();
		fg_enabled = false;
		fg_applied_multiplier = 0;
		reset_frames = 2;
		LOG(vformat("Swap chain with %s frame generation: ready.", PROVIDER_NAMES[fg_provider]));
		ComPtr<IDXGISwapChain1> chain;
		created.As(&chain);
		return chain.Detach();
	}

	void d3d12_swap_chain_resizing(void *p_swap_chain) override {
		if (!swap_chain) {
			return;
		}
		reset_frames = 2;
		if (fg_provider == PROVIDER_FSR) {
			destroy_fsr_generator();
		} else {
			apply_frame_generation(false);
		}
	}

	void d3d12_swap_chain_released() override {
		if (!swap_chain) {
			return;
		}
		swap_chain = nullptr;
		collect_garbage(true);
		if (fsr.swap_chain) {
			fsr.ffxDestroyContext(&fsr.swap_chain, nullptr);
			fsr.swap_chain = nullptr;
		}
		if (xess.swap_chain) {
			const xefg_swapchain_result_t result = xess.xefgSwapChainDestroy(xess.swap_chain);
			if (result < 0) {
				LOG(vformat("XeSS frame generation swap chain was not released (%d).", (int)result));
			}
			xess.swap_chain = nullptr;
		}
	}

	// DLSS and XeSS keep their inputs per frame, so only the switch is set here.
	void apply_frame_generation(bool p_enabled) {
		const int multiplier = CLAMP(fg_multiplier, 2, fg_max_multiplier);
		if (p_enabled == fg_enabled && (!p_enabled || multiplier == fg_applied_multiplier)) {
			return;
		}
		if (fg_provider == PROVIDER_DLSS) {
			sl::DLSSGOptions options;
			options.mode = p_enabled ? sl::DLSSGMode::eOn : sl::DLSSGMode::eOff;
			options.numFramesToGenerate = multiplier - 1;
			options.flags = sl::DLSSGFlags::eRetainResourcesWhenOff;
			const sl::Result result = sl.slDLSSGSetOptions(sl::ViewportHandle(0), options);
			if (result != sl::Result::eOk) {
				fail(vformat("DLSS Frame Generation options failed (%d).", (int)result));
				return;
			}
		} else if (fg_provider == PROVIDER_XESS && xess.swap_chain) {
			if (p_enabled) {
				xess.xefgSwapChainSetNumInterpolatedFrames(xess.swap_chain, multiplier - 1);
			}
			const xefg_swapchain_result_t result = xess.xefgSwapChainSetEnabled(xess.swap_chain, p_enabled ? 1 : 0);
			if (result < 0) {
				fail(vformat("XeSS Frame Generation switch failed (%d).", (int)result));
				fg_wanted = false;
				return;
			}
		}
		fg_enabled = p_enabled;
		fg_applied_multiplier = multiplier;
	}

	void present_begin() override {
		if (!device_ready) {
			return;
		}
		if (owns_swap_chain && swap_chain) {
			if (fg_provider == PROVIDER_FSR) {
				if (fg_enabled && !fg_inputs && fsr.generator) {
					configure_fsr_generator(false, nullptr);
				}
			} else {
				apply_frame_generation(fg_inputs);
			}
		}
		sl.marker(sl::PCLMarker::eRenderSubmitEnd);
		sl.marker(sl::PCLMarker::ePresentStart);
		if (xess.latency) {
			xess.xellAddMarkerData(xess.latency, frame, XELL_RENDERSUBMIT_END);
			xess.xellAddMarkerData(xess.latency, frame, XELL_PRESENT_START);
		}
		if (xess.swap_chain && swap_chain) {
			xess.xefgSwapChainSetPresentId(xess.swap_chain, frame);
		}
	}

	void present_end() override {
		if (!device_ready) {
			return;
		}
		sl.marker(sl::PCLMarker::ePresentEnd);
		if (xess.latency) {
			xess.xellAddMarkerData(xess.latency, frame, XELL_PRESENT_END);
		}
		presented = fg_enabled ? (fg_provider == PROVIDER_FSR ? 2 : MAX(2, fg_applied_multiplier)) : 1;
		if (fg_enabled && fg_provider == PROVIDER_DLSS) {
			sl::DLSSGState state;
			if (sl.slDLSSGGetState(sl::ViewportHandle(0), state, nullptr) == sl::Result::eOk) {
				presented = MAX(1, (int)state.numFramesActuallyPresented);
				fg_max_multiplier = MAX(1, (int)state.numFramesToGenerateMax) + 1;
				if (state.status != sl::DLSSGStatus::eOk) {
					last_error = vformat("DLSS Frame Generation status %d.", (int)state.status);
				}
			}
		}
	}

	/* Script API. */

	Dictionary get_info() const override {
		Dictionary info;
		info["available"] = device_ready;
		info["adapter"] = String::utf16((const char16_t *)adapter.Description);
		info["vendor"] = (int64_t)adapter.VendorId;
		info["dlss"] = sl.super_resolution;
		info["reflex"] = sl.reflex;
		info["fsr"] = fsr_ready;
		info["fsr_version"] = fsr.version;
		info["xess"] = xess.context != nullptr;
		info["xess_version"] = xess.version;
		info["upscaler"] = String(PROVIDER_NAMES[upscaler]);
		info["frame_generation"] = String(PROVIDER_NAMES[fg_provider]);
		info["frame_generation_active"] = fg_enabled;
		info["max_multiplier"] = fg_max_multiplier;
		info["presented"] = presented;
		info["error"] = last_error;
		return info;
	}

	bool set_upscaler(const String &p_name) override {
		const Provider wanted = provider_from_name(p_name);
		const bool ok = wanted == PROVIDER_NONE || (wanted == PROVIDER_DLSS && sl.super_resolution) || (wanted == PROVIDER_FSR && fsr_ready) || (wanted == PROVIDER_XESS && xess.context);
		const Provider next = ok ? wanted : PROVIDER_NONE;
		if (next != upscaler) {
			upscaler = next;
			failures = 0;
			reset_frames = 2;
		}
		return ok;
	}

	String get_upscaler() const override { return PROVIDER_NAMES[upscaler]; }

	void set_frame_generation(bool p_enabled, int p_multiplier) override {
		fg_wanted = p_enabled;
		fg_multiplier = p_multiplier;
	}

	void set_low_latency(int p_mode) override { low_latency = CLAMP(p_mode, 0, 2); }
	void reset_history() override { reset_frames = 2; }

	WindowsUpscaling() {
		VendorUpscalingHooks::singleton = this;
	}
	~WindowsUpscaling() {
		VendorUpscalingHooks::singleton = nullptr;
	}
};

} // namespace

#include "servers/rendering/renderer_rd/storage_rd/texture_storage.h"

RID WindowsUpscaling::RSG_viewport_texture(RID p_texture) {
	return RendererRD::TextureStorage::get_singleton()->texture_get_rd_texture(p_texture, false);
}

Upscaling *create_windows_upscaling() {
	GLOBAL_DEF_RST("vendor_upscaling/frame_generation", "");
	GLOBAL_DEF_RST("vendor_upscaling/nvidia_application_id", 0);
	GLOBAL_DEF_RST("vendor_upscaling/nvidia_project_id", "4b8c1f0e-6a57-4d0b-9c3e-2f7d51a8e6c4");
	return memnew(WindowsUpscaling);
}
