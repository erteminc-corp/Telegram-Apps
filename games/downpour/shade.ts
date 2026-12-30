// Materials: the yard with its baked light, the wet ground, the fighters.
import * as THREE from "three";
import type { Kit } from "./assets";
import { MAP } from "./world";

export const U = {
  time: { value: 0 }, mirror: { value: null as THREE.Texture | null }, mirrorMat: { value: new THREE.Matrix4() }, mirrorOn: { value: 1 }, mirrorLod: { value: 5 },
  light: { value: null as THREE.Texture | null }, flash: { value: new THREE.Vector4(0, -10, 0, 1) }, flashCol: { value: new THREE.Color(0, 0, 0) }, rain: { value: 1 },
};
const [BX, BZ] = MAP.bounds;
const FLASH = `
  uniform vec4 uFlash; uniform vec3 uFlashCol;
  vec3 flashAt(vec3 p, vec3 n) { vec3 d = uFlash.xyz - p; float q = dot(d, d); return uFlashCol * (max(dot(n, d) * inversesqrt(q + .01), 0.) * .8 + .2) / (1. + q * .55) * smoothstep(uFlash.w * uFlash.w, 0., q); }`;
const HEAD_V = `attribute vec4 aCol; attribute vec4 aMat; attribute vec4 aLight; varying vec4 vC; varying vec4 vM; varying vec3 vL; varying vec3 vP; varying vec3 vN2; varying vec2 vS;`;

