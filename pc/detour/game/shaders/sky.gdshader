shader_type sky;
render_mode use_half_res_pass;
// Heavy evening clouds, a burning horizon and lightning.
uniform sampler2D noise_tex : repeat_enable, filter_linear_mipmap;
uniform vec3 bolt = vec3(0., .4, 1.);
uniform float bolt_seed = 0.;
uniform float bolt_on = 0.;
global uniform float g_flash;
uniform vec3 fog = vec3(.05, .054, .068);
void sky() {
	vec3 d = EYEDIR; float h = d.y, w = pow(max(0., dot(normalize(d.xz + 1e-4), normalize(vec2(-.6, -.8)))), 2.);
	if (AT_HALF_RES_PASS) {
		vec2 q = d.xz / (max(h, 0.) + .22); float t = TIME;
		float n = textureLod(noise_tex, q * .055 + t * .0011, 0.).r * .55 + textureLod(noise_tex, q * .15 - t * .0016, 0.).g * .28 + textureLod(noise_tex, q * .42 + t * .002, 0.).b * .12 + textureLod(noise_tex, q * 1.1, 0.).a * .05;
		COLOR = vec3(n, 0., 0.);
	} else {
		float n = AT_CUBEMAP_PASS ? .5 : HALF_RES_COLOR.r; float cl = smoothstep(.36, .68, n);
		vec3 c = mix(vec3(.060, .075, .115), vec3(.018, .026, .050), smoothstep(0., .7, h)); c += mix(vec3(.050, .034, .045), vec3(.46, .17, .060), w) * exp(-max(h, 0.) * 5.5);
		c = mix(c, c * .32 + vec3(.016, .018, .024), cl * smoothstep(-.02, .2, h)); c += vec3(.24, .085, .045) * w * smoothstep(.45, .62, n) * (1. - cl * .6) * exp(-max(h, 0.) * 3.5);
		vec3 b = normalize(bolt); c += vec3(.55, .62, .85) * g_flash * (.25 + .9 * pow(max(0., dot(d, b)), 6.)) * (.35 + .9 * cl);
		if (bolt_on > .01 && !AT_CUBEMAP_PASS) {
			vec3 r = normalize(cross(vec3(0., 1., 0.), b)); float x = dot(d, r), y = h;
			float j = (textureLod(noise_tex, vec2(y * .8 + bolt_seed, .3), 0.).r - .5) * .42 + (textureLod(noise_tex, vec2(y * 1.6 + bolt_seed, .7), 0.).a - .5) * .045, j2 = j + (textureLod(noise_tex, vec2(y * 2. + bolt_seed * 2., .1), 0.).g - .5) * .3 * smoothstep(.45, .1, y);
			c += vec3(.7, .8, 1.) * min(.0016 / abs(x - j) + .0006 / abs(x - j2) * step(y, .45), 6.) * step(0., dot(d, b)) * smoothstep(.75, .6, y) * bolt_on * 3.;
		}
		c = mix(c, c * .55 + fog * .5, .35); // haze up to the zenith
		c = mix(c, fog, smoothstep(.62, .20, h + (n - .5) * .22));
		if (h < 0. && AT_CUBEMAP_PASS) c *= .5;
		COLOR = c;
	}
}
