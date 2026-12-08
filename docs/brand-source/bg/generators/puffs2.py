# Cloud sea painted from shaded soft spheres, back to front (higher on screen = farther). Wraps in x and y.
import numpy as np, sys
from PIL import Image
mode,W,H,seed,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]
rng=np.random.default_rng(seed)
def fbm(h,w,beta,lo):
    ky=np.fft.fftfreq(h)[:,None]*h; kx=np.fft.rfftfreq(w)[None,:]*w
    k=np.sqrt(kx**2+ky**2); k[0,0]=1; a=k**(-beta/2); a[k<lo]=0
    n=np.fft.irfft2(a*np.exp(1j*rng.uniform(0,6.283,a.shape)),s=(h,w)); return ((n-n.mean())/n.std()).astype(np.float32)
STOPS=np.array([[0,158,140,144],[.3,190,170,170],[.52,216,186,170],[.72,238,198,168],[.88,248,212,178],[1,253,228,200]],np.float32)
def tint(v): v=np.clip(v,0,1); return np.stack([np.interp(v,STOPS[:,0],STOPS[:,c]) for c in (1,2,3)],-1)
edge=fbm(H,W,3.3,W/200)
img=np.zeros((H,W,3),np.float32); A=np.zeros((H,W),np.float32)
L=np.array([.25,-.8,.55]); L/=np.linalg.norm(L)
puffs=[]
if mode=='far':
    img[:]=tint(.40+.06*fbm(H,W,3,2)); A[:]=1
    rows=7; base=W*.05; per=1.0
else:
    rows=4; base=W*.055; per=.75
for k in range(rows):
    yc=H*(k+rng.uniform(-.1,.1))/rows; s=base*rng.uniform(.85,1.15)
    for i in range(int(W/s*per)):
        x=rng.uniform(0,W); r=s*rng.uniform(.55,1.2); y=yc+rng.normal(0,s*.3)
        puffs.append((y,x,r,0))
        for j in range(rng.integers(1,4)):
            a=rng.uniform(-2.7,-.45); r2=r*rng.uniform(.35,.65); x2=x+np.cos(a)*r*1.4; y2=y+np.sin(a)*r*.7
            puffs.append((y2,x2,r2,1))
            for q in range(rng.integers(0,2)):
                b=rng.uniform(-2.8,-.35); r3=r2*rng.uniform(.4,.65)
                puffs.append((y2+np.sin(b)*r2*.75,x2+np.cos(b)*r2*.85,r3,2))
        # skirt: flatter puffs lower down fill the bank
        for j in range(2):
            puffs.append((y+r*rng.uniform(.6,1.1),x+rng.uniform(-r,r),r*rng.uniform(.8,1.2),3))
# painter's order: bottom of each puff (y+r) ascending, so lower puffs cover higher ones
puffs.sort(key=lambda p:p[0]+p[2]*.3)
for (y,x,r,lvl) in puffs:
    R=int(r*2.0)+2; x0,y0=int(x)-R,int(y)-R
    ys=np.arange(y0,y0+2*R)%H; xs=np.arange(x0,x0+2*R)%W
    dy=((np.arange(y0,y0+2*R)-y)/r)[:,None]; dx=((np.arange(x0,x0+2*R)-x)/(r*1.75))[None,:]
    d2=dx*dx+dy*dy
    e=edge[np.ix_(ys,xs)]
    rad=1+.05*e
    a=np.clip((rad-np.sqrt(d2))/.3,0,1); a=a*a*(3-2*a)
    if lvl==3: a=a*.9
    nz=np.sqrt(np.clip(1-d2,0,1))
    DX=np.broadcast_to(dx,d2.shape); DY=np.broadcast_to(dy,d2.shape); n=np.stack([DX,DY,nz],-1); n/=np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1e-4)
    dif=np.clip(n@L,0,1)
    v=.30+.64*dif**1.25-(.3 if mode=='far' else .22)*np.clip(DY,0,1)+.015*e
    if lvl==3: v=v-.06
    if lvl==2: v=v+.04
    col=tint(v)
    sub=np.ix_(ys,xs)
    img[sub]=img[sub]*(1-a[...,None])+col*a[...,None]; A[sub]=A[sub]*(1-a)+a
if mode=='far':
    img=img*.86+tint(np.full((H,W),.7,np.float32))*.14
    Image.fromarray(np.clip(img,0,255).astype(np.uint8)).save(out,quality=86,method=6)
else:
    rgb=img/np.maximum(A,1e-3)[...,None]; w=np.clip(A/.3,0,1)[...,None]; rgb=rgb*w+tint(np.full((H,W),.66,np.float32))*(1-w)
    Image.fromarray(np.dstack([np.clip(rgb,0,255),np.clip(A,0,1)*255]).astype(np.uint8),'RGBA').save(out,quality=70,alpha_quality=75,method=6)
