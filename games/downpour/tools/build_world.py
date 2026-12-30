# Builds the yard: mesh, colliders, lamps, and light baked with Cycles.
# python build_world.py <sheet.json> [samples]   (needs bpy, numpy, scipy, pillow)
import sys,json,math,struct,gzip,time,numpy as np
from geo import *
SH=json.load(open(sys.argv[1]));SAMPLES=int(sys.argv[2]) if len(sys.argv)>2 else 128
W=Mesh();rng=np.random.default_rng(7)
solids=[];barrels=[];lamps=[];neons=[]
def solid(x,z,hx,hz,a=0,h=2.6,kind=0): solids.append([round(x,3),round(z,3),round(hx,3),round(hz,3),round(a,4),h,kind])
RED=(.50,.12,.09);BLUE=(.09,.23,.40);TEAL=(.07,.36,.35);SAND=(.62,.46,.22);GREY=(.55,.57,.58);GREEN=(.17,.33,.19);DARK=(.09,.10,.11);STEEL=(.36,.38,.40);CONC=(.44,.44,.43);WOOD=(.50,.36,.21);YEL=(.80,.52,.06)

def container(x,z,ry,col,mk=0,num=0,y=0.,sol=True,L=6.06):
    m=Mesh();w,h=2.44,2.6;k=dict(col=col,rough=.42,metal=.25);t=.13
    for sx in(-1,1):
        for sz in(-1,1):
            box(m,sx*(L/2-t/2),0,sz*(w/2-t/2),t,h,t,b=0,seg=1.,**k)
            for yy in((0,h-.13) if sol else ()):box(m,sx*(L/2-.09),yy,sz*(w/2-.09),.185,.13,.185,b=0,col=tuple(c*.6 for c in col),rough=.5,metal=.4)
    for sz in(-1,1):
        box(m,0,.02,sz*(w/2-.06),L-.2,.15,.12,b=0,seg=1.2,**k);box(m,0,h-.1,sz*(w/2-.05),L-.2,.1,.1,b=.02 if sol else 0,seg=1.,**k)
        panel(m,(-sz*(L/2-t),.16,sz*(w/2-.035)),(sz,0,0),(0,1,0),(0,0,sz),L-2*t,h-.26,rows=3 if sol else 1,period=.46,**k)
    for sx in(-1,1):box(m,sx*(L/2-.05),h-.11,0,.1,.11,w-.2,b=0,seg=1.,**k)
    panel(m,(-L/2+.1,h-.03,w/2-.1),(1,0,0),(0,0,-1),(0,1,0),L-.2,w-.2,period=.5,depth=.03,rows=3 if sol else 1,**k)
    panel(m,(-L/2+.03,.16,-(w/2-t)),(0,0,1),(0,1,0),(-1,0,0),w-2*t,h-.26,rows=3 if sol else 1,**k)
    # doors
    for s in(-1,1):
        box(m,L/2-.05,.16,s*.56,.05,h-.28,1.08,b=0,seg=.8,skip='-x',**k)
        for q in((.3,.8) if sol else ()):
            tube(m,(L/2+.01,.12,s*q),(L/2+.01,h-.1,s*q),.022,n=5,cap=False,col=(.6,.61,.62),rough=.35,metal=.8)
            box(m,L/2+.02,1.05,s*q-.12*s,.03,.05,.3,b=0,col=(.55,.55,.56),rough=.4,metal=.8)
    u=SH['mark%d'%mk]
    for sz in(-1,1):quad(m,(-sz*(L/2-.5),1.25,sz*(w/2+.004)),(sz*2.9,0,0),(0,.95,0),u,nx=5,ny=2,col=col,rough=.45,metal=.1)
    quad(m,(-.8,h+.006,.75),(1.35,0,0),(0,0,-1.45),SH['num%d'%num],nx=3,ny=3,col=col,rough=.45,metal=.1)
    W.join(m,(x,y,z),ry)
    if sol:solid(x,z,L/2,w/2,ry,2.6)
