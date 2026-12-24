"""Small camp and movable props. Centimetres, Z up; all colors carried by vertices."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from characters import *
from mathutils.noise import noise
def ring(s,x,y,z,r,thick,dye,n=32):
    path=[(x+r*cos(i*TAU/n),y+r*sin(i*TAU/n),z) for i in range(n+1)]
    s.line(path,[thick]*len(path),dye,sides=5)
def bucket(s,r):
    # Tapered bark staves, bound with split roots. Origin is the grip pivot.
    for i in range(22):
        a=i*TAU/22;t=color(r.choice(['7c5030','774526','835535','9b6b42','a37446']))
        for j,(h,rad) in enumerate([(-41,.01),(-41,10.2),(-17,12),(-16.65,10.7),(-39,9.1),(-39,0.03)]):
            for k in range(5):
                u=a+TAU/22*(k/4+.001)
                s.vertex((rad*cos(u),rad*sin(u),h),t*(.4 if k==0 or j>3 else r.uniform(.8,1.29)),None)
            if j:s.join(len(s.co)-10,5,False)
    for i in range(3):
        for z in [-38,-21]:
            ring(s,0,0,z+i*.85,(11 if z==-38 else 12),.51,['412510','c09658','7a4925'][i])
    for sign in [-1,1]:
        s.line([(0,sign*12,-25),(0,sign*12.6,-15),(0,sign*10,-4),(0,sign*6,-.4),(0,0,0)],[.1,.68,.72,.88,1.02],'b28f64')
        for j in range(3):ring(s,0,sign*12.5,-17+j*.85,1,.49,'694429',10)
    s.line([(0,-5,0),(0,0,0),(0,5,0)],[1.2,1.46,1.2],'59311e',sides=9)
def bundle(s,r):
    for k in range(9):
        a=TAU*k/9;x=5*cos(a);h=-10+sin(a)*5
        start=r.uniform(-35,-26);end=r.uniform(26,38)
        s.line([(x,start,h),(x,0,h),(x+2,end,h),(x+2,end+.1,h)],
          [2.1,2.3,1.62,.002],r.choice(['805132','5a3727','896b50','422616']),sides=7)
    for y in (-14,14):
        path=[(8*cos(i*TAU/18),y,-10+8*sin(i*TAU/18)) for i in range(19)]
        s.line(path,[.95]*len(path),'b48c51')
    s.line([(0,-14,-2),(0,0,.5),(0,14,-2)],[1,1,1],'ab8346')
def rock(s,r,x,y,z,rad,high,dye,n=9):
    col=color(dye);f=r.uniform(.67,1.2)
    for j,(h,m) in enumerate([(-.36,.04),(-.22,.99),(.38,1),(.85,.69),(.96,.008)]):
        for k in range(n):
            a=k*TAU/n;w=rad*m*r.uniform(.84,1.13)
            s.vertex((x+w*cos(a),y+w*f*sin(a),z+high*(h+r.uniform(-.105,.105))),
                col*r.uniform(.68,1.2)*(.36+.18*j),None)
        if j:s.join(len(s.co)-2*n,n)
def fir(s,r):
    s.line([(0,0,-9),(-4,0,85),(0,3,267),(2,4,459)],[12,9,5,.6],'513829',sides=10)
    for k in range(149):
        h=76+2.5*k;u=2.4*k
        length=(85+.075*h)*(1-(h/470)**2)*r.uniform(.74,1.21)
        down=length*r.uniform(.09,.42)
        tip=V((length*cos(u),length*sin(u),h-down))
        p=V((0,0,h))
        s.line([p,tip],[2.2,.13],'443425',sides=4)
        for i in range(8):
            a=u+(1 if i%2==0 else -1)*r.uniform(.61,1.35)
            b=p.lerp(tip,i/9)
            w=(.28+.19*r.random())*length
            dest=b+V((w*cos(a),w*sin(a),-w*r.uniform(.3,1.22)))
            t=color(r.choice(['233629','314334','244335','384c36','415a42']))*(.67+h/890)
            s.line([b,b.lerp(dest,.54),dest],[w*.25,w*.32,.16],t,sides=4)
def rockpile(s,r):
    for i in range(27):
        a=r.random()*TAU;d=r.random()*110
        rock(s,r,d*cos(a),d*sin(a),-2,6+(120-d)*.41,8+(120-d)*.45,r.choice(['474744','524f46','393c36','605e55']))
def rushes(s,r):
    for i in range(138):
        a=r.random()*TAU;u=r.random()*48;x=cos(a)*u;y=sin(a)*u
        h=r.uniform(27,68)
        s.line([(x,y,-1),(x*1.13,y*1.16,h*.67),(x*1.35+10*cos(i),y*1.36,h)],
          [.93,.72,.01],r.choice(['7b844f','646337','79744c','adb374']),sides=3)
        if i%7==1:s.line([(x,y,0),(x,y,h),(x,y,h+9)],[.4,1.46,.48],'976533',sides=5)
def spring(s,r):
    for j in range(13):
        for i in range(56):
            a=i*TAU/56;u=(.1+j*6.95)*(1+.073*sin(4*a))
            s.vertex((u*cos(a),u*sin(a),4.2+.33*sin(i*.8+j)),color('316166')*r.uniform(.62,1.32)*(1+j*.05),None)
        if j:s.join(len(s.co)-112,56,True)
    # The disk grows outwards, reverse to face up.
    s.tris=[(a,c,b) for a,b,c in s.tris]
    for i in range(23):
        a=i*TAU/23;u=84+4*sin(4*a)
        rock(s,r,u*cos(a),u*sin(a),-.2,r.uniform(13,22),r.uniform(9,23),r.choice(['58615b','4a4c44','695e54','776d5f']))
def waterline(s,r):
    for j,rad in enumerate([10,.001]):
        for i in range(40):
            a=TAU*i/40
            s.vertex((cos(a)*rad,sin(a)*rad,-20),color('547c7e')*(1+.2*sin(6*a)),None)
    s.join(0,40)
def shelter(s,r):
    # Three lashed poles and a stitched hide windbreak with one open face.
    for i in range(9):
        a=TAU*i/9
        s.line([(152*cos(a),152*sin(a),-2),(16*cos(a),16*sin(a),192),(-15*cos(a),-15*sin(a),242+r.random()*18)],[4.1,3.1,2.6],r.choice(['4e3624','644634','826147']))
        rock(s,r,146*cos(a),146*sin(a),0,16,14,'504b42')
    for i in range(5):ring(s,0,0,199+2*i,14-i*1.23,1.3,'9d7042')
    for i in range(8):
        col=color(r.choice(['60412a','8d684a','927452','694835']))
        for j in range(17):
            t=j/16
            for k in range(13):
                a=TAU*(i-1.0+k/12)/9
                d=149-t*137+5*cos(3*k)*t+3*sin(5*a+j*.3)
                s.vertex((d*cos(a),d*sin(a),t*192+r.uniform(-1.5,1.5)),col*r.uniform(.79,1.15)*(1-.25*int(k in (0,12))),None)
            if j:s.join(len(s.co)-26,13,False)
def ground(s,r):
    n=142
    def elevation(x,y):
        radius=math.hypot(x,y)
        return (-1+.47*noise(V((x*.014,y*.014,1)))+smooth(1120,1410,radius)*(34+89*noise(V((x*.004,y*.004,0))))-137*smooth(1280,1460,radius))
    for j in range(82):
        for i in range(n):
            a=i*TAU/n;u=max(.2,j*18)*(1+.035*sin(6*a)+.02*cos(10*a))
            x=u*cos(a);y=u*sin(a);h=elevation(x,y)
            c=.51+.5*noise(V((x*.003,y*.003,0)))
            t=color('60503d')*(1-c)+color('444d29')*c
            s.vertex((x,y,h),t*r.uniform(.61,1.25)*(.4 if j>76 else 1),None)
        if j:s.join(len(s.co)-2*n,n)
    s.tris=[(a,c,b) for a,b,c in s.tris]
    for i in range(4200):
        a=r.uniform(0,TAU);u=1220*sqrt(r.random());x=cos(a)*u;y=sin(a)*u
        h=elevation(x,y);t=color(r.choice(['7c793c','726a3a','9d934d','676232','38412c']))
        if i%11==0:rock(s,r,x,y,h,r.uniform(3,13),r.uniform(2,7),'685f52',5)
        for k in range(r.randint(3,8)):
            p=V((x+r.uniform(-13,13),y+r.uniform(-13,13),h-2))
            m=r.uniform(6,21);a=k*2.4
            idx=len(s.co);s.vertex(p,t*.15,None);s.vertex(p+V((1.9*cos(a),1.9*sin(a),0)),t*.52,None)
            s.vertex(p+V((m*.55*sin(a),m*.48*cos(a),m)),t*1.2,None);s.tris.append((idx,idx+1,idx+2))
def build(fn):
    s=Surface();fn(s,random.Random(185))
    return s.mesh('SM_'+fn.__name__)
if __name__=='__main__':
    sc=reset();(ART/'Camp').mkdir(exist_ok=True)
    for fn in [fir,rockpile,rushes,shelter,spring,ground,bundle,bucket,waterline]:
        obj=build(fn);focus(obj)
        print(obj.name,len(obj.data.polygons),flush=True)
        fbx(ART/'Camp'/(obj.name+'.fbx'))
