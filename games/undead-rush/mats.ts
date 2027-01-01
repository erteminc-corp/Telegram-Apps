// One look for everything: light is painted into a map of the city once, so the plain picture needs no lamps, no shadow
// maps and no passes over the finished frame. Cost per pixel on the low level: two to four texture reads.
// Better machines switch more on with looks(): moon shadows, shadows from the head lamps, relief, mirrors in the wet.
import * as THREE from "three";
import { HALF } from "./map";
import { SKIN_GLSL } from "./skins";

/** Scale of the moon shadow heights kept in the alpha of uEmit: 0 is MOON_0 metres below zero, 255 is MOON_H above that. */
export const MOON_H = 45,
  MOON_0 = 10;

export const U = {
  uLight: { value: null as THREE.Texture | null },
  uEmit: { value: null as THREE.Texture | null },
  uTex: { value: null as THREE.DataArrayTexture | null },
  uTime: { value: 0 },
  uEye: { value: new THREE.Vector3() },
  uLamp: { value: new THREE.Vector3() },
  uDir: { value: new THREE.Vector3(0, 0, 1) },
  uOn: { value: 1 },
  uFlash: { value: new THREE.Vector4(0, 0, 0, 0) },
  uFlashC: { value: new THREE.Color(1, 0.7, 0.3) },
  uFire: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
  uBrake: { value: new THREE.Vector4() },
  uFog: { value: new THREE.Color(0.03, 0.036, 0.047) },
  uFar: { value: 150 },
  uGain: { value: 1 },
  uMist: { value: 1 },
  uWet: { value: 0 },
  uGloom: { value: 0 },
  uRain: { value: 0 },
  uBolt: { value: 0 },
  uShad: { value: null as THREE.Texture | null },
  uShadM: { value: new THREE.Matrix4() },
  uHist: { value: null as THREE.Texture | null },
  uHistM: { value: new THREE.Matrix4() },
  uHistOn: { value: 0 },
};
export const LIGHT = /* glsl */ `
precision highp float; precision highp sampler2DArray;
uniform sampler2D uLight,uEmit; uniform sampler2DArray uTex; uniform vec3 uEye,uLamp,uDir,uFog,uFlashC; uniform vec4 uFlash,uBrake,uFire[4]; uniform float uTime,uOn,uFar,uGain,uMist,uWet,uGloom,uRain,uBolt;
#ifndef NOBRAKE
#define NOBRAKE 1.
#endif
const float SPAN=${(HALF * 2).toFixed(1)};
vec4 lamps(vec2 p){ vec4 t=texture(uLight,p/SPAN+.5); t.rgb*=t.rgb*3.2; return t; }
#ifdef MOON
// alpha of uEmit: how high above this spot the shadow of the houses reaches
float moonlit(vec3 p,vec3 n){ return smoothstep(-.8,.5,p.y-texture(uEmit,(p.xz+n.xz*1.1)/SPAN+.5).a*${MOON_H.toFixed(1)}+${MOON_0.toFixed(1)}); }
#endif
#ifdef SHADE
uniform highp sampler2DShadow uShad; uniform mat4 uShadM;
/** 1 where the head lamps reach, 0 behind something. Outside of the shadow picture everything is lit. */
float headShade(vec3 p,vec3 n){ vec4 q=uShadM*vec4(p+n*(.05+.003*distance(p,uLamp)),1.); if(q.w<.5) return 1.; vec3 s=q.xyz/q.w; if(max(abs(s.x),abs(s.y))>.99||s.z>1.) return 1.; s=s*.5+.5; vec2 t=SHADE;
#ifdef SOFT
  t*=1.25; float k=(${[-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `texture(uShad,vec3(s.xy+t*vec2(${i},${j}),s.z))`)).join("+")})/9.;
#else
  float k=(texture(uShad,vec3(s.xy+t*vec2(-.6,-.6),s.z))+texture(uShad,vec3(s.xy+t*vec2(.6,-.6),s.z))+texture(uShad,vec3(s.xy+t*vec2(-.6,.6),s.z))+texture(uShad,vec3(s.xy+t*vec2(.6,.6),s.z)))*.25;
#endif
  return k; }
#endif
#ifdef BUMP
/** Relief from the picture itself: light parts stand out. h: brightness here, k: depth in metres. */
vec3 relief(vec3 n,vec3 p,vec2 uv,float layer,float h,float k){ k*=smoothstep(38.,10.,distance(p,uEye)); vec3 px=dFdx(p),py=dFdy(p); vec2 ux=dFdx(uv),uy=dFdy(uv); const vec3 W=vec3(.33);
  float hx=dot(texture(uTex,vec3(uv+ux,layer)).rgb,W)-h, hy=dot(texture(uTex,vec3(uv+uy,layer)).rgb,W)-h; vec3 a=cross(py,n),b=cross(n,px); float det=dot(px,a); return normalize(abs(det)*n-k*sign(det)*(hx*a+hy*b)+n*1e-9); }
#endif
#ifdef MIRROR
uniform sampler2D uHist; uniform mat4 uHistM; uniform float uHistOn;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
/** Looks for what a ray from the ground meets in the last frame. Alpha says how sure the answer is. */
vec4 mirror(vec3 p,vec3 r){ if(uHistOn<.5) return vec4(0.); float st=.30,t=.15+st*ign(gl_FragCoord.xy+fract(uTime)*17.),was=0.; 
  for(int i=0;i<20;i++){ vec4 c=uHistM*vec4(p+r*t,1.); if(c.w<.4) break; vec2 s=c.xy/c.w*.5+.5; if(s.x<0.||s.x>1.||s.y<0.||s.y>1.) break; float d=c.w-textureLod(uHist,s,0.).a;
    if(d>0.&&d<st*1.3+.35){ float a=was,b=t; for(int j=0;j<4;j++){ float m=(a+b)*.5; c=uHistM*vec4(p+r*m,1.); s=c.xy/c.w*.5+.5; if(c.w>textureLod(uHist,s,0.).a) b=m; else a=m; }
      vec3 o=textureLod(uHist,s,0.).rgb; o=pow(o,vec3(2.2)); o*=.55+.9*o; vec2 e=smoothstep(vec2(0.),vec2(.07,.10),s)*smoothstep(vec2(0.),vec2(.07,.02),1.-s); return vec4(o,e.x*e.y*smoothstep(60.,25.,t)); }
    was=t; t+=st; st*=1.21; } return vec4(0.); }
#endif
// g: height above the street
vec3 shine(vec3 p,vec3 n,float g){
  vec4 m=lamps(p.xz+n.xz*1.3); float up=exp(-max(0.,g-3.2)*.23);
  vec3 l=m.rgb*up*(.62+.38*max(n.y,0.)+.22*max(-n.y,0.));
  l+=vec3(.115,.135,.185)*(.62+.38*n.y)*mix(.45,1.,m.a)*(.8+.2*smoothstep(0.,14.,g)); 
#ifdef MOON
  l+=vec3(.15,.185,.25)*max(0.,dot(n,vec3(-.45,.6,.66)))*mix(2.5*moonlit(p,n),.62*mix(.5,1.,m.a),.12+.68*uGloom);
#else
  l+=vec3(.15,.185,.25)*max(0.,dot(n,vec3(-.45,.6,.66)))*mix(.5,1.,m.a)*(1.-.45*uGloom);
#endif
  l+=uBolt*vec3(.50,.58,.80)*(.25+max(0.,dot(n,vec3(-.45,.6,.66))));
  l+=vec3(.16,.062,.022)*max(0.,dot(n.xz,vec2(.8,-.6)))*smoothstep(0.,16.,g);
  vec3 d=p-uLamp; float r=length(d); d/=max(r,.1); float c=dot(d,uDir), cone=smoothstep(.80,.972,c)*.55+smoothstep(.93,.995,c);
#ifdef SHADE
  if(cone>.004&&r<62.) cone*=headShade(p,n);
#endif
  l+=vec3(1.,.86,.62)*cone*uOn*4.6/(1.+r*r*.0105)*smoothstep(62.,20.,r)*(.42+.58*clamp(-dot(n,d)*1.5,0.,1.));
  vec3 f=uFlash.xyz-p; float q=dot(f,f); l+=uFlashC*uFlash.w/(1.+q*.16)*(.35+.65*clamp(dot(n,f)/sqrt(q+.01),0.,1.));
  for(int i=0;i<4;i++){ vec3 h=uFire[i].xyz-p; float z=dot(h,h); l+=vec3(1.7,.66,.18)*uFire[i].w/(1.+z*.055)*smoothstep(330.,60.,z)*(.4+.6*clamp(dot(n,h)/sqrt(z+.01),0.,1.)); }
  vec3 b=uBrake.xyz-p; l+=vec3(1.,.06,.03)*uBrake.w*NOBRAKE/(1.+dot(b,b)*.35); return l; }
vec3 tone(vec3 c){ c*=1.25*uGain; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); float y=dot(c,vec3(.3,.6,.1)); c=mix(vec3(y),c,1.1); c=mix(c*vec3(.93,1.,1.05),c,smoothstep(0.,.35,y)); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
vec3 finishSky(vec3 c){ return tone(c); }
// Haze: thin near the eye, complete where drawing stops, and the colour of the sky behind it.
vec3 haze(vec2 d){ float e=max(0.,dot(normalize(d+1e-4),vec2(.8,-.6))); return uFog+vec3(.125,.044,.014)*e*e*(1.-.55*uGloom)+uBolt*vec3(.07,.08,.11); }
// The sky without its clouds, so that roofs far away melt into what is behind them.
vec3 dusk(vec3 d){ float e=max(0.,dot(normalize(d.xz+1e-4),vec2(.8,-.6))); return mix(haze(d.xz),vec3(.021,.026,.039)+vec3(.36,.11,.026)*exp(-max(d.y,0.)*6.5)*(.10+.9*e*e)*(1.-.55*uGloom),smoothstep(0.,.20,d.y)*(1.-.6*clamp(uMist-1.,0.,1.))); }
// Steps between detail levels and newcomers dissolve instead of popping. F: 1..15 shows that share, 17..31 the rest.
void melt(float F){ if(F<.5) return; float h=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); if(F<16.?h>=F/16.:h<(F-16.)/16.) discard; }
vec3 finish(vec3 c,vec3 p){
  vec3 to=p-uEye; float d=length(to), k=d/uFar, f=1.-exp(-pow(k*1.42,1.5)*uMist*mix(1.2,.88,clamp((p.y-2.)*.05,0.,1.))); f=mix(f,1.,smoothstep(.45,1.,k));
  c=mix(c,dusk(to/d)+lamps(p.xz).rgb*.018*(1.-k)*step(k,1.),f);
  return tone(c); }
`;
const made: THREE.RawShaderMaterial[] = [];
let on: Record<string, string | false> = {};
const dress = (m: THREE.RawShaderMaterial) => {
  const d = (m.defines ??= {});
  for (const k in on)
    if (on[k]) d[k] = on[k];
    else delete d[k];
  m.needsUpdate = true;
};
/** What the picture can do besides the plain version. shade: size of the shadow picture, 0 for none. */
export interface Looks {
  moon: boolean;
  shade: number;
  soft: boolean;
  bump: boolean;
  mirror: boolean;
}
export function looks(o: Looks) {
  on = {
    MOON: o.moon && "1",
    SHADE: o.shade > 0 && `vec2(${(1 / o.shade).toFixed(8)},${(2 / o.shade).toFixed(8)})`,
    SOFT: o.soft && "1",
    BUMP: o.bump && "1",
    MIRROR: o.mirror && "1",
  };
  made.forEach(dress);
}
/** The same shape without colour, for the shadow picture. */
export function depthOf(m: THREE.RawShaderMaterial): THREE.RawShaderMaterial {
  const cut = m.defines && "LEAF" in m.defines;
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: m.uniforms,
    defines: m.defines && "INST" in m.defines ? { INST: 1 } : {},
    vertexShader: m.vertexShader,
    fragmentShader: cut
      ? "precision mediump float; precision mediump sampler2DArray; uniform sampler2DArray uTex; in highp vec2 vUv; flat in highp vec3 vK; out vec4 o; void main(){ if(texture(uTex,vec3(vUv,vK.x)).a<.45) discard; o=vec4(1.); }"
      : "precision mediump float; out vec4 o; void main(){ o=vec4(1.); }",
    side: cut ? THREE.DoubleSide : THREE.FrontSide,
    colorWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1.5,
    polygonOffsetUnits: 4,
  });
}
const make = (vert: string, frag: string, o: THREE.ShaderMaterialParameters & { more?: Record<string, { value: unknown }> } = {}) => {
  const { more, ...p } = o;
  const m = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...U, ...more },
    vertexShader: vert,
    fragmentShader: LIGHT + "out vec4 outC;\n" + frag,
    ...p,
  });
  made.push(m);
  dress(m);
  return m;
};

