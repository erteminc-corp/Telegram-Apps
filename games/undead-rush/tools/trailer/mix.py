import json,numpy as np,subprocess,random
from scipy.signal import butter,sosfiltfilt,fftconvolve
SR=48000;FPS=60;random.seed(4);np.random.seed(4);A='/home/user/Telegram-Apps/games/'
def dec(f,ch=1):
    p=subprocess.run(['ffmpeg','-loglevel','error','-i',f,'-f','f32le','-ac',str(ch),'-ar',str(SR),'-'],capture_output=True).stdout
    x=np.frombuffer(p,'f4').astype('f8');return x if ch==1 else x.reshape(-1,2)
N1=A+'first-night/assets/audio/';N2=A+'undead-rush/assets/'
bank={}
for js,mp in((N1+'audio.json',N1+'sprite.mp3'),(N1+'audio2.json',N1+'sprite2.mp3'),(N2+'dead.json',N2+'dead.mp3'),(N2+'detail.json',N2+'detail.mp3')):
    b=dec(mp)
    for k,v in json.load(open(js))['sprite'].items(): bank[k]=[b[int(o*SR):int((o+l)*SR)] for o,l in v]
T=json.load(open('time.json'));end=T['end'];n=int(end/FPS*SR)
sfx=np.zeros((n,2));eng=np.zeros(n);amb=np.zeros((n,2));mus=np.zeros((n,2))
def put(buf,x,t,l=1,r=None):
    i=int(t*SR);r=l if r is None else r
    if i<0: x=x[-i:];i=0
    m=min(len(x),len(buf)-i)
    if m<=0:return
    if x.ndim==1: buf[i:i+m,0]+=x[:m]*l;buf[i:i+m,1]+=x[:m]*r
    else: buf[i:i+m]+=x[:m]*l
def rate(x,q): return np.interp(np.arange(0,len(x)-1,q),np.arange(len(x)),x)
def lp(x,f): return sosfiltfilt(butter(2,min(f,20000)/(SR/2),output='sos'),x,axis=0)
loops=[dec(N1+f'engine{i}.mp3') for i in range(4)];RPM=[850,1600,2600,3900];eph=[0.]*4
last={};idx={}
for s in T['segs']:
    d=json.load(open(f"fin/{s['n']}/log.json"));t0=s['at']/FPS;tr=d['tr'];st=s['st'];L=s['len']
    for f,c,o,cx,cz in d['log']:
        k=f-st
        if k<0 or k>=L or c not in bank or c=='thunder': continue
        t=t0+k/FPS
        if t-last.get(c,-9)<o.get('gap',.05):continue
        last[c]=t;g=o.get('gain',1);l=r=.8
        if 'x' in o and o.get('x') is not None:
            ex,ez,yw=tr[min(f,len(tr)-1)][6:9];dx=o['x']-ex;dz=o['z']-ez;D=max(0,np.hypot(dx,dz)-4);g*=1/(1+(D/12)**1.6);p=-(dx*np.cos(yw)-dz*np.sin(yw))/max(6,D);p=max(-.8,min(.8,p));l,r=np.cos((p+1)*np.pi/4)*1.1,np.sin((p+1)*np.pi/4)*1.1
        if c=='blast':g*=1.6
        if g<.02:continue
        v=bank[c];j=o.get('i');
        if j is None: j=(idx.get(c,0)+1)%len(v);idx[c]=j
        x=rate(v[j%len(v)],o.get('rate',random.uniform(.93,1.07)))
        m=min(len(x),int((L-k)/FPS*SR)+int(.18*SR)) # let the tail ring a little into the next shot
        x=x[:m].copy();q=min(m,int(.12*SR));x[-q:]*=np.linspace(1,0,q);g*={'mini':1.8,'scatter':1.7,'flame':1.3,'tesla':1.8,'ramp':1.7,'shop':1.7,'leap':1.6,'save':2,'plow':1.2}.get(s['n'],1);put(sfx,x,t,g*l,g*r)
    # engine
    a=np.arange(int(L/FPS*SR));fr=np.minimum(st+a*FPS/SR,len(tr)-1);ii=fr.astype(int);R=np.array(tr,dtype=float)
    sp=np.interp(fr,np.arange(len(tr)),np.abs(R[:,0]));gas=lp(R[ii,1],6) if len(a)>100 else R[ii,1]
    rv=np.clip(sp/32,0,1);gear=np.minimum(3,np.floor(rv*4));rp=np.clip(.12+(rv*4-gear)*.55+gas*.14+gear*.05,0,1);k=int(.05*SR);rp=np.convolve(np.pad(rp,(k,k),'edge'),np.ones(k)/k,'same')[k:-k];rpm=760+rp*3300;o=np.zeros(len(a))
    for i,q in enumerate(RPM):
        x=np.log(rpm/q);lo=np.log(q/RPM[i-1]) if i else 9;hi=np.log(RPM[i+1]/q) if i<3 else 9
        w=np.cos(np.minimum(1,np.where(x<0,-x/lo,x/hi))*np.pi/2);ph=(eph[i]+np.cumsum(rpm/q))%(len(loops[i])-1);eph[i]=ph[-1];o+=np.interp(ph,np.arange(len(loops[i])),loops[i])*w*(.5+.5*gas)
    e=int(.02*SR);o[:e]*=np.linspace(0,1,e);o[-e:]*=np.linspace(1,0,e);i0=int(t0*SR);eng[i0:i0+len(o)]+=(o*{'street':0,'orbit':.25,'wake':.35,'sting':.8}.get(s['n'],.6))[:n-i0]
