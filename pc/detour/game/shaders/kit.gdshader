shader_type spatial;
// Repair box: dull green paint, only the spanner glows a little.
#include "common.gdshaderinc"
varying vec3 op;
void vertex() { op = VERTEX; }
void fragment() {
	vec4 n = texture(noise_tex, op.xy * 2.3 + op.z * 1.7); float mark = step(.25, COLOR.r) * step(COLOR.r * 1.5, COLOR.g);
	ALBEDO = COLOR.rgb * (.7 + .5 * n.r) * mix(1., .55, smoothstep(.55, .7, n.g) * (1. - mark));
	EMISSION = vec3(.05, .30, .11) * (mark * (1.5 + .5 * sin(TIME * 2.2)) + .09);
	ROUGHNESS = mix(.6, .3, g_wet * .6);
}