def crate(x,z,s=1.2,ry=0.,y=0.,sol=True):
    m=Mesh();k=dict(rough=.8);c=np.array(WOOD)*(.8+.35*rng.random());c2=tuple(c*.78);c=tuple(c);h=s*.92
    box(m,0,.05,0,s*.94,h-.1,s*.94,b=0,seg=.6,col=c2,**k)
    for i in range(4):
        q=(-1.5+i)*s*.245
        box(m,0,h-.07,q,s*.99,.05,s*.225,b=0,seg=.7,col=tuple(np.array(c)*(.88+.24*rng.random())),**k)
    for sx in(-1,1):
        for sz in(-1,1):box(m,sx*(s/2-.05),0,sz*(s/2-.05),.1,h-.02,.1,b=.012,seg=1.,skip='-y',col=c,**k)
        for yy in(.02,h-.17):
            box(m,sx*(s/2-.02),yy,0,.04,.1,s*.8,b=0,seg=.7,col=c,**k);box(m,0,yy,sx*(s/2-.02),s*.8,.1,.04,b=0,seg=.7,col=c,**k)
    W.join(m,(x,y,z),ry)
    if sol:solid(x,z,s/2,s/2,ry,h)
def barrel(x,z,col=RED,y=0,live=False,ry=0):
    if live:barrels.append([x,z]);return
    W.join(barrelmesh(col),(x,y,z),ry);solid(x,z,.29,.29,-1,.88)
def barrelmesh(col,sign=False):
    m=Mesh();k=dict(col=col,rough=.38,metal=.45);r=.29
    lathe(m,0,0,0,[(r-.02,0),(r,.02),(r,.27),(r+.018,.29),(r+.018,.31),(r,.33),(r,.55),(r+.018,.57),(r+.018,.59),(r,.61),(r,.86),(r-.015,.88),(r-.035,.88),(r-.035,.85),(0,.85)],16,**k)
    lathe(m,.12,.85,.1,[(.035,0),(.035,.02),(0,.02)],8,col=STEEL,rough=.3,metal=.8)
    if sign:
        for a in(0,math.pi):
            R=roty(a);quad(m,R@np.array([-.15,.3,r+.022]),R@np.array([.3,0,0]),(0,.3,0),SH['flame'],col=col,rough=.4)
        quad(m,(-.19,.87,.19),(.38,0,0),(0,0,-.38),SH['flame'],col=col,rough=.4)
    return m
def jersey(x,z,ry,sol=True,L=2.2):
    m=Mesh();pr=[(.32,0),(.32,.16),(.15,.42),(.11,.86),(0,.87)];k=dict(rough=.85)
    for sg in(-1,1):
        for (a,h0),(b,h1) in zip(pr,pr[1:]):
            n=(0,(a-b),sg*(h1-h0));t=np.linspace(-L/2,L/2,5);P=np.concatenate([[[u,h0,sg*a] for u in t],[[u,h1,sg*b] for u in t]]);j=np.arange(4)
            f=np.concatenate([np.stack([j,j+1,j+6],1),np.stack([j,j+6,j+5],1)]);f=f if sg>0 else f[:,::-1];m.add(P,np.tile(n,(10,1)),f,col=CONC,**k)
        P=[[sg*L/2,h,a] for a,h in pr[:4]]+[[sg*L/2,h,-a] for a,h in pr[:4]];f=[]
        for j in range(3):f+=[[j,j+4,j+5],[j,j+5,j+1]]
        f=np.array(f);m.add(P,np.tile((sg,0,0),(8,1)),f if sg>0 else f[:,::-1],col=CONC,**k)
        a=math.atan2(.04,.44);quad(m,(-sg*L*.42,.47,sg*.149),(sg*L*.84,0,0),(0,.3*math.cos(a),-sg*.3*math.sin(a)),SH['hazard'],nx=4,col=CONC,rough=.7)
    W.join(m,(x,0,z),ry)
    if sol:solid(x,z,L/2,.3,ry,.87)