const WORLD_V = /* glsl */ `precision highp float; uniform mat4 viewMatrix,projectionMatrix,modelMatrix;
in vec3 position; in vec3 normal; in vec2 uv; in vec4 aKind; in vec4 color;
#ifdef INST
in vec4 iPos; in vec4 iRot; in vec4 iTint;
vec3 turn(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
#endif
out vec3 vP,vN; out vec2 vUv; flat out vec3 vK; out vec4 vC; out float vG;
void main(){ vUv=uv; vK=aKind.xyz; vC=color; vG=aKind.w*.25;
#ifdef INST
  vec3 p=turn(iRot,position*iPos.w)+iPos.xyz; vN=turn(iRot,normal); vC.rgb*=iTint.rgb; vC.a=iTint.a; vG=position.y*iPos.w;
#else
  vec3 p=(modelMatrix*vec4(position,1.)).xyz; vN=mat3(modelMatrix)*normal;
#endif
  vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
/** Houses and everything that stands. aKind: layer, kind of glow, seed, height above the street times four. */
const WORLD_F = /* glsl */ `in vec3 vP,vN; in vec2 vUv; flat in vec3 vK; in vec4 vC; in float vG;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){ vec3 n=normalize(vN); vec4 t=texture(uTex,vec3(vUv,vK.x));
#ifdef LEAF
  if(t.a<.45) discard; n=normalize(n+vec3(0.,.5,0.));
#endif
  vec3 c=t.rgb*vC.rgb;
#if defined(BUMP)&&!defined(LEAF)
  if(vK.y<1.5) n=relief(n,vP,vUv,vK.x,dot(t.rgb,vec3(.33)),.055);
#endif
  vec3 l=shine(vP,n,vG); c*=l*vC.a;
#ifndef LEAF
  float k=vK.y; if(k>.5){ vec3 g=t.rgb*t.a;
    if(k<1.5){ vec2 w=floor(vUv*2.); float r=h21(w+vK.z*7.13); float on=step(.80,r)*step(.35,t.a); g=mix(vec3(1.,.60,.24),vec3(.55,.75,.85),step(.965,r))*on*t.a*(.45+.55*h21(w+3.7))*(.35+2.4*t.b); }
    else if(k<2.5) g*=vec3(1.5,1.2,.85)*1.15; else { float z=vK.z, b=k<3.5?1.:step(.22,fract(sin(floor(uTime*9.+z*17.)*12.9+z)*437.5)); g*=2.3*b; if(k>4.5) g=vC.rgb; }
    c+=g; }
#endif
  outC=vec4(finish(c,vP),1.); }`;
export const world = make(WORLD_V, WORLD_F),
  leaf = make(WORLD_V, WORLD_F, { defines: { LEAF: 1 }, side: THREE.DoubleSide }),
  things = make(WORLD_V, WORLD_F, { defines: { INST: 1 } });
/** Ground: asphalt, slabs or grass, puddles that mirror the lights. */
export const earth = make(
  WORLD_V,
  /* glsl */ `in vec3 vP,vN; in vec2 vUv; flat in vec3 vK; in vec4 vC; in float vG;
