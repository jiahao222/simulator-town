"""霜湾游群 (Fjordkin) 休闲与劳作扩展动作模块 (5 段循环动作).

复用 Unity/Fjordkin/Tools/motion.py 的数学工具、解析两骨 IK、锁骨求解与脚掌刚体枢轴，
保持与 characters.py / bake.py 完全一致的骨架层级、Blender 4.5 坐标系与调用接口：
  +X = 角色左侧 (_l, s=+1),  -X = 角色右侧 (_r, s=-1)
  -Y = 角色前方,              +Y = 角色后方
  +Z = 上方

动作清单（30 fps 原始帧数，Blender 60 fps 烘焙重采样，全循环首尾 C¹ 连续）：
  Dance  (90f)  围火踏步扭肩举手跳舞
  Chat   (116f) 对谈手势点头
  Rest   (142f) 蹲坐放松望火
  Chop   (55f)  双手劈木前倾回收
  Paddle (80f)  稳定半蹲双手划桨
"""
from math import cos, pi, sin, sqrt
from pathlib import Path
import sys

try:
    import motion as m
except ImportError:
    _tools_dir = Path(__file__).resolve().parents[4] / 'Unity' / 'Fjordkin' / 'Tools'
    if str(_tools_dir) not in sys.path:
        sys.path.insert(0, str(_tools_dir))
    import motion as m

TAU = m.TAU
V = m.V
Q = m.Q
rx = m.rx
ry = m.ry
rz = m.rz

# 5 段动作帧数（30 fps，末帧 u=1 与首帧 u=0 对齐）
CLIPS = {
    'Dance': 90,
    'Chat': 116,
    'Rest': 142,
    'Chop': 55,
    'Paddle': 80,
}

LOOP_CLIPS = ('Dance', 'Chat', 'Rest', 'Chop', 'Paddle')


# ---------------------------------------------------------------------------
# 周期插值与运动学辅助工具
# ---------------------------------------------------------------------------
def _periodic_spline(u, keys):
    """周期三次 Hermite 样条（键点按 t∈[0,1) 升序），保证首尾位置与速度严格连续."""
    u = u % 1.0
    n = len(keys)
    ts = [k[0] for k in keys]
    vs = [k[1] for k in keys]

    # 计算循环节点切线（加权中心差分，抑制非均匀键距下的过冲）
    tangents = []
    for i in range(n):
        t_prev, v_prev = ts[(i - 1) % n], vs[(i - 1) % n]
        t_curr, v_curr = ts[i], vs[i]
        t_next, v_next = ts[(i + 1) % n], vs[(i + 1) % n]
        dt_l = (t_curr - t_prev) % 1.0
        dt_r = (t_next - t_curr) % 1.0
        if dt_l < 1e-6 or dt_r < 1e-6:
            tangents.append(0.0)
            continue
        s_l = (v_curr - v_prev) / dt_l
        s_r = (v_next - v_curr) / dt_r
        # 仅在同向时取调和/加权平均，极值点切线置 0 防止过冲
        if s_l * s_r <= 0.0:
            tangents.append(0.0)
        else:
            w_l = dt_r / (dt_l + dt_r)
            w_r = dt_l / (dt_l + dt_r)
            tangents.append(w_l * s_l + w_r * s_r)

    # 定位区间 [i, (i+1)%n]
    idx = n - 1
    for i in range(n):
        if u >= ts[i]:
            idx = i
        else:
            break
    j = (idx + 1) % n
    t0, v0, m0 = ts[idx], vs[idx], tangents[idx]
    t1, v1, m1 = ts[j], vs[j], tangents[j]
    span = (t1 - t0) % 1.0
    if span < 1e-9:
        return v0
    local_t = ((u - t0) % 1.0) / span
    return m._hermite(v0, m0, v1, m1, local_t, span)


def _periodic_bump(u, center, half_width):
    """围绕 center 的 C² 周期单峰窗函数（值域 [0, 1]，边缘值/一阶/二阶导数为 0）."""
    d = abs((u - center + 0.5) % 1.0 - 0.5)
    if d >= half_width:
        return 0.0
    x = d / half_width
    # (1 - x^2)^3：比 cos 窗收放更集中，且边缘 C² 平滑
    t = 1.0 - x * x
    return t * t * t


def _chain_trunk(bones, root, delta):
    """由 root 与骨盆/脊柱旋转递推髋中心、脊柱基点与胸廓基点."""
    cen = bones['pelvis'][0] + root
    trunk = cen + delta['pelvis'] @ (bones['spine'][0] - bones['pelvis'][0])
    chest = trunk + delta['spine'] @ (bones['chest'][0] - bones['spine'][0])
    return cen, trunk, chest


def _solve_planted_foot(delta, bones, cen, s, k, fx, fy, yaw_out, alpha=0.0):
    """将单脚稳固锁定于地面；当 alpha>0（抬跟）时以前掌为刚体枢轴防止鞋底穿地."""
    ankle_z0 = bones['foot' + k][0].z
    r_ball = bones['foot' + k][0].y - bones['toe' + k][0].y
    hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])

    if alpha > 1e-6:
        ball_off = rz(yaw_out) @ V((0.0, -r_ball, 0.0))
        ball_x = fx + ball_off.x
        ball_y = fy + ball_off.y
        ax, ay, az = m._foot_kinematics_from_ball(ball_x, ball_y, alpha, yaw_out, r_ball, ankle_z0)
        toe_bend = -alpha * 0.96
    else:
        ax, ay, az = fx, fy, ankle_z0
        alpha = 0.0
        toe_bend = 0.0

    foot = m._clamp_reach(hip, V((ax, ay, az)), m._leg_len(bones, k) - 0.0022, min_len=0.16)
    return hip, foot, yaw_out, alpha, toe_bend


