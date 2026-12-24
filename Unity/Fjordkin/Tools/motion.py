"""霜湾游群 (Fjordkin) 人物骨骼动作细化模块 — 独立可执行版.

Blender 4.5 坐标系（导出前均以身高 H 归一化）：
  +X = 角色左侧 (_l, s=+1),  -X = 角色右侧 (_r, s=-1)
  -Y = 角色前方,              +Y = 角色后方
  +Z = 上方

兼容替换说明：
  直接用本模块的 `pose(rig, bones, H, clip, u)` 替换
  `UE5/Fjordkin/Tools/characters.py` 中的同名函数；
  保持原有 9 段动作、帧数归一化参数 `u in [0, 1]`、骨架层级与 two-bone IK 约束不变，
  每帧仅输出纯四元数旋转（仅 `pelvis` 写入位移 `location`），所有骨长严格恒定。

步幅以身高 H 为单位。Walk 每周期 0.65 H，Carry 每周期 0.60 H。
Unity 按实际速度和角色身高调整播放率。原始动作时长不变，导出时以 60 fps 重采样。
"""
from math import acos, cos, pi, sin, sqrt
import math

TAU = 2.0 * pi

# 与原 characters.py 严格一致的 9 段动作帧数（30 fps，末帧 u=1 与首帧 u=0 对齐）
CLIPS = {
    'Idle': 96,
    'Walk': 32,
    'Carry': 38,
    'Draw': 84,
    'Work': 48,
    'Bless': 78,
    'Shelter': 78,
    'Flinch': 54,
    'Salute': 84,
}

LOOP_CLIPS = ('Idle', 'Walk', 'Carry', 'Work', 'Draw')
NON_LOOP_CLIPS = ('Bless', 'Shelter', 'Flinch', 'Salute')

# 步态核心参数（单位：身高 H 与弧度 rad）
# 脚底接触几何基于 characters.py 中骨架与靴子网格：
#   rest ankle=(x, +0.019, 0.058), rest toe=(x+s*0.008, -0.047, 0.025)
#   靴底贴地基准 z=0.000；脚跟接触点在脚踝后 0.032H，前掌滚动枢轴在 toe.y=-0.047H
GAIT_PARAMS = {
    'Walk': {
        'stride': 0.650,        # 全周期步幅 (H), 单步 0.325 H
        'duty': 0.62,           # 着地占空比
        't_flat': 0.12,         # 脚跟着地 -> 全脚掌放平
        't_heel_off': 0.42,     # 全脚掌贴地 -> 脚跟抬起
        'alpha_hs': 0.25,       # 脚跟着地背屈角 (rad, 约 14.3°, 脚尖上抬)
        'alpha_to': 0.54,       # 蹬离瞬间跖屈角 (rad, 约 30.9°, 脚跟抬起)
        'swing_lift': 0.056,    # 摆动相最大额外抬脚高度 (H)
        'bob_base': -0.022,     # 髋部基准下沉 (留出伸直余量并避免锁膝)
        'bob_amp': 0.015,       # 垂向重心起伏半幅 (触地最低 -0.037, 过中点最高 -0.007)
        'sway_x': 0.019,        # 髋部向支撑腿侧移半幅 (H)
        'pelvis_twist': 0.088,  # 骨盆水平偏航扭转 (rad)
        'pelvis_list': 0.040,   # 骨盆额状面侧倾 (支撑侧略高, rad)
        'pelvis_tilt': 0.034,   # 骨盆轻微前倾 (rad)
        'spine_fwd': 0.056,
        'chest_fwd': 0.068,
        'arm_swing': 0.40,      # 摆臂相对臂长的系数 (反向摆臂)
        'arm_drop': 0.87,       # 垂臂伸展比 (相对 upperarm+forearm)
        'foot_splay': 0.040,    # 自然外八 (rad, 约 2.3°)
        'heel_back': 0.032,     # 脚跟接地点相对脚踝 +Y 偏移 (H)
    },
    'Carry': {
        'stride': 0.600,        # 负重全周期步幅 (H), 单步 0.180 H
        'duty': 0.66,           # 负重双支撑更长
        't_flat': 0.13,
        't_heel_off': 0.44,
        'alpha_hs': 0.18,       # 减少脚跟冲击 (rad, 约 10.3°)
        'alpha_to': 0.44,       # 稳重蹬离 (rad, 约 25.2°)
        'swing_lift': 0.042,    # 负重低抬脚
        'bob_base': -0.032,     # 负重低重心缓冲
        'bob_amp': 0.009,       # 抑制上下颠簸以稳住右手载荷
        'sway_x': 0.014,        # 收敛左右晃动
        'pelvis_twist': 0.056,  # 减弱骨盆扭转
        'pelvis_list': 0.028,
        'pelvis_tilt': 0.048,
        'spine_fwd': 0.088,     # 适度前倾承担载荷
        'chest_fwd': 0.106,
        'arm_swing': 0.28,      # 左臂反向平衡摆动系数
        'arm_drop': 0.86,
        'foot_splay': 0.052,    # 负重略宽外八稳住支撑面
        'heel_back': 0.032,
    },
}

# ---------------------------------------------------------------------------
# mathutils 兼容层：Blender 内直接走原生 mathutils，独立运行时自动回退纯 Python 实现
# ---------------------------------------------------------------------------
try:
    from mathutils import Quaternion as Q, Vector as V
    IN_BLENDER = True
except ImportError:
    IN_BLENDER = False

    class V:
        """轻量 3D 向量（仅实现 pose 所需 mathutils.Vector 子集）."""
        __slots__ = ('x', 'y', 'z')

        def __init__(self, xyz=(0.0, 0.0, 0.0)):
            if isinstance(xyz, V):
                self.x, self.y, self.z = xyz.x, xyz.y, xyz.z
            else:
                self.x, self.y, self.z = float(xyz[0]), float(xyz[1]), float(xyz[2])

        def __add__(self, o):
            return V((self.x + o.x, self.y + o.y, self.z + o.z))

        def __sub__(self, o):
            return V((self.x - o.x, self.y - o.y, self.z - o.z))

        def __neg__(self):
            return V((-self.x, -self.y, -self.z))

        def __mul__(self, s):
            return V((self.x * s, self.y * s, self.z * s))

        def __rmul__(self, s):
            return V((self.x * s, self.y * s, self.z * s))

        def __truediv__(self, s):
            return V((self.x / s, self.y / s, self.z / s))

        def __iter__(self):
            yield self.x
            yield self.y
            yield self.z

        def __repr__(self):
            return f'V(({self.x:.6f}, {self.y:.6f}, {self.z:.6f}))'

        @property
        def length(self):
            return sqrt(self.x * self.x + self.y * self.y + self.z * self.z)

        def dot(self, o):
            return self.x * o.x + self.y * o.y + self.z * o.z

        def cross(self, o):
            return V((
                self.y * o.z - self.z * o.y,
                self.z * o.x - self.x * o.z,
                self.x * o.y - self.y * o.x,
            ))

        def normalized(self):
            ln = self.length
            if ln < 1e-12:
                return V((0.0, 0.0, 0.0))
            return V((self.x / ln, self.y / ln, self.z / ln))

        def orthogonal(self):
            if abs(self.x) < abs(self.y):
                ref = V((1.0, 0.0, 0.0)) if abs(self.x) < abs(self.z) else V((0.0, 0.0, 1.0))
            else:
                ref = V((0.0, 1.0, 0.0)) if abs(self.y) < abs(self.z) else V((0.0, 0.0, 1.0))
            return self.cross(ref).normalized()

        def rotation_difference(self, target):
            u = self.normalized()
            v = target.normalized()
            d = u.dot(v)
            if d > 1.0 - 1e-12:
                return Q()
            if d < -1.0 + 1e-12:
                axis = u.orthogonal()
                return Q((axis.x, axis.y, axis.z), pi)
            c = u.cross(v)
            w = 1.0 + d
            return Q((w, c.x, c.y, c.z)).normalized()

    class Q:
        """轻量四元数 (w, x, y, z)，与 mathutils.Quaternion 语义一致."""
        __slots__ = ('w', 'x', 'y', 'z')

        def __init__(self, first=None, angle=None):
            if first is None:
                self.w, self.x, self.y, self.z = 1.0, 0.0, 0.0, 0.0
            elif angle is not None:
                ax = V(first).normalized()
                half = 0.5 * angle
                s = sin(half)
                self.w, self.x, self.y, self.z = cos(half), ax.x * s, ax.y * s, ax.z * s
            elif isinstance(first, Q):
                self.w, self.x, self.y, self.z = first.w, first.x, first.y, first.z
            else:
                self.w, self.x, self.y, self.z = (
                    float(first[0]), float(first[1]), float(first[2]), float(first[3])
                )

        def normalized(self):
            ln = sqrt(self.w * self.w + self.x * self.x + self.y * self.y + self.z * self.z)
            if ln < 1e-12:
                return Q()
            return Q((self.w / ln, self.x / ln, self.y / ln, self.z / ln))

        def inverted(self):
            n2 = self.w * self.w + self.x * self.x + self.y * self.y + self.z * self.z
            if n2 < 1e-12:
                return Q()
            return Q((self.w / n2, -self.x / n2, -self.y / n2, -self.z / n2))

        def dot(self, o):
            return self.w * o.w + self.x * o.x + self.y * o.y + self.z * o.z

        def negate(self):
            self.w, self.x, self.y, self.z = -self.w, -self.x, -self.y, -self.z

        def __matmul__(self, o):
            if isinstance(o, Q):
                return Q((
                    self.w * o.w - self.x * o.x - self.y * o.y - self.z * o.z,
                    self.w * o.x + self.x * o.w + self.y * o.z - self.z * o.y,
                    self.w * o.y - self.x * o.z + self.y * o.w + self.z * o.x,
                    self.w * o.z + self.x * o.y - self.y * o.x + self.z * o.w,
                ))
            if isinstance(o, V):
                qv = V((self.x, self.y, self.z))
                t = qv.cross(o) * 2.0
                return o + t * self.w + qv.cross(t)
            raise TypeError(f'Unsupported operand for Q @ {type(o)}')

        def __repr__(self):
            return f'Q(({self.w:.6f}, {self.x:.6f}, {self.y:.6f}, {self.z:.6f}))'


