import bpy,bmesh,sys,os,math,time
import numpy as np
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from sdf import *
from mathutils import Vector
from mathutils.bvhtree import BVHTree
T0=time.time()
def log(*a): print('##',round(time.time()-T0,1),*a,flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'child-raw.glb')
FAST='--fast' in sys.argv
S=.1   # сантиметры -> единицы сцены Blender (1 = 10 см)
PARTS={}  # имя -> dict(P,F,uv,col)
def add(name,P,F,uv=None,col=None,ao=True): PARTS[name]=dict(P=np.asarray(P,float),F=[tuple(int(i) for i in f) for f in F],uv=uv,col=col,ao=ao)
def sr(h): # hex -> линейный цвет
    c=np.array([int(h[i:i+2],16) for i in(1,3,5)])/255; return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
sm=lambda x,a,b:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
both=lambda p:np.concatenate([np.abs(p[...,:1]),p[...,1:]],-1)

# ───────── Голова ─────────
def f_skull(p):
    q=both(p)
    d=ell(q,(0,1.0,103.2),(9.7,10.5,9.8))
    d=smin(d,ell(q,(0,-1.9,97.7),(7.75,7.8,7.3)),3.4)
    return d
def f_head(p):
    q=both(p)
    d=f_skull(p)
    d=smin(d,sphere(q,(4.0,-4.9,96.5),3.75),3.0)          # щёки
    d=smin(d,sphere(q,(3.0,-3.6,94.2),3.9),3.0)
    d=smin(d,sphere(q,(0,-5.3,93.2),3.4),3.2)            # подбородок
    d=smin(d,cone(q,(0,1.9,78),(0,1.4,95),3.7,3.8),2.0)  # шея
    d=smax(d,-ell(q,(3.9,-11.4,99.9),(2.7,2.2,2.2)),2.0) # мягкие глазницы
    d=smin(d,cone(q,(0,-8.7,99.6),(0,-9.4,98.2),.6,.8),2.0) # спинка носа
    d=smin(d,sphere(q,(0,-9.85,97.55),.98),1.0)
    d=smin(d,sphere(q,(.8,-9.4,97.25),.52),.8)
    # рот: мягкая складка-улыбка и чуть намеченные губы
    x=q[...,0]; zc=93.75+.095*x*x
    yb=-9.35+.10*x*x
    m=np.sqrt(((p[...,2]-zc)*1.0)**2+((p[...,1]-yb)*.8)**2+np.maximum(x-2.45,0)**2*2.2)
    lip=np.sqrt(((p[...,2]-(zc-.55))*1.0)**2+((p[...,1]-(yb+.35)))**2+np.maximum(x-.9,0)**2*1.2)-.42
    d=smin(d,lip,1.0)
    lip2=np.sqrt(((p[...,2]-(zc+.42))*1.2)**2+((p[...,1]-(yb+.38)))**2+np.maximum(x-1.0,0)**2*1.2)-.30
    d=smin(d,lip2,.9)
    d=smax(d,-(m-.10),.26)
    # уши
    R=rotz(-.45)@rotx(.12)
    ear=ell(q,(9.6,1.3,98.7),(.85,1.75,2.55),R)
    ear=smax(ear,-ell(q,(10.35,.75,99.0),(.65,1.0,1.65),R),.45)
    d=smin(d,ear,.7)
    return d
def surf_y(f,x,z,y0=-16):
    p=V(x,y0,z)
    for _ in range(80):
        d=float(f(p[None])[0]);
        if d<.002: break
        p[1]+=d*.7
    return p[1]
P,F=mesh(f_head,(-12,-13,81),(12,13,114.5),(.27 if not FAST else .5),3)
skin=sr('#fbd3b8'); blush=sr('#e8896f'); lipc=sr('#d4766a')
q=both(P); x,y,z=q.T; col=np.tile(skin,(len(P),1))
def tint(col,c,w): return col*(1-w[:,None])+c*w[:,None]
col=tint(col,blush,.50*np.exp(-(((x-5.9)/2.3)**2+((z-96.4)/1.7)**2))*(y<-1))
col=tint(col,blush,.30*np.exp(-((x/1.2)**2+((z-97.3)/1.0)**2))*(y<-8))
col=tint(col,blush,.42*sm(x,8.9,10.4)*(np.abs(z-98.7)<4))
zc=93.75+.095*x*x
lw=np.exp(-((z-(zc-.3))/.62)**4)*np.exp(-(x/2.0)**4)*(y<-7)
col=tint(col,lipc,.62*lw)
mw=np.exp(-((z-zc)/.19)**2)*sm(-x,-2.95,-2.3)*(y<-6.5); col=tint(col,sr('#8f443c'),.8*mw)
add('head',P,F,col=col)
log('head',len(P))
# глаза
EX,EZ=3.6,99.75; ey=surf_y(f_head,EX,EZ)
def uvsphere(r,seg=28,ring=18):
    P=[];F=[]
    for i in range(ring+1):
        a=math.pi*i/ring
        for j in range(seg):
            b=2*math.pi*j/seg; P.append((r[0]*math.sin(a)*math.cos(b),r[1]*math.sin(a)*math.sin(b),r[2]*math.cos(a)))
    for i in range(ring):
        for j in range(seg): F.append((i*seg+j,(i+1)*seg+j,(i+1)*seg+(j+1)%seg,i*seg+(j+1)%seg))
    return np.array(P),F
nL=nrm(grad(f_head,V(EX,ey,EZ)[None]))[0]
EYES={}
for s,n in((1,'eyeL'),(-1,'eyeR')):
    P,F=uvsphere((1.32,.62,1.6))
    yaw=math.atan2(nL[0],-nL[1])*.8
    c=V(s*EX,ey+.12,EZ); P2=P@rotz(s*yaw).T
    # тёмный глаз с тёплой радужкой снизу
    r=np.sqrt((P[:,0]/1.32)**2+(P[:,2]/1.6)**2); w=np.clip(-P[:,2]/1.6+.15,0,1)*sm(r,.25,.55)*(1-sm(r,.8,.93))
    col=tint(np.tile(sr('#1a0f0c'),(len(P),1)),sr('#7a4526'),w*.95)
    add(n,P2+c,F,col=col,ao=False); EYES[n]=c