def wall(x0,z0,x1,z1,h=2.9,t=.28,col=(.40,.41,.42),sol=True,cap=True):
    L=math.hypot(x1-x0,z1-z0);a=-math.atan2(z1-z0,x1-x0);x,z=(x0+x1)/2,(z0+z1)/2;m=Mesh()
    box(m,0,0,0,L,h,t,b=0,seg=.8,col=col,rough=.8);box(m,0,0,0,L+.04,.34,t+.07,b=0,seg=1.,col=tuple(c*.55 for c in col),rough=.8)
    if cap:box(m,0,h,0,L+.06,.08,t+.1,b=.012,seg=1.2,col=(.16,.17,.19),rough=.4,metal=.5)
    W.join(m,(x,0,z),a)
    if sol:solid(x,z,L/2+.02,t/2+.03,a,h)
def lamp(x,z,face,col,power,h=5.2,pole=True):
    """Post with an arm. face = direction of the arm, the light hangs at its end."""
    ax,az=math.sin(face),math.cos(face);r=1.5 if pole else 0
    if pole:
        lathe(W,x,0,z,[(.2,0),(.2,.5),(.17,.54),(.075,.6),(.06,h),(0,h+.03)],10,col=(.13,.14,.15),rough=.45,metal=.6)
        tube(W,(x,h-.12,z),(x+ax*r,h+.12,z+az*r),.045,n=8,col=(.13,.14,.15),rough=.45,metal=.6);solid(x,z,.2,.2,-1,3)
        m=Mesh();box(m,0,0,0,.34,.13,.75,b=.04,col=(.13,.14,.15),rough=.4,metal=.6,skip='-y');box(m,0,-.03,0,.26,.05,.62,b=.01,col=col,emis=1.);W.join(m,(x+ax*r,h+.06,z+az*r),face)
    else:
        m=Mesh();box(m,0,0,0,1.5,.09,.22,b=.02,col=(.2,.21,.22),rough=.5);box(m,0,-.04,0,1.4,.05,.12,b=.01,col=col,emis=1.);W.join(m,(x,h,z),face)
        for s in(-.6,.6):tube(W,(x+s*math.cos(face),h+.08,z-s*math.sin(face)),(x+s*math.cos(face),h+1.2,z-s*math.sin(face)),.012,n=5,cap=False,col=(.1,.1,.1))
    lamps.append(dict(x=round(x+ax*r,3),y=h,z=round(z+az*r,3),col=col,p=power,cone=pole))
def neon(name,x,y,z,w,h,col,ry=0.,power=60):
    m=Mesh();box(m,0,-.06,-.09,w+.12,h+.12,.14,b=.02,seg=.8,col=(.05,.05,.06),rough=.35,metal=.4)
    quad(m,(-w/2,0,0),(w,0,0),(0,h,0),SH[name],nx=5,ny=2,col=(0,0,0),emis=1.);R=roty(ry)
    W.join(m,(x,y,z),ry);n=R@np.array([0,0,1.]);neons.append(dict(x=x,y=round(y+h/2,2),z=z,w=w,h=h,ry=ry,col=col,p=power))
def pallet(x,z,ry,n=1):
    m=Mesh()
    for j in range(n):
        for i in range(5):box(m,0,j*.15+.1,-.5+i*.25,1.2,.025,.16,b=0,seg=1.3,col=tuple(np.array(WOOD)*(.7+.3*rng.random())),rough=.85)
        for i in(-1,0,1):box(m,i*.53,j*.15,0,.1,.1,1.1,b=0,col=tuple(np.array(WOOD)*.6),rough=.85)
    W.join(m,(x,0,z),ry)