at=lambda s:next(q for q in T['segs'] if q['n']==s)['at']/FPS
# the quiet opening: rain, wind, thunder, the dead
def loop(f,d): x=dec(f,2);return np.tile(x,(int(d*SR/len(x))+1,1))[:int(d*SR)]
def env(x,a,b): x=x.copy();i=int(a*SR);j=int(b*SR);x[:i]*=np.linspace(0,1,i)[:,None];x[-j:]*=np.linspace(1,0,j)[:,None];return x
t=T['cg']/FPS+.5;D=at('plow')-t
put(amb,env(loop(N1+'rain.mp3',D+.1),3.2,.12),t,.45);put(amb,env(loop(N1+'wind.mp3',D+.1),2.5,.2),t,.5);put(amb,env(loop(N2+'crowd.mp3',D+.1),4,.2),t,.55)
put(sfx,bank['dGroan'][8],t+1.9,.16,.1);t=at('street');put(sfx,bank['thunder'][0],t+.1,.55);put(sfx,bank['dGroan'][8],t+1.1,.5,.2);put(sfx,bank['dGroan'][9],t+2.9,.2,.5)
st=at('sting');put(amb,env(loop(N1+'wind.mp3',2.2),.05,.8),st-.02,.5);h=bank['horn'][0];put(sfx,h[:int(.16*SR)],st+.22,.8);put(sfx,h[:int(.30*SR)],st+.42,.8)
f=at('front');put(sfx,h[:int(.14*SR)],f+.2,.7);put(sfx,h[:int(.14*SR)],f+.42,.7)
# the radio clicks on
c=bank['radio'][0];tp=at('plow');put(sfx,c,tp-.95,.5)
# music: bars 0-15, then the last four bars with the real ending
M=dec('ss.wav',2);D0=1.479;B=240/170
pre=.505;i=int((D0-pre)*SR);join=D0+16*B;a=M[i:int((join+.012)*SR)].copy();a[-int(.02*SR):]*=np.linspace(1,0,int(.02*SR))[:,None];put(mus,a,tp-pre)
z=M[int((D0+76*B-.008)*SR):int((D0+80*B+2.2)*SR)].copy();z[:int(.016*SR)]*=np.linspace(0,1,int(.016*SR))[:,None];k=int(.5*SR);z[-k:]*=np.linspace(1,0,k)[:,None];put(mus,z,tp+16*B-.008)
# small room around the effects
rt=int(.9*SR);ir=np.random.randn(rt,2)*np.exp(-np.arange(rt)/SR*6.5)[:,None];ir=lp(ir,4200);ir/=np.sqrt((ir**2).sum(0));wet=np.stack([fftconvolve(sfx[:,c],ir[:,c])[:n] for c in(0,1)],1)
def soft(x,c): return np.tanh(x/c)*c
S=soft(sfx*.85+wet*.16,.8);E=lp(eng,5200)[:,None]*np.ones((1,2))
rms=lambda x:20*np.log10(np.sqrt((x**2).mean())+1e-9)
i0,i1=int(tp*SR),int((tp+16*B)*SR)
for nm,x in(('sfx',S),('eng',E),('mus',mus)): print(nm,round(rms(x[i0:i1]),1))
S*=10**((-21.5-rms(S[i0:i1]))/20);E*=10**((-29-rms(E[i0:i1]))/20);mus*=10**((-16.5-rms(mus[i0:i1]))/20)
amb*=10**((-24-rms(amb[int(t*SR):int(tp*SR)]))/20)*1.0
mix=S+E+mus+amb
for f,a,g in(('intro-1080p30.mp4',0,1),('/mnt/user-data/uploads/a39f2ff6-CrazyGames_LogoAnim_OnBlack_HD.mp4',T['cg']/FPS,0)):
    if g:put(mix,dec(f,2),a,g)
import soundfile as sf
sf.write('mix.wav',mix/max(1,np.abs(mix).max()/.98) if 0 else mix,SR,subtype='FLOAT')
for s in T['segs']: 
    a=int(s['at']/FPS*SR);b=a+int(s['len']/FPS*SR);print(s['n'],round(s['at']/FPS,2),'sfx',round(rms(S[a:b]),1),'eng',round(rms(E[a:b]),1),'mus',round(rms(mus[a:b]),1))
