# vector version of the approved contour background: ridged contour bands, soft washes, dashed flight paths
import numpy as np, sys
W,H=1000,1500
def cr(p):
    p=np.array(p,float); d=f"M{p[0,0]:.0f} {p[0,1]:.0f}"
    for i in range(len(p)-1):
        p0=p[max(i-1,0)]; p1=p[i]; p2=p[i+1]; p3=p[min(i+2,len(p)-1)]
        c1=p1+(p2-p0)/6; c2=p2-(p3-p1)/6
        d+=f"C{c1[0]:.0f} {c1[1]:.0f} {c2[0]:.0f} {c2[1]:.0f} {p2[0]:.0f} {p2[1]:.0f}"
    return d
def ridge(x,ph,amp):  # mountain-like profile
    return amp*(np.sin(x/170+ph)+.45*np.sin(x/83+ph*1.9)+.2*np.sin(x/41+ph*3.1))
def band(y0,n,gap,ph,amp,x0=-80,x1=1080,pinch=.7):
    xs=np.linspace(x0,x1,16); out=[]
    for j in range(n):
        t=j/(n-1)
        ys=[y0+ridge(x,ph,amp)*(1-.55*t)+j*gap*(1+pinch*np.sin(x/260+ph*2.3+t)) for x in xs]
        out.append(cr(list(zip(xs,ys))))
    return out
def wash(y0,ph,amp,h,gid):
    xs=np.linspace(-80,1080,12); top=[(x,y0+ridge(x,ph,amp)) for x in xs]
    return f'<path d="{cr(top)}L1080 {y0+h}L-80 {y0+h}Z" fill="url(#{gid})"/>'
top=band(330,16,9,.6,44,x0=380,pinch=.35)
lines=band(990,24,6.8,2.1,38)+band(1240,20,7.5,4.0,30,pinch=.5)
arcs=[cr([(-30,330),(240,370),(450,470),(600,620),(650,760)]),cr([(1030,250),(820,330),(640,460),(560,640),(570,800)]),cr([(1030,760),(840,860),(700,1040),(650,1260),(660,1520)])]
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6D8C5" stop-opacity=".7"/><stop offset="1" stop-color="#E6D8C5" stop-opacity="0"/></linearGradient>
<linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#DCCBB5" stop-opacity=".55"/><stop offset=".6" stop-color="#E9DDCC" stop-opacity=".25"/><stop offset="1" stop-color="#E9DDCC" stop-opacity="0"/></linearGradient>
<linearGradient id="f" x1="380" y1="0" x2="640" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient><mask id="m"><rect width="1000" height="1500" fill="url(#f)"/></mask>
<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EADFCF" stop-opacity=".6"/><stop offset="1" stop-color="#EADFCF" stop-opacity="0"/></linearGradient></defs>
{wash(1000,2.1,38,320,'a')}{wash(1250,4.0,30,260,'b')}<g mask="url(#m)">{wash(330,.6,44,150,'c')}<g fill="none" stroke="#C4B5A1" stroke-width=".7" opacity=".8">{''.join(f'<path d="{d}"/>' for d in top)}</g></g>
<g fill="none" stroke="#C4B5A1" stroke-width=".7" stroke-linecap="round" opacity=".8">{''.join(f'<path d="{d}"/>' for d in lines)}</g>
<g fill="none" stroke="#8C7F70" stroke-width="1.1" stroke-dasharray="7 8" stroke-linecap="round" opacity=".55">{''.join(f'<path d="{d}"/>' for d in arcs)}</g>
</svg>'''
open(sys.argv[1],'w').write(svg); print(len(svg))
