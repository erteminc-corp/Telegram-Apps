# Wet asphalt, puddles, paint and grime. python build_tex.py
import numpy as np,json
from PIL import Image,ImageDraw
from scipy.ndimage import gaussian_filter,distance_transform_edt
rng=np.random.default_rng(3)
def fbm(h,w,s0,o=5,wrap='wrap',p=.5):
    r=np.zeros((h,w));a=1
    for i in range(o):
        n=gaussian_filter(rng.normal(size=(h,w)),s0/2**i,mode=wrap);r+=a*n/n.std();a*=p
    return r/r.std()
S=512
g=np.zeros((S,S));yy,xx=np.mgrid[0:S,0:S]
# stones pressed into tar
pts=rng.random((5200,2))*S;mark=np.ones((S,S),bool);ij=pts.astype(int);lab=rng.random((S,S));mark[ij[:,0],ij[:,1]]=False
t=np.tile(mark,(3,3));d,idx=distance_transform_edt(t,return_indices=True);d=d[S:2*S,S:2*S];iy,ix=idx[0][S:2*S,S:2*S]%S,idx[1][S:2*S,S:2*S]%S
stone=np.clip(1-d/3.4,0,1)**.6;val=lab[iy,ix];ht=stone*(.4+.6*val)+.25*fbm(S,S,14)
crack=np.abs(fbm(S,S,40,4));crack=np.clip(1-crack/.018,0,1)*(fbm(S,S,60,2)>.3);crack=gaussian_filter(crack,.6,mode='wrap');ht-=crack*1.2
gx=(np.roll(ht,-1,1)-np.roll(ht,1,1))*.5;gy=(np.roll(ht,-1,0)-np.roll(ht,1,0))*.5
al=.5+.16*fbm(S,S,50,4)*.5+(val-.5)*stone*.4-crack*.4
Image.fromarray((np.clip(np.stack([al,.5+gx*.8,.5+gy*.8],-1),0,1)*255).astype('u1')).save('../assets/asphalt.webp',quality=82,method=6)
# grime for painted metal: R tone, G rust and dirt spots, B vertical streaks
tone=.5+.17*fbm(S,S,60,6);rust=np.clip((fbm(S,S,26,6)-1.15)*1.6,0,1);n=rng.normal(size=(S,S));st=gaussian_filter(n,(60,1.3),mode='wrap');st=st/st.std()*.2+.5
Image.fromarray((np.clip(np.stack([tone,rust,st],-1),0,1)*255).astype('u1')).save('../assets/grime.webp',quality=80,method=6)
# whole yard, 56 x 44 m: R water level, G white paint, B 1 = dry shed floor
K=26;W,H=56*K,44*K;m=json.load(open('../assets/map.json'))
wl=fbm(H,W,3.1*K,5,'reflect',.42);ws=fbm(H,W,.9*K,3,'reflect');wl=wl+.25*ws
for n_ in m['neons']:
    if n_['y']<2.6 or 1:
        import math
        x,z=n_['x']+math.sin(n_['ry'])*2.1,n_['z']+2.6;Y,X=np.mgrid[0:H,0:W];wl+=1.5*np.exp(-(((X/K-28-x)/2.3)**2+((Y/K-22-z)/1.1)**2))
wl=np.clip(.5+wl*.2,0,1)
im=Image.new('L',(W*2,H*2),0);dr=ImageDraw.Draw(im);k2=K*2
def ln(pts,w):dr.line([((x+28)*k2,(z+22)*k2) for x,z in pts],fill=255,width=int(w*k2))
for s in(1,-1):
    ln([(s*-12.4,s*-15.4),(s*21.4,s*-15.4)],.12)
    for i in range(6):ln([(s*(13.6+i*1.4),s*-15.4),(s*(13.6+i*1.4),s*-12.6)],.1) if 0 else None
    for i in range(9):ln([(s*(-9.4+i*.75),s*-7.3),(s*(-8.7+i*.75),s*-6.3)],.16)
    ln([(s*-9.7,s*-7.35),(s*-2.4,s*-7.35)],.1);ln([(s*-9.7,s*-6.25),(s*-2.4,s*-6.25)],.1)
    ln([(s*15.4,s*1.0),(s*15.4,s*-7.6),(s*19,s*-7.6),(s*19,s*1.0)],.11)
    for z in range(-5,5):ln([(s*-8.6+0,z*1.),(s*-8.6,z*1.+.55)],.12)
import io;from PIL import ImageFont;from fontTools.ttLib import TTFont
f=TTFont('../../../node_modules/@fontsource/oswald/files/oswald-cyrillic-700-normal.woff2');f.flavor=None;b=io.BytesIO();f.save(b)
def word(t,x,z,h,a=0):
    ft=ImageFont.truetype(io.BytesIO(b.getvalue()),int(h*k2));q=Image.new('L',(int(h*k2*len(t)),int(h*k2*1.5)),0);ImageDraw.Draw(q).text((q.width/2,q.height/2),t,font=ft,fill=255,anchor='mm');q=q.rotate(a,expand=True);im.paste(255,(int((x+28)*k2-q.width/2),int((z+22)*k2-q.height/2)),q)
word('СТОП',17.2,2.3,1.5);word('СТОП',-17.2,-2.3,1.5,180)
dr.ellipse([(28-1.5)*k2,(22-1.5)*k2,(28+1.5)*k2,(22+1.5)*k2],outline=255,width=int(.13*k2))
pa=np.asarray(im.resize((W,H),Image.LANCZOS))/255.;wear=fbm(H,W,7,4,'reflect');pa=pa*np.clip(.75-wear*.33,0,1)
dry=np.zeros((H,W));Y,X=np.mgrid[0:H,0:W];x,z=X/K-28,Y/K-22
for s in(1,-1):dry[(s*x>-22)&(s*x<-13.2)&(s*z>-16)&(s*z<-7.6)]=1
Image.fromarray((np.clip(np.stack([wl*(1-dry),pa,dry],-1),0,1)*255).astype('u1')).save('../assets/ground.webp',quality=84,method=6)