def truck(x,z,ry,col):
    m=Mesh();k=dict(rough=.3,metal=.2)
    for sx in(-1,1):
        for zz in(-2.1,-1.2,2.35):
            R=rotz(math.pi/2);t=Mesh();lathe(t,0,0,0,[(.3,-.14),(.46,-.13),(.48,-.08),(.48,.08),(.46,.13),(.3,.14),(.28,.05),(0,.07)],16,col=(.05,.05,.055),rough=.8)
            if sx>0:R=rotz(-math.pi/2)
            m.join(t,(sx*1.02,.48,zz),mat=R)
    box(m,0,.62,-.2,1.0,.22,6.3,b=.02,col=DARK,rough=.6,metal=.4)
    box(m,0,.86,-1.15,2.4,2.0,4.5,b=.05,seg=.55,col=(.60,.61,.60),rough=.45)
    for s in(-1,1):box(m,s*1.19,.86,-1.15,.04,.12,4.5,b=.01,col=col,**k)
    box(m,0,.5,2.45,2.2,1.05,1.7,b=.14,seg=.5,col=col,**k);box(m,0,1.4,2.2,2.05,.82,1.3,b=.22,seg=.5,col=col,**k)
    box(m,0,1.52,2.25,1.85,.55,1.34,b=.1,seg=.6,col=(.03,.04,.05),rough=.08,metal=.3);box(m,0,1.5,2.2,2.09,.5,.95,b=.05,seg=.6,col=(.03,.04,.05),rough=.08,metal=.3)
    box(m,0,.42,3.3,2.2,.26,.16,b=.04,col=DARK,rough=.5)
    for s in(-1,1):
        box(m,s*.8,.85,3.29,.36,.17,.06,b=.02,col=(1.,.86,.62),emis=.9);box(m,s*.95,.72,-3.42,.24,.12,.05,b=.01,col=(1.,.08,.05),emis=.9);box(m,s*1.2,1.55,2.75,.1,.34,.18,b=.03,col=DARK)
    quad(m,(-.9,1.15,-3.405),(0,0,0.001),(0,.001,0),SH['hazard'],col=GREY)
    for s in(-1,1):quad(m,(s*1.205,1.45,-1.15+s*1.6),(0,0,-s*3.2),(0,1.05,0),SH['mark1'],nx=4,ny=2,col=(.60,.61,.60),rough=.45)
    W.join(m,(x,0,z),ry);solid(x,z,1.2,3.42,ry,2.86)
    R=roty(ry)
    for s in(-1,1):
        p=R@np.array([s*.8,.93,3.4]);lamps.append(dict(x=round(x+p[0],3),y=.93,z=round(z+p[2],3),col=(1.,.86,.62),p=26,head=ry,cone=False))
def forklift(x,z,ry):
    m=Mesh();k=dict(col=YEL,rough=.35,metal=.15)
    for sx in(-1,1):
        for zz,r in((.62,.3),(-.62,.24)):
            t=Mesh();lathe(t,0,0,0,[(.12,-.1),(r,-.09),(r,.09),(.12,.1),(0,.08)],14,col=(.05,.05,.055),rough=.8);m.join(t,(sx*.48,r,zz),mat=rotz(-sx*math.pi/2))
        tube(m,(sx*.42,.8,.42),(sx*.4,2.05,.2),.035,n=6,col=DARK);tube(m,(sx*.42,.9,-.75),(sx*.4,2.05,-.55),.035,n=6,col=DARK)
        box(m,sx*.3,.05,1.02,.09,2.1,.12,b=.01,seg=.7,col=DARK,metal=.5,rough=.4);box(m,sx*.26,.1,1.65,.12,.05,1.1,b=.01,col=STEEL,metal=.8,rough=.35)
    box(m,0,.25,-.1,.95,.5,1.5,b=.08,seg=.5,**k);box(m,0,.72,-.62,.95,.42,.55,b=.12,seg=.5,**k);box(m,0,.75,-.12,.5,.12,.5,b=.05,col=DARK);box(m,0,.85,-.33,.5,.5,.1,b=.04,col=DARK)
    box(m,0,2.05,-.17,.95,.05,.95,b=.02,col=DARK);box(m,0,.35,1.09,.75,.4,.05,b=.01,col=DARK);box(m,0,2.1,-.5,.12,.1,.12,b=.03,col=(1.,.5,.05),emis=.9)
    W.join(m,(x,0,z),ry);solid(x,z,.55,1.12,ry,2.1)