# ---------------------------------------------------------------------------
# 基础数学与插值工具
# ---------------------------------------------------------------------------
def rx(a):
    return Q((1.0, 0.0, 0.0), a)


def ry(a):
    return Q((0.0, 1.0, 0.0), a)


def rz(a):
    return Q((0.0, 0.0, 1.0), a)


def _clamp(x, lo=0.0, hi=1.0):
    return lo if x < lo else (hi if x > hi else x)


def smooth(a, b, v):
    x = _clamp((v - a) / (b - a))
    return x * x * (3.0 - 2.0 * x)


def smoother(a, b, v):
    """C² 五次缓动：端点一阶与二阶导数均为 0，适合非循环动作起落与脚掌滚动过渡."""
    x = _clamp((v - a) / (b - a))
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def _dsmoother(a, b, v):
    """smoother 对 v 的导数."""
    span = b - a
    if v <= a or v >= b or span <= 0.0:
        return 0.0
    x = (v - a) / span
    return (30.0 * x * x * (x - 1.0) * (x - 1.0)) / span


def _hermite(p0, v0, p1, v1, t, span):
    """三次 Hermite 插值，在 t=0/1 严格匹配位置与对原参数的导数."""
    t2 = t * t
    t3 = t2 * t
    h00 = 2.0 * t3 - 3.0 * t2 + 1.0
    h10 = t3 - 2.0 * t2 + t
    h01 = -2.0 * t3 + 3.0 * t2
    h11 = t3 - t2
    return h00 * p0 + h10 * (v0 * span) + h01 * p1 + h11 * (v1 * span)


def _window(q, a, b, c, d):
    return smoother(a, b, q) * (1.0 - smoother(c, d, q))


def _clamp_reach(origin, goal, max_len, min_len=0.04):
    """将目标点平滑限制在安全可达球壳内，避免两骨 IK 在男女臂/腿长差异下打直弹跳."""
    diff = goal - origin
    d = diff.length
    if d < 1e-6:
        return origin + V((0.0, 0.0, -min_len))
    if d > max_len:
        return origin + diff * (max_len / d)
    if d < min_len:
        return origin + diff * (min_len / d)
    return goal


# ---------------------------------------------------------------------------
# 原有 two-bone 解析 IK 约束（保证每帧骨长严格不变）
# ---------------------------------------------------------------------------
def _ik(delta, bones, upper, lower, origin, goal, pole):
    first = bones[upper][1] - bones[upper][0]
    second = bones[lower][1] - bones[lower][0]
    a = first.length
    b = second.length
    D = goal - origin
    d_raw = D.length
    if d_raw < 1e-6:
        direction = V((0.0, 0.0, -1.0))
        d = max(abs(a - b) + 0.00012, 1e-5)
    else:
        direction = D / d_raw
        d = max(abs(a - b) + 0.00012, min(d_raw, a + b - 0.00012))
    along = (a * a + d * d - b * b) / (2.0 * d)
    across = sqrt(max(0.0, a * a - along * along))
    pv = V(pole)
    bend = pv - direction * direction.dot(pv)
    if bend.length < 1e-6:
        bend = direction.orthogonal()
    link = direction * along + bend.normalized() * across
    delta[upper] = first.rotation_difference(link)
    free = delta[upper] @ second
    delta[lower] = free.rotation_difference(direction * d - link) @ delta[upper]


def _arm_len(bones, k):
    a = (bones['upperarm' + k][1] - bones['upperarm' + k][0]).length
    b = (bones['forearm' + k][1] - bones['forearm' + k][0]).length
    return a + b


def _leg_len(bones, k):
    a = (bones['thigh' + k][1] - bones['thigh' + k][0]).length
    b = (bones['calf' + k][1] - bones['calf' + k][0]).length
    return a + b


def _stance_foot_x(bones, k, s, widen=0.0):
    """根据男女骨骼髋宽与脚踝宽自适应站姿宽度，防止女性穿模且男性不过分外撇."""
    hip_x = abs(bones['thigh' + k][0].x)
    ank_x = abs(bones['foot' + k][0].x)
    base = 0.048 + 0.24 * ank_x + 0.08 * hip_x
    return s * (base + widen)


def _solve_clav_shoulder(delta, bones, chest, k, clav_local=None):
    clav_head = chest + delta['chest'] @ (bones['clavicle' + k][0] - bones['chest'][0])
    delta['clavicle' + k] = delta['chest'] if clav_local is None else (delta['chest'] @ clav_local)
    shoulder = clav_head + delta['clavicle' + k] @ (bones['upperarm' + k][0] - bones['clavicle' + k][0])
    return shoulder


# ---------------------------------------------------------------------------
# Walk / Carry 脚接地、支撑腿锁定、脚跟到脚尖滚动规划器
# ---------------------------------------------------------------------------
def _foot_kinematics_from_heel(heel_x, heel_y, alpha, yaw_out, r_heel, ankle_z0):
    """以贴地脚跟 (x=heel_x, y=heel_y, z=0) 为刚体枢轴，先绕 X 滚转 alpha 再绕 Z 外八 yaw_out 求脚踝位置.
    注意：负 alpha 为背屈(脚尖抬起)，正 alpha 为跖屈(脚跟抬起)。
    """
    off = (rz(yaw_out) @ rx(alpha)) @ V((0.0, -r_heel, ankle_z0))
    return heel_x + off.x, heel_y + off.y, max(ankle_z0, off.z)


def _foot_kinematics_from_ball(ball_x, ball_y, alpha, yaw_out, r_ball, ankle_z0):
    """以前掌/跖骨 (x=ball_x, y=ball_y, z=0) 为刚体枢轴，先绕 X 滚转 alpha 再绕 Z 外八 yaw_out 求脚踝位置."""
    off = (rz(yaw_out) @ rx(alpha)) @ V((0.0, r_ball, ankle_z0))
    return ball_x + off.x, ball_y + off.y, max(ankle_z0, off.z)