def _apply_foot_and_leg(delta, bones, hip, foot, s, k, yaw_out, alpha, toe_bend, pole):
    """执行腿部两骨 IK 并写入脚掌与脚趾世界姿态."""
    m._ik(delta, bones, 'thigh' + k, 'calf' + k, hip, foot, pole)
    delta['foot' + k] = rz(yaw_out) @ rx(alpha)
    delta['toe' + k] = delta['foot' + k] @ rx(toe_bend)


def _solve_arm_pose(delta, bones, chest, s, k, shoulder, wrist, pole, hand_local, finger_curl, grip_extra=0.0):
    """在安全可达球壳内解算手臂两骨 IK，并写入手掌/手指/握持点姿态."""
    alen = m._arm_len(bones, k)
    wrist = m._clamp_reach(shoulder, wrist, alen * 0.935, min_len=alen * 0.34)
    m._ik(delta, bones, 'upperarm' + k, 'forearm' + k, shoulder, wrist, pole)
    delta['hand' + k] = delta['forearm' + k] @ hand_local
    delta['fingers' + k] = delta['hand' + k] @ rz(-s * finger_curl)
    delta['grip' + k] = delta['hand' + k] @ rz(-s * grip_extra)


def _pair_grip_targets(center, axis_dir, sep, shoulder_r=None, shoulder_l=None, max_r=None, max_l=None, right_is_upper=True):
    """按刚性握柄中心、单位方向与双手间距计算左右手腕目标，必要时微调中心保持双手距离严格恒定."""
    d = axis_dir.normalized()
    if d.length < 1e-6:
        d = V((0.0, 0.0, 1.0))
    half = 0.5 * sep
    off_r = d * half if right_is_upper else -d * half
    off_l = -off_r
    c = V(center)
    # 若提供双肩与最大半径，则迭代将握柄中心轻轻拉回双球交集内，保证两手距离不因 IK 限幅失真
    if shoulder_r is not None and shoulder_l is not None and max_r is not None and max_l is not None:
        for _ in range(6):
            moved = False
            for sh, off, lim in ((shoulder_r, off_r, max_r), (shoulder_l, off_l, max_l)):
                target = c + off
                diff = target - sh
                dist = diff.length
                if dist > lim and dist > 1e-6:
                    c = c - diff * ((dist - lim) / dist)
                    moved = True
            if not moved:
                break
    return c + off_r, c + off_l


def _arm_scale(bones):
    """男女臂长归一化系数，保证双手协同动作在不同身高骨架上比例一致."""
    avg_a = 0.5 * (m._arm_len(bones, '_l') + m._arm_len(bones, '_r'))
    return avg_a / 0.277


