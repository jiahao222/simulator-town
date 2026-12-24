"""Planted-foot activities for both Fjordkin rigs, in fractions of body height.
Bake at 60 Hz with bake.py --gestures. Wrist coordinates are world-space IK
goals. The right-hand contact of Lift/SetDown occurs halfway through a stroke.
"""
from math import sin, cos, pi
import motion as m
import leisure as l
from motion import Q, V, rx, ry, rz

CLIPS = dict(Pluck=68, Gather=85, Bind=57, Lift=39, SetDown=42,
             Examine=69, Weave=54, Strike=49, Tend=84, Offer=42, Receive=42,
             Point=65, Listen=83, Nod=49, Watch=106, Ponder=94, Kneel=117, Eat=74, Drink=88)
STROKES = ('Lift', 'SetDown')
SOCIAL = dict(Propose=90,Consider=104,Decline=89,Pledge=86,Counter=94,Withdraw=87,
              Offer=84,Receive=84)
# CLIPS is expressed in 30 Hz units, SOCIAL in actual 60 Hz samples.
CLIPS.update({key:frames/2 for key,frames in SOCIAL.items()})
LOW = ('Gather','Tend','Pluck','Lift','SetDown','Kneel')

def pulse(u,a,b,c,d):
    """Independent ease-in, hold and recovery. u is the shared event clock."""
    return m.smoother(a,b,u)*(1-m.smoother(c,d,u))

