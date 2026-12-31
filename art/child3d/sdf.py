"""Маленькая SDF-библиотека на numpy + surface nets. Единицы — сантиметры, Z вверх, лицо смотрит в -Y."""
import numpy as np
def V(*a): return np.array(a, float)
def ln(p): return np.sqrt((p*p).sum(-1))
def sphere(p,c,r): return ln(p-V(*c))-r
def ell(p,c,r,rot=None):
    q=p-V(*c)
    if rot is not None: q=q@rot
    r=V(*r); k0=ln(q/r); k1=ln(q/(r*r)); return k0*(k0-1)/np.maximum(k1,1e-9)
def cone(p,a,b,ra,rb):
    a=V(*a);b=V(*b);ab=b-a; t=np.clip(((p-a)@ab)/(ab@ab),0,1)
    return ln(p-a-t[...,None]*ab)-(ra+(rb-ra)*t)
def chain(p,pts,rs,k=.6):
    d=None
    for i in range(len(pts)-1):
        c=cone(p,pts[i],pts[i+1],rs[i],rs[i+1]); d=c if d is None else smin(d,c,k)
    return d
def rbox(p,c,h,r,rot=None):
    q=p-V(*c)
    if rot is not None: q=q@rot
    q=np.abs(q)-(V(*h)-r); return ln(np.maximum(q,0))+np.minimum(q.max(-1),0)-r
def smin(a,b,k):
    h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
def rotx(a): c,s=np.cos(a),np.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def roty(a): c,s=np.cos(a),np.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rotz(a): c,s=np.cos(a),np.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def grad(f,p,e=.03):
    g=np.stack([f(p+V(*d)*e)-f(p-V(*d)*e) for d in ((1,0,0),(0,1,0),(0,0,1))],-1)/(2*e); return g
def nrm(v): return v/np.maximum(ln(v)[...,None],1e-9)
def project(f,p,n=6):
    for _ in range(n):
        g=grad(f,p); p=p-f(p)[...,None]*g/np.maximum((g*g).sum(-1),.05)[...,None]
    return p
def mesh(f,lo,hi,h,relax=3):
    ax=[np.arange(lo[i],hi[i]+h,h) for i in range(3)]; n=[len(a) for a in ax]
    vol=np.empty(n)
    for i,x in enumerate(ax[0]):           # послойно, чтобы не раздувать память
        g=np.stack(np.meshgrid([x],ax[1],ax[2],indexing='ij'),-1); vol[i]=f(g)[0]
    s=vol<0
    cn=[n[0]-1,n[1]-1,n[2]-1]; acc=np.zeros(cn+[3]); cnt=np.zeros(cn)
    I=np.indices(cn).transpose(1,2,3,0).astype(float)
    cor=[(a,b,c) for a in(0,1) for b in(0,1) for c in(0,1)]
    sub=lambda A,c:A[c[0]:c[0]+cn[0],c[1]:c[1]+cn[1],c[2]:c[2]+cn[2]]
    for a in cor:
        for d in range(3):
            if a[d]: continue
            b=list(a); b[d]=1
            va,vb=sub(vol,a),sub(vol,b); m=(va<0)!=(vb<0)
            t=np.where(m,va/np.where(m,va-vb,1),0); q=np.zeros(cn+[3]); q[...]=a; q[...,d]+=t
            acc[m]+=q[m]; cnt[m]+=1
    act=cnt>0; idx=-np.ones(cn,int); idx[act]=np.arange(act.sum())
    P=(I[act]+acc[act]/cnt[act][:,None])*h+V(*lo)
    F=[]
    for d in range(3):
        u,v=(d+1)%3,(d+2)%3
        sl0=[slice(1,None)]*3; sl0[d]=slice(0,-1); sl1=[slice(1,None)]*3; sl1[d]=slice(1,None)
        # рёбра вдоль d, у которых есть все четыре соседние ячейки
        A=s[tuple(slice(0,-1) if k==d else slice(1,-1) for k in range(3))]
        B=s[tuple(slice(1,None) if k==d else slice(1,-1) for k in range(3))]
        e=np.argwhere(A!=B)
        if not len(e): continue
        inside=A[tuple(e.T)]; c=e.copy(); c[:,u]+=1; c[:,v]+=1
        def at(du,dv):
            q=c.copy(); q[:,u]-=du; q[:,v]-=dv; return idx[tuple(q.T)]
        q=np.stack([at(1,1),at(0,1),at(0,0),at(1,0)],1); q[~inside]=q[~inside][:,::-1]; F.append(q)
    F=np.concatenate(F)
    # сглаживание по касательной с возвратом на поверхность
    for _ in range(relax):
        P=P+.5*lap(P,F); P=project(f,P,2)
    return P,F
def lap(P,F):
    a=np.zeros_like(P); c=np.zeros(len(P)); k=F.shape[1]
    for i in range(k):
        x,y=F[:,i],F[:,(i+1)%k]
        np.add.at(a,x,P[y]); np.add.at(c,x,1); np.add.at(a,y,P[x]); np.add.at(c,y,1)
    return a/np.maximum(c,1)[:,None]-P
def noise(p,seed=0,oct=3,f=.1):
    """Гладкий шум из суммы синусов — для складок и асимметрии."""
    r=np.random.default_rng(seed); o=0; a=1
    for _ in range(oct):
        for _ in range(5):
            k=r.normal(size=3); k*=f*2*np.pi/np.linalg.norm(k); o=o+a*np.sin(p@k+r.uniform(0,6.28))
        a*=.5; f*=2
    return o/5
