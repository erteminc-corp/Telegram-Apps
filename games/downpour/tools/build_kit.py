# Fighter, weapons and pickups. python build_kit.py <sheet.json>
# Colour alpha: 0 = takes the team colour. Emission 1 = glows in the team colour, .5 = glows in its own colour.
import sys,json,math,numpy as np
from geo import *
from pack import pack
SH=json.load(open(sys.argv[1]));parts={};A=Mesh()
def part(name,m):
    a=sum(len(f) for f in A.f)*3;A.join(m);parts[name]=[a,sum(len(f) for f in m.f)*3]
def ell(m,x,y,z,rx,ry,rz,n=14,k=8,lo=-math.pi/2,hi=math.pi/2,R=None,**q):
    t=Mesh();lathe(t,0,0,0,[(math.cos(a),math.sin(a)) for a in np.linspace(lo,hi,k)],n,smooth=True,**q);S=np.array([rx,ry,rz]);p,nn,c,mm,uv,f=t.arrays();p=p*S;nn=nn/S
    if R is not None:p=p@R.T;nn=nn@R.T
    t2=Mesh();t2.p=[p+np.array([x,y,z])];t2.n=[nn/np.linalg.norm(nn,axis=1,keepdims=True)];t2.c=[c];t2.m=[mm];t2.uv=[uv];t2.f=[f];t2.k=len(p);m.join(t2);return m
CL=(.135,.15,.165);CL2=(.19,.20,.21);GEAR=(.085,.09,.095);STR=(.27,.255,.215);SKIN=(.62,.44,.35);GUN=(.075,.08,.088);GM=(.30,.31,.33);TEAM=(1,1,1)
F=Mesh();cl=dict(col=CL,rough=.62);cl2=dict(col=CL2,rough=.66);ge=dict(col=GEAR,rough=.5);st=dict(col=STR,rough=.7);tm=dict(col=TEAM,a=0.,rough=.4);gl=dict(col=TEAM,emis=1.,a=0.)
# hips 0
ell(F,0,.93,0,.175,.13,.135,bone=0,**cl2);lathe(F,0,.97,0,[(.17,0),(.182,.01),(.182,.055),(.17,.065)],14,bone=0,**ge)
for a in(.7,1.9,-2.2,-.9):box(F,math.sin(a)*.17,.90,math.cos(a)*.15,.085,.12,.07,b=.015,R=roty(a),bone=0,**st)
# chest 1
ell(F,0,1.26,0,.215,.25,.15,bone=1,**cl);ell(F,0,1.42,-.01,.25,.12,.14,bone=1,**cl);lathe(F,0,1.47,0,[(.115,0),(.1,.07),(.075,.075)],12,smooth=True,bone=1,**cl2)
box(F,0,1.10,.1,.31,.32,.09,b=.035,bone=1,**ge);box(F,0,1.10,-.105,.32,.36,.08,b=.03,bone=1,**ge)
for x in(-.1,0,.1):box(F,x,1.09,.15,.082,.135,.05,b=.014,bone=1,**st);box(F,x,1.205,.155,.07,.03,.05,b=.008,bone=1,**ge)
box(F,.09,1.32,.145,.09,.07,.03,b=.01,bone=1,**tm)
for s in(-1,1):box(F,s*.12,1.44,-.005,.065,.05,.27,b=.02,bone=1,**ge)
box(F,0,1.13,-.215,.29,.36,.16,b=.05,bone=1,**st);box(F,0,1.18,-.30,.2,.2,.05,b=.02,bone=1,**ge);box(F,0,1.475,-.215,.23,.035,.1,b=.015,bone=1,**tm)
box(F,0,1.5,-.235,.16,.022,.03,b=.008,bone=1,**gl);box(F,0,1.33,-.302,.13,.03,.012,b=0,bone=1,**gl);tube(F,(.12,1.45,-.25),(.13,1.82,-.27),.008,n=5,cap=False,bone=1,**ge)
# head 2
ell(F,0,1.63,.015,.098,.125,.112,bone=2,col=SKIN,rough=.55);ell(F,0,1.66,-.005,.138,.145,.158,lo=-.35,k=8,bone=2,**ge);lathe(F,0,1.612,-.005,[(.13,0),(.15,.005),(.15,.02),(.137,.03)],16,bone=2,**ge)
box(F,0,1.735,.02,.05,.075,.26,b=.02,bone=2,**tm);box(F,0,1.605,.105,.205,.07,.07,b=.028,bone=2,col=(.03,.03,.035),rough=.15);box(F,0,1.625,.135,.17,.026,.014,b=.006,bone=2,**gl)
box(F,0,1.52,.09,.13,.08,.075,b=.03,bone=2,**ge)
for s in(-1,1):
    ell(F,s*.138,1.63,0,.035,.052,.045,n=10,k=6,bone=2,**ge)
    B=3 if s<0 else 5   # 3,4 right arm, 5,6 left arm
    ell(F,s*.262,1.41,0,.088,.088,.088,n=12,bone=B,**cl);tube(F,(s*.262,1.41,0),(s*.262,1.14,0),.068,.056,n=12,bone=B,**cl)
    ell(F,s*.285,1.415,0,.085,.1,.1,lo=-.3,n=12,bone=B,**tm);box(F,s*.32,1.22,0,.03,.09,.08,b=.01,bone=B,**ge)
    tube(F,(s*.262,1.13,0),(s*.262,.9,0),.057,.045,n=12,bone=B+1,**cl);ell(F,s*.262,1.13,-.02,.056,.062,.05,n=10,k=6,bone=B+1,**ge);lathe(F,s*.262,.88,0,[(.045,0),(.052,.01),(.052,.05),(.045,.06)],10,bone=B+1,**ge)
    ell(F,s*.262,.825,.005,.043,.062,.048,n=10,k=6,bone=B+1,col=(.06,.06,.065),rough=.6);ell(F,s*.235,.835,.03,.018,.036,.02,n=8,k=5,bone=B+1,col=(.06,.06,.065),rough=.6)
    G=7 if s<0 else 9
    tube(F,(s*.105,.9,0),(s*.112,.5,.01),.098,.07,n=12,bone=G,**cl2);box(F,s*.195,.66,0,.05,.16,.11,b=.02,bone=G,**st)
    tube(F,(s*.112,.49,.01),(s*.112,.13,-.005),.07,.055,n=12,bone=G+1,**cl2);ell(F,s*.112,.5,.055,.062,.082,.04,n=10,k=6,bone=G+1,**ge)
    tube(F,(s*.112,.26,-.005),(s*.112,.12,0),.066,.064,n=12,bone=G+1,**ge);box(F,s*.112,0,.045,.115,.115,.29,b=.04,seg=.3,bone=G+1,**ge);box(F,s*.112,0,.045,.125,.035,.305,b=.012,bone=G+1,col=(.04,.04,.042),rough=.8)