def tube(pts,ws,ts,nor,seg=8):
    """Трубка по точкам: ширина ws, толщина ts, нормаль поверхности nor."""
    pts=np.asarray(pts,float); n=len(pts); tan=nrm(np.gradient(pts,axis=0)); P=[];F=[];UV=[]
    L=np.concatenate([[0],np.cumsum(ln(np.diff(pts,axis=0)))])
    for i in range(n):
        N=nrm(nor[i]-tan[i]*(nor[i]@tan[i])); B=np.cross(tan[i],N)
        for j in range(seg):
            a=2*math.pi*j/seg; P.append(pts[i]+B*math.cos(a)*ws[i]+N*math.sin(a)*ts[i]); UV.append((j/seg,L[i]))
    for i in range(n-1):
        for j in range(seg): F.append((i*seg+j,(i+1)*seg+j,(i+1)*seg+(j+1)%seg,i*seg+(j+1)%seg))
    F.append(tuple(range(seg))); F.append(tuple((n-1)*seg+j for j in range(seg))[::-1])
    return np.array(P),F,np.array(UV)
def join(L):
    P=[];F=[];U=[];o=0
    for p,f,u in L: P.append(p);U.append(u);F+= [tuple(i+o for i in g) for g in f]; o+=len(p)
    return np.concatenate(P),F,np.concatenate(U)
L=[];B=[]
for s in(1,-1):
    pts=[];nn=[]
    for t in np.linspace(0,1,14):       # верхнее веко/ресницы
        a=math.radians(158-136*t); X=EX+1.42*math.cos(a)+.06; Z=EZ+1.62*math.sin(a)
        Y=surf_y(f_head,X,Z)-.10; pts.append((X*s,Y,Z)); nn.append((s*.25,-1,.1))
    # уголок ресниц чуть наружу
    X,Y,Z=pts[-1]; pts.append((X+s*.28,Y+.05,Z+.12)); nn.append(nn[-1])
    w=[.05+.15*math.sin(math.pi*min(1,i/10.5*.72+.08)) for i in range(15)]; w[-1]=.03; pts=pts[:-1];nn=nn[:-1];w=w[:-1]
    L.append(tube(pts,w,[k*.8 for k in w],np.array(nn,float),6))
    pts=[];nn=[]
    for t in np.linspace(0,1,12):       # брови
        X=2.35+3.3*t; Z=103.05+.75*math.sin(math.pi*(t*.8+.12))-.25*t
        pts.append((X*s,surf_y(f_head,X,Z)-.05,Z)); nn.append((s*.3,-1,.2))
    w=[.08+.20*math.sin(math.pi*(i/11)**.75) for i in range(12)]
    B.append(tube(pts,w,[.14]*12,np.array(nn,float),6))
P,F,U=join(L); add('lashes',P,F,ao=False)
P,F,U=join(B); add('brows',P,F,ao=False)

# ───────── Волосы ─────────
AZ=[0,40,62,78,92,108,140,180]; HL=[106.6,105.8,103.2,101.4,101.2,96.5,92.6,91.8]
f_scalp=f_skull
def hairline(P): return np.interp(np.degrees(np.arctan2(np.abs(P[:,0]),-(P[:,1]-1))),AZ,HL)
P,F=mesh(lambda p:f_scalp(p)-.55,(-12,-12,88),(12,13.5,115),.5,2)
zl=hairline(P); w=sm(P[:,2],zl-.6,zl+1.2); P=P-nrm(grad(f_scalp,P))*((1-w)*1.6)[:,None]
F=[f for f in F if (P[list(f),2]>zl[list(f)]-1.2).any()]
used=np.unique(np.array(F)); mp=-np.ones(len(P),int); mp[used]=np.arange(len(used)); P=P[used]; F=mp[np.array(F)]
add('haircap',P,F,uv=np.stack([P[:,0]*.4,P[:,2]],1))
rng=np.random.default_rng(7); CR=V(1.6,5.0,112.6)
def hair_locks(N):
    k=np.arange(N)+.5; zf=1-k/N*1.35; a=k*2.39996; r=np.sqrt(np.maximum(0,1-zf*zf))
    P=project(f_scalp,V(0,1,102.5)+np.stack([r*np.cos(a),r*np.sin(a),zf],1)*14,10)
    P=P[P[:,2]>hairline(P)+1.6]
    # половина прядей растёт от макушки — она и задаёт форму причёски
    m=int(N*.42); a=rng.uniform(0,6.283,m); rr=rng.uniform(.3,5.0,m); P=np.concatenate([P,project(f_scalp,CR+np.stack([np.cos(a)*rr,np.sin(a)*rr,np.zeros(m)],1),8)])
    M=len(P); path=[P]; nor=[]; D=None; p=P
    cl=noise(P,21,2,.10); wob=rng.normal(0,.10,M)
    for i in range(30):
        g=nrm(grad(f_scalp,p)); nor.append(g); d=p-CR; dc=ln(d); d=d/np.maximum(dc,1e-3)[:,None]
        front=np.clip(-(p[:,1]-1)/10,0,1); side=np.sign(p[:,0])
        d=d+np.stack([np.zeros(M),np.zeros(M),-.9*sm(dc,3,10)],1)
        sw=(.85*front+.55*noise(p,5,2,.05)+.5*cl+wob)
        T=np.cross(g,d); d=d+T*sw[:,None]*np.where(front>.05,1,.8)[:,None]
        d=d-g*(d*g).sum(1)[:,None]; d=nrm(d); D=d if D is None else nrm(D*.6+d*.4); p=project(f_scalp,p+D*.8,2); path.append(p)
    path=np.stack(path,1); g=nrm(grad(f_scalp,path[:,-1])); nor=np.stack(nor+[g],1); L=[]
    for i in range(M):
        q=path[i]; az=math.degrees(math.atan2(abs(q[0,0]),-(q[0,1]-1)))
        z=q[:,2]; hl=hairline(q)-np.interp(np.degrees(np.arctan2(np.abs(q[:,0]),-(q[:,1]-1))),[0,50,80,110,180],[2.3,2.2,1.6,1.6,1.8])*(.75+.35*cl[i]+rng.uniform(-.35,.35))
        e=np.nonzero(z<hl)[0]; e=int(e[0]) if len(e) else 30
        e=max(4,min(e,int(rng.uniform(13,30)))); s0=np.linspace(0,e,13); ii=np.arange(31)
        q=np.stack([np.interp(s0,ii,q[:,c]) for c in range(3)],1); g=np.stack([np.interp(s0,ii,nor[i][:,c]) for c in range(3)],1)
        t=np.linspace(0,1,13); lay=rng.uniform(.0,1.0)
        off=.25+(.55+.85*lay)*np.sin(np.pi*np.minimum(1,t*.72+.06))-.35*t**4+.18*np.sin(t*7+cl[i]*9)
        q=q+g*off[:,None]; w=rng.uniform(.30,.60)*np.clip((.55+.6*t)*(1-t**4),.03,None)*1.3; h=rng.uniform(.24,.38)*np.clip((.7+.3*t)*(1-t**5),.03,None)
        L.append(tube(q,w,h,g,5))
    return L
