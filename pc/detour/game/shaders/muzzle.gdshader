shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never;
// Star of burning gas in front of the barrel.
void vertex() { MODELVIEW_MATRIX = VIEW_MATRIX * mat4(INV_VIEW_MATRIX[0], INV_VIEW_MATRIX[1], INV_VIEW_MATRIX[2], MODEL_MATRIX[3]); }
void fragment() {
	vec2 v = UV * 2. - 1.; float r = length(v), a = atan(v.y, v.x);
	float star = smoothstep(.95, .0, r / (.35 + .6 * pow(abs(cos(a * 2.5 + floor(TIME * 30.))), 3.)));
	ALBEDO = mix(vec3(3., 1.1, .25), vec3(9., 6., 3.), star) * star; ALPHA = star;
}
