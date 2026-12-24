"""Nordic spruce for the camp, Blender 4.5. Centimetres, Z up, vertex colour only."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from camp import *
import math


def spruce(s, r):
    # Crooked old trunk with exposed root buttress, cut-ring top.
    trunk = [(0, 0, -9), (-3, 1, 80), (-2, 4, 190), (2, 6, 310), (4, 5, 420), (3, 4, 465)]
    bark = ['4d3b2c', '5e4834', '46392f', '6b5946', '51402d', '736251']
    for i in range(7):
        for k in range(12):
            a = k * TAU / 12 + i * .31
            z = [0, 52, 120, 195, 275, 355, 426][i]
            rr = max(3.6, 19 - z * .033) + r.uniform(.7, 2.1)
            c = color(bark[(k + i) % 6]) * r.uniform(.68, 1.24)
            s.vertex((rr * cos(a), rr * sin(a), z + r.uniform(-7, 7)), c, None)
        if i:
            s.join(len(s.co) - 24, 12)
    s.line(trunk, [19, 14, 11, 8.5, 5.5, 3.5], color('4d3b2c'), sides=10)
    for i in range(6):
        a = i * TAU / 6 + .2
        x = 19 * cos(a); y = 19 * sin(a)
        s.line([(x, y, 15), (x * 1.2, y * 1.2, -2), (x * 1.7, y * 1.7, -8), (x * 2.1, y * 2.1, -9)],
               [6, 7, 3, .6], color(r.choice(['4f3b2b', '654c36', '3e3128'])), sides=5)
    for i in range(12):
        a = TAU * i / 12
        x = 3 * cos(a); y = 1 + 3 * sin(a)
        s.line([(x, y, 465), (x * .91, y * .91, 466), (x * .42, y * .42, 466.5)],
               [2.2, 2.3, .4], color(r.choice(['a38762', '8d7250', 'b59a75'])), sides=5)
    # Bark fissure plates: long triangular ridges up the bole.
    for i in range(42):
        h = 4 + 10 * i * .94
        a = i * 2.37
        rad = 18.7 - h * .033
        w = r.uniform(3.5, 7)
        pts = []
        for j in range(4):
            q = h + r.uniform(8, 17)
            rr = max(3, 18.7 - q * .033)
            aa = a + r.uniform(-.3, .3)
            pts.append((rr * cos(aa), rr * sin(aa), q))
        s.line(pts, [w, w * .8, w * .45, .1], color(r.choice(bark)) * r.uniform(.7, 1.2), sides=3)
    # Exposed root flares bending out into the forest floor.
    for i in range(7):
        a = i * TAU / 7 + .21
        d = r.uniform(18, 26)
        pts = [(0, 0, -9), (d * .55 * cos(a) + r.uniform(-2, 2), d * .55 * sin(a) + r.uniform(-2, 2), -4),
               (d * cos(a), d * sin(a), -7), (d * 1.35 * cos(a), d * 1.35 * sin(a), -9)]
        s.line(pts, [5.5, 4.4, 2.7, .4], color(r.choice(['3e3025', '51402e', '443527'])), sides=5)
    # Branches, wheeling round the bole; short near the top, longest below, drooping at the tip.
    for k in range(63):
        f = k / 62
        h = 84 + 378 * f
        u = k * 2.399963  # golden angle keeps whorls open
        L = (12 + 76 * (1 - f) ** .74) * r.uniform(.72, 1.16)
        droop = L * r.uniform(.24, .54)
        lean = r.uniform(-.28, .28) * L
        b0 = V((4 * cos(u), 4 * sin(u), h))
        bm = V((L * .56 * cos(u) + lean, L * .56 * sin(u) + lean, h - droop * .34))
        tip = V((L * cos(u), L * sin(u), h - droop))
        bt = color(r.choice(['4a3325', '5a3e2a', '6b4c33'])) * (1 - f * .4)
        s.line([b0, bm, bm.lerp(tip, .55), tip], [2.1, 1.5, .9, .15], bt, sides=4)
        # Foliage sleeves: inward-facing branchlets, each hung with flat needle fans.
        m = 3 if L < 50 else 4
        for q in range(m):
            t = (q + 1) / (m + 1)
            base = b0.lerp(bm,2*t) if t<.5 else bm.lerp(tip,2*t-1)
            for side in (-1, 1):
                aa = u + side * r.uniform(.55, 1.05)
                d = V((cos(aa), sin(aa), -r.uniform(.15, .55)))
                b = color(r.choice(['1f3024', '253a29', '2a402c', '31452f'])) * (.89 + f * .94)
                # Hanging sprays folded along the central vein. Broad surfaces hold up at headset distance.
                span = L * r.uniform(.34, .57)
                across=V((-sin(aa),cos(aa),0))
                outer=base+d*span
                width=(5+span*.18)*r.uniform(.71,1.19)
                a0=len(s.co)
                for v in range(7):
                    t0=v/6
                    c=base.lerp(outer,t0)
                    c.z-=span*.43*t0**1.5
                    w=width*(1.-.94*t0**2)*(.8 if v%2 else 1.45)
                    tone=b*r.uniform(.75,1.35)*(.63+.74*t0)
                    s.vertex(c+across*w+V((0,0,-w*1.02)),tone*.73,None)
                    s.vertex(c,tone*1.16,None)
                    s.vertex(c-across*w+V((0,0,-w*1.34)),tone*.89,None)
                    if v:s.join(len(s.co)-6,3,False)
    # Terminal leader: narrow spear of needles so the silhouette closes without a cone.
    for j in range(6):
        z = 428 + j * 7
        k = len(s.co)
        w = 9 - j * 1.35
        s.vertex((3 + r.uniform(-1, 1), 4 + r.uniform(-1, 1), z), color('2b3e2b'), None)
        s.vertex((w, 0, z - 5), color('4b5d3f'), None)
        s.vertex((-w, 0, z - 4), color('273a29'), None)
        s.tris.append((k, k + 1, k + 2))
        k = len(s.co)
        s.vertex((3, 4, z + 6), color('506442'), None)
        s.vertex((r.uniform(-1, 1), w, z - 3), color('354a33'), None)
        s.vertex((r.uniform(-1, 1), -w, z - 2), color('243726'), None)
        s.tris.append((k, k + 1, k + 2))


if __name__ == '__main__':
    reset()
    obj = build(spruce)
    obj.name = 'SM_spruce'
    obj.data.name = 'SM_spruce'
    (ART / 'Camp').mkdir(parents=True, exist_ok=True)
    focus(obj)
    obj.data.calc_loop_triangles()
    print('Spruce',len(obj.data.loop_triangles),flush=True)
    assert len(obj.data.loop_triangles) < 18000
    fbx(ART / 'Camp' / 'SM_spruce.fbx')
