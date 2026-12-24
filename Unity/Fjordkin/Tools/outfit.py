"""霜湾游群写实史前北欧工匠服饰细节增强模块。

仅对外暴露 refine(surface, woman, lod)，在 characters.py 的 outfit() 返回前调用。
所有坐标均按身高归一化（女 168 / 男 181，+X 左肩、-Y 正面、+Z 向上），
仅复用现有 Surface 几何方法、骨骼名称与色彩体系，不创建新材质、不动动画。
"""
import math as _math
import random as _random
from math import cos as _cos, pi as _pi, sin as _sin
from mathutils import Vector as _V

__all__ = ['refine']

_TAU = 2.0 * _pi

# 沿用 characters.py 现有色板
_EARTH = ('b9aa92', '726252', '887464', '645447', '7c7468', 'c9bca9', '948476')
_CREAM = 'd0b184'
_LINEN = 'b9aa92'
_LINEN_LIGHT = 'c9bca9'
_LEATHER = '523823'
_DARK_EDGE = '281910'
_MID_HIDE = '473428'

# 实测归一化躯干 16 方位径向包络表（0=正面 -Y，pi/2=+X 左侧，pi=背面，3pi/2=-X 右侧）
# 由 Intermediate/Geometry/{Eira,Finn}_0.glb 按身高归一化提取，规避肩胛角与胸廓穿模
_TORSO_YC_WOMAN = -0.005
_TORSO_RAD_WOMAN = (
    (0.640, (0.076, 0.076, 0.083, 0.083, 0.079, 0.074, 0.058, 0.057, 0.046, 0.055, 0.057, 0.072, 0.077, 0.078, 0.079, 0.079)),
    (0.670, (0.077, 0.083, 0.084, 0.083, 0.078, 0.077, 0.072, 0.065, 0.054, 0.064, 0.068, 0.075, 0.077, 0.084, 0.084, 0.084)),
    (0.700, (0.082, 0.087, 0.089, 0.088, 0.092, 0.092, 0.087, 0.070, 0.060, 0.072, 0.085, 0.089, 0.089, 0.087, 0.090, 0.090)),
    (0.730, (0.077, 0.088, 0.088, 0.102, 0.117, 0.119, 0.119, 0.080, 0.067, 0.079, 0.118, 0.123, 0.114, 0.102, 0.088, 0.085)),
    (0.760, (0.054, 0.058, 0.075, 0.112, 0.112, 0.126, 0.126, 0.085, 0.065, 0.085, 0.123, 0.123, 0.110, 0.110, 0.080, 0.060)),
    (0.790, (0.030, 0.031, 0.039, 0.088, 0.117, 0.121, 0.119, 0.070, 0.059, 0.071, 0.120, 0.121, 0.117, 0.089, 0.039, 0.030)),
    (0.810, (0.019, 0.019, 0.027, 0.038, 0.113, 0.113, 0.099, 0.060, 0.051, 0.057, 0.086, 0.113, 0.113, 0.031, 0.024, 0.019)),
)

_TORSO_YC_MAN = 0.008
_TORSO_RAD_MAN = (
    (0.640, (0.092, 0.098, 0.102, 0.102, 0.101, 0.099, 0.091, 0.076, 0.075, 0.079, 0.091, 0.095, 0.099, 0.099, 0.093, 0.093)),
    (0.670, (0.088, 0.093, 0.103, 0.107, 0.113, 0.113, 0.109, 0.087, 0.071, 0.084, 0.105, 0.110, 0.109, 0.106, 0.094, 0.090)),
    (0.700, (0.087, 0.091, 0.105, 0.117, 0.134, 0.134, 0.124, 0.096, 0.076, 0.095, 0.127, 0.136, 0.136, 0.118, 0.101, 0.090)),
    (0.730, (0.078, 0.087, 0.107, 0.132, 0.132, 0.146, 0.146, 0.101, 0.081, 0.101, 0.144, 0.144, 0.129, 0.129, 0.105, 0.084)),
    (0.760, (0.065, 0.075, 0.100, 0.131, 0.131, 0.148, 0.148, 0.098, 0.080, 0.100, 0.145, 0.145, 0.132, 0.132, 0.090, 0.072)),
    (0.790, (0.035, 0.052, 0.073, 0.132, 0.132, 0.144, 0.137, 0.087, 0.071, 0.086, 0.133, 0.143, 0.132, 0.132, 0.074, 0.049)),
    (0.810, (0.065, 0.062, 0.046, 0.127, 0.137, 0.137, 0.114, 0.072, 0.061, 0.072, 0.110, 0.137, 0.137, 0.131, 0.047, 0.063)),
)

