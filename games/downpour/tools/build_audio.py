# Every sound of the game is made here from noise and sine waves: no recordings. python build_audio.py
import numpy as np,json,subprocess,tempfile,wave
from scipy.signal import butter,sosfilt,fftconvolve
R=44100;rng=np.random.default_rng(11)
def T(s):return np.arange(int(s*R))/R
def f(x,k,fc,o=2):return sosfilt(butter(o,fc,k,fs=R,output='sos'),x)
def nz(s):return rng.normal(size=int(s*R))
def env(s,d,a=.0006):t=T(s);return np.minimum(1,t/a)*np.exp(-t/d)
def add(*xs):
    n=max(len(x) for x in xs);y=np.zeros(n)
    for x in xs:y[:len(x)]+=x
    return y
def at(x,s):return np.concatenate([np.zeros(int(s*R)),x])
def sw(s,a,b,d):t=T(s);fr=b+(a-b)*np.exp(-t/d);return np.sin(2*np.pi*np.cumsum(fr)/R)
def sat(x,g):return np.tanh(x*g)/np.tanh(g)
# answer of a yard between steel boxes: early slaps, then a dark tail
def space(sec,lp,seed,slap=1.):
    g=np.random.default_rng(seed);n=int(sec*R);t=np.arange(n)/R;ir=g.normal(size=n)*np.exp(-6.9*t/sec);ir=f(ir,'low',lp);ir/=np.sqrt((ir**2).sum());
    for d,a in((.021,.5),(.034,.42),(.055,.34),(.083,.27),(.127,.2),(.19,.13)):ir[int(d*R):int(d*R)+60]+=slap*a*.32*np.hanning(60)*g.choice([-1,1])
    return ir
YARD=space(1.25,2600,1)
def wet(x,k,ir=YARD):return add(x,k*fftconvolve(x,ir))
def shot(crack,body,sub,dec,tail,drive=2.4,mech=.12,seed=0):
    s=.5;x=f(nz(s),'high',2600)*env(s,.007*crack[1])*crack[0]
    x+=f(nz(s),'band',[380,2400])*env(s,.028*dec)*body[0]*1.6+f(nz(s),'low',700)*env(s,.05*dec)*body[1]*2.4
    x+=sw(s,sub[0],sub[1],.02)*env(s,.055*dec)*sub[2];x[:40]+=np.hanning(80)[:40]*1.2
    x=sat(x,drive);m=f(nz(.06),'band',[2500,7000])*env(.06,.006)*mech;x=add(x,at(m,.035),at(m*.7,.062));return wet(x,tail)
