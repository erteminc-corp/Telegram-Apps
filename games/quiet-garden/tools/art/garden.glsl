// The garden. SW, SG, ST, SL, SM (0 or 1) say which parts are awake:
// water, grass, tree, lanterns, mushrooms.
#define STEP .8
#define NL 4
#define ALPHA 0
#define SKY0 vec3(.006,.010,.016)
#define SKY1 vec3(.035,.065,.09)
#define KD normalize(vec3(-.55,.9,.5))
#define KC vec3(.36,.48,.60)
#define SK 7.
#define AMB 2.0
#define RIM vec3(.03,.07,.09)
#define RO vec3(0.,3.75,6.5)
#define TA vec3(0.,.40,0.)
#define FOC 4.4
#define GL .55
#define EXPO 1.35
vec4 lp(int i){if(i==0)return vec4(-.86,.60,.42,2.1*SL);if(i==1)return vec4(.92,.60,.10,1.7*SL);if(i==2)return vec4(.02,.16,.62,.9*SW);return vec4(-.95,.30,-.10,.55*SM);}
vec3 lc(int i){if(i<2)return vec3(1.,.60,.25);if(i==2)return vec3(.25,.95,.95);return vec3(.62,.45,1.);}
vec2 lamp(vec3 l,float id){float la=min(cap(l,vec3(0,-.05,0),vec3(0,.36,0),.026),min(ell(l-vec3(0,.73,0),vec3(.205,.05,.205)),cyl(l-vec3(0,.38,0),.13,.022,.01)));la=min(la,cap(l,vec3(0,.76,0),vec3(0,.81,0),.022));vec2 r=vec2(la,6.);return U(r,vec2(ell(l-vec3(0,.54,0),vec3(.118,.145,.118)),7.));}
vec2 shroom(vec3 m,float s){float hh=(.13+.10*h1(s+3.));m.x+=m.y*m.y*.6*(h1(s+7.)-.5);vec2 r=vec2(cap2(m,vec3(0,-.04,0),vec3(0,hh,0),.024,.016),10.);vec3 k=m-vec3(0,hh,0);float w=.07+.045*h1(s+1.);return U(r,vec2(max(ell(k,vec3(w,w*.85,w)),-k.y-.012),11.));}
vec2 map(vec3 p){
 vec3 q=p;float bd=length(q-vec3(0,.3,0))-1.95;if(bd>.4)return vec2(bd,2.);
 float a=atan(q.z,q.x);vec2 r;
 float n=ns(vec3(q.xz*2.6,1.));float n2=ns(q*vec3(5.,2.,5.));
 float isl=cyl(q-vec3(0,-.16,0),1.30+.07*sin(a*5.)+.04*sin(a*9.+1.),.16,.13);
 float rock=ell(q-vec3(.05,-.30,0),vec3(1.12,.62,1.08))+.16*(n2-.5)+.05*(ns(q*11.)-.5);rock=max(rock,q.y+.1);
 isl=smin(isl,rock*.8,.14);
 float pond=length((q.xz-vec2(.04,.60))*vec2(1.,1.42))-.50+.03*sin(a*7.);
 float gr=smoothstep(-.25,-.02,q.y)*smoothstep(-.02,.10,pond);
 float ter=isl-n*.05-(.012*ns(q*28.)+.010*ns(q*60.))*(1.+gr);
 ter=max(ter,-(max(pond,-q.y-.12)));
 r=vec2(ter*.75,2.);
 r=U(r,vec2(max(max(q.y+.045,pond-.03),-q.y-.14),3.));
 vec3 t=q-vec3(.02,0.,-.42);
 float tr=cap2(t,vec3(0,-.1,0),vec3(.09,.55,0),.135,.08);tr=smin(tr,cap2(t,vec3(.09,.5,0),vec3(-.36,.95,.08),.075,.035),.1);tr=smin(tr,cap2(t,vec3(.09,.5,0),vec3(.48,.95,-.05),.075,.035),.1);tr=smin(tr,cap2(t,vec3(0,-.02,0),vec3(-.24,-.03,.18),.07,.03),.1);tr=smin(tr,cap2(t,vec3(0,-.02,0),vec3(.26,-.03,.14),.07,.03),.1);
 r=U(r,vec2((tr-.014*ns(t*vec3(18,5,18)))*.9,4.));
 float lf=min(length((t-vec3(-.46,1.06,.10))*vec3(1.,1.15,1.))-.38,min(length((t-vec3(.02,1.30,-.05))*vec3(1.,1.15,1.))-.46,length((t-vec3(.52,1.08,-.02))*vec3(1.,1.15,1.))-.37));lf=min(lf,length((t-vec3(.20,1.04,.22))*vec3(1.,1.2,1.))-.27);
 if(lf<.25){lf+=.11*(ns(t*8.)-.5)+.09*(ns(t*20.)-.5)+.03*(ns(t*44.)-.5);lf*=.55;}
 r=U(r,vec2(lf,5.));
 r=U(r,lamp(q-vec3(-.86,.0,.42),0.));r=U(r,lamp(q-vec3(.92,.0,.10),1.));
 // lilies on the water
 vec3 w=q-vec3(-.16,-.035,.52);r=U(r,vec2(max(ell(w,vec3(.13,.020,.12)),-.0+.012-length(w.xz-vec2(.1,.08))*.2),9.));
 vec3 f=w-vec3(-.01,.03,0);float fa=atan(f.z,f.x);float pt=ell(f-vec3(0,.02,0),vec3(.075+.022*cos(fa*6.),.05,.075+.022*cos(fa*6.)));r=U(r,vec2(pt*.6,8.));
 w=q-vec3(.27,-.035,.70);r=U(r,vec2(ell(w,vec3(.10,.018,.095)),9.));w=q-vec3(.13,-.035,.42);r=U(r,vec2(ell(w,vec3(.075,.016,.07)),9.));
 for(int i=0;i<6;i++){float s=float(i);r=U(r,shroom(q-vec3(-1.12+.10*s+.03*sin(s*9.),.0,-.10+.13*sin(s*2.4)-.05*s),s));}
 for(int i=0;i<3;i++){float s=float(i)+10.;r=U(r,shroom(q-vec3(.62+.13*float(i),.0,-.62+.07*sin(s*3.)),s));}
 for(int i=0;i<9;i++){float s=float(i);float b=s*.74+.2;vec3 o=q-vec3(.04+.60*cos(b),-.0,.60+.42*sin(b));o.xz*=rot(b);r=U(r,vec2(ell(o,vec3(.10+.05*h1(s),.075+.02*h1(s+4.),.09+.03*h1(s+2.))),12.));}
 return r;}
