# Dark home sea (1.5.1): see-through wave crests and sun sparkles, made by code (no AI, no photo).
# Every tile wraps left to right and top to bottom, so the CSS can loop it down the sea with no seam.
#   crests: python3 sea_waves.py crests W H ROWS THICK SEED out.webp
#   glints: python3 sea_waves.py glints W H COUNT SEED out.webp
import numpy as np, sys
from PIL import Image
mode=sys.argv[1]
def noise1(n,beta,lo,rng):
    k=np.fft.rfftfreq(n)*n; a=np.zeros_like(k); a[k>=lo]=k[k>=lo]**(-beta/2)
    v=np.fft.irfft(a*np.exp(1j*rng.uniform(0,6.283,a.shape)),n=n); return (v-v.mean())/v.std()
def noise2(h,w,beta,lo,rng):
    ky=np.fft.fftfreq(h)[:,None]*h; kx=np.fft.rfftfreq(w)[None,:]*w
    k=np.sqrt(kx**2+ky**2); k[0,0]=1; a=k**(-beta/2); a[k<lo]=0
    v=np.fft.irfft2(a*np.exp(1j*rng.uniform(0,6.283,a.shape)),s=(h,w)); return (v-v.mean())/v.std()
def save(rgb,alpha,out):
    a=np.clip(alpha,0,1); px=np.dstack([np.clip(rgb,0,255),a*255]).astype(np.uint8)
    Image.fromarray(px,'RGBA').save(out,'WEBP',quality=82,method=6)
if mode=='crests':
    W,H,rows,thick,seed,out=int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),float(sys.argv[5]),int(sys.argv[6]),sys.argv[7]
    rng=np.random.default_rng(seed); X=np.arange(W); Y=np.arange(H)[:,None]
    aL=np.zeros((H,W)); aD=np.zeros((H,W)); gap=H/rows
    rip=noise2(H,W,3.0,4,rng)
    for k in range(rows):
        yc=(k+.5)*gap+rng.uniform(-.12,.12)*gap
        # the crest line: a slow swell plus small chop, periodic across the tile
        c=yc+gap*.05*noise1(W,3.6,1,rng)+thick*.22*noise1(W,3.0,4,rng)
        d=(Y-c[None,:]+H/2)%H-H/2                  # signed distance to the crest, wrapped
        on=np.clip(.55+.6*noise1(W,3.2,2,rng),0,1)[None,:]   # long, smooth stretches: no stripes
        lip=np.exp(-((d+thick*.2)/(thick*.5))**2)            # the thin bright lip that catches the sun
        glow=np.exp(-((d+gap*.12)/(gap*.16))**2)             # the soft lit back of the swell, above the lip
        face=np.exp(-((d-gap*.16)/(gap*.2))**2)              # the darker face below it
        aL=np.maximum(aL,np.maximum(lip*.8,glow*.38)*on); aD=np.maximum(aD,face*on)
    aL*=np.clip(.8+.3*rip,0,1.15); aL=np.clip(aL,0,1); aD=np.clip(aD*.4,0,1)
    cL=np.array([250,232,200.]); cD=np.array([4,34,44.])
    A=1-(1-aL)*(1-aD); A1=np.maximum(A,1e-6)[...,None]
    rgb=(cL*aL[...,None]+cD*(aD*(1-aL))[...,None])/A1
    save(rgb,A,out)
else:
    W,H,count,seed,out=int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5]),sys.argv[6]
    rng=np.random.default_rng(seed); A=np.zeros((H,W))
    for i in range(count):
        x,y=rng.uniform(0,W),rng.uniform(0,H); sx=rng.uniform(2.5,9); sy=sx*rng.uniform(.18,.32); b=rng.uniform(.35,1)**1.5
        R=int(sx*3)+2; xs=np.arange(int(x)-R,int(x)+R); ys=np.arange(int(y)-R,int(y)+R)
        g=np.exp(-(((xs[None,:]-x)/sx)**2+((ys[:,None]-y)/sy)**2))*b
        A[np.ix_(ys%H,xs%W)]=np.maximum(A[np.ix_(ys%H,xs%W)],g)
    rgb=np.zeros((H,W,3))+np.array([255,240,212.])
    save(rgb,np.clip(A*1.1,0,1),out)