def shelf(x,z,ry,L=3.):
    m=Mesh()
    for sx in(-1,1):
        for sz in(-1,1):box(m,sx*(L/2-.04),0,sz*.36,.07,2.1,.07,b=0,seg=.7,col=(.10,.22,.42),rough=.45,metal=.3)
    for i,yy in enumerate((.15,.85,1.55)):
        for sz in(-1,1):box(m,0,yy,sz*.36,L,.09,.05,b=0,seg=.7,col=(.75,.30,.06),rough=.45,metal=.3)
        box(m,0,yy+.07,0,L-.05,.03,.7,b=0,seg=.6,col=(.3,.31,.32),rough=.6);u=-L/2+.32
        while u<L/2-.25:
            s=.34+.22*rng.random();hh=.24+.28*rng.random();c=[(.55,.40,.24),(.48,.35,.22),(.12,.25,.33),(.3,.31,.3),(.55,.18,.1)][rng.integers(5)]
            if rng.random()<.85:box(m,u,yy+.1,(rng.random()-.5)*.12,s,hh,.42+.14*rng.random(),b=.012,col=c,rough=.75)
            u+=s+.1
    W.join(m,(x,0,z),ry);solid(x,z,L/2,.4,ry,2.1)
def generator(x,z,ry):
    m=Mesh();box(m,0,.12,0,2.2,1.15,1.05,b=.05,seg=.5,col=(.16,.30,.22),rough=.45,metal=.2);box(m,0,0,0,2.3,.13,1.1,b=.01,col=DARK)
    for i in range(6):box(m,-.75+i*.1,.45,.53,.05,.55,.02,b=0,col=DARK)
    box(m,.6,.65,.53,.42,.4,.03,b=.01,col=(.06,.07,.08));box(m,.5,.85,.55,.05,.05,.02,b=0,col=(.2,1.,.4),emis=.8);tube(m,(-.7,1.2,-.2),(-.7,1.62,-.2),.05,n=8,col=STEEL,metal=.6,rough=.5)
    W.join(m,(x,0,z),ry);solid(x,z,1.15,.55,ry,1.3)
def tyres(x,z,n=3):
    for i in range(n):lathe(W,x+(rng.random()-.5)*.08,i*.21,z+(rng.random()-.5)*.08,[(.2,.02),(.36,0),(.4,.05),(.4,.16),(.36,.21),(.2,.19),(.2,.02)],14,smooth=False,col=(.055,.055,.06),rough=.8)
    solid(x,z,.4,.4,-1,n*.21)

P=math.pi
# ---- the yard is 44 x 32 m and the same when turned by 180 degrees, so neither side is better ----
def both(f,x,z,*a,ry=None,**k):
    if ry is None:f(x,z,*a,**k);f(-x,-z,*a,**k)
    else:f(x,z,ry,*a,**k);f(-x,-z,ry+P,*a,**k)
