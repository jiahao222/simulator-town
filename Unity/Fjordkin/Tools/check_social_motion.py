"""Numerical acceptance checks for the shared 60 Hz gesture source."""
from math import acos,degrees
import motion as m
from gestures import SOCIAL,frame


def angle(a,b):
    return degrees(acos(min(1,max(-1,a.normalized().dot(b.normalized())))))


def check(woman):
    bones=m._build_spec(woman)
    H=168 if woman else 181
    for clip,n in SOCIAL.items():
        knees=[];elbows=[];feet=[];hands=[];peak=(0,'');last=None
        for i in range(n+1):
            root,q=frame(bones,clip,i/n)
            h,t=m._fk_world(bones,root,q)
            local={k:q[parent].inverted()@q[k] for k,(_,_,parent) in bones.items() if parent}
            if last:
                for k,rot in local.items():
                    diff=2*degrees(acos(min(1,abs(rot.normalized().dot(last[k].normalized())))))
                    peak=max(peak,(diff,k))
            last=local
            for side in ('_l','_r'):
                def axis(key):return t[key+side]-h[key+side]
                knees.append(angle(axis('thigh'),axis('calf')))
                elbows.append(angle(axis('upperarm'),axis('forearm')))
            feet.append([h['foot_l'],h['foot_r'],t['toe_l'],t['toe_r']])
            hands.append([h['grip_l'],h['grip_r']])
            if i==n//2:
                palms=[tuple(round(x*H,1) for x in p) for p in hands[-1]]
        foot=max((a-b).length*H for row in feet for a,b in zip(row,feet[0]))
        step=max((a-b).length*H for row,next_row in zip(hands,hands[1:]) for a,b in zip(row,next_row))
        print(H,clip,'knee %.1f..%.1f elbow %.1f..%.1f slip %.4f step %.2f peak %.2f %s'%(min(knees),max(knees),min(elbows),max(elbows),foot,step,*peak),palms)
        assert foot<.01 and min(knees)>5 and max(knees)<72
        assert min(elbows)>12 and max(elbows)<143
        assert peak[0]<7 and step<4
        if clip in ('Offer','Receive'):
            for x,y,z in palms:
                assert abs(y+60.5)<2 and abs(z-(112 if clip=='Offer' else 107))<1
                assert abs(abs(x)-(12 if clip=='Offer' else 8))<1
        assert max((a-b).length for a,b in zip(hands[0],hands[-1]))<.0001


if __name__=='__main__':
    check(False)
    check(True)