def _sample_gait_foot(ph, params, ankle_z0, r_ball, yaw_out, stance_x):
    """求解单腿归一化周期相位 ph in [0, 1) 的脚踝 (x, y, z)、脚掌俯仰 alpha 与脚趾折角 toe_bend.

    严格满足：
      1) [0, t_flat]: 脚跟接触点以恒定地速 +stride 线性后移，(x, z) 锁定，脚背屈顺畅落平；
      2) [t_flat, t_heel_off]: 全脚掌贴地以恒定地速 +stride 线性后移，alpha=0，z=0；
      3) [t_heel_off, duty]: 前掌接触点以恒定地速 +stride 线性后移，(x, z) 锁定，脚跟平滑抬起且脚趾压平；
      4) [duty, 1.0]: 摆动相采用三次 Hermite + sin²(πt) 抬升，严格匹配离地与触地位置/速度。
    """
    stride = params['stride']
    duty = params['duty']
    t_flat = params['t_flat']
    t_ho = params['t_heel_off']
    a_hs = params['alpha_hs']
    a_to = params['alpha_to']
    r_heel = params['heel_back']
    swing_lift = params['swing_lift']

    ph = ph % 1.0

    # 先在 y_heel_0=0 基准下计算触地(0)与离地(duty)脚踝，居中到角色髋部下方
    heel_off_flat = rz(yaw_out) @ V((0.0, -r_heel, ankle_z0))
    ball_from_ankle_flat = rz(yaw_out) @ V((0.0, -r_ball, 0.0))

    # 让全脚掌平贴期脚踝中心位于 stance_x
    heel_x = stance_x - heel_off_flat.x
    ball_x = stance_x + ball_from_ankle_flat.x

    _, ay_hs0, _ = _foot_kinematics_from_heel(heel_x, 0.0, -a_hs, yaw_out, r_heel, ankle_z0)
    ay_ho0 = stride * t_ho + heel_off_flat.y
    ball_y_ho0 = ay_ho0 + ball_from_ankle_flat.y
    ball_y_to0 = ball_y_ho0 + stride * (duty - t_ho)
    _, ay_to0, _ = _foot_kinematics_from_ball(ball_x, ball_y_to0, a_to, yaw_out, r_ball, ankle_z0)

    # 居中偏置：令离地与触地脚踝 Y 的中点位于 +0.005（略靠身体中轴，双腿伸展对称最省余量）
    shift = 0.005 - 0.5 * (ay_hs0 + ay_to0)
    y_heel_0 = shift
    ball_y_ho = ball_y_ho0 + shift

    def _stance_state(p):
        if p <= t_flat:
            heel_y = y_heel_0 + stride * p
            alpha = -a_hs * (1.0 - smoother(0.0, t_flat, p))
            ax, ay, az = _foot_kinematics_from_heel(heel_x, heel_y, alpha, yaw_out, r_heel, ankle_z0)
            toe_bend = 0.0
        elif p <= t_ho:
            heel_y = y_heel_0 + stride * p
            alpha = 0.0
            ax = stance_x
            ay = heel_y + heel_off_flat.y
            az = ankle_z0
            toe_bend = 0.0
        else:
            ball_y = ball_y_ho + stride * (p - t_ho)
            s_ho = smoother(t_ho, duty, p)
            alpha = a_to * s_ho
            ax, ay, az = _foot_kinematics_from_ball(ball_x, ball_y, alpha, yaw_out, r_ball, ankle_z0)
            # 脚跟抬起时脚趾反向补偿以紧贴地面（世界朝向近似保持水平）
            toe_bend = -alpha * 0.96
        return ax, ay, az, alpha, toe_bend

    if ph <= duty:
        return _stance_state(ph)

    # 摆动相 [duty, 1.0]：用数值单侧切线精确匹配离地/触地位置与速度，实现 C¹ 连续
    eps = 1e-4
    ax_to, ay_to, az_to, al_to, tb_to = _stance_state(duty)
    ax_tp, ay_tp, az_tp, al_tp, _ = _stance_state(duty - eps)
    vx_to = (ax_to - ax_tp) / eps
    vy_to = (ay_to - ay_tp) / eps
    vz_to = (az_to - az_tp) / eps
    va_to = (al_to - al_tp) / eps

    ax_hs, ay_hs, az_hs, al_hs, _ = _stance_state(0.0)
    ax_hn, ay_hn, az_hn, al_hn, _ = _stance_state(eps)
    vx_hs = (ax_hn - ax_hs) / eps
    vy_hs = (ay_hn - ay_hs) / eps
    vz_hs = (az_hn - az_hs) / eps
    va_hs = (al_hn - al_hs) / eps

    span = 1.0 - duty
    t = (ph - duty) / span
    bump = sin(pi * t) ** 2

    ax = _hermite(ax_to, vx_to, ax_hs, vx_hs, t, span) + (0.007 if yaw_out > 0 else -0.007) * bump
    ay = _hermite(ay_to, vy_to, ay_hs, vy_hs, t, span)
    az_base = _hermite(az_to, vz_to, az_hs, vz_hs, t, span)
    az = max(ankle_z0 + 0.002 * bump, az_base + swing_lift * bump)
    alpha = _hermite(al_to, va_to, al_hs, va_hs, t, span) - 0.14 * bump
    toe_bend = tb_to * (1.0 - smoother(0.0, 0.35, t))
    return ax, ay, az, alpha, toe_bend


