# Tiny mesh kit. Game axes: x right, y up, z towards the camera. No Blender needed here.
import numpy as np, math

class Mesh:
    def __init__(s): s.p=[];s.n=[];s.c=[];s.m=[];s.uv=[];s.f=[];s.k=0
    def add(s,p,n,f,col=(.5,.5,.5),a=1.,rough=.7,metal=0.,emis=0.,bone=0,uv=None):
        p=np.asarray(p,float).reshape(-1,3);n=np.asarray(n,float).reshape(-1,3);f=np.asarray(f,int).reshape(-1,3);N=len(p)
        s.p.append(p);s.n.append(n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-9))
        s.c.append(np.tile([*col,a],(N,1)));s.m.append(np.tile([rough,metal,emis,bone],(N,1)).astype(float))
        s.uv.append(np.zeros((N,2)) if uv is None else np.asarray(uv,float).reshape(-1,2));s.f.append(f+s.k);s.k+=N;return s
    def join(s,o,pos=(0,0,0),ry=0.,mat=None):
        P,N,C,M,U,F=o.arrays();R=roty(ry) if mat is None else mat
        s.p.append(P@R.T+np.array(pos));s.n.append(N@R.T);s.c.append(C);s.m.append(M);s.uv.append(U);s.f.append(F+s.k);s.k+=len(P);return s
    def arrays(s): return [np.concatenate(v) for v in (s.p,s.n,s.c,s.m,s.uv,s.f)]

def roty(a): c,s_=math.cos(a),math.sin(a);return np.array([[c,0,s_],[0,1,0],[-s_,0,c]])
def rotx(a): c,s_=math.cos(a),math.sin(a);return np.array([[1,0,0],[0,c,-s_],[0,s_,c]])
def rotz(a): c,s_=math.cos(a),math.sin(a);return np.array([[c,-s_,0],[s_,c,0],[0,0,1]])

def box(m,x,y,z,sx,sy,sz,b=.02,seg=.9,skip='',R=None,**k):
    """Box centred on x,z with its base at y. Rounded edges, faces cut into a grid so vertex light has points to sit on."""
    h=np.array([sx,sy,sz])/2.;b=min(b,h.min()*.95);c=np.array([x,y+h[1],z])
    def cs(i):
        n=max(1,int(math.ceil(2*(h[i]-b)/seg)));v=np.linspace(-(h[i]-b),h[i]-b,n+1)
        return np.concatenate([[-h[i]],v,[h[i]]]) if b>0 else v
    for ax,sg,nm in ((0,1,'+x'),(0,-1,'-x'),(1,1,'+y'),(1,-1,'-y'),(2,1,'+z'),(2,-1,'-z')):
        if nm in skip: continue
        u,v=(ax+1)%3,(ax+2)%3;U,V=cs(u),cs(v);A,B=np.meshgrid(U,V,indexing='ij');q=np.zeros((A.size,3));q[:,u]=A.ravel();q[:,v]=B.ravel();q[:,ax]=sg*h[ax]
        if b>0:
            i=np.clip(q,-(h-b),h-b);d=q-i;d/=np.linalg.norm(d,axis=1,keepdims=True);q=i+d*b;n=d
        else: n=np.zeros_like(q);n[:,ax]=sg
        a_,b_=len(U),len(V);I=np.arange(a_*b_).reshape(a_,b_);p0,p1,p2,p3=I[:-1,:-1],I[1:,:-1],I[1:,1:],I[:-1,1:]
        f=np.stack([p0,p1,p2,p0,p2,p3],-1).reshape(-1,3)
        if sg<0:f=f[:,::-1]
        if R is not None:q=q@R.T;n=n@R.T
        m.add(q+c,n,f,**k)
    return m

