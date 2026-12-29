shader_type spatial;
// The whole car in one draw: the vertex colour's alpha carries the number of the material.
#include "common.gdshaderinc"
uniform vec4 part_c[24]; // colour, roughness
uniform vec4 part_e[24]; // glow, metalness
uniform float part_d[24]; // takes dirt
uniform float grime = .25;
uniform float blood = 0.;
uniform float damage = 0.;
uniform vec4 dent[10];
uniform bool wheel = false;
uniform int pattern = 0; // of the paint: 0 plain, 1 stripes, 2 camouflage, 3 two colours, 4 flames of rust, 5 side bands
varying vec3 op;
void vertex() { op = VERTEX; if (!wheel) crumple(VERTEX, NORMAL, dent); }
void fragment() {
	int mi = int(COLOR.a * 255. + .5); vec4 cc = part_c[mi], ce = part_e[mi]; float cd = part_d[mi];
	vec3 col = cc.rgb; vec2 du = vec2(op.z + op.x * .6, op.y * 1.1);
	if (mi == 0 && pattern > 0 && !wheel) {
		vec3 light = mix(vec3(.62, .60, .54), vec3(.02), step(.32, dot(cc.rgb, vec3(.4, .5, .1))));
		if (pattern == 1) col = mix(col, light, smoothstep(.005, .0, abs(abs(op.x) - .20) - .085));
		else if (pattern == 2) { float q = texture(noise_tex, vec2(op.z + op.x * .4, op.y * 1.4) * .23).r, w = texture(noise_tex, vec2(op.z - op.x * .3, op.y * 1.2) * .19 + .4).g; col = mix(col, vec3(.045, .05, .035), smoothstep(.52, .54, q)); col = mix(col, vec3(.20, .16, .09), smoothstep(.56, .58, w)); }
		else if (pattern == 3) col = mix(light, col, smoothstep(-.004, .004, op.y - .80));
		else if (pattern == 4) { float q = texture(noise_tex, vec2(op.z * .35, op.y) * .8).r * .7 + texture(noise_tex, du * 2.7).a * .3; col = mix(col, vec3(.15, .055, .02) * (.6 + texture(noise_tex, du * 6.).g), smoothstep(.46, .54, q)); }
		else col = mix(col, light, smoothstep(.004, .0, abs(op.y - .74) - .028) + smoothstep(.004, .0, abs(op.y - .66) - .012));
	}
	vec4 a = texture(noise_tex, du * .45), b = texture(noise_tex, du * 1.9), c = texture(noise_tex, du * 7.);
	float dn = a.r * .6 + b.b * .4, mud = smoothstep(.35, .75, dn + (.75 - op.y) * .55 - .12 + grime * .2) * cd;
	col = mix(col, vec3(.055, .044, .032) * (.7 + .6 * c.g), mud * .85);
	// Bare metal shows in patches: fine scores along the car and chips, more of them the worse the damage.
	float patch_ = smoothstep(.56, .70, a.g * .7 + b.r * .3 + damage * .17), score = smoothstep(.70, .76, texture(noise_tex, vec2(op.z * .8, (op.y + op.x * .7) * 11.)).a), chip = smoothstep(.70, .74, c.b * .6 + b.a * .4);
	float scratch = cd * step(.02, damage) * patch_ * clamp(score * .8 + chip, 0., 1.) * min(1., damage * 1.6);
	col = mix(col, vec3(.22, .21, .20), scratch * .8);
	float bl = smoothstep(.60, .64, texture(noise_tex, du * .8 + op.x).g * .55 + texture(noise_tex, du * 3.1).a * .45 + (op.z * .10 + .02) + blood * .16 - .12) * step(.01, blood) * cd;
	col = mix(col, vec3(.10, .004, .004), bl * .92);
	float drops = smoothstep(.62, .78, texture(noise_tex, du * 5. + vec2(0., TIME * .01)).a) * g_wet * cd * (1. - mud);
	NORMAL = normalize(NORMAL + (texture(noise_tex, du * 5.).xyz - .5) * drops * .5);
	ALBEDO = col * mix(.45, 1., COLOR.r) * mix(1., .8, g_wet * mud);
	ROUGHNESS = mix(mix(mix(cc.a, .85, mud), .16, bl), .06, drops * .8);
	METALLIC = max(ce.a * (1. - mud), scratch * .7) * (1. - bl);
	if (mi == 0) { CLEARCOAT = (1. - mud) * .8; CLEARCOAT_ROUGHNESS = .08; }
	if (mi > 14 && mi != 17 && mi != 18 && mi != 21) { // grain of vinyl, leather and cloth
		vec4 g1 = texture(noise_tex, (op.xy + op.zz * vec2(.7, .3)) * (mi == 15 ? 26. : 11.)), g2 = texture(noise_tex, op.zy * 2.3 + op.x); NORMAL = normalize(NORMAL + (g1.xyz - .5) * (mi == 16 ? .22 : .30)); ALBEDO *= .78 + .44 * g2.g; ROUGHNESS = clamp(ROUGHNESS + (g2.r - .5) * .35, .1, 1.);
	}
	EMISSION = ce.rgb;
	AO = COLOR.r;
}