L=hair_locks(1050 if not FAST else 420)
P,F,U=join(L); U[:,0]+=np.repeat(rng.uniform(0,40,len(L)).round(),[len(l[0]) for l in L]); add('hair',P,F,uv=U)
log('hair',len(P))

for k in('head','eyeL','eyeR','lashes','brows','haircap','hair'): PARTS[k]['P']=PARTS[k]['P']-V(0,0,1.9)
for k in EYES: EYES[k]=EYES[k]-V(0,0,1.9)

# ───────── Тело-болванка и руки ─────────
SH,EL,WR=V(10.8,.6,78.6),V(17.0,1.6,66.2),V(22.0,-2.5,51.8)
def f_body(p):
    q=both(p)
    d=ell(q,(0,.4,72),(11.0,7.4,15)); d=smin(d,ell(q,(0,.6,53),(11.0,8.0,8.5)),4)
    d=smin(d,cone(q,(0,1,82),(8.6,.8,79.2),3.6,3.0),3)
    d=smin(d,chain(q,[SH,EL,WR],[3.4,2.7,2.0],1),2)
    d=smin(d,cone(q,(0,2,80),(0,1.6,92),3.8,3.7),2)
    return d
# кисть: ладонь, четыре пальца и большой, расслабленно согнуты
fa=nrm((WR-EL)[None])[0]          # вдоль предплечья
fwd=nrm((V(0,-1,0)-fa*(V(0,-1,0)@fa))[None])[0]; inn=np.cross(fa,fwd)  # вперёд и к телу/от тела
if inn[0]>0: inn=-inn
def H(a,b,c): return WR+fa*a+fwd*b+inn*c
def f_hand(p):
    d=cone(p,WR-fa*4,H(.6,0,0),2.05,1.75)
    R=np.stack([fa,fwd,inn],1)
    d=smin(d,ell(p,H(3.2,.1,.15),(2.9,2.35,1.25),R),1.0)
    for i,(b,L_,r) in enumerate([(1.72,3.9,.66),(.62,4.35,.68),(-.48,4.1,.66),(-1.5,3.3,.60)]):
        k0=H(5.0-(.35 if i in(0,3) else 0),b,.1); s=.45+.10*i
        k1=k0+(fa*.93+inn*.30*s+fwd*.03*(1.5-i))*L_*.42; k2=k1+(fa*.85+inn*.62*s)*L_*.32; k3=k2+(fa*.70+inn*.85*s)*L_*.24
        d=smin(d,chain(p,[k0,k1,k2,k3],[r*1.05,r,r*.94,r*.84],.25),.42)
    t0=H(1.6,1.5,.4); t1=H(3.2,2.75,1.0); t2=H(4.7,3.05,1.6); t3=H(5.8,2.95,2.0)
    d=smin(d,chain(p,[t0,t1,t2,t3],[1.05,.86,.76,.66],.3),.7)
    return d
lo=WR-9.5; hi=WR+9.5; lo[2]=WR[2]-12
P,F=mesh(f_hand,lo,hi,.2 if not FAST else .3,2)
w=sm(((P-WR)@fa),6.2,8.5)*.35; wk=.18*np.exp(-(((P-WR)@fa-5)/.7)**2)*(((P-WR)@inn)<0)
col=tint(np.tile(skin,(len(P),1)),blush,w+wk)
add('handL',P,F,col=col); add('handR',P*V(-1,1,1),[f[::-1] for f in F],col=col)
log('hand',len(P))

# ───────── Штаны, ботинки ─────────
HP,KN,AN=V(5.4,.8,52),V(6.7,-.2,30),V(7.2,1.0,10)
def f_legs(p):
    q=both(p); return smin(ell(q,(0,.7,55),(10.2,7.4,8)),chain(q,[HP,KN,AN],[5.4,3.9,2.9],.8),3)
def f_pants(p):
    q=both(p); d=smin(ell(q,(0,.7,54),(11.0,8.2,9)),chain(q,[HP,KN,V(7.2,.9,4)],[6.3,5.1,4.5],.8),2.2)
    return smax(d,-(rbox(q,(0,0,38),(.02,12,6),.01)),1.2)
RF=rotz(.16)
def loc(p): return (both(p)-V(7.2,1.0,0))@RF
def f_upper(p):
    q=loc(p)
    d=ell(q,(0,-7.6,3.0),(3.7,5.3,3.2)); d=smin(d,ell(q,(0,1.0,4.0),(3.35,4.0,4.0)),2.4)
    d=smin(d,cone(q,(0,-3.5,4.6),(0,.3,6.6),2.6,3.0),2.0); d=smin(d,cone(q,(0,.4,5),(0,.6,10.4),3.25,3.3),1.6)
    return smax(d,1.5-q[...,2],.4)
def f_sole(p):
    q=loc(p); x,y,z=q[...,0],q[...,1],q[...,2]
    t=np.clip((1.2-y)/9.6,0,1); f2=np.hypot(x-.25*np.sin(t*3.1),y-(1.2-9.6*t))-(3.55+.75*t-.35*np.sin(t*3.14))
    return smax(smax(f2,z-2.3-.4*sm(-y,8,13),.5),.05-z,.5)
P,F=mesh(f_upper,(.0,-14,.5),(14,8,11.5),.34,2); add('bootL',P,F); add('bootR',P*V(-1,1,1),F[:,::-1])
P,F=mesh(f_sole,(.0,-16,-.6),(14.5,8.5,4),.3,2); add('soleL',P,F); add('soleR',P*V(-1,1,1),F[:,::-1])
# шнурки
L=[]
for i in range(4):
    yy=-5.2+i*1.45; pts=[]
    for X in np.linspace(-1.75,1.75,9):
        c=V(X,yy+.35*math.sin(X*1.2)*(-1)**i,16.); 
        w=(c@RF.T)+V(7.2,1,0)
        for _ in range(60):
            dd=float(f_upper(w[None])[0]); w=w-V(0,0,dd*.6)
        pts.append(w+V(0,-.06,.1))
    L.append(tube(pts,[.26]*9,[.17]*9,np.tile(V(0,-.4,1),(9,1)),6))
P,F,U=join(L); add('laceL',P,F); add('laceR',P*V(-1,1,1),[f[::-1] for f in F])
log('boots')

