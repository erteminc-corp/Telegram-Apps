shader_type spatial;
// Windows with rooms behind them: every pane looks into a box that is traced in the shader.
#include "common.gdshaderinc"
varying vec3 wp;
varying vec3 wn;
float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void vertex() {
	wp = (MODEL_MATRIX * vec4(VERTEX, 1.)).xyz;
	wn = normalize((MODEL_MATRIX * vec4(NORMAL, 0.)).xyz);
}
void fragment() {
	float seed = COLOR.r, lit = COLOR.g, shop = step(.5, COLOR.a), broken = step(.75, COLOR.b);
	float flick = seed > .88 ? .35 + .65 * step(.32, texture(noise_tex, vec2(TIME * .13 + seed * 9., seed)).a) : 1.;
	vec3 right = cross(vec3(0., 1., 0.), wn);
	vec3 v = normalize(wp - CAMERA_POSITION_WORLD);
	vec3 d = vec3(dot(v, right), v.y, -dot(v, wn)); // z goes into the room
	d.z = max(d.z, .02);
	vec2 size = shop > .5 ? vec2(5.4, 2.65) : UV2;
	vec2 pane = shop > .5 ? vec2(UV.x * 5.4, UV.y * 2.65) : UV * UV2;
	float side = shop > .5 ? .2 : .7, sill = shop > .5 ? .35 : .85, head = .4, deep = mix(3.6, 4.6, shop);
	vec3 lo = vec3(-side, -sill, 0.), hi = vec3(size.x + side, size.y + head, deep), o = vec3(pane, 0.);
	vec3 t3 = (mix(lo, hi, step(vec3(0.), d)) - o) / (sign(d) * max(abs(d), vec3(1e-4)));
	float t = min(t3.x, min(t3.y, t3.z));
	vec3 q = o + d * t, u = (q - lo) / (hi - lo);
	float kind = h1(seed * 7.7);
	vec3 paper = mix(vec3(.62, .50, .36), mix(vec3(.38, .46, .42), vec3(.60, .56, .52), step(.6, kind)), step(.3, kind));
	vec3 col;
	if (t == t3.y) col = d.y > 0. ? vec3(.78, .75, .70) : mix(vec3(.24, .14, .07), vec3(.34, .22, .12), step(.5, fract(q.x * 3.)));
	else {
		float along = t == t3.z ? q.x : q.z;
		col = paper * (.86 + .14 * step(.5, fract(along * 4. + kind)));
		col = mix(col, vec3(.70, .66, .58), step(q.y - lo.y, .12));
		if (t == t3.z) {
			vec2 f = vec2(u.x, u.y); // door, picture and shelves on the back wall
			float dx = .2 + .5 * h1(seed * 3.1);
			col = mix(col, vec3(.16, .09, .05), step(abs(f.x - dx), .11) * step(f.y, .68));
			float px = fract(dx + .45);
			vec2 pic = abs(f - vec2(px, .60)) - vec2(.09, .10);
			if (max(pic.x, pic.y) < 0.) col = mix(vec3(.05), vec3(h1(seed * 5.), h1(seed * 6.), h1(seed * 8.)) * .7, step(max(pic.x, pic.y), -.015));
		}
	}
	float lum = .30 + 1.0 * exp(-length((u - vec3(.5, .92, .5)) * vec3(1.6, 1.4, 1.4)) * 2.2);
	// furniture and goods on planes inside the room
	for (int i = 0; i < 3; i++) {
		float z = deep * (.74 - .22 * float(i));
		float tt = z / d.z;
		if (tt >= t) continue;
		vec3 a = o + d * tt; vec2 b = (a.xy - lo.xy) / (hi.xy - lo.xy);
		float k = seed * 41. + float(i) * 13.;
		if (shop > .5) {
			float row = fract(b.y * 6.), id = h2(vec2(floor(b.x * 34.), floor(b.y * 6.)) + k);
			float rack = step(b.y, .52 + .16 * float(2 - i)) * step(.18, fract(b.x * 1.5 + h1(k)));
			if (rack > .5) { float item = step(row, .25 + .6 * id) * step(.1, fract(b.x * 34.)); if (item > .5 || row > .93) { col = item > .5 ? mix(vec3(.75), vec3(h1(id * 9.), h1(id * 17.), h1(id * 29.)), .45) * .72 : vec3(.32, .30, .28); lum = .75 - .15 * float(i); } }
		} else {
			float cx = h1(k), hw = .10 + .16 * h1(k + 2.), hh = .20 + .34 * h1(k + 4.);
			if (abs(b.x - cx) < hw && b.y < hh) { col = vec3(.20, .13, .09) * (.6 + h1(k + 6.)); lum = .5; }
		}
	}
	if (shop < .5) {
		if (h1(seed * 31.) > .90) { // someone stands behind the glass
			float tt = 1.1 / d.z; vec3 a = o + d * tt; float cx = size.x * (.5 + .3 * sin(TIME * .5 + seed * 30.));
			float man = min(length((a.xy - vec2(cx, .62)) * vec2(1., .82)) - .13, max(abs(a.x - cx) - .24, a.y - .44));
			if (man < 0. && tt < t) { col *= .06; }
		}
		float open_ = .10 + .34 * h1(seed * 13.), edge = abs(UV.x - .5) * 2., fold = .55 + .45 * sin(UV.x * 74. + seed * 20. + sin(UV.y * 5.) * .6);
		float cur = smoothstep(.0, .03, edge - (1. - open_)) * step(.25, h1(seed * 17.));
		vec3 cloth = mix(vec3(.60, .50, .38), vec3(h1(seed * 3.), h1(seed * 4.), h1(seed * 9.)) * .5 + .15, .6);
		col = mix(col, cloth * fold, cur); lum = mix(lum, .55, cur);
	}
	vec3 lamp = mix(vec3(1., .58, .26), mix(vec3(1., .80, .52), vec3(.62, .80, 1.), step(.75, h1(seed * 19.))), step(.35, h1(seed * 23.)));
	if (shop > .5) lamp = mix(vec3(1., .86, .66), vec3(.80, .92, 1.), step(.5, h1(seed * 23.)));
	if (shop > .5) col = col * col * 1.25;
	vec3 inside = col * lum * (lamp * lit * flick * mix(1.7, 1.35, shop) + vec3(.010, .013, .020));
	float dirt = texture(noise_tex, vec2(wp.x + wp.z, wp.y) * .35).r;
	float cracked = 0.;
	if (broken > .5) { // shards around the frame
		vec2 e = abs(UV - .5) * 2.; float a = atan(UV.y - .5, UV.x - .5); float rim = .62 + .34 * texture(noise_tex, vec2(a * .9 + seed, seed)).a;
		cracked = step(max(e.x, e.y), rim);
	}
	ALBEDO = mix(vec3(.012, .014, .016) + vec3(.05, .045, .04) * smoothstep(.5, .8, dirt), vec3(0.), cracked);
	EMISSION = inside * mix(mix(.92, .62, smoothstep(.4, .8, dirt)), 1., cracked);
	ROUGHNESS = mix(mix(.05, .28, smoothstep(.5, .85, dirt)), 1., cracked);
	SPECULAR = mix(.6, 0., cracked);
}