# 实测 z=0.505..0.535 腰胯 16 方位最大半径（规避右胯扫描凸起穿模）
_WAIST_RAD_WOMAN = (
    0.079, 0.085, 0.094, 0.102, 0.105, 0.101, 0.095, 0.086,
    0.078, 0.086, 0.092, 0.104, 0.105, 0.118, 0.119, 0.082,
)
_WAIST_RAD_MAN = (
    0.079, 0.086, 0.093, 0.103, 0.107, 0.105, 0.097, 0.086,
    0.078, 0.086, 0.094, 0.095, 0.096, 0.125, 0.124, 0.081,
)

# 实测前臂护腕区段：(x_abs, yc, zc, ry, rz)
_ARM_WOMAN = (
    (0.285, 0.026, 0.768, 0.0185, 0.0190),
    (0.295, 0.026, 0.767, 0.0175, 0.0175),
    (0.305, 0.026, 0.768, 0.0165, 0.0165),
    (0.315, 0.026, 0.768, 0.0160, 0.0155),
    (0.325, 0.026, 0.768, 0.0155, 0.0145),
)
_ARM_MAN = (
    (0.300, 0.022, 0.768, 0.0250, 0.0250),
    (0.312, 0.021, 0.769, 0.0235, 0.0235),
    (0.324, 0.020, 0.770, 0.0225, 0.0215),
    (0.336, 0.018, 0.771, 0.0215, 0.0195),
    (0.348, 0.016, 0.772, 0.0205, 0.0175),
)


def _lin(hex_str):
    """按与 characters.color() 一致的公式将 sRGB 十六进制转为线性 RGB。"""
    return _V(tuple(
        ((int(hex_str[i:i + 2], 16) / 255.0 + 0.055) / 1.055) ** 2.4
        for i in (0, 2, 4)
    ))


def _clamp01(v):
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def _smooth(a, b, v):
    x = _clamp01((v - a) / (b - a))
    return x * x * (3.0 - 2.0 * x)


def _lerp(a, b, t):
    return a + (b - a) * t


def _interp_rows(table, key):
    if key <= table[0][0]:
        return table[0][1:]
    if key >= table[-1][0]:
        return table[-1][1:]
    for i in range(len(table) - 1):
        k0 = table[i][0]
        k1 = table[i + 1][0]
        if k0 <= key <= k1:
            t = (key - k0) / (k1 - k0)
            return tuple(_lerp(a, b, t) for a, b in zip(table[i][1:], table[i + 1][1:]))
    return table[-1][1:]


def _sample_polar(radii, angle, blend_nbr=0.35):
    cnt = len(radii)
    f = (angle % _TAU) / _TAU * cnt
    i0 = int(_math.floor(f)) % cnt
    i1 = (i0 + 1) % cnt
    t = f - _math.floor(f)
    r = _lerp(radii[i0], radii[i1], t)
    r_nbr = max(radii[(i0 - 1) % cnt], radii[i0], radii[i1], radii[(i1 + 1) % cnt])
    return _lerp(r, r_nbr, blend_nbr)


def _torso_radius(woman, angle, z):
    table = _TORSO_RAD_WOMAN if woman else _TORSO_RAD_MAN
    if z <= table[0][0]:
        return _sample_polar(table[0][1], angle, 0.30)
    if z >= table[-1][0]:
        return _sample_polar(table[-1][1], angle, 0.30)
    for i in range(len(table) - 1):
        z0, rad0 = table[i]
        z1, rad1 = table[i + 1]
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0)
            r0 = _sample_polar(rad0, angle, 0.30)
            r1 = _sample_polar(rad1, angle, 0.30)
            # 肩部过渡区偏保守取包络，防止曲面在两采样层之间内陷
            return max(_lerp(r0, r1, t), 0.55 * r0 + 0.45 * r1 if z > 0.72 else 0.0)
    return _sample_polar(table[-1][1], angle, 0.30)


