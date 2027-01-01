shader_type spatial;
render_mode cull_disabled, depth_draw_opaque, blend_mix;
#include "common.gdshaderinc"
uniform vec4 dent[10];
varying vec3 op;
varying float crack;
void vertex() { op = VERTEX; crumple(VERTEX, NORMAL, dent); crack = 0.; for (int i = 0; i < 10; i++) crack += dent[i].w * exp(-length(op - dent[i].xyz) * .9) * 3.; }
void fragment() {
	float d = smoothstep(.60, .74, texture(noise_tex, vec2(op.x + op.z, op.y) * 4. - vec2(0., -TIME * .02)).a) * g_wet;
	float dirt = texture(noise_tex, vec2(op.x + op.z, op.y) * .7).r;
	ALBEDO = mix(vec3(.010, .014, .014), vec3(.09, .08, .06), smoothstep(.55, .85, dirt) * .4); ROUGHNESS = .07 + d * .1; SPECULAR = .7;
	NORMAL = normalize(NORMAL * (FRONT_FACING ? 1. : 1.) + (texture(noise_tex, op.xy * 4.).xyz - .5) * d * .5);
	float web = smoothstep(.035, .0, abs(fract(texture(noise_tex, vec2(op.x + op.z, op.y) * 1.3).r * 9.) - .5)) + smoothstep(.02, .0, abs(texture(noise_tex, vec2(op.x - op.z, op.y) * .9).g - .5)); web *= smoothstep(.12, .5, crack); ALBEDO = mix(ALBEDO, vec3(.5, .55, .56), min(1., web)); ROUGHNESS = mix(ROUGHNESS, .5, min(1., web));
	ALPHA = min(1., web * .6) + clamp(.58 + d * .2 + smoothstep(.5, .9, dirt) * .2, 0., 1.);
}