# ───────── Трикотаж ─────────
Z0=45.6; HEM=50.2      # нижний край резинки и граница резинка/полотно
def prof(z):  # полуоси тела свитера по высоте
    a=np.interp(z,[44,50,56,66,76,80,83,85.5,87.5,89],[12.3,12.5,13.4,13.7,13.3,12.0,9.2,6.3,4.9,4.6])
    b=np.interp(z,[44,50,56,66,76,80,83,85.5,87.5,89],[ 8.8, 9.0, 9.7, 9.9, 9.4, 8.3, 6.8,5.6,4.9,4.6]); return a,b
def f_torso(p,o=0):
    a,b=prof(p[...,2]); a=a+o;b=b+o; x,y=p[...,0],p[...,1]-.5
    k=np.sqrt((x/a)**2+(y/b)**2); d=(k-1)*np.minimum(a,b)*1.05
    return smax(smax(d,p[...,2]-89.5,1),44-p[...,2],1)
S0=V(9.2,.6,77.6); CUFF=EL+(WR-EL)*.86; WE=WR+fa*1.2
def f_sleeve(p,o=0): return chain(both(p),[S0,EL,WR+fa*3],[4.7+o,4.2+o,2.55+o],.8)
def f_pull(p,o=0): return smin(f_torso(p,o),f_sleeve(p,o),1.8)
# плоскость втачного рукава
A1,A2=V(13.7,0,70.0),V(11.0,0,86); an=nrm(np.cross(A2-A1,V(0,1,0))[None])[0]
if an[0]<0: an=-an
# u — длина дуги опорного сечения
th=np.linspace(0,math.pi,2001); aa,bb=prof(np.array(64.)); xx=aa*np.sin(th); yy=-bb*np.cos(th)
arc=np.concatenate([[0],np.cumsum(np.hypot(np.diff(xx),np.diff(yy)))]); log('front half (cm)',arc[-1]/2)
def uv_body(P):
    a,b=prof(P[:,2]); t=np.arctan2(np.abs(P[:,0])/a,-(P[:,1]-.5)/b)
    return np.stack([np.sign(P[:,0])*np.interp(t,th,arc),P[:,2]-Z0],1)
def arm_param(P): # P на стороне +x
    ab,bc=EL-S0,CUFF-EL; la,lb=np.linalg.norm(ab),np.linalg.norm(bc)
    ta=np.clip((P-S0)@ab/la**2,-.6,1); tb=np.clip((P-EL)@bc/lb**2,0,1.4)
    da=ln(P-S0-ta[:,None]*ab); db=ln(P-EL-tb[:,None]*bc); m=(db<da)
    ax=np.where(m[:,None],bc/lb,ab/la); ce=np.where(m[:,None],EL+tb[:,None]*bc,S0+ta[:,None]*ab)
    s=np.where(m,la+tb*lb,ta*la); r=P-ce; f=V(0,-1,0)-ax*(ax@V(0,-1,0))[:,None]; f=nrm(f); g=np.cross(ax,f)
    # 0 — наружная сторона, шов — внутри
    ang=np.arctan2((r*f).sum(1),(r*-g).sum(1)); return ang,la+lb-s
SL=arm_param(CUFF[None])
def cut(P,F,planes):
    """Срезать сетку плоскостями: оставить n·(p-o)<=0."""
    bm=bmesh.new(); vs=[bm.verts.new(p) for p in P]; bm.verts.ensure_lookup_table()
    for f in F: bm.faces.new([vs[i] for i in f])
    for pl in planes:
        o,n=pl[:2]
        if len(pl)==2: bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=Vector(o),plane_no=Vector(n),clear_outer=True); continue
        # третий элемент — условие: режем только эту часть (манжету, но не подол)
        fs=[f for f in bm.faces if pl[2](np.array(f.calc_center_median()[:]))]; g=set(fs)|{v for f in fs for v in f.verts}|{e for f in fs for e in f.edges}
        bmesh.ops.bisect_plane(bm,geom=list(g),plane_co=Vector(o),plane_no=Vector(n))
        o_,n_=np.array(o,float),np.array(n,float)
        kill=[f for f in bm.faces if pl[2](np.array(f.calc_center_median()[:])) and (np.array(f.calc_center_median()[:])-o_)@n_>0]
        bmesh.ops.delete(bm,geom=kill,context='FACES')
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.09)
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
    # выровнять рваные края
    bm.verts.index_update(); P=np.array([v.co[:] for v in bm.verts]); F=[[v.index for v in f.verts] for f in bm.faces]
    B=np.array([v.is_boundary for v in bm.verts]); bm.free(); return P,F,B
NK_O,NK_N=V(0,0,86.0),nrm(V(0,-.30,1)[None])[0]   # вырез: спереди ниже
def mkobj(name,P,F):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in P*S],[],[tuple(f) for f in F]); me.update()
    ob=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(ob); return ob
def simulate(P,F,pin,grow,frames,coll,dist=.018,grav=-5,stiff=9,bend=.9):
    ob=mkobj('cloth',P,F); g=ob.vertex_groups.new(name='pin'); s=ob.vertex_groups.new(name='shr')
    for i in range(len(P)):
        if pin[i]>0: g.add([i],float(pin[i]),'REPLACE')
        s.add([i],float(grow[i]),'REPLACE')
    m=ob.modifiers.new('c','CLOTH'); c=m.settings; c.quality=9; c.mass=.25; c.air_damping=2
    c.tension_stiffness=c.compression_stiffness=stiff; c.shear_stiffness=stiff*.5; c.bending_stiffness=bend; c.bending_damping=1
    c.vertex_group_mass='pin'; c.pin_stiffness=60; c.vertex_group_shrink='shr'; c.shrink_min=0; c.shrink_max=-GROW
    c.effector_weights.gravity=1; bpy.context.scene.gravity=(0,0,grav)
    k=m.collision_settings; k.distance_min=dist; k.use_self_collision=True; k.self_distance_min=dist*.8; k.collision_quality=4
    m.point_cache.frame_start=1; m.point_cache.frame_end=frames
    bpy.context.scene.frame_end=frames
    for f in range(1,frames+1): bpy.context.scene.frame_set(f)
    e=ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); Q=np.array([v.co[:] for v in e.data.vertices])/S
    log('sim',len(P),'max move',round(float(ln(Q-P).max()),2),'mean',round(float(ln(Q-P).mean()),2))
    bpy.data.objects.remove(ob); return Q
def collider(P,F):
    ob=mkobj('coll',P,F); m=ob.modifiers.new('k','COLLISION'); ob.collision.thickness_outer=.012; ob.collision.cloth_friction=12; return ob