void main(){ vec3 n=normalize(vN); vec2 q=vP.xz; vec3 no=texture(uTex,vec3(q*.021,31.)).rgb; vec4 t=texture(uTex,vec3(vUv,vK.x)); vec3 c=t.rgb*vC.rgb; float road=vC.a; c*=1.+.75*step(.9,road);
  float pud=smoothstep(.50-.12*uWet,.68-.10*uWet,no.r)*road, damp=mix(.10+.8*uWet,1.,pud)*road; c*=1.-.28*uWet*road; if(uRain>.02) no.gb+=(texture(uTex,vec3(q*.8+floor(uTime*13.)*.37,31.)).gb-.5)*.55*uRain; c*=mix(1.,.55,pud*.9);
  vec3 nn=n;
#ifdef BUMP
  nn=relief(n,vP,vUv,vK.x,dot(t.rgb,vec3(.33)),.06*(1.-pud));
#endif
  c*=shine(vP,nn,0.);
  vec3 v=vP-uEye; float d=length(v); v/=d; vec3 r=vec3(v.x,abs(v.y),v.z); vec2 e=r.xz/max(r.y,.13)*3.1; e*=min(1.,26./max(length(e),.01));
  vec3 m=texture(uEmit,(q+e+(no.gb-.5)*3.)/SPAN+.5,mix(2.4,.6,pud)).rgb; m*=m*smoothstep(.22,.62,min(texture(uLight,(q+e*.45)/SPAN+.5).a,texture(uLight,(q+e*.8)/SPAN+.5).a)); float fr=.04+.96*pow(1.-abs(v.y),4.); vec3 glint=m*3.4+uFog*.9;
#ifdef MIRROR
  if(fr*damp>.03&&d<70.){ vec3 w=reflect(v,n); w.xz+=(no.gb-.5)*mix(.16,.05,pud); w.y=max(w.y,.015)+(ign(gl_FragCoord.yx+fract(uTime)*29.)-.5)*.05*(1.-pud); vec4 k=mirror(vP+vec3(0.,.03,0.),normalize(w)); glint=mix(glint,k.rgb*1.15,k.a*.92); }
#endif
  c+=glint*fr*damp*(.55+.45*t.g);
  vec3 b=uBrake.xyz-vP; float bd=dot(b,b); c+=vec3(1.,.05,.02)*uBrake.w*damp*pow(max(0.,dot(b,r)/sqrt(bd+.01)),7.)*.3/(1.+bd*.12);
  outC=vec4(finish(c,vP),1.); }`,
);
/** Lines, litter, tyre marks: thin pictures laid on the ground. */
export const decal = make(
  WORLD_V,
  /* glsl */ `in vec3 vP,vN; in vec2 vUv; flat in vec3 vK; in vec4 vC; in float vG;