def _torso_point(woman, angle, z, clearance):
    """按实测 16 方位躯干包络表采样外表面点与径向外法线。"""
    yc = _TORSO_YC_WOMAN if woman else _TORSO_YC_MAN
    r = _torso_radius(woman, angle, z) + clearance
    sa = _sin(angle)
    ca = _cos(angle)
    x = sa * r
    y = yc - ca * r
    # 数值差分估算局部切向法线
    da = 0.10
    r_p = _torso_radius(woman, angle + da, z) + clearance
    r_m = _torso_radius(woman, angle - da, z) + clearance
    tx = _sin(angle + da) * r_p - _sin(angle - da) * r_m
    ty = -_cos(angle + da) * r_p + _cos(angle - da) * r_m
    n = _V((-ty, tx, 0.12 * max(r, 0.05)))
    if n.length < 1e-6 or n.x * sa + n.y * (-ca) < 0.0:
        n = _V((sa, -ca, 0.12))
    return _V((x, y, z)), n.normalized()


def _waist_point(woman, angle, z, clearance):
    """采样腰胯 16 方位实测半径包络（规避右胯扫描凸起穿模）。"""
    radii = _WAIST_RAD_WOMAN if woman else _WAIST_RAD_MAN
    r = _sample_polar(radii, angle, 0.45) + clearance
    sa = _sin(angle)
    ca = _cos(angle)
    return _V((sa * r, -0.007 - ca * r, z)), _V((sa, -ca, 0.0))


def _arm_point(woman, sign, x_abs, angle, clearance):
    """采样前臂横截面外表面点与径向外法线（angle=0 朝 -Y 前侧，pi/2 朝 +Z 上侧）。"""
    table = _ARM_WOMAN if woman else _ARM_MAN
    yc, zc, ry, rz = _interp_rows(table, x_abs)
    ca = _cos(angle)
    sa = _sin(angle)
    y = yc - ca * (ry + clearance)
    z = zc + sa * (rz + clearance)
    n = _V((0.0, -ca / max(ry, 1e-4), sa / max(rz, 1e-4))).normalized()
    return _V((sign * x_abs, y, z)), n


def _strand(surface, path, radii, normal, tint, bone):
    """三棱折面毛束，沿用 characters.py 领毛受光特征。"""
    n_vec = normal.normalized()
    last = len(path) - 1
    for j, center in enumerate(path):
        c_pos = _V(center)
        prev_p = _V(path[max(0, j - 1)])
        next_p = _V(path[min(last, j + 1)])
        bend = next_p - prev_p
        if bend.length < 1e-6:
            bend = _V((0.0, 0.0, -1.0))
        t = bend.cross(n_vec)
        if t.length < 1e-6:
            t = _V((1.0, 0.0, 0.0))
        else:
            t.normalize()
        col = tint * (0.24 + 0.78 * (j / max(last, 1)) ** 0.85)
        start = len(surface.co)
        surface.vertex(c_pos - t * radii[j], col * 0.64, bone)
        surface.vertex(c_pos + n_vec * (radii[j] * 0.72), col, bone)
        surface.vertex(c_pos + t * radii[j], col * 0.84, bone)
        if j:
            surface.join(start - 3, 3, False)


def _stitch_dash(surface, p0, p1, radius, hex_col, bone, sides=3):
    """单段手工筋线/亚麻明缝针脚。"""
    if (p1 - p0).length < 1e-5:
        return
    surface.line([p0, p1], [radius, radius], hex_col, bone, sides=sides)


def _pelt_hem_z(a, dom, woman):
    """不对称肩披下摆高度函数：主侧（女左/男右）斜垂更深，背侧略长于胸前。"""
    side_weight = 0.5 + 0.5 * _sin(a * dom)
    front_weight = 0.5 + 0.5 * _cos(a)
    back_weight = 0.5 - 0.5 * _cos(a)
    base = 0.764 if woman else 0.758
    drop_front = (0.066 if woman else 0.072) * (side_weight ** 1.35) * (0.35 + 0.65 * front_weight)
    drop_back = (0.090 if woman else 0.096) * (side_weight ** 1.25) * (0.30 + 0.70 * back_weight)
    notch = 0.010 * _sin(5.0 * a * dom + 0.8) + 0.005 * _cos(9.0 * a)
    return base - max(drop_front, drop_back) + notch * side_weight