GROW=.075
h=.62 if not FAST else 1.0
def rim(P,F,uv,th=.45,depth=1.6):
    """Подогнуть открытые края внутрь — видна толщина полотна."""
    bm=bmesh.new(); vs=[bm.verts.new(p) for p in P]; bm.verts.ensure_lookup_table()
    for f in F: bm.faces.new([vs[i] for i in f])
    bm.normal_update(); bm.verts.index_update(); P=list(P); uv=list(uv); F=[tuple(f) for f in F]; m1={};m2={}
    for v in bm.verts:
        if v.is_boundary:
            n=np.array(v.normal[:]); inward=np.zeros(3)
            for f in v.link_faces: inward+=np.array(f.calc_center_median()[:])-np.array(v.co[:])
            inward=nrm((inward-n*(inward@n))[None])[0]; p=np.array(v.co[:])
            m1[v.index]=len(P); P.append(p-n*th); uv.append(uv[v.index]); m2[v.index]=len(P); P.append(p-n*th*1.2+inward*depth); uv.append(uv[v.index])
    for e in bm.edges:
        if e.is_boundary:
            l=e.link_loops[0]; a,b=l.vert.index,l.link_loop_next.vert.index
            F+=[(b,a,m1[a],m1[b]),(m1[b],m1[a],m2[a],m2[b])]
    bm.free(); return np.array(P),F,np.array(uv)
def band(c,ax,fr,ra,rb,prof_,us,seg=96,v0=0,name=None,twist=None):
    """Резинка: профиль [(вдоль оси, добавка к радиусу)], петли 1×1 рельефом."""
    ax=nrm(np.array(ax,float)[None])[0]; fr=np.array(fr,float); fr=nrm((fr-ax*(fr@ax))[None])[0]; sd=np.cross(ax,fr)
    P=[];UV=[];F=[]; n=len(prof_); ss=0; ev=[tuple(c_(math.pi) if callable(c_) else c_ for c_ in q_) for q_ in prof_]
    for i,(h_,r_) in enumerate(prof_):
        if i: ss+=math.hypot(ev[i][0]-ev[i-1][0],ev[i][1]-ev[i-1][1])
        for j in range(seg+1):
            t=2*math.pi*j/seg-math.pi
            hh=h_(t) if callable(h_) else h_; rr=r_(t) if callable(r_) else r_
            P.append(np.array(c)+ax*hh+fr*math.cos(t)*(rb+rr)+sd*math.sin(t)*(ra+rr)); UV.append((t/(2*math.pi)*us,v0+ss))
    for i in range(n-1):
        for j in range(seg): a=i*(seg+1)+j; F.append((a,a+1,a+seg+2,a+seg+1))
    return np.array(P),F,np.array(UV)

def orient_out(P,F,c):
    f=np.array([g[:4] for g in F if len(g)>=4]); a=P[f]; n=np.cross(a[:,1]-a[:,0],a[:,3]-a[:,0]); return (n*(a.mean(1)-c)).sum()>0
# коллайдер
P,F=mesh(f_body,(-29,-12,42),(29,12,90),.9,1); C1=collider(P,F)
P,F=mesh(f_pull,(-32,-14,45),(32,14,90),h,2)
cuffP=lambda s:(CUFF*V(s,1,1),fa*V(s,1,1),lambda c:(c*V(s,1,1)-A1)@an>0)
P,F,Bd=cut(P,F,[((0,0,HEM),(0,0,-1)),(NK_O,NK_N),cuffP(1),cuffP(-1)])
q=both(P); side=((q-A1)@an); up=(P-NK_O)@NK_N; dcuff=(q-CUFF)@fa
isarm=side>0
pin=np.zeros(len(P)); pin[Bd]=1; near=np.maximum.reduce([1-sm(P[:,2],HEM,HEM+.9),sm(up,-1.4,0)*(ln(P[:,:2])<11),sm(dcuff,-1.2,0)*isarm]); pin=np.maximum(pin,near*.8)
grow=np.where(isarm,.55+.45*sm(q[:,2]*-1,-74,-58),.20+.30*sm(-P[:,2],-60,-51)); 
for _ in range(3): grow=np.clip(grow+.5*lap(grow[:,None],np.array([f if len(f)==4 else (f+[f[-1]]*4)[:4] for f in F]))[:,0],0,1)
Q=simulate(P,F,pin,grow,45 if not FAST else 15,C1)
def attach(P,Q,d,r):
    """Край остаётся там, где пришит к резинке; дальше полотно плавно уходит в складки."""
    w=sm(d,0,r)[:,None]; return P*(1-w)+Q*w
def hold(P,Q,o,n,m,k=.45,s=.35):
    """Не даём полотну провиснуть ниже резинки: n смотрит от неё в сторону полотна."""
    dr=(P-o)@n; dq=(Q-o)@n; lift=np.maximum(k*np.minimum(dr,6)-s-dq,0)*m; return Q+lift[:,None]*n
Q=hold(P,Q,V(0,0,HEM),V(0,0,1),~isarm)
for s_ in(1,-1): Q=hold(P,Q,CUFF*V(s_,1,1),-fa*V(s_,1,1),isarm&(P[:,0]*s_>0))
Q=attach(P,Q,P[:,2]-HEM,3.0); Q=attach(P,Q,np.where(isarm,-dcuff,99),2.4); Q=attach(P,Q,np.where(ln(P[:,:2])<11,-up,99),2.2)
PULL=(P,F,Q)
def split(P0,F,Q,prefix):
    """Разрезать готовое полотно по плоскостям рукавов в исходной форме; UV — тоже из исходной."""
    out={}
    bm=bmesh.new(); lay=bm.verts.layers.float_vector.new('q'); vs=[]
    for p,q_ in zip(P0,Q): v=bm.verts.new(p); v[lay]=q_; vs.append(v)
    for f in F: bm.faces.new([vs[i] for i in f])
    for s in(1,-1):
        bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=Vector(A1*V(s,1,1)),plane_no=Vector(an*V(s,1,1)))
    bm.verts.index_update(); P=np.array([v.co[:] for v in bm.verts]); R=np.array([v[lay][:] for v in bm.verts]); FF=[[v.index for v in f.verts] for f in bm.faces]; bm.free()
    NN=np.zeros_like(R)
    for f in FF:
        n_=np.cross(R[f[1]]-R[f[0]],R[f[2]]-R[f[0]]); n_=n_+(np.cross(R[f[2]]-R[f[0]],R[f[3]]-R[f[0]]) if len(f)>3 else 0)
        for i in f: NN[i]+=n_
    NN=nrm(NN)
    cen=np.array([P[f].mean(0) for f in FF]); lab=np.where((cen*V(1,1,1)-A1)@an>0,1,np.where((cen*V(-1,1,1)-A1)@an>0,2,0))
    for k,nm in((0,'body'),(1,'sleeveL'),(2,'sleeveR')):
        G=[f for f,l in zip(FF,lab) if l==k]; us=np.unique(np.concatenate(G)); mp=-np.ones(len(P),int); mp[us]=np.arange(len(us))
        p0=P[us]; G=[[int(mp[i]) for i in f] for f in G]
        if k==0: uv=uv_body(p0)
        else: a,v=arm_param(p0*V(1 if k==1 else -1,1,1)); uv=np.stack([a*4.2,v],1)
        out[nm]=(R[us],G,uv,NN[us])
    return out