# ---------------------------------------------------------------------------
# 1. Dance (90f @ 30fps) — 围火踏步扭肩举手跳舞
# ---------------------------------------------------------------------------
def _pose_dance(bones, H, u):
    """原始部落围火欢舞：左右交替抬脚重踏、扭肩扭胯、双臂高举交替欢呼."""
    u = u % 1.0
    q = TAU * u
    # 全周期 4 拍重踏（2 个完整左右交替步），u=0/1 处于双脚平稳触地过渡点
    beat = 2.0 * q
    # 双拍踩点律动：抬脚时胯部略升，踩地瞬间下沉缓冲
    bounce = 0.5 - 0.5 * cos(4.0 * q - 0.35)
    # 缓慢左右换边主导（u∈[0,0.5) 右手高举左肩压低，u∈[0.5,1.0) 左手高举右肩压低）
    arm_alt = sin(q)
    arm_alt_lag = sin(q - 0.38)
    # 扭胯与踏步同步（2q）
    step_alt = sin(beat)
    step_alt_lag = sin(beat - 0.32)

    # 左右脚各自在半周期内抬起并向前外侧轻踏，其余时间以前掌为轴随节拍微弹
    def _dance_foot(s, k, phase):
        lift = _periodic_bump(phase, 0.25, 0.17)
        step_fwd = _periodic_bump(phase, 0.25, 0.20)
        fx = m._stance_foot_x(bones, k, s, widen=0.028 + 0.016 * step_fwd)
        fy = 0.008 - 0.056 * step_fwd
        ankle_z0 = bones['foot' + k][0].z
        r_ball = bones['foot' + k][0].y - bones['toe' + k][0].y
        yaw_out = s * (0.14 + 0.05 * step_fwd)
        hip = cen + delta['pelvis'] @ (bones['thigh' + k][0] - bones['pelvis'][0])

        if lift > 1e-5:
            # 抬脚踏步相：离地最高约 0.088H，略带自然跖屈脚尖下垂
            az = ankle_z0 + 0.088 * lift
            alpha = 0.22 * lift
            toe_bend = -0.10 * lift
            foot = m._clamp_reach(hip, V((fx, fy, az)), m._leg_len(bones, k) - 0.0022, min_len=0.17)
        else:
            # 支撑相：严格贴地，随节拍做柔和的前掌弹跳（抬跟不穿地）
            heel_pop = 0.08 * (0.5 - 0.5 * cos(4.0 * q - 0.15)) * (1.0 - _periodic_bump(phase, 0.25, 0.24))
            hip, foot, yaw_out, alpha, toe_bend = _solve_planted_foot(
                delta, bones, cen, s, k, fx, fy, yaw_out, alpha=heel_pop
            )
        return hip, foot, yaw_out, alpha, toe_bend

    # 骨盆：幅度充沛的左右摆荡、踩点下沉与热情前倾（使用 arm_alt² 保证首尾 C^∞ 光滑）
    arm_energy = arm_alt * arm_alt
    sway_x = 0.044 * step_alt
    surge_y = -0.012 * cos(beat)
    root = V((
        sway_x,
        surge_y,
        -0.056 - 0.036 * bounce - 0.008 * arm_energy,
    ))
    delta = {'root': Q()}
    pelvis_yaw = -0.18 * step_alt_lag + 0.08 * arm_alt
    pelvis_list = -0.095 * step_alt
    pelvis_tilt = 0.075 + 0.032 * bounce
    delta['pelvis'] = rz(pelvis_yaw) @ ry(pelvis_list) @ rx(pelvis_tilt)

    # 脊柱与胸廓：明显反向扭转 + 律动甩肩，一眼看出在跳舞
    spine_yaw = -pelvis_yaw * 0.65 + 0.14 * arm_alt_lag
    chest_yaw = -pelvis_yaw * 0.85 + 0.18 * arm_alt
    shoulder_roll = -0.13 * arm_alt_lag - 0.06 * step_alt
    delta['spine'] = (
        delta['pelvis']
        @ rz(spine_yaw)
        @ ry(-pelvis_list * 0.55 + shoulder_roll * 0.45)
        @ rx(0.08 - 0.045 * bounce + 0.025 * cos(q))
    )
    delta['chest'] = (
        delta['spine']
        @ rz(chest_yaw)
        @ ry(shoulder_roll * 0.72)
        @ rx(0.06 - 0.055 * bounce - 0.035 * arm_energy)
    )
    # 头部欢快随节奏点头，并略微转向高举的一侧/火堆
    delta['neck'] = (
        delta['chest']
        @ rz(-chest_yaw * 0.35 + 0.08 * arm_alt)
        @ ry(-shoulder_roll * 0.35)
        @ rx(-0.08 + 0.04 * bounce)
    )
    delta['head'] = (
        delta['neck']
        @ rz(0.14 * arm_alt_lag + 0.05 * step_alt)
        @ ry(0.06 * arm_alt)
        @ rx(-0.10 + 0.075 * bounce)
    )

    cen, _, chest = _chain_trunk(bones, root, delta)

    # 左脚在 [0, 0.5) 的前半段抬踏，右脚在后半段抬踏（step_u = (2*u) % 1）
    step_u = (2.0 * u) % 1.0
    for s, k, ph in [(-1, '_r', (step_u + 0.5) % 1.0), (1, '_l', step_u)]:
        hip, foot, yaw_out, alpha, toe_bend = _dance_foot(s, k, ph)
        _apply_foot_and_leg(
            delta, bones, hip, foot, s, k, yaw_out, alpha, toe_bend,
            pole=(s * 0.42, -1.0, 0.14),
        )

    # 双臂：一只高举过头（清晰剪影）同时另一只胸前/腰侧随拍击打摆动，交替切换
    a_scale = _arm_scale(bones)
    for s, k in [(-1, '_r'), (1, '_l')]:
        # raise_w 在 0（低摆）与 1（高举过头）之间 C^∞ 平滑切换
        raise_raw = 0.5 + 0.5 * (-s * arm_alt)
        raise_w = m.smoother(0.08, 0.92, raise_raw)
        pump = sin(beat + (0.0 if s < 0 else 0.6))

        # 举手侧锁骨上耸，压低侧微沉，强化原始扭肩感
        clav_lift = 0.115 * raise_w - 0.032 * (1.0 - raise_w) + 0.025 * bounce
        clav_yaw = s * (0.065 * raise_w - 0.055 * pump * (1.0 - raise_w))
        shoulder = m._solve_clav_shoulder(
            delta, bones, chest, k,
            clav_local=rz(clav_yaw) @ ry(-s * clav_lift),
        )

        # 高举目标：高于肩部 0.195H（显著超过头顶），留出自然微屈肘与头部安全间距
        hi_x = s * (0.128 + 0.022 * cos(beat)) * a_scale
        hi_y = -(0.062 + 0.024 * pump) * a_scale
        hi_z = (0.196 + 0.022 * bounce) * a_scale

        # 低摆目标：胸腰之间有力横向甩摆，拉大与高举手的高度反差
        lo_x = s * (0.105 + 0.030 * (1.0 - raise_w)) * a_scale
        lo_y = -(0.125 + 0.032 * pump) * a_scale
        lo_z = -(0.118 - 0.042 * bounce + 0.020 * pump) * a_scale

        wrist = shoulder + V((
            lo_x + (hi_x - lo_x) * raise_w,
            lo_y + (hi_y - lo_y) * raise_w,
            lo_z + (hi_z - lo_z) * raise_w,
        ))
        # 肘部随举高从外下转向外侧，避免手臂反转弹跳
        pole = (
            s * (0.76 + 0.16 * raise_w),
            0.38 - 0.56 * raise_w,
            -0.52 + 0.12 * raise_w,
        )
        hand_local = rx(-0.28 * raise_w + 0.14 * bounce) @ ry(s * (0.18 + 0.12 * raise_w)) @ rz(s * 0.14 * pump)
        finger_curl = 0.20 + 0.16 * (1.0 - raise_w) + 0.08 * bounce
        _solve_arm_pose(delta, bones, chest, s, k, shoulder, wrist, pole, hand_local, finger_curl)

    return root, delta