def _pose_gait(bones, H, clip, u):
    """Walk 与 Carry 的完整物理感步态求解."""
    params = GAIT_PARAMS[clip]
    carry = (clip == 'Carry')
    q = TAU * (u % 1.0)
    ankle_z0 = bones['foot_l'][0].z
    r_ball = bones['foot_l'][0].y - bones['toe_l'][0].y  # rest 约 0.066

    # 左脚相位 ph_l = u, 右脚相位 ph_r = u + 0.5
    ph_l = u % 1.0
    ph_r = (u + 0.5) % 1.0

    # 重心上下起伏：在每次触地后双支撑加载期最低 (ph≈0.06/0.56)，单支撑过中点最高 (ph≈0.31/0.81)
    # 使用 2q 周期余弦严格保证首尾位置/速度/加速度连续
    bob_phase = 2.0 * q - 0.72
    bob = params['bob_base'] - params['bob_amp'] * cos(bob_phase)

    # 髋部左右侧移：向正在承重的支撑腿转移（左脚支撑期 q∈[0,π] 向 +X，右脚支撑期向 -X）
    # 滞后约 0.35 rad 贴近人体质心惯性
    sway = params['sway_x'] * sin(q - 0.25)

    # 轻微前后节奏（加载减速、蹬离加速），保持在几毫米内增强重量感
    surge = (-0.006 if carry else -0.008) * sin(2.0 * q - 0.4)

    # 骨盆旋转：左腿在前(ph_l≈0)时左髋向前(-Y)对应 -rz；支撑侧略高(左支撑期 ry<0 使左髋升、右髋降)
    twist_sign = cos(q)  # u=0 左脚触地最前 -> +1；u=0.5 右脚触地最前 -> -1
    pelvis_twist = -params['pelvis_twist'] * twist_sign
    pelvis_list = -params['pelvis_list'] * sin(q - 0.15)
    pelvis_tilt = params['pelvis_tilt'] + (0.010 if carry else 0.014) * cos(2.0 * q - 0.5)

    # 负重时躯干略微向左侧(-load 相反侧 +X)代偿，把合成质心拉回支撑面
    carry_side_comp = 0.052 if carry else 0.0

    root = V((sway + (0.012 if carry else 0.0), surge, bob))
    delta = {'root': Q()}
    delta['pelvis'] = rz(pelvis_twist) @ ry(pelvis_list) @ rx(pelvis_tilt)

    # 脊柱与胸廓：反向扭转抵消骨盆偏航，反向侧倾保持双肩相对平稳
    breath = sin(q)
    spine_yaw = -pelvis_twist * (0.42 if carry else 0.52)
    chest_yaw = -pelvis_twist * (0.76 if carry else 0.96)
    spine_roll = -pelvis_list * 0.55 + carry_side_comp * 0.55
    chest_roll = -pelvis_list * 0.45 + carry_side_comp * 0.45

    delta['spine'] = (
        delta['pelvis']
        @ rz(spine_yaw)
        @ ry(spine_roll)
        @ rx(params['spine_fwd'] - pelvis_tilt * 0.5 + 0.010 * cos(2.0 * q))
    )
    delta['chest'] = (
        delta['spine']
        @ rz(chest_yaw)
        @ ry(chest_roll)
        @ rx(params['chest_fwd'] - params['spine_fwd'] * 0.35 + 0.012 * breath)
    )
    delta['neck'] = (
        delta['chest']
        @ rz(-chest_yaw * 0.35)
        @ ry(-carry_side_comp * 0.45)
        @ rx(-0.055 - (0.032 if carry else 0.015))
    )
    delta['head'] = (
        delta['neck']
        @ rz(-pelvis_twist * 0.18 + (0.024 if carry else 0.018) * sin(q))
        @ rx(-0.025 + 0.022 * cos(2.0 * q))
    )

    cen = bones['pelvis'][0] + root
    trunk = cen + delta['pelvis'] @ (bones['spine'][0] - bones['pelvis'][0])
    chest = trunk + delta['spine'] @ (bones['chest'][0] - bones['spine'][0])

    # 计算双腿着地脚踝与脚跟/前掌滚转，并用 two-bone IK 求解
    foot_widen = 0.010 if carry else 0.0
    for s, k, ph in [(-1, '_r', ph_r), (1, '_l', ph_l)]:
        yaw_out = s * params['foot_splay']
        stance_x = _stance_foot_x(bones, k, s, foot_widen)
        ax, ay, az, alpha, toe_bend = _sample_gait_foot(ph, params, ankle_z0, r_ball, yaw_out, stance_x)
        hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])
        foot = V((ax, ay, az))

        # 严格限制在腿长安全余量内，确保极端帧也不弹跳且保持骨长恒定
        l_max = _leg_len(bones, k) - 0.0018
        foot = _clamp_reach(hip, foot, l_max, min_len=0.18)

        _ik(delta, bones, 'thigh' + k, 'calf' + k, hip, foot, (s * 0.22, -1.0, 0.08))

        # 脚掌与脚趾世界姿态：轻微外八 + 精确脚跟到脚尖滚转
        delta['foot' + k] = rz(yaw_out) @ rx(alpha)
        delta['toe' + k] = delta['foot' + k] @ rx(toe_bend)

    # 双臂：Walk 为自然反向摆臂；Carry 右手在世界/根空间稳定负重，左臂反向平衡
    for s, k in [(-1, '_r'), (1, '_l')]:
        alen = _arm_len(bones, k)
        # 轻微锁骨随胸廓/摆臂微动
        swing_val = cos(q) * (-s)  # 左腿在前(cos(q)=+1)时左臂(s=+1)后摆(-1)，右臂(s=-1)前摆(+1)
        clav_yaw = (-0.065 if not carry else -0.032) * s * swing_val
        clav_lift = 0.025 if (carry and s < 0) else 0.0
        shoulder = _solve_clav_shoulder(
            delta, bones, chest, k,
            clav_local=rz(clav_yaw) @ ry(-s * clav_lift),
        )

        if carry and s < 0:
            # --- 搬运负重：右手世界/根空间稳定锚定 ---
            # 按角色臂长与肩高设定舒适悬垂点（距肩约 0.80~0.85 * alen），确保男女角色全程不触及 IK 伸直边界
            hip_r_rest_x = abs(bones['thigh_r'][0].x)
            hand_anchor_x = -(0.106 + 0.62 * hip_r_rest_x)
            hand_anchor_y = -0.086 - 0.0015 * cos(2.0 * q)
            hand_anchor_z = 0.722 - 0.74 * alen - 0.0025 * cos(2.0 * q - 0.9)
            wrist = V((hand_anchor_x, hand_anchor_y, hand_anchor_z))
            wrist = _clamp_reach(shoulder, wrist, alen * 0.94, min_len=alen * 0.45)
            pole = (-0.52, 0.88, -0.35)
            _ik(delta, bones, 'upperarm' + k, 'forearm' + k, shoulder, wrist, pole)

            # 手掌与握持点相对世界保持水平稳固（不继承小臂的细微角度摆动）
            delta['hand' + k] = rz(0.08) @ rx(-0.04) @ ry(-0.06)
            delta['fingers' + k] = delta['hand' + k] @ rz(1.12)
            delta['grip' + k] = delta['hand' + k]
        else:
            # --- 自然反向摆臂（Walk 双手 / Carry 左手平衡） ---
            amp = params['arm_swing'] * alen * 0.90
            drop = params['arm_drop'] * alen * 0.94
            # 肘部随摆臂自然微弯：前摆时屈肘明显，后摆时略舒展
            fwd = -amp * swing_val  # -Y 为前
            elbow_lift = 0.028 * (0.5 - 0.5 * swing_val) + 0.040 * (fwd / max(amp, 1e-4)) ** 2 * 0.35
            lateral = s * (0.040 + (0.042 if carry else 0.010) + 0.008 * (1.0 - abs(swing_val)))
            wrist = shoulder + V((lateral, -0.024 + fwd, -drop + elbow_lift * 0.65 + 0.010 * abs(swing_val)))
            wrist = _clamp_reach(shoulder, wrist, alen * 0.94, min_len=alen * 0.42)
            pole = (s * 0.46, 0.95, -0.38)
            _ik(delta, bones, 'upperarm' + k, 'forearm' + k, shoulder, wrist, pole)
            delta['hand' + k] = delta['forearm' + k] @ ry(s * 0.06) @ rx(-0.05 * swing_val)
            delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.42 if carry else 0.34))
            delta['grip' + k] = delta['hand' + k]

    return root, delta


# ---------------------------------------------------------------------------
# Idle / Work / Draw 强化表演（全部严格周期 C¹/C² 连续）
# ---------------------------------------------------------------------------
def _pose_idle(bones, H, u):
    """呼吸起伏、慢重心转移、肩颈滞后与眼神微扫（96帧严格周期循环）."""
    q = TAU * (u % 1.0)
    ankle_z0 = bones['foot_l'][0].z

    # 双周期呼吸 + 缓慢左右重心摆荡
    breath = 0.5 - 0.5 * cos(2.0 * q)              # 96帧内两次舒缓呼吸
    breath_lag = 0.5 - 0.5 * cos(2.0 * q - 0.45)   # 肩颈/胸腔滞后
    shift = sin(q) + 0.16 * sin(2.0 * q + 0.5)     # 非机械化的慢重心转移
    micro = sin(3.0 * q - 0.4)

    root = V((
        0.014 * shift,
        0.004 * cos(q) - 0.003 * breath,
        -0.014 - 0.004 * cos(2.0 * q) + 0.003 * breath,
    ))
    delta = {'root': Q()}
    # 骨盆随重心侧移轻微抬降与扭转
    pelvis_list = -0.026 * shift
    pelvis_yaw = 0.038 * sin(q - 0.35)
    delta['pelvis'] = rz(pelvis_yaw) @ ry(pelvis_list) @ rx(0.016 + 0.008 * cos(q))

    # 脊柱/胸廓反向平衡 + 呼吸扩胸
    delta['spine'] = (
        delta['pelvis']
        @ rz(-pelvis_yaw * 0.45 + 0.014 * sin(q + 0.2))
        @ ry(-pelvis_list * 0.62)
        @ rx(0.048 - 0.016 * breath)
    )
    delta['chest'] = (
        delta['spine']
        @ rz(-pelvis_yaw * 0.38 + 0.018 * sin(q - 0.2))
        @ ry(-pelvis_list * 0.38)
        @ rx(0.068 - 0.026 * breath + 0.006 * micro)
    )
    # 颈与头自然滞后环顾
    delta['neck'] = (
        delta['chest']
        @ rz(0.042 * sin(q - 0.55))
        @ rx(-0.048 + 0.014 * breath_lag)
    )
    delta['head'] = (
        delta['neck']
        @ rz(0.092 * sin(q - 0.85) + 0.018 * sin(2.0 * q + 0.3))
        @ ry(0.022 * sin(q - 0.4))
        @ rx(-0.024 + 0.026 * cos(q - 0.4) + 0.010 * breath_lag)
    )

    cen = bones['pelvis'][0] + root
    trunk = cen + delta['pelvis'] @ (bones['spine'][0] - bones['pelvis'][0])
    chest = trunk + delta['spine'] @ (bones['chest'][0] - bones['spine'][0])

    # 双脚稳固接地（零滑步），轻微自然错步增强松弛感
    for s, k in [(-1, '_r'), (1, '_l')]:
        hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])
        fx = _stance_foot_x(bones, k, s, widen=0.008)
        fy = 0.014 if s < 0 else -0.012
        foot = _clamp_reach(hip, V((fx, fy, ankle_z0)), _leg_len(bones, k) - 0.002)
        _ik(delta, bones, 'thigh' + k, 'calf' + k, hip, foot, (s * 0.24, -1.0, 0.08))
        delta['foot' + k] = rz(s * 0.055)
        delta['toe' + k] = delta['foot' + k]

        alen = _arm_len(bones, k)
        clav_lift = 0.022 * breath_lag
        shoulder = _solve_clav_shoulder(
            delta, bones, chest, k,
            clav_local=ry(-s * clav_lift) @ rz(-s * 0.012 * breath),
        )
        # 手臂随呼吸与重心微摆，严控伸展比不锁肘
        wrist = shoulder + V((
            s * (0.048 + 0.010 * breath_lag - 0.006 * shift * s),
            -0.036 + 0.014 * sin(q - 0.65) * s - 0.008 * breath_lag,
            -0.88 * alen + 0.012 * breath_lag + 0.005 * cos(q + s),
        ))
        wrist = _clamp_reach(shoulder, wrist, alen * 0.94, min_len=alen * 0.45)
        _ik(delta, bones, 'upperarm' + k, 'forearm' + k, shoulder, wrist, (s * 0.44, 0.96, -0.36))
        delta['hand' + k] = delta['forearm' + k] @ ry(s * 0.06) @ rx(0.035 * breath_lag)
        delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.31 + 0.04 * breath_lag))
        delta['grip' + k] = delta['hand' + k]

    return root, delta


