"""Run with python -B -m unittest -v test_lesson_ai. No real network, process launch or credentials."""
import copy
import json
import subprocess
import unittest
from contextlib import ExitStack, contextmanager
from types import SimpleNamespace
from unittest.mock import patch

import ai
import lesson_ai

CONFIG = SimpleNamespace(pi=False, chat=False, judge=None)
SETTINGS = {
    "mode": "chat",
    "base": "https://model.example/v1",
    "model": "test-model",
    "key": "PLAN_SECRET",
    "judge": "none",
    "judgeKey": "",
    "judgeModel": "",
}
CHILD = {"age": 9, "axes": [60, 40, 75, 55], "practice": [1, 0, 2, 0],
         "traits": ["好奇", "有耐心"], "focus": "forage"}
PARENTS = [
    {"relation": "mother", "practice": [70, 20, 35, 10], "focus": "forage"},
    {"relation": "father", "practice": [15, 65, 40, 30], "focus": "wood"},
]
BODY = {
    "population": 12,
    "day": 5,
    "stage": "定居氏族",
    "season": "春",
    "food": 34,
    "wood": 29,
    "trust": 62,
    "child": CHILD,
    "parents": PARENTS,
}
ERRORS = (ValueError, ai.PlanError)
PRIVATE_KEYS = {"settings", "key", "judgekey", "apikey", "token",
                "authorization", "password", "secret", "accesskey", "name"}


def make_body(settings=None, **overrides):
    body = copy.deepcopy(BODY)
    if settings is not None:
        body["settings"] = copy.deepcopy(settings)
    for key, value in overrides.items():
        body[key] = copy.deepcopy(value)
    return body


def chat_raw(obj, fenced=False):
    content = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False)
    if fenced:
        content = "```json\n" + content + "\n```"
    return {"choices": [{"message": {"content": content}}]}


def find_topic(criteria, wanted):
    if wanted in criteria:
        return wanted
    raise AssertionError("judge criteria does not offer %r: %r" % (wanted, criteria))


def handler_for(chat_topic="craft", judge_topic="craft", bad_judge=None):
    def handler(url, key, data, timeout):
        if isinstance(data, dict) and isinstance(data.get("questions"), dict):
            answers = {}
            for question, spec in data["questions"].items():
                criteria = spec.get("criteria", {})
                choice = bad_judge if bad_judge is not None else find_topic(criteria, judge_topic)
                answers[question] = {"choice": choice}
            return {"answers": answers}
        return chat_raw({"topic": chat_topic})
    return handler


def forbidden_keys(value):
    found = set()
    if isinstance(value, dict):
        for key, item in value.items():
            if key.lower().replace("_", "") in PRIVATE_KEYS:
                found.add(key)
            found |= forbidden_keys(item)
    elif isinstance(value, list):
        for item in value:
            found |= forbidden_keys(item)
    return found


