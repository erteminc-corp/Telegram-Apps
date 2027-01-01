// What the player's cars can wear: colours cost nothing, skins are unlocked with parts from the runs.
// A skin is a few lines of shader drawn on the paint in the car's own metres, so it fits every car, needs no
// pictures and takes the chosen colour as its ground. Rust, dirt and dents lie on top of it as on plain paint.
export const COLOURS = {
  red: 0x8a1715,
  orange: 0xb04d14,
  yellow: 0xc08a1a,
  lime: 0x6f8f24,
  green: 0x1f4d33,
  teal: 0x1d6b69,
  sky: 0x4f83a6,
  blue: 0x1d3468,
  violet: 0x55307a,
  pink: 0xb04a78,
  cream: 0xcfc4a2,
  grey: 0x63676b,
  black: 0x141518,
} as const;
/** "own" is what the car left the factory in. */
export type Colour = keyof typeof COLOURS | "own";
export type SkinId = "none" | "stripes" | "checkers" | "hazard" | "tiger" | "camo" | "flames" | "slime" | "bones" | "neon" | "gold";
export interface SkinSpec {
  id: SkinId;
  name: [en: string, uk: string];
  /** parts */
  price: number;
  /** how much of the car's rust is left under it */
  rust: number;
  /** the picture on its button, 72 by 36, drawn over the car's colour */
  art: string;
}
const K = "#0d0e11",
  W = "#d9ceb0";
const row = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join("");
/** The order is the number the shader knows a skin by. */
export const SKINS: SkinSpec[] = [
  { id: "none", name: ["Plain", "Без скіна"], price: 0, rust: 1, art: "" },
  { id: "stripes", name: ["Racing stripes", "Гоночні смуги"], price: 150, rust: 0.7, art: `<path fill="${W}" d="M0 8h72v7H0zM0 21h72v7H0z"/>` },
  {
    id: "checkers",
    name: ["Checkers", "Шашечки"],
    price: 200,
    rust: 0.7,
    art: `<path fill="${W}" d="M0 10h72v16H0z"/><path fill="${K}" d="${row(5, (i) => `M${i * 16} 10h8v8h-8zM${i * 16 + 8} 18h8v8h-8z`)}"/>`,
  },
  {
    id: "hazard",
    name: ["Danger zone", "Небезпечна зона"],
    price: 300,
    rust: 0.8,
    art: `<path fill="#c98a12" d="M0 12h72v24H0z"/><path fill="${K}" d="${row(6, (i) => `M${i * 15 - 6} 36l14-24h8l-14 24z`)}"/>`,
  },
  {
    id: "tiger",
    name: ["Tiger", "Тигр"],
    price: 400,
    rust: 0.6,
    art: `<path fill="${K}" d="${row(5, (i) => `M${i * 15 + 3} 0c6 9-2 14 3 21 0-7 7-12 2-21zM${i * 15 + 11} 36c-5-8 3-11-1-17-1 6-7 9-4 17z`)}"/>`,
  },
  {
    id: "camo",
    name: ["Camouflage", "Камуфляж"],
    price: 500,
    rust: 0.8,
    art: `<path fill="${K}" opacity=".6" d="M0 6c9-8 18 0 25 3s2 12-8 10S3 24 0 18zM38 20c8-7 20-4 23 3s-8 13-17 12-14-9-6-15z"/><path fill="#8d8462" opacity=".75" d="M31 0h20c-1 8-8 9-13 8s-8-4-7-8zM10 36c0-8 8-10 14-8s6 6 4 8zM62 8c5-4 10-2 10 4s-7 7-10 4-3-6 0-8z"/>`,
  },
  {
    id: "flames",
    name: ["Flames", "Полум’я"],
    price: 700,
    rust: 0.5,
    art: `<path fill="#a3200a" d="M72 0v36H14c12-1 18-5 20-9-9 1-20 1-27-3 12 1 20-2 24-6-8 0-15-2-20-6 14 2 26 0 31-4-4-3-9-5-14-8z"/><path fill="#e69419" d="M72 4v28H42c6-2 9-4 10-8-5 1-12 0-16-2 8 0 13-3 16-7-5 0-9-1-12-3 9 0 20-3 24-8z"/>`,
  },
  {
    id: "slime",
    name: ["Slime", "Слиз"],
    price: 900,
    rust: 0.9,
    art: `<path fill="#62c21d" d="M0 0h72v9c-3 0-3 12-6 12s-2-10-6-10-2 19-6 19-3-18-7-18-2 7-5 7-2-8-6-8-2 21-6 21-3-19-7-19-2 10-5 10-3-11-6-11-2 15-6 15-3-16-6-16z"/>`,
  },
  {
    id: "bones",
    name: ["Skeleton", "Скелет"],
    price: 1200,
    rust: 0.6,
    art: `<path fill="${K}" d="M0 0h72v36H0z"/><path fill="none" stroke="${W}" stroke-width="3.4" stroke-linecap="round" d="${row(5, (i) => `M${i * 10 + 28} 6c5 7 4 17-2 24`)}"/><path fill="${W}" d="M12 5c7 0 10 5 10 10 0 4-2 6-4 7v6H7v-6c-3-1-4-4-4-7 0-5 3-10 9-10z"/><path fill="${K}" d="M8 13a3 3 0 1 0 .1 0zM17 13a3 3 0 1 0 .1 0z"/>`,
  },
  {
    id: "neon",
    name: ["Neon", "Неон"],
    price: 1600,
    rust: 0.15,
    art: `<path fill="#08090d" d="M0 0h72v36H0z"/><path fill="none" stroke="var(--g)" stroke-width="1.6" d="M0 9h72M0 27h72M10 27l8-18M20 27l8-18M30 27l8-18"/><path fill="none" stroke="var(--g)" stroke-width="6" opacity=".22" d="M0 9h72M0 27h72"/>`,
  },
  {
    id: "gold",
    name: ["Solid gold", "Чисте золото"],
    price: 2500,
    rust: 0,
    art: `<path fill="#a8741a" d="M0 0h72v36H0z"/><path fill="#f3cf72" d="M0 24L72 2v9L0 33z" opacity=".85"/><path fill="#6b430c" d="M0 36L72 18v18z" opacity=".7"/>`,
  },
];

