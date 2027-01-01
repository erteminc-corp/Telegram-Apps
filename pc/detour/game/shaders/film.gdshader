shader_type canvas_item;
render_mode blend_mix, unshaded;
// Vignette, grain and the red edge after a hit.
uniform float grain = .05;
uniform float vignette = .35;
uniform float hurt = 0.;
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void fragment() {
	vec2 v = UV * 2. - 1.; float r = dot(v * vec2(.72, .78), v * vec2(.72, .78));
	float dark = vignette * smoothstep(.25, 1.35, r), red = hurt * smoothstep(.15, 1.1, r) * .7;
	float g = (h(floor(FRAGCOORD.xy / 1.5) + fract(TIME * 7.13) * 511.) - .5) * grain;
	float a = 1. - (1. - dark) * (1. - red) * (1. - abs(g));
	vec3 c = (vec3(.45, .01, .01) * red + (g > 0. ? vec3(1.) : vec3(0.)) * abs(g)) / max(dark + red + abs(g), 1e-4);
	COLOR = vec4(c, clamp(a, 0., 1.));
}