container(-2.9,-2.7,0,RED,0,0);container(2.9,2.7,P,TEAL,1,1)
container(-10.2,-3.2,P/2,BLUE,2,2);container(10.2,3.2,-P/2,SAND,3,3)
container(4.4,-9.4,0,GREEN,3,1);container(-4.4,9.4,P,BLUE,1,0)
container(12.4,-8.3,P/2,SAND,0,0);container(-12.4,8.3,-P/2,RED,2,3)
truck(17.2,-3.4,.0,(.12,.30,.50));truck(-17.2,3.4,P,(.55,.13,.10))
both(jersey,4.6,-5.6,ry=0.);both(jersey,-6.6,-6.2,ry=P/2);both(jersey,6.9,-1.1,ry=P/2);both(jersey,13.6,.4,ry=.12);both(jersey,-1.2,-12.6,ry=P/2-.15)
for x,z,s,r in((-5.9,-10.9,1.2,.06),(-4.6,-10.7,1.2,-.1),(-5.8,-12.2,1.1,.3),(8.9,-13.3,1.3,.05),(10.3,-13.2,1.2,-.12),(18.9,-9.6,1.2,.1),(18.7,-10.9,1.2,-.05),(-14.6,-1.2,1.2,.2),(7.2,-5.2,1.1,.5)):both(crate,x,z,s,r)
for x,z in((-5.25,-10.8),(9.6,-13.25)):both(crate,x,z,1.05,.4,y=1.1,sol=False)
for x,z in((.9,-5.7),(8.3,-9.0),(-13.0,-6.4),(20.6,-6.4)):both(barrel,x,z,RED,live=True)
for x,z,c in((1.6,-5.5,BLUE),(-7.3,-13.9,STEEL),(-7.9,-13.5,BLUE),(20.8,.4,STEEL),(20.7,1.1,GREEN),(14.5,-5.0,STEEL)):both(barrel,x,z,c)
both(forklift,1.2,-13.6,ry=.5);both(generator,20.2,-13.6,ry=-P/2);both(tyres,14.2,-14.6);both(tyres,-20.9,-3.7,2)
for x,z,r,n in((3.6,-13.9,.1,4),(15.6,-14.2,.4,1),(-8.6,1.2,.2,2)):
    for s in(1,-1):pallet(s*x,s*z,r,n)
    if n>2:solid(x,z,.6,.55,r,.62);solid(-x,-z,.6,.55,r,.62)
# sheds: open roof, warm light, no rain
for s in(1,-1):
    for a in((-22,-7.6,-19.2,-7.6),(-16.6,-7.6,-13.2,-7.6),(-13.2,-7.6,-13.2,-9.4),(-13.2,-12.0,-13.2,-16)):wall(*[s*v for v in a])
    shelf(s*-17.6,s*-15.2,0 if s>0 else P,3.4);shelf(s*-21.2,s*-11.6,P/2*s,3.);crate(s*-15.2,s*-11.0,1.1,.2);crate(s*-18.4,s*-10.6,1.2,-.15);barrel(s*-14.1,s*-14.9,GREEN)
    lamp(s*-17.4,s*-11.9,.0,(1.,.72,.42),190,h=3.6,pole=False)
