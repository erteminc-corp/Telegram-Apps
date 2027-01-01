// Everything that happens to the finished frame: the glow of neon, soft shade in corners, beams in the haze,
// film grain and the look of an old tape. Each part is a switch; with all of them off the frame goes straight to the screen.
import * as THREE from "three";
import { U } from "./mats";

export interface Extras {
  /** steps of glow: 0 is none */
  bloom: number;
  /** soft shade where things meet the ground */
  ao: boolean;
  /** steps of light in the haze: 0 is none */
  beams: number;
  /** keep the last frame for mirrors on the wet street */
  mirror: boolean;
  samples: number;
}
const TRI = new THREE.BufferGeometry();
TRI.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const HEAD = /* glsl */ `precision highp float; in vec2 u; out vec4 o; uniform sampler2D t; uniform vec2 px;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
const pass = (frag: string, uniforms: Record<string, THREE.IUniform>, p: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, ...uniforms },
    vertexShader: "in vec3 position; out vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }",
    fragmentShader: HEAD + frag,
    ...p,
  });

export class Post {
  grain = true;
  vhs = true;
  x: Extras = { bloom: 0, ao: false, beams: 0, mirror: false, samples: 4 };
  private rt: THREE.WebGLRenderTarget | null = null;
  private small: THREE.WebGLRenderTarget | null = null;
  private air: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private glow: THREE.WebGLRenderTarget[] = [];
  private key = "";
  private cam = new THREE.Camera();
  private scene = new THREE.Scene();
  private quad = new THREE.Mesh(TRI);
  private size = new THREE.Vector2();
  private half: boolean;
  private vp = new THREE.Matrix4();
  private lens = new THREE.Vector4();
  private inv = new THREE.Matrix4();
  // colour and distance at half size: the source for shade, beams and next frame's mirrors
  private shrink = pass(
    "uniform sampler2D dt; uniform vec2 nf; void main(){ vec3 c=texture(t,u).rgb; float d=min(min(texelFetch(dt,ivec2(gl_FragCoord.xy)*2,0).r,texelFetch(dt,ivec2(gl_FragCoord.xy)*2+ivec2(1,0),0).r),min(texelFetch(dt,ivec2(gl_FragCoord.xy)*2+ivec2(0,1),0).r,texelFetch(dt,ivec2(gl_FragCoord.xy)*2+1,0).r)); o=vec4(c,nf.x*nf.y/(nf.y-d*(nf.y-nf.x))); }",
    { dt: { value: null }, nf: { value: new THREE.Vector2() } },
  );
  private airM = pass(
    /* glsl */ `uniform vec4 lens; uniform mat4 inv; uniform vec3 uEye,uLamp,uDir,uFog; uniform float uOn,uRain,uMist,uGloom; uniform sampler2D uLight;