def _pose_work(bones, H, u):
    """双手有节奏的劳作（蓄力->发力下压/敲击->随动缓冲->回升，48帧两拍严格周期循环）."""
    q = TAU * (u % 1.0)
    ankle_z0 = bones['foot_l'][0].z

    # 非对称周期节拍（含 2q 与 4q 谐波：蓄力慢、发力快、触底沉稳，首尾 C² 连续）
    beat = 2.0 * q
    drive = 0.5 + 0.42 * sin(beat - 0.25) - 0.14 * sin(2.0 * beat + 0.15)
    effort = 0.5 - 0.5 * cos(beat + 0.35) + 0.10 * sin(2.0 * beat)
    # 滞后一拍用于副手/躯干回弹缓冲
    lag = 0.5 + 0.40 * sin(beat - 0.75) - 0.10 * sin(2.0 * beat - 0.45)

    # 重心随发力下沉并略微后坐(+Y)以平衡前倾的双手
    root = V((
        0.010 * sin(beat - 0.5) - 0.004,
        0.044 + 0.018 * effort - 0.008 * drive,
        -0.056 - 0.022 * effort + 0.006 * sin(2.0 * beat),
    ))
    delta = {'root': Q()}
    twist = -0.105 * (drive - 0.5) + 0.022 * sin(q)
    delta['pelvis'] = rz(twist * 0.75) @ ry(0.018 * (drive - 0.5)) @ rx(0.075 + 0.05 * effort)

    delta['spine'] = (
        delta['pelvis']
        @ rz(twist * 0.45)
        @ ry(-0.022 * (drive - 0.5))
        @ rx(0.18 + 0.14 * effort + 0.03 * lag)
    )
    delta['chest'] = (
        delta['spine']
        @ rz(-twist * 0.92 + 0.055 * (1.0 - drive))
        @ rx(0.24 + 0.15 * effort - 0.05 * drive)
    )
    delta['neck'] = delta['chest'] @ rx(-0.18 - 0.06 * effort)
    delta['head'] = (
        delta['neck']
        @ rz(0.045 * sin(beat - 0.3))
        @ rx(-0.04 + 0.08 * lag)
    )

    cen = bones['pelvis'][0] + root
    trunk = cen + delta['pelvis'] @ (bones['spine'][0] - bones['pelvis'][0])
    chest = trunk + delta['spine'] @ (bones['chest'][0] - bones['spine'][0])

    # 劳作错步扎稳：左脚略前、右脚后撑，全程严格锁地
    for s, k in [(-1, '_r'), (1, '_l')]:
        hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])
        fx = _stance_foot_x(bones, k, s, widen=0.022)
        fy = 0.042 if s < 0 else -0.048
        foot = _clamp_reach(hip, V((fx, fy, ankle_z0)), _leg_len(bones, k) - 0.002)
        _ik(delta, bones, 'thigh' + k, 'calf' + k, hip, foot, (s * 0.25, -1.0, 0.08))
        delta['foot' + k] = rz(s * 0.08)
        delta['toe' + k] = delta['foot' + k]

        alen = _arm_len(bones, k)
        if s < 0:
            # 右手主发力手：抬高蓄力 -> 向前下猛压/敲击 -> 微弹缓冲
            clav = ry(0.065 * (1.0 - drive) - 0.030 * effort) @ rz(-0.07 * (drive - 0.5))
            shoulder = _solve_clav_shoulder(delta, bones, chest, k, clav_local=clav)
            wrist = shoulder + V((
                -0.026 - 0.022 * (1.0 - drive),
                -0.132 * (alen / 0.275) - 0.044 * effort + 0.024 * (1.0 - drive),
                -0.156 * (alen / 0.275) + 0.112 * (1.0 - drive) - 0.040 * effort,
            ))
            pole = (-0.58, 0.45, -0.45)
        else:
            # 左手稳固/扶托手：位置更靠前中，带滞后缓冲感
            clav = ry(-0.025 * lag) @ rz(0.03 * lag)
            shoulder = _solve_clav_shoulder(delta, bones, chest, k, clav_local=clav)
            wrist = shoulder + V((
                0.020 + 0.012 * (1.0 - lag),
                -0.158 * (alen / 0.275) - 0.022 * lag,
                -0.134 * (alen / 0.275) + 0.024 * (1.0 - lag) - 0.016 * effort,
            ))
            pole = (0.56, 0.58, -0.42)

        wrist = _clamp_reach(shoulder, wrist, alen * 0.94, min_len=alen * 0.35)
        _ik(delta, bones, 'upperarm' + k, 'forearm' + k, shoulder, wrist, pole)
        pitch_hand = (0.24 * effort - 0.18 * (1.0 - drive)) if s < 0 else (0.08 * lag)
        delta['hand' + k] = delta['forearm' + k] @ ry(s * 0.08) @ rx(pitch_hand)
        delta['fingers' + k] = delta['hand' + k] @ rz(-s * 1.12)
        delta['grip' + k] = delta['hand' + k]

    return root, delta


def _pose_draw(bones, H, u):
    """俯身抓取/提拉重物或汲水（探下->抓紧->沉稳上提->回落，84帧严格周期循环）."""
    q = TAU * (u % 1.0)
    ankle_z0 = bones['foot_l'][0].z

    # 非对称提拉节拍：俯身慢、提拉吃力略顿、顶端微滞（严格周期 C²）
    lean = 0.5 - 0.5 * cos(q)
    bow = (0.5 - 0.5 * cos(q - 0.18 * sin(q))) ** 1.05
    bow_lag = 0.5 - 0.5 * cos(q - 0.32)
    pull = max(0.0, sin(q - 0.15))  # 回升阶段发力指示（用平方平滑）
    pull_smooth = 0.5 * (1.0 - cos(q)) * (0.5 + 0.5 * sin(q - 0.2))

    # 向前移髋，让容器越过石岸，双膝自然下蹲缓冲
    root = V((
        0.006 * sin(q),
        -0.051 * bow + 0.009 * bow_lag,
        -0.018 - 0.172 * bow - 0.018 * pull_smooth,
    ))
    delta = {'root': Q()}
    twist = 0.055 * sin(q) * bow
    delta['pelvis'] = rz(twist) @ rx(0.10 * bow)

    delta['spine'] = delta['pelvis'] @ rz(twist * 0.35) @ rx(0.06 + 0.54 * bow + 0.05 * bow_lag)
    delta['chest'] = delta['spine'] @ rz(-twist * 0.72) @ rx(0.075 + 0.62 * bow - 0.06 * pull_smooth)
    delta['neck'] = delta['chest'] @ rx(-0.07 - 0.26 * bow)
    delta['head'] = delta['neck'] @ rz(0.045 * sin(q)) @ rx(-0.02 - 0.14 * bow + 0.06 * bow_lag)

    cen = bones['pelvis'][0] + root
    trunk = cen + delta['pelvis'] @ (bones['spine'][0] - bones['pelvis'][0])
    chest = trunk + delta['spine'] @ (bones['chest'][0] - bones['spine'][0])

    # 宽稳微错站姿，双脚严格锁地不滑移
    for s, k in [(-1, '_r'), (1, '_l')]:
        hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])
        fx = _stance_foot_x(bones, k, s, widen=0.018 + 0.016 * bow)
        fy = 0.028 if s < 0 else -0.024
        foot = _clamp_reach(hip, V((fx, fy, ankle_z0)), _leg_len(bones, k) - 0.002)
        _ik(delta, bones, 'thigh' + k, 'calf' + k, hip, foot, (s * 0.24, -1.0, 0.08))
        delta['foot' + k] = rz(s * (0.045 + 0.02 * bow))
        delta['toe' + k] = delta['foot' + k]

        alen = _arm_len(bones, k)
        scale_a = alen / 0.275
        # 肩带在俯身时前伸下沉，提拉时略向后收紧
        clav = ry(-s * 0.045 * pull_smooth) @ rz(s * 0.06 * bow)
        shoulder = _solve_clav_shoulder(delta, bones, chest, k, clav_local=clav)

        if s < 0:
            # 右手略先探下抓绳/桶耳
            wrist = shoulder + V((
                -(0.050 + 0.010 * bow) * scale_a,
                -(0.064 + 0.097 * bow - 0.020 * pull_smooth) * scale_a,
                -(0.214 + 0.042 * bow - 0.048 * pull_smooth) * scale_a,
            ))
            pole = (-0.48, 0.72, -0.40)
        else:
            # 左手略高交错提拉，形成真实双手协力
            wrist = shoulder + V((
                (0.052 + 0.012 * bow_lag) * scale_a,
                -(0.070 + 0.046 * bow_lag) * scale_a,
                -(0.204 - 0.054 * bow + 0.024 * pull_smooth) * scale_a,
            ))
            pole = (0.48, 0.76, -0.38)

        wrist = _clamp_reach(shoulder, wrist, alen * 0.94, min_len=alen * 0.36)
        _ik(delta, bones, 'upperarm' + k, 'forearm' + k, shoulder, wrist, pole)
        delta['hand' + k] = delta['forearm' + k] @ ry(s * 0.07) @ rx(-0.12 * bow)
        delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.45 + 0.68 * lean))
        delta['grip' + k] = delta['hand' + k]

    return root, delta