class LessonContract(unittest.TestCase):
    def setUp(self):
        for target in (
            patch.object(subprocess, "run", side_effect=AssertionError("unexpected process launch")),
            patch.object(subprocess, "Popen", side_effect=AssertionError("unexpected process launch")),
            patch("socket.create_connection", side_effect=AssertionError("unexpected network")),
        ):
            target.start()
            self.addCleanup(target.stop)

    @contextmanager
    def upstream_post(self, handler):
        calls = []

        def record(*args, **kwargs):
            calls.append((args, kwargs))
            return handler(*args, **kwargs)

        with ExitStack() as stack:
            for module in (ai, lesson_ai):
                if hasattr(module, "post"):
                    stack.enter_context(patch.object(module, "post", side_effect=record))
            yield calls

    def test_chat_returns_only_topic_and_whitelists_state(self):
        body = make_body(SETTINGS, name="张三", secret="LEAK_KEY",
                         nested={"token": "LEAK_NESTED"},
                         child={**CHILD, "name": "张小三", "age": 9})
        with self.upstream_post(handler_for(chat_topic="ritual")) as calls:
            result = lesson_ai.choose_lesson(body, CONFIG)
        self.assertEqual(result, {"topic": "ritual"})
        self.assertEqual(len(calls), 1)
        args, _ = calls[0]
        self.assertEqual(args[:2], ("https://model.example/v1/chat/completions", "PLAN_SECRET"))
        payload = args[2]
        self.assertEqual(payload["response_format"], {"type": "json_object"})
        state = json.loads(payload["messages"][1]["content"])
        self.assertEqual(set(state), {
            "population", "day", "stage", "season", "food", "wood", "trust",
            "child", "parents"})
        self.assertEqual(set(state["child"]), {"age", "axes", "practice", "traits", "focus"})
        self.assertFalse(forbidden_keys(state))
        serialized = json.dumps(payload, ensure_ascii=False)
        for secret in ("PLAN_SECRET", "LEAK_KEY", "LEAK_NESTED", "张三", "张小三"):
            self.assertNotIn(secret, serialized)

    def test_chat_accepts_fenced_and_rejects_extra_or_unknown_topics(self):
        with self.upstream_post(lambda *a: chat_raw({"topic": "wood"}, fenced=True)):
            self.assertEqual(lesson_ai.choose_lesson(make_body(SETTINGS), CONFIG), {"topic": "wood"})
        for out in (
            {"topic": "craft", "reason": "额外字段"},
            {"topic": "craft", "id": "C1"},
            {"topic": "lava"},
            {"topic": "Craft"},
            {"topic": " craft"},
            {"topic": 1},
            {"topic": None},
            {},
            {"text": "craft"},
            ["craft"],
        ):
            with self.subTest(out=out):
                with self.upstream_post(lambda *a, o=out: chat_raw(o)) as calls:
                    with self.assertRaises(ERRORS):
                        lesson_ai.choose_lesson(make_body(SETTINGS), CONFIG)
                self.assertEqual(len(calls), 1)
        for raw in ({"choices": []}, {"choices": [{"message": {"content": "不是 JSON"}}]}, {}):
            with self.subTest(raw=raw):
                with self.upstream_post(lambda *a, r=raw: r):
                    with self.assertRaises(ERRORS):
                        lesson_ai.choose_lesson(make_body(SETTINGS), CONFIG)

    def test_pi_server_path_filters_settings_and_uses_safe_flags(self):
        cfg = SimpleNamespace(pi=True, chat=False, judge=None)
        body = make_body({**SETTINGS, "mode": "server", "judgeKey": "RANK_SECRET"},
                         api_key="LEAK_KEY", name="李四")
        calls = []

        def run(args, **kwargs):
            calls.append((args, kwargs))
            return SimpleNamespace(stdout=json.dumps({"topic": "forage"}).encode("utf-8"))

        with patch.object(lesson_ai.shutil, "which", side_effect=lambda name: "C:/pi/pi"), \
                patch.object(subprocess, "run", side_effect=run):
            result = lesson_ai.choose_lesson(body, cfg)
        self.assertEqual(result, {"topic": "forage"})
        args, kwargs = calls[0]
        for flag in ("--offline", "--no-session", "--no-tools", "--no-extensions",
                     "--no-context-files", "--no-skills", "--no-prompt-templates"):
            self.assertIn(flag, args)
        self.assertEqual(kwargs["timeout"], lesson_ai.TIMEOUT)
        self.assertFalse(kwargs["shell"])
        sent = kwargs["input"].decode("utf-8")
        sent_json = json.loads(sent.rsplit("\n", 1)[1])
        self.assertFalse(forbidden_keys(sent_json))
        for secret in ("PLAN_SECRET", "RANK_SECRET", "LEAK_KEY", "李四"):
            self.assertNotIn(secret, sent)

    def test_judge_uses_only_four_topics_and_separate_key(self):
        for provider, url in (("subq", "https://api.subq.ai/v1/systemone"),
                              ("jev", "https://api.typesafe.ai/v1/systemone")):
            settings = {**SETTINGS, "mode": "judge", "judge": provider,
                        "judgeKey": "RANK_SECRET", "judgeModel": "rank-model"}
            with self.upstream_post(handler_for(judge_topic="wood")) as calls:
                result = lesson_ai.choose_lesson(make_body(settings), CONFIG)
            self.assertEqual(result, {"topic": "wood"})
            args, _ = calls[0]
            self.assertEqual(args[:2], (url, "RANK_SECRET"))
            payload = args[2]
            self.assertEqual(payload["model"], "rank-model")
            self.assertFalse(forbidden_keys(payload.get("state", {})))
            criteria = payload["questions"]["pick"]["criteria"]
            self.assertEqual(set(criteria), set(lesson_ai.TOPIC_KEYS))
            serialized = json.dumps(payload, ensure_ascii=False)
            self.assertNotIn("PLAN_SECRET", serialized)

    def test_judge_rejects_invalid_answers(self):
        settings = {**SETTINGS, "mode": "judge", "judge": "subq", "judgeKey": "RANK_SECRET"}
        bad_handlers = (
            lambda url, key, data, timeout: {"answers": {q: {"choice": "lava"} for q in data["questions"]}},
            lambda url, key, data, timeout: {"answers": {}},
            lambda url, key, data, timeout: {},
        )
        for handler in bad_handlers:
            with self.subTest(handler=handler):
                with self.upstream_post(handler):
                    with self.assertRaises(ERRORS):
                        lesson_ai.choose_lesson(make_body(settings), CONFIG)

    def test_body_bounds_and_age_contract(self):
        invalid = []
        for key, values in {
            "population": [0, 481, True, "12"],
            "day": [0, -1, True],
            "food": [-1, 1.5, True],
            "wood": [-1, 1.5],
            "trust": [-1, 101, 60.5, True],
            "stage": ["", "长" * 31, 1],
            "season": ["", "长" * 11, 1],
        }.items():
            for value in values:
                body = make_body(SETTINGS)
                body[key] = value
                invalid.append((key + "=" + repr(value), body))
        for field, value in (("age", 2), ("age", 18), ("age", True), ("age", 9.5),
                             ("axes", [0, 0, 0]), ("axes", [0, 101, 0, 0]),
                             ("practice", [0, 0, 0, -1]), ("traits", "好奇"),
                             ("traits", ["长" * 21]), ("focus", "lava"), ("focus", "采集")):
            body = make_body(SETTINGS)
            body["child"][field] = value
            invalid.append(("child." + field + "=" + repr(value), body))
        for case in (
            [{"relation": "mother", "practice": [0, 0, 0, 0], "focus": "forage"}] * 2,
            [{"relation": "uncle", "practice": [0, 0, 0, 0], "focus": ""}],
            [{"relation": "mother", "practice": [0, 0, 0], "focus": ""}],
            [{"relation": "mother", "practice": [0, 0, 0, 0], "focus": "lava"}],
        ):
            invalid.append(("parents=" + repr(case), make_body(SETTINGS, parents=case)))
        for label, body in invalid:
            with self.subTest(case=label):
                with self.upstream_post(handler_for()) as calls:
                    with self.assertRaises(ERRORS):
                        lesson_ai.choose_lesson(body, CONFIG)
                self.assertEqual(calls, [])

    def test_bad_configuration_is_rejected_without_upstream(self):
        cases = [
            (make_body({"mode": "server"}), CONFIG),
            (make_body({"mode": "chat", "base": "", "model": "", "key": "",
                        "judge": "none", "judgeKey": "", "judgeModel": ""}), CONFIG),
            (make_body({"mode": "judge", "judge": "none", "judgeKey": ""}), CONFIG),
            (make_body({"mode": "judge", "judge": "jev", "judgeKey": ""}), CONFIG),
            (make_body({"mode": "bad"}), CONFIG),
            (make_body("not-a-dict"), CONFIG),
        ]
        for body, cfg in cases:
            with self.subTest(body=body if not isinstance(body, dict) else body.get("settings")):
                with self.upstream_post(handler_for()) as calls:
                    with self.assertRaises(ERRORS):
                        lesson_ai.choose_lesson(body, cfg)
                self.assertEqual(calls, [])


if __name__ == "__main__":
    unittest.main()