void main(){ float n=texture(uTex,vec3(vP.xz*.11,31.)).g; vec2 e=abs(vUv-.5)*2.; float a=vC.a; if(vK.y<.5) a*=smoothstep(.30,.46,n)*.9; else if(vK.y<1.5) a*=smoothstep(1.,.55,length(e)+(n-.5)*1.1); else a*=smoothstep(1.,.5,e.x);
  outC=vec4(finish(vC.rgb*shine(vP,vec3(0.,1.,0.),0.),vP),a); }`,
  { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 },
);
export const river = make(
  WORLD_V,
  /* glsl */ `in vec3 vP,vN; in vec2 vUv; flat in vec3 vK; in vec4 vC; in float vG;
void main(){ vec3 v=normalize(vP-uEye); vec2 q=vP.xz; vec3 a=texture(uTex,vec3(q*.05+vec2(0.,uTime*.02),31.)).rgb,b=texture(uTex,vec3(q*.083-vec2(.01,uTime*.03),31.)).rgb; vec2 w=(a.rg+b.gb-1.); vec3 r=vec3(v.x,max(.12,abs(v.y)),v.z); vec2 e=r.xz/r.y*6.; e*=min(1.,30./length(e)); vec3 m=texture(uEmit,(q+e+w*7.)/SPAN+.5,1.5).rgb; m*=m; float f=.05+.95*pow(1.-abs(v.y),3.); vec3 glint=uFog*1.5+m*5.;
#ifdef MIRROR
  { vec3 y=vec3(v.x,abs(v.y),v.z); y.xz+=w*.10; vec4 k=mirror(vP,normalize(y)); glint=mix(glint,k.rgb*1.2,k.a*.9); }
#endif
  outC=vec4(finish(vec3(.010,.018,.022)+glint*f*(.7+w.x)+.35*lamps(q).rgb*vec3(.05,.08,.08),vP),1.); }`,
);
export const sky = make(
  /* glsl */ `precision highp float; uniform mat4 viewMatrix,projectionMatrix; in vec3 position; out vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`,
  /* glsl */ `in vec3 vD; float H1(float x){ return fract(sin(x*127.1)*43758.5453); }
