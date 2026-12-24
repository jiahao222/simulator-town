"""Three grounded wonder reactions for the northern residents.

Blender 4.5 pose library, built on the same armature and body conventions as
Tools/characters.py. X is across the shoulders, -Y is forward and Z is up.
No scene, actions, files or export are touched here.
"""
from characters import *

# Reaction lengths in frames at 30 fps (the last frame equals the first).
RESPONSES = {'Shelter': 78, 'Flinch': 54, 'Salute': 84}


def response_pose(rig, bones, H, clip, u):
    """Pose rig at reaction progress u in [0, 1].

    The lower body is solved with pelvis displacement and two-bone leg IK
    against the floor, exactly as in characters.pose; the upper body is driven
    by local rotations about rest-space axes, and only the pelvis is moved.
    Every channel is a function of sin(q) or smooth windows that vanish at
    q=0 and q=TAU, so u=0 and u=1 give the identical pose.
    """
    if clip not in RESPONSES:
        raise ValueError('Unknown wonder reaction: %r' % (clip,))

    q = TAU * max(0.0, min(1.0, u))

    def window(a, b, c, d):
        return smooth(a, b, q) * (1.0 - smooth(c, d, q))

    if clip == 'Shelter':
        # Lift face into the rain, right palm open to catch it, left hand up to
        # the brow, then settle back down.
        enter = window(0.0, 0.95, 5.25, TAU)
        lift = window(0.25, 1.45, 4.7, 5.9)
        sway = sin(q) * enter
        glance = sin(q * 2.0) * window(0.6, 1.55, 4.7, 5.75)
        bow, crouch, twist, lean = (0.16 * enter + 0.025 * sway, 0.045 * enter,
                                    -0.07 * enter + 0.025 * sway, 0.045 * enter + 0.02 * sway)
    elif clip == 'Flinch':
        # Thunder from ahead: knees give, shoulders hunch and hands guard the
        # head while the eyes snap toward the far ridge on either side.
        enter = window(0.0, 0.62, 4.95, TAU)
        lift = window(0.12, 0.9, 4.4, 5.55)
        sway = sin(q) * enter
        glance = (window(0.45, 1.55, 3.55, 4.85) - window(2.0, 2.95, 4.2, 5.45)) * enter
        bow, crouch, twist, lean = (0.42 * enter + 0.07 * sin(q) * enter, 0.125 * enter,
                                    -0.26 * enter + 0.05 * sway, -0.12 * enter + 0.045 * sway)
    else:
        # Gratitude: right palm to the heart, head bowed, left knee lowered and
        # the upper body dips into a kneel; rises smoothly out of it.
        enter = window(0.0, 1.05, 4.95, TAU)
        lift = window(0.3, 1.35, 4.75, 5.85)
        sway = sin(q) * enter
        glance = sin(q * 2.0) * window(0.7, 1.6, 4.6, 5.5)
        bow, crouch, twist, lean = (0.52 * enter + 0.035 * sin(q) * enter, 0.155 * enter,
                                    -0.11 * enter + 0.02 * sway, 0.05 * enter + 0.018 * sway)

    # In-place trunk: pelvis slides forward and down as the torso folds.
    root = V((0.004 * sway, 0.052 * bow + 0.022 * crouch, -0.015 - .66 * crouch))
    delta = {'root': Q(), 'pelvis': rz(twist * 0.65) @ rx(0.024 * enter)}
    delta['spine'] = (delta['pelvis'] @ rz(twist * 0.35) @ ry(lean) @
                      rx(0.18 * bow + 0.06 * crouch))
    delta['chest'] = (delta['spine'] @ rz(-twist * 0.48) @ ry(lean * 0.55) @
                      rx(0.22 * bow + 0.09 * crouch))

    # Head: rest-space +rx is a forward nod, -rx looks up; +rz turns to the right.
    if clip == 'Shelter':
        delta['neck'] = delta['chest'] @ rz(-0.04 * enter) @ rx(-0.26 * enter)
        delta['head'] = (delta['neck'] @ rz(0.13 * glance) @ rx(-0.38 * enter) @
                         ry(0.055 * glance))
    elif clip == 'Flinch':
        delta['neck'] = delta['chest'] @ rx(0.25 * enter) @ ry(0.12 * enter)
        delta['head'] = (delta['neck'] @ rz(0.46 * glance) @ rx(0.08 * enter) @
                         ry(-0.15 * enter - 0.06 * glance))
    else:
        delta['neck'] = delta['chest'] @ rx(0.17 * enter)
        delta['head'] = delta['neck'] @ rz(0.04 * glance) @ rx(0.28 * enter) @ ry(0.03 * glance)

    def ik(upper, lower, origin, goal, pole):
        # Two-bone analytic IK, same construction as characters.pose.
        first = bones[upper][1] - bones[upper][0]
        second = bones[lower][1] - bones[lower][0]
        a = first.length
        b = second.length
        D = goal - origin
        d = min(D.length, a + b - 0.00012)
        direction = D.normalized()
        along = (a * a + d * d - b * b) / (2.0 * d)
        across = sqrt(max(0.0, a * a - along * along))
        bend = V(pole) - direction * direction.dot(V(pole))
        link = direction * along + bend.normalized() * across
        delta[upper] = first.rotation_difference(link)
        free = delta[upper] @ second
        delta[lower] = free.rotation_difference(direction * d - link) @ delta[upper]

    cen = bones['pelvis'][0] + root
    trunk = cen + delta['pelvis'] @ (bones['spine'][0] - bones['pelvis'][0])
    chest = trunk + delta['spine'] @ (bones['chest'][0] - bones['spine'][0])

    for s, k in [(-1, '_r'), (1, '_l')]:
        hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])
        shoulder = chest + delta['chest'] @ (bones['upperarm' + k][0] - bones['chest'][0])

        # Feet stay planted on the floor; the knee drop comes from the pelvis.
        if clip == 'Salute':
            # Left leg steps slightly forward and takes the weight, right leg
            # trails and folds under as the body sinks.
            if s < 0:
                foot = V((-0.074, 0.022 + 0.018 * enter, 0.058))
                heel = 0.0
            else:
                foot = V((0.074, -0.058 - 0.040 * enter, 0.058))
                heel = enter
        elif clip == 'Flinch':
            foot = V((s * (0.072 + 0.008 * enter), 0.014 + 0.020 * enter, 0.058))
            heel = 0.5 * enter
        else:
            foot = V((s * (0.070 + 0.004 * enter), 0.014 + 0.016 * enter, 0.058))
            heel = 0.25 * enter
        ik('thigh' + k, 'calf' + k, hip, foot, (s * 0.22, -1.0, 0.07))
        delta['foot' + k] = rz(s * 0.025) @ rx(-0.30 * heel) @ ry(-s * 0.03 * enter)
        delta['toe' + k] = delta['foot' + k] @ rx(0.22 * heel)
        delta['clavicle' + k] = delta['chest'] @ rz(s * twist * 0.05)

        # Calculate finger, palm and grip rotations relative to the solved forearm.
        delta['forearm' + k] = Q()
        # Wrist targets are shoulder-relative so the arms ride the trunk, then
        # solved with the same arm IK; poles push elbows back and outward.
        if clip == 'Shelter':
            if s < 0:
                wrist = shoulder + V((s * (0.082 + 0.018 * enter), -0.158 - 0.025 * enter,
                                      -0.188 + 0.425 * lift))
                pole = (-0.55, 0.45, -0.42)
                delta['hand' + k] = (delta['forearm' + k] @ rx(-0.74 * lift) @
                                     ry(-0.34 * lift) @ rz(s * 0.08 * lift))
            else:
                wrist = shoulder + V((s * (0.052 - 0.008 * enter), -0.096 - 0.022 * enter,
                                      -0.208 + 0.402 * lift))
                pole = (0.62, 0.32, -0.46)
                delta['hand' + k] = (delta['forearm' + k] @ rx(-0.48 * lift) @
                                     ry(0.42 * lift) @ rz(s * 0.14 * lift))
            delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.08 - 0.05 * lift))
            delta['grip' + k] = delta['hand' + k] @ rz(-s * 0.22 * lift)
        elif clip == 'Flinch':
            if s < 0:
                wrist = shoulder + V((s * (0.058 + 0.012 * enter), -0.078 - 0.03 * enter,
                                      -0.215 + 0.392 * lift))
                pole = (-0.68, -0.12, -0.3)
                delta['hand' + k] = (delta['forearm' + k] @ rx(-0.92 * lift) @
                                     ry(-0.5 * lift) @ rz(0.32 * lift))
                delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.16 + 0.6 * lift))
            else:
                wrist = shoulder + V((s * (0.052 + 0.008 * enter), -0.089 - 0.025 * enter,
                                      -0.198 + 0.398 * lift))
                pole = (0.7, -0.1, -0.26)
                delta['hand' + k] = (delta['forearm' + k] @ rx(-0.82 * lift) @
                                     ry(0.46 * lift) @ rz(0.28 * lift))
                delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.16 + 0.55 * lift))
            delta['grip' + k] = delta['hand' + k] @ rz(-s * 0.1 * lift)
        else:
            if s < 0:
                wrist = shoulder + V((-0.054 + 0.146 * enter, -0.055 - 0.081 * enter,
                                      -0.235 + 0.16 * lift))
                pole = (-0.42, -0.6, -0.68)
                delta['hand' + k] = (delta['forearm' + k] @ rx(-0.3 * lift) @
                                     ry(0.86 * lift) @ rz(0.58 * lift))
                delta['fingers' + k] = delta['hand' + k] @ rz(-s * 0.08 * lift)
            else:
                wrist = shoulder + V((s * (0.035 + 0.02 * enter), -0.086 - 0.03 * enter,
                                      -0.235 + 0.02 * lift))
                pole = (0.56, 0.2, -0.56)
                delta['hand' + k] = delta['forearm' + k] @ ry(s * 0.06 * lift)
                delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.2 + 0.34 * lift))
            delta['grip' + k] = delta['hand' + k] @ rz(-s * 0.15 * lift)

        ik('upperarm' + k, 'forearm' + k, shoulder, wrist, pole)
        for part in ('hand','fingers','grip'):
            delta[part+k] = delta['forearm'+k] @ delta[part+k]

    # Local rotation conversion, matching characters.pose exactly.
    for name, (_, _, par) in bones.items():
        pb = rig.pose.bones[name]
        r = pb.bone.matrix_local.to_quaternion()
        parent = delta[par] if par else Q()
        result = r.inverted() @ parent.inverted() @ delta[name] @ r
        if result.dot(pb.rotation_quaternion) < 0:
            result.negate()
        pb.rotation_quaternion = result
        if name == 'pelvis':
            pb.location = r.inverted() @ (root * H)
