shader_type spatial;
// Small street objects. COLOR is the vertex colour times the colour of the instance.
#include "common.gdshaderinc"
uniform float rough = .5;
uniform float metal = 0.;
uniform bool two_sided = false;
varying vec3 op;
varying vec4 cc;
void vertex() { op = VERTEX; cc = COLOR; }
void fragment() {
	vec4 n = texture(noise_tex, op.xy * 1.3 + op.zy * .9), f = texture(noise_tex, op.xz * 5. + op.y * 3.);
	ALBEDO = cc.rgb * (.68 + .55 * n.r) * (.85 + .3 * f.g) * mix(1., .75, g_wet);
	NORMAL = normalize(NORMAL + (f.xyz - .5) * .12);
	ROUGHNESS = mix(clamp(rough + (n.b - .5) * .3, .05, 1.), .22, g_wet * .5); METALLIC = metal;
}