def ring(s,fs,d,a):t=T(s);return sum(k*np.sin(2*np.pi*q*t+i)*np.exp(-t/(d/(1+i*.35))) for i,(q,k) in enumerate(zip(fs,a)))
def click(fr=2600,d=.008,g=1.,s=.09):return g*(f(nz(s),'band',[fr*.6,min(fr*1.7,19000)])*env(s,d)+.35*ring(s,[fr,fr*1.51,fr*2.27],d*1.6,[1,.6,.4]))
def knock(fr,d,g=1.,s=.2):return g*(sw(s,fr*1.5,fr,.01)*env(s,d)+.4*f(nz(s),'low',1800)*env(s,d*.35))
# phone speakers play almost nothing below 200 Hz, so the weight has to sit in the harmonics
def phone(x,lo=.3,mid=2.2):l=f(x,'low',210,1);r=x-l;return sat((l*lo+r*mid)/np.abs(x).max(),1.6)
S={}
PH={'pistol':(.3,2.),'smg':(.3,2.),'rifle':(.25,2.6),'shotgun':(.16,4.),'sniper':(.14,4.2),'boom':(.16,4.5),'launcher':(.2,3.5),'hit':(.4,2.),'death':(.3,3.),'heart':(.35,4.)}
def put(n,x,pk=.9):
    x=np.asarray(x,float);k=next((v for q,v in PH.items() if n.startswith(q)),None);x=phone(x,*k) if k else x;x=x-x.mean();e=np.abs(x)>np.abs(x).max()*.0016;x=x[:np.flatnonzero(e)[-1]+1];k=min(len(x)//5,900);x[-k:]*=np.linspace(1,0,k);S[n]=x/np.abs(x).max()*pk
for i in range(3):
    j=1+.05*(i-1)
    put('pistol%d'%i,shot((.9,1.),(.8,.5),(210*j,75*j,.9),.85,.30),.82);put('smg%d'%i,shot((1.,.8),(.75,.35),(230*j,95*j,.6),.6,.22,2.),.7)
    put('rifle%d'%i,shot((1.1,1.15),(1.,.7),(185*j,58*j,1.),1.05,.36,2.8),.86)
put('shotgun0',shot((1.,1.5),(1.2,1.2),(150,44,1.4),2.1,.5,3.2,0.),.98);put('shotgun1',shot((1.,1.4),(1.2,1.15),(158,47,1.4),2.,.5,3.2,0.),.98)
put('sniper0',add(shot((1.5,1.7),(1.1,1.),(170,40,1.4),1.9,.75,3.4,0.),at(f(nz(.5),'band',[900,5000])*env(.5,.11,.004)*.16,.02)),.98)
put('launcher0',wet(add(sat(sw(.35,240,70,.03)*env(.35,.07)*1.4+f(nz(.35),'low',1300)*env(.35,.035),2.),f(nz(.3),'band',[1200,5200])*env(.3,.05,.01)*.18),.3),.85)
t=T(2.2);b=sat(add(f(nz(2.2),'low',190)*np.exp(-t/.34)*5.5,f(nz(2.2),'low',1100)*np.exp(-t/.13)*2.2,f(nz(2.2),'high',2000)*np.exp(-t/.02)*1.1,sw(2.2,115,27,.13)*np.exp(-t/.42)*2.6),1.7)
deb=np.zeros(int(2.2*R))
for _ in range(38):q=click(rng.uniform(900,4800),rng.uniform(.004,.02),rng.uniform(.02,.11));k=int((.18+rng.exponential(.38))*R);k=min(k,len(deb)-len(q)-1);deb[k:k+len(q)]+=q
put('boom0',wet(add(b,deb),.55,space(2.,1500,5,.6)),.99);put('boom1',wet(add(b*np.exp(-t/1.2),deb[::1]*.6),.65,space(2.3,1200,6,.6)),.99)
put('reload',add(click(1900,.012,.7),at(knock(240,.02,.35),.0),at(click(1200,.014,.5),.42),at(knock(190,.024,.7),.43),at(click(2700,.009,.8),.78),at(click(2100,.012,1.),.9)),.55)
put('pump',add(f(nz(.13),'band',[700,3800])*env(.13,.05,.02)*.4,at(click(1500,.014,1.),.09),at(f(nz(.13),'band',[900,4300])*env(.13,.05,.02)*.4,.2),at(click(2100,.013,1.),.29),at(knock(210,.02,.5),.29)),.6)
put('bolt',add(click(2600,.01,.8),at(f(nz(.12),'band',[1500,5200])*env(.12,.05,.02)*.3,.06),at(click(1700,.013,.9),.16),at(f(nz(.12),'band',[1700,5600])*env(.12,.05,.02)*.3,.3),at(click(2300,.012,1.),.41),at(knock(230,.02,.5),.41)),.6)
put('dry',click(3000,.006,1.),.4);put('swap',add(f(nz(.16),'band',[500,2600])*env(.16,.05,.03)*.5,at(click(1700,.012,.8),.1)),.42)
for i in range(4):
    k=rng.uniform(.85,1.2);put('wet%d'%i,add(knock(95*k,.022,.8),f(nz(.26),'band',[900*k,3600*k])*env(.26,.045,.008)*.55,at(f(nz(.2),'band',[2200*k,7500])*env(.2,.035,.012)*.3,.03),*[at(sw(.05,900*k*u,1900*k*u,.02)*env(.05,.01,.002)*.09,.03+.03*q) for q,u in enumerate(rng.uniform(.8,1.5,3))]),.5)
    put('dry%d'%i,add(knock(120*k,.018,1.),f(nz(.1),'band',[700,2900])*env(.1,.014)*.5),.42)
for i in range(3):
    k=[1,1.18,.88][i];put('steel%d'%i,wet(add(ring(.5,[742*k,1310*k,2170*k,3391*k,4702*k],.09,[.5,.8,.7,.5,.35]),f(nz(.5),'high',2400)*env(.5,.009)*1.3),.16),.5)
put('hit0',add(knock(150,.028,1.2),f(nz(.15),'band',[500,2600])*env(.15,.016)*1.),.75);put('hit1',add(knock(128,.03,1.2),f(nz(.15),'band',[400,2200])*env(.15,.019)*1.),.75)
put('mark',add(ring(.13,[1900,2850],.02,[1,.5]),click(4200,.004,.35)),.42);put('kill',add(ring(.45,[523,1046,1568],.1,[1,.5,.25]),at(ring(.6,[784,1568,2352],.14,[1,.5,.25]),.075)),.5)
put('death',wet(add(sw(.7,190,48,.16)*env(.7,.2,.004)*1.3,f(nz(.7),'low',900)*env(.7,.09)*.8,at(knock(80,.05,1.),.32),at(f(nz(.2),'band',[700,3000])*env(.2,.04)*.4,.33)),.3),.75)
for i in range(3):k=[1,1.12,.93][i];put('shell%d'%i,add(ring(.3,[4180*k,6320*k,8930*k],.045,[1,.7,.4]),at(ring(.2,[4180*k,6320*k],.03,[.5,.4]),.075+.02*i)),.2)
put('pick',add(click(1500,.012,.7),at(ring(.3,[660,1320],.05,[.8,.3]),.03),at(ring(.35,[990,1980],.07,[.8,.3]),.09)),.45);put('heal',add(*[at(ring(.5,[q,q*2,q*3],.13,[1,.3,.12]),i*.07) for i,q in enumerate((523,659,784))]),.42);put('armour',add(knock(170,.03,.8),at(click(1300,.015,.8),.07),at(ring(.5,[392,784,1176],.12,[1,.4,.2]),.1)),.48)
tt=T(.34);w=f(nz(.34),'band',[350,1900])*np.sin(np.pi*np.clip(tt/.34,0,1))**2;put('dash',add(w,at(f(nz(.2),'band',[1500,6000])*env(.2,.04,.02)*.4,.1)),.5);put('throw',w[:int(.22*R)]*np.linspace(1,0,int(.22*R)),.38);put('bounce',add(ring(.16,[610,1490,2380],.022,[1,.6,.4]),knock(200,.016,.7)),.5)
put('spawn',wet(add(sw(.6,260,820,.2)*env(.6,.16,.05)*.6,f(nz(.6),'band',[2000,8000])*env(.6,.12,.08)*.2),.35),.36);put('tap',add(ring(.07,[1250],.012,[1]),click(3300,.004,.4)),.3);put('beep',ring(.16,[880,1760],.05,[1,.2]),.4);put('go',ring(.5,[1318,2637,1976],.14,[1,.3,.3]),.45)
def chord(ns,s,d):return add(*[at(ring(s,[440*2**((n-69)/12)*q for q in(1,2,3,4)],d,[1,.45,.2,.1]),i*.11) for i,n in enumerate(ns)])
put('win',wet(chord((57,64,69,73,76),1.8,.55),.4),.6);put('lose',wet(chord((64,60,57,52),1.8,.5),.4),.55)
t=T(.42);put('heart',add(knock(52,.05,1.),at(knock(46,.06,.8),.17)),.6)
# loops are cut so that the end runs into the start
def loop(n,x,pk,fade=1.5):
    k=int(fade*R);y=x[k:].copy();w=np.sqrt(np.linspace(0,1,k));y[-k:]=y[-k:]*np.sqrt(1-w**2)+x[:k]*w;S[n]=y/np.abs(y).max()*pk;loops.append(n)
loops=[]
s=9.5;x=f(nz(s),'band',[500,5200])*.5+f(nz(s),'high',5000)*.3+f(nz(s),'low',300)*.6
for _ in range(1500):
    k=int(rng.uniform(0,s-.1)*R);q=.03+.02*rng.random();fr=rng.uniform(1100,5200);u=sw(q,fr,fr*1.35,.02)*env(q,.006,.001)*rng.exponential(.55);x[k:k+len(u)]+=u
loop('rain',x*(1+.12*np.sin(2*np.pi*T(s)/8)),.5)
# menu and match: slow bass, pads, a far pulse. 16 s at 90 bpm, wraps exactly
def music(battle):
    N=int(16*R);y=np.zeros(N)
    def lay(x,p):
        k=int(p*R)%N;i=(np.arange(len(x))+k)%N;np.add.at(y,i,x)
    b=60/90.;roots=(33,33,29,31) if battle else (33,29,36,31)
    for c,r in enumerate(roots):
        p=c*4.
        for q in((0,7,12,15,19) if r in(33,) else (0,7,12,16,19)):
            fr=440*2**((r+12+q-69)/12);t=T(5.2);v=sum(np.sin(2*np.pi*fr*d*t+rng.uniform(0,6))+.4*np.sin(2*np.pi*fr*d*2*t)+.16*np.sin(2*np.pi*fr*d*3*t) for d in(.996,1.,1.0045));lay(f(v,'low',900 if battle else 1300)*np.minimum(1,t/1.2)*np.clip((5.2-t)/1.3,0,1)*.026,p)
        fr=440*2**((r-69)/12)
        for k in range(12 if battle else 6):
            st=b/2 if battle else b;g=(1,.55,.7)[k%3];u=T(st*1.4);v=np.sign(np.sin(2*np.pi*fr*u))*.5+np.sin(2*np.pi*fr*u)+.5*np.sin(np.pi*2*fr*2.005*u);lay(f(v,'low',260 if k%3 else 420)*env(st*1.4,.2 if battle else .4,.004)*.24*g,p+k*st)
        if battle:
            for k in range(6):lay(sw(.3,120,42,.03)*env(.3,.09,.001)*.62,p+k*b);lay(f(nz(.06),'high',7000)*env(.06,.012)*.07,p+k*b+b/2);lay(f(nz(.04),'high',8500)*env(.04,.006)*.035,p+k*b+b/4)
            for k in(1,3,5):lay(wet(f(nz(.18),'band',[900,4200])*env(.18,.045)*.2,.7),p+k*b)
        for k,q in enumerate(((12,19,24,27,31,24) if r==33 else (12,19,24,28,31,28))[:6]):
            if battle and k%2:continue
            fr2=440*2**((r+24+q-69)/12);n=ring(1.4,[fr2,fr2*2,fr2*3.01],.35,[1,.3,.1])*.045
            for e in range(3):lay(n*.5**e,p+k*b+e*b*.75)
    y/=np.abs(y).max();return phone(y,.5 if battle else .7,2.6 if battle else 2.)
for n,bt in(('menu',False),('battle',True)):y=music(bt);S[n]=y/np.abs(y).max()*.6;loops.append(n)
out=[];pos=0;idx={}
for n,x in S.items():
    if n in loops:x=np.concatenate([x[-int(.1*R):],x,x[:int(.1*R)]]);idx[n]=[round(pos/R+.1,4),round(len(x)/R-.2,4)]
    else:idx[n]=[round(pos/R,4),round(len(x)/R,4)]
    out+=[x,np.zeros(int(.06*R))];pos+=len(x)+int(.06*R)
y=np.concatenate(out);p=tempfile.mktemp('.wav');w=wave.open(p,'wb');w.setparams((1,2,R,0,'NONE',''));w.writeframes((np.clip(y,-1,1)*32767).astype('<i2').tobytes());w.close()
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',p,'-c:a','libmp3lame','-b:a','80k','../assets/sound.mp3'],check=True)
json.dump(idx,open('../assets/sound.json','w'),separators=(',',':'));print(len(idx),'sounds',round(pos/R,1),'s');import os;print(os.path.getsize('../assets/sound.mp3')//1024,'KB')
for n in('pistol0','rifle0','shotgun0','sniper0','boom0','wet0','steel0','rain','battle'):
    x=S[n];X=np.abs(np.fft.rfft(x))**2;fr=np.fft.rfftfreq(len(x),1/R);print(n,round(len(x)/R,2),'s centroid',int((X*fr).sum()/X.sum()),'rms',round(float(np.sqrt((x[:int(.1*R)]**2).mean())),2),'low/mid/high',[round(float(X[(fr>=a)&(fr<c)].sum()/X.sum()),2) for a,c in((0,250),(250,2500),(2500,22000))])
