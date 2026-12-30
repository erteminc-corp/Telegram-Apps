// The garden picture. It was ray traced offline: asleep, fully awake, and once for
// each part awake alone. The phone only blends those pictures, so a scene with soft
// light and shadows costs about as much as showing a photo.
import sleepUrl from "./assets/sleep.webp";
import waterUrl from "./assets/water.webp";
import grassUrl from "./assets/grass.webp";
import treeUrl from "./assets/tree.webp";
import lampUrl from "./assets/lamp.webp";
import shroomUrl from "./assets/shroom.webp";
import awakeUrl from "./assets/awake.webp";
import maskUrl from "./assets/mask.webp";

const URLS = [sleepUrl, waterUrl, grassUrl, treeUrl, lampUrl, shroomUrl, awakeUrl, maskUrl];
/** Where each part sits in the picture, 0..1 from the top left. Light flies there and spreads from there. */
export const SPOT: [number, number][][] = [[[0.52, 0.71]], [[0.40, 0.80], [0.70, 0.76]], [[0.51, 0.27]], [[0.215, 0.53], [0.79, 0.48]], [[0.29, 0.52], [0.70, 0.48]]];
export const COLOR: [number, number, number][] = [[0.35, 0.92, 0.95], [0.55, 0.95, 0.42], [1, 0.62, 0.68], [1, 0.72, 0.32], [0.68, 0.52, 1]];

const VS = `attribute vec2 a;uniform vec4 r;varying vec2 u;void main(){u=vec2(a.x,1.-a.y);gl_Position=vec4(r.xy+a*r.zw,0,1);}`;
const FS = `precision mediump float;varying vec2 u;
uniform sampler2D s0,s1,s2,s3,s4,s5,s6,s7;uniform float k[5];uniform float t,b,mo,seen;uniform vec3 rp[4];
float n(vec2 p){return sin(p.x*21.+sin(p.y*17.)*1.7)*sin(p.y*19.+sin(p.x*13.)*1.9);}
float rev(float q,vec2 a,vec2 c){float r=q*1.4;return smoothstep(r,r-.3,min(distance(u,a),distance(u,c))+.05*n(u)+.05);}
void main(){
 vec4 m=texture2D(s7,u);
 vec2 p=u+mo*vec2(m.g*.0032*sin(t*.8+u.y*8.+u.x*5.),m.r*k[0]*.0045*sin(t*1.3+u.y*46.));
 vec3 A=texture2D(s0,p).rgb;
 float a0=rev(k[0],vec2(.52,.71),vec2(.52,.71)),a1=rev(k[1],vec2(.4,.8),vec2(.7,.76)),a2=rev(k[2],vec2(.51,.27),vec2(.51,.27)),a3=rev(k[3],vec2(.215,.53),vec2(.79,.48)),a4=rev(k[4],vec2(.29,.52),vec2(.7,.48));
 vec3 d0=texture2D(s1,p).rgb-A,d1=texture2D(s2,p).rgb-A,d2=texture2D(s3,p).rgb-A,d3=texture2D(s4,p).rgb-A,d4=texture2D(s5,p).rgb-A;
 float fl=1.+mo*(.05*sin(t*2.3)+.03*sin(t*5.1+1.));
 vec3 c=A+d0*a0+d1*a1+d2*a2+d3*a3+d4*a4;
 c+=(texture2D(s6,p).rgb-A-d0-d1-d2-d3-d4)*(a0*a1*a2*a3*a4);
 c+=d3*a3*(fl-1.)+b*(d3*a3*.35+d0*a0*.25+d4*a4*.12+c*.12);
 float w=0.;for(int i=0;i<4;i++){float g=rp[i].z;float D=length((u-rp[i].xy)*vec2(1.,1.7));w+=(1.-g)*step(.001,g)*smoothstep(.016,.0,abs(D-g*.16));}
 float tw=pow(max(0.,sin(u.x*90.+t*.9)*sin(u.y*150.-t*1.2)),6.);
 c+=m.r*a0*vec3(.5,.9,.9)*(w*.45+mo*tw*.35);
 vec2 e=smoothstep(0.,.1,u)*smoothstep(0.,.1,1.-u);
 vec2 z=smoothstep(0.,.32,u)*smoothstep(0.,.32,1.-u);
 gl_FragColor=vec4(max(c-.06*(1.-z.x*z.y),0.)*e.x*e.y*seen,0.);}`;