void main(){ vec3 d=normalize(vD); float h=max(d.y,0.); vec2 q=d.xz/(h+.22); vec3 a=texture(uTex,vec3(q*.07+uTime*.0011,31.)).rgb,b=texture(uTex,vec3(q*.16-uTime*.0017,31.)).rgb; float c=mix(smoothstep(.38,.78,a.r*.65+b.r*.35),.75+.25*a.r,uGloom*.8);
  vec3 s=mix(vec3(.012,.018,.034),vec3(.034,.037,.046),c); float east=max(0.,dot(normalize(d.xz+1e-4),vec2(.8,-.6))); s+=vec3(.42,.13,.03)*exp(-h*6.5)*(.10+.9*east*east)*(.5+.8*a.r)*(1.-.55*uGloom)+uBolt*vec3(.20,.23,.32)*(.2+1.1*a.r); vec3 mo=normalize(vec3(-.45,.34,.66)); float m=dot(d,mo); s+=vec3(.75,.8,.85)*smoothstep(.99885,.9992,m)*(1.-.65*c)*(1.-.92*uGloom); s+=vec3(.10,.115,.135)*pow(max(m,0.),42.)*(.4+c)*(1.-.6*uGloom);
  vec3 hz=haze(d.xz); s=mix(hz,s,smoothstep(.0,.20,d.y)); float az=atan(d.x,d.z)/6.28318+.5;
  for(int i=0;i<3;i++){ float fi=float(i), n=float(97+i*58), q=az*n, id=floor(q), u=fract(q), a1=H1(id+fi*71.), a2=H1(id*1.7+fi*13.+4.), a3=H1(id*.37+fi+9.); float rise=.30+.70*pow(.5+.5*sin(az*12.566+fi*1.9+.6),2.); float tall=(.030+.058*a1*a1+step(.91,a2)*.060)*rise*(1.15-.25*fi), e=.06+.20*a3; float in1=step(e,u)*step(u,1.-e*.6); tall*=mix(.55,1.,in1); tall+=step(.93,a3)*step(abs(u-.5),.03)*.022;
    float m=1.-smoothstep(tall,tall+.0012,d.y); vec3 col=hz*(.90-.17*fi); vec2 w=vec2(u*9.,d.y*n*1.15); float lit=step(.90,H1(dot(floor(w),vec2(7.1,31.7))+id*3.3))*step(.28,fract(w.x))*step(fract(w.x),.72)*step(.35,fract(w.y))*in1*step(d.y,tall-.004)*step(.004,d.y); col+=vec3(.20,.13,.05)*lit*(.35+.3*fi); s=mix(s,col,m*smoothstep(-.004,.03,d.y)); }
  for(int i=0;i<3;i++){ float c0=i==0?.105:i==1?.43:.80, x=az-c0, up=max(d.y,0.); x-=up*.09+up*up*.3; float w=.0045+up*.055, n=texture(uTex,vec3(x*9.+float(i)*.3,d.y*2.2-uTime*.006,31.)).r, pl=smoothstep(1.,.25,abs(x)/w+(n-.5)*1.1)*smoothstep(.50,.06,d.y)*step(0.,d.y); s=mix(s,vec3(.022,.021,.024)+vec3(.10,.03,.006)*exp(-up*26.),pl*.62); s+=vec3(.30,.095,.018)*exp(-abs(x)*120.-up*38.)*step(0.,d.y)*(.8+.2*sin(uTime*3.+float(i)*2.)); }
  s=mix(s,hz,clamp(uMist-1.,0.,1.)*smoothstep(.45,.02,d.y)); outC=vec4(finishSky(s),1.); }`,
  { side: THREE.BackSide, depthWrite: false },
);
/** Paint with rust under it, dark glass, rubber, lamps. Colour alpha picks the kind. */
export const carMat = () =>
  make(
    /* glsl */ `precision highp float; uniform mat4 viewMatrix,projectionMatrix,modelMatrix; in vec3 position,normal; in vec4 color; 