def _add_asymmetric_pelt(surface, woman, lod, rng):
    """添加不对称肩部兽皮披片、折边与克制毛皮碎束（绑定 chest）。"""
    dom = 1.0 if woman else -1.0
    n_arc = 26 if lod == 0 else 16
    a_start = dom * (-0.54 * _pi)
    a_end = dom * (1.48 * _pi)
    rows_t = (0.0, 0.44, 0.86, 1.0) if lod == 0 else (0.0, 0.58, 1.0)
    base_col = _lin('473428' if woman else '382619')
    rim_col = _lin(_DARK_EDGE)
    inner_col = _lin('281910')
    z_top_base = 0.798 if woman else 0.794

    hem_pts = []
    hem_norms = []
    prev = None
    for r_idx, t in enumerate(rows_t):
        cur = len(surface.co)
        for i in range(n_arc):
            u = i / (n_arc - 1)
            a = _lerp(a_start, a_end, u)
            z_hem = _pelt_hem_z(a, dom, woman)
            z_top = z_top_base - 0.008 * (0.5 - 0.5 * _sin(a * dom))
            z = _lerp(z_top, z_hem, min(t, 1.0))
            end_taper = _smooth(0.0, 0.14, u) * _smooth(0.0, 0.14, 1.0 - u)
            if r_idx == len(rows_t) - 1:
                clr = 0.0080
                z += 0.0022
                col = inner_col
            else:
                clr = (0.0084 + 0.0052 * t) * (0.86 + 0.14 * end_taper)
                shade = 0.80 + 0.20 * _sin(u * 13.0 + r_idx * 0.9)
                mix = 0.35 + 0.65 * (1.0 - t)
                col = _V((
                    _lerp(rim_col[0], base_col[0], mix),
                    _lerp(rim_col[1], base_col[1], mix),
                    _lerp(rim_col[2], base_col[2], mix),
                )) * shade
            p, nrm = _torso_point(woman, a, z, clr)
            surface.vertex(p, col, 'chest')
            if r_idx == len(rows_t) - 2:
                hem_pts.append(p)
                hem_norms.append(nrm)
        if prev is not None:
            surface.join(prev, n_arc, False)
        prev = cur

    # LOD0 在主肩叠一层小巧切角生皮补片，增强写实剪影层次
    if lod == 0:
        sub_n = 10
        sub_a0 = dom * (0.18 * _pi)
        sub_a1 = dom * (0.86 * _pi)
        sub_col = _lin('5b3d27' if woman else '4a3120')
        sub_prev = None
        for r_idx, t in enumerate((0.0, 0.80, 1.0)):
            cur = len(surface.co)
            for i in range(sub_n):
                u = i / (sub_n - 1)
                a = _lerp(sub_a0, sub_a1, u)
                z_top = z_top_base - 0.003
                z_bot = (0.742 if woman else 0.735) - 0.020 * _sin(u * _pi) + 0.005 * _cos(u * 9.0)
                z = _lerp(z_top, z_bot, min(t, 1.0))
                clr = 0.0065 if r_idx == 2 else (0.0110 + 0.0036 * t)
                if r_idx == 2:
                    z += 0.0018
                p, _ = _torso_point(woman, a, z, clr)
                shade = 0.82 + 0.18 * _cos(u * 7.0 + r_idx)
                surface.vertex(p, sub_col * shade, 'chest')
            if sub_prev is not None:
                surface.join(sub_prev, sub_n, False)
            sub_prev = cur

    # 下摆克制的毛皮碎束（三点两段折面束，每束 8 三角形）
    fur_count = 178 if lod == 0 else 36
    fur_width = 0.0031 if lod == 0 else 0.0060
    for i in range(fur_count):
        u = (i + rng.uniform(0.1, 0.9)) / fur_count
        idx_f = u * (n_arc - 1)
        i0 = min(n_arc - 2, int(idx_f))
        ft = idx_f - i0
        p0 = hem_pts[i0].lerp(hem_pts[i0 + 1], ft)
        n0 = hem_norms[i0].lerp(hem_norms[i0 + 1], ft).normalized()
        a = _lerp(a_start, a_end, u)
        side_w = 0.5 + 0.5 * _sin(a * dom)
        length = rng.uniform(0.015, 0.030) * (0.55 + 0.60 * side_w)
        sway = rng.uniform(-0.005, 0.005)
        tangent = _V((0.0, 0.0, 1.0)).cross(n0)
        if tangent.length < 1e-5:
            tangent = _V((1.0, 0.0, 0.0))
        else:
            tangent.normalize()
        root = p0 + n0 * 0.0015 + _V((0.0, 0.0, rng.uniform(0.002, 0.007)))
        mid = root + n0 * 0.0050 + tangent * (sway * 0.5) + _V((0.0, 0.0, -length * 0.52))
        tip = root + n0 * (0.0035 + 0.0035 * rng.random()) + tangent * sway + _V((0.0, 0.0, -length))
        w = fur_width * rng.uniform(0.55, 1.15)
        tint = _lin(rng.choice(_EARTH)) * rng.uniform(0.42, 1.02)
        _strand(surface, (root, mid, tip), (w * 0.48, w, 0.0002), n0, tint, 'chest')

    # 主肩上沿与既有领毛衔接的少量过渡毛束
    cap_count = 54 if lod == 0 else 12
    for _ in range(cap_count):
        a = dom * rng.uniform(0.08 * _pi, 1.02 * _pi)
        z = rng.uniform(0.772, 0.798)
        p, n0 = _torso_point(woman, a, z, 0.0120)
        length = rng.uniform(0.017, 0.032)
        w = (0.0028 if lod == 0 else 0.0055) * rng.uniform(0.5, 1.05)
        tint = _lin(rng.choice(_EARTH)) * rng.uniform(0.38, 0.96)
        sway = _V((rng.uniform(-0.005, 0.005), rng.uniform(-0.004, 0.004), 0.0))
        mid = p + n0 * 0.0045 + sway * 0.5 + _V((0.0, 0.0, -length * 0.5))
        tip = p + n0 * 0.0020 + sway + _V((0.0, 0.0, -length))
        _strand(surface, (p, mid, tip), (w * 0.4, w, 0.0002), n0, tint, 'chest')

    # 沿披片下摆略内缩处的亚麻明缝
    stitch_n = 14 if lod == 0 else 6
    for i in range(stitch_n):
        u0 = 0.08 + 0.84 * (i / stitch_n)
        u1 = min(0.95, u0 + 0.022)
        a0 = _lerp(a_start, a_end, u0)
        a1 = _lerp(a_start, a_end, u1)
        z0 = _pelt_hem_z(a0, dom, woman) + 0.012
        z1 = _pelt_hem_z(a1, dom, woman) + 0.012
        p0, n0 = _torso_point(woman, a0, z0, 0.0122)
        p1, n1 = _torso_point(woman, a1, z1, 0.0122)
        _stitch_dash(surface, p0 + n0 * 0.0010, p1 + n1 * 0.0010, 0.0012, _LINEN_LIGHT, 'chest', sides=3)

    return dom


