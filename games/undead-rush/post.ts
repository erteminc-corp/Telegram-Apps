// Film grain and the look of an old tape. One extra pass; with both switched off it does not run at all.
import * as THREE from "three";

export class Post {
  grain = true;
  vhs = true;
  samples = 4;
  private rt: THREE.WebGLRenderTarget | null = null;
  private cam = new THREE.Camera();
  private scene = new THREE.Scene();
  private m: THREE.RawShaderMaterial;
  private size = new THREE.Vector2();
  constructor(private gl: THREE.WebGLRenderer) {
    this.m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms: { t: { value: null }, time: { value: 0 }, grain: { value: 1 }, vhs: { value: 1 }, res: { value: this.size } },
      vertexShader: "in vec3 position; out vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: /* glsl */ `precision highp float; in vec2 u; out vec4 o; uniform sampler2D t; uniform float time,grain,vhs; uniform vec2 res;
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      const mat3 Y=mat3(.299,.596,.211,.587,-.274,-.523,.114,-.322,.312), R=mat3(1.,1.,1.,.956,-.272,-1.106,.621,-.647,1.703);
      void main(){ vec3 c; float f=floor(time*24.); vec2 px=floor(gl_FragCoord.xy*min(1.,1080./res.y));
        if(vhs>.5){ vec2 p=u; float line=floor(u.y*270.);
          p.x+=(h(vec2(line,f))-.5)*.00028+sin(u.y*9.+time*1.3)*.0002;                       // lines do not sit quite still
          float roll=fract(u.y*.9+time*.055), band=smoothstep(.0,.02,roll)*smoothstep(.07,.03,roll); p.x+=band*(h(vec2(line,f+9.))-.5)*.0022;
          float foot=smoothstep(.022,.0,u.y); p.x+=foot*(.02+.02*h(vec2(line,f)));             // the torn strip at the bottom
          float a=.0011; vec3 m=texture(t,p).rgb, l=texture(t,p-vec2(a,0.)).rgb, r=texture(t,p+vec2(a,0.)).rgb, s=texture(t,p-vec2(.0042,0.)).rgb, q=texture(t,p-vec2(.0075,0.)).rgb;
          float y=dot(m*.56+l*.22+r*.22,vec3(.299,.587,.114)); y+=(dot(m,vec3(.299,.587,.114))-y)*.5+(y-dot(q,vec3(.299,.587,.114)))*.045;
          vec2 k=(Y*(m*.3+s*.4+q*.3)).yz; c=R*vec3(y,k*.94);
          c=c*.955+vec3(.020,.018,.028); c*=1.-.055*step(1.5,mod(gl_FragCoord.y,3.)); 
          float drop=step(.9992,h(vec2(line,f*1.7)))*smoothstep(.0,.02,fract(u.x+h(vec2(f,line))))*smoothstep(.16,.02,fract(u.x+h(vec2(f,line)))); c+=drop*.35*h(px+f); c+=band*.05*h(vec2(px.x*.25,line+f)); c+=foot*.16*h(vec2(floor(px.x*.2),line+f));
          vec2 v=u-.5; c*=1.-dot(v,v)*.42;
        } else c=texture(t,u).rgb;
        if(grain>.5){ float g=h(px+f*vec2(17.,31.))+h(px*1.0+f*vec2(7.,13.)+91.)-1.; float y=dot(c,vec3(.3,.6,.1)); c+=g*.05*(1.-.55*y); }
        o=vec4(c,1.); }`,
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const q = new THREE.Mesh(g, this.m);
    q.frustumCulled = false;
    this.scene.add(q);
  }
  render(scene: THREE.Scene, cam: THREE.Camera, time: number) {
    const gl = this.gl;
    if (!this.grain && !this.vhs) {
      if (this.rt) {
        this.rt.dispose();
        this.rt = null;
      }
      gl.clear();
      gl.render(scene, cam);
      return;
    }
    gl.getDrawingBufferSize(this.size);
    if (this.rt && this.rt.samples !== this.samples) {
      this.rt.dispose();
      this.rt = null;
    }
    this.rt ??= new THREE.WebGLRenderTarget(this.size.x, this.size.y, { samples: this.samples, generateMipmaps: false, stencilBuffer: false });
    if (this.rt.width !== this.size.x || this.rt.height !== this.size.y) this.rt.setSize(this.size.x, this.size.y);
    gl.setRenderTarget(this.rt);
    gl.clear();
    gl.render(scene, cam);
    gl.setRenderTarget(null);
    const u = this.m.uniforms;
    u.t!.value = this.rt.texture;
    u.time!.value = time % 600;
    u.grain!.value = this.grain ? 1 : 0;
    u.vhs!.value = this.vhs ? 1 : 0;
    gl.render(this.scene, this.cam);
  }
}
