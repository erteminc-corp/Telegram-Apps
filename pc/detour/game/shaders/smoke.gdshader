shader_type spatial;
render_mode blend_premul_alpha, depth_draw_never, cull_disabled, ambient_light_disabled, shadows_disabled;
// Steam, smoke, sparks and drops of blood. INSTANCE_CUSTOM = rotation, opacity, kind, seed.
#include "common.gdshaderinc"
uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
global uniform float g_flash;
varying flat vec4 k;
void vertex() {
	k = INSTANCE_CUSTOM; float c = cos(k.x), s = sin(k.x), size = length(MODEL_MATRIX[0].xyz);
	vec2 q = mat2(vec2(c, s), vec2(-s, c)) * VERTEX.xy * size;
	vec4 p = VIEW_MATRIX * vec4(MODEL_MATRIX[3].xyz, 1.); p.xy += q;
	POSITION = PROJECTION_MATRIX * p; VERTEX = p.xyz; NORMAL = vec3(0., 0., 1.);
	MODELVIEW_MATRIX = mat4(1.);
}
void fragment() {
	vec2 v = UV * 2. - 1.; float r = length(v); if (r > 1.) discard;
	float d = textureLod(depth_tex, SCREEN_UV, 0.).r; vec4 e = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2. - 1., d, 1.); float gap = VERTEX.z - e.z / e.w;
	if (k.z > 3.5) {
		float n = texture(noise_tex, v * .22 + vec2(k.w, k.w - TIME * .5)).r * .55 + texture(noise_tex, v * .6 + vec2(k.w * 3., -TIME * .9)).g * .45;
		float a = k.y * smoothstep(1., .1, r + (.5 - n) * 1.3) * clamp(gap * 1.6, 0., 1.);
		if (k.z < 4.5) { ALBEDO = vec3(0.); EMISSION = mix(vec3(2.6, .42, .05), vec3(7., 3.4, 1.0), a * a) * a; ALPHA = a * .35; PREMUL_ALPHA_FACTOR = 1.; }
		else { ALBEDO = vec3(.7, .10, .07); EMISSION = vec3(.55, .05, .03) * (.4 + .6 * a) * a; ALPHA = a; PREMUL_ALPHA_FACTOR = a; }
	} else if (k.z > 1.5) {
		if (k.z < 2.5) { ALBEDO = vec3(0.); EMISSION = vec3(9., 3.6, .8) * k.y * (1. - r); ALPHA = 0.; PREMUL_ALPHA_FACTOR = 1.; }
		else { float a = k.y * smoothstep(1., .5, r + .3 * texture(noise_tex, v * .2 + k.w).r); ALBEDO = vec3(.10, .004, .004); ALPHA = a; PREMUL_ALPHA_FACTOR = a; ROUGHNESS = .3; }
	} else {
		float n = texture(noise_tex, v * .16 + k.w).r * .6 + texture(noise_tex, v * .42 + k.w * 3.).g * .4;
		float a = k.y * smoothstep(1., .15, r + (.5 - n) * .9) * smoothstep(.18, .75, n) * clamp(gap * 1.4, 0., 1.) * smoothstep(.3, 1.8, -VERTEX.z);
		ALBEDO = mix(vec3(.66, .70, .76), vec3(.06, .06, .065), k.z); EMISSION = ALBEDO * (vec3(.030, .036, .050) + vec3(.30, .34, .45) * g_flash); ALPHA = a; PREMUL_ALPHA_FACTOR = a;
	}
}
void light() { DIFFUSE_LIGHT += min(LIGHT_COLOR * ATTENUATION, vec3(5.)) * (LIGHT_IS_DIRECTIONAL ? .12 : .20); }