part('fighter',F)
# ---- weapons: barrel along +z, the grip of the right hand is the origin ----
g=dict(col=GUN,rough=.38,metal=.55);gm=dict(col=GM,rough=.3,metal=.85);po=dict(col=(.11,.115,.12),rough=.6)
tilt=lambda a:rotx(a)
def mk(name,fn):
    m=Mesh();fn(m);part(name,m)
def pistol(m):
    box(m,0,-.11,-.02,.032,.13,.05,b=.008,R=tilt(.22),**po);box(m,0,.015,.055,.034,.045,.2,b=.007,**gm);box(m,0,-.01,.05,.03,.03,.18,b=.006,**po);tube(m,(0,.04,.15),(0,.04,.18),.011,n=8,cap=False,**g);box(m,0,-.035,.05,.012,.012,.06,b=0,**g);box(m,0,.06,-.03,.02,.01,.012,b=0,**g)
def smg(m):
    box(m,0,-.12,-.015,.034,.14,.05,b=.008,R=tilt(.2),**po);box(m,0,.0,.09,.05,.085,.32,b=.012,**g);box(m,0,-.2,.115,.03,.21,.042,b=.006,R=tilt(-.06),**gm);tube(m,(0,.045,.24),(0,.045,.4),.019,n=10,cap=False,**g);tube(m,(0,.045,.37),(0,.045,.41),.026,n=10,cap=False,**g)
    box(m,0,.01,-.2,.026,.03,.26,b=.006,**gm);box(m,0,-.07,-.33,.034,.14,.03,b=.01,**po);box(m,0,.085,.07,.03,.04,.07,b=.008,**po);box(m,0,-.075,.22,.03,.085,.035,b=.01,**po);box(m,.0,.1,.105,.02,.018,.004,b=0,col=(.2,1,.7),emis=.5)