def _add_chest_strap_and_knot(surface, woman, lod, dom):
    """斜向皮革亚麻双股肩带、骨质固定别针与胸前绳结（绑定 chest，避开既有胸绳）。"""
    n_pts = 14 if lod == 0 else 10
    sides = 4 if lod == 0 else 3
    path_main = []
    path_linen = []
    for i in range(n_pts):
        u = i / (n_pts - 1)
        a = _lerp(dom * 0.34 * _pi, -dom * 1.12 * _pi, u)
        z = _lerp(0.786 if woman else 0.784, 0.658 if woman else 0.652, _smooth(0.0, 0.72, u))
        if u > 0.72:
            z += 0.026 * _smooth(0.72, 1.0, u)
        clr = 0.0138 if z > 0.74 else 0.0082
        p, nrm = _torso_point(woman, a, z, clr)
        twist = _sin(u * _TAU * (3.0 if lod == 0 else 2.0)) * 0.0020
        side_off = _V((0.0, 0.0, twist))
        path_main.append(p + side_off)
        path_linen.append(p - side_off + nrm * 0.0014)

    surface.line(path_main, [0.0027] * len(path_main), _LEATHER, 'chest', sides=sides)
    if lod == 0:
        surface.line(path_linen, [0.0018] * len(path_linen), _LINEN, 'chest', sides=3)

    # 主肩前锁骨处的骨针与亚麻绑结
    pin_a = dom * 0.24 * _pi
    pin_z = 0.752 if woman else 0.750
    pin_c, pin_n = _torso_point(woman, pin_a, pin_z, 0.0145)
    t_dir = _V((0.0, 0.0, 1.0)).cross(pin_n).normalized()
    pin_p0 = pin_c - t_dir * 0.014 + _V((0.0, 0.0, -0.007))
    pin_p1 = pin_c + t_dir * 0.016 + _V((0.0, 0.0, 0.008))
    surface.line(
        [pin_p0, pin_c + pin_n * 0.0012, pin_p1],
        [0.0015, 0.0025, 0.0009],
        _CREAM,
        'chest',
        sides=4,
    )
    ring_n = 5 if lod == 0 else 4
    knot_ring = []
    for k in range(ring_n):
        ang = _TAU * k / (ring_n - 1)
        knot_ring.append(
            pin_c
            + pin_n * (0.0018 + 0.0015 * _cos(ang))
            + t_dir * (0.0036 * _sin(ang))
            + _V((0.0, 0.0, 0.0030 * _cos(ang)))
        )
    surface.line(knot_ring, [0.0015] * len(knot_ring), _LINEN_LIGHT, 'chest', sides=3)

    if lod == 0:
        for side in (-1.0, 1.0):
            tail = [
                pin_c + pin_n * 0.0020 + t_dir * (side * 0.002),
                pin_c + pin_n * 0.0034 + t_dir * (side * 0.0065) + _V((0.0, 0.0, -0.015)),
                pin_c + pin_n * 0.0028 + t_dir * (side * 0.010) + _V((0.0, 0.0, -0.028 - 0.005 * side)),
            ]
            surface.line(tail, [0.0015, 0.0014, 0.0018], _LINEN, 'chest', sides=3)

        # 斜带上的少量手工缝线
        for i in range(1, 7):
            idx = min(len(path_main) - 2, int(i * (len(path_main) - 2) / 7))
            p0 = path_main[idx]
            d = (path_main[idx + 1] - p0).normalized()
            _stitch_dash(
                surface,
                p0 + _V((0.0, 0.0, 0.0024)),
                p0 + d * 0.008 + _V((0.0, 0.0, 0.0024)),
                0.00105,
                _CREAM,
                'chest',
                sides=3,
            )


