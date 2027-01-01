shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, ambient_light_disabled, shadows_disabled;
// Streaks wrapped in a box around the camera. INSTANCE_CUSTOM = random numbers.
global uniform float g_rain;
global uniform float g_flash;
global uniform vec2 g_wind;
global uniform vec4 g_car; // place, sine and cosine of the heading
global uniform vec4 g_room; // of the cabin: half width, back, front, top
void vertex() {
	vec4 r = INSTANCE_CUSTOM; vec3 box = vec3(26., 15., 26.), vel = vec3(g_wind.x * 2.2, -13. - 3. * r.w, g_wind.y * 2.2), cam = INV_VIEW_MATRIX[3].xyz;
	vec3 p = r.xyz * box + vel * TIME, o = cam - box * vec3(.5, .45, .5); p = o + mod(p - o, box);
	vec3 d = normalize(vel), c = normalize(cross(d, cam - p)); float keep = step(r.w, .25 + g_rain * .75) * step(.02, g_rain); vec2 e = p.xz - g_car.xy; e = vec2(e.x * g_car.w - e.y * g_car.z, e.x * g_car.z + e.y * g_car.w);
	if (abs(e.x) < g_room.x && e.y > g_room.y && e.y < g_room.z && p.y < g_room.w + .4) { p.y = -99.; keep = 0.; } // dry under the roof of the car
	vec3 w = p + d * VERTEX.y * (.34 + .4 * g_rain) + c * VERTEX.x * .0075 * keep; if (p.y < 0.) w.y = -99.;
	vec4 q = VIEW_MATRIX * vec4(w, 1.); VERTEX = q.xyz; NORMAL = vec3(0., 0., 1.); POSITION = PROJECTION_MATRIX * q; MODELVIEW_MATRIX = mat4(1.);
}
void fragment() {
	vec2 v = UV * 2. - 1.; float a = (1. - abs(v.x)) * (1. - v.y * v.y) * smoothstep(.4, 1.8, -VERTEX.z);
	ALBEDO = vec3(1.); ALPHA = a * .30; EMISSION = vec3(.045, .052, .070) + vec3(.3, .34, .45) * g_flash;
}
void light() { DIFFUSE_LIGHT += LIGHT_COLOR * ATTENUATION * (LIGHT_IS_DIRECTIONAL ? .06 : .16); }
