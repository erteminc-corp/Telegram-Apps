shader_type spatial;
render_mode depth_draw_never, blend_mix, cull_back;
// Worn road markings.
#include "common.gdshaderinc"
varying vec3 wp;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.)).xyz; }
void fragment() {
	ALBEDO = COLOR.rgb * mix(1., .7, g_wet);
	ALPHA = .8 * smoothstep(.35, .62, texture(noise_tex, wp.xz * .31).b * .6 + texture(noise_tex, wp.xz * 1.7).a * .4) * (1. - .85 * puddle_mask(wp.xz));
	ROUGHNESS = mix(.6, .3, g_wet);
}