def _add_waist_cord_and_knot(surface, woman, lod):
    """低胯位双股皮革亚麻绳带与偏置活结（绑定 pelvis，避开弯腰折叠与右胯凸起）。"""
    z_belt = 0.519 if woman else 0.521
    n_seg = 24 if lod == 0 else 14
    sides = 4 if lod == 0 else 3
    belt_clr = 0.0102
    leather_ring = []
    linen_ring = []
    for k in range(n_seg + 1):
        a = _TAU * k / n_seg
        p, nrm = _waist_point(woman, a, z_belt, belt_clr)
        wave = _sin(a * 6.0) * 0.0018
        leather_ring.append(p + _V((0.0, 0.0, wave)))
        linen_ring.append(p + nrm * 0.0022 + _V((0.0, 0.0, -wave + 0.0024)))

    surface.line(leather_ring, [0.0031] * len(leather_ring), _LEATHER, 'pelvis', sides=sides)
    if lod == 0:
        surface.line(linen_ring, [0.0020] * len(linen_ring), _LINEN, 'pelvis', sides=3)

    # 绳结置于左前胯（避开右侧扫描凸起），垂尾止于 z=0.478 以上防止迈步穿大腿
    ka = 0.24 * _pi
    kp, kn = _waist_point(woman, ka, z_belt + 0.001, belt_clr + 0.0032)
    kt = _V((0.0, 0.0, 1.0)).cross(kn).normalized()
    knot_loop = [
        kp - kt * 0.007 + _V((0.0, 0.0, 0.004)),
        kp + kn * 0.0032 + _V((0.0, 0.0, 0.0055)),
        kp + kt * 0.007 + _V((0.0, 0.0, 0.002)),
        kp + kn * 0.0032 + _V((0.0, 0.0, -0.004)),
        kp - kt * 0.007 + _V((0.0, 0.0, 0.004)),
    ]
    surface.line(knot_loop, [0.0022] * len(knot_loop), _LINEN_LIGHT, 'pelvis', sides=3)
    tail_a = [
        kp + kn * 0.0018 - kt * 0.003,
        kp + kn * 0.0042 - kt * 0.006 + _V((0.0, 0.0, -0.018)),
        kp + kn * 0.0038 - kt * 0.009 + _V((0.0, 0.0, -0.036)),
    ]
    surface.line(tail_a, [0.0021, 0.0019, 0.0024], _LEATHER, 'pelvis', sides=3)
    if lod == 0:
        tail_b = [
            kp + kn * 0.0022 + kt * 0.004,
            kp + kn * 0.0048 + kt * 0.008 + _V((0.0, 0.0, -0.022)),
            kp + kn * 0.0046 + kt * 0.012 + _V((0.0, 0.0, -0.040)),
        ]
        surface.line(tail_b, [0.0017, 0.0016, 0.0021], _LINEN, 'pelvis', sides=3)