# ---------------------------------------------------------------------------
# 非循环礼敬与惊叹反应（C² 起落：u=0 与 u=1 位置、速度、加速度全部归零）
# ---------------------------------------------------------------------------
def _pose_bless(bones, H, u):
    """祈福举手礼（78帧非循环，起落柔和自然，双脚稳扎地面）."""
    q = TAU * _clamp(u)
    ankle_z0 = bones['foot_l'][0].z

    rise = _window(q, 0.0, 1.45, 4.75, TAU)
    hold = _window(q, 0.85, 2.15, 4.25, 5.45)
    sway = sin(q) * rise

    root = V((0.004 * sway, -0.006 * rise, -0.012 - 0.008 * rise + 0.004 * hold))
    delta = {'root': Q()}
    delta['pelvis'] = rz(0.022 * sway) @ ry(-0.012 * sway) @ rx(0.015)
    delta['spine'] = delta['pelvis'] @ rx(0.055 - 0.072 * rise)
    delta['chest'] = delta['spine'] @ rx(0.070 - 0.088 * rise - 0.022 * hold)
    delta['neck'] = delta['chest'] @ rx(-0.052 - 0.145 * rise)
    delta['head'] = delta['neck'] @ rz(0.032 * sway) @ rx(-0.022 - 0.125 * rise)

    cen = bones['pelvis'][0] + root
    trunk = cen + delta['pelvis'] @ (bones['spine'][0] - bones['pelvis'][0])
    chest = trunk + delta['spine'] @ (bones['chest'][0] - bones['spine'][0])

    for s, k in [(-1, '_r'), (1, '_l')]:
        hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])
        fx = _stance_foot_x(bones, k, s, widen=0.008)
        foot = _clamp_reach(hip, V((fx, 0.010, ankle_z0)), _leg_len(bones, k) - 0.002)
        _ik(delta, bones, 'thigh' + k, 'calf' + k, hip, foot, (s * 0.22, -1.0, 0.08))
        delta['foot' + k] = rz(s * 0.035)
        delta['toe' + k] = delta['foot' + k]

        alen = _arm_len(bones, k)
        scale_a = alen / 0.275
        clav = ry(-s * 0.04 * rise)
        shoulder = _solve_clav_shoulder(delta, bones, chest, k, clav_local=clav)
        wrist = shoulder + V((
            s * (0.058 + 0.052 * rise) * scale_a,
            -(0.068 + 0.112 * rise) * scale_a,
            -(0.222 - 0.305 * rise) * scale_a,
        ))
        wrist = _clamp_reach(shoulder, wrist, alen * 0.94, min_len=alen * 0.35)
        _ik(delta, bones, 'upperarm' + k, 'forearm' + k, shoulder, wrist, (s * 0.56, 0.42, -0.45))
        delta['hand' + k] = delta['forearm' + k] @ rx(-0.42 * rise) @ ry(s * 0.18 * rise)
        delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.28 - 0.16 * rise))
        delta['grip' + k] = delta['hand' + k]

    return root, delta


