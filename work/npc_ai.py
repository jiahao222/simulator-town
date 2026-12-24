"""个人意愿、聚落议案及批量换岗建议。仅通过本地 Pi CLI 调用固定模型，输出严格校验。"""
import json
from contextvars import ContextVar
from world_event import EVENT_PROMPT, clean_scene, parse_event

# Per request. Absence of accounting is not evidence of a cache miss.
meter = ContextVar("npc_usage", default=None)
import os
import re
import shutil
import signal
import subprocess
from pathlib import Path

MODEL = "local-provider/deepseek-ai/DeepSeek-V4.1-Flash-1214"
TIMEOUT = 15
WHY = frozenset(("food", "supply", "skill", "faith", "interest", "stay"))
ALLOWED = ([0, 1, 2], [0, 1, 2, 3])
NO_WINDOW = 0x08000000

_GOALS = frozenset(("basket", "pouch", "forage", "fuel"))
_SOURCES = frozenset(("person", "settlement"))
_OPTIONS = _GOALS | frozenset(("invent",))
_MATERIALS = frozenset(("wood", "bark", "reed", "hide"))
_TARGETS = frozenset(("water", "berries", "herbs", "wood"))
_CAUSES = frozenset(("need", "spark", "improve", "player"))
_HANDLES = {"loop": "提梁", "strap": "背带", "none": "手捧"}
_SEALS = {"resin": "树脂封缝", "stitch": "缝合", "open": "开放编织"}
_MATERIAL_NAMES = {"wood": "独木", "bark": "桦皮", "reed": "芦苇", "hide": "鹿皮"}
_DESIGN_KEYS = frozenset(("name", "material", "profile", "handle", "seal", "tags"))
_BRIEF_KEYS = frozenset(("target", "cause", "materials"))
# 与前端一致：防漏须树脂/独木/鹿皮缝合，便携须提梁背带或腹宽不超过 6。

GOAL_PROMPT = """只输出一个候选编号，最多2字符。B1指options第一项，B2第二项，依此类推。无事选B0。
basket编桦皮篮便于采莓，pouch缝鹿皮挎包便于采药，forage摘野莓补粮，fuel捡枝补柴。"""
PERSON_PROMPT = GOAL_PROMPT + "你是所给族人，按个人性格、技艺和眼前的需要决定，允许维持原分工。"
CAMP_PROMPT = GOAL_PROMPT + "你代表聚落，综合人口、季节、余粮与木料提出一件要紧事。"
FAITH_PROMPT = """只输出一个候选编号，最多2字符。B1指options第一项，B2第二项，依此类推。无须立愿选B0。
你代族人商量下一份献礼。grain谷穗盼丰收，wood长明木愿林地复苏，craft陶轮寄托匠心。
参考民心trust、眼下变故crisis、祭礼进度progress、上次退回returned及余粮木料。不决定神明是否接受。"""
INVENT_PROMPT = """你是营地工匠，按brief.target发明携具。player优先试制，spark允许跨用途巧思；不合适可回{"goal":"wait"}。
只回纯JSON，格式 {"goal":"invent","design":{"name":"桦皮水筒","material":"bark","profile":[5,8,4,10],"handle":"strap","seal":"resin","tags":["容器","便携","防漏"]}}。
按材料自由设计，不照抄。只用materials中一种，wood独木 bark桦皮 reed芦苇 hide鹿皮。name限2至12汉字。profile为底腹口宽与高四个整数，宽3至12，高5至16。
handle选loop提梁、strap背带或none手捧，seal选resin封胶、stitch缝合或open。tags不重复2至6个，每个1至6个汉字。
便携需提梁、背带或腹宽不超6。water为液体，防漏靠封胶、独木或缝合鹿皮。wood枯枝需口宽至少7。berries野莓、herbs草药宜轻巧。"""
_FAITH = frozenset(("grain", "wood", "craft"))

def _clean_faith(f):
    if (not isinstance(f, dict) or set(f) != {"trust", "progress", "crisis", "returned"}
            or not isinstance(f["returned"], str) or f["returned"] not in _FAITH | {"none"}):
        raise NpcError("献礼情境无效。")
    return {"trust": _int(f["trust"], 0, 100, "民心"),
            "progress": _int(f["progress"], 0, 100, "祭礼进度"),
            "crisis": _cjk(f["crisis"], 10, "变故"), "returned": f["returned"]}


