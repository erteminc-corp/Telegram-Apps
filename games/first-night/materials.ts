import * as THREE from "three";
import * as tex from "./textures";
import type { CityMaterials } from "./city";

/** Uniforms shared by every shader in the game. */
export const U = {
  uTime: { value: 0 }, uRain: { value: 0.5 }, uFlash: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0.3) },
  uNoise: { value: null as THREE.Texture | null },
  uLamps: { value: [] as THREE.Vector4[] }, uLampCol: { value: new THREE.Color(1, 0.56, 0.24) },
  uHeadPos: { value: new THREE.Vector3() }, uHeadDir: { value: new THREE.Vector3(0, 0, 1) }, uHead: { value: 1 },
  uAmb: { value: new THREE.Color(0.1, 0.12, 0.17) },
  // the same lamps in view space, for the cheap light loop below
  uLampV: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uLampN: { value: 6 }, uDownV: { value: new THREE.Vector3(0, -1, 0) }, uPtV: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uPtC: { value: [new THREE.Color(0xff2010), new THREE.Color(0xffe2c0)] }, uFar: { value: 70 },
  uWallC: { value: null as THREE.Texture | null }, uWallN: { value: null as THREE.Texture | null },
  uGrime: { value: 0.2 }, uBlood: { value: 0 },
};
// Street lamps are lit by one compact loop instead of full spot lights: much cheaper per pixel.
THREE.ShaderChunk.lights_pars_begin += /* glsl */ `
uniform vec4 uLampV[6]; uniform int uLampN; uniform vec3 uDownV;
#define LAMPC vec3(1.,.36,.09)
uniform vec4 uPtV[2]; uniform vec3 uPtC[2];
float ggx(vec3 L,vec3 V,vec3 N,float r){ vec3 H=normalize(L+V); float nh=max(0.,dot(N,H)),lh=max(.15,dot(L,H)),a=max(r*r,.004),d=nh*nh*(a*a-1.)+1.; return a*a/(d*d*lh*lh*(r*4.+2.))*.31831; }
`;
THREE.ShaderChunk.lights_fragment_end += /* glsl */ `
{
  vec3 dl=vec3(0.),sl=vec3(0.);
  for(int i=0;i<6;i++){ if(i>=uLampN) break; vec3 L=uLampV[i].xyz-geometryPosition; float d2=dot(L,L); if(d2>361.||uLampV[i].w<=0.) continue; float id=inversesqrt(d2); L*=id; float nl=dot(geometryNormal,L); if(nl<=0.) continue;
    float w=d2/361.; w=1.-w*w; float k=nl*uLampV[i].w*w*w*id*sqrt(sqrt(id))*smoothstep(.34,.98,-dot(L,uDownV)); dl+=LAMPC*k;
    #ifdef STANDARD
      sl+=LAMPC*k*ggx(L,geometryViewDir,geometryNormal,material.roughness);
    #endif
  }
  for(int i=0;i<2;i++){ vec3 L=uPtV[i].xyz-geometryPosition; float d2=dot(L,L); if(d2>150.) continue; float id=inversesqrt(d2); L*=id; float nl=dot(geometryNormal,L); if(nl<=0.) continue; float w=1.-d2/150.; float k=nl*uPtV[i].w*w*w*id*sqrt(id); dl+=uPtC[i]*k;
    #ifdef STANDARD
      sl+=uPtC[i]*k*ggx(L,geometryViewDir,geometryNormal,material.roughness);
    #endif
  }
  #ifdef STANDARD
    reflectedLight.directDiffuse+=dl*material.diffuseContribution*RECIPROCAL_PI; reflectedLight.directSpecular+=min(sl*material.specularColorBlended,vec3(12.));
  #else
    reflectedLight.directDiffuse+=dl*material.diffuseColor*RECIPROCAL_PI;
  #endif
}`;
export const PUDDLE = /* glsl */ `
uniform sampler2D uNoise; uniform float uTime, uRain;
float puddleMask(vec2 p){
  float a=texture2D(uNoise,p*.021).r*.62+texture2D(uNoise,p*.083+.37).g*.38;
  return smoothstep(.535,.60,a);
}
vec2 rippleLayer(vec2 p,float s,float seed){
  vec2 c=floor(p*s),f=fract(p*s)-.5; vec4 h=textureLod(uNoise,(c+seed)*vec2(.0391,.0547),0.); float t=fract(uTime*(1.1+h.x*.5)+h.y*7.);
  vec2 d=f-(h.zw-.5)*.5; float l=length(d),r=t*.5; float w=sin((l-r)*48.)*smoothstep(.09,.0,abs(l-r))*(1.-t)*step(.0,h.x+uRain-.45);
  return d/max(l,1e-3)*w;
}
vec2 ripples(vec2 p){ return (rippleLayer(p,2.6,0.)+rippleLayer(p+.31,3.7,11.)+rippleLayer(p+.73,5.1,23.))*(.35+uRain); }
`;
type Patch = (s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => void;
export function patch(m: THREE.Material, key: string, fn: Patch) {
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); fn(s); }; m.customProgramCacheKey = () => key; return m;
}
/** Plain materials only need the shared uniforms. */
export const lit = <T extends THREE.Material>(m: T): T => { patch(m, "lit", () => {}); return m; };
const worldPos: Patch = (s) => {
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz; vWN=normalize(mat3(modelMatrix)*normal);");
  s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;\n" + PUDDLE);
};

