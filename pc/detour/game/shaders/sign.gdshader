shader_type spatial;
// Glowing shop signs, some of them failing. Alpha 0 is a plain glowing colour.
#include "common.gdshaderinc"
uniform sampler2D atlas : source_color, filter_linear_mipmap_anisotropic;
varying vec3 wp;
void vertex() { wp = (MODEL_MATRIX * vec4(VERTEX, 1.)).xyz; }
void fragment() {
	float k = 1., fk = fract(floor(wp.x * .3) * .37 + floor(wp.z * .3) * .73);
	if (fk > .7) k = .2 + .8 * step(.35, texture(noise_tex, vec2(TIME * .16 + fk * 5., fk)).a);
	vec3 t = COLOR.a > .5 ? texture(atlas, UV).rgb * COLOR.r * 3.4 : COLOR.rgb * 6.;
	ALBEDO = vec3(.02); EMISSION = t * k; ROUGHNESS = .25;
}