def seamfix(P,F,uv,period):
    """Развести вершины на шве, где u перескакивает."""
    P=list(P);uv=[tuple(u) for u in uv];F=[list(f) for f in F]; d={}
    for f in F:
        u=[uv[i][0] for i in f]
        if max(u)-min(u)>period/2:
            for k,i in enumerate(f):
                if uv[i][0]<0:
                    if i not in d: d[i]=len(P); P.append(P[i]); uv.append((uv[i][0]+period,uv[i][1]))
                    f[k]=d[i]
    return np.array(P),F,np.array(uv)
FULL=2*arc[-1]
parts=split(PULL[0],PULL[1],PULL[2],'pull')
for nm,(p,f,uv,nn_) in parts.items():
    n0=len(p); src={}
    p2,f,uv=seamfix(p,f,uv,FULL if nm=='body' else 2*math.pi*4.2)
    # продублированным вершинам шва — те же нормали
    from mathutils.kdtree import KDTree
    kd=KDTree(n0); [kd.insert(Vector(a),i) for i,a in enumerate(p)]; kd.balance(); ix=[kd.find(Vector(a))[1] for a in p2]
    add('pull_'+nm,p2,f,uv=uv); PARTS['pull_'+nm]['N']=nn_[ix]
# резинки
hemprof=[(-4.6,-.75),(-4.62,-.35),(-4.5,-.05),(-4.1,.08),(-3,.12),(-1.6,.05),(-.5,-.1),(.6,-.25),(2.0,-.5)]
P,F,U=band((0,.5,HEM),(0,0,1),(0,-1,0),12.42,8.92,hemprof,FULL,192); add('pull_hem',P,F,uv=U)
rc=2.85
cp=[(4.4,-1.2),(4.5,-.95),(4.4,-.65),(4.0,-.5),(2.6,-.3),(1.2,0),(0,.1),(-1.4,0)]
P,F,U=band(CUFF,fa,V(0,-1,0),rc,rc,cp[::-1],2*math.pi*3.6,72); add('pull_cuffL',P,F,uv=U); add('pull_cuffR',P*V(-1,1,1),[f[::-1] for f in F],uv=U)
# вороты
NC=NK_O+V(0,.55,0); ra,rb=0,0
bpts=PULL[2][(np.abs((PULL[0]-NK_O)@NK_N)<.02)]; e1=V(1,0,0); e2=np.cross(NK_N,e1); r1=np.abs((bpts-NC)@e1).max(); r2=np.abs((bpts-NC)@e2).max(); NC=NC+e2*(((bpts-NC)@e2).max()+((bpts-NC)@e2).min())/2; r2=(((bpts-NC)@e2).max()-((bpts-NC)@e2).min())/2; log('neck',r1,r2)
cl=[(-.55,.05),(-.1,.28),(.7,.2),(1.5,-.12),(2.05,-.5),(2.25,-.85),(2.1,-1.2),(1.5,-1.3),(.2,-1.1),(-.8,-.9)]
P,F,U=band(NC,NK_N,V(0,-1,0),r1,r2,cl,40,144); add('collar_classic',P,F,uv=U)
# высокий ворот: тянется к шее и отворачивается
up_=nrm(V(0,-.10,1)[None])[0]
tn=[(-.6,.05),(0,.15),(.8,-.25),(1.5,-.55),(1.3,-.05),(1.15,.35),(1.35,.7),(2.1,.72),(3.3,.42),(4.3,.12),(4.95,-.35),(5.15,-.85),(4.95,-1.3),(4.0,-1.5),(2.5,-1.4)]
# сзади шея полнее: трубка там чуть шире, иначе просвечивает кожа
wd=lambda r_,k:(lambda t:r_+k*float(sm(-math.cos(t),-.1,.9)))
tn=[(h_,wd(r_,(.05,.15,.4,.6,.6,.45,.35,.35,.35,.3,.3,.3,.3,.3,.3)[i])) for i,(h_,r_) in enumerate(tn)]
P,F,U=band(NC,NK_N,V(0,-1,0),r1,r2,tn,42,144)
# низ ворота точно по вырезу, выше — плавно выпрямляется к шее
tl=.5*(math.atan2(-NK_N[1],NK_N[2])-math.atan2(-up_[1],up_[2])); w=sm((P-NC)@NK_N,-.1,1.6)*tl; d=P-NC
P=NC+np.stack([d[:,0],d[:,1]*np.cos(w)+d[:,2]*np.sin(w),-d[:,1]*np.sin(w)+d[:,2]*np.cos(w)],1)
P=P+nrm(P-NC-0)*(.22*noise(P,3,2,.09)*sm((P-NC)@up_,.8,2))[:,None]; add('collar_neck',P,F,uv=U)
# капюшон лежит на спине
def bk(t): return sm(-math.cos(t),-.75,.95)       # 0 спереди, 1 сзади
def H_(a,b): return lambda t:a+(b-a)*bk(t)
hd=[(H_(-.7,-1.2),H_(.1,.1)),(H_(.0,-.3),H_(.55,1.2)),(H_(.2,-2.2),H_(1.05,2.5)),(H_(.7,-5.2),H_(1.45,3.3)),(H_(1.3,-7.6),H_(1.6,3.9)),(H_(1.9,-8.4),H_(1.55,5.2)),(H_(2.4,-6.6),H_(1.25,6.5)),(H_(2.75,-3.8),H_(.8,6.5)),(H_(2.9,-1.0),H_(.3,5.4)),(H_(2.85,1.1),H_(-.1,3.6)),(H_(2.6,1.7),H_(-.5,1.9)),(H_(2.0,1.8),H_(-.75,.9)),(H_(1.0,.4),H_(-.8,.2)),(H_(-.2,-1.2),H_(-.7,.0))]
def dens(pr,m):
    out=[]
    for i in range(len(pr)-1):
        for k in range(m):
            f=k/m
            p0,p1,p2,p3=pr[max(i-1,0)],pr[i],pr[i+1],pr[min(i+2,len(pr)-1)]
            def mk(c,p0=p0,p1=p1,p2=p2,p3=p3,f=f):
                def g(t):
                    a,b,d,e=[(p[c](t) if callable(p[c]) else p[c]) for p in(p0,p1,p2,p3)]
                    return .5*(2*b+(d-a)*f+(2*a-5*b+4*d-e)*f*f+(3*b-a-3*d+e)*f**3)
                return g
            out.append((mk(0),mk(1)))
    return out+[pr[-1]]
