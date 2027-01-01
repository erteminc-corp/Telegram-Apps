shader_type spatial;
render_mode cull_disabled, depth_draw_never, blend_mix, shadows_disabled;
// The windows seen from the seat: nearly clear, with running drops that bend the street and are wiped away.
#include "common.gdshaderinc"
uniform sampler2D screen : hint_screen_texture, repeat_disable, filter_linear;
uniform vec4 dent[10];
uniform vec3 arm[2]; // where each wiper turns and how long it is
uniform vec3 sweep; // its angle, how long since the last stroke, rain
uniform float lean = .5;
varying vec3 op;
varying float crack;
void vertex() { op = VERTEX; crumple(VERTEX, NORMAL, dent); crack = 0.; for (int i = 0; i < 10; i++) crack += dent[i].w * exp(-length(op - dent[i].xyz) * .9) * 3.; }
float hs(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 drops(vec2 p, float cell, float fill, float slide) { // xy: bend, z: how much of a drop is here
	float col = floor(p.x / cell); p.y += TIME * slide * (.4 + hs(vec2(col, 3.))) + hs(vec2(col, 7.)) * 9.; vec2 c = floor(p / cell), f = fract(p / cell) - .5; vec4 n = texture(noise_tex, c * .0371 + .013); float r = .12 + .30 * n.g;
	vec2 o = f - (n.xy - .5) * .45; o.y *= slide > .0 ? .72 : 1.; o += (texture(noise_tex, p * 5.).xy - .5) * .16; float k = smoothstep(r, r * .55, length(o)) * step(hs(c + 5.), fill); return vec3(o / r * k, k);
}
void fragment() {
	bool front = abs(op.z) > .05 && abs(NORMAL.z * 1.) > -1. && op.z > .20 && abs(op.x) < .80; vec2 q = front ? vec2(op.x, op.y / cos(lean)) : vec2(op.z, op.y); float age = 1., rain = sweep.z, line = 0.;
	if (front) for (int i = 0; i < 2; i++) { vec2 d = vec2(op.x - arm[i].x, (op.y - arm[i].y) / cos(lean)); float l = length(d) / arm[i].z, a = atan(-d.x, d.y); if (l > .22 && l < 1.02 && a > -1.45 && a < .36) { age = min(age, sweep.y); line = max(line, smoothstep(.02, .0, abs(l - 1.0)) * .5); } }
	float wet = g_wet * clamp(rain * 2.2, .10, 1.); vec3 a = drops(q, .020, wet * .75 * age, .0), b = drops(q + 3.3, .038, wet * .5 * age, front ? .02 : .05), c = drops(q * vec2(1., .5) + 7.1, .030, wet * .30 * age, front ? .10 : .16); vec3 s = a + b * 1.2 + c; float k = clamp(s.z, 0., 1.);
	float dirt = smoothstep(.45, .85, texture(noise_tex, q * .9).r * .7 + texture(noise_tex, q * 6.).g * .3) * (.05 + .10 * smoothstep(.2, 1., age)) + line * .10;
	float web = smoothstep(.035, .0, abs(fract(texture(noise_tex, q * 1.3).r * 9.) - .5)) + smoothstep(.02, .0, abs(texture(noise_tex, q * .9 + .3).g - .5)); web = min(1., web * smoothstep(.25, .8, crack));
	vec2 uv = SCREEN_UV + vec2(s.x, -s.y) * vec2(.030, .045); vec3 seen = textureLod(screen, clamp(uv, .001, .999), 1.2).rgb * (.80 + .35 * smoothstep(.2, -.8, s.y));
	ALBEDO = mix(vec3(.05, .05, .045), vec3(.5, .55, .56), web); ROUGHNESS = .1; SPECULAR = .25; NORMAL = normalize(NORMAL + vec3(s.xy * .6, 0.));
	EMISSION = seen * k; ALPHA = clamp(max(k * .95, max(dirt, web * .5)), .025, 1.); ALBEDO *= 1. - k;
}
