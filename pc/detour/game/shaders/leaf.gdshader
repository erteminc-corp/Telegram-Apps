shader_type spatial;
render_mode cull_disabled;
#include "common.gdshaderinc"
void fragment() {
	vec2 v = UV * 2. - 1.;
	if (COLOR.b < .3) { float w = (1. - v.x * v.x) * (.95 - .25 * v.x); if (abs(v.y) > w) discard; ALBEDO = COLOR.rgb * (.75 + .5 * smoothstep(0., .12, abs(v.y))); }
	else ALBEDO = COLOR.rgb;
	ALBEDO *= mix(1., .7, g_wet); ROUGHNESS = mix(.8, .35, g_wet); BACKLIGHT = ALBEDO * .4;
}