# ---------------------------------------------------------------------------
# 2. Chat (116f @ 30fps) — 对谈手势点头
# ---------------------------------------------------------------------------
def _pose_chat(bones, H, u):
    """火边温暖交谈：自然错步站姿、胸腰间轮流摊手比划、清晰单/双点头与眼神交流."""
    u = u % 1.0
    q = TAU * u

    # 缓慢自然重心左右转移 + 呼吸
    shift = sin(q) + 0.14 * sin(2.0 * q - 0.4)
    breath = 0.5 - 0.5 * cos(2.0 * q)

    # 三段交谈手势窗口（均在胸腰高度展开，远低于肩头，一眼区别于 Dance）
    gest_r = _periodic_bump(u, 0.20, 0.21) + 0.55 * _periodic_bump(u, 0.46, 0.18)
    gest_l = _periodic_bump(u, 0.46, 0.18) * 0.80 + _periodic_bump(u, 0.72, 0.20)
    gest_r = min(1.0, gest_r)
    gest_l = min(1.0, gest_l)
    emphasis = max(gest_r, gest_l)

    # 清晰点头曲线：0.36 处一次深点头倾听认同，0.68~0.80 处轻快双点头回应
    nod = (
        0.22 * _periodic_bump(u, 0.36, 0.11)
        + 0.17 * _periodic_bump(u, 0.67, 0.08)
        + 0.15 * _periodic_bump(u, 0.81, 0.08)
    )
    # 视线微转：配合左右手势轮流看向对方
    look_yaw = 0.16 * sin(q - 0.25) + 0.05 * sin(2.0 * q)
    head_tilt = 0.095 * sin(q + 0.55)

    root = V((
        0.026 * shift,
        -0.008 * emphasis + 0.004 * cos(q),
        -0.024 - 0.007 * abs(shift) + 0.004 * breath - 0.006 * nod,
    ))
    delta = {'root': Q()}
    pelvis_yaw = 0.068 * sin(q - 0.3)
    pelvis_list = -0.042 * shift
    delta['pelvis'] = rz(pelvis_yaw) @ ry(pelvis_list) @ rx(0.025 + 0.012 * emphasis)

    delta['spine'] = (
        delta['pelvis']
        @ rz(-pelvis_yaw * 0.42 + 0.055 * (gest_l - gest_r))
        @ ry(-pelvis_list * 0.62)
        @ rx(0.058 + 0.036 * emphasis - 0.014 * breath)
    )
    delta['chest'] = (
        delta['spine']
        @ rz(-pelvis_yaw * 0.38 + 0.068 * (gest_l - gest_r))
        @ ry(-pelvis_list * 0.38)
        @ rx(0.065 + 0.032 * emphasis - 0.020 * breath)
    )
    delta['neck'] = (
        delta['chest']
        @ rz(look_yaw * 0.42)
        @ ry(head_tilt * 0.35)
        @ rx(-0.042 + 0.065 * nod)
    )
    delta['head'] = (
        delta['neck']
        @ rz(look_yaw * 0.68)
        @ ry(head_tilt * 0.72)
        @ rx(-0.028 + 0.175 * nod + 0.018 * sin(2.0 * q))
    )

    cen, _, chest = _chain_trunk(bones, root, delta)

    # 双脚松弛错步稳固贴地（零滑步）
    for s, k in [(-1, '_r'), (1, '_l')]:
        fx = m._stance_foot_x(bones, k, s, widen=0.018)
        fy = 0.036 if s < 0 else -0.044
        hip, foot, yaw_out, alpha, toe_bend = _solve_planted_foot(
            delta, bones, cen, s, k, fx, fy, yaw_out=s * 0.085, alpha=0.0
        )
        _apply_foot_and_leg(
            delta, bones, hip, foot, s, k, yaw_out, alpha, toe_bend,
            pole=(s * 0.28, -1.0, 0.09),
        )

    # 双手交谈手势：低落放松 <-> 胸前微外摊掌讲解
    a_scale = _arm_scale(bones)
    for s, k, gw in [(-1, '_r', gest_r), (1, '_l', gest_l)]:
        clav_lift = 0.018 * breath + 0.028 * gw
        clav_yaw = s * (0.042 * gw)
        shoulder = m._solve_clav_shoulder(
            delta, bones, chest, k,
            clav_local=rz(clav_yaw) @ ry(-s * clav_lift),
        )
        # 放松位在髋前略低，手势位抬至胃胸高度并向前外打开（留出舒适屈肘余量）
        beat_hand = sin(2.0 * q + (0.0 if s < 0 else 1.2))
        rest_w = V((s * 0.066 * a_scale, -0.074 * a_scale, -0.214 * a_scale))
        talk_w = V((
            s * (0.094 + 0.026 * gw) * a_scale,
            -(0.166 + 0.018 * beat_hand) * a_scale,
            -(0.116 - 0.024 * beat_hand) * a_scale,
        ))
        wrist = shoulder + rest_w * (1.0 - gw) + talk_w * gw
        pole = (s * (0.62 + 0.12 * gw), 0.78 - 0.28 * gw, -0.44)
        # 摊手讲解时腕部轻旋掌心略朝上
        hand_local = rx(-0.24 * gw + 0.06 * beat_hand * gw) @ ry(s * (0.08 + 0.28 * gw)) @ rz(-s * 0.14 * gw)
        finger_curl = 0.34 - 0.20 * gw
        _solve_arm_pose(delta, bones, chest, s, k, shoulder, wrist, pole, hand_local, finger_curl)

    return root, delta