# walls round the yard
wall(-22,-16,22,-16,h=3.5,col=(.33,.35,.37));wall(-22,16,22,16,h=1.05,col=(.36,.37,.38));wall(-22,-16,-22,16,h=2.2,col=(.33,.35,.37));wall(22,-16,22,16,h=2.2,col=(.33,.35,.37))
WARM=(1.,.60,.26);COLD=(.62,.84,1.)
lamp(-7.6,-8.4,.6,WARM,430);lamp(7.6,8.4,.6+P,WARM,430);lamp(8.4,-4.4,-.9,COLD,400);lamp(-8.4,4.4,-.9+P,COLD,400);lamp(15.2,-11.6,-1.2,WARM,360);lamp(-15.2,11.6,-1.2+P,WARM,360)
neon('port',-3.2,1.75,-15.78,4.6,1.44,(1.,.12,.22),power=210);neon('zlyva',7.2,1.75,-15.78,4.6,1.44,(.1,.72,1.),power=190);neon('dock',16.6,1.9,-15.78,3.4,1.02,(1.,.50,.08),power=110)
neon('arrow',13.36+.02,1.35,9.0,1.7,.91,(.12,1.,.5),ry=-P/2,power=0) if False else None
neon('night',-10.2,2.75,-.25,3.,.9,(.42,.24,1.),power=120);neon('arrow',2.9,2.75,3.6,2.2,1.18,(.12,1.,.5),power=110);neon('arrow',-12.4,2.75,11.2,2.2,1.18,(.12,1.,.5),power=90);neon('zlyva',4.4,2.75,-8.6,3.2,1.,(.1,.72,1.),power=120)
def plate(n,x,y,z,w,h):quad(W,(x-w/2,y,z),(w,0,0),(0,h,0),SH[n],nx=2,ny=2,col=(.33,.35,.37),rough=.4)
plate('gate',-10.4,1.4,-15.83,1.5,.82);plate('smoke',11.7,1.3,-15.83,1.4,.77);plate('smoke',-15,1.3,-7.43,1.2,.66)
# outside: only scenery
for x,z,c,mk,y in((-18,-20,BLUE,0,0),(-11.4,-20,SAND,1,0),(-11.6,-20,RED,2,2.6),(-4.8,-20.4,TEAL,3,0),(3,-20,RED,0,0),(3.2,-20,BLUE,1,2.6),(9.6,-20.2,GREEN,2,0),(16.4,-20,GREY,3,0),(16.2,-20,TEAL,0,2.6)):container(x,z,0,c,mk,mk,y=y,sol=False)
for x in(-24.4,24.4):
    for z,c in((-9,RED),(-2.4,TEAL),(4.2,SAND),(10.8,BLUE)):container(x,z,P/2,c,int(z)%4,int(z)%4,sol=False)
for i,x in enumerate((-18,-11.4,-4.8,1.8,8.4,15)):container(x+1,18.6,0,[TEAL,GREY,RED,BLUE,GREEN,SAND][i],i%4,i%4,sol=False)
spawn=[[-20.3,-14.2],[20.3,14.2],[20.4,-11.6],[-20.4,11.6],[0,-14.9],[0,14.9],[-20.4,0.2],[20.4,-.8],[-9.6,-14.9],[9.6,14.9]]
loot=[[0,0,2]]+[[s*x,s*z,t] for x,z,t in((-17.2,-13.3,1),(-7.9,-4.9,0),(7.8,-7.2,1),(1.0,-9.6,0),(15.2,-6.7,0),(12.2,-11.6,0),(19.6,-2.4,1),(-12.9,-3.2,0),(5.5,-.6,0),(-1.9,-6.2,0)) for s in(1,-1)]

p,n,c,m,uv,f=W.arrays();print('verts',len(p),'tris',len(f),'solids',len(solids))
json.dump(dict(size=[22,16],bounds=[28,22],solids=solids,barrels=barrels,lamps=[{**l,'col':list(l['col'])} for l in lamps],neons=[{**l,'col':list(l['col'])} for l in neons],spawn=spawn,loot=loot),open('../assets/map.json','w'),separators=(',',':'),default=float)
t0=time.time()
import bpy
from PIL import Image
from scipy.ndimage import gaussian_filter
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;sc.render.engine='CYCLES';cy=sc.cycles;cy.samples=SAMPLES;cy.max_bounces=5;cy.diffuse_bounces=4;cy.use_denoising=False;cy.sample_clamp_indirect=6
B=lambda v:np.stack([v[:,0],-v[:,2],v[:,1]],1)
lin=lambda q:np.where(q<=.04045,q/12.92,((q+.055)/1.055)**2.4)
def obj(name,p,f,cols=None,uv=None,col=None):
    me=bpy.data.meshes.new(name);me.from_pydata(B(p).tolist(),[],f.tolist());o=bpy.data.objects.new(name,me);sc.collection.objects.link(o);mt=bpy.data.materials.new(name);mt.use_nodes=True;nt=mt.node_tree;nt.nodes.clear()
    d=nt.nodes.new('ShaderNodeBsdfDiffuse');out=nt.nodes.new('ShaderNodeOutputMaterial');nt.links.new(d.outputs[0],out.inputs[0])
    if cols is not None:
        a=me.color_attributes.new('alb','FLOAT_COLOR','POINT');a.data.foreach_set('color',np.hstack([lin(cols),np.ones((len(p),1))]).astype('f').ravel());q=nt.nodes.new('ShaderNodeVertexColor');q.layer_name='alb';nt.links.new(q.outputs[0],d.inputs[0])
    else:d.inputs[0].default_value=(*col,1)
    if uv is not None:me.uv_layers.new(name='uv');l=np.array([uv[i] for t in f for i in t],'f');me.uv_layers[0].data.foreach_set('uv',l.ravel())
    me.materials.append(mt);return o,mt