def _design_text(value, low, high, label):
    if (not isinstance(value, str)
            or not re.fullmatch(_CJK + "{" + str(low) + "," + str(high) + "}", value)):
        raise ValueError(label)
    return value


def _parse_invent(reply, clean):
    if not isinstance(reply, dict) or set(reply) != {"goal", "design"} or reply["goal"] != "invent":
        raise ValueError("invent")
    if "invent" not in clean["options"] or "brief" not in clean:
        raise ValueError("invent")
    design = reply["design"]
    if not isinstance(design, dict) or set(design) != _DESIGN_KEYS:
        raise ValueError("design")
    name = _design_text(design["name"], 2, 12, "name")
    material = design["material"]
    if not isinstance(material, str) or material not in _MATERIALS or material not in clean["brief"]["materials"]:
        raise ValueError("material")
    profile = design["profile"]
    if not isinstance(profile, list) or len(profile) != 4:
        raise ValueError("profile")
    if any(type(x) is not int for x in profile):
        raise ValueError("profile")
    if any(not 3 <= x <= 12 for x in profile[:3]) or not 5 <= profile[3] <= 16:
        raise ValueError("profile")
    handle, seal = design["handle"], design["seal"]
    if not isinstance(handle, str) or handle not in _HANDLES:
        raise ValueError("handle")
    if not isinstance(seal, str) or seal not in _SEALS:
        raise ValueError("seal")
    tags = design["tags"]
    if not isinstance(tags, list) or not 2 <= len(tags) <= 6:
        raise ValueError("tags")
    tags = [_design_text(tag, 1, 6, "tags") for tag in tags]
    if len(set(tags)) != len(tags):
        raise ValueError("tags")
    # 只校验结构与材料；标签能力由游戏物性规则在制作时判定，发明允许失败。
    return {"goal": "invent", "design": {
        "name": name, "material": material, "profile": list(profile),
        "handle": handle, "seal": seal, "tags": tags,
    }}


def _clean_brief(brief):
    if not isinstance(brief, dict) or set(brief) != _BRIEF_KEYS:
        raise NpcError("发明需求无效。")
    target, cause, materials = brief["target"], brief["cause"], brief["materials"]
    if not isinstance(target, str) or target not in _TARGETS:
        raise NpcError("发明目标无效。")
    if not isinstance(cause, str) or cause not in _CAUSES:
        raise NpcError("发明缘由无效。")
    if (not isinstance(materials, list) or not 1 <= len(materials) <= len(_MATERIALS)
            or any(not isinstance(m, str) or m not in _MATERIALS for m in materials)
            or len(set(materials)) != len(materials)):
        raise NpcError("发明材料无效。")
    return {"target": target, "cause": cause, "materials": list(materials)}

PROMPT = """逐个扮演名单中的族人，每个人按自己的情况提出工作意向。村落会在下次分工时匹配互换岗位，不改变岗位总人数。
结合性格、技能、年龄、现有岗位、偏好和粮木状况，寻找最合适的一两位志愿者尝试换岗，其余人用 -1。没有合适对象也可以全选 -1。
只输出纯 JSON，不要 markdown 或多余文字，不要研究步骤。
格式 {"choices":[{"id":"A0","job":1,"why":"supply"}]}。
每人恰好一条，id 不得增减重复。job 只能选 allowed 中的数字，或 -1 表示不改。why 只能是 food supply skill faith interest stay 之一。禁止自由文本和其他字段。
岗位编号从 0 开始，skills 按 jobs 顺序对应四项技艺，preferred 是偏好序号。"""