# ---------------------------------------------------------------------------
# 3. Rest (142f @ 30fps) — 蹲坐放松望火
# ---------------------------------------------------------------------------
def _pose_rest(bones, H, u):
    """原始人围火深蹲放松：宽稳外八低蹲、背微弓呼吸、抬头望火、右手交替伸向火堆烤暖."""
    u = u % 1.0
    q = TAU * u

    # 慢节奏深呼吸（142f ≈ 4.73s 内两次深呼吸）
    breath = 0.5 - 0.5 * cos(2.0 * q)
    breath_lag = 0.5 - 0.5 * cos(2.0 * q - 0.45)
    sway = sin(q)

    # 右手在前半段缓缓伸向前方烤火并轻搓指掌，后半段收回到右膝上方放松
    warm_r = _periodic_bump(u, 0.34, 0.24)
    # 视线随烤火轻微偏转并缓慢扫视火焰
    gaze_yaw = 0.15 * sin(q - 0.3) - 0.06 * warm_r
    gaze_pitch = -0.18 + 0.045 * cos(2.0 * q) - 0.05 * warm_r

    # 深蹲低重心（root.z ≈ -0.194），骨盆微后坐平衡前弓脊柱且不拉紧手臂
    root = V((
        0.012 * sway,
        0.034 + 0.006 * warm_r - 0.004 * breath,
        -0.194 - 0.008 * breath - 0.005 * warm_r,
    ))
    delta = {'root': Q()}
    delta['pelvis'] = rz(0.032 * sway) @ ry(-0.022 * sway) @ rx(0.14 + 0.018 * warm_r)

    delta['spine'] = (
        delta['pelvis']
        @ rz(-0.02 * sway - 0.03 * warm_r)
        @ ry(0.018 * sway)
        @ rx(0.28 + 0.035 * warm_r - 0.024 * breath)
    )
    delta['chest'] = (
        delta['spine']
        @ rz(-0.035 * warm_r)
        @ rx(0.24 + 0.028 * warm_r - 0.032 * breath)
    )
    # 虽弯腰蹲着，但颈和头自然抬起望向前方火堆
    delta['neck'] = (
        delta['chest']
        @ rz(gaze_yaw * 0.38)
        @ rx(-0.24 + gaze_pitch * 0.38 + 0.018 * breath_lag)
    )
    delta['head'] = (
        delta['neck']
        @ rz(gaze_yaw * 0.65)
        @ ry(0.045 * sin(q + 0.6))
        @ rx(-0.18 + gaze_pitch * 0.65 + 0.016 * breath_lag)
    )

    cen, _, chest = _chain_trunk(bones, root, delta)

    # 宽外八稳固深蹲脚位，全程全掌平贴地面（零滑步零穿地）
    knees = {}
    for s, k in [(-1, '_r'), (1, '_l')]:
        fx = m._stance_foot_x(bones, k, s, widen=0.052)
        fy = 0.028 if s < 0 else -0.012
        hip, foot, yaw_out, alpha, toe_bend = _solve_planted_foot(
            delta, bones, cen, s, k, fx, fy, yaw_out=s * 0.28, alpha=0.0
        )
        # 膝盖自然朝外打开，留出躯干与手臂舒适空间不穿模
        _apply_foot_and_leg(
            delta, bones, hip, foot, s, k, yaw_out, alpha, toe_bend,
            pole=(s * 0.72, -1.0, 0.22),
        )
        knees[k] = hip + delta['thigh' + k] @ (bones['thigh' + k][1] - bones['thigh' + k][0])

    # 双臂：左手搭在左膝外上方放松；右手在右膝上方与“伸向前方烤火”之间平滑切换
    a_scale = _arm_scale(bones)
    for s, k in [(-1, '_r'), (1, '_l')]:
        w_warm = warm_r if s < 0 else 0.0
        clav_lift = 0.022 * breath_lag - 0.018 * (1.0 - w_warm)
        shoulder = m._solve_clav_shoulder(
            delta, bones, chest, k,
            clav_local=rz(s * 0.05 * w_warm) @ ry(-s * clav_lift),
        )
        knee = knees[k]
        # 搭膝放松点：位于大腿前段/膝盖上方，自然屈肘不拉直
        on_knee = V((
            knee.x - s * 0.008,
            knee.y - 0.008,
            knee.z + 0.058 + 0.008 * breath_lag,
        ))
        if s < 0:
            rub = sin(4.0 * q) * warm_r
            fire_pt = V((
                -0.064 + 0.014 * rub,
                -0.236 - 0.010 * cos(2.0 * q),
                knee.z + 0.136 + 0.014 * sin(2.0 * q),
            ))
            wrist = on_knee * (1.0 - w_warm) + fire_pt * w_warm
            pole = (-0.68, 0.28, -0.34)
            hand_local = rx(-0.18 - 0.34 * w_warm + 0.08 * rub) @ ry(-0.22 * w_warm)
            finger_curl = 0.38 - 0.24 * w_warm
        else:
            # 左手微动贴合呼吸，稳稳搭在左膝外上方
            wrist = on_knee + V((0.006 * sway, -0.008 * breath, 0.006 * breath_lag))
            pole = (0.72, 0.36, -0.30)
            hand_local = rx(0.10 + 0.04 * breath_lag) @ ry(0.12)
            finger_curl = 0.36 + 0.04 * breath
        _solve_arm_pose(delta, bones, chest, s, k, shoulder, wrist, pole, hand_local, finger_curl)

    return root, delta


