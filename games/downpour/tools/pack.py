# Turns the bake into the small files the game loads. python pack.py
import numpy as np,json,gzip,struct
from PIL import Image
from scipy.ndimage import gaussian_filter,median_filter
def pack(path,p,n,c,m,uv,f,L=None,extra=None):
    lo,hi=p.min(0),p.max(0);sc=(hi-lo).max()/65535
    q=lambda v,s,t:np.clip(np.round(v*s),np.iinfo(t).min,np.iinfo(t).max).astype(t)
    V=len(p);cols=[q((p-lo)/sc,1,'u2').tobytes(),q(uv,65535,'u2').tobytes(),q(n,127,'i1').tobytes(),q(c,255,'u1').tobytes(),q(np.hstack([m[:,:3]*255,m[:,3:4]]),1,'u1').tobytes()]
    cols.append(q(np.sqrt(np.clip(L if L is not None else np.zeros((V,3)),0,4)/4),255,'u1').tobytes());cols.append(f.astype('u4' if V>65535 else 'u2').tobytes())
    h=json.dumps(dict(v=V,i=f.size,wide=V>65535,lo=lo.tolist(),sc=sc,**(extra or {}))).encode();h+=b' '*(-(len(h)+4)%4)
    b=gzip.compress(struct.pack('<I',len(h))+h+b''.join(cols),9,mtime=0);open(path,'wb').write(b);print(path,V,'verts',f.size//3,'tris',len(b)//1024,'KB')
if __name__=='__main__':
    d=np.load('/tmp/bake.npz');k=0.85
    L=d['L']*k;G=d['G']*k
    G=np.minimum(G,np.stack([median_filter(G[...,i],5) for i in range(3)],-1)*1.25+.01);G=np.stack([gaussian_filter(G[...,i],.9) for i in range(3)],-1)
    print('floor',np.percentile(G,[1,50,90,99]),'verts',np.percentile(L,[1,50,90,99]))
    pack('../assets/yard.pack',d['p'],d['n'],d['c'],d['m'],d['uv'],d['f'],L)
    Image.fromarray((np.sqrt(np.clip(G,0,4)/4)*255+.5).astype('u1')).save('../assets/light.webp',quality=100,method=6)
    Image.fromarray((np.clip(G/(G+.6)*1.2,0,1)**.45*255).astype('u1')).save('/tmp/light.png')
