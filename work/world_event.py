"""聚落灾变事件：只做游戏数值校验，不含任何现实操作内容。"""
import re

_CJK = r"[\u3400-\u4dbf\u4e00-\u9fff]"

_SCENE_KEYS = ("land", "spring", "reserve", "forest", "berries", "mode")
_EVENT_KEYS = ("name", "days", "effects")
_EFFECT_OP_TARGETS = {
    "loss": ("spring", "berries", "wood"),
    "slow": ("work", "travel"),
    "demand": ("water", "food"),
}

EVENT_PROMPT = (
    "你是营地灾变见证者，只输出一个 JSON，不要解释、不要其它文字。"
    "根据地貌、资源、季节编一场独特变故。可以是天气、兽群、虚构疾病或其它意外，不照抄示例。只影响游戏数值。scene.mode为invite时优先给出变故，wild时可平安无事。\n"
    "太平无事时返回 {\"goal\":\"wait\"}。\n"
    "想要一场意外时返回 {\"goal\":\"event\",\"event\":{\"name\":\"灰雾病\",\"days\":3,"
    "\"effects\":[{\"op\":\"slow\",\"target\":\"work\",\"level\":2},"
    "{\"op\":\"demand\",\"target\":\"water\",\"level\":1}]}}。\n"
    "name 为 2 至 10 个汉字；days 为 2 至 5 的整数。"
    "effects 填 1 至 3 项，每项严格含 op、target、level。"
    "op 只能是 loss、slow、demand：loss 的 target 为 spring、berries、wood（减少泉水、野莓或倒木）；"
    "slow 的 target 为 work、travel（劳作或移动变慢）；demand 的 target 为 water、food（消耗营地储水或口粮）。"
    "level 为 1 至 3 的整数，同一 op+target 不可重复，全部 level 之和不超过 5。"
)


def _bad(field):
    return ValueError(f"{field}无效。")


def _check_keys(obj, keys, label):
    if type(obj) is not dict:
        raise _bad(label)
    for key in keys:
        if key not in obj:
            raise _bad(label)
    extra = set(obj) - set(keys)
    if extra:
        raise _bad(label)


def _is_int(value):
    return type(value) is int


def _int(value, low, high, field):
    if not _is_int(value) or value < low or value > high:
        raise _bad(field)
    return value


def _cjk(value, low, high, field):
    if (type(value) is not str
            or not re.fullmatch(_CJK + "{" + str(low) + "," + str(high) + "}", value)):
        raise _bad(field)
    return value


def clean_scene(scene):
    """校验已解析的 scene 对象，合法时返回规范化(new dict)的 scene。"""
    _check_keys(scene, _SCENE_KEYS, "scene")
    land = _cjk(scene["land"], 2, 8, "land")
    spring = _int(scene["spring"], 0, 100, "spring")
    reserve = _int(scene["reserve"], 0, 9999, "reserve")
    forest = _int(scene["forest"], 0, 100, "forest")
    berries = _int(scene["berries"], 0, 8, "berries")
    mode = scene["mode"]
    if type(mode) is not str or mode not in ("wild", "invite"):
        raise _bad("mode")
    return {
        "land": land, "spring": spring, "reserve": reserve,
        "forest": forest, "berries": berries, "mode": mode,
    }


def _clean_effect(effect, seen, budget, index):
    label = "effects[%d]" % index
    _check_keys(effect, ("op", "target", "level"), label)
    op = effect["op"]
    target = effect["target"]
    if type(op) is not str or op not in _EFFECT_OP_TARGETS:
        raise _bad(label + ".op")
    if type(target) is not str or target not in _EFFECT_OP_TARGETS[op]:
        raise _bad(label + ".target")
    level = _int(effect["level"], 1, 3, label + ".level")
    key = (op, target)
    if key in seen:
        raise _bad(label)
    seen.add(key)
    if level > budget:
        raise _bad(label + ".level")
    return {"op": op, "target": target, "level": level}, budget - level


def parse_event(reply):
    """校验已解析的模型回复，合法时返回规范化(new dict)的完整回复。任何错误 raise ValueError。"""
    if type(reply) is not dict:
        raise _bad("reply")
    if "goal" not in reply:
        raise _bad("goal")
    goal = reply["goal"]
    if goal == "wait":
        if set(reply) != {"goal"}:
            raise _bad("reply")
        return {"goal": "wait"}
    if goal != "event" or set(reply) != {"goal", "event"}:
        raise _bad("reply")
    event = reply["event"]
    _check_keys(event, _EVENT_KEYS, "event")
    name = _cjk(event["name"], 2, 10, "name")
    days = _int(event["days"], 2, 5, "days")
    effects = event["effects"]
    if type(effects) is not list or not 1 <= len(effects) <= 3:
        raise _bad("effects")
    seen = set()
    budget = 5
    cleaned = []
    for index, effect in enumerate(effects):
        item, budget = _clean_effect(effect, seen, budget, index)
        cleaned.append(item)
    return {"goal": "event", "event": {"name": name, "days": days, "effects": cleaned}}