vec3 msk(float id){if(id>2.5&&id<3.5)return vec3(1,0,0);if(id>4.5&&id<5.5)return vec3(0,1,0);return vec3(0);}
M mat(float id,vec3 p,vec3 n){vec3 q=p,z=vec3(0);
 if(id<2.5){float up=smoothstep(.25,.6,n.y)*smoothstep(-.30,-.10,p.y);vec3 rk=mix(vec3(.035,.042,.052),vec3(.075,.082,.09),fbm(p*6.));rk=mix(rk,rk*vec3(1.35,1.05,.8),SG*.7);
  vec3 g0=mix(vec3(.050,.058,.066),vec3(.075,.085,.092),ns(p*14.));vec3 g1=mix(vec3(.03,.125,.055),vec3(.13,.26,.075),ns(p*13.)*.6+.4*ns(p*40.));
  vec2 c=p.xz*9.;vec2 ci=floor(c);float e=h2(ci+7.);vec2 fo=ci+.5+.5*(vec2(h2(ci+1.),h2(ci+3.))-.5);float fl=step(.80,e)*smoothstep(.17,.11,length(c-fo));vec3 fc=e>.93?vec3(1.,.82,.35):vec3(.95,.95,.88);
  g1=mix(g1,fc,fl);return M(mix(rk,mix(g0,g1,SG),up),.95,0.,up*SG*(fl*fc*.35+vec3(.004,.016,.004)),.30*SG*up);}
 if(id<3.5){float d=length((q.xz-vec2(.04,.60))*vec2(1.,1.42));return M(mix(vec3(.016,.020,.026),vec3(.02,.22,.25),SW),.05,.2*(1.-SW),SW*mix(vec3(.01,.20,.23),vec3(.0,.035,.06),smoothstep(.05,.5,d))*(.75+.5*ns(vec3(q.xz*7.,2.))),0.);}
 if(id<4.5)return M(mix(vec3(.05,.052,.056),vec3(.15,.08,.05),ST)*(.7+.6*ns(p*vec3(20.,4.,20.))),.85,0.,z,0.);
 if(id<5.5){float v=ns(p*11.);vec3 b=mix(vec3(.42,.07,.14),vec3(.86,.34,.40),v);return M(mix(vec3(.052,.058,.066)*(.8+.5*v),b,ST),.9,0.,ST*b*.07,.15+.55*ST);}
 if(id<6.5)return M(mix(vec3(.065,.068,.072),vec3(.12,.085,.06),SL),.6,0.,z,0.);
 if(id<7.5){float rb=smoothstep(.03,.0,abs(fract((p.y-.38)*14.)-.5)*.2);return M(mix(vec3(.10,.105,.115),vec3(1.,.6,.3),SL)*(1.-.3*rb),.6,0.,SL*vec3(3.0,1.55,.55)*(1.-.35*rb),0.);}
 if(id<8.5)return M(mix(vec3(.09,.095,.105),vec3(.95,.72,.80),SW),.6,0.,SW*vec3(.30,.16,.20),.5);
 if(id<9.5)return M(mix(vec3(.05,.055,.06),vec3(.05,.28,.13),SW),.5,0.,z,.2);
 if(id<10.5)return M(mix(vec3(.07),vec3(.55,.48,.55),SM),.7,0.,SM*vec3(.10,.07,.14),.4);
 if(id<11.5)return M(mix(vec3(.07,.075,.085),vec3(.45,.28,.80),SM),.5,0.,SM*vec3(.34,.20,.75),.4);
 return M(vec3(.085,.092,.10)*(.7+.6*ns(p*9.)),.6,0.,z,0.);}