o,_=obj('yard',p,f,cols=c[:,:3]);me=o.data
me.normals_split_custom_set_from_vertices(B(n).tolist())
bx,bz=28,22;fo,fm=obj('floor',np.array([[-bx,0,bz],[bx,0,bz],[bx,0,-bz],[-bx,0,-bz]],float),np.array([[0,1,2],[0,2,3]]),uv=[(0,0),(1,0),(1,1),(0,1)],col=(.10,.10,.105))
for l in lamps:
    d=bpy.data.lights.new('l','SPOT');d.energy=l['p']*(8 if l['cone'] else 4 if 'head' not in l else 40);d.color=l['col'];d.shadow_soft_size=.16;d.spot_blend=.7 if 'head' not in l else .9;d.spot_size=math.radians(132 if 'head' not in l else 70)
    q=bpy.data.objects.new('l',d);sc.collection.objects.link(q);q.location=(l['x'],-l['z'],l['y']-.1)
    if 'head' in l:q.rotation_euler=(math.radians(76),0,l['head']);
for l in neons:
    if l['p']<=0:continue
    d=bpy.data.lights.new('n','AREA');d.shape='RECTANGLE';d.size=l['w'];d.size_y=l['h'];d.energy=l['p']*4.5;d.color=l['col'];q=bpy.data.objects.new('n',d);sc.collection.objects.link(q)
    R=roty(l['ry'])@np.array([0,0,.12]);q.location=(l['x']+R[0],-(l['z']+R[2]),l['y']);q.rotation_euler=(math.radians(80),0,l['ry'])
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.10,.17,.30,1);w.node_tree.nodes['Background'].inputs[1].default_value=.55
bk=sc.render.bake;bk.use_pass_color=False;bk.use_pass_direct=True;bk.use_pass_indirect=True
def pick(q):
    for v in sc.collection.objects:v.select_set(False)
    q.select_set(True);bpy.context.view_layer.objects.active=q
a=me.color_attributes.new('bake','FLOAT_COLOR','POINT');me.color_attributes.active_color=me.color_attributes['bake'];bk.target='VERTEX_COLORS';pick(o)
bpy.ops.object.bake(type='DIFFUSE');L=np.zeros(len(p)*4,'f');me.color_attributes['bake'].data.foreach_get('color',L);L=L.reshape(-1,4)[:,:3];print('vertex bake',round(time.time()-t0),'s',np.percentile(L,[5,50,95,99.5]))
FW,FH=1120,880;im=bpy.data.images.new('fl',FW,FH,float_buffer=True);nd=fm.node_tree.nodes.new('ShaderNodeTexImage');nd.image=im;fm.node_tree.nodes.active=nd;bk.target='IMAGE_TEXTURES';bk.margin=0;pick(fo)
bpy.ops.object.bake(type='DIFFUSE');G=np.array(im.pixels[:],'f').reshape(FH,FW,4)[::-1,:,:3];print('floor bake',round(time.time()-t0),'s',np.percentile(G,[5,50,95,99.5]))
np.savez('/tmp/bake.npz',p=p,n=n,c=c,m=m,uv=uv,f=f,L=L,G=G)