def shotgun(m):
    wd=dict(col=(.36,.19,.09),rough=.45);box(m,0,-.1,-.03,.036,.12,.05,b=.012,R=tilt(.45),**wd);box(m,0,0,.06,.048,.085,.24,b=.012,**gm)
    tube(m,(0,.06,.16),(0,.06,.68),.019,n=10,cap=False,**g);tube(m,(0,.02,.16),(0,.02,.6),.021,n=10,cap=False,**g);box(m,0,-.012,.38,.052,.06,.2,b=.018,**wd)
    for i in range(5):box(m,0,-.015,.31+i*.035,.056,.064,.01,b=0,col=(.24,.12,.06),rough=.6)
    box(m,0,-.045,-.22,.04,.1,.3,b=.018,R=tilt(-.12),**wd);box(m,0,-.075,-.365,.044,.13,.025,b=.008,col=(.05,.05,.05),rough=.8);tube(m,(0,.085,.66),(0,.085,.665),.008,n=6,col=(.9,.7,.3),metal=.8,rough=.3)
    for i in range(4):tube(m,(.032,.02,-.01+i*.035),(.032,.07,-.01+i*.035),.011,n=6,col=(.7,.1,.07),rough=.5)
def rifle(m):
    ta=dict(col=(.33,.29,.21),rough=.55);box(m,0,-.13,-.02,.036,.14,.05,b=.01,R=tilt(.25),**po);box(m,0,-.005,.07,.05,.095,.33,b=.012,**ta);box(m,0,-.2,.12,.032,.21,.07,b=.008,R=tilt(-.18),**g);box(m,0,0,.34,.052,.07,.26,b=.014,**ta)
    for i in range(5):box(m,0,.072,.24+i*.045,.03,.014,.022,b=0,**g)
    tube(m,(0,.038,.45),(0,.038,.7),.014,n=8,cap=False,**g);tube(m,(0,.038,.66),(0,.038,.74),.022,n=8,cap=False,**gm);box(m,0,-.04,-.2,.042,.1,.22,b=.016,**ta);box(m,0,-.065,-.32,.046,.145,.03,b=.01,**po);tube(m,(0,.02,-.1),(0,.02,-.2),.018,n=8,**g)
    box(m,0,.09,.06,.04,.055,.1,b=.01,**g);box(m,0,.105,.111,.028,.03,.004,b=0,col=(1,.25,.1),emis=.5);box(m,0,-.09,.36,.028,.1,.035,b=.01,**po);tube(m,(.038,.035,.36),(.038,.035,.46),.016,n=8,**g)
def sniper(m):
    gr=dict(col=(.17,.22,.16),rough=.55);box(m,0,-.12,-.03,.036,.13,.055,b=.012,R=tilt(.3),**gr);box(m,0,-.01,.1,.052,.08,.46,b=.014,**gr);box(m,0,-.05,-.24,.046,.12,.34,b=.02,**gr);box(m,0,.055,-.22,.034,.03,.16,b=.012,**po);box(m,0,-.07,-.42,.05,.15,.03,b=.01,**po)
    tube(m,(0,.05,.3),(0,.05,.98),.017,.014,n=10,cap=False,**g);box(m,0,.025,.98,.05,.045,.09,b=.01,**gm);box(m,0,-.09,.12,.034,.09,.1,b=.008,**g)
    tube(m,(0,.125,-.05),(0,.125,.24),.019,n=10,cap=False,**g);tube(m,(0,.125,.2),(0,.125,.29),.032,n=12,cap=False,**g);tube(m,(0,.125,-.1),(0,.125,-.03),.027,n=12,cap=False,**g);lathe(m,0,.125,.2915,[(.027,0),(0,0.001)],12,R=np.eye(3),col=(.3,.6,1),emis=.5) if 0 else None
    for z in(.02,.16):box(m,0,.07,z,.03,.05,.025,b=0,**gm)
    for s in(-1,1):tube(m,(s*.02,.0,.42),(s*.05,-.03,.62),.008,n=5,**gm)
