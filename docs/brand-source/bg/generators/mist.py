# night mist: dark teal-grey wisps, periodic in x and y, alpha only where the mist is
import numpy as np, sys
from PIL import Image
W,H,seed,out=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
rng=np.random.default_rng(seed)
def fbm(h,w,beta,lo,ax=1.0):
    ky=np.fft.fftfreq(h)[:,None]*h; kx=np.fft.rfftfreq(w)[None,:]*w
    k=np.sqrt((kx*ax)**2+ky**2); k[0,0]=1; a=k**(-beta/2); a[k<lo]=0
    n=np.fft.irfft2(a*np.exp(1j*rng.uniform(0,6.283,a.shape)),s=(h,w)); return (n-n.mean())/n.std()
def ss(e0,e1,x): t=np.clip((x-e0)/(e1-e0),0,1); return t*t*(3-2*t)
n=fbm(H,W,3.0,1.5,ax=2.5)+.2*fbm(H,W,2.6,6,ax=1.6)   # wisps stretched sideways (kx scaled up = shorter in y)
a=ss(.1,1.6,n)*.55
lit=ss(-.5,2.5,fbm(H,W,3.2,1.5,ax=2.5))
rgb=np.dstack([18+30*lit,32+52*lit,38+56*lit])
Image.fromarray(np.dstack([rgb,a*255]).clip(0,255).astype(np.uint8),'RGBA').save(out,quality=70,alpha_quality=60,method=6)
