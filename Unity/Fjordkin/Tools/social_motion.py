"""Acting beats in body-height units. Neutral stance and loop seam are shared."""
from math import pi, sin, atan2
import motion as m
import leisure as l
from motion import Q,V,rx,ry,rz,smoother


def pulse(u,a,b,c,d):
    return smoother(a,b,u)*(1-smoother(c,d,u))


def arm(d,bones,k,s,shoulder,target,pole,roll,curl,pitch):
    # Rotate the elbow hinge into its bend plane, then share pronation
    # with the forearm. A palm-up gesture should not wrench the wrist.
    upper,lower='upperarm'+k,'forearm'+k
    length=m._arm_len(bones,k)
    span=target-shoulder
    r=span.length
    # Gradual compression near full extension prevents a velocity kink.
    soft=.88*length
    if r>soft:
        extra=r-soft
        target=shoulder+span.normalized()*(soft+extra/(1+extra/(.098*length)))
    target=m._clamp_reach(shoulder,target,length*.978,.416*length)
    m._ik(d,bones,upper,lower,shoulder,target,pole)
    a=d[upper]@(bones[upper][1]-bones[upper][0]).normalized()
    b=d[lower]@(bones[lower][1]-bones[lower][0]).normalized()
    prev=d[upper]@V((0,-1,0))
    prev=(prev-a*prev.dot(a)).normalized()
    bend=(b-a*b.dot(a)).normalized()
    q=Q(a,atan2(a.dot(prev.cross(bend)),prev.dot(bend)))@d[upper]
    d[upper]=q
    lower_axis=q@(bones[lower][1]-bones[lower][0])
    d[lower]=Q(b,s*roll)@lower_axis.rotation_difference(b)@q
    d['hand'+k]=d[lower]@rz(-s*pitch)
    d['fingers'+k]=d['hand'+k]@rz(-s*curl)
    d['grip'+k]=d['hand'+k]