def _pose_response(bones, H, clip, u):
    """Shelter / Flinch / Salute 三段非循环反应（承袭 responses.py 并强化 C² 起落、
    男女臂长适配及 Salute 后脚跟抬起时的前掌贴地刚体枢轴）。
    """
    q = TAU * _clamp(u)
    ankle_z0 = bones['foot_l'][0].z
    r_ball = bones['foot_l'][0].y - bones['toe_l'][0].y

    if clip == 'Shelter':
        enter = _window(q, 0.0, 1.05, 5.15, TAU)
        lift = _window(q, 0.28, 1.50, 4.65, 5.88)
        sway = sin(q) * enter
        glance = sin(q * 2.0) * _window(q, 0.65, 1.55, 4.70, 5.75)
        bow, crouch, twist, lean = (
            0.16 * enter + 0.024 * sway,
            0.046 * enter,
            -0.068 * enter + 0.024 * sway,
            0.042 * enter + 0.018 * sway,
        )
    elif clip == 'Flinch':
        # 惊惧反应起势快、收势稳
        enter = _window(q, 0.0, 0.60, 4.85, TAU)
        lift = _window(q, 0.12, 0.88, 4.35, 5.58)
        sway = sin(q) * enter
        glance = (_window(q, 0.45, 1.55, 3.55, 4.85) - _window(q, 2.0, 2.95, 4.20, 5.45)) * enter
        bow, crouch, twist, lean = (
            0.40 * enter + 0.065 * sin(q) * enter,
            0.120 * enter,
            -0.25 * enter + 0.045 * sway,
            -0.115 * enter + 0.042 * sway,
        )
    else:  # Salute
        enter = _window(q, 0.0, 1.12, 4.88, TAU)
        lift = _window(q, 0.30, 1.38, 4.70, 5.82)
        sway = sin(q) * enter
        glance = sin(q * 2.0) * _window(q, 0.72, 1.62, 4.58, 5.50)
        bow, crouch, twist, lean = (
            0.48 * enter + 0.032 * sin(q) * enter,
            0.148 * enter,
            -0.105 * enter + 0.018 * sway,
            0.046 * enter + 0.016 * sway,
        )

    root = V((0.004 * sway, 0.050 * bow + 0.022 * crouch, -0.014 - 0.64 * crouch))
    delta = {'root': Q(), 'pelvis': rz(twist * 0.65) @ rx(0.024 * enter)}
    delta['spine'] = delta['pelvis'] @ rz(twist * 0.35) @ ry(lean) @ rx(0.18 * bow + 0.06 * crouch)
    delta['chest'] = delta['spine'] @ rz(-twist * 0.48) @ ry(lean * 0.55) @ rx(0.22 * bow + 0.09 * crouch)

    if clip == 'Shelter':
        delta['neck'] = delta['chest'] @ rz(-0.04 * enter) @ rx(-0.26 * enter)
        delta['head'] = delta['neck'] @ rz(0.13 * glance) @ rx(-0.36 * enter) @ ry(0.055 * glance)
    elif clip == 'Flinch':
        delta['neck'] = delta['chest'] @ rx(0.24 * enter) @ ry(0.11 * enter)
        delta['head'] = delta['neck'] @ rz(0.44 * glance) @ rx(0.08 * enter) @ ry(-0.14 * enter - 0.06 * glance)
    else:
        delta['neck'] = delta['chest'] @ rx(0.17 * enter)
        delta['head'] = delta['neck'] @ rz(0.04 * glance) @ rx(0.27 * enter) @ ry(0.03 * glance)

    cen = bones['pelvis'][0] + root
    trunk = cen + delta['pelvis'] @ (bones['spine'][0] - bones['pelvis'][0])
    chest = trunk + delta['spine'] @ (bones['chest'][0] - bones['spine'][0])

    for s, k in [(-1, '_r'), (1, '_l')]:
        hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])
        fx = _stance_foot_x(bones, k, s, widen=0.012 + (0.008 * enter if clip == 'Flinch' else 0.0))

        # 抬跟时以前掌为贴地刚体枢轴，保证鞋底永不穿地
        yaw_out = s * 0.032
        ball_from_ankle_flat = rz(yaw_out) @ V((0.0, -r_ball, 0.0))
        ball_x = fx + ball_from_ankle_flat.x
        if clip == 'Salute':
            if s < 0:
                # 右脚后撤、脚跟平滑抬起
                ball_y = (0.022 + 0.018 * enter) + ball_from_ankle_flat.y
                alpha = 0.34 * enter
                ax, ay, az = _foot_kinematics_from_ball(ball_x, ball_y, alpha, yaw_out, r_ball, ankle_z0)
                toe_bend = -alpha * 0.96
            else:
                # 左脚踏实承重，平贴地面
                ax, ay, az, alpha, toe_bend = fx, -0.056 - 0.032 * enter, ankle_z0, 0.0, 0.0
        elif clip == 'Flinch':
            ball_y = (0.014 + 0.018 * enter) + ball_from_ankle_flat.y
            alpha = 0.14 * enter
            ax, ay, az = _foot_kinematics_from_ball(ball_x, ball_y, alpha, yaw_out, r_ball, ankle_z0)
            toe_bend = -alpha * 0.95
        else:  # Shelter
            ball_y = (0.014 + 0.014 * enter) + ball_from_ankle_flat.y
            alpha = 0.07 * enter
            ax, ay, az = _foot_kinematics_from_ball(ball_x, ball_y, alpha, yaw_out, r_ball, ankle_z0)
            toe_bend = -alpha * 0.95

        foot = _clamp_reach(hip, V((ax, ay, az)), _leg_len(bones, k) - 0.002)
        _ik(delta, bones, 'thigh' + k, 'calf' + k, hip, foot, (s * 0.22, -1.0, 0.07))
        delta['foot' + k] = rz(yaw_out) @ rx(alpha) @ ry(-s * 0.025 * enter)
        delta['toe' + k] = delta['foot' + k] @ rx(toe_bend)

        alen = _arm_len(bones, k)
        scale_a = alen / 0.275
        shoulder = _solve_clav_shoulder(delta, bones, chest, k, clav_local=rz(s * twist * 0.05))

        delta['forearm' + k] = Q()
        if clip == 'Shelter':
            if s < 0:
                wrist = shoulder + V((
                    -(0.074 + 0.014 * enter) * scale_a,
                    -(0.136 + 0.020 * enter) * scale_a,
                    (-0.172 + 0.372 * lift) * scale_a,
                ))
                pole = (-0.55, 0.45, -0.42)
                delta['hand' + k] = rx(-0.72 * lift) @ ry(-0.32 * lift) @ rz(-0.08 * lift)
            else:
                wrist = shoulder + V((
                    (0.048 - 0.008 * enter) * scale_a,
                    -(0.086 + 0.018 * enter) * scale_a,
                    (-0.194 + 0.358 * lift) * scale_a,
                ))
                pole = (0.62, 0.32, -0.46)
                delta['hand' + k] = rx(-0.46 * lift) @ ry(0.40 * lift) @ rz(0.14 * lift)
            delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.08 - 0.05 * lift))
            delta['grip' + k] = delta['hand' + k] @ rz(-s * 0.22 * lift)
        elif clip == 'Flinch':
            if s < 0:
                wrist = shoulder + V((
                    -(0.056 + 0.012 * enter) * scale_a,
                    -(0.074 + 0.028 * enter) * scale_a,
                    (-0.210 + 0.372 * lift) * scale_a,
                ))
                pole = (-0.68, -0.12, -0.30)
                delta['hand' + k] = rx(-0.90 * lift) @ ry(-0.48 * lift) @ rz(0.30 * lift)
                delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.16 + 0.58 * lift))
            else:
                wrist = shoulder + V((
                    (0.050 + 0.008 * enter) * scale_a,
                    -(0.086 + 0.024 * enter) * scale_a,
                    (-0.194 + 0.378 * lift) * scale_a,
                ))
                pole = (0.70, -0.10, -0.26)
                delta['hand' + k] = rx(-0.80 * lift) @ ry(0.44 * lift) @ rz(0.26 * lift)
                delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.16 + 0.54 * lift))
            delta['grip' + k] = delta['hand' + k] @ rz(-s * 0.10 * lift)
        else:  # Salute
            if s < 0:
                wrist = shoulder + V((
                    (-0.052 + 0.140 * enter) * scale_a,
                    -(0.054 + 0.076 * enter) * scale_a,
                    (-0.226 + 0.152 * lift) * scale_a,
                ))
                pole = (-0.42, -0.60, -0.68)
                delta['hand' + k] = rx(-0.28 * lift) @ ry(0.84 * lift) @ rz(0.56 * lift)
                delta['fingers' + k] = delta['hand' + k] @ rz(-s * 0.08 * lift)
            else:
                wrist = shoulder + V((
                    (0.036 + 0.018 * enter) * scale_a,
                    -(0.082 + 0.026 * enter) * scale_a,
                    (-0.228 + 0.020 * lift) * scale_a,
                ))
                pole = (0.56, 0.20, -0.56)
                delta['hand' + k] = ry(s * 0.06 * lift)
                delta['fingers' + k] = delta['hand' + k] @ rz(-s * (0.20 + 0.32 * lift))
            delta['grip' + k] = delta['hand' + k] @ rz(-s * 0.15 * lift)

        wrist = _clamp_reach(shoulder, wrist, alen * 0.94, min_len=alen * 0.30)
        _ik(delta, bones, 'upperarm' + k, 'forearm' + k, shoulder, wrist, pole)
        for part in ('hand', 'fingers', 'grip'):
            delta[part + k] = delta['forearm' + k] @ delta[part + k]

    return root, delta


# ---------------------------------------------------------------------------
# 对外主入口：可直接替换 UE5/Fjordkin/Tools/characters.py 内同名 pose 函数
# ---------------------------------------------------------------------------
def _compute_pose(bones, H, clip, u):
    if clip not in CLIPS:
        raise ValueError(f'Unknown clip: {clip!r} (expected one of {list(CLIPS)})')
    if clip in ('Walk', 'Carry'):
        return _pose_gait(bones, H, clip, u)
    if clip == 'Idle':
        return _pose_idle(bones, H, u)
    if clip == 'Work':
        return _pose_work(bones, H, u)
    if clip == 'Draw':
        return _pose_draw(bones, H, u)
    if clip == 'Bless':
        return _pose_bless(bones, H, u)
    return _pose_response(bones, H, clip, u)


def pose(rig, bones, H, clip, u):
    """计算并写入 rig 的单帧骨骼姿态（签名与原 characters.pose 完全一致）.

    参数:
      rig:   Blender Armature 对象（需含 rig.pose.bones）
      bones: characters.skeleton 返回的 spec 字典 {name: (head_V, tail_V, parent)}
      H:     角色身高（Finn=181, Eira=168）
      clip:  CLIPS 中 9 段动作名称之一
      u:     归一化进度 [0.0, 1.0]（frame t/frames）
    """
    root, delta = _compute_pose(bones, H, clip, u)

    # 转换到局部空间四元数（与原 characters.pose 第 393-399 行严格一致）
    for name, (_, _, par) in bones.items():
        pb = rig.pose.bones[name]
        r = pb.bone.matrix_local.to_quaternion()
        parent = delta[par] if par else Q()
        result = r.inverted() @ parent.inverted() @ delta[name] @ r
        if result.dot(pb.rotation_quaternion) < 0.0:
            result.negate()
        pb.rotation_quaternion = result
        if name == 'pelvis':
            pb.location = r.inverted() @ (root * H)