# ---------------------------------------------------------------------------
# 4. Chop (55f @ 30fps) — 双手劈木前倾回收
# ---------------------------------------------------------------------------
def _pose_chop(bones, H, u):
    """双手握斧劈木：缓举蓄力过右肩 -> 爆发前倾下劈 -> 短暂停顿缓冲 -> 稳健回收."""
    u = u % 1.0

    # 关键时序：u=0.0 位于胸前预备提起，0.38 蓄力最高，0.56 劈落触底，0.68 吸震停留，1.0 回到预备
    swing = _periodic_spline(u, [
        (0.00, 0.30),
        (0.18, 0.68),
        (0.38, 1.00),  # 高举蓄力顶点
        (0.46, 0.86),  # 启程加速下劈
        (0.56, 0.00),  # 猛烈劈中木桩
        (0.66, 0.03),  # 触底微滞缓冲
        (0.84, 0.18),  # 拔斧起手
    ])
    # 下劈冲击感（仅在 0.50~0.72 显著）
    impact = _periodic_bump(u, 0.58, 0.13)
    # 蓄力拧身（右肩后拉、抬头盯木桩）
    coil = _periodic_bump(u, 0.38, 0.24)

    # 重心：蓄力时微升略后仰，劈落瞬间大幅下沉并后坐扎稳
    root = V((
        -0.014 * coil + 0.006 * impact,
        0.024 + 0.024 * coil + 0.036 * (1.0 - swing),
        -0.072 + 0.040 * swing - 0.056 * impact,
    ))
    delta = {'root': Q()}
    pelvis_yaw = -0.22 * coil + 0.12 * (1.0 - swing)
    pelvis_tilt = 0.05 + 0.16 * (1.0 - swing) + 0.06 * impact
    delta['pelvis'] = rz(pelvis_yaw) @ ry(0.032 * coil) @ rx(pelvis_tilt)

    # 脊柱与胸廓：蓄力微仰反弓蓄势，下劈剧烈前倾发力
    spine_rx = 0.28 - 0.42 * swing + 0.12 * impact
    chest_rx = 0.26 - 0.38 * swing + 0.10 * impact
    delta['spine'] = (
        delta['pelvis']
        @ rz(-0.14 * coil + 0.08 * impact)
        @ ry(-0.045 * coil)
        @ rx(spine_rx)
    )
    delta['chest'] = (
        delta['spine']
        @ rz(-0.16 * coil + 0.10 * (1.0 - swing))
        @ ry(-0.035 * coil)
        @ rx(chest_rx)
    )
    # 目光全程紧盯前方待劈木桩
    delta['neck'] = delta['chest'] @ rx(-0.18 + 0.22 * swing - 0.04 * impact)
    delta['head'] = (
        delta['neck']
        @ rz(0.16 * coil - 0.05 * impact)
        @ rx(0.04 + 0.16 * swing + 0.08 * impact)
    )

    cen, _, chest = _chain_trunk(bones, root, delta)

    # 宽稳弓步站姿：左脚前踩承重，右脚后撑；触底瞬间右脚跟略微抬离地面（前掌刚体枢轴）
    for s, k in [(-1, '_r'), (1, '_l')]:
        fx = m._stance_foot_x(bones, k, s, widen=0.038)
        fy = 0.068 if s < 0 else -0.072
        heel_lift = (0.14 * impact + 0.05 * (1.0 - swing)) if s < 0 else 0.0
        hip, foot, yaw_out, alpha, toe_bend = _solve_planted_foot(
            delta, bones, cen, s, k, fx, fy, yaw_out=s * 0.14, alpha=heel_lift
        )
        _apply_foot_and_leg(
            delta, bones, hip, foot, s, k, yaw_out, alpha, toe_bend,
            pole=(s * 0.34, -1.0, 0.10),
        )

    # 刚性双手握柄：高举过头顶偏右（清晰留出头部间隙） -> 沿正中线猛劈至膝前低位
    a_scale = _arm_scale(bones)
    hi_center = chest + V((-0.072 * a_scale, -0.074 * a_scale, 0.242 * a_scale))
    lo_center = chest + V((-0.012 * a_scale, -0.214 * a_scale, -0.148 * a_scale))
    grip_center = lo_center + (hi_center - lo_center) * swing
    # 下劈弧线向外(-Y)微凸，展现自然挥斧圆弧而不是直线捅下
    arc_out = sin(pi * max(0.0, min(1.0, swing))) * 0.046 * a_scale
    grip_center = grip_center + V((0.0, -arc_out, 0.016 * arc_out))

    # 斧柄方向（由左手指向右手）：举起时略斜向后右，劈落时指向前下
    handle_dir = V((
        -0.24 * swing + 0.06 * (1.0 - swing),
        0.54 * swing - 0.30 * (1.0 - swing),
        0.78 - 0.34 * (1.0 - swing),
    ))
    clav_lift = 0.11 * swing - 0.03 * impact
    sh_r = m._solve_clav_shoulder(
        delta, bones, chest, '_r',
        clav_local=rz(-(0.08 * (1.0 - swing) - 0.05 * coil)) @ ry(clav_lift),
    )
    sh_l = m._solve_clav_shoulder(
        delta, bones, chest, '_l',
        clav_local=rz(0.08 * (1.0 - swing) - 0.05 * coil) @ ry(-clav_lift),
    )
    w_r, w_l = _pair_grip_targets(
        grip_center, handle_dir, sep=0.068 * a_scale,
        shoulder_r=sh_r, shoulder_l=sh_l,
        max_r=m._arm_len(bones, '_r') * 0.90,
        max_l=m._arm_len(bones, '_l') * 0.90,
        right_is_upper=True,
    )

    for s, k, sh, target_w in [(-1, '_r', sh_r, w_r), (1, '_l', sh_l, w_l)]:
        pole = (s * (0.68 - 0.12 * swing), 0.22 - 0.34 * swing, -0.46)
        hand_local = rx(-0.42 * swing + 0.30 * impact) @ ry(s * 0.10)
        _solve_arm_pose(delta, bones, chest, s, k, sh, target_w, pole, hand_local, finger_curl=1.10)

    return root, delta