/** Wet ground: puddles from world position, ripples from rain. */
function wetGround(t: tex.Tex, key: string, tile: number, puddles: number, base: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, vertexColors: key === "paving", roughness: 0.6, metalness: 0, envMapIntensity: 0.9 });
  return patch(m, key, (s) => {
    worldPos(s);
    s.fragmentShader = s.fragmentShader
      .replace("#include <map_fragment>", `vec2 gp=vWP.xz; float flatG=step(.8,vWN.y); float pud=puddleMask(gp)*${puddles.toFixed(2)}*flatG; vec4 gn=texture2D(uNoise,gp*.043);
        vec3 gc=texture2D(map,gp/${tile.toFixed(2)}).rgb; gc*=.72+.55*gn.b; diffuseColor.rgb*=gc*${base.toFixed(2)}*mix(1.,.42,pud);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(mix(.62,.34,uRain*.7+gn.g*.3),.035,pud);")
      .replace("#include <normal_fragment_maps>", `vec3 gN=texture2D(normalMap,gp/${tile.toFixed(2)}).xyz*2.-1.; vec2 gr=pud>.02?ripples(gp)*pud*.22:vec2(0.); vec2 gs=mix(gN.xy*.3,gr,pud);
        if(flatG>.5){ vec3 wn=normalize(vec3(gs.x,1.,gs.y)); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); }`);
  }) as THREE.MeshStandardMaterial;
}

export function cityMaterials() {
  const br = tex.brick(), pl = tex.plaster(), co = tex.concrete(), as = tex.asphalt(), pv = tex.paving(); U.uNoise.value = tex.noise();
  const stack = (k: "map" | "normalMap") => { const l = [br, pl, co].map((t) => t[k].image.data as Uint8Array), d = new Uint8Array(l[0]!.length * 3); l.forEach((x, i) => d.set(x, i * l[0]!.length)); const t = new THREE.DataArrayTexture(d, br[k].image.width, br[k].image.height, 3); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = br[k].colorSpace; t.needsUpdate = true; return t; };
  U.uWallC.value = stack("map"); U.uWallN.value = stack("normalMap");
  // brick, plaster and concrete share one material: the layer number sits in the vertex colour's alpha
  const wall = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), "wall", (s) => {
    worldPos(s); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vWuv;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWuv=uv;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vWuv; uniform sampler2DArray uWallC,uWallN;").replace("#include <color_fragment>", `vec3 wq=vec3(vWuv,floor(vColor.a*255.+.5)); diffuseColor.rgb*=vColor.rgb*texture(uWallC,wq).rgb;
      vec2 wuv=vec2(vWP.x+vWP.z,vWP.y); float st=texture2D(uNoise,wuv*vec2(.21,.012)).g; float damp=smoothstep(2.6,.0,vWP.y+texture2D(uNoise,wuv*.06).r*2.-1.); diffuseColor.rgb*=mix(1.,.55,smoothstep(.45,.8,st)*.7)*mix(1.,.55,damp);`)
      .replace("#include <normal_fragment_maps>", "{ vec2 wn=texture(uWallN,wq).xy*2.-1.; vec3 up=viewMatrix[1].xyz, tg=cross(up,normal); normal=normalize(normal+tg*wn.x*.85+up*wn.y*.85*step(.1,dot(tg,tg))); }");
  });
  const glass = patch(new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.06, metalness: 0.0, envMapIntensity: 1.5, vertexColors: true }), "glass", (s) => {
    worldPos(s);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vGuv;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGuv=uv;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vGuv;").replace("#include <color_fragment>", "")
      .replace("#include <emissivemap_fragment>", `{
        float sd=vColor.r,lit=vColor.g,sh=vColor.b; vec2 q=vGuv; float fl=1.; if(sd>.86) fl=.35+.65*step(.32,texture2D(uNoise,vec2(uTime*.7+sd*9.,sd)).a);
        vec3 V=normalize(cameraPosition-vWP); float side=dot(V,cross(vec3(0.,1.,0.),vWN)); vec2 p=q-vec2(side*.25,V.y*.18);
        vec3 warm=mix(vec3(1.,.55,.22),mix(vec3(1.,.82,.55),vec3(.55,.75,1.),step(.75,sd)),fract(sd*7.));
        float room=.35+.65*smoothstep(1.2,.0,length(p-vec2(.5,.75))); float cur=smoothstep(.0,.03,abs(q.x-.5)-(.18+.24*fract(sd*13.))); float fold=.62+.38*sin(q.x*70.+sd*20.);
        vec2 sc=vec2(p.x*26.,p.y*5.); vec2 ci=floor(sc); vec4 it=textureLod(uNoise,(ci+sd*90.)*vec2(.137,.211),0.); float goods=step(fract(sc.y),.25+.55*it.r)*step(.12,fract(sc.x))*step(p.y,.78); vec3 gcol=mix(vec3(1.),vec3(it.g,it.b,it.a)*1.3,.75); float shelf=mix(1.,.30,goods)*(1.-.75*step(.92,fract(sc.y))*step(p.y,.8)); warm=mix(warm,warm*gcol,goods*sh); float body=room*mix(1.,.42*fold,cur);
        float man=step(.9,fract(sd*31.))*smoothstep(.10,.08,length((p-vec2(.5+.2*sin(uTime*.6+sd*30.),.42))*vec2(1.,.55))); body*=1.-.85*man;
        totalEmissiveRadiance+=warm*lit*fl*mix(body*.95,shelf*room*.85,sh); }`);
  });
  const detail = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), "detail", (s) => { worldPos(s); s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\nfloat dn=texture2D(uNoise,(vWP.xz+vWP.y*.7)*.9).b; diffuseColor.rgb*=.7+.6*dn;"); });
  // thin bars, pipes and frames, only drawn close by; alpha 0 marks bare metal that rusts
  const near = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), "near", (s) => { worldPos(s); s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", `float mt=step(vColor.a,.5); diffuseColor.rgb*=vColor.rgb; float dn=texture2D(uNoise,vec2(vWP.x+vWP.z,vWP.y*.6+vWP.z*.3)*.8).r; diffuseColor.rgb=mix(diffuseColor.rgb*(.7+.6*dn),mix(diffuseColor.rgb*.43,vec3(.16,.07,.03),smoothstep(.62,.78,dn)*.8),mt);`); });
  const st = tex.signs(), sign = patch(new THREE.MeshLambertMaterial({ map: st, vertexColors: true }), "sign", (s) => {
    worldPos(s); s.fragmentShader = s.fragmentShader.replace("#include <emissivemap_fragment>", "{ float k=vColor.r; float fk=fract(floor(vWP.x*.7)*.37+floor(vWP.z*.7)*.73); if(fk>.7) k*=.25+.75*step(.35,texture2D(uNoise,vec2(uTime*.9+fk*5.,fk)).a); totalEmissiveRadiance+=texture2D(map,vMapUv).rgb*k*2.4; }"); });
  const paving = wetGround(pv, "paving", 3, 0.55, 0.62), road = wetGround(as, "road", 1.7, 1, 0.5);
  const paint = patch(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }), "paint", (s) => { worldPos(s); s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a=.75*smoothstep(.35,.62,texture2D(uNoise,vWP.xz*.31).b*.6+texture2D(uNoise,vWP.xz*1.7).a*.4)*(1.-.75*puddleMask(vWP.xz));"); });
  const shadow = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }); shadow.shadowSide = THREE.DoubleSide;
  const mats: CityMaterials = { wall, near, detail, glass, sign, paving, paint, shadow };
  return { mats, road, shiny: [glass, paving, road] as THREE.MeshStandardMaterial[] };
}

export const SKY = /* glsl */ `uniform float uFlash; uniform vec3 uBolt; uniform float uBoltSeed,uBoltOn;
vec3 skyCol(vec3 d){ float h=d.y; float w=pow(max(0.,dot(normalize(d.xz+1e-4),normalize(vec2(-.6,-.8)))),2.);
        vec3 c=mix(vec3(.060,.075,.115),vec3(.018,.026,.050),smoothstep(.0,.7,h)); c+=mix(vec3(.050,.034,.045),vec3(.46,.17,.060),w)*exp(-max(h,0.)*5.5);
        vec2 q=d.xz/(max(h,.0)+.22); float n=textureLod(uNoise,q*.055+uTime*.0011,0.).r*.6+textureLod(uNoise,q*.15-uTime*.0016,0.).g*.3+textureLod(uNoise,q*.42,0.).b*.1; float cl=smoothstep(.36,.68,n);
        c=mix(c,c*.32+vec3(.016,.018,.024),cl*smoothstep(-.02,.2,h)); c+=vec3(.24,.085,.045)*w*smoothstep(.45,.62,n)*(1.-cl*.6)*exp(-max(h,0.)*3.5);
        float bd=max(0.,dot(d,uBolt)); c+=vec3(.55,.62,.85)*uFlash*(.25+.9*pow(bd,6.))*(.35+.9*cl);
        if(uBoltOn>0.){ vec3 r=normalize(cross(vec3(0.,1.,0.),uBolt)); float x=dot(d,r),y=h; float j=(textureLod(uNoise,vec2(y*.8+uBoltSeed,.3),0.).r-.5)*.42+(textureLod(uNoise,vec2(y*1.6+uBoltSeed,.7),0.).a-.5)*.045; float j2=j+(textureLod(uNoise,vec2(y*2.+uBoltSeed*2.,.1),0.).g-.5)*.3*smoothstep(.45,.1,y);
          float l=.0016/abs(x-j)+.0006/abs(x-j2)*step(y,.45); c+=vec3(.7,.8,1.)*min(l,6.)*step(0.,dot(d,uBolt))*smoothstep(.75,.6,y)*uBoltOn; } return c; }`;
/** Dusk skyline baked once into the reflection map. */
export function skylineMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uBolt: BOLT.dir, uBoltSeed: BOLT.seed, uBoltOn: BOLT.on }, side: THREE.BackSide, depthWrite: false, toneMapped: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform sampler2D uNoise; uniform float uTime,uRain; ${SKY} void main(){ vec3 d=normalize(vD); float h=d.y; vec3 c=skyCol(d); float a=atan(d.z,d.x); float bh=.16+.22*floor(fract(sin(floor(a*4.)*12.9)*43758.5)*4.)/4.; if(h<bh){ c=vec3(.018,.019,.022); vec2 g=vec2(a*22.,h*26.); vec2 id=floor(g); float rn=fract(sin(dot(id,vec2(12.9,78.2)))*43758.5); if(rn>.8&&h>.02) c+=vec3(.9,.45,.16)*.55*step(.25,fract(g.x))*step(.3,fract(g.y)); } if(h<0.) c=vec3(.016,.017,.020); float lm=step(.985,cos(a*5.))*smoothstep(.035,.0,abs(h-.32)); c+=vec3(1.,.55,.22)*lm*9.; gl_FragColor=vec4(c,1.); }`,
  });
}
export const BOLT = { dir: { value: new THREE.Vector3(0, 0.4, 1).normalize() }, seed: { value: 0 }, on: { value: 0 } };

