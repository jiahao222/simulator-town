"""Fen camp terrain for Blender 4.5. Centimetres, Z up; vertex colours."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from camp import *


def fen(s, r):
    # Heights and materials are positional, never circular colour stripes.
    def trail(a):
        d = abs(((a + 2.3) % TAU) - pi)
        return 184 + (39 + 18 * sin(3 * a)) * (.43 + .57 * smooth(0, 1.12, d)) + 24 * sin(5 * a + .7)

    def low(x, y):
        q = 1 / max(.32, sqrt(x * x + y * y) / 122)
        return -.72 + .11 * sin(x * .005 + 1) * cos(y * .004) + .115 * q * sin(y * .009 - x * .003)

    def clearing(a, u):
        return abs(u - trail(a)) < 28

    # The paths cross in bare loam, with little fern islands around the treeline.
    def scar(x,y):
        d=math.hypot(x,y)
        p=min(abs(y+78*sin(x*.006)+.32*x),abs(.8*x-.59*y+36*sin(y*.012)))
        return max(1-smooth(105,280,d), (1-smooth(16,77,p))*(1-smooth(620,1050,d)))
    def mix(a,b,k):return a+(b-a)*min(1,max(0,k))
    def shade(x,y,a,u):
        q=noise(V((x*.005,y*.005,2)))
        q2=noise(V((x*.017,y*.017,7)))
        moss=mix(color('223625'),color('6a713a'),.41+.92*q+.16*q2)
        earth=mix(color('493627'),color('80624a'),.51+q2)
        g=mix(moss,earth,scar(x,y)*.97+.15*q2)
        return g*(.97+.17*sin(x*.053+y*.027)+.26*q2)
    # A single continuous, upwards-facing ground mesh folded down at the weathered rock edge.
    N=198
    profile=[(max(.2,i*11.35),None) for i in range(101)]
    profile.extend([(1184,3),(1250,16),(1300,26),(1340,17),(1390,5),(1430,-13),(1452,-79),(1451,-143),(1410,-200),(1265,-280),(940,-305),(375,-334),(.05,-352)])
    for j,(u,z) in enumerate(profile):
        for k in range(N):
            a=TAU*k/N
            k1=noise(V((cos(a)*4,sin(a)*4,2)))
            k2=noise(V((cos(a)*18,sin(a)*18,u*.006)))
            dist=u+smooth(1136,1430,u)*(61*sin(4*a)+68*k1+25*k2)
            x=cos(a)*dist;y=sin(a)*dist
            if z is None:
                h=max(-.99,min(-.48,low(x,y)))
            else:
                h=z+smooth(1136,1300,u)*(77*k1+31*k2+16*sin(5*a))
            t=shade(x,y,a,u)
            stone=mix(color('2b2b2b'),color('736e61'),.39+.52*k2+.29*k1)*(.24+.82*smooth(-290,-16,h))
            s.vertex((x,y,h),mix(t,stone,smooth(1170,1462,u+74*k2)),None)
        if j:s.join(len(s.co)-N*2,N)
    s.tris=[(i,k,j) for i,j,k in s.tris]
    for i in range(122):
        a=2.39996*i
        u=r.uniform(1210,1372)
        w=r.uniform(22,74)
        rock(s,r,cos(a)*u,sin(a)*u,-w*.49,w,w*r.uniform(.85,1.87),r.choice(['4b4b44','5a5a50','384036','454d46','65665c']),7)
    # Alluvial and fractured stones around the wall feet. They are kept low on
    # the walking surface and can stand more vertically where they meet a cliff.
    for i in range(168):
        a = r.random() * TAU
        u = sqrt(r.random()) * 974
        if clearing(a, u):
            continue
        x, y = u * cos(a), u * sin(a)
        w = r.uniform(1.1, 3.45) if u < 720 else r.uniform(1.25, 5.3)
        h = w * r.uniform(.26, .52)
        z = max(-.95, low(x, y)) - w * .16
        k0 = len(s.co)
        b0 = r.random() * TAU
        t = color(r.choice(['67695b', '787361', '555c53', '716e61']))
        tilt = r.uniform(-.15, .15)
        for k, (rad, zf) in enumerate([(1.03, -.30), (1.04, .17), (.84, .58), (.38, .84)]):
            for l in range(6):
                b = b0 + l * TAU / 6
                rr = w * rad * (1 + .17 * sin(l * 2.85 + i))
                s.vertex((x + cos(b) * rr, y + sin(b) * rr * (.73 + .16 * sin(i)),
                          z + h * (zf + tilt * cos(b) + .10 * sin(l * 2.4 + i))),
                         t * (.66 + .17 * cos(b - 1) + .18 * zf), None)
            if k:
                s.join(len(s.co) - 12, 6)
    for i in range(49):
        a = i * 2.399963 + r.uniform(-.08, .08)
        u = 1069 + r.uniform(-8, 48)
        x, y = u * cos(a), u * sin(a)
        w = r.uniform(2.2, 8.6)
        z = low(x, y) + r.uniform(-.5, .61)
        for k, (rad, zf) in enumerate([(1.06, -.25), (1, .22), (.83, .56), (.40, .83)]):
            for l in range(7):
                b = a * 5 + l * TAU / 7 + .14 * sin(l + i)
                rr = w * rad * (1 + .22 * sin(l * 2.36 + i))
                s.vertex((x + rr * cos(b), y + rr * sin(b), z + w * zf * .72 + 1.25 * sin(l + i)),
                         color(r.choice(['676457', '5a5e55', '7a7565', '6c6d60'])) *
                         (.51 + .19 * cos(b) + .20 * zf), None)
            if k:
                s.join(len(s.co) - 14, 7)

    # Dry, loose tufts. Blade triangles rise from the soil by 3 to 9 cm, with
    # occasional coherent peripheral clumps rather than decal-like circles.
    for i in range(3950):
        clump = r.random() < .26
        a = r.random() * TAU
        u = 62 + 1080 * sqrt(r.random())
        px0 = u * cos(a) + 3 * sin(a * 17)
        py0 = u * sin(a) - 3 * cos(a * 11)
        for m in range(3 if clump else 1):
            x = px0 + r.uniform(-8.1, 8.1)
            y = py0 + r.uniform(-8.1, 8.1)
            if u < 110 or scar(x,y)>.44 and r.random()<.87:
                continue
            z = max(-.98, low(x, y))
            height = r.uniform(5,15) if i % 7 else r.uniform(12,25)
            if m == 1:
                height *= .77
            for k in range(r.randint(2, 5)):
                b = r.random() * TAU
                w = r.uniform(1.02, 2.5) * (height / 7)
                px, py = x + r.uniform(-2.4, 2.4), y + r.uniform(-2.4, 2.4)
                if math.hypot(px, py) > 1116:
                    px, py = x, y
                dx, dy = w * cos(b), w * sin(b)
                if math.hypot(px + dx, py + dy) > 1120:
                    dx, dy = dx / 3, dy / 3
                w0 = color(r.choice(['59613a', '6d7442', '4a5f38', '797d4c', '414e32']))
                t = w0 * r.uniform(.86, 1.09)
                ii = len(s.co)
                s.vertex((px - dx, py - dy, z), t * .52, None)
                s.vertex((px + dx, py + dy, z), t * .86, None)
                s.vertex((px + cos(b) * height * .35, py + sin(b) * height * .34, z + height),
                         t * 1.18, None)
                s.tris.append((ii, ii + 1, ii + 2))

    # Deliberately small, widely spaced flowers, in a few colours and not
    # visible as round dots from a distance.
    patches = [(215, 650), (134, 923), (325, 903), (487, 671), (180, 772),
               (418, 565), (282, 628), (488, 870), (65, 925), (345, 726)]
    for i in range(58):
        a, u = r.choice(patches)
        a += r.uniform(-.041, .041)
        u += r.uniform(-30, 30)
        x, y = cos(a) * u, sin(a) * u
        if clearing(a, u):
            continue
        if (u > 925 and cos(a) * u > 0) or (u > 940):  # open outer meadow only
            u -= 134
            x, y = u * cos(a), u * sin(a)
        z = max(-.93, low(x, y)) + r.uniform(3.6, 6.4)
        w = r.uniform(1, 1.43)
        b = r.random() * TAU
        t = color(r.choice(['c0b9b9', 'dbd2b8', 'aeaea8', 'd9cdbb', 'bca28c']))
        if math.hypot(x, y) + 1.44 > 1119:
            x, y = x * .82, y * .82
        for k in range(4):
            payload = [(-.28, .74, .14), (0, 1.05, -.08), (-.35, .93, -.44), (-.25, .76, .01)]
            tipx = x + cos(b) * payload[k][0] * w - sin(b) * payload[k][2] * w
            tipy = y + sin(b) * payload[k][0] * w + cos(b) * payload[k][2] * w
            s.vertex((x, y, z), t * .71, None)
            s.vertex((tipx, tipy, z + payload[k][1] * w * .28), t * payload[k][1], None)
            s.vertex((x + cos(b) * w * .49 * payload[k][0] + sin(b) * payload[k][2] * w,
                      y + sin(b) * w * .49 * payload[k][0] - cos(b) * payload[k][2] * w,
                      z + payload[k][1] * w * .32), t * .86, None)
            s.tris.append((len(s.co) - 3, len(s.co) - 2, len(s.co) - 1))
        stem_t = color('666f40')
        ww = .39
        for k in range(3):
            q = k * TAU / 3 + .13
            x0, y0, x1, y1 = -sin(q) * ww, cos(q) * ww, sin(q) * ww, -cos(q) * ww
            ii = len(s.co)
            s.vertex((x + x0, y + y0, z - 7.5), stem_t * .73, None)
            s.vertex((x + x1, y + y1, z - 7.5), stem_t * .73, None)
            s.vertex((x + x1 * .65, y + y1 * .65, z - .04), stem_t, None)
            s.tris.append((ii, ii + 1, ii + 2))


if __name__ == '__main__':
    sc = reset()
    obj = build(fen)
    obj.data.calc_loop_triangles()
    print(obj.name, len(obj.data.loop_triangles), flush=True)
    assert len(obj.data.loop_triangles) < 105000
    focus(obj)
    (ART / 'Camp').mkdir(exist_ok=True, parents=True)
    fbx(ART / 'Camp' / 'SM_fen.fbx')
