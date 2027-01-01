shader_type spatial;
// Wet road and pavement: puddles from world position, ripples from the rain.
#include "common.gdshaderinc"
uniform sampler2D tex_c : source_color, repeat_enable, filter_linear_mipmap_anisotropic;
uniform sampler2D tex_n : hint_default_white, repeat_enable, filter_linear_mipmap_anisotropic;
uniform float tile = 2.6;
uniform float puddles = 1.;
uniform vec3 base = vec3(.42);
uniform bool tinted = false;
varying vec3 wp;
void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.)).xyz;
	TANGENT = abs(NORMAL.y) > .5 ? vec3(1., 0., 0.) : cross(vec3(0., 1., 0.), NORMAL);
	BINORMAL = abs(NORMAL.y) > .5 ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
}
void fragment() {
	float flat_ = step(.8, abs((INV_VIEW_MATRIX * vec4(NORMAL, 0.)).y));
	vec2 p = mix(vec2(wp.x + wp.z, wp.y), wp.xz, flat_);
	vec4 g = texture(noise_tex, p * .043), g2 = texture(noise_tex, p * .0117);
	vec4 c = texture(tex_c, p / tile), n = texture(tex_n, p / tile);
	// a second scale breaks the visible repeat
	vec4 c2 = texture(tex_c, p.yx / (tile * 3.7) + .37), n2 = texture(tex_n, p.yx / (tile * 3.7) + .37);
	c = mix(c, c2, smoothstep(.35, .65, g2.g) * .45);
	float level = puddle_mask(p) * puddles * flat_;
	float pud = smoothstep(.0, .55, level - c.a * .35 * (1. - level)); // stones stick out of shallow water
	float wet = clamp(g_wet * (.55 + g.g * .7), 0., 1.);
	vec3 col = c.rgb * base * (.70 + .58 * g.b) * (tinted ? COLOR.rgb : vec3(1.));
	ALBEDO = col * mix(1., .58, wet) * mix(1., .45, pud);
	vec2 nn = (vec2(n.r, 1. - n.g) - .5) * 2.;
	nn += (vec2(1. - n2.g, n2.r) - .5) * .5;
	vec2 rip = pud > .02 ? ripples(p) * .16 : vec2(0.);
	nn = mix(nn * mix(1., .55, wet), rip, pud);
	NORMAL_MAP = vec3(nn * .5 + .5, 1.);
	NORMAL_MAP_DEPTH = 1.;
	ROUGHNESS = mix(mix(n.b, .26 + .2 * (1. - g.g), wet), .07, pud);
	SPECULAR = .5;
	AO = mix(n.a, 1., pud);
}