type Part = { c: number; r: number; m?: number; e?: number; ei?: number; dirt?: 1 };
const CAR: Record<string, Part> = {
  paint: { c: 0x65764c, r: 0.27, m: 0.2, dirt: 1 }, trim: { c: 0x141516, r: 0.62, dirt: 1 }, steel: { c: 0x3a3c3f, r: 0.38, m: 0.75, dirt: 1 }, chrome: { c: 0xaeb2b6, r: 0.16, m: 1 }, glass: { c: 0x0c1112, r: 0.03 },
  lamp: { c: 0xd8dcd8, r: 0.1, e: 0xfff0d0, ei: 7 }, tail: { c: 0x5a0605, r: 0.2, e: 0xff1208, ei: 1.6 }, amber: { c: 0xa04a08, r: 0.2, e: 0xff7a10, ei: 0.25 }, tire: { c: 0x131314, r: 0.78, dirt: 1 }, fabric: { c: 0x3a3026, r: 0.95 },
  canvas: { c: 0x5a4d32, r: 0.95, dirt: 1 }, red: { c: 0x7a1410, r: 0.45, dirt: 1 }, led: { c: 0xffffff, r: 0.2, e: 0xdfeaff, ei: 1.2 }, plate: { c: 0xb8b8b0, r: 0.5, dirt: 1 }, dark: { c: 0x0c0c0d, r: 0.75 },
};
/** The whole car is one draw call: each vertex carries the number of its part, the look comes from uniform arrays. */
export function carMaterial(names: readonly string[]) {
  const C = names.map((n) => { const p = CAR[n]!, c = new THREE.Color(p.c); return new THREE.Vector4(c.r, c.g, c.b, p.r); }), base = names.map((n) => new THREE.Color(CAR[n]!.e ?? 0)), E = names.map((n, i) => { const p = CAR[n]!, c = base[i]!, k = p.ei ?? 0; return new THREE.Vector4(c.r * k, c.g * k, c.b * k, p.m ?? 0); }), D = names.map((n) => CAR[n]!.dirt ?? 0);
  const body = patch(new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 1.35 }), "car", (s) => {
    Object.assign(s.uniforms, { uCarC: { value: C }, uCarE: { value: E }, uCarD: { value: D } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOP=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vOP; uniform sampler2D uNoise; uniform float uGrime,uBlood; uniform vec4 uCarC[${names.length}],uCarE[${names.length}]; uniform float uCarD[${names.length}];`)
      .replace("#include <color_fragment>", `int mi=int(vColor.a*255.+.5); vec4 cc=uCarC[mi],ce=uCarE[mi]; float cd=uCarD[mi]; diffuseColor.rgb=cc.rgb*vColor.rgb;
        vec2 du=vec2(vOP.z+vOP.x*.6,vOP.y*1.1); float dn=texture2D(uNoise,du*.45).r*.6+texture2D(uNoise,du*1.9).b*.4; float mud=smoothstep(.35,.75,dn+(.75-vOP.y)*.55-.12+uGrime*.2)*cd;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.044,.032),mud*.85); float bl=smoothstep(.60,.64,texture2D(uNoise,du*.8+vOP.x).g*.55+texture2D(uNoise,du*3.1).a*.45+(vOP.z*.10+.02)+uBlood*.16-.12)*step(.01,uBlood)*cd; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.004,.004),bl*.92);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(mix(cc.a,.85,mud),.18,bl);").replace("#include <metalnessmap_fragment>", "float metalnessFactor=ce.a*(1.-mud);").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=ce.rgb;");
  }) as THREE.MeshStandardMaterial;
  const glass = lit(new THREE.MeshStandardMaterial({ color: 0x0c1112, roughness: 0.03, transparent: true, opacity: 0.62, envMapIntensity: 2.2, side: THREE.DoubleSide }));
  return { body, glass, glow: (n: string, k: number) => { const i = names.indexOf(n), c = base[i]!; E[i]!.set(c.r * k, c.g * k, c.b * k, E[i]!.w); } };
}
