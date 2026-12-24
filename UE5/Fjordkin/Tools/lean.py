"""Replacement low lean-to camp. Blender 4.5; -Y is open, Z=0 is ground."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from camp import *

def lean(s, r):
    # Cedar-bark tones for the ridge and weight-bearing forks.
    wood = ['553a29', '6f4a32', '77543b', '493c31', '896a4d']
    ridge_x = [(-4, 102), (1, 51), (-4, 1), (5, -57), (-1, -106), (2, -119)]
    def droop(y):
        u = (y + 108) / 225
        return 147 - 50*u + 5.1*sin(pi*u) + 1.1*sin(2*pi*u)
    ridge = [(x, y, droop(y)) for x, y in ridge_x]
    for bx,by in ridge_x[:5]:
        for j in (-1,1):
            s.line([(bx,by,droop(by)),(bx+j*.9,by-.35,droop(by)+1.7),(bx+j*2.3,by-.6,droop(by)+2.4)],
                   [.76,.58,.11],color('8b7055'),sides=5)
    # The lighter split ridge faces catch the sky along the loaded furrow.
    s.line(ridge, [3.3, 4.0, 3.9, 4.2, 3.4, 1.2], color('624530'))
    # Sloping ridge, paired crooked poles, cross lashings. The entrance is unsealed.
    for y in (-105,-41,26,96):
        for side in (-1,1):
            s.line([(side*86,y,-1),(side*53,y-2,droop(y)*.40),(-side*9,y,droop(y)+12)],
                   [5.2,4.6,2.95],r.choice(wood),sides=8)
        for j in range(5):ring(s,0,y,droop(y)+j*1.38-5,8+sin(j),.88,'a28154',14)
    for side in (-1,1):
        for i in range(5):
            y0=-111+i*44
            tint=color(r.choice(['7a6146','685039','594537','907359','655143']))
            def point(t,u):
                y=y0+48*u+3.2*sin(3*t+i)
                x=side*(t*95-4+4*sin(pi*t)*sin(7*u+i))
                z=(droop(y)+8)*(1-t)+t*(2+4*sin(5*u+i))+2.3*cos(13*u+.4)*sin(pi*t)+i*.49
                return V((x,y,z))
            for j in range(16):
                for k in range(12):
                    t=j/15;u=k/11
                    s.vertex(point(t,u),tint*r.uniform(.78,1.14)*(.54+.45*(1-t**6))*(.6 if k in (0,11) else 1),None)
                if j:s.join(len(s.co)-24,12,False)
            if i>0:
                for k in range(11):
                    t=(k+.5)/12
                    s.line([point(t,.02),point(t+.008,.04)+V((side*2,-2,2)),point(t+.016,-.065)],
                           [.27,.47,.28],'b49b76',sides=3)
            for j in range(3):
                p=point(1.,(j+.25)/3.)
                rock(s,r,p.x,p.y,0,r.uniform(6,11),r.uniform(6,12),r.choice(['706457','524c45','565951']),6)
    # Plaited branches block the wind behind a bed of rough pelts.
    for i in range(22):
        z=i*4.28;w=88*(1-z/103)
        s.line([(-w,99,z),(0,106,z+1),(w,99,z)],[2.7,3,2.2],r.choice(wood),sides=4)
    for j in range(19):
        for k in range(13):
            x=(k-6)*10.3
            s.vertex((x+3*sin(j),j*10-106,r.uniform(3,7)),
                     color(r.choice(['48392d','42372f','635342']))*(.48+.43*(1-j/18)),None)
        if j:s.join(len(s.co)-26,13,False)
    for j in range(17):
        y=r.uniform(-129,-99);x=r.uniform(12,65)
        rock(s,r,x,y,0,r.uniform(2.7,6),r.uniform(2,6),r.choice(['393537','4f483f','504d46']),5)
    for i in range(8):
        x=-58+6*i
        s.line([(x,-74,7),(x+5,-122-r.random()*12,4)],[3,2],r.choice(wood),sides=6)
if __name__=='__main__':
    reset();obj=build(lean);focus(obj)
    print('Lean',len(obj.data.polygons))
    fbx(ART/'Camp'/'SM_lean.fbx')
