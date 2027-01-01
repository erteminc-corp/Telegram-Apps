import json,subprocess,sys,numpy as np
from PIL import Image
T=json.load(open('time.json'));W,H=1920,1080;out=sys.argv[1];only=set(map(int,sys.argv[2].split(','))) if len(sys.argv)>2 else None
ff=None if only else subprocess.Popen(f"ffmpeg -y -loglevel error -f rawvideo -pix_fmt rgb24 -s {W}x{H} -r 60 -i - -i {sys.argv[3] if len(sys.argv)>3 else 'mix_m.wav'} -c:v libx264 -preset medium -crf 17 -maxrate 30M -bufsize 60M -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -vf scale=out_color_matrix=bt709:out_range=tv -c:a aac -b:a 320k -movflags +faststart -shortest {out}".split(),stdin=subprocess.PIPE)
def vid(f,n):
    p=subprocess.run(['ffmpeg','-loglevel','error','-i',f,'-vf',f'fps=60,scale={W}:{H}','-frames:v',str(n),'-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
    return np.frombuffer(p,'u1').reshape(-1,H,W,3)
C={};
def card(n):
    if n not in C:
        im=Image.open(f'cards/{n}.png').convert('RGBA');bb=im.getbbox();C[n]=(im.crop(bb),bb)
    return C[n]
def lay(im,n,scale=1,al=1):
    if al<=0:return
    c,bb=card(n);cx,cy=(bb[0]+bb[2])/2,(bb[1]+bb[3])/2
    if scale!=1:c=c.resize((int(c.width*scale),int(c.height*scale)),Image.BILINEAR)
    if al<1:c=c.copy();c.putalpha(c.getchannel('A').point(lambda v:int(v*al)))
    im.paste(c,(int(cx-c.width/2),int(cy-c.height/2)),c)
def pop(k): # drops in like a stamp
    return 1+.5*max(0,1-k/6)**2 if k<6 else 1-.03*max(0,1-(k-6)/4) if k<10 else 1
def emit(i,a):
    if only is not None:
        if i in only: Image.fromarray(a).save(f'{out}/{i:05d}.jpg',quality=92)
    else: ff.stdin.write(a.tobytes())
need=lambda a,b: only is None or any(a<=i<b for i in only)
if need(0,180):
    v=vid('intro-1080p30.mp4',180)
    for i in range(180): emit(i,v[min(i,len(v)-1)])
if need(180,390):
    v=vid('/mnt/user-data/uploads/a39f2ff6-CrazyGames_LogoAnim_OnBlack_HD.mp4',210)
    for i in range(210): emit(180+i,(v[i]*min(1,(210-i)/18)).astype('u1'))
for s in T['segs']:
    n=s['n']
    for k in range(s['len']):
        i=s['at']+k
        if only is not None and i not in only: continue
        im=Image.open(f"fin/{n}/{min(k,s['have']-1):04d}.jpg").convert('RGB')
        if n in('street','wake'): lay(im,n,1+.00022*k,min(1,max(0,(k-22)/14),(s['len']-k)/8))
        elif s['text']: lay(im,n,pop(k-3),0 if k<3 else 1)
        elif n=='orbit':
            z=T['hit']-s['at'];lay(im,'title',pop(k) if k<12 else 1,1)
            if k>=85: lay(im,'soon',pop(k-85),1)
            lay(im,'foot',1,min(1,max(0,(k-100)/12)))
        a=np.asarray(im)
        g=1
        if n=='street': g=min(1,k/26)
        if n=='orbit':
            if k<7: a=(a+(255-a)*(.75*(1-k/7)**1.5)).astype('u1')
            g=min(1,(s['len']-k)/20)
        if n=='plow' and k<6: a=(a+(255-a)*(.7*(1-k/6)**1.5)).astype('u1')
        if g<1: a=(a*g).astype('u1')
        emit(i,a)
e=T['segs'][-1];e=e['at']+e['len']
for i in range(e,T['end']): emit(i,np.zeros((H,W,3),'u1'))
if ff: ff.stdin.close();ff.wait()
