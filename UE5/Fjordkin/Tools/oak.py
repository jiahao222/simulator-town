"""The miracle wheel is a hand-held, plank-built round shield. Local units are cm."""
from pathlib import Path
import sys
from math import hypot
sys.path.insert(0,str(Path(__file__).resolve().parent))
from camp import *

def oak(s,r):
    def disk(rows,n=96,wave=.003,x=0,y=0):
        s.drape([(z,d,d,0,0) for z,d,col in rows],[col for z,d,col in rows],n=n,wave=wave,dx=x,dy=y)
    def stud(x,y,z,d):
        disk([(z,d,'23211d'),(z+.055,d*.84,'313b3f'),(z+.1,d*.8,'6d7b7d'),
              (z+d*.71,d*.48,'98a4a4'),(z+d*.74,.012,'727f7e')],10,.046,x,y)
    # Tanned rawhide edging with a broad, dark iron band. No radial partitions.
    disk([(-.94,.014,'1a1715'),(-.94,17.99,'402a1b'),(-.68,18.36,'271914'),
          (-.19,18.42,'453129'),(.02,18.39,'171b1e'),(.18,18.29,'748185'),
          (.27,18.13,'3c494c'),(.27,16.54,'243036'),(.23,16.38,'5e6867'),
          (.08,16.27,'202527'),(-.35,16.25,'0e0c0a'),(-.35,.012,'120f0d')],156)
    # Each board has a dark groove, worn edges, and its own grain and knot pattern.
    boards=['533725','473227','493022','513728','472f22','483127','503526']
    cells=24
    for board,col in enumerate(boards):
        off=r.random()*10
        cx=r.uniform(.25,.75);cy=r.uniform(-10,10)
        for j in range(71):
            v=j/70
            for i in range(cells+1):
                u=i/cells
                x=(board+u-3.5)*4.72
                y=(2*v-1)*sqrt(max(.015,16.55**2-x*x))
                knot=1/(.4+((u-cx)*4)**2+((y-cy)*.4)**2)
                grain=sin(53*u+1.7*sin(.46*y+off)+4*noise(V((1.7*x,y*.15,off)))+4*knot)
                grain+=noise(V((x*1.2,y*.061,off)))*1.28
                b=min(i,cells-i)
                light=.11 if b==0 else (1.39 if i==1 else .58) if b==1 else 1
                z=-.26 if b==0 else -.02+.018*grain+.033*sin(off)
                s.vertex((x,y,z),color(col)*light*max(.28,1+.21*grain-.12*knot),None)
            if j:s.join(len(s.co)-2*(cells+1),cells+1,False)
        for scar in range(19):
            x=(board+r.uniform(.05,.95)-3.5)*4.72
            y=r.uniform(-15,15)
            if hypot(x,y)>14.6:continue
            d=r.uniform(.22,1.32)
            s.line([(x-.03,y,.02),(x,y+d*.34,.032),(x+.02,y+d,.023)],
                   [.005,.024,.004],r.choice(['604634','2a1f1c','76533b']),sides=3)
    # Domed steel boss, leather gasket and two irregular rings of fasteners.
    disk([(-.1,5.99,'231611'),(.17,5.99,'523320'),(.28,5.85,'201914'),
          (.32,5.78,'657376'),(.41,5.58,'526266'),(.38,4.51,'243036'),
          (.45,4.35,'829296'),(.64,4.14,'52636b'),(.91,4.04,'253238'),
          (1.44,3.8,'213138'),(2.08,3.3,'35484d'),(2.51,2.59,'52636b'),
          (2.82,1.64,'6a797d'),(2.96,.88,'778689'),(3,.015,'788687')],92,.009)
    for count,d,z,size in [(28,17.34,.267,.342),(10,5.05,.41,.256)]:
        for i in range(count):
            a=(i+.5)*TAU/count
            stud(cos(a)*d,sin(a)*d,z,size*r.uniform(.93,1.06))

if __name__=='__main__':
    reset();obj=build(oak);focus(obj)
    fbx(ART/'Camp'/'SM_oak.fbx')