# ---------------------------------------------------------------------------
# 独立可执行自检（不依赖 Blender / Unity，直接运行 python motion.py）
# ---------------------------------------------------------------------------
def _build_spec(woman):
    """复刻 characters.skeleton 的骨架比例，用于独立数值验证."""
    spec = {}

    def bone(name, head, tail, parent=None):
        spec[name] = (V(head), V(tail), parent)

    bone('root', (0, 0, 0), (0, 0, 0.08))
    bone('pelvis', (0, 0, 0.468), (0, 0, 0.55), 'root')
    bone('spine', (0, 0, 0.55), (0, 0, 0.687), 'pelvis')
    bone('chest', (0, 0, 0.687), (0, 0, 0.793), 'spine')
    bone('neck', (0, 0, 0.793), (0, -0.006, 0.844), 'chest')
    bone('head', (0, -0.006, 0.844), (0, -0.008, 0.957), 'neck')
    for s, k in [(-1, '_r'), (1, '_l')]:
        hip = (s * (0.046 if woman else 0.055), 0, 0.468)
        knee = (s * (0.046 if woman else 0.079), -0.008, 0.256)
        ankle = (s * (0.035 if woman else 0.10), 0.019, 0.058)
        toe = (ankle[0] + s * 0.008, -0.047, 0.025)
        shoulder = (s * (0.096 if woman else 0.103), 0.021 if woman else 0.029, 0.762)
        elbow = (s * (0.229 if woman else 0.249), 0.029 if woman else 0.033, 0.762)
        wrist = (s * (0.365 if woman else 0.386), 0.027 if woman else 0.009, 0.767)
        palm = (s * (0.404 if woman else 0.423), 0.025 if woman else -0.002, 0.769)
        tip = (s * (0.45 if woman else 0.473), 0.024 if woman else -0.008, 0.769)
        bone('thigh' + k, hip, knee, 'pelvis')
        bone('calf' + k, knee, ankle, 'thigh' + k)
        bone('foot' + k, ankle, toe, 'calf' + k)
        bone('toe' + k, toe, (toe[0] + s * 0.012, -0.081, 0.018), 'foot' + k)
        bone('clavicle' + k, (s * 0.014, 0.01, 0.763), shoulder, 'chest')
        bone('upperarm' + k, shoulder, elbow, 'clavicle' + k)
        bone('forearm' + k, elbow, wrist, 'upperarm' + k)
        bone('hand' + k, wrist, palm, 'forearm' + k)
        bone('fingers' + k, palm, tip, 'hand' + k)
        bone('grip' + k, palm, (palm[0], palm[1], palm[2] + 0.013), 'hand' + k)
    return spec


def _fk_world(bones, root, delta):
    """简单正向运动学，用于验证骨长守恒、脚底贴地与右手稳定性."""
    heads = {}
    tails = {}
    for name, (h_rest, t_rest, par) in bones.items():
        if name == 'root':
            head = h_rest
        elif name == 'pelvis':
            head = h_rest + root
        else:
            par_head = bones[par][0]
            head = heads[par] + delta[par] @ (h_rest - par_head)
        heads[name] = head
        tails[name] = head + delta[name] @ (t_rest - h_rest)
    return heads, tails


def _self_test():
    """运行男女双骨架全 9 段动作数值检查并打印中文简报."""
    print('=== 霜湾游群 motion.py 独立数值自检 ===')
    all_ok = True
    for who, woman, H in [('Finn(男)', False, 181), ('Eira(女)', True, 168)]:
        bones = _build_spec(woman)
        rest_lens = {n: (t - h).length for n, (h, t, _) in bones.items()}
        print(f'\n[{who}, H={H}cm]')
        for clip, frames in CLIPS.items():
            frames *= 2
            max_len_err = 0.0
            max_leg_ext = 0.0
            max_arm_ext = 0.0
            min_sole_z = 999.0
            # 计算首尾位置与速度连续性
            r0, d0 = _compute_pose(bones, H, clip, 0.0)
            r1, d1 = _compute_pose(bones, H, clip, 1.0)
            h0, _ = _fk_world(bones, r0, d0)
            h1, _ = _fk_world(bones, r1, d1)
            end_pos_err = max((h1[n] - h0[n]).length for n in bones)

            eps = 1e-4
            r0p, d0p = _compute_pose(bones, H, clip, eps)
            r1m, d1m = _compute_pose(bones, H, clip, 1.0 - eps)
            h0p, _ = _fk_world(bones, r0p, d0p)
            h1m, _ = _fk_world(bones, r1m, d1m)
            # 归一化帧速率差（以每周期为单位）
            end_vel_err = max(
                (((h0p[n] - h0[n]) / eps) - ((h1[n] - h1m[n]) / eps)).length
                for n in bones
            )

            rh_pts = []
            stance_vel_err = 0.0
            prev_contact = {'_l': None, '_r': None}
            for t in range(frames + 1):
                u = t / frames
                root, delta = _compute_pose(bones, H, clip, u)
                heads, tails = _fk_world(bones, root, delta)
                for n in bones:
                    err = abs((tails[n] - heads[n]).length - rest_lens[n])
                    if err > max_len_err:
                        max_len_err = err
                for k in ('_l', '_r'):
                    leg_d = (heads['foot' + k] - heads['thigh' + k]).length / _leg_len(bones, k)
                    arm_d = (heads['hand' + k] - heads['upperarm' + k]).length / _arm_len(bones, k)
                    max_leg_ext = max(max_leg_ext, leg_d)
                    max_arm_ext = max(max_arm_ext, arm_d)
                    # 脚底关键点高度（脚踝下 0.058 对应靴底，计算脚跟和前掌点）
                    foot_r = delta['foot' + k]
                    heel_z = (heads['foot' + k] + foot_r @ V((0.0, 0.032, -0.058))).z
                    ball_z = (heads['foot' + k] + foot_r @ V((0.0, -0.066, -0.058))).z
                    min_sole_z = min(min_sole_z, heel_z, ball_z)

                    if clip in GAIT_PARAMS:
                        ph = (u + (0.5 if k == '_r' else 0.0)) % 1.0
                        p = GAIT_PARAMS[clip]
                        if ph <= p['duty'] - 1e-6:
                            if ph <= p['t_flat']:
                                cp = heads['foot' + k] + foot_r @ V((0.0, p['heel_back'], -0.058))
                                tag = 'heel'
                            elif ph <= p['t_heel_off']:
                                cp = heads['foot' + k] + foot_r @ V((0.0, 0.0, -0.058))
                                tag = 'flat'
                            else:
                                cp = heads['foot' + k] + foot_r @ V((0.0, -0.066, -0.058))
                                tag = 'ball'
                            prev = prev_contact[k]
                            if prev is not None and prev[0] == tag and ph > prev[1]:
                                dt = ph - prev[1]
                                vy_err = abs((cp.y - prev[2].y) / dt - p['stride'])
                                vx_err = abs((cp.x - prev[2].x) / dt)
                                stance_vel_err = max(stance_vel_err, vy_err, vx_err)
                            prev_contact[k] = (tag, ph, cp)
                        else:
                            prev_contact[k] = None
                if clip == 'Carry':
                    rh_pts.append(heads['hand_r'])

            status = 'OK'
            if stance_vel_err > 0.002 or max_len_err > 1e-6 or end_pos_err > 1e-4 or end_vel_err > 0.02 or min_sole_z < -0.004:
                status = 'WARN'
                all_ok = False
            if clip in GAIT_PARAMS:
                p = GAIT_PARAMS[clip]
                r_td, d_td = _compute_pose(bones, H, clip, p['duty'])
                r_tp, d_tp = _compute_pose(bones, H, clip, p['duty'] - eps)
                r_tn, d_tn = _compute_pose(bones, H, clip, p['duty'] + eps)
                h_td, _ = _fk_world(bones, r_td, d_td)
                h_tp, _ = _fk_world(bones, r_tp, d_tp)
                h_tn, _ = _fk_world(bones, r_tn, d_tn)
                to_vel_err = (
                    ((h_tn['foot_l'] - h_td['foot_l']) / eps)
                    - ((h_td['foot_l'] - h_tp['foot_l']) / eps)
                ).length
            else:
                to_vel_err = 0.0

            extra = ''
            if clip in GAIT_PARAMS:
                extra += f' 支撑滑移误差={stance_vel_err:.1e} 离地速度差={to_vel_err:.4f}'
            if clip == 'Carry' and rh_pts:
                dx = max(p.x for p in rh_pts) - min(p.x for p in rh_pts)
                dy = max(p.y for p in rh_pts) - min(p.y for p in rh_pts)
                dz = max(p.z for p in rh_pts) - min(p.z for p in rh_pts)
                extra += f' 右手摆动=(x:{dx:.4f},y:{dy:.4f},z:{dz:.4f})'
            print(
                f'  {clip:8s} ({frames:2d}f) [{status}] '
                f'骨长差={max_len_err:.1e} 腿伸={max_leg_ext:.3f} 臂伸={max_arm_ext:.3f} '
                f'最低鞋底={min_sole_z:+.4f} 首尾pos={end_pos_err:.1e} vel={end_vel_err:.4f}{extra}'
            )
    if all_ok:
        print('\n全部检查通过。')
    else:
        print('\n存在 WARN 项，请查看上方明细。')
    return 0 if all_ok else 1


if __name__ == '__main__':
    raise SystemExit(_self_test())
