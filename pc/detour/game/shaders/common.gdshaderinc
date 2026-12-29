uniform sampler2D noise_tex : repeat_enable, filter_linear_mipmap_anisotropic;
global uniform float g_rain; // how hard it rains now, 0..1
global uniform float g_wet; // how wet the surfaces are, 0..1

float puddle_mask(vec2 p) {
	float a = texture(noise_tex, p * .021).r * .62 + texture(noise_tex, p * .083 + .37).g * .38;
	return smoothstep(.535, .60, a + (g_wet - .5) * .06) * smoothstep(.02, .3, g_wet);
}
vec2 ripple_layer(vec2 p, float s, float seed) {
	vec2 c = floor(p * s), f = fract(p * s) - .5;
	vec4 h = textureLod(noise_tex, (c + seed) * vec2(.0391, .0547), 0.);
	float t = fract(TIME * (1.1 + h.x * .5) + h.y * 7.);
	vec2 d = f - (h.zw - .5) * .5;
	float l = length(d), r = t * .5;
	float w = sin((l - r) * 48.) * smoothstep(.09, .0, abs(l - r)) * (1. - t) * step(0., h.x + g_rain - .45);
	return d / max(l, 1e-3) * w;
}
vec2 ripples(vec2 p) {
	return (ripple_layer(p, 2.6, 0.) + ripple_layer(p + .31, 3.7, 11.) + ripple_layer(p + .73, 5.1, 23.)) * (.3 + g_rain) * step(.01, g_rain);
}

// Crumples the bodywork around the places where it was hit (xyz in car space, w = depth).
void crumple(inout vec3 v, inout vec3 n, vec4 dents[10]) {
	for (int i = 0; i < 10; i++) {
		float k = dents[i].w; if (k < .005) continue;
		vec3 d = v - dents[i].xyz; float f = exp(-dot(d, d) / (.16 + k * 1.1)); if (f < .02) continue;
		vec3 q = floor(v * 9.) * 1.7; float h = fract(sin(dot(q, vec3(12.9, 78.2, 37.7))) * 4375.5);
		vec3 dir = normalize(vec3(dents[i].x * .8, .12, dents[i].z * .8));
		v -= dir * k * f * (.65 + .7 * h); v.y -= k * f * .25 * h;
		n = normalize(n + (vec3(h, fract(h * 7.3), fract(h * 13.7)) - .5) * f * min(1., k * 7.));
	}
}
