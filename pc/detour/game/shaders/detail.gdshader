shader_type spatial;
// Trims, pipes, doors, bars. Alpha 0 in the vertex colour marks bare metal that rusts.
#include "common.gdshaderinc"
varying vec3 wp;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.)).xyz; }
void fragment() {
	vec2 q = vec2(wp.x + wp.z, wp.y * .6 + wp.z * .3);
	vec4 n = texture(noise_tex, q * .8), f = texture(noise_tex, q * 3.7);
	float metal = step(COLOR.a, .5), rust = metal * smoothstep(.55, .74, n.r) * .9;
	vec3 c = COLOR.rgb * mix(.66 + .62 * n.b, .55, metal) * (.86 + .28 * f.g);
	ALBEDO = mix(c, vec3(.17, .07, .03) * (.6 + .8 * f.r), rust) * mix(1., .72, g_wet);
	METALLIC = metal * (1. - rust) * .7;
	ROUGHNESS = mix(mix(.72, .42, metal) + rust * .4, .28, g_wet * .55 * (1. - rust));
}