#ifdef SHADED
precision highp sampler2DShadow; uniform sampler2DShadow uShad; uniform mat4 uShadM;
#endif
vec3 at(vec2 s){ float d=texture(t,s).a; return vec3((s*2.-1.)*lens.xy*d,-d); }
void main(){ vec3 p=at(u); float n=ign(gl_FragCoord.xy), ao=1.; o=vec4(0.,0.,0.,1.);
#ifdef AO
  if(-p.z<55.){ vec3 nr=normalize(cross(dFdx(p),dFdy(p))); float R=min(.75/(-p.z*lens.y),.16), s=0.; const int K=AO;
    for(int i=0;i<K;i++){ float a=(float(i)+n)*2.39996+n*6.2832, r=R*sqrt((float(i)+.5+n*.4)/float(K)); vec2 q=u+vec2(cos(a)*lens.y/lens.x,sin(a))*r; vec3 v=at(q)-p; float vv=dot(v,v), vn=dot(v,nr)-.015-.0015*-p.z; float f=max(.72-vv,0.); s+=f*f*f*max(vn/(vv+.012),0.); }
    ao=max(0.,1.-s*5.2/float(K)); ao=mix(ao,1.,smoothstep(30.,55.,-p.z)); }
#endif
#ifdef BEAMS
  { vec3 w=(inv*vec4(p,1.)).xyz-uEye; float len=length(w); w/=len; len=min(len,46.); vec3 s=vec3(0.); float st=len/float(BEAMS);
    for(int i=0;i<BEAMS;i++){ vec3 q=uEye+w*(float(i)+n)*st; vec4 m=textureLod(uLight,q.xz/SPAN+.5,0.); s+=m.rgb*m.rgb*.030*exp(-max(q.y,0.)*.42);
      vec3 k=q-uLamp; float r=length(k), c=dot(k/max(r,.2),uDir), b=smoothstep(.86,.985,c)*uOn/(1.+r*r*.012)*smoothstep(.1,1.6,r);
#ifdef SHADED
      if(b>.01){ vec4 e=uShadM*vec4(q,1.); vec3 g=e.xyz/e.w; if(e.w>.6&&max(abs(g.x),abs(g.y))<.99) b*=texture(uShad,g*.5+.5); }
#endif
      s+=vec3(1.,.86,.62)*b*.020; }
    o.rgb=s*st*(.3+.35*uMist+.6*uRain+.5*uGloom); o.rgb=sqrt(o.rgb); }
#endif
  o.a=ao; }`,
    {
      lens: { value: this.lens },
      inv: { value: this.inv },
      uEye: U.uEye,
      uLamp: U.uLamp,
      uDir: U.uDir,
      uFog: U.uFog,
      uOn: U.uOn,
      uRain: U.uRain,
      uMist: U.uMist,
      uGloom: U.uGloom,
      uLight: U.uLight,
      uShad: U.uShad,
      uShadM: U.uShadM,
    },
  );
  private blur = pass(
    "uniform sampler2D a; void main(){ float d=texture(t,u).a, w=0.; vec4 s=vec4(0.); for(int i=-2;i<2;i++) for(int j=-2;j<2;j++){ vec2 q=u+(vec2(i,j)+.5)*px; float e=texture(t,q).a, k=1./(.02+abs(e-d)/max(d,.5)); s+=texture(a,q)*k; w+=k; } o=s/w; }",
    { a: { value: null } },
  );
  private down = pass(
    "uniform float cut; void main(){ vec3 a=texture(t,u+px*vec2(-1.,-1.)).rgb,b=texture(t,u+px*vec2(1.,-1.)).rgb,c=texture(t,u+px*vec2(-1.,1.)).rgb,d=texture(t,u+px*vec2(1.,1.)).rgb,e=texture(t,u).rgb; vec3 s=(a+b+c+d)*.19+e*.24; if(cut>0.){ float m=max(s.r,max(s.g,s.b)); s*=smoothstep(cut,1.02,m)*1.15; } o=vec4(s,1.); }",
    { cut: { value: 0 } },
  );
  private up = pass(
    "uniform float k; void main(){ vec3 s=texture(t,u).rgb*4.; s+=(texture(t,u+px*vec2(1.,0.)).rgb+texture(t,u-px*vec2(1.,0.)).rgb+texture(t,u+px*vec2(0.,1.)).rgb+texture(t,u-px*vec2(0.,1.)).rgb)*2.; s+=texture(t,u+px).rgb+texture(t,u-px).rgb+texture(t,u+px*vec2(1.,-1.)).rgb+texture(t,u+px*vec2(-1.,1.)).rgb; o=vec4(s/16.*k,1.); }",
    { k: { value: 1 } },
    { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor },
  );
  private last = pass(
    /* glsl */ `uniform sampler2D bl,ai; uniform float time,grain,vhs,lift; uniform vec2 res;
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      const mat3 Y=mat3(.299,.596,.211,.587,-.274,-.523,.114,-.322,.312), R=mat3(1.,1.,1.,.956,-.272,-1.106,.621,-.647,1.703);
      vec3 pic(vec2 p){ vec3 c=texture(t,p).rgb;
#ifdef AIR
        vec4 a=texture(ai,p); c*=mix(a.a,1.,smoothstep(.45,1.,max(c.r,max(c.g,c.b)))*.7); vec3 b=a.rgb*a.rgb; c+=b*(1.-c)*.9;
#endif
#ifdef GLOW
        vec3 g=texture(bl,p).rgb*lift; c=c+g-c*min(g,vec3(1.));
#endif
        return c; }
      void main(){ vec3 c; float f=floor(time*24.); vec2 q0=floor(gl_FragCoord.xy*min(1.,1080./res.y));
        if(vhs>.5){ vec2 p=u; float line=floor(u.y*270.);
          p.x+=(h(vec2(line,f))-.5)*.00028+sin(u.y*9.+time*1.3)*.0002;                       // lines do not sit quite still
          float roll=fract(u.y*.9+time*.055), band=smoothstep(.0,.02,roll)*smoothstep(.07,.03,roll); p.x+=band*(h(vec2(line,f+9.))-.5)*.0022;
          float foot=smoothstep(.022,.0,u.y); p.x+=foot*(.02+.02*h(vec2(line,f)));             // the torn strip at the bottom
          float a=.0011; vec3 m=pic(p), l=pic(p-vec2(a,0.)), r=pic(p+vec2(a,0.)), s=pic(p-vec2(.0042,0.)), q=pic(p-vec2(.0075,0.));
          float y=dot(m*.56+l*.22+r*.22,vec3(.299,.587,.114)); y+=(dot(m,vec3(.299,.587,.114))-y)*.5+(y-dot(q,vec3(.299,.587,.114)))*.045;
          vec2 k=(Y*(m*.3+s*.4+q*.3)).yz; c=R*vec3(y,k*.94);
          c=c*.955+vec3(.020,.018,.028); c*=1.-.055*step(1.5,mod(gl_FragCoord.y,3.));
          float drop=step(.9992,h(vec2(line,f*1.7)))*smoothstep(.0,.02,fract(u.x+h(vec2(f,line))))*smoothstep(.16,.02,fract(u.x+h(vec2(f,line)))); c+=drop*.35*h(q0+f); c+=band*.05*h(vec2(q0.x*.25,line+f)); c+=foot*.16*h(vec2(floor(q0.x*.2),line+f));
          vec2 v=u-.5; c*=1.-dot(v,v)*.42;
        } else { c=pic(u); vec2 v=u-.5; c*=1.-dot(v,v)*.26; }
        if(grain>.5){ float g=h(q0+f*vec2(17.,31.))+h(q0*1.0+f*vec2(7.,13.)+91.)-1.; float y=dot(c,vec3(.3,.6,.1)); c+=g*.05*(1.-.55*y); }
        else c+=(ign(gl_FragCoord.xy)-.5)/255.;
        o=vec4(c,1.); }`,
    { bl: { value: null }, ai: { value: null }, time: { value: 0 }, grain: { value: 1 }, vhs: { value: 1 }, lift: { value: 1 }, res: { value: this.size } },
  );
  constructor(private gl: THREE.WebGLRenderer) {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.scene.matrixWorldAutoUpdate = false;
    this.half = gl.extensions.has("EXT_color_buffer_float") || gl.extensions.has("EXT_color_buffer_half_float");
  }
  private clear() {
    for (const r of [this.rt, this.small, ...(this.air ?? []), ...this.glow]) {
      r?.depthTexture?.dispose();
      r?.dispose();
    }
    this.rt = this.small = this.air = null;
    this.glow = [];
    U.uHist.value = null;
    U.uHistOn.value = 0;
  }
  private draw(m: THREE.RawShaderMaterial, from: THREE.Texture, to: THREE.WebGLRenderTarget | null, step = from) {
    this.quad.material = m;
    m.uniforms.t!.value = from;
    const i = step.image as { width: number; height: number };
    (m.uniforms.px!.value as THREE.Vector2).set(1 / i.width, 1 / i.height);
    this.gl.setRenderTarget(to);
    this.gl.render(this.scene, this.cam);
  }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number) {
    const gl = this.gl,
      x = this.half ? this.x : { ...this.x, bloom: 0, ao: false, beams: 0, mirror: false },
      deep = x.ao || x.beams > 0 || x.mirror;
    if (!this.grain && !this.vhs && !deep && !x.bloom) {
      if (this.rt) this.clear();
      this.key = "";
      gl.clear();
      gl.render(scene, cam);
      return;
    }
    gl.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size,
      key = [w, h, x.samples, x.bloom, deep, x.ao, x.beams, x.mirror, !!U.uShad.value].join();
    if (key !== this.key) {
      this.clear();
      this.key = key;
      const W = Math.max(2, w >> 1),
        H = Math.max(2, h >> 1),
        o = { depthBuffer: false, generateMipmaps: false, type: THREE.HalfFloatType } as const;
      this.rt = new THREE.WebGLRenderTarget(w, h, {
        samples: x.samples,
        generateMipmaps: false,
        stencilBuffer: false,
        ...(deep ? { depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) } : {}),
      });
      if (deep) this.small = new THREE.WebGLRenderTarget(W, H, o);
      if (x.ao || x.beams)
        this.air = [
          new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: false }),
          new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: false }),
        ];
      for (let i = 0; i < x.bloom; i++) this.glow.push(new THREE.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)), o));
      const d = (this.airM.defines = {} as Record<string, string | number>);
      d.SPAN = "448.0";
      if (x.ao) d.AO = 9;
      if (x.beams) d.BEAMS = x.beams;
      if (x.beams && U.uShad.value) d.SHADED = 1;
      this.airM.needsUpdate = true;
      const e = (this.last.defines = {} as Record<string, string | number>);
      if (this.air) e.AIR = 1;
      if (x.bloom) e.GLOW = 1;
      this.last.needsUpdate = true;
    }
    gl.setRenderTarget(this.rt);
    gl.clear();
    gl.render(scene, cam);
    if (this.small) {
      const u = this.shrink.uniforms,
        p = cam.projectionMatrix.elements;
      u.dt!.value = this.rt!.depthTexture;
      (u.nf!.value as THREE.Vector2).set(cam.near, cam.far);
      // the mirrors read the old picture while the new one is drawn, so it is safe to draw over it here
      U.uHist.value = null;
      this.draw(this.shrink, this.rt!.texture, this.small);
      U.uHistM.value.copy(this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      if (x.mirror) {
        U.uHist.value = this.small.texture;
        U.uHistOn.value = 1;
      }
      if (this.air) {
        this.lens.set(1 / p[0]!, 1 / p[5]!, 0, 0);
        this.inv.copy(cam.matrixWorld);
        this.draw(this.airM, this.small.texture, this.air[0]);
        this.blur.uniforms.a!.value = this.air[0].texture;
        this.draw(this.blur, this.small.texture, this.air[1]);
      }
    }
    const g = this.glow;
    for (let i = 0; i < g.length; i++) {
      this.down.uniforms.cut!.value = i ? 0 : 0.66;
      this.draw(this.down, i ? g[i - 1]!.texture : this.rt!.texture, g[i]!);
    }
    for (let i = g.length - 1; i > 0; i--) {
      this.up.uniforms.k!.value = 0.95;
      this.draw(this.up, g[i]!.texture, g[i - 1]!);
    }
    const u = this.last.uniforms;
    u.bl!.value = g[0]?.texture ?? null;
    u.ai!.value = this.air?.[1].texture ?? null;
    u.lift!.value = g.length ? 1.5 / g.length : 0;
    u.time!.value = time % 600;
    u.grain!.value = this.grain ? 1 : 0;
    u.vhs!.value = this.vhs ? 1 : 0;
    this.draw(this.last, this.rt!.texture, null);
  }
}
