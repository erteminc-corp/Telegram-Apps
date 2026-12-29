// Frame pipeline: opaque scene -> AO + one-bounce screen-space GI -> SSR on wet
// ground -> fog with lamp in-scatter -> soft transparents -> bloom -> film look -> FXAA.
import * as THREE from "three";
import { BOLT, PUDDLE, SKY, U } from "./materials";

export interface Quality { name: Tier; scale: number; msaa: number; gi: number; gs: number; ssr: number; ss: number; lights: number; shadow: number; rain: number; crowd: number; bloom: number; far: number; lod: number; leaves: number; parts: number }
export type Tier = "min" | "low" | "medium" | "high" | "ultra";
export const QUALITY: Record<Tier, Quality> = {
  min: { name: "min", scale: 0.7, msaa: 0, gi: 0, gs: 3, ssr: 0, ss: 3, lights: 2, shadow: 0, rain: 200, crowd: 12, bloom: 3, far: 46, lod: 5, leaves: 60, parts: 45 },
  low: { name: "low", scale: 0.85, msaa: 0, gi: 0, gs: 3, ssr: 9, ss: 3, lights: 3, shadow: 512, rain: 450, crowd: 18, bloom: 3, far: 58, lod: 9, leaves: 140, parts: 80 },
  medium: { name: "medium", scale: 1.1, msaa: 0, gi: 5, gs: 2.75, ssr: 12, ss: 2.25, lights: 4, shadow: 1024, rain: 800, crowd: 26, bloom: 3, far: 66, lod: 13, leaves: 240, parts: 130 },
  high: { name: "high", scale: 1.6, msaa: 4, gi: 10, gs: 2, ssr: 26, ss: 1.6, lights: 6, shadow: 2048, rain: 1600, crowd: 38, bloom: 5, far: 82, lod: 22, leaves: 420, parts: 300 },
  ultra: { name: "ultra", scale: 2.4, msaa: 4, gi: 16, gs: 2, ssr: 34, ss: 1.3, lights: 6, shadow: 2048, rain: 2400, crowd: 48, bloom: 5, far: 100, lod: 34, leaves: 420, parts: 420 },
};
const VS = `varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;
const COMMON = /* glsl */ `varying vec2 v; uniform sampler2D tDepth; uniform mat4 uIP,uCW,uP; uniform vec2 uRes; uniform float uFrame;
float dep(vec2 p){ return texture2D(tDepth,p).x; }
float linz(float d){ return -uP[3][2]/(d*2.-1.+uP[2][2]); }
vec3 vpos(vec2 p,float d){ float z=linz(d); return vec3((p*2.-1.)*-z/vec2(uP[0][0],uP[1][1]),z); }
vec3 vpos(vec2 p){ return vpos(p,dep(p)); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 vnor(vec2 p,vec3 c){ vec2 e=1./uRes; vec3 r=vpos(p+vec2(e.x,0.)),l=vpos(p-vec2(e.x,0.)),t=vpos(p+vec2(0.,e.y)),b=vpos(p-vec2(0.,e.y));
  vec3 dx=abs(r.z-c.z)<abs(c.z-l.z)?r-c:c-l, dy=abs(t.z-c.z)<abs(c.z-b.z)?t-c:c-b; return normalize(cross(dx,dy)); }
`;
const mat = (fs: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, number> = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });

export class Pipeline {
  scene = new THREE.Scene(); fx = new THREE.Scene();
  private uCam = { value: new THREE.Vector3() };
  film = { value: 1 }; damage = { value: 0 };
  private cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private tri: THREE.Mesh; private sc = new THREE.Scene();
  private main!: THREE.WebGLRenderTarget; private hdr!: THREE.WebGLRenderTarget; private ao!: THREE.WebGLRenderTarget; private ao2!: THREE.WebGLRenderTarget; private ssr!: THREE.WebGLRenderTarget; private vol!: THREE.WebGLRenderTarget; private ldr!: THREE.WebGLRenderTarget; private down: THREE.WebGLRenderTarget[] = [];
  private m!: Record<"gi" | "blur" | "ssr" | "vol" | "comp" | "down" | "up" | "film" | "fxaa", THREE.ShaderMaterial>;
  private g = { tDepth: { value: null as THREE.Texture | null }, uIP: { value: new THREE.Matrix4() }, uP: { value: new THREE.Matrix4() }, uCW: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uFrame: { value: 0 } };
  /** Depth of the opaque scene, for soft particles. */
  depth = this.g.tDepth; res = this.g.uRes; invProj = this.g.uIP;
  constructor(public r: THREE.WebGLRenderer, public q: Quality) { this.packed = this.canPack();
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.tri = new THREE.Mesh(geo); this.tri.frustumCulled = false; this.sc.add(this.tri);
  }
  private packed = false;
  private canPack(): boolean {
    const g = this.r.getContext() as WebGL2RenderingContext; if (!g.getExtension("EXT_color_buffer_float")) return false;
    const t = g.createTexture(), f = g.createFramebuffer(); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, g.R11F_G11F_B10F, 4, 4); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
    const ok = g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE; g.bindFramebuffer(g.FRAMEBUFFER, null); g.deleteFramebuffer(f); g.deleteTexture(t); this.r.resetState(); return ok;
  }
  setup(w: number, h: number, q: Quality) {
    if (this.m && q === this.q) { // only the size changed: keep the compiled shaders
      const s = (t: THREE.WebGLRenderTarget, k: number) => t.setSize(Math.max(2, (w / k) | 0), Math.max(2, (h / k) | 0)); s(this.main, 1); s(this.hdr, 1); s(this.ldr, 1); if (q.gi) { s(this.ao, q.gs); s(this.ao2, q.gs); } s(this.ssr, q.ss); s(this.vol, 3); this.down.forEach((t, i) => s(t, 2 ** (i + 1))); this.g.uRes.value.set(this.main.width, this.main.height); return;
    }
    this.q = q; this.dispose();
    const rt = (W: number, H: number, type: THREE.TextureDataType = THREE.HalfFloatType, o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(Math.max(2, W | 0), Math.max(2, H | 0), { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
    // colour without alpha fits in 32 bits instead of 64, which halves the memory traffic on phones
    const P: [THREE.TextureDataType, THREE.RenderTargetOptions] = this.packed ? [THREE.UnsignedInt101111Type, { format: THREE.RGBFormat }] : [THREE.HalfFloatType, {}];
    this.main = rt(w, h, P[0], { ...P[1], depthBuffer: true, samples: q.msaa }); this.main.depthTexture = new THREE.DepthTexture(this.main.width, this.main.height, THREE.UnsignedIntType);
    this.hdr = rt(w, h, ...P); this.ldr = rt(w, h, THREE.UnsignedByteType); const hw = w / q.gs, hh = h / q.gs; this.ao = rt(q.gi ? hw : 2, q.gi ? hh : 2); this.ao2 = rt(q.gi ? hw : 2, q.gi ? hh : 2);
    this.ssr = rt(w / q.ss, h / q.ss); this.vol = rt(w / 3, h / 3, ...P); this.down = []; for (let i = 1; i <= q.bloom; i++) this.down.push(rt(w >> i, h >> i, ...P));
    this.g.tDepth.value = this.main.depthTexture; this.g.uRes.value.set(this.main.width, this.main.height); const G = this.g, T = (t: THREE.Texture | null = null) => ({ value: t });
    this.m = {
      gi: mat(COMMON + `uniform sampler2D tCol; void main(){ float d=dep(v); if(d>=1.){ gl_FragColor=vec4(0.,0.,0.,1.); return; } vec3 p=vpos(v,d),n=vnor(v,p); float a0=ign(gl_FragCoord.xy)*6.2832,occ=0.; vec3 gi=vec3(0.); float R=1.9;
        float sr=clamp(R*uP[1][1]*.5/-p.z,.004,.3); for(int i=0;i<GI;i++){ float f=(float(i)+.5)/float(GI),a=a0+f*2.4*float(GI)+f*3.; vec2 o=vec2(cos(a)*uRes.y/uRes.x,sin(a))*sr*f*(.35+.65*f)*1.4; vec2 q=v+o; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) continue;
          vec3 s=vpos(q)-p; float l2=dot(s,s),c=max(0.,dot(n,s)/sqrt(l2+1e-4)-.06); float fo=1./(1.+l2*1.1); occ+=c*fo; vec3 L=min(texture2D(tCol,q).rgb,vec3(6.)); gi+=L*c/(1.+l2*.45); }
        gl_FragColor=vec4(gi*2.1/float(GI),clamp(1.-occ*2.5/float(GI),0.,1.)); }`, { ...G, tCol: T(this.main.texture) }, { GI: Math.max(1, q.gi) }),
      blur: mat(COMMON + `uniform sampler2D tA; void main(){ vec2 e=vec2(${q.gs.toFixed(2)}*1.15)/uRes; float z=linz(dep(v)); vec4 s=vec4(0.); float w=0.; for(int x=-1;x<2;x++) for(int y=-1;y<2;y++){ vec2 q=v+vec2(x,y)*e; float k=1./(1e-2+abs(linz(dep(q))-z)*4.); s+=texture2D(tA,q)*k; w+=k; } gl_FragColor=s/w; }`, { ...G, tA: T(this.ao.texture) }),
      ssr: mat(COMMON + PUDDLE + `uniform sampler2D tCol; uniform float uFlash,uFar;
        void main(){ gl_FragColor=vec4(0.); float d=dep(v); vec3 p=vpos(v,min(d,.9999)); if(-p.z>uFar) return; vec3 w=(uCW*vec4(p,1.)).xyz; float pm=puddleMask(w.xz); vec4 gn=texture2D(uNoise,w.xz*.043); vec2 rn=texture2D(uNoise,w.xz*1.9).xw-.5; if(d>=1.||w.y>.2||w.y<-.2) return; vec3 n=vnor(v,p); vec3 wn=mat3(uCW)*n; if(wn.y<.86) return;
          float cu=step(.08,w.y); float pud=pm*mix(1.,.55,cu); float wet=mix(.16+.26*uRain,1.,pud); float dist=-p.z;
          vec2 rp=pud>.02?ripples(w.xz)*pud*.10:vec2(0.); float j=ign(gl_FragCoord.xy+uFrame*0.); vec2 rough=rn*mix(.075,.004,pud)/(1.+dist*.05); vec3 N=normalize(mat3(viewMatrix)*normalize(vec3(rp.x+rough.x,1.,rp.y+rough.y)));
          vec3 V=normalize(p),R=reflect(V,N); float fr=.03+.97*pow(1.-max(0.,dot(-V,N)),5.); float st=.18+dist*.02,t=st*(.4+j); vec2 hit=vec2(-1.); float pt=0.;
          for(int i=0;i<STEPS;i++){ vec3 s=p+R*t; if(s.z>-.1) break; vec4 c=uP*vec4(s,1.); vec2 q=c.xy/c.w*.5+.5; if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) break; float sz=linz(dep(q)),dz=sz-s.z; if(dz>.008*dist+.01&&dz<st*1.6+t*.12){ float a=pt,b=t; for(int k=0;k<4;k++){ float m=(a+b)*.5; s=p+R*m; c=uP*vec4(s,1.); q=c.xy/c.w*.5+.5; if(linz(dep(q))>s.z) b=m; else a=m; } hit=q; break; } pt=t; st*=GROW; t+=st; }
          vec3 col=vec3(0.); float k=0.; if(hit.x>=0.){ vec2 e=smoothstep(vec2(0.),vec2(.09),hit)*smoothstep(vec2(0.),vec2(.05,.02),1.-hit); k=e.x*e.y; col=min(texture2D(tCol,hit).rgb,vec3(7.)); }
          gl_FragColor=vec4(col,k)*clamp(fr*3.2,.0,1.)*wet; }`, { ...G, tCol: T(this.main.texture), uNoise: U.uNoise, uTime: U.uTime, uRain: U.uRain, uFlash: U.uFlash, uFar: U.uFar, viewMatrix: { value: new THREE.Matrix4() } }, { STEPS: Math.max(1, q.ssr), GROW: 1 }),
      // light scattered by the wet air, at a fraction of the resolution because it is smooth
      vol: mat(COMMON + `uniform sampler2D uNoise; uniform float uTime,uRain,uFar,uHead; uniform vec4 uLamps[LN]; uniform vec3 uLampCol,uHeadPos,uHeadDir,uCam;
        float scat(vec3 o,vec3 r,vec3 l,float d,float e){ vec3 q=o-l; float b=dot(r,q),c=dot(q,q); float s=1./sqrt(max(c-b*b,e)); return s*(atan((d+b)*s)-atan(b*s)); }
        void main(){ float d=dep(v); vec3 r=(uCW*vec4(vpos(v,min(d,.99999)),1.)).xyz-uCam; float L=length(r); r/=L; if(d>=1.) L=uFar; L=min(L,uFar); float n=.75+.5*texture2D(uNoise,(uCam.xz+r.xz*min(L,26.))*.018+uTime*.006).r;
          float g=0.; for(int i=0;i<LN;i++) if(uLamps[i].w>0.) g+=uLamps[i].w*scat(uCam,r,uLamps[i].xyz,L,.02); vec3 c=uLampCol*g*(.034+.036*uRain)*n;
          vec3 hp=uHeadPos+uHeadDir*3.2; float hs=scat(uCam,r,hp,L,.6)*.6+scat(uCam,r,hp+uHeadDir*6.,L,.9); c+=vec3(1.,.9,.74)*hs*uHead*(.020+.020*uRain)*n; gl_FragColor=vec4(c,1.); }`, { ...G, uCam: this.uCam, ...U }, { LN: q.lights }),
      // fog that closes on the sky colour behind it, so the end of the built city never shows
      comp: mat(COMMON + `uniform sampler2D tCol,tAO,tSSR,tVol,uNoise; uniform float uTime,uRain,uFar; uniform vec3 uCam; ${SKY}
        void main(){ vec3 c=texture2D(tCol,v).rgb; float d=dep(v); bool sky=d>=1.; vec3 p=vpos(v,min(d,.99999)); vec3 r=(uCW*vec4(p,1.)).xyz-uCam; float L=length(r),far=sky?1.:smoothstep(.42,.97,length(r.xz)/uFar); r/=L;
          if(!sky){ \n#ifdef AO\n vec4 a=texture2D(tAO,v); float lum=dot(c,vec3(.3,.6,.1)); c*=mix(a.a,1.,smoothstep(1.2,4.,lum)); vec3 alb=c/(max(max(c.r,c.g),c.b)+.03); c+=a.rgb*(alb*.34+.03); \n#endif\n
            \n#ifdef SSR\n vec4 s=texture2D(tSSR,v); c=c*(1.-s.a*.55)+s.rgb; \n#endif\n }
          float n=.75+.5*texture2D(uNoise,(uCam.xz+r.xz*min(L,26.))*.018+uTime*.006).r,dens=(.0135+.011*uRain)*exp(-uCam.y*.06)*n; float wd=pow(max(0.,dot(normalize(r.xz),normalize(vec2(-.6,-.8)))),2.); vec3 fc=mix(vec3(.034,.042,.062),vec3(.135,.066,.046),wd*.8)+vec3(.20,.23,.32)*uFlash;
          if(!sky){ float hd=abs(r.y)>.002?(1.-exp(-r.y*L*.09))/(r.y*L*.09):1.; c=mix(c,fc,1.-exp(-L*dens*clamp(hd,0.,1.6))); }
          if(far>0.){ float hd=abs(r.y)>.002?(1.-exp(-r.y*90.*.09))/(r.y*90.*.09):1.; float f=(1.-exp(-90.*dens*clamp(hd,0.,1.6)))*mix(.04,.66,exp(-max(r.y,0.)*5.)); c=mix(c,mix(skyCol(r),fc,f),far); }
          c+=texture2D(tVol,v).rgb; gl_FragColor=vec4(c*(1.+(ign(gl_FragCoord.xy)-.5)*.03),1.); }`, { ...G, tCol: T(this.main.texture), tAO: T(this.ao2.texture), tSSR: T(this.ssr.texture), tVol: T(this.vol.texture), uCam: this.uCam, ...U, uBolt: BOLT.dir, uBoltSeed: BOLT.seed, uBoltOn: BOLT.on }, { ...(q.gi ? { AO: 1 } : {}), ...(q.ssr ? { SSR: 1 } : {}) } as Record<string, number>),
      down: mat(`varying vec2 v; uniform sampler2D t; uniform vec2 e; uniform float k; void main(){ vec3 c=vec3(0.); c+=texture2D(t,v+e*vec2(-1.,-1.)).rgb; c+=texture2D(t,v+e*vec2(1.,-1.)).rgb; c+=texture2D(t,v+e*vec2(-1.,1.)).rgb; c+=texture2D(t,v+e).rgb; c*=.25; if(k>0.){ float l=max(max(c.r,c.g),c.b); c*=max(0.,l-.75)/max(l,1e-4); c/=1.+max(0.,l)*.06; } gl_FragColor=vec4(c,1.); }`, { t: T(), e: { value: new THREE.Vector2() }, k: { value: 0 } }),
      up: mat(`varying vec2 v; uniform sampler2D t; uniform vec2 e; void main(){ vec3 c=texture2D(t,v).rgb*4.; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,i==0||i==2?-1.:1.); c+=texture2D(t,v+e*o).rgb; c+=2.*texture2D(t,v+e*(i<2?vec2(o.x*(i==0?1.:-1.),0.):vec2(0.,i==2?1.:-1.))).rgb; } gl_FragColor=vec4(c/16.,1.); }`, { t: T(), e: { value: new THREE.Vector2() } }),
      film: mat(`varying vec2 v; uniform sampler2D t,b; uniform float uFilm,uTime,uDamage; uniform vec2 uRes;
        vec3 aces(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
        void main(){ vec2 q=v-.5; float r2=dot(q,q); vec2 ca=q*r2*.007*uFilm; vec3 c=vec3(texture2D(t,v+ca).r,texture2D(t,v).g,texture2D(t,v-ca).b); c+=texture2D(b,v).rgb*.30; c*=EXPOSURE;
          c=aces(c); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,.96); c=mix(c,c*vec3(.93,1.0,1.06)+vec3(.0,.004,.012),(1.-smoothstep(0.,.45,l))*.8); c=mix(c,c*vec3(1.05,1.,.93),smoothstep(.35,.9,l));
          c*=1.-smoothstep(.12,.62,r2)*.62; c=mix(c,vec3(.34,.0,.0)*(l+.25),clamp(uDamage*smoothstep(.10,.55,r2)*.75,0.,.6)); c=pow(c,vec3(1./2.2)); gl_FragColor=vec4(c,1.); }`, { t: T(this.hdr.texture), b: T(), uFilm: this.film, uTime: U.uTime, uDamage: this.damage, uRes: G.uRes }, { EXPOSURE: 2.1 } as never),
      fxaa: mat(`varying vec2 v; uniform sampler2D t; uniform vec2 uRes; uniform float uFilm,uTime; float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); } float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        void main(){ vec2 e=1./uRes; vec3 M=texture2D(t,v).rgb; float m=L(M),a=L(texture2D(t,v+e*vec2(-1.,-1.)).rgb),b=L(texture2D(t,v+e*vec2(1.,-1.)).rgb),c=L(texture2D(t,v+e*vec2(-1.,1.)).rgb),d=L(texture2D(t,v+e).rgb); float lo=min(m,min(min(a,b),min(c,d))),hi=max(m,max(max(a,b),max(c,d))); vec3 o=M;
          if(hi-lo>max(.03,hi*.10)){ vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float k=max((a+b+c+d)*.03125,.0078); g=clamp(g/(min(abs(g.x),abs(g.y))+k),-8.,8.)*e; vec3 A=.5*(texture2D(t,v-g/6.).rgb+texture2D(t,v+g/6.).rgb),B=A*.5+.25*(texture2D(t,v-g*.5).rgb+texture2D(t,v+g*.5).rgb); float lb=L(B); o=(lb<lo||lb>hi)?A:B; }
          float fr=floor(uTime*24.); vec2 gp=floor(gl_FragCoord.xy/GRAIN); float gr=(h(gp+fr*17.13)+h(gp*.5+fr*7.7)-1.); float lu=L(o); o+=gr*uFilm*(.034*(1.-lu*.7)+.006);
          float sx=h(vec2(fr*.31,3.)); float sc=step(.90,h(vec2(floor(fr/5.),9.)))*smoothstep(.0009,.0,abs(v.x-sx))*(.5+.5*h(vec2(floor(v.y*40.),fr))); float du=step(.99985,h(floor(gl_FragCoord.xy/(GRAIN*2.2))+fr*3.1)); o+=uFilm*(sc*.07+du*.16); o*=1.-uFilm*.022*h(vec2(fr,1.));
          gl_FragColor=vec4(o,1.); }`, { t: T(this.ldr.texture), uRes: G.uRes, uFilm: this.film, uTime: U.uTime }, { GRAIN: q.scale > 1.5 ? 2 : 1 }),
    };
    this.m.fxaa.defines.GRAIN = q.scale > 1.5 ? "2.0" : "1.0"; this.m.ssr.defines.GROW = q.ssr > 25 ? "1.13" : q.ssr > 12 ? "1.30" : "1.52"; this.m.film.defines.EXPOSURE = "2.10";
    // viewMatrix is a built-in; the fullscreen pass needs the real camera's one.
    this.m.ssr.fragmentShader = this.m.ssr.fragmentShader.replace("mat3(viewMatrix)", "mat3(uV)").replace("uniform sampler2D tCol;", "uniform sampler2D tCol; uniform mat4 uV;"); this.m.ssr.uniforms = { ...this.m.ssr.uniforms, uV: { value: new THREE.Matrix4() } }; delete this.m.ssr.uniforms.viewMatrix;
  }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.tri.material = m; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam2); }
  render(cam: THREE.PerspectiveCamera) {
    const { r, m, g } = this; g.uFrame.value++; r.autoClear = true;
    r.setRenderTarget(this.main); r.render(this.scene, cam);
    g.uIP.value.copy(cam.projectionMatrixInverse); g.uP.value.copy(cam.projectionMatrix); g.uCW.value.copy(cam.matrixWorld); (m.ssr.uniforms.uV!.value as THREE.Matrix4).copy(cam.matrixWorldInverse); this.uCam.value.copy(cam.position);
    const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    if (this.q.gi) { this.pass(m.gi, this.ao); this.pass(m.blur, this.ao2); }
    if (this.q.ssr) this.pass(m.ssr, this.ssr); this.pass(m.vol, this.vol); this.pass(m.comp, this.hdr);
    r.autoClear = false; r.setRenderTarget(this.hdr); r.render(this.fx, cam); r.autoClear = true;
    let src: THREE.WebGLRenderTarget = this.hdr; for (let i = 0; i < this.down.length; i++) { m.down.uniforms.t!.value = src.texture; (m.down.uniforms.e!.value as THREE.Vector2).set(0.75 / src.width, 0.75 / src.height); m.down.uniforms.k!.value = i === 0 ? 1 : 0; this.pass(m.down, this.down[i]!); src = this.down[i]!; }
    m.up.blending = THREE.AdditiveBlending; m.up.transparent = true; r.autoClear = false;
    for (let i = this.down.length - 1; i > 0; i--) { const s = this.down[i]!; m.up.uniforms.t!.value = s.texture; (m.up.uniforms.e!.value as THREE.Vector2).set(1 / s.width, 1 / s.height); this.pass(m.up, this.down[i - 1]!); }
    r.autoClear = true; m.film.uniforms.b!.value = this.down[0]!.texture; this.pass(m.film, this.ldr); this.pass(m.fxaa, null); r.shadowMap.autoUpdate = auto;
  }
  dispose() { for (const t of [this.main, this.hdr, this.ao, this.ao2, this.ssr, this.vol, this.ldr, ...this.down]) t?.dispose(); if (this.m) for (const k of Object.values(this.m)) k.dispose(); }
}