def frame(bones, clip, u):
    if clip in SOCIAL:
        from social_motion import perform
        return perform(bones,clip,u)
    a=2*pi*u
    wave=sin(a)
    breath=sin(a-.72)
    dip=(1-cos(a))*.5
    reach=m.smoother(0,.44,u)*(1-m.smoother(.61,1,u))
    roll=sin(2*a-.43)
    bow=.05+.013*breath
    depth=.028+.003*breath
    twist=.035*wave
    head=.02
    gaze=.065*wave
    side=.005*wave
    # The eyes find the next target before the hips move. Avoid moving
    # shoulders, wrists and pelvis at the same frequency and in phase.
    if clip=='Pluck':
        first=pulse(u,.01,.23,.29,.49)
        second=pulse(u,.48,.72,.78,.994)
        settle=pulse(u,.08,.26,.39,.65)
        depth=.104+.076*settle+.042*second
        bow=.47+.43*first+.28*second+.035*breath
        twist=-.29*first+.21*second
        side=-.041*first+.027*second
        head=.23-.09*first+.05*roll
        gaze=-.21*sin(a+.93)
    elif clip in ('Gather','Tend'):
        scoop=pulse(u,.076,.38,.484,.9)
        pull=pulse(u,.4,.57,.68,.88)
        depth=.151+.096*scoop if clip=='Gather' else .20+.028*dip
        bow=.605+.92*scoop-.115*pull if clip=='Gather' else .64+.26*reach
        twist=.17*wave-.114*pull if clip=='Gather' else -.10*wave
        head=.147+.055*roll-.096*pull
        side=-.03*scoop+.016*breath
    elif clip in STROKES:
        # Hinge from the hip, meet the handle, then lead recovery with
        # the knees. Unloading has a longer release than lifting.
        down=clip=='SetDown'
        dip=pulse(u,.00,.445,.535 if down else .49,.987)
        knees=pulse(u,.069,.443,.49 if down else .435,.92)
        look=pulse(u,-.015,.29,.55,.88)
        depth=.021+.224*knees+.007*l._periodic_bump(u,.75,.17)
        bow=.06+1.19*dip+.043*wave
        head=.086+.21*look-.186*pulse(u,.49,.65,.71,.95)
        twist=-.163*dip+.051*breath
        side=-.029*knees+.01*wave
    elif clip=='Kneel':
        depth=.226+.017*dip
        bow=.20+.45*dip
        head=.24+.16*dip
    elif clip=='Strike':
        blow=l._periodic_bump(u,.62,.208)
        lift=l._periodic_bump(u,.34,.29)
        depth=.077+.062*blow-.03*lift
        bow=.31+.38*blow-.22*lift
        twist=.14*blow-.16*lift
        head=.23+.16*lift
    elif clip in ('Bind','Weave','Examine'):
        bow=.17+.122*dip if clip!='Examine' else .12+.096*wave
        twist=.124*wave+.041*roll
        head=.26+.066*sin(2*a+.85)
        side=.018*breath
        gaze=-.116*sin(a+.81)
    elif clip=='Point':
        twist=-.24*reach
        gaze=-.32*reach
        bow+=.10*reach
    elif clip=='Watch':
        gaze=.58*wave
        twist=.35*sin(a-.56)
        head=-.08+.085*roll
    elif clip=='Nod':
        head=-.072*reach+.323*l._periodic_bump(u,.367,.147)+.167*l._periodic_bump(u,.641,.125)
        bow+=.089*pulse(u,.225,.431,.516,.814)
        side=.023*breath
        twist=.09*breath
        gaze=.046*roll
    elif clip=='Listen':
        weight=pulse(u,.13,.431,.582,.965)
        bow+=.09*weight
        side=.029*weight-.01*breath
        twist=.157*breath
        gaze=-.112*breath
        head=-.08*weight+.188*l._periodic_bump(u,.685,.153)
        depth=.019+.01*weight
    elif clip in ('Eat','Drink'):
        bow=.108+.05*wave
        head=.13+(.065*roll if clip=='Eat' else -.34*reach)
        gaze=-.08
    elif clip=='Ponder':
        head=.26+.105*wave
        gaze=-.18+.16*breath
        bow=.14+.045*wave
    # Pelvis compensation keeps the centre of mass back over the feet.
    root=V((side,.114*depth,-depth))
    d={'root':Q()}
    d['pelvis']=rz(twist*.21) @ rx(.19*bow)
    d['spine']=rz(twist*.63) @ ry(.034*wave) @ rx(.64*bow)
    d['chest']=rz(twist) @ ry(.042*wave-.57*side) @ rx(bow)
    d['neck']=d['chest'] @ rz(.49*gaze) @ rx(head*.5-.24*bow)
    d['head']=d['neck'] @ rz(.51*gaze) @ rx(head*.5-.22*bow) @ ry(.09*dip if clip=='Listen' else .017*roll)
    cen,_,chest=l._chain_trunk(bones,root,d)
    for s,k in [(-1,'_r'),(1,'_l')]:
        low=clip in LOW
        fx=m._stance_foot_x(bones,k,s,widen=.034 if low else .012)
        hip,foot,yaw,heel,toe=l._solve_planted_foot(d,bones,cen,s,k,fx,.016+.022*s,s*(.17 if low else .07))
        l._apply_foot_and_leg(d,bones,hip,foot,s,k,yaw,heel,toe,(s*(.69 if low else .23),-1,.04))
        shoulder=m._solve_clav_shoulder(d,bones,chest,k,clav_local=rz(-s*.08*reach) @ ry(-s*.056*dip))
        right=s<0
        x,y,z=s*.155,-.055,.53+.009*breath
        curl=.38
        pitch=.0
        if clip=='Pluck':
            pick=first if right else second
            get=pulse(u,.154,.265,.355,.464) if right else pulse(u,.618,.742,.798,.976)
            x=s*(.051+.111*pick)+.029*breath
            y=-.174-.236*pick-.045*settle
            z=.417-.187*pick-.044*get-.062*settle+.022*roll*s
            pitch=-.213*pick
            curl=.29+.98*get
        elif clip=='Gather':
            x=-(.084+.102*wave+.043*scoop) if right else .168-.071*pull
            y=-.20-.129*scoop+.043*pull if right else -.147-.083*scoop
            z=.349-.302*scoop+.091*pull if right else .311-.164*scoop+.042*pull
            curl=.36+.86*pulse(u,.3,.437,.671,.932)
        elif clip=='Tend':
            x=s*(.115+.058*roll)
            y=-.267-.14*reach if right else -.22-.04*wave
            z=.221-.092*reach+.029*roll if right else .278+.046*wave
        elif clip in STROKES:
            loaded=m.smoother(.37,.563,u if not down else 1-u)
            x=-(.156-.062*dip+.019*loaded) if right else .159+.035*dip
            y=-.042-(.266 if right else .10)*dip+.019*wave
            z=.518-(.383 if right else .291)*dip
            curl=.36+.945*loaded if right else .39+.28*dip
        elif clip=='Bind':
            x=s*(.048+.061*dip)
            y=-.165+.062*wave*s
            z=.543+.042*roll*s
            curl=1.17
        elif clip=='Weave':
            tug=pulse(u,.06,.346,.425,.708)
            x=s*(.051+.063*tug)+.027*wave
            y=-.169-.072*roll if right else -.182+.017*breath
            z=.556+.068*wave+.026*roll if right else .574+.013*breath
            curl=.674+.4*tug if right else 1.08
        elif clip=='Strike':
            x,y,z=( -.105,-.204+.108*lift,.55+.305*lift-.2*blow) if right else (.073,-.202,.419-.044*blow)
            curl=1.21
        elif clip=='Examine':
            x=s*.064+.059*wave
            y=-.213+.056*wave
            z=.611+.138*dip+.024*s*roll
            pitch=s*.31*wave
        elif clip=='Point' and right:
            x,y,z=-.127-.099*reach,-.084-.221*reach,.52+.296*reach+.025*roll
            curl=.15
        elif clip=='Watch' and right:
            x,y,z=-.111+.073*wave,-.121-.018*dip,.89+.013*roll
        elif clip in ('Listen','Nod'):
            accent=pulse(u,.12,.377,.55,.956) if clip=='Listen' else pulse(u,.301,.574,.703,.97)
            x=s*(.159-.064*accent) if not right else -.147+.014*breath
            y=-.066-.10*accent if not right else -.043-.041*wave
            z=.501+.122*accent if not right else .512+.012*breath
            curl=.49-.189*accent
        elif clip in ('Eat','Drink'):
            drink=clip=='Drink'
            if right or drink:
                x=s*(.098-.044*reach)
                y=-.161+.035*reach
                z=.539+(.289 if drink else .215)*reach
                pitch=-.4*reach
                curl=.8
            else:
                x,y,z=.053,-.156,.548+.027*roll
        elif clip=='Ponder':
            x,y,z=(-.036,-.149,.723+.041*breath) if right else (.006,-.162,.556+.021*breath)
        elif clip=='Kneel':
            x,y,z=s*.043,-.169-.096*dip,.391-.16*dip
        pole=(s*.64,.37,-.76) if not low else (s*.8,.74,-.29)
        l._solve_arm_pose(d,bones,chest,s,k,shoulder,V((x,y,z)),pole,ry(s*.082) @ rx(pitch),curl)
    return root,d