# ---------------------------------------------------------------------------
# 5. Paddle (80f @ 30fps) — 稳定半蹲双手划桨
# ---------------------------------------------------------------------------
def _pose_paddle(bones, H, u):
    """独木舟稳定半蹲单侧划桨（右侧 -X）：前探入水 -> 深沉后拉推进 -> 提桨回摆."""
    u = u % 1.0
    q = TAU * u

    # 划桨椭圆周期：u∈[0.0,0.48] 用力向后拉水推进，u∈[0.48,1.0] 轻提回桨前探
    pull_phase = _periodic_spline(u, [
        (0.00, 0.00),  # 前探准备入水
        (0.14, 0.18),  # 入水咬水
        (0.46, 1.00),  # 拉到右髋后侧发力结束
        (0.62, 0.86),  # 提桨出水
        (0.84, 0.26),  # 前送回桨
    ])
    # 回桨时桨叶抬离水面，拉水时沉入水中（与 pull_phase 形成清晰椭圆）
    in_water = _periodic_bump(u, 0.28, 0.28)
    recover_lift = _periodic_bump(u, 0.74, 0.24)
    # 轻微船体摇晃节拍
    rock = sin(q - 0.35)

    # 稳定半蹲（显著深于 Dance/Chat、显著浅于 Rest），重心稳稳压在船舱中轴
    root = V((
        -0.016 * (1.0 - pull_phase) + 0.014 * pull_phase + 0.008 * rock,
        0.036 + 0.014 * pull_phase,
        -0.144 - 0.014 * in_water + 0.008 * recover_lift,
    ))
    delta = {'root': Q()}
    # 拉水时腰胯稳住并伴随发力微微回转
    pelvis_yaw = -0.14 * (1.0 - pull_phase) + 0.10 * pull_phase
    pelvis_list = -0.045 * rock
    delta['pelvis'] = rz(pelvis_yaw) @ ry(pelvis_list) @ rx(0.14 + 0.03 * in_water)

    # 躯干明显前倾 + 大幅度左右拧转驱动划桨（单侧 -X 划水时前探向右拧、后拉向左开）
    torso_twist = -0.26 * (1.0 - pull_phase) + 0.22 * pull_phase
    delta['spine'] = (
        delta['pelvis']
        @ rz(torso_twist * 0.55)
        @ ry(-pelvis_list * 0.55 - 0.055 * in_water)
        @ rx(0.24 - 0.05 * pull_phase + 0.04 * in_water)
    )
    delta['chest'] = (
        delta['spine']
        @ rz(torso_twist * 0.72)
        @ ry(-0.045 * in_water)
        @ rx(0.20 - 0.04 * pull_phase)
    )
    # 头部稳稳平视前方水面，抵消躯干扭转
    delta['neck'] = delta['chest'] @ rz(-torso_twist * 0.55) @ rx(-0.19)
    delta['head'] = delta['neck'] @ rz(-torso_twist * 0.42 + 0.06 * (1.0 - pull_phase)) @ rx(-0.12 + 0.04 * in_water)

    cen, _, chest = _chain_trunk(bones, root, delta)

    # 宽稳半蹲双脚，全程平贴船板/地面（绝不滑动、绝不抬脚）
    for s, k in [(-1, '_r'), (1, '_l')]:
        fx = m._stance_foot_x(bones, k, s, widen=0.046)
        fy = 0.042 if s < 0 else -0.052
        hip, foot, yaw_out, alpha, toe_bend = _solve_planted_foot(
            delta, bones, cen, s, k, fx, fy, yaw_out=s * 0.16, alpha=0.0
        )
        _apply_foot_and_leg(
            delta, bones, hip, foot, s, k, yaw_out, alpha, toe_bend,
            pole=(s * 0.48, -1.0, 0.14),
        )

    # 刚性双手宽握长桨（间距 0.142H）：左手高位控柄在胸前中线，右手低位在右侧 -X 拉出清晰前后椭圆
    a_scale = _arm_scale(bones)
    center_fwd = chest + V((-0.070 * a_scale, -0.184 * a_scale, -0.040 * a_scale))
    center_aft = chest + V((-0.112 * a_scale, -0.022 * a_scale, -0.062 * a_scale))
    grip_center = center_fwd + (center_aft - center_fwd) * pull_phase
    # 椭圆外展与提桨出水高度变化
    grip_center = grip_center + V((
        -0.024 * (in_water + 0.5 * recover_lift) * a_scale,
        0.0,
        (0.054 * recover_lift - 0.020 * in_water) * a_scale,
    ))

    # 桨杆方向（由右下握点指向左上握点）：拉水时桨杆偏陡立，前探与回桨时斜向前
    shaft_dir = V((
        0.58 + 0.10 * pull_phase,
        0.16 * (1.0 - pull_phase) - 0.34 * pull_phase,
        0.78 - 0.12 * recover_lift,
    ))
    sh_r = m._solve_clav_shoulder(
        delta, bones, chest, '_r',
        clav_local=rz(-(0.09 * (1.0 - pull_phase) - 0.07 * pull_phase)) @ ry(0.045 * recover_lift - 0.015),
    )
    sh_l = m._solve_clav_shoulder(
        delta, bones, chest, '_l',
        clav_local=rz(0.09 * (1.0 - pull_phase) - 0.07 * pull_phase) @ ry(-(0.045 * recover_lift + 0.035)),
    )
    w_r, w_l = _pair_grip_targets(
        grip_center, shaft_dir, sep=0.142 * a_scale,
        shoulder_r=sh_r, shoulder_l=sh_l,
        max_r=m._arm_len(bones, '_r') * 0.90,
        max_l=m._arm_len(bones, '_l') * 0.90,
        right_is_upper=False,
    )

    for s, k, sh, target_w in [(-1, '_r', sh_r, w_r), (1, '_l', sh_l, w_l)]:
        pole = (s * 0.62, 0.58 - 0.25 * (1.0 - pull_phase), -0.34)
        hand_local = rx(-0.18 + 0.22 * pull_phase) @ ry(s * 0.12)
        _solve_arm_pose(delta, bones, chest, s, k, sh, target_w, pole, hand_local, finger_curl=1.12)

    return root, delta


# ---------------------------------------------------------------------------
# 对外主入口（与 Unity/Fjordkin/Tools/motion.py 接口完全一致）
# ---------------------------------------------------------------------------
def _compute_pose(bones, H, clip, u):
    """计算指定动作在归一化相位 u∈[0,1] 的 (root, delta)."""
    if clip not in CLIPS:
        raise ValueError(f'Unknown clip: {clip!r} (expected one of {list(CLIPS)})')
    if clip == 'Dance':
        return _pose_dance(bones, H, u)
    if clip == 'Chat':
        return _pose_chat(bones, H, u)
    if clip == 'Rest':
        return _pose_rest(bones, H, u)
    if clip == 'Chop':
        return _pose_chop(bones, H, u)
    return _pose_paddle(bones, H, u)


def pose(rig, bones, H, clip, u):
    """计算并写入 Blender rig 的单帧姿态（仅变骨骼旋转，仅 pelvis 写位移）."""
    root, delta = _compute_pose(bones, H, clip, u)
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
# 独立可执行数值自检（不依赖 Blender / Unity）
# ---------------------------------------------------------------------------
def _seg_dist(p, a, b):
    """点 p 到线段 ab 的最短距离."""
    ab = b - a
    l2 = ab.dot(ab)
    if l2 < 1e-12:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    proj = a + ab * t
    return (p - proj).length