/** Shader side. L: metres in the car, M: its normal, no and fi: coarse and fine noise. */
export const SKIN_GLSL = /* glsl */ `
uniform int uSkin; uniform vec4 uBody; uniform vec4 uGlass; uniform vec3 uInk; // body: length, half width, belt, roof. glass: sill, foot and top of the windscreen, foot of the rear window
float gPx; float cut(float d){ return clamp(.5-d/gPx,0.,1.); }
float h1(float x){ return fract(sin(x*91.73+4.1)*437.58); }
float comb(float x,float w){ return abs(fract(x/w)-.5)*w; }
float skull(vec2 p){ float d=min(length(p*vec2(1.,1.08))-1.,length(max(abs(p-vec2(0.,-.98))-vec2(.42,.34),0.))-.12); vec2 e=vec2(abs(p.x)-.42,p.y+.16); d=max(d,.31-length(e*vec2(1.,1.1)));
  d=max(d,.15-length((p+vec2(0.,.62))*vec2(1.5,.9))); return max(d,min(.05-comb(p.x+.14,.28),-1.02-p.y)); }
void skin(inout vec3 p,inout vec3 glow,inout float metal,bool second,vec3 L,vec3 M,vec3 no,vec3 fi){
  float len=uBody.x, W=uBody.y, belt=uBody.z, sill=uGlass.x, x=abs(L.x), y=L.y, z=L.z; vec3 a=abs(M); bool top=a.y>.62, side=!top&&a.x>a.z, up=y>belt+.05;
  float lod=log2(float(textureSize(uTex,0).x)/32.); // blurred noise: soft patches
  float u=side?z:L.x, worn=smoothstep(.16,.30,fi.r*.55+no.g*.45), d, k; const vec3 INK=vec3(.018,.019,.023), BONE=vec3(.64,.57,.40);
  if(uSkin==1){ if(!side) p=mix(p,second?uPaint:(dot(uPaint,vec3(.33))>.16?INK:BONE),cut(min(abs(x-.17)-.085,abs(x-.305)-.012))*worn); }
  else if(uSkin==2){ if(!top){ float v=belt-.07-y; d=abs(v-.1)-.1; float i=cut(comb(u,.2)-.05), j=cut(-v+.1); p=mix(p,mix(INK,BONE,mix(i,1.-i,j)),cut(d)*worn); p=mix(p,INK,cut(abs(abs(v-.1)-.118)-.006)*worn); } }
  else if(uSkin==3){ float t=side?z-y:top?z+x:x-y; d=side?y-sill-.21:top?len-.42-z:y-belt+.05; if(top&&up) d=abs(abs(z-uGlass.z+.16))-.13; p=mix(p,mix(vec3(.66,.36,.018),INK,cut(comb(t,.24)-.06)),cut(d)*worn); p=mix(p,INK,cut(abs(d-.012)-.012)*worn); }
  else if(uSkin==4){ vec3 b=textureLod(uTex,vec3((top?L.xz:side?L.zy:L.xy)*.42+.2,31.),lod).rgb; float e=(b.r-.5)*.85, f=b.b-.5, t, w; if(top){ t=z+e*.34+x*.22; w=smoothstep(.02,.75,x/W); } else if(side){ float h=clamp((y-sill)/(belt-sill),0.,1.); t=z+e*.34+f*.16; w=up?1.:max(smoothstep(.45,1.,h),smoothstep(.42,.0,h)*.8); } else { t=y+e*.2+x*.25; w=smoothstep(.05,.8,x/W); }
    d=comb(t,top||side?.36:.22)-(top||side?.085:.05)*w; p=mix(p,INK,cut(d)*worn); }
  else if(uSkin==5){ vec2 q=(top?L.xz:side?L.zy:L.xy)*.30+(top?.1:.53); float b=textureLod(uTex,vec3(q,31.),lod).r, c=textureLod(uTex,vec3(q*1.15+.41,31.),lod).r; vec3 o=p; p=mix(p,mix(o,vec3(.32,.28,.16),.72),cut((.50-b)*.5)); p=mix(p,o*.34+.008,cut((.43-c)*.5)); p=mix(p,INK,cut((b+c-.80)*.35)*.9); }
  else if(uSkin==6){ float s,t,r; if(side){ s=up?uGlass.z-z:len-z; t=y*1.05; r=up?.9:2.1; } else if(top){ s=up?uGlass.z+.1-z:len-z; t=L.x; r=up?1.25:1.7; } else { s=z>0.?0.:y-sill+.08; t=L.x*1.2; r=.62; }
    float q=t*4.2+.34*sin(s*4.6+t*2.)+.3, c=floor(q), g=pow(sin((q-c)*3.1416),.75), R=r*(.16+(.46+.5*h1(c+(side?3.:0.)))*g); d=(s-R)*.34; k=clamp(s/max(R,.05),0.,1.);
    p=mix(p,INK,cut(d-.012)*worn); p=mix(p,mix(mix(vec3(.90,.50,.05),vec3(.74,.13,.008),smoothstep(.15,.62,k)),vec3(.30,.012,.004),smoothstep(.6,1.,k)),cut(d)*worn); }
  else if(uSkin==7){ const vec3 GOO=vec3(.15,.50,.025); float m=0., hi; if(top){ d=(.50-no.r)*.5; m=cut(d); hi=smoothstep(.0,-.07,d); } else { float v=(up?uBody.w:belt)-y, c=floor(u*6.5), q=(fract(u*6.5)-.5)/6.5, h=h1(c+(side?0.:31.)), n=.05+(up?.18:.46)*h*h, w=.026+.03*h1(c+7.); d=v<n?abs(q)-w:length(vec2(q,v-n))-w*1.12; d=min(d,v-.045-.018*sin(u*19.)); m=cut(d); hi=smoothstep(.0,-.03,d); }
    p=mix(p,GOO*(.45+.9*hi),m); glow+=GOO*.20*m*(.5+hi); metal=-m; }
  else if(uSkin==8){ vec3 o=p*.07+.006; bool boot=uGlass.w+len>.4; if(top){ if(!up&&z>uGlass.y) d=len-uGlass.y>.5?skull(vec2(L.x,mix(uGlass.y,len,.66)-z+.02)/.21)*.21:1.; else if(!up&&boot) d=skull(vec2(L.x,z+mix(len,-uGlass.w,.5)+.02)/.20)*.20; else { d=min(x-.036-.02*cos(z*39.3),max(comb(z+x*.3,.30)-.032,x-W*.74)); } } else if(side){ float h=clamp((y-sill)/(belt-sill),0.,1.); d=up?1.:max(comb(z-.34*(1.-h)*(1.-h)+.1,.26)-.040+.012*h,abs(y-(belt+sill)*.5-.02)-(belt-sill)*.5+.10); } else { d=z>0.||boot?1.:skull(vec2(x-W*.60,y-belt+.19)/.125)*.125; }
    p=mix(o,BONE*(.72+.4*no.g),cut(d)*worn); }
  else if(uSkin==9){ p=p*.05+vec3(.004,.004,.006); if(top) d=up?abs(x-W*.60)-.010:min(comb(z,.25)-.006,comb(L.x+.125,.25)-.006); else { d=min(abs(y-belt+.07)-.009,abs(y-sill-.08)-.009); float q=side?z+y*.5:x+y*.5; d=min(d,max(comb(q,.17)-.008,max(max(y-belt+.07,sill+.08-y),side?z+len*.52:W*.52-x))); if(up) d=abs(y-uBody.w+.085)-.008; }
    k=.72+.38*sin(uTime*2.6-z*2.4); glow+=uInk*(cut(d)*1.5+.16*exp(-max(d,0.)*34.))*k; }
  else if(uSkin==10){ p=vec3(.17,.078,.008)*(.8+.4*no.g); metal=1.; }
}
`;
/** The glow of the neon skin: the paint's own hue at full strength, ice blue for greys. */
export const inkOf = (r: number, g: number, b: number): [number, number, number] => {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b);
  if (hi - lo < hi * 0.45) return [0.1, 0.75, 1];
  const f = (v: number) => 0.03 + 0.97 * ((v - lo) / (hi - lo)) ** 0.8;
  return [f(r), f(g), f(b)];
};