def pose(rig,bones,H,clip,u):
    root,d=frame(bones,clip,u)
    for name,(_,_,par) in bones.items():
        bone=rig.pose.bones[name]
        r=bone.bone.matrix_local.to_quaternion()
        parent=d[par] if par else Q()
        local=r.inverted() @ parent.inverted() @ d[name] @ r
        if local.dot(bone.rotation_quaternion)<0: local.negate()
        bone.rotation_quaternion=local
        if name=='pelvis': bone.location=r.inverted() @ (root*H)

if __name__=='__main__':
    for female in (True,False):
        bones=m._build_spec(female)
        for name,n in CLIPS.items():
            hands=[]
            for i in range(int(2*n)+1):
                root,d=frame(bones,name,i/(2*n))
                h,_=m._fk_world(bones,root,d)
                for side in ('_l','_r'):
                    assert abs(h['foot'+side].z-bones['foot'+side][0].z)<.003,(name,i,h['foot'+side].z)
                hands.append(h['grip_r'])
            peak=max((a-b).length for a,b in zip(hands,hands[1:]))
            assert peak<.09,(name,peak)
            if name not in STROKES: assert (hands[0]-hands[-1]).length<.0001
            print('Eira' if female else 'Finn',name,'low %.3f peak %.3f'%(min(x.z for x in hands),peak))