def _self_test():
    print('=== 霜湾游群 leisure.py 独立数值自检 (60fps 重采样) ===')
    all_ok = True
    summary_vecs = {}

    for who, woman, H in [('Finn(男)', False, 181), ('Eira(女)', True, 168)]:
        bones = m._build_spec(woman)
        rest_lens = {n: (t - h).length for n, (h, t, _) in bones.items()}
        print(f'\n[{who}, H={H}cm]')

        for clip, frames30 in CLIPS.items():
            frames = frames30 * 2  # 60fps 烘焙帧数
            max_len_err = 0.0
            max_leg_ext = 0.0
            max_arm_ext = 0.0
            min_sole_z = 999.0
            max_ground_gap = 0.0
            min_hand_head = 999.0
            min_hand_thigh = 999.0
            grip_dists = []

            # 首尾位置与速度连续性检查
            r0, d0 = _compute_pose(bones, H, clip, 0.0)
            r1, d1 = _compute_pose(bones, H, clip, 1.0)
            h0, _ = m._fk_world(bones, r0, d0)
            h1, _ = m._fk_world(bones, r1, d1)
            end_pos_err = max((h1[n] - h0[n]).length for n in bones)

            eps = 1e-4
            r0p, d0p = _compute_pose(bones, H, clip, eps)
            r1m, d1m = _compute_pose(bones, H, clip, 1.0 - eps)
            h0p, _ = m._fk_world(bones, r0p, d0p)
            h1m, _ = m._fk_world(bones, r1m, d1m)
            end_vel_err = max(
                (((h0p[n] - h0[n]) / eps) - ((h1[n] - h1m[n]) / eps)).length
                for n in bones
            )

            # 统计剪影特征用于区分度对比
            root_zs, hand_zs, hand_ys = [], [], []
            for t in range(frames + 1):
                u = t / frames
                root, delta = _compute_pose(bones, H, clip, u)
                heads, tails = m._fk_world(bones, root, delta)
                root_zs.append(root.z)
                hand_zs.append(max(heads['hand_l'].z, heads['hand_r'].z))
                hand_ys.append(min(heads['hand_l'].y, heads['hand_r'].y))

                for n in bones:
                    err = abs((tails[n] - heads[n]).length - rest_lens[n])
                    if err > max_len_err:
                        max_len_err = err

                frame_min_sole = 999.0
                for k in ('_l', '_r'):
                    leg_d = (heads['foot' + k] - heads['thigh' + k]).length / m._leg_len(bones, k)
                    arm_d = (heads['hand' + k] - heads['upperarm' + k]).length / m._arm_len(bones, k)
                    max_leg_ext = max(max_leg_ext, leg_d)
                    max_arm_ext = max(max_arm_ext, arm_d)

                    foot_r = delta['foot' + k]
                    heel_z = (heads['foot' + k] + foot_r @ V((0.0, 0.032, -0.058))).z
                    ball_z = (heads['foot' + k] + foot_r @ V((0.0, -0.066, -0.058))).z
                    sole_k = min(heel_z, ball_z)
                    min_sole_z = min(min_sole_z, sole_k)
                    frame_min_sole = min(frame_min_sole, sole_k)

                    # 手腕到头段与大腿段的最小间隙
                    for hk in ('hand_l', 'hand_r'):
                        min_hand_head = min(min_hand_head, _seg_dist(heads[hk], heads['head'], tails['head']))
                    min_hand_thigh = min(min_hand_thigh, _seg_dist(heads['hand' + k], heads['thigh' + k], tails['thigh' + k]))

                max_ground_gap = max(max_ground_gap, frame_min_sole)
                if clip in ('Chop', 'Paddle'):
                    grip_dists.append((heads['hand_r'] - heads['hand_l']).length)

            grip_err = (max(grip_dists) - min(grip_dists)) if grip_dists else 0.0
            status = 'OK'
            if (
                max_len_err > 1e-6
                or end_pos_err > 1e-4
                or end_vel_err > 0.05
                or min_sole_z < -0.004
                or max_ground_gap > 0.004
                or max_leg_ext > 0.999
                or max_arm_ext > 0.999
                or min_hand_head < 0.035
                or min_hand_thigh < 0.035
                or grip_err > 0.015
            ):
                status = 'WARN'
                all_ok = False

            extra = f' 头距={min_hand_head:.3f} 腿距={min_hand_thigh:.3f}'
            if grip_dists:
                extra += f' 双手距={sum(grip_dists)/len(grip_dists):.3f}(±{grip_err/2:.4f})'
            print(
                f'  {clip:6s} ({frames:3d}f@60) [{status}] '
                f'骨长差={max_len_err:.1e} 腿伸={max_leg_ext:.3f} 臂伸={max_arm_ext:.3f} '
                f'鞋底=[{min_sole_z:+.4f},gap={max_ground_gap:+.4f}] '
                f'pos={end_pos_err:.1e} vel={end_vel_err:.4f}{extra}'
            )
            if not woman:
                summary_vecs[clip] = (
                    sum(root_zs) / len(root_zs),
                    max(root_zs) - min(root_zs),
                    max(hand_zs),
                    min(hand_zs),
                    min(hand_ys),
                )

    print('\n[剪影区分度摘要 - Finn]')
    for clip, (rz_avg, rz_rng, hz_max, hz_min, hy_min) in summary_vecs.items():
        print(
            f'  {clip:6s}: 骨盆高均值={rz_avg:+.3f} 振幅={rz_rng:.3f} '
            f'手高=[{hz_min:.3f},{hz_max:.3f}] 最前手Y={hy_min:+.3f}'
        )

    if all_ok:
        print('\n全部检查通过。')
    else:
        print('\n存在 WARN 项，请查看上方明细。')
    return 0 if all_ok else 1


if __name__ == '__main__':
    raise SystemExit(_self_test())
