// The tray (PEB < 0) and single pebbles (PEB = kind + variant * 5), seen by a
// parallel camera, so one pebble picture fits every place on the tray.
#define STEP .85
#define NL 1
#define ALPHA 1
#define ORTHO
#define SKY0 vec3(.010,.016,.022)
#define SKY1 vec3(.10,.15,.18)
#define KD normalize(vec3(-.5,.95,.12))
#define KC vec3(.60,.68,.74)
#define SK 7.
#define AMB 1.9
#define RIM vec3(.03,.07,.08)
#define RO vec3(0.,17.659,9.389)
#define TA vec3(0.)
#define GL 0.
#define EXPO 1.3
vec4 lp(int i){return vec4(0.,3.,6.,0.);}
vec3 lc(int i){return vec3(1.);}
vec2 map(vec3 p){
 if(PEB<0){
  float d=box(p-vec3(0,-.36,0),vec3(3.72,.34,2.06),.26);
  for(int i=0;i<7;i++){vec3 c=p-vec3(float(i)-3.,.10,0.);d=max(d,-(length(vec3(c.x,c.y,max(abs(c.z)-1.36,0.)))-.455));}
  return vec2(d-.004*ns(p*9.),1.);}
 float s=float(PEB);vec3 q=p;q.xz*=rot(.35*sin(s*5.));
 float d=ell(q,vec3(.425,.30,.385)*(1.+.055*vec3(sin(s*9.),0.,sin(s*4.+1.))));d+=.03*(ns(q*2.6+s*3.)-.5);return vec2(d*.9,2.);}
vec3 msk(float id){return vec3(1);}
M mat(float id,vec3 p,vec3 n){vec3 z=vec3(0);
 if(id<1.5){float w=smoothstep(.0,-.22,p.y);return M(mix(vec3(.040,.056,.064),vec3(.020,.029,.035),w)*(.9+.2*ns(p*vec3(2.,2.,30.))),.42,0.,z,0.);}
 float s=float(PEB),k=mod(s,5.),v=floor(s/5.);vec3 q=p+v*3.1;
 if(k<.5){vec2 o=p.xz-vec2(.10-.2*v,-.08);float b=sin((length(o*vec2(1.,1.15))+.05*ns(q*5.))*44.);vec3 c=mix(vec3(.02,.23,.29),vec3(.40,.72,.74),smoothstep(.45,.95,b)*.75);return M(c,.13,0.,c*.03,.45);}
 if(k<1.5){float f=smoothstep(.62,.70,ns(q*17.));vec3 c=mix(vec3(.12,.33,.10),vec3(.24,.46,.13),ns(q*4.));c=mix(c,vec3(.025,.09,.035),f*.85);return M(c,.22,0.,c*.02,.45);}
 if(k<2.5){float m=abs(ns(q*vec3(3.,3.,7.)+2.*ns(q*3.))-.5);vec3 c=mix(vec3(.96,.74,.70),vec3(.62,.19,.25),smoothstep(.0,.10,m));return M(c,.17,0.,c*.02,.5);}
 if(k<3.5){float r=length(p.xz*vec2(1.,1.1));vec3 c=mix(vec3(1.,.66,.24),vec3(.62,.26,.05),smoothstep(.05,.40,r));return M(c,.10,0.,vec3(.55,.25,.05)*smoothstep(.34,.0,r),.6);}
 vec2 c2=p.xz*8.2+v*3.7;vec2 ci=floor(c2);vec2 fo=ci+.5+.35*(vec2(h2(ci+1.),h2(ci+5.))-.5);float dt=smoothstep(.27,.20,length(c2-fo))*step(.35,h2(ci+11.));vec3 c=mix(vec3(.20,.11,.42),vec3(.34,.20,.58),ns(q*4.));return M(mix(c,vec3(.88,.82,.98),dt*.9),.18,0.,c*.03,.45);}
