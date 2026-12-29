shader_type spatial;
// The whole car in one draw: the vertex colour's alpha carries the number of the material.
#include "common.gdshaderinc"
uniform vec4 part_c[15]; // colour, roughness
uniform vec4 part_e[15]; // glow, metalness
uniform float part_d[15]; // takes dirt
uniform float grime = .25;
uniform float blood = 0.;
uniform float damage = 0.;
varying vec3 op;
void vertex() { op = VERTEX; }
void fragment() {
	int mi = int(COLOR.a * 255. + .5); vec4 cc = part_c[mi], ce = part_e[mi]; float cd = part_d[mi];
	vec3 col = cc.rgb; vec2 du = vec2(op.z + op.x * .6, op.y * 1.1);
	vec4 a = texture(noise_tex, du * .45), b = texture(noise_tex, du * 1.9), c = texture(noise_tex, du * 7.);
	float dn = a.r * .6 + b.b * .4, mud = smoothstep(.35, .75, dn + (.75 - op.y) * .55 - .12 + grime * .2) * cd;
	col = mix(col, vec3(.055, .044, .032) * (.7 + .6 * c.g), mud * .85);
	float scratch = cd * smoothstep(.62, .70, texture(noise_tex, vec2(op.z * .35, op.y * 5.)).a + damage * .22 - .10) * step(.02, damage);
	col = mix(col, vec3(.22, .21, .20), scratch * .8);
	float bl = smoothstep(.60, .64, texture(noise_tex, du * .8 + op.x).g * .55 + texture(noise_tex, du * 3.1).a * .45 + (op.z * .10 + .02) + blood * .16 - .12) * step(.01, blood) * cd;
	col = mix(col, vec3(.10, .004, .004), bl * .92);
	float drops = smoothstep(.62, .78, texture(noise_tex, du * 5. + vec2(0., TIME * .01)).a) * g_wet * cd * (1. - mud);
	NORMAL = normalize(NORMAL + (texture(noise_tex, du * 5.).xyz - .5) * drops * .5);
	ALBEDO = col * mix(.45, 1., COLOR.r) * mix(1., .8, g_wet * mud);
	ROUGHNESS = mix(mix(mix(cc.a, .85, mud), .16, bl), .06, drops * .8);
	METALLIC = max(ce.a * (1. - mud), scratch * .7) * (1. - bl);
	if (mi == 0) { CLEARCOAT = (1. - mud) * .8; CLEARCOAT_ROUGHNESS = .08; }
	EMISSION = ce.rgb;
	AO = COLOR.r;
}