def launcher(m):
    ol=dict(col=(.22,.25,.17),rough=.5);box(m,0,-.12,-.03,.036,.14,.055,b=.012,R=tilt(.22),**po);box(m,0,-.02,.02,.06,.09,.24,b=.016,**g)
    lathe(m,0,.045,.13,[(0,0),(.075,0),(.085,.012),(.085,.14),(.075,.15),(0,.15)],12,R=rotx(math.pi/2),**ol)
    for i in range(6):a=i*math.pi/3;tube(m,(math.cos(a)*.055,.045+math.sin(a)*.055,.275),(math.cos(a)*.055,.045+math.sin(a)*.055,.283),.02,n=8,cap=False,col=(.03,.03,.03))
    tube(m,(0,.1,.27),(0,.1,.56),.033,n=12,cap=False,**g);tube(m,(0,.1,.52),(0,.1,.58),.042,n=12,cap=False,**gm);box(m,0,-.06,.34,.034,.11,.045,b=.012,**po);tube(m,(0,.02,.2),(0,.04,.42),.014,n=6,**g);tube(m,(0,.02,-.1),(0,.02,-.32),.017,n=8,**g);box(m,0,-.06,-.34,.045,.14,.035,b=.012,**po);box(m,0,.09,.0,.03,.045,.1,b=.008,**g)
for q in(pistol,smg,shotgun,rifle,sniper,launcher):mk(q.__name__,q)
def grenade(m):
    ell(m,0,0,0,.055,.068,.055,n=12,k=8,col=(.17,.23,.13),rough=.5)
    for y in(-.025,.02):lathe(m,0,y,0,[(.052,0),(.058,.004),(.058,.012),(.052,.016)],12,col=(.12,.16,.09),rough=.6)
    lathe(m,0,.06,0,[(.02,0),(.02,.03),(0,.03)],8,**gm);box(m,.02,.01,0,.012,.09,.018,b=.003,**gm)
mk('grenade',grenade)
def medkit(m):
    w=dict(col=(.86,.87,.86),rough=.35);box(m,0,0,0,.46,.17,.34,b=.035,**w);box(m,0,.165,0,.46,.12,.34,b=.035,**w);box(m,0,.155,0,.465,.02,.345,b=0,col=(.6,.08,.1),rough=.4)
    quad(m,(-.1,.2865,.1),(.2,0,0),(0,0,-.2),SH['cross'],col=(.86,.87,.86),rough=.4);tube(m,(-.07,.32,.0),(.07,.32,0),.012,n=6,**ge) if 0 else None
    for s in(-1,1):box(m,s*.13,.12,.172,.045,.07,.015,b=.004,**gm)
    box(m,0,.15,.178,.16,.03,.02,b=.008,**ge)
mk('medkit',medkit)
def armour(m):
    b=dict(col=(.10,.22,.36),rough=.5);box(m,0,.0,0,.42,.44,.13,b=.05,**b);box(m,0,.08,.075,.3,.26,.04,b=.015,col=(.14,.30,.48),rough=.35,metal=.3)
    for s in(-1,1):box(m,s*.13,.42,0,.09,.14,.1,b=.03,**b);box(m,s*.215,.08,0,.05,.22,.15,b=.02,**ge)
    for i in range(2):box(m,0,.14+i*.1,.098,.22,.02,.01,b=0,col=(.3,.75,1),emis=.5)
mk('armour',armour)
def ammo(m):
    k=dict(col=(.21,.25,.15),rough=.5,metal=.1);box(m,0,0,0,.44,.22,.26,b=.015,**k);box(m,0,.22,0,.46,.05,.28,b=.012,**k)
    for i in range(3):tube(m,(-.1+i*.1,.31,-.05),(-.1+i*.1,.31,.06),.034,.03,n=8,col=(.17,.23,.13),rough=.5)
mk('grenades',ammo)
src=open('build_world.py').read();a=src.index('def barrelmesh');exec(src[a:src.index('def jersey')],dict(globals(),STEEL=(.36,.38,.40)),globals())
part('barrel',barrelmesh((.62,.07,.045),True))
part('shell',lathe(Mesh(),0,0,0,[(0,0),(.012,0),(.012,.045),(0,.045)],6,col=(.8,.55,.2),rough=.25,metal=.9))
p,n,c,m,uv,f=A.arrays();pack('../assets/kit.pack',p,n,c,m,uv,f,extra=dict(parts=parts));print(parts)