#ifdef INST
in mat4 instanceMatrix; in vec4 iTint; flat out vec4 vT;
#endif
out vec3 vP,vN,vL,vM; out vec4 vC; void main(){ mat4 m=modelMatrix;
#ifdef INST
  m=modelMatrix*instanceMatrix; vT=iTint;
#endif
  vL=position; vM=normal; vC=color; vec4 p=m*vec4(position,1.); vP=p.xyz; vN=mat3(m)*normal; gl_Position=projectionMatrix*viewMatrix*p; }`,
    /* glsl */ `in vec3 vP,vN,vL,vM; in vec4 vC; uniform vec3 uPaint,uPaint2; uniform float uRust,uLit,uStop,uHurt;
#ifdef INST
flat in vec4 vT;
#define PA vT.rgb
#define PB (fract(vT.a)>.8?vT.rgb*1.4:vec3(.62,.61,.57))
#define RU fract(vT.a)
#else
#define PA uPaint
#define PB uPaint2
#define RU uRust
${SKIN_GLSL}
#endif
void main(){
#ifdef INST
  melt(floor(vT.a));
#endif
  vec3 n=normalize(vN), v=normalize(vP-uEye); int k=int(vC.a*255.+.5); vec3 c=vC.rgb; float sp=.25,gold=0.; vec3 e=vec3(0.);
#ifndef INST
  gPx=max(length(fwidth(vL))*.62,2e-4);
#endif
  if(k<2){ vec3 a=abs(vM); vec2 q=a.y>.75?vL.xz*.33:(a.x>a.z?vL.zy*vec2(.36,.42):vL.xy*vec2(.36,.42)); q+=RU*3.7; vec3 no=texture(uTex,vec3(q*.55,31.)).rgb, fi=texture(uTex,vec3(q*2.3,31.)).rgb; float mask=texture(uTex,vec3(q,25.)).a, low=smoothstep(1.,.2,vL.y)*.20+a.y*.04, ma=mask*.34+no.r*.56+fi.g*.20, ru=smoothstep(1.06-RU*(.66+low),1.13-RU*(.63+low),ma);
    vec3 p=k==0?PA:PB;
#ifndef INST
    if(uSkin>0&&vL.y<uBody.w+.04) skin(p,e,gold,k==1,vL,vM,no,fi);
#endif
    p*=c*(.86+.28*no.g); float dirt=smoothstep(.85,.15,vL.y)*(.35+.5*fi.r)+a.y*.10*no.b; p=mix(p,vec3(.085,.075,.062),clamp(dirt,0.,.75)); vec3 r=mix(vec3(.23,.085,.032),vec3(.075,.036,.024),fi.g)*(.5+.5*c); r*=.75+.5*fi.b; c=mix(p,r,ru); sp=mix(1.,.05,clamp(ru+dirt*.7,0.,1.))*(1.+abs(gold)); e*=1.-.8*clamp(ru+dirt,0.,1.); c=mix(c,c*.35,uHurt*smoothstep(.35,.7,texture(uTex,vec3(q*.9,31.)).r)); }
  else if(k==2){ sp=1.; c=vec3(.012,.015,.018)*vC.r; }          // glass
  else if(k==3){ sp=.12; c*=.55; }                                       // rubber, plastic
  else if(k==4){ sp=.9; }                                        // bright metal
  else if(k==5){ float w=vC.r; e=mix(vec3(.9,.66,.36),vec3(2.1,1.8,1.3),w*w)*w*uLit*uOn; c*=.5; sp=.9; }         // head lamps
  else if(k==6){ e=vec3(.34,.01,.006)*uLit*(.6+uStop*4.); c*=.35; sp=.8; } // tail lamps
  else if(k==7){ e=vC.rgb*.5*uLit*.6; c*=.5; sp=.8; }
  else {
#ifdef INST
    float on=step(.5,fract(uTime*1.7+(vC.r>.5?0.:.5)))*step(.35,fract(uTime*8.5)); e=vC.rgb*on*step(fract(vT.a),.8)*1.5;
#endif
    c*=.35; sp=.8; }
#ifndef INST
  if(uSkin==10&&k==4){ gold=1.; c*=vec3(1.,.62,.16); }
#endif
  vec3 l=shine(vP,n,vL.y); vec3 col=c*l; vec3 r=reflect(v,n); float ndv=max(0.,-dot(n,v)), fr=sp*((k==2?.10:k==4?.45:.05)+.9*pow(1.-ndv,4.5)); vec2 o=r.xz*(r.y>.05?4./max(r.y,.3):3.); vec3 m=texture(uEmit,(vP.xz+o)/SPAN+.5,2.).rgb; m*=m;
  float ea=max(0.,dot(normalize(r.xz+1e-4),vec2(.8,-.6))), cl=texture(uTex,vec3(r.xz/(abs(r.y)+.25)*.11,31.)).r; vec3 env=mix(vec3(.020,.019,.019),mix(vec3(.10,.115,.16),vec3(.05,.06,.095),clamp(r.y*1.3,0.,1.))*(.45+1.1*cl)+vec3(.50,.17,.05)*ea*ea*exp(-max(r.y,0.)*5.),smoothstep(-.06,.10,r.y)); env+=vec3(.9,.95,1.)*pow(max(0.,dot(r,normalize(vec3(-.45,.34,.66)))),90.)*.8;
  vec3 tone1=mix(vec3(1.),vec3(1.9,1.08,.27),max(gold,0.)); fr+=max(gold,0.)*.62; col+=(env*1.5+m*4.)*fr*tone1+m*sp*.12*smoothstep(-.1,.4,r.y); col*=mix(.45,1.,smoothstep(.1,.55,vL.y+max(n.y,0.)));
  outC=vec4(finish(col+e,vP),1.); }`,
    {
      more: {
        uPaint: { value: new THREE.Color(0.5, 0.2, 0.1) },
        uPaint2: { value: new THREE.Color(0.6, 0.58, 0.5) },
        uRust: { value: 0.4 },
        uSkin: { value: 0 },
        uBody: { value: new THREE.Vector4(2, 0.85, 0.95, 1.4) },
        uGlass: { value: new THREE.Vector4(0.3, 0.7, 0.2, -1.5) },
        uInk: { value: new THREE.Color(0.1, 0.75, 1) },
        uLit: { value: 1 },
        uStop: { value: 0 },
        uHurt: { value: 0 },
      },
      defines: { NOBRAKE: "0." },
    },
  );
/** Fire, smoke, glass, dust, glows. alpha 0 adds light, alpha 1 covers. */
export const puff = make(
  /* glsl */ `precision highp float; uniform mat4 viewMatrix,projectionMatrix; in vec2 position; in vec4 iA,iB,iC; out vec2 vU; out vec4 vC; flat out vec2 vS; out vec3 vP;
