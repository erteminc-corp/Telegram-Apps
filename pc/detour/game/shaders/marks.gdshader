shader_type spatial;
render_mode depth_draw_never, blend_mix, cull_disabled;
// Blood, warnings and notices laid over walls and roads. COLOR.g = 1: blood, which stays wet and can be switched off.
#include "common.gdshaderinc"
uniform sampler2D atlas : source_color, filter_linear_mipmap_anisotropic;
global uniform float g_gore;
varying vec3 wp;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.)).xyz; }
void fragment() {
	vec4 c = texture(atlas, UV); float n = texture(noise_tex, (wp.xz + wp.y) * .23).g;
	float worn = smoothstep(.20, .52, n + .22);
	ALBEDO = c.rgb * COLOR.r * mix(1., .62, g_wet * .7);
	ALPHA = c.a * mix(worn, g_gore * mix(.75, 1., worn), COLOR.g);
	ROUGHNESS = mix(mix(.85, .4, g_wet), .12, COLOR.g); SPECULAR = .5;
}