def _add_bracers(surface, woman, lod, rng):
    """双手前臂克制皮护腕、滚边、亚麻交叉绑绳与少量短毛边缘（绑定 forearm_l/r）。"""
    x0, x1 = (0.285, 0.321) if woman else (0.303, 0.346)
    n_arc = 11 if lod == 0 else 8
    a_gap = 0.24
    a_start = 0.5 * _pi + a_gap
    a_end = 2.5 * _pi - a_gap
    rows = (0.0, 0.5, 1.0) if lod == 0 else (0.0, 1.0)
    leather_col = _lin('473428' if woman else '382619')

    for sign in (-1.0, 1.0):
        bone = 'forearm_l' if sign > 0 else 'forearm_r'
        prev = None
        for r_idx, t in enumerate(rows):
            cur = len(surface.co)
            x_abs = _lerp(x0, x1, t)
            clr = (0.0044 if woman else 0.0052) + 0.0016 * _smooth(0.55, 1.0, t)
            for i in range(n_arc):
                u = i / (n_arc - 1)
                a = _lerp(a_start, a_end, u)
                p, _ = _arm_point(woman, sign, x_abs, a, clr)
                shade = 0.84 + 0.16 * _sin(u * 9.0 + r_idx)
                surface.vertex(p, leather_col * shade, bone)
            if prev is not None:
                surface.join(prev, n_arc, False)
            prev = cur

        border_ts = (0.0, 1.0) if lod == 0 else (0.0,)
        b_seg = 7 if lod == 0 else 6
        for bt in border_ts:
            bx = _lerp(x0, x1, bt)
            clr = (0.0048 if woman else 0.0050) + (0.0016 if bt > 0.5 else 0.0)
            pts = [_arm_point(woman, sign, bx, _lerp(a_start, a_end, i / b_seg), clr)[0] for i in range(b_seg + 1)]
            surface.line(pts, [0.0023] * len(pts), _DARK_EDGE, bone, sides=3)

        lace_n = 3 if lod == 0 else 2
        for k in range(lace_n):
            t0 = 0.12 + 0.72 * (k / lace_n)
            t1 = min(0.92, t0 + 0.22)
            pa, _ = _arm_point(woman, sign, _lerp(x0, x1, t0), a_start, 0.0058)
            pb, _ = _arm_point(woman, sign, _lerp(x0, x1, t1), a_end, 0.0058)
            surface.line([pa, pb], [0.0013, 0.0013], _LINEN_LIGHT, bone, sides=3)
            if lod == 0:
                pc, _ = _arm_point(woman, sign, _lerp(x0, x1, t0), a_end, 0.0058)
                pd, _ = _arm_point(woman, sign, _lerp(x0, x1, t1), a_start, 0.0058)
                surface.line([pc, pd], [0.0012, 0.0012], _LINEN, bone, sides=3)

        kp, kn = _arm_point(woman, sign, x0 + 0.006, 0.5 * _pi, 0.0072)
        surface.line(
            [kp - _V((sign * 0.004, 0.0, 0.0)), kp + kn * 0.0022, kp + _V((sign * 0.006, -0.003, -0.004))],
            [0.0015, 0.0020, 0.0011],
            _CREAM,
            bone,
            sides=3,
        )

        if lod == 0:
            for k in range(4):
                tx0 = _lerp(x0 + 0.005, x1 - 0.008, k / 3.0)
                p0, n0 = _arm_point(woman, sign, tx0, 0.0, 0.0058)
                p1, n1 = _arm_point(woman, sign, tx0 + 0.0045, 0.0, 0.0058)
                _stitch_dash(surface, p0 + n0 * 0.0005, p1 + n1 * 0.0005, 0.0009, _CREAM, bone, sides=3)

        fur_n = 26 if lod == 0 else 8
        for i in range(fur_n):
            a = _TAU * (i + rng.uniform(0.1, 0.9)) / fur_n
            p, n0 = _arm_point(woman, sign, x0 + 0.001, a, 0.0054)
            l = rng.uniform(0.009, 0.016)
            w = (0.0021 if lod == 0 else 0.0040) * rng.uniform(0.6, 1.1)
            mid = p + n0 * 0.0042 - _V((sign * l * 0.52, 0.0, 0.0))
            tip = p + n0 * 0.0032 - _V((sign * l, rng.uniform(-0.003, 0.003), rng.uniform(-0.003, 0.003)))
            tint = _lin(rng.choice(_EARTH)) * rng.uniform(0.45, 1.0)
            _strand(surface, (p, mid, tip), (w * 0.45, w, 0.0002), n0, tint, bone)