FAST_PROMPT = """快速推演。逐个考虑名单中族人的年龄、性格、专长与聚落粮木。每行是 [id,年龄,性格,四项技能,当前岗位,偏好]，岗位按 jobs 从 0 编号。
可挑选少数有动机换岗的族人，优先互补对调。其余人按本地习惯生活。只返回一个 JSON，格式 {"others":"stay","choices":[{"id":"A0","job":1,"why":"supply"}]}。
choices 只填想换岗的族人，至多 6 位，可以为空。id 必须是名单中的原编号，job 从 allowed 中选不同于当前岗位的数字，why 只能填 food、supply、skill、interest、faith 之一。禁止其它字段和解释。"""

_ID = re.compile(r"^[ACP][0-9]{1,10}$")
_CJK = r"[\u3400-\u4dbf\u4e00-\u9fff]"
_BODY_KEYS = frozenset((
    "day", "stage", "season", "population", "food", "wood",
    "jobs", "allowed", "actors",
))
_ACTOR_KEYS = frozenset(("id", "age", "traits", "skills", "job", "preferred"))


class NpcError(ValueError):
    """输入不合规，只携带安全的固定提示。"""


def _int(value, low, high, field):
    if type(value) is not int or value < low or (high is not None and value > high):
        raise NpcError(f"{field}无效。")
    return value


def _cjk(value, limit, field):
    if (not isinstance(value, str) or not value
            or not re.fullmatch(_CJK + "{1," + str(limit) + "}", value)):
        raise NpcError(f"{field}无效。")
    return value


def _clean_body(body):
    fast = isinstance(body, dict) and body.get("fast") is True
    proposal = isinstance(body, dict) and "scope" in body
    raw_options = body.get("options") if proposal else None
    event = proposal and raw_options == ["event"]
    faith = proposal and "faith" in body
    invent = isinstance(raw_options, list) and "invent" in raw_options
    extra = {"scope", "options"} if proposal else {"fast"} if fast else set()
    if event:
        extra.add("scene")
    elif faith:
        extra.add("faith")
    elif invent:
        extra.add("brief")
    if not isinstance(body, dict) or set(body) != _BODY_KEYS | extra:
        raise NpcError("请求字段不符合协议。")
    day = _int(body["day"], 1, None, "天数")
    stage = _cjk(body["stage"], 12, "时代")
    season = _cjk(body["season"], 8, "季节")
    population = _int(body["population"], 1, 480, "人口")
    food = _int(body["food"], 0, None, "粮食")
    wood = _int(body["wood"], 0, None, "木材")

    raw_jobs = body["jobs"]
    if not isinstance(raw_jobs, list) or len(raw_jobs) != 4:
        raise NpcError("岗位列表无效。")
    jobs = [_cjk(name, 12, "岗位") for name in raw_jobs]

    allowed = body["allowed"]
    if (not isinstance(allowed, list)
            or any(type(x) is not int for x in allowed)
            or allowed not in ALLOWED):
        raise NpcError("可选岗位无效。")

    raw_actors = body["actors"]
    metadata = {}
    if proposal:
        scope, options = body["scope"], body["options"]
        choices = {"event"} if event else _FAITH if faith else _OPTIONS
        if (not isinstance(scope, str) or scope not in _SOURCES
                or (event or faith) and scope != "settlement" or event and faith
                or not isinstance(options, list) or not 1 <= len(options) <= len(choices)
                or any(not isinstance(g, str) or g not in choices for g in options)
                or len(set(options)) != len(options)):
            raise NpcError("目标选项无效。")
        metadata = {"scope": scope, "options": list(options)}
        if event:
            try:
                metadata["scene"] = clean_scene(body["scene"])
            except ValueError:
                raise NpcError("变故情境无效。") from None
        elif faith:
            metadata["faith"] = _clean_faith(body["faith"])
        elif invent:
            metadata["brief"] = _clean_brief(body["brief"])
        first = last = 1 if scope == "person" else 0
    else:
        first, last = 1, 48 if fast else 12
    if not isinstance(raw_actors, list) or not first <= len(raw_actors) <= last:
        raise NpcError("候选人列表无效。")
    actors = []
    seen = set()
    for raw in raw_actors:
        if not isinstance(raw, dict) or set(raw) != _ACTOR_KEYS:
            raise NpcError("候选人字段不符合协议。")
        aid = raw["id"]
        if not isinstance(aid, str) or not _ID.fullmatch(aid) or aid in seen:
            raise NpcError("候选人编号无效或重复。")
        seen.add(aid)
        age = _int(raw["age"], 0, 150, "年龄")
        raw_traits = raw["traits"]
        if not isinstance(raw_traits, list) or len(raw_traits) > 4:
            raise NpcError("性格列表无效。")
        traits = [_cjk(item, 12, "性格") for item in raw_traits]
        raw_skills = raw["skills"]
        if not isinstance(raw_skills, list) or len(raw_skills) != 4:
            raise NpcError("技能列表无效。")
        skills = [_int(item, 0, 100, "技能") for item in raw_skills]
        job = _int(raw["job"], 0, 3, "当前岗位")
        preferred = _int(raw["preferred"], 0, 3, "偏好岗位")
        actors.append({"id": aid, "age": age, "traits": traits, "skills": skills,
                       "job": job, "preferred": preferred})

    return {**metadata, "fast": fast, "day": day, "stage": stage, "season": season,
            "population": population, "food": food, "wood": wood,
            "jobs": jobs, "allowed": allowed, "actors": actors}