const PV = `attribute vec4 a;attribute vec4 c;uniform vec2 v;varying vec4 q;void main(){q=c;gl_Position=vec4(a.x/v.x*2.-1.,1.-a.y/v.y*2.,0,1);gl_PointSize=a.z;}`;
const PF = `precision mediump float;varying vec4 q;void main(){float d=length(gl_PointCoord-.5)*2.;float g=max(0.,1.-d);gl_FragColor=vec4(q.rgb*(g*g*.75+smoothstep(.32,.1,d)*.8)*q.a,0.);}`;

type Mote = { x: number; y: number; bx: number; by: number; cx: number; cy: number; ex: number; ey: number; t: number; life: number; size: number; c: [number, number, number]; petal: boolean };
export type Rect = { x: number; y: number; s: number };

export class Garden {
  k = [0, 0, 0, 0, 0]; goal = [0, 0, 0, 0, 0];
  breath = 0; seen = 0; still = false;
  rect: Rect = { x: 0, y: 0, s: 1 };
  ok = false;
  private gl: WebGLRenderingContext | null = null;
  private motes: Mote[] = [];
  private rip = new Float32Array(12); private ripN = 0;
  private data = new Float32Array(8 * 420);
  private pg!: WebGLProgram; private pp!: WebGLProgram; private quad!: WebGLBuffer; private pts!: WebGLBuffer;
  private at = new Map<string, WebGLUniformLocation | null>();
  private w = 1; private h = 1; dpr = 1; private flyT = Math.random() * 100; private petalIn = 2;
  private pics: HTMLImageElement[] = [];