P,F,U=band(NC,NK_N,V(0,-1,0),r1,r2,dens(hd,4),46,144)
bw=sm(P[:,1],-1,7); P=P+nrm(P-(NC+V(0,4,-2)))*(.55*noise(P,11,3,.075)*bw)[:,None]
P[:,0]*=1+.10*bw; add('collar_hood',P,F,uv=U)
# шнурки капюшона
L=[]
for s in(1,-1):
    pts=[];nn=[]
    for t in np.linspace(0,1,16):
        X=1.7+.45*math.sin(t*4+s)+.3*t; Z=86.0-8.5*t-1
        p=V(s*X,-15,Z)
        pts.append(p)
        nn.append(V(0,-1,0))
    L.append((pts,nn))
bvh=BVHTree.FromPolygons([tuple(p) for p in np.concatenate([PARTS['pull_body']['P'],PARTS['collar_hood']['P']])],PARTS['pull_body']['F']+[tuple(i+len(PARTS['pull_body']['P']) for i in f) for f in PARTS['collar_hood']['F']])
L2=[]
for pts,nn in L:
    o=[]
    for p in pts:
        hit=bvh.ray_cast(Vector(p),Vector((0,1,0)))[0]; o.append(V(p[0],(hit.y if hit else -8)-.28,p[2]))
    o=np.array(o)
    for _ in range(3): o[1:-1,1]=np.minimum(o[1:-1,1],(o[:-2,1]+o[2:,1])/2)
    L2.append(tube(o,[.27]*14+[.36,.33],[.27]*14+[.36,.33],np.array(nn),8))
P,F,U=join(L2); add('hood_cord',P,F,uv=U)
log('pullover')

# жилет: то же полотно, пройма вместо рукава
GROW=.05
f_vest=lambda p:smin(f_torso(p,-.1),cone(both(p),(6.5,.5,75.8),(17,.5,73.2),5.0,5.2),1.6)
P,F=mesh(f_vest,(-20,-14,45),(20,14,90),h,2)
vo=-1.2
P,F,Bd=cut(P,F,[((0,0,HEM),(0,0,-1)),(NK_O,NK_N),((A1+an*vo),an),((A1+an*vo)*V(-1,1,1),an*V(-1,1,1))])
pin=np.zeros(len(P)); pin[Bd]=1; up=(P-NK_O)@NK_N; pin=np.maximum(pin,np.maximum(1-sm(P[:,2],HEM,HEM+.9),sm(up,-1.4,0)*(ln(P[:,:2])<11))*.8)
grow=.3+.5*sm(-P[:,2],-60,-51)
Q=simulate(P,F,pin,grow,35 if not FAST else 12,C1)
Q=attach(P,Q,P[:,2]-HEM,3.0); Q=attach(P,Q,np.where(ln(P[:,:2])<11,-up,99),2.2); Q=attach(P,Q,np.abs((both(P)-A1-an*vo)@an),2.5)
uv=uv_body(P); 
# пройма: полоса резинки вдоль края
L=[]
q=both(P)
for s in(1,-1):
    e=Bd&(P[:,0]*s>9)&(P[:,2]<86)&(P[:,2]>60)&(np.abs((q-A1-an*vo)@an)<.05); b=Q[e]; c=b.mean(0); ax=an*V(s,1,1)
    e2=np.array([0,1.,0]); e3=np.cross(ax,e2); a=np.arctan2((b-c)@e2,(b-c)@e3); o=np.argsort(a); b=b[o]
    tt=np.linspace(0,1,97)[:-1]; ln_=np.concatenate([[0],np.cumsum(ln(np.diff(np.vstack([b,b[:1]]),axis=0)))]); bb_=np.vstack([b,b[:1]])
    ring=np.stack([np.interp(tt*ln_[-1],ln_,bb_[:,k]) for k in range(3)],1)
    for _ in range(4): ring=ring+.5*((np.roll(ring,1,0)+np.roll(ring,-1,0))/2-ring)
    ring=np.vstack([ring,ring[:1]]); rad=nrm(ring-c-((ring-c)@ax)[:,None]*ax); pr=[(-.9,-.15),(-.5,.18),(.1,.2),(.7,-.1),(1.1,-.5),(1.1,-.85),(.8,-1.05),(.0,-.9),(-1.,-.7)]
    P_=[];U_=[];ss=0
    for i,(h_,r_) in enumerate(pr):
        if i: ss+=math.hypot(pr[i][0]-pr[i-1][0],pr[i][1]-pr[i-1][1])
        P_.append(ring+ax*h_+rad*r_); U_.append(np.stack([np.linspace(0,ln_[-1],97),np.full(97,ss)],1))
    F_=[(i*97+j,i*97+j+1,(i+1)*97+j+1,(i+1)*97+j) for i in range(len(pr)-1) for j in range(96)]
    P_=np.concatenate(P_)
    if not orient_out(P_[:97*4],F_[:96*3],c): F_=[f[::-1] for f in F_]
    L.append((P_,F_,np.concatenate(U_)))
P3,F3,U3=join(L); add('vest_arms',P3,F3,uv=U3)
p,f,uv=rim(Q,F,uv,.35,.6); p,f,uv=seamfix(p,f,uv,FULL); add('vest_body',p,f,uv=uv)
# рубашка под жилетом
GROW=.07
def f_shirt(p):
    q=both(p); return smin(sphere(q,(10.9,.6,77.3),4.35),chain(q,[S0,EL,WR+fa*3],[4.1,3.5,2.8],.8),1.5)