void main(){ vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); if(iB.w>1.5&&iB.w<2.5) u=vec3(0.,1.,0.); vec2 q=position; if(iB.w<.5||iB.w>2.5){ float c=cos(iB.z),s=sin(iB.z); q=mat2(c,s,-s,c)*q; } vec3 p=iA.xyz+r*q.x*iB.x+u*q.y*iB.y; vU=position; vC=iC; vS=vec2(iB.w,iA.w); vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
  /* glsl */ `in vec2 vU; in vec4 vC; flat in vec2 vS; in vec3 vP;
void main(){ float r=length(vU), d=distance(vP,uEye), f=1.-smoothstep(uFar*.25,uFar*.95,d); 
  if(vS.x<.5){ float n=texture(uTex,vec3(vU*.17+vS.y*.37,31.)).r, m=texture(uTex,vec3(vU*.42+vS.y*.71+.3,31.)).r; float a=smoothstep(1.05,.2,r+(n-.5)*.8+(m-.5)*.7)*smoothstep(1.,.7,r)*vC.a; vec3 l=vC.rgb*(.55+.9*m)*(lamps(vP.xz).rgb*.55+uFog*2.+uFlashC*uFlash.w*.12/(1.+dot(uFlash.xyz-vP,uFlash.xyz-vP)*.1)); outC=vec4(pow(l,vec3(1./2.2))*a*f,a*f); }
  else if(vS.x<1.5){ float g=max(0.,1.-r); g=g*g*(.35+.65*g*g); outC=vec4(vC.rgb*g*f,0.); }
  else if(vS.x<2.5){ vec2 q=vU*.5+.5; float n=texture(uTex,vec3(q.x*.35+vS.y*.3,q.y*.25-uTime*.55+vS.y,31.)).r, m=texture(uTex,vec3(q.x*.6+vS.y*.7,q.y*.4-uTime*.9,31.)).r; float w=1.-abs(vU.x)*(1.15+q.y*1.1); float a=smoothstep(.30,.75,w*(1.25-q.y)*(.45+n*.75+m*.35))*smoothstep(0.,.12,q.y); vec3 c=mix(vec3(.9,.16,.02),vec3(1.,.66,.2),smoothstep(.2,.95,a)); outC=vec4(c*a*vC.a*f*1.15,a*.25*f); }
  else { float a=step(max(abs(vU.x),abs(vU.y)),1.)*vC.a; outC=vec4(vC.rgb*a*f,a*f*.6); } }`,
  {
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendEquation: THREE.AddEquation,
  },
);
export { make };
/** Loads the sheet of 32 tiles into a texture array. Small machines get it at half size. */
export async function loadTiles(world: string, glow: string, half: boolean): Promise<THREE.DataArrayTexture> {
  const get = (u: string) =>
      new Promise<HTMLImageElement>((ok, no) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = () => no(new Error("texture"));
        i.src = u;
      }),
    [a, b] = await Promise.all([get(world), get(glow)]),
    n = half ? 256 : 512,
    data = new Uint8Array(n * n * 4 * 32),
    c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  for (let i = 0; i < 32; i++) {
    const sx = (i % 4) * 512,
      sy = (i >> 2) * 512;
    x.drawImage(a, sx, sy, 512, 512, 0, 0, n, n);
    const p = x.getImageData(0, 0, n, n).data;
    x.drawImage(b, sx, sy, 512, 512, 0, 0, n, n);
    const g = x.getImageData(0, 0, n, n).data;
    for (let y = 0; y < n; y++) {
      const o = (i * n + (n - 1 - y)) * n * 4;
      for (let q = 0; q < n * 4; q += 4) {
        const s = y * n * 4 + q;
        data[o + q] = p[s]!;
        data[o + q + 1] = p[s + 1]!;
        data[o + q + 2] = p[s + 2]!;
        data[o + q + 3] = g[s]!;
      }
    }
    if (i === 31) for (let q = i * n * n * 4, e = q + n * n * 4; q < e; q++) if (q % 4 < 3) data[q] = Math.round(255 * (data[q]! / 255) ** (1 / 2.2));
  }
  const t = new THREE.DataArrayTexture(data, n, n, 32);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