def _pairs_no_duplicates(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate key")
        result[key] = value
    return result


def _reject_constant(_value):
    raise ValueError("constant")


def _decode_response(content):
    if not isinstance(content, str) or len(content) > 16384:
        raise ValueError("response")
    text = content.strip().lstrip("\ufeff")
    fence = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, re.I | re.S)
    try:
        data = json.loads(
            fence.group(1) if fence else text,
            object_pairs_hook=_pairs_no_duplicates,
            parse_constant=_reject_constant,
        )
    except (ValueError, RecursionError):
        raise ValueError("json") from None
    return data


def _parse_output(content, allowed, ids, fast=False):
    data = _decode_response(content)
    if not isinstance(data, dict) or set(data) != ({"choices", "others"} if fast else {"choices"}):
        raise ValueError("shape")
    raw_choices = data["choices"]
    if fast and data.get("others") != "stay":
        raise ValueError("default")
    if not isinstance(raw_choices, list) or (len(raw_choices) > 6 if fast else len(raw_choices) != len(ids)):
        raise ValueError("choices")
    choices = []
    seen = set()
    allowed_set = set(allowed)
    for raw in raw_choices:
        if not isinstance(raw, dict) or set(raw) != {"id", "job", "why"}:
            raise ValueError("choice")
        aid, job, why = raw["id"], raw["job"], raw["why"]
        if not isinstance(aid, str) or aid not in ids or aid in seen:
            raise ValueError("id")
        if type(job) is not int or (job != -1 and job not in allowed_set):
            raise ValueError("job")
        if not isinstance(why, str) or why not in WHY:
            raise ValueError("why")
        if fast and (job == -1 or job == ids[aid] or why == "stay"):
            raise ValueError("expected a change")
        seen.add(aid)
        choices.append({"id": aid, "job": job, "why": why})
    if fast:
        choices.extend({"id": aid, "job": -1, "why": "stay"} for aid in ids if aid not in seen)
    elif seen != set(ids):
        raise ValueError("missing")
    return {"choices": choices}


def _hide_window():
    if os.name != "nt":
        return {}
    info = subprocess.STARTUPINFO()
    info.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    info.wShowWindow = 0
    return {"creationflags": NO_WINDOW, "startupinfo": info}


def _kill_tree(proc):
    if os.name == "nt":
        try:
            subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, timeout=3, check=False, **_hide_window()
            )
        except (OSError, subprocess.SubprocessError):
            pass
    else:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except (OSError, ProcessLookupError):
            pass
    try:
        if proc.poll() is None:
            proc.kill()
    except OSError:
        pass


