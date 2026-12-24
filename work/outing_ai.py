"""个人行动选择。只为一名族人选择参与某一项采集或等待，不接管全村。"""
import json
import os
import re
import shutil
import subprocess

import ai

SITES = ("berries", "wood", "herbs")
WAIT = "wait"
TIMEOUT = 11
PROMPT = """你是栖湾星的一名普通族人，只决定自己这一次是否行动。
只能从 options 中已有的 site 里选一项，或选择 wait 表示这次不行动。不得指挥全村，不得代替其他族人决定，不得虚构身份、动作或结果。
只输出一个 JSON 对象，例如 {"site":"wood"}。site 的值只能是 options 中已有的 site，或 wait。不得输出额外文字、解释、其他字段、密钥或设置。"""


def _text(value, max_len, allow_empty=False):
    if not isinstance(value, str) or len(value) > max_len:
        return None
    if not allow_empty and not value.strip():
        return None
    if any(not ch.isprintable() for ch in value):
        return None
    return value


def _clean_body(body):
    if not isinstance(body, dict):
        raise ai.PlanError("请求内容应为 JSON 对象。")
    population = body.get("population")
    if type(population) is not int or not 1 <= population <= 480:
        raise ai.PlanError("人口数据无效。")
    day = body.get("day")
    if type(day) is not int or day < 1:
        raise ai.PlanError("天数无效。")
    stage = _text(body.get("stage"), 30)
    season = _text(body.get("season"), 10)
    if stage is None or season is None:
        raise ai.PlanError("时代或季节无效。")
    resources = {}
    for key in ("food", "wood", "herb"):
        value = body.get(key)
        if type(value) is not int or value < 0:
            raise ai.PlanError("物资数据无效。")
        resources[key] = value
    water = body.get("water")
    if type(water) is not int or not 0 <= water <= 100:
        raise ai.PlanError("水量数据无效。")
    intent = _text(body.get("intent"), 180, allow_empty=True)
    if intent is None:
        raise ai.PlanError("文明信念应为不超过 180 字的文本。")
    raw_options = body.get("options")
    if not isinstance(raw_options, list) or not 1 <= len(raw_options) <= 3:
        raise ai.PlanError("可选行动数量应为 1 到 3 项。")
    options = []
    seen = set()
    for raw in raw_options:
        if not isinstance(raw, dict):
            raise ai.PlanError("可选行动格式无效。")
        site = raw.get("site")
        if site not in SITES or site in seen:
            raise ai.PlanError("可选地点无效或重复。")
        actor = raw.get("actor")
        if type(actor) is not int or not 0 <= actor < population:
            raise ai.PlanError("族人序号无效。")
        stock = raw.get("stock")
        if type(stock) is not int or stock < 1:
            raise ai.PlanError("产出存量无效。")
        skill = raw.get("skill")
        if type(skill) is not int or not 0 <= skill <= 100:
            raise ai.PlanError("技艺数据无效。")
        trait = _text(raw.get("trait"), 60)
        need = _text(raw.get("need"), 80)
        if trait is None or need is None:
            raise ai.PlanError("特质或需要无效。")
        seen.add(site)
        options.append({"site": site, "actor": actor, "stock": stock,
                        "skill": skill, "trait": trait, "need": need})
    return {"population": population, "day": day, "stage": stage, "season": season,
            "food": resources["food"], "wood": resources["wood"], "herb": resources["herb"],
            "water": water, "intent": intent, "options": options}


def _clean_settings(raw):
    if not isinstance(raw, dict):
        raise ai.PlanError("模型设置应为 JSON 对象。")
    fields = ("base", "key", "model", "judge", "judgeKey", "judgeModel")
    if (any(not isinstance(raw.get(k, ""), str) for k in fields)
            or type(raw.get("jsonMode", True)) is not bool):
        raise ai.PlanError("请检查模型设置的字段类型。")
    return {**{k: raw.get(k, "").strip() for k in fields},
            "jsonMode": raw.get("jsonMode", True)}


def _parse_site(content, allowed):
    if isinstance(content, dict):
        data = content
    elif isinstance(content, str):
        text = content.strip().lstrip("\ufeff")
        fence = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", text, re.I | re.S)
        try:
            data = json.loads(fence.group(1) if fence else text)
        except (ValueError, RecursionError):
            raise ValueError("site") from None
    else:
        raise ValueError("site")
    if not isinstance(data, dict) or set(data) != {"site"}:
        raise ValueError("site")
    choice = data.get("site")
    if not isinstance(choice, str) or choice not in allowed:
        raise ValueError("site")
    return choice