  constructor(private cv: HTMLCanvasElement) {
    cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.ok = false; });
    cv.addEventListener("webglcontextrestored", () => this.setup());
  }

  async load() {
    this.pics = await Promise.all(URLS.map((u) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("picture " + u)); i.src = u; })));
    this.gl = this.cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    this.setup();
  }

  private setup() {
    const gl = this.gl;
    if (!gl) return;
    const prog = (v: string, f: string) => {
      const p = gl.createProgram()!;
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) console.error(gl.getProgramInfoLog(p));
      return p;
    };
    this.at.clear();
    this.pg = prog(VS, FS); this.pp = prog(PV, PF);
    this.quad = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.pts = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.pts); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.useProgram(this.pg);
    this.pics.forEach((im, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.uniform1i(this.u(this.pg, "s" + i), i);
    });
    gl.clearColor(0, 0, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    this.ok = !gl.isContextLost();
  }
  private u(p: WebGLProgram, n: string) { const key = (p === this.pg ? "g" : "p") + n; if (!this.at.has(key)) this.at.set(key, this.gl!.getUniformLocation(p, n)); return this.at.get(key)!; }

  size(w: number, h: number, dpr: number) { this.w = w; this.h = h; this.dpr = dpr; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); }
  /** Screen position of a point in the picture. */
  spot(p: [number, number]): [number, number] { return [this.rect.x + p[0] * this.rect.s, this.rect.y + p[1] * this.rect.s]; }

  /** Light leaves a pebble and flies to its part of the garden. */
  fly(kind: number, x: number, y: number, count: number, delay: number) {
    if (this.still) count = Math.ceil(count / 4);
    for (let i = 0; i < count; i++) {
      const s = SPOT[kind][i % SPOT[kind].length], [ex, ey] = this.spot([s[0] + (Math.random() - 0.5) * 0.12, s[1] + (Math.random() - 0.5) * 0.07]);
      const a = Math.random() * 6.28, r = 20 + Math.random() * 46;
      this.add({ x, y, bx: x + Math.cos(a) * r * 1.5, by: y - 20 - Math.random() * 70, cx: ex + (Math.random() - 0.5) * 170, cy: ey + 60 + Math.random() * 70, ex, ey, t: -delay - Math.random() * 0.45, life: 1.35 + Math.random() * 0.6, size: 7 + Math.random() * 11, c: COLOR[kind], petal: false });
    }
  }
  private petal(sx?: number, sy?: number) {
    const [x, y] = sx === undefined ? this.spot([0.28 + Math.random() * 0.46, 0.2 + Math.random() * 0.14]) : [sx, sy!], s = this.rect.s, d = (Math.random() - 0.35) * 0.2 * s;
    this.add({ x, y, bx: x + d, by: y + s * 0.12, cx: x + d * 0.2, cy: y + s * 0.3, ex: x + d * 1.4, ey: y + s * 0.5, t: 0, life: 6 + Math.random() * 3, size: 6 + Math.random() * 3, c: [1, 0.66, 0.72], petal: true });
  }
  private add(m: Mote) { if (this.motes.length < 380) this.motes.push(m); }
  /** The player touched an awake part. */
  poke(kind: number, x: number, y: number) {
    if (kind === 0) { this.rip.set([(x - this.rect.x) / this.rect.s, (y - this.rect.y) / this.rect.s, 0.002], this.ripN * 3); this.ripN = (this.ripN + 1) % 4; }
    else if (kind === 2) for (let i = 0; i < 6; i++) this.petal(x + (Math.random() - 0.5) * 40, y + (Math.random() - 0.5) * 24);
    else for (let i = 0; i < 9; i++) { const a = Math.random() * 6.28, r = 16 + Math.random() * 34; this.add({ x, y, bx: x + Math.cos(a) * r, by: y + Math.sin(a) * r, cx: x + Math.cos(a) * r * 1.3, cy: y + Math.sin(a) * r - 16, ex: x + Math.cos(a) * r * 1.5, ey: y + Math.sin(a) * r - 44, t: -Math.random() * 0.15, life: 1.1 + Math.random() * 0.7, size: 6 + Math.random() * 8, c: COLOR[kind], petal: false }); }
  }
  /** Which awake part is under a point, or -1. */
  part(x: number, y: number): number {
    const u = (x - this.rect.x) / this.rect.s, v = (y - this.rect.y) / this.rect.s;
    if (u < 0 || v < 0 || u > 1 || v > 1) return -1;
    const near = (k: number, r: number) => this.goal[k] > 0 && SPOT[k].some(([a, b]) => Math.hypot(u - a, v - b) < r);
    if (near(3, 0.085)) return 3;
    if (near(4, 0.085)) return 4;
    if (this.goal[0] && Math.hypot(u - 0.52, (v - 0.71) * 1.7) < 0.2) return 0;
    if (this.goal[2] && Math.hypot(u - 0.51, (v - 0.27) * 1.4) < 0.31) return 2;
    return this.goal[1] && Math.hypot(u - 0.5, (v - 0.67) * 1.5) < 0.45 ? 1 : -1;
  }
  get busy() { return this.motes.some((m) => !m.petal) || this.k.some((v, i) => v !== this.goal[i]) || this.rip.some((v, i) => i % 3 === 2 && v > 0); }

  frame(now: number, dt: number) {
    for (let i = 0; i < 5; i++) { const d = this.goal[i] - this.k[i]; this.k[i] = d > 0 ? Math.min(this.goal[i], this.k[i] + dt / 3.4) : Math.max(this.goal[i], this.k[i] - dt / 1.8); }
    for (let i = 2; i < 12; i += 3) if (this.rip[i] > 0) { this.rip[i] += dt / 2.2; if (this.rip[i] >= 1) this.rip[i] = 0; }
    this.seen = Math.min(1, this.seen + dt / 1.6);
    if (this.k[2] === 1 && !this.still && (this.petalIn -= dt) < 0) { this.petalIn = 1.2 + Math.random() * 2.5; this.petal(); }
    const gl = this.gl;
    if (!gl || !this.ok) return;
    const { x, y, s } = this.rect, W = this.w, H = this.h;
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.pg); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1);
    gl.vertexAttribPointer(gl.getAttribLocation(this.pg, "a"), 2, gl.FLOAT, false, 0, 0);
    gl.uniform4f(this.u(this.pg, "r"), (x / W) * 2 - 1, 1 - ((y + s) / H) * 2, (s / W) * 2, (s / H) * 2);
    // Ease-out: light bursts from the spot, then settles.
    gl.uniform1fv(this.u(this.pg, "k"), this.k.map((v) => 1 - (1 - v) ** 1.7));
    gl.uniform1f(this.u(this.pg, "t"), now % 1000); gl.uniform1f(this.u(this.pg, "b"), this.breath); gl.uniform1f(this.u(this.pg, "mo"), this.still ? 0 : 1); gl.uniform1f(this.u(this.pg, "seen"), this.seen);
    gl.uniform3fv(this.u(this.pg, "rp"), this.rip);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const n = this.fill(now, dt);
    if (!n) return;
    gl.useProgram(this.pp); gl.bindBuffer(gl.ARRAY_BUFFER, this.pts); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, n * 8));
    const a = gl.getAttribLocation(this.pp, "a"), c = gl.getAttribLocation(this.pp, "c");
    gl.enableVertexAttribArray(a); gl.enableVertexAttribArray(c);
    gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(c, 4, gl.FLOAT, false, 32, 16);
    gl.uniform2f(this.u(this.pp, "v"), W, H);
    gl.drawArrays(gl.POINTS, 0, n);
    gl.disableVertexAttribArray(a); gl.disableVertexAttribArray(c);
  }

  private fill(now: number, dt: number): number {
    let n = 0;
    const put = (x: number, y: number, size: number, c: number[], a: number) => { if (n < 418) this.data.set([x, y, size * this.dpr, 0, c[0], c[1], c[2], a], n++ * 8); };
    this.motes = this.motes.filter((m) => {
      m.t += dt;
      if (m.t < 0) return true;
      const p = m.t / m.life;
      if (p >= 1) return false;
      const e = m.petal ? p : p * p * (3 - 2 * p), q = 1 - e, sway = m.petal ? Math.sin(m.t * 1.6 + m.life * 9) * 9 : 0;
      put(q * q * q * m.x + 3 * q * q * e * m.bx + 3 * q * e * e * m.cx + e * e * e * m.ex + sway, q * q * q * m.y + 3 * q * q * e * m.by + 3 * q * e * e * m.cy + e * e * e * m.ey, m.size, m.c, Math.min(1, p * 7, (1 - p) * 4) * (m.petal ? 0.6 : 0.85));
      return true;
    });
    // Fireflies come out with the lanterns.
    const f = this.k[3];
    if (f > 0) for (let i = 0; i < 9; i++) {
      const t = this.flyT + now * (0.11 + 0.012 * i) * (this.still ? 0 : 1), [x, y] = this.spot([0.5 + 0.46 * Math.sin(t * 1.1 + i * 2.4) * Math.cos(t * 0.37 + i), 0.44 + 0.34 * Math.sin(t * 0.83 + i * 1.7)]);
      put(x, y, 9, [1, 0.8, 0.38], f * (0.25 + 0.75 * Math.max(0, Math.sin(now * 0.9 + i * 1.9)) ** 2) * (0.7 + this.breath * 0.5));
    }
    return n;
  }
}
