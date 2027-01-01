shader_type spatial;
render_mode blend_add, depth_draw_never, cull_disabled, ambient_light_disabled, shadows_disabled;
global uniform float g_rain;
varying float age;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void vertex() {
	vec4 i = INSTANCE_CUSTOM; float t = TIME * 3.2 + i.w * 7., id = mod(floor(t), 997.); age = fract(t);
	vec2 r = vec2(h(vec2(i.x + id * .013, i.y)), h(vec2(i.y + id * .017, i.z))), box = vec2(26.); vec3 cam = INV_VIEW_MATRIX[3].xyz; vec3 fwd = -INV_VIEW_MATRIX[2].xyz;
	vec2 o = cam.xz + normalize(fwd.xz + 1e-4) * 9. - box * .5, xz = o + mod(r * box - o, box); float keep = step(i.z, g_rain), s = .03 + .055 * age;
	vec4 q = VIEW_MATRIX * vec4(xz.x, .02, xz.y, 1.); q.xy += vec2(VERTEX.x * s * 1.6, (VERTEX.y + .5) * s * 1.2) * keep;
	VERTEX = q.xyz; NORMAL = vec3(0., 0., 1.); POSITION = PROJECTION_MATRIX * q; MODELVIEW_MATRIX = mat4(1.);
}
void fragment() {
	vec2 v = vec2(UV.x * 2. - 1., 1. - UV.y); float drop = .55 + .45 * sin(v.x * 17. + age * 3.), c = abs(v.y - (.2 + .7 * age * drop) * (1. - v.x * v.x * .75));
	ALBEDO = vec3(1.); ALPHA = smoothstep(.30, .0, c) * drop * (1. - age) * (1. - v.x * v.x) * .22 * smoothstep(1.4, 2.6, -VERTEX.z); EMISSION = vec3(.04, .046, .062);
}
void light() { DIFFUSE_LIGHT += LIGHT_COLOR * ATTENUATION * .18; }
