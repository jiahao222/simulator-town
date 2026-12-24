"""Carved sundial, campsite supplies and the glacial archipelago seen from afar."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from camp import *
from mathutils.noise import fractal
def basket(s,r):
    for i in range(27):
        a=i*TAU/27
        s.line([(d*cos(a),d*sin(a),z) for d,z in [(0.2,1),(20,2),(26,12),(27,29)]],[.8,1,1.1,.98],r.choice(['ac7440','693e20','cf975c']),sides=5)
    for j in range(17):
        pts=[]
        for i in range(109):
            u=i*TAU/108;d=20+7*(j/16)**.45+.79*sin(13*u+pi*j)
            pts.append((d*cos(u),d*sin(u),2+j*1.64))
        s.line(pts,[.98]*len(pts),r.choice(['905734','ab7741','bf8f54','9d6b3c']),sides=4)
    ring(s,0,0,29,27,1.4,'61361f',58)
    s.line([(0,27*cos(pi*i/22),28+27*sin(pi*i/22)) for i in range(23)],[1.5]*23,'775438')
    for i in range(121):
        a=i*2.4;d=23*sqrt(i/120)
        rock(s,r,d*cos(a),d*sin(a),33-.011*d*d,3.35,3.6,r.choice(['723342','962735','a33e50','503248']),6)
def hearth(s,r):
    for i in range(21):
        a=i*TAU/21
        rock(s,r,64*cos(a),64*sin(a),1,r.uniform(11,18),r.uniform(11,23),r.choice(['676159','554e48','6d6159']))
    for i in range(13):
        a=i*TAU/13
        s.line([(50*cos(a),50*sin(a),5),(4*cos(a),4*sin(a),39+r.uniform(-4,5))],[7,3.9],r.choice(['301f1b','4d3528','69412a']),sides=7)
def glint(s,r):
    for point0 in [(0,0,-1),(0,0,1),(1,0,0),(0,1,0),(-1,0,0),(0,-1,0)]:
        s.vertex(point0,(1.,1.,1.),None)
    for j in range(4):
        k=j+2;u=(j+1)%4+2
        s.tris.extend([(0,u,k),(1,k,u)])
def dial(s,r):
    # Machined concentric grooves on the cast bronze lip, worn dark wood inlay, star in the hub.
    s.drape([(-.8,.01,.01,0,0),(-.78,17,17,0,0),(-.62,18.1,18.1,0,0),
     (-.12,18.62,18.62,0,0),(.0,18.56,18.56,0,0),(.08,17.65,17.65,0,0),
     (.07,17.6,17.6,0,0),(.09,5.2,5.2,0,0),(.21,.01,.01,0,0)],
     ['53402f','422d20','88613c','ad8953','ead49b','946133','172a28','172722','321f16'],n=152,wave=0)
    for d,z,w,c in [(18.28,.14,.21,'d8a869'),(17.74,.13,.075,'34210f'),(16.39,.1,.14,'956238'),
                      (16.0,.16,.064,'ceb282'),(6.02,.23,.10,'c79c63'),(5.64,.14,.12,'855833'),
                      (5.12,.24,.15,'e4c283'),(2.24,.23,.17,'997045')]:
        ring(s,0,0,z,d,w,c,96)
    def pos(a,d,z):return (d*cos(a),d*sin(a),z)
    for i in range(8):
        a=TAU*(i+.5)/8
        s.line([pos(a,d,.19) for d in [5.69,6.54,14.66,16.14]],[.04,.13,.05,.16],'bb9159',sides=6)
        a=i*TAU/8
        s.line([pos(a,1.57,.36),pos(a,2.8,.63),pos(a,4.83 if i%2==0 else 3.72,.35)],[.03,.52,.014],'f1cc89',sides=5)
        for d in [6.94,15.37]:
            rock(s,r,*pos(a,d,.24),.32,.21,'bb9a68',8)
    for i in range(144):
        a=TAU*i/144
        s.line([pos(a,16.59,.14),pos(a,17.48 if i%3==0 else 17.08,.14)],[.063,.032],'ceb584',sides=4)
    for j in range(2):
        pts=[pos(i*TAU/288,17.33+.21*sin(i*TAU/8+j*pi),.21+.09*cos(i*TAU/8+j*pi)) for i in range(289)]
        s.line(pts,[.044]*289,'e5b974' if j else '95602d',sides=4)
    rock(s,r,0,0,.6,1.6,.88,'53aaa0',12)
def world(s,r):
    # Spherical 3D noise has no longitude seam. The landing site lies on the raised north-facing peninsula.
    n=356;m=184
    for j in range(m+1):
        lat=-pi/2+(pi*j/m);v=sin(lat)
        for i in range(n):
            a=TAU*i/n;d=V((cos(a)*cos(lat),sin(a)*cos(lat),v))
            f=fractal(d*2.1+V((2,7,1)),1.04,2,6)
            q=noise(d*8.7);e=noise(d*39)
            h=.8*f+.16*q+.08*e-.024+.24*smooth(.91,.999,v)
            if v>.99:h=max(h,.1*smooth(.99,1,v))
            ice=abs(d.y)+q*.044+e*.024
            if ice>.937:
                t=color('d5e2e0')*(.91+.2*e);h=.12+abs(q)*.7
            elif h<0:
                b=smooth(-.26,0,h)
                t=color('102a44')*(1-b)+color('327380')*b
                h=.005*q
                t*=1+e*.26
            elif h<.045:t=color('a7a07b')
            elif h<.25:t=color('42624b')*(1+.72*e)
            elif h<.415:t=color('6f7656')*(.94+.55*q+.61*e)
            elif h<.54:t=color('675c51')*(1.2+.6*e)
            else:t=color('e0e4df')*(1+e*.22)
            height=max(h,0)**1.71*11.0
            s.vertex(d*(100+height),t,None)
        if j:s.join(len(s.co)-2*n,n)
if __name__=='__main__':
    sc=reset()
    for fn in [world,dial,hearth,basket,glint]:
        obj=build(fn);focus(obj);print(obj.name,len(obj.data.polygons),flush=True)
        fbx(ART/'Camp'/(obj.name+'.fbx'))