def perform(bones,clip,u):
    a=2*pi*u
    wave=sin(a)
    lift=pulse(u,.073,.416,.604,.967)
    center=pulse(u,.031,.339,.62,.98)
    look=pulse(u,.006,.263,.565,.906)
    turn=pulse(u,.103,.456,.627,.943)
    settle=pulse(u,.478,.682,.743,.981)
    exchange=clip in ('Offer','Receive')
    send=clip=='Offer'
    # A quiet breath beneath attention, weight transfer and the arm beat.
    bow=.046+.009*wave
    depth=.016+.002*wave
    side=.003*wave
    forward=.003
    twist=.015*wave
    nod=.018
    gaze=.026*wave
    tilt=.01*wave
    if exchange:
        # The sender steps into the handoff before the receiver reaches in.
        center=pulse(u,.01 if send else .08,.394 if send else .459,.573 if send else .598,.987)
        bow+=.18*center
        depth+=.023*center
        forward-=.054*center
        side+=(.009 if send else -.008)*center
        twist+=(.042 if send else -.033)*center
        nod+=.216*(look if send else pulse(u,.085,.384,.714,.964))
        gaze-=.066*wave
    elif clip=='Propose':
        side-=.021*center
        twist-=.146*turn
        bow+=.09*center
        forward-=.012*center
        nod+=.102*look-.072*settle
        gaze+=.138*turn
    elif clip=='Counter':
        side+=.026*center-.013*settle
        twist+=.19*turn-.114*settle
        bow+=.103*lift
        gaze-=.171*look
        nod+=.117*settle
        tilt-=.084*center
    elif clip=='Consider':
        side+=.021*center
        twist+=.112*turn
        gaze-=.287*look
        bow+=.096*turn
        tilt+=.165*look
        nod+=.232*lift-.051*settle
    elif clip=='Decline':
        forward+=.025*center
        side+=.018*turn
        bow-=.104*center
        depth+=.011*center
        twist+=.088*turn
        gaze+=.312*sin(2.45*a-.44)*pulse(u,0,.216,.471,.839)
        nod+=.069*settle
        tilt-=.082*look
    elif clip=='Pledge':
        twist-=.095*lift
        side-=.014*center
        bow+=.136*pulse(u,.286,.497,.571,.901)
        nod+=.19*pulse(u,.231,.458,.477,.746)
        gaze+=.081*lift
    elif clip=='Withdraw':
        forward+=.021*turn
        side-=.022*turn
        twist-=.231*turn
        nod+=.158*lift
        gaze-=.17*look
        tilt-=.069*turn

    root=V((side,forward,-depth))
    d={'root':Q(),'pelvis':rz(.24*twist)@ry(-.71*side)@rx(.23*bow),
       'spine':rz(.61*twist)@ry(.013*wave)@rx(.68*bow),
       'chest':rz(twist)@ry(.021*wave+.66*side)@rx(bow)}
    d['neck']=d['chest']@rz(.43*gaze)@ry(.38*tilt)@rx(.45*nod-.25*bow)
    d['head']=d['neck']@rz(.57*gaze)@ry(.62*tilt)@rx(.55*nod-.22*bow)
    cen,_,chest=l._chain_trunk(bones,root,d)
    for s,k in [(-1,'_r'),(1,'_l')]:
        fx=m._stance_foot_x(bones,k,s,widen=.012)
        leg=l._solve_planted_foot(d,bones,cen,s,k,fx,.016+.022*s,s*.07)
        l._apply_foot_and_leg(d,bones,leg[0],leg[1],s,k,*leg[2:],(s*.23,-1,.04))
        right=s<0
        x=s*.151+.55*side
        y=-.061+.008*s*wave
        z=.512+.006*wave
        roll=.68
        curl=.405
        pitch=.016
        accent=lift
        if exchange:
            height=168 if bones['upperarm_l'][0].x<.1 else 181
            carry=pulse(u,.01 if send else .128,.32 if send else .455,.61 if send else .773,.997)
            reach=pulse(u,.074 if send else .165,.435 if send else .491,.549 if send else .59,.934 if send else .872)
            accent=reach
            x=x*(1-carry)+s*(.076*carry+((14.5 if send else 10.6)/height-.076)*reach)
            y=y*(1-carry)-.153*carry-(56/height-.153)*reach
            z=z*(1-carry)+.594*carry+((110 if send else 105)/height-.594)*reach
            roll-=.39*carry
            pitch+=.182*reach
            grip=1-smoother(.455,.612,u) if send else smoother(.412,.584,u)
            curl+=carry*(.4*grip-.21)
        elif clip in ('Propose','Counter'):
            main=right==(clip=='Propose')
            accent=lift if main else pulse(u,.217,.549,.652,.951)
            sweep=pulse(u,.274,.583,.62,.927)
            x+=s*(-.031*accent+.065*sweep) if main else -s*.041*accent
            y-=(.194 if main else .114)*accent
            z+=(.156 if main else .081)*accent+.019*sweep
            roll-=(.59 if main else .35)*accent
            curl-=.252*accent
            pitch+=.07*accent
            if clip=='Counter' and main:
                x-=.117*settle
                z+=.042*look
        elif clip=='Consider':
            if right:
                x+=.106*lift
                y-=.091*lift
                z+=.218*lift
                curl+=.297*lift
                roll+=.24*lift
            else:
                x-=.06*turn
                y-=.067*turn
                z+=.054*turn
        elif clip=='Pledge' and right:
            x+=.121*lift
            y-=.049*lift+.054*pulse(u,.064,.225,.255,.418)
            z+=.179*lift
            roll+=.649*lift
            pitch+=.284*lift
            curl-=.211*lift
        elif clip=='Decline':
            accent=lift if right else .57*turn
            y-=.109*accent
            z+=.192*accent
            x+=s*.023*accent
            roll+=.526*accent
            pitch-=.388*accent
            curl-=.23*accent
        elif clip=='Withdraw':
            retrace=pulse(u,.28,.567,.661,.981)
            x-=s*(.038*lift+.052*retrace)
            y-=(.156 if right else .102)*lift-(.063 if right else .014)*retrace
            z+=(.127 if right else .057)*lift-.023*retrace
            curl+=.418*retrace
        clav=rz(-s*(.146 if exchange else .081)*accent)@ry(-s*.055*accent)
        shoulder=m._solve_clav_shoulder(d,bones,chest,k,clav_local=clav)
        arm(d,bones,k,s,shoulder,V((x,y,z)),(s*.45,.44,-.94),roll,curl,pitch)
    return root,d
