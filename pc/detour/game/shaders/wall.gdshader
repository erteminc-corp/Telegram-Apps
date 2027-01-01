shader_type spatial;
// Brick, plaster and concrete: soot, damp at the foot, rain running down.
#include "common.gdshaderinc"
uniform sampler2D tex_c : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D tex_n : hint_default_white, repeat_enable, filter_linear_mipmap_anisotropic;
varying vec3 wp;
void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.)).xyz;
	bool wall = abs(NORMAL.y) < .5;
	TANGENT = wall ? cross(vec3(0., 1., 0.), NORMAL) : vec3(1., 0., 0.);
	BINORMAL = wall ? vec3(0., 1., 0.) : vec3(0., 0., -1.);
}
void fragment() {
	vec4 c = texture(tex_c, UV), n = texture(tex_n, UV);
	vec2 w = vec2(wp.x + wp.z, wp.y);
	float streak = texture(noise_tex, w * vec2(.21, .012)).g;
	float big = texture(noise_tex, w * .031).r;
	float damp = smoothstep(2.4, .0, wp.y + texture(noise_tex, w * .06).r * 2. - 1.);
	vec3 col = COLOR.rgb * c.rgb * mix(.80, 1.18, big);
	col *= mix(1., .55, smoothstep(.45, .8, streak) * .75) * mix(1., .55, damp);
	col = mix(col, col * vec3(.72, .86, .60), damp * smoothstep(.5, .8, texture(noise_tex, w * .4).b) * .8);
	float wet = g_wet * mix(.35, 1., max(damp, smoothstep(.42, .7, streak)));
	ALBEDO = col * mix(1., .62, wet);
	NORMAL_MAP = vec3(n.r, 1. - n.g, 1.);
	NORMAL_MAP_DEPTH = 1.0;
	ROUGHNESS = mix(n.b, .34, wet * .75);
	SPECULAR = .4;
	AO = n.a;
	AO_LIGHT_AFFECT = .35;
}
