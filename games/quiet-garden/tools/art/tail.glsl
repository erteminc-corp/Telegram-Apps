// Ray marcher shared by the garden and the tray. Runs offline only.
vec2 march(vec3 o,vec3 d,float mx,int n){float t=.02;vec2 h=vec2(0);for(int i=0;i<260;i++){if(i>=n)break;h=map(o+d*t);if(abs(h.x)<.0006*t+.0004)return vec2(t,h.y);t+=h.x*STEP;if(t>mx)break;}return vec2(-1.);}
vec3 nor(vec3 p){vec2 e=vec2(.0012,-.0012);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
float shd(vec3 o,vec3 d,float mx,float k){float r=1.,t=.03;for(int i=0;i<48;i++){float h=map(o+d*t).x;r=min(r,k*h/t);t+=clamp(h*STEP,.015,.25);if(r<.004||t>mx)break;}r=clamp(r,0.,1.);return r*r*(3.-2.*r);}
float ao(vec3 p,vec3 n){float s=0.,w=1.;for(int i=1;i<6;i++){float h=.05*float(i)*float(i)*.35;s+=(h-map(p+n*h).x)*w;w*=.72;}return clamp(1.-2.2*s,0.,1.);}
vec3 sky(vec3 d){float y=d.y*.5+.5;return mix(SKY0,SKY1,smoothstep(.3,1.,y));}
vec3 spec(vec3 n,vec3 v,vec3 l,float r,vec3 f0){vec3 h=normalize(l+v);float a=r*r,nh=max(dot(n,h),0.),nl=max(dot(n,l),0.),nv=max(dot(n,v),.05);float q=nh*nh*(a*a-1.)+1.;float D=a*a/(PI*q*q+1e-5);float k=a*.5+.05;float G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);return (f0+(1.-f0)*pow(1.-max(dot(h,v),0.),5.))*D*G*nl;}
vec3 lit(vec3 p,vec3 d,float id,bool full,out vec3 N,out M m){
 vec3 n=nor(p);m=mat(id,p,n);N=n;vec3 v=-d;vec3 f0=mix(vec3(.04),m.c,m.m);vec3 al=m.c*(1.-m.m);
 float A=ao(p,n);float s=full?shd(p+n*.004,KD,12.,SK):1.;float nl=max(dot(n,KD),0.);
 vec3 c=al*KC*nl*s/PI*3.+spec(n,v,KD,m.r,f0)*KC*s*2.;
 c+=al*KC*m.s*pow(clamp(dot(n,KD)*.5+.5,0.,1.),2.)*.5;
 c+=al*mix(SKY0,SKY1,n.y*.5+.5)*AMB*A;
 float fr=pow(1.-max(dot(n,v),0.),4.);c+=RIM*fr*A*(1.-m.r*.6);
 for(int i=0;i<NL;i++){vec4 L=lp(i);vec3 q=L.xyz-p;float D=length(q);vec3 l=q/D;float w=L.w/(1.+D*D*6.);float sh=(full&&i<2)?shd(p+n*.004,l,D-.1,8.):1.;
  c+=lc(i)*w*sh*(al*(max(dot(n,l),0.)+m.s*.35)*1.6+spec(n,v,l,max(m.r,.12),f0)*1.2);}
 return c+m.e;}
vec3 glow(vec3 o,vec3 d,float t){vec3 c=vec3(0);for(int i=0;i<NL;i++){vec4 L=lp(i);vec3 q=L.xyz-o;float a=dot(q,d);if(a<0.||a>t+.25)continue;float r=length(q-d*a);c+=lc(i)*L.w*GL*(.0022/(r*r+.0025)+.05*exp(-r*3.));}return c;}
float gA=0.;
vec3 shade(vec2 fc){
 vec2 u=(fc-.5*R)/R.y*2.;vec3 f=normalize(TA-RO),r=normalize(cross(f,vec3(0,1,0))),up=cross(r,f);vec3 d=normalize(f*FOC+r*u.x+up*u.y);
 
#ifdef ORTHO
 vec3 ro=RO+(r*u.x+up*u.y)*FOC;d=f;
#else
 vec3 ro=RO;
#endif
 vec2 h=march(ro,d,30.,260);vec3 c;float t=30.;gA=0.;
 if(h.x>0.){t=h.x;gA=1.;vec3 p=ro+d*t,n;M m;c=lit(p,d,h.y,true,n,m);
  if(m.r<.35){vec3 rd=reflect(d,n);float F=mix(.05,.75,m.m)+(1.-mix(.05,.75,m.m))*pow(1.-max(dot(n,-d),0.),5.);F*=1.-m.r*1.6;
   vec2 g=march(p+n*.006,rd,12.,90);vec3 rc;if(g.x>0.){vec3 n2;M m2;rc=lit(p+rd*g.x,rd,g.y,false,n2,m2);}else{rc=sky(rd);g.x=12.;}
   rc+=glow(p,rd,g.x)*.6;c+=rc*F*mix(vec3(1),m.c,m.m);}
  }
 else c=vec3(0);
#ifdef MASK
 return h.x>0.?msk(h.y):vec3(0);
#endif
 return c+glow(ro,d,t);}
vec3 tone(vec3 c){c=min(c,vec3(8.))*EXPO;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
void main(){vec3 c=vec3(0);float a=0.;vec2 fc=gl_FragCoord.xy+OFF;
 for(int i=0;i<AA;i++)for(int j=0;j<AA;j++){vec3 q=shade(fc+(vec2(float(i),float(j))+.5)/float(AA)-.5);
#ifndef MASK
 q=tone(q);
#endif
 c+=q;a+=gA;}
 float k=1./float(AA*AA);gl_FragColor=vec4(c*k,ALPHA>0?a*k:1.);}