def _model_request(clean):
    # Reuse a static prefix per task. Only the final line contains live data.
    data = {key: clean[key] for key in ("stage", "season", "population", "food", "wood", "day")}
    if "scope" in clean:
        data["options"] = clean["options"]
        if "scene" in clean:
            data["scene"] = clean["scene"]
            return EVENT_PROMPT, 168, data
        if "faith" in clean:
            data["faith"] = clean["faith"]
            return FAITH_PROMPT, 10, data
        if "brief" in clean:
            data["brief"] = clean["brief"]
            return INVENT_PROMPT, 192, data
        if clean["scope"] == "person":
            actor = clean["actors"][0]
            data["actor"] = {k: actor[k] for k in ("age", "traits", "skills", "job", "preferred")}
            return PERSON_PROMPT, 10, data
        return CAMP_PROMPT, 10, data
    data.update(jobs=clean["jobs"], allowed=clean["allowed"], actors=clean["actors"])
    if clean["fast"]:
        data["actors"] = [[a["id"], a["age"], a["traits"], a["skills"], a["job"], a["preferred"]]
                          for a in data["actors"]]
        return FAST_PROMPT, 256, data
    return PROMPT, 480, data


def _read_meter(stderr):
    found = re.findall(rb"(?m)^FJORD_METER (\d{1,8}) (\d{1,8}) (-1|\d{1,8})\r?$", stderr)
    if found:
        used, output, cached = map(int, found[-1])
        if 0 <= cached <= used or cached == -1:
            return (used, output, cached)
    return None


def _run_pi(clean):
    exe = shutil.which("pi")
    if not exe and os.name == "nt":
        exe = shutil.which("pi.cmd")
    if not exe:
        raise RuntimeError("Pi 服务不可用。")
    args = [
        exe, "--offline", "--no-session", "--no-tools", "--no-extensions",
        "--no-context-files", "--no-skills", "--no-prompt-templates",
        "--thinking", "off", "--model", MODEL,
        "--extension", str(Path(__file__).with_name("npc-none.mjs").resolve()),
        "--system-prompt", "Choose a permitted intent. Return JSON only.", "-p",
    ]
    options = _hide_window()
    options["env"] = {**os.environ, "FJORDKIN_NPC_ONCE": "1"}
    if os.name != "nt":
        options["start_new_session"] = True
    prompt, cap, data = _model_request(clean)
    options["env"]["FJORDKIN_NPC_CAP"] = str(cap)
    payload = (prompt + "\n" + json.dumps(
        data, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    )).encode("utf-8")
    proc = None
    try:
        proc = subprocess.Popen(
            args, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.PIPE, shell=False, **options
        )
        out, _err = proc.communicate(payload, timeout=TIMEOUT)
    except subprocess.TimeoutExpired:
        if proc is not None:
            _kill_tree(proc)
            try:
                proc.communicate(timeout=1)
            except (OSError, subprocess.SubprocessError, ValueError):
                pass
        raise RuntimeError("模型响应超时。") from None
    except (OSError, ValueError, subprocess.SubprocessError):
        if proc is not None:
            _kill_tree(proc)
        raise RuntimeError("模型调用失败。") from None
    if proc.returncode != 0:
        raise RuntimeError("模型调用失败。")
    try:
        meter.set(_read_meter(_err))
        return out.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise RuntimeError("模型输出不合规。") from None


def _via_pi(clean, allowed):
    ids = {actor["id"]: actor["job"] for actor in clean["actors"]}
    raw = _run_pi(clean)
    try:
        if "scope" in clean:
            options = clean["options"]
            if "scene" in clean:
                return parse_event(_decode_response(raw))
            if "brief" not in clean and isinstance(raw, str) and re.fullmatch(r"B[0-4]",raw.strip()):
                idx = int(raw.strip()[1])
                if idx > len(options):
                    raise ValueError("invalid slot")
                return {"goal": options[idx-1] if idx else "wait"}
            reply = _decode_response(raw)
            if (not isinstance(reply, dict)
                    or not isinstance(reply.get("goal"), str)
                    or reply["goal"] not in [*options, "wait"]):
                raise ValueError("invalid goal")
            if reply["goal"] == "invent":
                return _parse_invent(reply, clean)
            if set(reply) != {"goal"}:
                raise ValueError("invalid goal")
            return reply
        return _parse_output(raw, allowed, ids, clean["fast"])
    except ValueError:
        raise RuntimeError("模型输出不合规。") from None


def choose_npc(body):
    meter.set(None)
    clean = _clean_body(body)
    return _via_pi(clean, clean["allowed"])
