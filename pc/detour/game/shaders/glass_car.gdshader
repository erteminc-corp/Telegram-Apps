shader_type spatial;
render_mode cull_disabled, depth_draw_opaque, blend_mix;
#include "common.gdshaderinc"
varying vec3 op;
void vertex() { op = VERTEX; }
void fragment() {
	float d = smoothstep(.60, .74, texture(noise_tex, vec2(op.x + op.z, op.y) * 4. - vec2(0., -TIME * .02)).a) * g_wet;
	float dirt = texture(noise_tex, vec2(op.x + op.z, op.y) * .7).r;
	ALBEDO = mix(vec3(.010, .014, .014), vec3(.09, .08, .06), smoothstep(.55, .85, dirt) * .4); ROUGHNESS = .07 + d * .1; SPECULAR = .7;
	NORMAL = normalize(NORMAL * (FRONT_FACING ? 1. : 1.) + (texture(noise_tex, op.xy * 4.).xyz - .5) * d * .5);
	ALPHA = clamp(.58 + d * .2 + smoothstep(.5, .9, dirt) * .2, 0., 1.);
}
