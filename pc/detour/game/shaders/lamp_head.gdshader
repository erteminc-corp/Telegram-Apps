shader_type spatial;
void fragment() { ALBEDO = vec3(.05); EMISSION = vec3(1., .52, .20) * 16. * COLOR.r; }