def _add_boot_cuffs(surface, woman, lod, rng):
    """靴筒上沿轻薄翻边、少量毛皮修边与缝线（绑定 calf_l/r，调用 surface.drape）。"""
    n_ring = 16 if lod == 0 else 10
    # 实测小腿 z=0.125..0.145 包络中心与半轴（规避男性小腿后肚穿模）
    cx_abs, cy, rx, ry = (0.037, 0.026, 0.0295, 0.0285) if woman else (0.087, 0.029, 0.0360, 0.0370)
    for sign in (-1.0, 1.0):
        ankle = 'calf_' + ('l' if sign > 0 else 'r')
        cx = sign * cx_abs
        surface.drape(
            [(0.129, rx, ry, 0.0, 0.0), (0.138, rx + 0.0014, ry + 0.0014, 0.0, 0.0)],
            [_MID_HIDE, _DARK_EDGE],
            ankle,
            n_ring,
            0.010,
            dx=cx,
            dy=cy,
        )
        fur_n = 22 if lod == 0 else 8
        for i in range(fur_n):
            a = _TAU * (i + rng.uniform(0.1, 0.9)) / fur_n
            sa = _sin(a)
            ca = _cos(a)
            p = _V((cx + sa * (rx + 0.0018), cy - ca * (ry + 0.0018), 0.137))
            n0 = _V((sa, -ca, 0.15)).normalized()
            l = rng.uniform(0.009, 0.015)
            w = (0.0022 if lod == 0 else 0.0042) * rng.uniform(0.6, 1.1)
            mid = p + n0 * 0.003 + _V((0.0, 0.0, -l * 0.5))
            tip = p + n0 * 0.002 + _V((rng.uniform(-0.003, 0.003), rng.uniform(-0.003, 0.003), -l))
            tint = _lin(rng.choice(_EARTH)) * rng.uniform(0.45, 0.98)
            _strand(surface, (p, mid, tip), (w * 0.45, w, 0.0002), n0, tint, ankle)

        if lod == 0:
            for i in range(6):
                a0 = _TAU * i / 6.0
                a1 = a0 + 0.18
                p0 = _V((cx + _sin(a0) * (rx + 0.0020), cy - _cos(a0) * (ry + 0.0020), 0.133))
                p1 = _V((cx + _sin(a1) * (rx + 0.0020), cy - _cos(a1) * (ry + 0.0020), 0.133))
                _stitch_dash(surface, p0, p1, 0.0010, _LINEN_LIGHT, ankle, sides=3)


def refine(surface, woman, lod):
    """在现有 Surface 上追加写实北欧工匠服饰细节。

    参数：
        surface: characters.py 中的 Surface 实例。
        woman: bool，True 为女性（168），False 为男性（181）。
        lod: int，0 为高模（<=4500 新增面），1 为中模（<=1300 新增面），2 不处理。
    """
    if lod not in (0, 1):
        return surface
    rng = _random.Random(1910 + int(bool(woman)) * 37 + lod * 11)
    dom = _add_asymmetric_pelt(surface, woman, lod, rng)
    _add_chest_strap_and_knot(surface, woman, lod, dom)
    _add_waist_cord_and_knot(surface, woman, lod)
    _add_bracers(surface, woman, lod, rng)
    _add_boot_cuffs(surface, woman, lod, rng)
    return surface