P,F=mesh(f_shirt,(3,-13,44),(31,13,90),h,2)
sc=(CUFF+fa*3.0)
P,F,Bd=cut(P,F,[(A1-an*3.2,-an),(sc,fa)])
pin=Bd.astype(float); q=both(P); isarm=((q-A1)@an)>1; pin=np.where(isarm,pin,1.); grow=np.where(isarm,1,.0)
Q=simulate(P,F,pin,grow,40 if not FAST else 12,C1,bend=.4); Q=attach(P,Q,-((q-sc)@fa),2)
p,f,uv=rim(Q,F,np.stack([P[:,0],P[:,2]],1),.12,.6); n0=len(p)
add('shirt',np.vstack([p,p*V(-1,1,1)]),list(f)+[tuple(i+n0 for i in g[::-1]) for g in f],uv=np.vstack([uv,uv]))
P,F,U=band(sc-fa*.3,fa,V(0,-1,0),3.0,3.0,[(-.2,.25),(.1,.35),(1.6,.3),(2.7,.2),(2.8,.05),(2.6,-.1),(1,-.1)],20,48)
P2=P*V(-1,1,1); add('shirt_cuffs',np.vstack([P,P2]),F+[tuple(i+len(P) for i in f[::-1]) for f in F],uv=np.vstack([U,U]))
bpy.data.objects.remove(C1)
# штаны
GROW=.085
P,F=mesh(f_legs,(-16,-12,0),(16,12,62),.9,1); C2=collider(P,F)
P,F=mesh(f_pants,(-17,-13,2),(17,13,64),.85 if not FAST else 1.2,2)
P,F,Bd=cut(P,F,[((0,0,49.5),(0,0,1)),((0,0,7.6),(0,0,-1))])
pin=Bd.astype(float); pin=np.maximum(pin,sm(P[:,2],45,48.5)); pin=np.maximum(pin,(1-sm(P[:,2],7.6,9))*.7); grow=.30+.70*(1-sm(P[:,2],10,24))
Q=simulate(P,F,pin,grow,45 if not FAST else 15,C2,bend=2.5)
p,f,uv=rim(Q,F,np.stack([np.arctan2(np.abs(P[:,0])-6.8,-P[:,1])*5.4+np.sign(P[:,0])*40,P[:,2]],1),.3,1.5); p,f,uv=seamfix(p,f,uv,1e9); add('pants',p,f,uv=uv)
c=Q[Bd&(P[:,2]<10)&(P[:,0]>0)].mean(0)
P,F,U=band(V(c[0],c[1],7.6),(0,0,1),(0,-1,0),4.65,4.65,[(-.5,-.3),(-.55,.1),(-.3,.35),(.6,.5),(1.8,.5),(2.3,.35),(2.4,.05),(2.2,-.2)],34,72)
P2=P*V(-1,1,1); add('pants_cuffs',np.vstack([P,P2]),F+[tuple(i+len(P) for i in f[::-1]) for f in F],uv=np.vstack([U,U]))
bpy.data.objects.remove(C2); log('pants')

# ───────── Затенение по вершинам (AO) ─────────
def ao(names,scene,n=40 if not FAST else 12,R=14):
    Ps=[];Fs=[];o=0
    for k in scene: Ps.append(PARTS[k]['P']);Fs+=[tuple(i+o for i in f) for f in PARTS[k]['F']];o+=len(PARTS[k]['P'])
    A=np.concatenate(Ps); t=BVHTree.FromPolygons([tuple(p) for p in A],Fs)
    r=np.random.default_rng(1); g=np.arange(n)+.5; ph=np.arccos(1-2*g/n); a=g*2.39996*2; D=np.stack([np.cos(a)*np.sin(ph),np.sin(a)*np.sin(ph),np.cos(ph)],1)
    for k in names:
        q=PARTS[k]; P=q['P']; N=np.zeros_like(P)
        for f in q['F']:
            n_=np.cross(P[f[1]]-P[f[0]],P[f[2]]-P[f[0]]); 
            for i in f: N[i]+=n_
        N=nrm(N); out=np.ones(len(P))
        for i in range(len(P)):
            d=D@N[i]; oc=0;w=0; org=Vector(P[i]+N[i]*.12)
            for j in np.nonzero(d>.08)[0]:
                w+=d[j]; h_=t.ray_cast(org,Vector(D[j]),R)
                if h_[0] is not None: oc+=d[j]*(1-h_[3]/R)
            out[i]=1-oc/max(w,1e-6)
        q['aov']=out
base=['head','haircap','hair','handL','handR','bootL','bootR','soleL','soleR','pants','pants_cuffs']
pull=['pull_body','pull_sleeveL','pull_sleeveR','pull_hem','pull_cuffL','pull_cuffR']
ao(base+pull+['collar_classic','laceL','laceR'],base+pull+['collar_classic'])
ao(['collar_neck'],base+pull+['collar_neck']); ao(['collar_hood','hood_cord'],base+pull+['collar_hood'])
v=['vest_body','vest_arms','shirt','shirt_cuffs']; ao(v,base+v+['pull_hem','collar_classic'])
log('ao')

# ───────── Экспорт ─────────
bpy.context.scene.frame_set(1); objs=[]
mat=bpy.data.materials.new('m')
for k,q in PARTS.items():
    c=EYES.get(k,V(0,0,0)); me=bpy.data.meshes.new(k); me.from_pydata([tuple(p) for p in (q['P']-c)*.01],[],q['F']); me.validate(); me.update()
    if q['uv'] is not None:
        l=me.uv_layers.new(name='UVMap'); vi=np.zeros(len(me.loops),int); me.loops.foreach_get('vertex_index',vi); u=np.asarray(q['uv'],float)[vi].copy(); u[:,1]=1-u[:,1]  # экспортёр глTF переворачивает v
        l.data.foreach_set('uv',u.astype(np.float32).ravel())
    a=q.get('aov',np.ones(len(q['P']))); cc=q['col'] if q['col'] is not None else np.ones((len(q['P']),3))
    at=me.color_attributes.new('Col','FLOAT_COLOR','POINT'); at.data.foreach_set('color',np.concatenate([cc,a[:,None]],1).astype(np.float32).ravel()); me.color_attributes.active_color=at
    me.materials.append(mat)
    me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool))
    if 'N' in q: me.normals_split_custom_set_from_vertices([tuple(n) for n in q['N']])
    ob=bpy.data.objects.new(k,me); ob.location=tuple(c*.01); bpy.context.scene.collection.objects.link(ob)
tot=sum(len(q['P']) for q in PARTS.values()); log('verts',tot,{k:len(q['P']) for k,q in PARTS.items()})
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_apply=False,export_animations=False,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_materials='PLACEHOLDER')
log('done',os.path.getsize(OUT)/1e6)