def _via_pi(clean, allowed):
    exe = shutil.which("pi")
    if not exe and os.name == "nt":
        exe = shutil.which("pi.cmd")
    if not exe:
        raise RuntimeError("未安装 Pi")
    args = [exe, "--offline", "--no-session", "--no-tools", "--no-extensions",
            "--no-context-files", "--no-skills", "--no-prompt-templates",
            "--thinking", "off"]
    model = os.getenv("PI_MODEL", "").strip()
    if model:
        args.extend(["--model", model])
    args.append("-p")
    out = subprocess.run(args, input=PROMPT.encode("utf-8") + b"\n" + ai.encode(clean),
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         timeout=TIMEOUT, check=True, shell=False)
    return _parse_site(out.stdout.decode("utf-8-sig"), allowed)


def _via_chat(clean, allowed, settings, server=False):
    payload = {"model": settings["model"],
               "messages": [{"role": "system", "content": PROMPT},
                            {"role": "user", "content": ai.encode(clean).decode()}],
               "stream": False}
    if settings.get("jsonMode", True):
        payload["response_format"] = {"type": "json_object"}
    if server and os.getenv("PLAN_THINKING") == "off":
        payload["thinking"] = {"type": "disabled"}
    url = settings["base"].rstrip("/")
    if not url.endswith("/chat/completions"):
        url += "/chat/completions"
    ai.validate_url(url)
    raw = ai.post(url, settings.get("key", ""), payload, TIMEOUT)
    return _parse_site(ai.response_content(raw), allowed)


def _judge_site(clean, allowed, provider, settings):
    snap = provider == "subq"
    url = ("https://api.subq.ai/v1/systemone" if snap
           else "https://api.typesafe.ai/v1/systemone")
    if settings is None:
        key = os.environ["SUBQ_API_KEY" if snap else "TYPESAFE_API_KEY"]
        model = os.getenv("JUDGE_MODEL")
    else:
        key = settings["judgeKey"]
        model = settings.get("judgeModel") or None
    criteria = {site: "这次不行动，留在原地负责自己的事" for site in (WAIT,)}
    for opt in clean["options"]:
        criteria[opt["site"]] = (
            f"参与 {opt['site']} 采集，本族第 {opt['actor']} 位族人，"
            f"现有 {opt['stock']}，技艺 {opt['skill']}，特质 {opt['trait']}，需要 {opt['need']}")
    body = {"model": model or ("subq-snap-latest" if snap else "jev-latest"),
            "state": clean,
            "questions": {"pick": {"type": "choice",
                "instructions": "你是栖湾星普通族人的行动顾问。根据时代、季节、物资、文明信念和可选行动，只为本族这一名族人选择参加某一项采集或选 wait 留在原地。不得接管全村，不得虚构动作。",
                "criteria": criteria}}}
    if snap:
        body["store"] = False
    answers = ai.post(url, key, body, TIMEOUT)
    try:
        choice = answers["answers"]["pick"]["choice"]
    except (TypeError, KeyError):
        raise ValueError("choice") from None
    if not isinstance(choice, str) or choice not in allowed:
        raise ValueError("choice")
    return choice


def choose_outing(body, cfg):
    clean = _clean_body(body)
    raw_settings = body.get("settings", {})
    if not isinstance(raw_settings, dict):
        raise ai.PlanError("模型设置应为 JSON 对象。")
    mode = raw_settings.get("mode", "server")
    if mode not in ("chat", "judge", "server"):
        raise ai.PlanError("请选择生成模型、判别模型或启动时配置。")
    allowed = {opt["site"] for opt in clean["options"]} | {WAIT}
    if mode == "server":
        if getattr(cfg, "pi", False):
            choice = _via_pi(clean, allowed)
        elif getattr(cfg, "chat", False):
            settings = {"model": os.environ["PLAN_MODEL"], "base": os.environ["PLAN_BASE"],
                        "key": os.getenv("PLAN_KEY", ""),
                        "jsonMode": os.getenv("PLAN_JSON", "1") != "0"}
            choice = _via_chat(clean, allowed, settings, server=True)
        elif getattr(cfg, "judge", None):
            provider = cfg.judge
            if provider not in ("subq", "jev"):
                raise ai.PlanError("请选择 SubQ Snap 或 Jev。")
            choice = _judge_site(clean, allowed, provider, None)
        else:
            raise ai.PlanError(
                "未配置服务端模型。请在页面填写接口和模型名称，或启动时指定 --pi、--chat 或 --judge。")
    else:
        settings = _clean_settings(raw_settings)
        if mode == "chat":
            if not (settings["base"] and settings["model"]):
                raise ai.PlanError("请填写 Chat Completions 接口地址与模型名称。")
            choice = _via_chat(clean, allowed, settings)
        else:
            provider = settings["judge"]
            if provider not in ("subq", "jev"):
                raise ai.PlanError("请选择 SubQ Snap 或 Jev。")
            if not settings["judgeKey"]:
                raise ai.PlanError("请单独填写判别模型的 API Key。")
            choice = _judge_site(clean, allowed, provider, settings)
    return {"site": choice}
