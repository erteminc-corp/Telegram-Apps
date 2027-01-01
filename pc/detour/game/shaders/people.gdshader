shader_type spatial;
render_mode cull_disabled;
// Skin, clothes, hair and blood of one person. CUSTOM0 keeps the position in the rest pose.
#include "common.gdshaderinc"
instance uniform vec4 skin : instance_index(0); // a = blood
instance uniform vec4 top : instance_index(1); // a = seed
instance uniform vec4 pants : instance_index(2); // a = infected
instance uniform vec4 hair : instance_index(3); // a = pattern of the top
instance uniform vec2 cut : instance_index(4) = vec2(0.); // height, side that is left
uniform float mouth = 1.6;
varying vec3 rest;
void vertex() { rest = CUSTOM0.xyz; }
void fragment() {
	if (cut.y != 0. && (rest.y - cut.x - (texture(noise_tex, rest.xz * 2.).r - .5) * .16) * cut.y < 0.) discard;
	int reg = int(COLOR.r * 8. + .5); float blood = skin.a, sd = top.a, zz = pants.a, pat = hair.a;
	vec2 ru = vec2(rest.x + rest.z * .7, rest.y);
	vec4 n1 = texture(noise_tex, ru * 1.1 + sd), n2 = texture(noise_tex, ru * 4.3 + sd * 3.), n3 = texture(noise_tex, ru * 17.);
	vec3 col; float rough = .8, sss = 0.;
	if (reg == 0) {
		col = skin.rgb * (.86 + .3 * n2.g) * (.94 + .12 * n3.r);
		col = mix(col, col * vec3(1.12, .78, .74), (1. - zz) * smoothstep(.4, .7, n1.g) * .5);
		col = mix(col, vec3(.16, .13, .15), zz * smoothstep(.55, .7, n1.r) * .55); rough = .46; sss = .25 * (1. - zz);
	} else if (reg == 1) {
		col = top.rgb;
		if (pat > .7) col *= mix(.55, 1., step(.5, fract(rest.y * 13.)));
		else if (pat > .5) col *= mix(.6, 1., step(.5, fract(rest.y * 9.))) * mix(.6, 1., step(.5, fract(rest.x * 9. + .25)));
		if (pat < .18) col *= mix(1., .45, smoothstep(.012, .006, abs(rest.x)) * step(0., rest.z));
		col *= (.72 + .5 * n2.b) * (.88 + .24 * n3.b);
	} else if (reg == 2) col = pants.rgb * (.7 + .5 * n2.b) * (.85 + .3 * n3.g);
	else if (reg == 3) { col = vec3(.045, .04, .038); rough = .4; }
	else if (reg == 4) { col = hair.rgb * (.55 + .8 * texture(noise_tex, vec2(rest.x * 9. + rest.z * 5., rest.y * .6)).a); rough = .5; }
	else { col = mix(vec3(.75), vec3(.62, .60, .42), zz); rough = .12; }
	float m = exp(-pow(length((rest - vec3(0., mouth, .11)) * vec3(24., 24., 8.)), 2.)) * zz;
	float bl = smoothstep(.70, .75, n1.b * .5 + n2.a * .25 + n1.a * .25 + blood * .135 + m * .6) * step(.02, blood);
	col = mix(col, vec3(.14, .008, .006) * (.7 + .6 * n2.r), bl * .93); rough = mix(rough, .24, bl);
	col *= mix(1., .7, zz * n1.r);
	vec3 up = (VIEW_MATRIX * vec4(0., 1., 0., 0.)).xyz;
	float w = g_wet * (.5 + .5 * max(0., dot(NORMAL, up)));
	NORMAL = normalize(NORMAL + ((n3.xyz - .5) * .35 + (n2.xyz - .5) * .25) * (reg == 1 || reg == 2 ? 1. : .35));
	ALBEDO = col * mix(1., .72, w * (reg == 0 ? .3 : 1.));
	AO = COLOR.g; AO_LIGHT_AFFECT = .5;
	ROUGHNESS = mix(rough, .34, w * .7); SPECULAR = .45; SSS_STRENGTH = sss;
	if (reg > 4 && zz > .5) EMISSION = vec3(.9, .7, .3) * .06;
	if (!FRONT_FACING) { ALBEDO = vec3(.17, .010, .008) * (.6 + n2.r); ROUGHNESS = .3; NORMAL = -NORMAL; SSS_STRENGTH = 0.; EMISSION = vec3(0.); }
}