def lathe(m,x,y,z,prof,n=14,R=None,smooth=False,**k):
    """Turns a (radius, height) outline round the y axis; every step keeps its own normal unless smooth."""
    a=np.linspace(0,2*math.pi,n+1);cs,sn=np.cos(a),np.sin(a);prof=[tuple(map(float,q)) for q in prof]
    nr=[]
    for (r0,h0),(r1,h1) in zip(prof,prof[1:]):
        l=math.hypot(r1-r0,h1-h0) or 1;nr.append(((h1-h0)/l,-(r1-r0)/l))
    for i,((r0,h0),(r1,h1)) in enumerate(zip(prof,prof[1:])):
        n0=n1=nr[i]
        if smooth:
            if i:n0=tuple(np.add(nr[i-1],nr[i]))
            if i<len(nr)-1:n1=tuple(np.add(nr[i+1],nr[i]))
        P=np.concatenate([np.stack([cs*r0,np.full(n+1,h0),sn*r0],1),np.stack([cs*r1,np.full(n+1,h1),sn*r1],1)])
        N=np.concatenate([np.stack([cs*n0[0],np.full(n+1,n0[1]),sn*n0[0]],1),np.stack([cs*n1[0],np.full(n+1,n1[1]),sn*n1[0]],1)])
        j=np.arange(n);f=np.concatenate([np.stack([j,j+n+1,j+1],1),np.stack([j+1,j+n+1,j+n+2],1)])
        if R is not None:P=P@R.T;N=N@R.T
        m.add(P+np.array([x,y,z]),N,f,**k)
    return m

def tube(m,p,q,r0,r1=None,n=10,cap=True,**k):
    """Capsule between two points."""
    p,q=np.array(p,float),np.array(q,float);r1=r0 if r1 is None else r1;d=q-p;L=np.linalg.norm(d);d/=L
    up=np.array([0,1,0]);v=np.cross(up,d);s_=np.linalg.norm(v);c=d@up
    if s_<1e-6:R=np.eye(3) if c>0 else rotx(math.pi)
    else:
        v/=s_;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);R=np.eye(3)+s_*K+(1-c)*K@K
    if cap: pr=[(r0*math.cos(t),r0*math.sin(t)) for t in np.linspace(-math.pi/2,0,4)]+[(r1*math.cos(t),L+r1*math.sin(t)) for t in np.linspace(0,math.pi/2,4)]
    else: pr=[(0,0),(r0,0),(r1,L),(0,L)]
    return lathe(m,*p,pr,n,R=R,smooth=cap,**k)

def panel(m,o,u,v,nrm,L,H,period=.4,depth=.04,rows=3,**k):
    """Corrugated sheet: ribs run along v, the wave runs along u."""
    o,u,v,nrm=[np.array(t,float) for t in (o,u,v,nrm)];n=max(1,round(L/period));w=L/n;pts=[]
    for i in range(n):pts+=[(i*w,0),(i*w+.3*w,0),(i*w+.45*w,-depth),(i*w+.85*w,-depth)]
    pts.append((L,0))
    for (a0,d0),(a1,d1) in zip(pts,pts[1:]):
        t=np.linspace(0,1,rows+1)[:,None]*H;A=o+u*a0+nrm*d0+v*t;B=o+u*a1+nrm*d1+v*t;e=u*(a1-a0)+nrm*(d1-d0);nn=np.cross(e,v)
        if nn@nrm<0:nn=-nn
        P=np.concatenate([A,B]);r=rows+1;j=np.arange(rows);f=np.concatenate([np.stack([j,j+r,j+r+1],1),np.stack([j,j+r+1,j+1],1)])
        if np.cross(P[f[0][1]]-P[f[0][0]],P[f[0][2]]-P[f[0][0]])@nn<0:f=f[:,::-1]
        m.add(P,np.tile(nn,(len(P),1)),f,**k)
    return m

def quad(m,o,u,v,uv,nx=1,ny=1,**k):
    """Flat picture. o is its bottom left corner, u and v span it, uv = (u0,v0,u1,v1) in the sign sheet."""
    o,u,v=[np.array(t,float) for t in (o,u,v)];a,b=np.meshgrid(np.linspace(0,1,nx+1),np.linspace(0,1,ny+1),indexing='ij');a=a.reshape(-1,1);b=b.reshape(-1,1)
    I=np.arange((nx+1)*(ny+1)).reshape(nx+1,ny+1);p0,p1,p2,p3=I[:-1,:-1],I[1:,:-1],I[1:,1:],I[:-1,1:];f=np.stack([p0,p1,p2,p0,p2,p3],-1).reshape(-1,3)
    return m.add(o+u*a+v*b,np.tile(np.cross(u,v),(len(a),1)),f,uv=np.hstack([uv[0]+(uv[2]-uv[0])*a,uv[1]+(uv[3]-uv[1])*b]),**k)
