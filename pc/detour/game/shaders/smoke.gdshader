shader_type spatial;
render_mode blend_premul_alpha, depth_draw_never, cull_disabled, ambient_light_disabled, shadows_disabled, fog_disabled;
// The engine would add its fog over the whole square, even where nothing is drawn, so particles fade with distance instead.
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
	float d = textureLod(depth_tex, SCREEN_UV, 0.).r; vec4 e = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2. - 1., d, 1.); float gap = VERTEX.z - e.z / e.w, haze = exp(VERTEX.z * .016);
	if (k.z > 3.5) {
		bool flame = k.z < 4.5; float t = TIME; vec2 w = flame ? v * .5 : v * .22;
		float n = texture(noise_tex, w + vec2(k.w, k.w - t * .5)).r * .5 + texture(noise_tex, w * 2.6 + vec2(k.w * 3., -t * .9)).g * .35 + texture(noise_tex, w * 5. + vec2(k.w * 7., -t * 1.3)).b * .15;
		float a = k.y * smoothstep(flame ? .75 : 1., .1, r + (.5 - n) * (flame ? 2.4 : 1.3)) * clamp(gap * 1.6, 0., 1.);
		a *= smoothstep(1., .65, r) * haze; if (flame) { ALBEDO = vec3(0.); EMISSION = mix(vec3(1.3, .20, .02), vec3(3.4, 1.35, .28), a * a) * a; ALPHA = a * .45; PREMUL_ALPHA_FACTOR = 1.; }
		else { ALBEDO = vec3(.7, .10, .07); EMISSION = vec3(.55, .05, .03) * (.4 + .6 * a) * a; ALPHA = a; PREMUL_ALPHA_FACTOR = a; }
	} else if (k.z > 1.5) {
		if (k.z < 2.5) { ALBEDO = vec3(0.); EMISSION = vec3(9., 3.6, .8) * k.y * (1. - r) * haze; ALPHA = 0.; PREMUL_ALPHA_FACTOR = 1.; }
		else { float a = k.y * smoothstep(1., .5, r + .3 * texture(noise_tex, v * .2 + k.w).r); ALBEDO = vec3(.10, .004, .004); ALPHA = a; PREMUL_ALPHA_FACTOR = a; ROUGHNESS = .3; }
	} else {
		float n = texture(noise_tex, v * .16 + k.w).r * .45 + texture(noise_tex, v * .42 + k.w * 3.).g * .3 + texture(noise_tex, v * 1.1 + k.w * 5.).b * .25;
		float a = k.y * smoothstep(1., .15, r + (.5 - n) * 1.4) * smoothstep(.18, .75, n) * smoothstep(1., .55, r) * haze * clamp(gap * 1.4, 0., 1.) * smoothstep(.3, 1.8, -VERTEX.z);
		ALBEDO = mix(vec3(.66, .70, .76), vec3(.06, .06, .065), k.z); EMISSION = ALBEDO * (vec3(.030, .036, .050) + vec3(.30, .34, .45) * g_flash); ALPHA = a; PREMUL_ALPHA_FACTOR = a;
	}
}
void light() { DIFFUSE_LIGHT += min(LIGHT_COLOR * ATTENUATION, vec3(5.)) * (LIGHT_IS_DIRECTIONAL ? .12 : .20); }
