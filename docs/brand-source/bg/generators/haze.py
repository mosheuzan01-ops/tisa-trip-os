# soften the generated cloud layers toward the approved photo: periodic blur (keeps the tile seamless) + warm haze
import numpy as np, sys
from PIL import Image
def blur(a,s):
    ky=np.fft.fftfreq(a.shape[0])[:,None]; kx=np.fft.rfftfreq(a.shape[1])[None,:]
    return np.fft.irfft2(np.fft.rfft2(a)*np.exp(-2*(np.pi*s)**2*(kx**2+ky**2)),s=a.shape)
HAZE=np.array([242,212,190],float)
kind,src,out,sig,amt=sys.argv[1],sys.argv[2],sys.argv[3],float(sys.argv[4]),float(sys.argv[5])
im=np.asarray(Image.open(src)).astype(float)
if kind=='far':
    rgb=np.dstack([blur(im[...,c],sig) for c in range(3)])
    rgb=rgb*(1-amt)+HAZE*amt
    Image.fromarray(np.clip(rgb,0,255).astype(np.uint8)).save(out,quality=86,method=6)
else:
    a=im[...,3]/255; pre=im[...,:3]*a[...,None]
    pre=np.dstack([blur(pre[...,c],sig) for c in range(3)]); a=np.clip(blur(a,sig),0,1)
    rgb=pre/np.maximum(a,1e-3)[...,None]; w=np.clip(a/.3,0,1)[...,None]; rgb=rgb*w+HAZE*(1-w)
    rgb=rgb*(1-amt)+HAZE*amt; a=a*(1-amt*.5)
    Image.fromarray(np.dstack([np.clip(rgb,0,255),a*255]).astype(np.uint8),'RGBA').save(out,quality=70,alpha_quality=75,method=6)