/** Shared by everything that came out of the model tools. */
function patch(m: THREE.MeshStandardMaterial, kit: Kit, kind: "yard" | "kit", extra: Record<string, THREE.IUniform>): void {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tSigns: { value: kit.signs }, tGrime: { value: kit.grime }, uTime: U.time, uFlash: U.flash, uFlashCol: U.flashCol, uRain: U.rain }, extra);
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${HEAD_V}`)
      .replace("#include <fog_vertex>", `#include <fog_vertex>
        vC = aCol; vM = aMat; vL = aLight.rgb * aLight.rgb * 4.; vS = uv;
        #ifdef USE_INSTANCING
          mat4 mw = modelMatrix * instanceMatrix;
        #else
          mat4 mw = modelMatrix;
        #endif
        vP = (mw * vec4(transformed, 1.)).xyz; vN2 = normalize(mat3(mw) * objectNormal);`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec4 vC; varying vec4 vM; varying vec3 vL; varying vec3 vP; varying vec3 vN2; varying vec2 vS;
      uniform sampler2D tSigns, tGrime; uniform float uTime, uRain; ${FLASH}
      ${kind === "kit" ? "uniform vec3 uTeam, uAmb, uLampDir, uLampCol, uHit; uniform float uGlow;" : ""}
      vec3 lin(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }`)
      .replace("#include <color_fragment>", `
        vec4 sg = texture2D(tSigns, vS); vec3 alb = lin(vC.rgb);
        ${kind === "yard" ? `
        vec3 an = abs(vN2); vec2 gu = an.y > .6 ? vP.xz : an.x > an.z ? vP.zy : vP.xy;
        vec3 gr = texture2D(tGrime, gu * .23).rgb; float tone = texture2D(tGrime, gu * .061 + .3).r;
        alb *= .62 + .5 * gr.r + .35 * (tone - .5); alb *= an.y > .6 ? 1. : .72 + .56 * gr.b;
        float rust = gr.g * step(.12, vM.g) * .85; alb = mix(alb, vec3(.10, .038, .014), rust);` : "float rust = 0.;"}
        alb = mix(alb, sg.rgb, sg.a * (1. - vM.b * step(.5, 1. - vC.a) * 0.));
        ${kind === "kit" ? "alb = mix(uTeam * .55, alb, vC.a);" : ""}
        diffuseColor.rgb = alb;`)
      .replace("#include <roughnessmap_fragment>", `float up = smoothstep(.55, .95, vN2.y) * uRain; float roughnessFactor = mix(clamp(vM.r + rust * .4, .05, 1.), .16, up * ${kind === "yard" ? ".62 * (.5 + gr.r)" : ".45"});`)
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vM.g * (1. - rust) * .8;")
      .replace("#include <emissivemap_fragment>", kind === "yard"
        ? `totalEmissiveRadiance += step(.3, vM.b) * vM.b * (sg.a > .5 ? pow(sg.rgb, vec3(1.35)) * 3.4 : lin(vC.rgb) * 5.);`
        : `totalEmissiveRadiance += vM.b > .75 ? uTeam * uGlow : vM.b > .3 ? lin(vC.rgb) * 2.5 : vec3(0.); totalEmissiveRadiance += uHit;`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        ${kind === "yard" ? "vec3 bk = vL / (1. + vL * .3);" : "vec3 bk = uAmb * (.42 + .4 * vN2.y) + uLampCol * max(dot(vN2, uLampDir) * .75 + .25, 0.);"}
        bk += flashAt(vP, vN2);
        reflectedLight.indirectDiffuse += bk * diffuseColor.rgb * (1. - metalnessFactor * .7);
        { float fr = .04 + .5 * pow(1. - max(dot(normalize(vViewPosition), normal), 0.), 4.);
          reflectedLight.indirectSpecular += bk * (fr + metalnessFactor * .22) * (1. - roughnessFactor) * 1.1; }`);
  };
  m.customProgramCacheKey = () => kind;
}

export function yardMaterial(kit: Kit): THREE.MeshStandardMaterial { const m = new THREE.MeshStandardMaterial({ envMapIntensity: 0.55 }); patch(m, kit, "yard", {}); return m; }
export interface Skin { mat: THREE.MeshStandardMaterial; team: THREE.Color; amb: THREE.Color; lampDir: THREE.Vector3; lampCol: THREE.Color; hit: THREE.Color; glow: { value: number } }
export function kitMaterial(kit: Kit, team: THREE.Color): Skin {
  const mat = new THREE.MeshStandardMaterial({ envMapIntensity: 0.8 }), s: Skin = { mat, team, amb: new THREE.Color(0.1, 0.12, 0.16), lampDir: new THREE.Vector3(0, 1, 0), lampCol: new THREE.Color(), hit: new THREE.Color(0, 0, 0), glow: { value: 3.2 } };
  patch(mat, kit, "kit", { uTeam: { value: s.team }, uAmb: { value: s.amb }, uLampDir: { value: s.lampDir }, uLampCol: { value: s.lampCol }, uHit: { value: s.hit }, uGlow: s.glow }); return s;
}

export function groundMaterial(kit: Kit): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, envMapIntensity: 0.25 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tLight: { value: kit.light }, tGround: { value: kit.ground }, tAsp: { value: kit.asphalt }, tGrime: { value: kit.grime }, uTime: U.time, uMirror: U.mirror, uMirrorMat: U.mirrorMat, uMirrorOn: U.mirrorOn, uMirrorLod: U.mirrorLod, uFlash: U.flash, uFlashCol: U.flashCol, uRain: U.rain });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform mat4 uMirrorMat; varying vec4 vR; varying vec3 vP;").replace("#include <fog_vertex>", "#include <fog_vertex>\nvP = (modelMatrix * vec4(transformed, 1.)).xyz; vR = uMirrorMat * vec4(vP, 1.);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec4 vR; varying vec3 vP; uniform sampler2D tLight, tGround, tAsp, tGrime, uMirror; uniform float uTime, uMirrorOn, uMirrorLod, uRain; ${FLASH}
      float pud, dry; vec3 gn; vec3 gLight;
      vec2 h22(vec2 p) { vec3 a = fract(p.xyx * vec3(.1031, .1030, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
      // rings left by drops: one drop per cell, each on its own clock
      vec2 rings(vec2 p) { vec2 r = vec2(0.); for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 2.3 : 3.7) + float(k) * 7.3, c = floor(q); vec2 h = h22(c + float(k) * 31.); float t = fract(uTime * (1.1 + h.x * .7) + h.y); vec2 h2 = h22(c + floor(uTime * (1.1 + h.x * .7) + h.y) * 3.17); vec2 d = q - c - .3 - h2 * .4; float l = length(d); r += d / (l + .001) * sin((l - t * .42) * 46.) * exp(-abs(l - t * .42) * 22.) * (1. - t) * step(.35, h2.y); } return r; }`)
      .replace("#include <color_fragment>", `
        vec2 gu = (vP.xz + vec2(${BX}., ${BZ}.)) / vec2(${BX * 2}., ${BZ * 2}.); vec2 fu = vec2(gu.x, 1. - gu.y);
        vec4 gm = texture2D(tGround, fu); vec3 as = texture2D(tAsp, vP.xz * .42).rgb; float big = texture2D(tGrime, vP.xz * .047).r, mid = texture2D(tGrime, vP.xz * .19).r;
        dry = gm.b; float hgt = as.r * .5 + mid * .35; pud = smoothstep(.60, .70, gm.r + (hgt - .42) * -.16) * (1. - dry) * uRain;
        float damp = (1. - dry) * uRain * smoothstep(.28, .62, gm.r);
        vec3 alb = vec3(.074, .077, .083) * (.35 + 1.3 * as.r) * (.6 + .8 * big); alb = mix(alb, vec3(.15, .14, .125) * (.55 + .4 * big + .5 * mid) * (.8 + .4 * as.r), dry);
        alb = mix(alb, vec3(.5, .5, .47) * (.55 + .6 * mid), gm.g * smoothstep(.2, .55, as.r + .1) * .75);
        alb *= mix(1., .55, damp); alb *= mix(1., .45, pud);
        // joints between the slabs of the shed floor
        vec2 jt = abs(fract(vP.xz / 2.2) - .5); alb *= 1. - dry * .55 * smoothstep(.494, .499, max(jt.x, jt.y));
        diffuseColor.rgb = alb;
        gLight = texture2D(tLight, fu).rgb; gLight *= gLight * 4.; gLight += (h22(gl_FragCoord.xy).x - .5) * .006;
        gn = vec3((as.gb - .5) * mix(.8, .4, dry) * (1. - pud), 1.); vec2 rp = pud > .02 ? rings(vP.xz) * pud : vec2(0.);
        gn = normalize(vec3(gn.x + rp.x * .5, 1., gn.y + rp.y * .5));`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(.7, .52, damp), .2, pud); roughnessFactor = mix(roughnessFactor, .7, dry);")
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(gn, 0.)).xyz);")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        vec3 bk = gLight * (.75 + .25 * gn.y + (as.r - .5) * .3) + flashAt(vP, gn);
        reflectedLight.indirectDiffuse += bk * diffuseColor.rgb;
        if (uMirrorOn > .5) {
          vec2 ru = vR.xy / vR.w + gn.xz * mix(.05, .07, pud);
          float rl = mix(uMirrorLod, .0, pud); vec3 rf = textureLod(uMirror, ru, rl).rgb;
          if (pud < .9) rf = mix(rf, (textureLod(uMirror, ru + vec2(0., .03), rl).rgb + textureLod(uMirror, ru + vec2(0., .07), rl).rgb + rf) / 3., 1. - pud);
          float k = mix(mix(.10, .24, damp), .62, pud) * (1. - dry * .75); reflectedLight.indirectSpecular += rf * k; reflectedLight.indirectDiffuse *= 1. - k * .55;
        } else reflectedLight.indirectSpecular += bk * mix(.03, .22, pud);`);
  };
  return m;
}
