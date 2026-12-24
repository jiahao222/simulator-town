"""command_ai 模拟测试：不发起真实网络请求，不调用真实 Pi。"""
import json
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import ai
import command_ai

FENCE = chr(96) * 3
BP = {
    "building": "temple",
    "name": "听潮殿",
    "site": "auto",
    "bays": 3,
    "depth": 2,
    "levels": 2,
    "steps": 4,
    "roof": "hip",
    "material": "stone",
    "accent": "jade",
    "courtyard": True,
    "element": "water",
}
CFG_NONE = SimpleNamespace(pi=False, chat=False, judge=None)
CFG_PI = SimpleNamespace(pi=True, chat=False, judge=None)
CFG_CHAT = SimpleNamespace(pi=False, chat=True, judge=None)
SETTINGS_CHAT = {
    "mode": "chat",
    "base": "https://model.example/v1",
    "model": "test-model",
    "key": "MODEL_SECRET",
    "jsonMode": True,
}
CONTEXT = {
    "population": 80,
    "selected": 5,
    "wood": 42,
    "food": 77,
    "power": 9,
    "sites": ["east", "west", "south"],
    "extraSecret": "CONTEXT_SECRET",
}


def raw_command(content):
    return {"choices": [{"message": {"content": content}}]}


def raw_text(content):
    return {"choices": [{"message": {"content": json.dumps(content, ensure_ascii=False)}}]}


class CommandParsing(unittest.TestCase):
    def test_all_command_shapes(self):
        cases = [
            {"action": "build", "bp": BP},
            {"action": "assign", "job": 1, "count": 3, "scope": "selected"},
            {"action": "cast", "id": 3},
            {"action": "offer", "accept": True},
            {"action": "focus", "target": "project"},
            {"action": "speed", "speed": 0},
            {"action": "speed", "speed": 1},
            {"action": "speed", "speed": 10},
            {"action": "speed", "speed": 100},
            {"action": "speed", "speed": 1000},
            {"action": "jump", "amount": 3, "unit": "day"},
            {"action": "jump", "amount": 5, "unit": "year"},
            {"action": "unknown"},
        ]
        for case in cases:
            self.assertEqual(command_ai.check_command(case), case)
        self.assertEqual(
            command_ai.parse_command(FENCE + "json\n" + json.dumps({"action": "cast", "id": 2}) + "\n" + FENCE),
            {"action": "cast", "id": 2},
        )

    def test_legacy_speed_three_aliases_ten(self):
        self.assertEqual(command_ai.check_command({"action": "speed", "speed": 3}),
                         {"action": "speed", "speed": 10})
        self.assertEqual(command_ai.check_command({"action": "jump", "amount": 4000, "unit": "day"}),
                         {"action": "jump", "amount": 4000, "unit": "day"})
        self.assertEqual(command_ai.check_command({"action": "jump", "amount": 1000, "unit": "year"}),
                         {"action": "jump", "amount": 1000, "unit": "year"})

    def test_invalid_commands(self):
        invalid = [
            None,
            [],
            {},
            {"action": "dance"},
            {"action": "assign", "job": 4, "count": 1, "scope": "all"},
            {"action": "assign", "job": True, "count": 1, "scope": "all"},
            {"action": "assign", "job": 1, "count": -1, "scope": "all"},
            {"action": "assign", "job": 1, "count": True, "scope": "all"},
            {"action": "assign", "job": 1, "count": 1, "scope": "team"},
            {"action": "cast", "id": 4},
            {"action": "offer", "accept": 1},
            {"action": "focus", "target": "moon"},
            {"action": "speed", "speed": 2},
            {"action": "speed", "speed": 5},
            {"action": "speed", "speed": 1001},
            {"action": "speed", "speed": 10000},
            {"action": "speed", "speed": True},
            {"action": "speed", "speed": 10, "extra": 1},
            {"action": "speed"},
            {"action": "jump", "amount": 0, "unit": "day"},
            {"action": "jump", "amount": -1, "unit": "day"},
            {"action": "jump", "amount": True, "unit": "day"},
            {"action": "jump", "amount": 1.5, "unit": "day"},
            {"action": "jump", "amount": 4001, "unit": "day"},
            {"action": "jump", "amount": 1001, "unit": "year"},
            {"action": "jump", "amount": 1, "unit": "week"},
            {"action": "jump", "amount": 1},
            {"action": "jump", "amount": 1, "unit": "day", "extra": 1},
            {"action": "unknown", "extra": "x"},
        ]
        for value in invalid[:-1]:
            with self.assertRaises(ValueError):
                command_ai.check_command(value)
        self.assertEqual(command_ai.check_command(invalid[-1]), {"action": "unknown"})

    def test_blueprint_validation(self):
        raw = {**BP, "name": "  听潮殿  ", "extra": "ignored"}
        checked = command_ai.check_command({"action": "build", "bp": raw})
        self.assertEqual(checked["bp"], BP)
        self.assertNotIn("extra", checked["bp"])
        bad_variants = [
            {**BP, "building": "castle"},
            {**BP, "name": ""},
            {**BP, "name": "字" * 17},
            {**BP, "name": 3},
            {**BP, "bays": 1},
            {**BP, "bays": 5},
            {**BP, "bays": True},
            {**BP, "depth": 4},
            {**BP, "levels": 0},
            {**BP, "levels": True},
            {**BP, "steps": 5},
            {**BP, "roof": "flat"},
            {**BP, "material": "bamboo"},
            {**BP, "accent": "gold"},
            {**BP, "courtyard": 1},
            {**BP, "element": "metal"},
            {**BP, "site": "north"},
        ]
        for bad in bad_variants:
            with self.assertRaises(ValueError):
                command_ai.check_command({"action": "build", "bp": bad})
        with self.assertRaises(ValueError):
            command_ai.check_command({"action": "build", "bp": "[not object]"})


class PayloadSafety(unittest.TestCase):
    def test_world_summary_filters_and_limits(self):
        context = {
            **CONTEXT,
            "sites": ["east", "x" * 60, 7, "west"] + ["s"] * 20,
            "password": "PRIVATE",
            "key": "PRIVATE",
            "population": -5,
        }
        summary = command_ai.world_summary(context)
        self.assertEqual(set(summary), {"population", "selected", "wood", "food", "power", "sites"})
        self.assertEqual(summary["population"], 0)
        self.assertEqual(summary["sites"][0], "east")
        self.assertLessEqual(len(summary["sites"]), command_ai.MAX_SITES)
        self.assertTrue(all(len(s) <= command_ai.MAX_SITE for s in summary["sites"]))
        dumped = json.dumps(summary, ensure_ascii=False)
        self.assertNotIn("PRIVATE", dumped)
        self.assertNotIn("password", dumped)

    def test_prompt_has_blueprint_scope_negation_rules(self):
        prompt = command_ai.PROMPT
        for token in ("blueprint", "bp", "selected", "全体", "不要", "否定", "unknown", "courtyard", "element",
                      "jump", "day", "year", "快进三日", "跳过五年", "加速十倍", "加速百倍", "1000", "千倍速", "加速1000倍", "加速一千倍"):
            self.assertIn(token, prompt)
        self.assertNotIn("settings", prompt)
        self.assertNotIn("三倍速", prompt)
        self.assertNotIn("|3}", prompt)
        self.assertIn("1000 千倍速", prompt)
        self.assertIn("1000 年", prompt)


class PiMode(unittest.TestCase):
    def _run_pi(self, command, text="派三人去伐木", env=None, cfg=CFG_NONE, settings=None):
        output = SimpleNamespace(stdout=json.dumps(command, ensure_ascii=False).encode("utf-8"))
        environ = {"TIDE_COMMAND_MODEL": "", "PI_MODEL": "", "PLAN_MODEL": "", "PLAN_BASE": ""}
        environ.update(env or {})
        data = {"text": text, "context": CONTEXT, "settings": settings or {"mode": "pi"}}
        with patch.dict(os.environ, environ, clear=False), \
                patch.object(command_ai.shutil, "which", return_value="pi"), \
                patch.object(command_ai.subprocess, "run", return_value=output) as run:
            result = command_ai.interpret(data, cfg)
            return result, run

    def test_pi_default_model_and_isolated_flags(self):
        cmd = {"action": "assign", "job": 1, "count": 3, "scope": "all"}
        result, run = self._run_pi(cmd)
        self.assertEqual(result, cmd)
        args = run.call_args.args[0]
        for flag in (
            "--offline", "--no-session", "--no-tools", "--no-extensions",
            "--no-context-files", "--no-skills", "--no-prompt-templates",
        ):
            self.assertIn(flag, args)
        self.assertEqual(args[args.index("--thinking") + 1], "off")
        self.assertEqual(args[args.index("--model") + 1], command_ai.DEFAULT_PI_MODEL)
        self.assertEqual(args[-1], "-p")
        self.assertEqual(run.call_args.kwargs["timeout"], 42)
        self.assertIs(run.call_args.kwargs["check"], True)
        self.assertFalse(run.call_args.kwargs.get("shell", False))
        stdin = run.call_args.kwargs["input"].decode("utf-8")
        payload = json.loads(stdin)
        self.assertEqual(payload["text"], "派三人去伐木")
        self.assertEqual(payload["world"]["selected"], 5)
        self.assertIn("system", payload)
        for forbidden in ("MODEL_SECRET", "CONTEXT_SECRET", "extraSecret", "settings", "password"):
            self.assertNotIn(forbidden, stdin)

    def test_pi_model_env_override(self):
        _, run = self._run_pi(
            {"action": "unknown"},
            env={"TIDE_COMMAND_MODEL": "override/model"},
        )
        args = run.call_args.args[0]
        self.assertEqual(args[args.index("--model") + 1], "override/model")

    def test_pi_ignores_settings_fields_in_prompt(self):
        settings = {"mode": "pi", "model": "SHOULD_NOT_USE", "key": "PI_KEY_SECRET", "base": "https://bad"}
        _, run = self._run_pi({"action": "unknown"}, settings=settings)
        args = run.call_args.args[0]
        self.assertEqual(args[args.index("--model") + 1], command_ai.DEFAULT_PI_MODEL)
        stdin = run.call_args.kwargs["input"].decode("utf-8")
        self.assertNotIn("PI_KEY_SECRET", stdin)
        self.assertNotIn("SHOULD_NOT_USE", stdin)
        self.assertNotIn("settings", stdin)

    def test_pi_missing_binary(self):
        data = {"text": "伐木", "context": CONTEXT, "settings": {"mode": "pi"}}
        with patch.object(command_ai.shutil, "which", return_value=None):
            with self.assertRaises(ValueError) as ctx:
                command_ai.interpret(data, CFG_NONE)
            self.assertIn("Pi", str(ctx.exception))


class ChatMode(unittest.TestCase):
    def test_chat_uses_ai_post_and_sanitizes_prompt(self):
        cmd = {"action": "assign", "job": 0, "count": 2, "scope": "selected"}
        data = {
            "text": "选中的两人去采粮",
            "context": CONTEXT,
            "settings": SETTINGS_CHAT,
        }
        with patch.object(ai, "post", return_value=raw_text(cmd)) as post:
            result = command_ai.interpret(data, CFG_NONE)
        self.assertEqual(result, cmd)
        args = post.call_args.args
        self.assertEqual(args[:2], ("https://model.example/v1/chat/completions", "MODEL_SECRET"))
        self.assertEqual(args[3], 36)
        body = args[2]
        self.assertEqual(body["model"], "test-model")
        self.assertEqual(body["response_format"], {"type": "json_object"})
        self.assertIs(body["stream"], False)
        dumped = json.dumps(body, ensure_ascii=False)
        for forbidden in ("MODEL_SECRET", "CONTEXT_SECRET", "extraSecret", "settings", "password", "model.example"):
            self.assertNotIn(forbidden, dumped)
        user = json.loads(body["messages"][1]["content"])
        self.assertEqual(user["text"], "选中的两人去采粮")
        self.assertEqual(user["world"]["selected"], 5)
        self.assertNotIn("extraSecret", user["world"])

    def test_chat_truncates_long_text_and_sites(self):
        settings = {**SETTINGS_CHAT, "jsonMode": False, "base": "http://127.0.0.1:8080/v1/"}
        data = {
            "text": "伐" * 900,
            "context": {**CONTEXT, "sites": ["s" * 100, "east"]},
            "settings": settings,
        }
        with patch.object(ai, "post", return_value=raw_text({"action": "unknown"})) as post:
            command_ai.interpret(data, CFG_NONE)
        body = post.call_args.args[2]
        self.assertEqual(post.call_args.args[0], "http://127.0.0.1:8080/v1/chat/completions")
        self.assertNotIn("response_format", body)
        user = json.loads(body["messages"][1]["content"])
        self.assertEqual(len(user["text"]), command_ai.MAX_TEXT)
        self.assertTrue(all(len(s) <= command_ai.MAX_SITE for s in user["world"]["sites"]))

    def test_chat_response_variants_and_fences(self):
        cmd = {"action": "cast", "id": 0}
        variants = [
            raw_text(cmd),
            raw_command(json.dumps(cmd)),
            raw_command(FENCE + "json\n" + json.dumps(cmd) + "\n" + FENCE),
            {"choices": [{"message": {"content": cmd}}]},
            {"choices": [{"message": {"content": [{"type": "text", "text": json.dumps(cmd)}]}}]},
        ]
        for raw in variants:
            with patch.object(ai, "post", return_value=raw):
                self.assertEqual(command_ai.interpret(
                    {"text": "降雨", "context": CONTEXT, "settings": SETTINGS_CHAT}, CFG_NONE
                ), cmd)

    def test_chat_invalid_settings_do_not_call_network(self):
        with patch.object(ai, "post") as post:
            for settings in [
                {"mode": "chat", "base": "", "model": "M"},
                {"mode": "chat", "base": "https://x", "model": ""},
                {"mode": "chat", "base": 1, "model": "M"},
                {"mode": "chat", "base": "https://x", "model": "M", "jsonMode": "yes"},
                {"mode": "chat", "base": "x" * 501, "model": "M"},
            ]:
                with self.assertRaises(ValueError):
                    command_ai.interpret({"text": "伐木", "context": CONTEXT, "settings": settings}, CFG_NONE)
            post.assert_not_called()


class ServerMode(unittest.TestCase):
    def test_server_chat_uses_environment(self):
        cmd = {"action": "offer", "accept": False}
        env = {
            "PLAN_BASE": "https://env.example/v1",
            "PLAN_MODEL": "env-model",
            "PLAN_KEY": "ENV_SECRET",
            "PLAN_JSON": "0",
            "PLAN_THINKING": "off",
        }
        data = {"text": "返还献礼", "context": CONTEXT, "settings": {"mode": "server", "key": "IGNORED"}}
        with patch.dict(os.environ, env, clear=False), \
                patch.object(ai, "post", return_value=raw_text(cmd)) as post:
            self.assertEqual(command_ai.interpret(data, CFG_CHAT), cmd)
        self.assertEqual(post.call_args.args[:2], ("https://env.example/v1/chat/completions", "ENV_SECRET"))
        body = post.call_args.args[2]
        self.assertEqual(body["model"], "env-model")
        self.assertEqual(body["thinking"], {"type": "disabled"})
        self.assertNotIn("response_format", body)
        self.assertNotIn("IGNORED", json.dumps(body, ensure_ascii=False))

    def test_server_pi_uses_pi_model(self):
        output = SimpleNamespace(stdout=b'{"action":"speed","speed":3}')
        env = {"PI_MODEL": "vendor/server-model", "TIDE_COMMAND_MODEL": "tide/override"}
        data = {"text": "三倍速", "context": CONTEXT, "settings": {"mode": "server"}}
        with patch.dict(os.environ, env, clear=False), \
                patch.object(command_ai.shutil, "which", return_value="pi"), \
                patch.object(command_ai.subprocess, "run", return_value=output) as run:
            self.assertEqual(command_ai.interpret(data, CFG_PI), {"action": "speed", "speed": 10})
        args = run.call_args.args[0]
        self.assertEqual(args[args.index("--model") + 1], "vendor/server-model")

    def test_server_unconfigured(self):
        data = {"text": "伐木", "context": CONTEXT, "settings": {"mode": "server"}}
        with self.assertRaises(ValueError):
            command_ai.interpret(data, CFG_NONE)
        env = {"PLAN_BASE": "", "PLAN_MODEL": ""}
        with patch.dict(os.environ, env, clear=False):
            with self.assertRaises(ValueError):
                command_ai.interpret(data, CFG_CHAT)
        with self.assertRaises(ValueError):
            command_ai.interpret(data, CFG_NONE)


class ScopeRules(unittest.TestCase):
    def _interpret(self, text, command, context=None):
        data = {"text": text, "context": context or CONTEXT, "settings": SETTINGS_CHAT}
        with patch.object(ai, "post", return_value=raw_text(command)):
            return command_ai.interpret(data, CFG_NONE)

    def test_selected_preferred_when_group_unspecified(self):
        cmd = {"action": "assign", "job": 1, "count": 0, "scope": "all"}
        result = self._interpret("去伐木", cmd, {**CONTEXT, "selected": 4})
        self.assertEqual(result, {"action": "assign", "job": 1, "count": 0, "scope": "selected"})

    def test_explicit_all_kept(self):
        cmd = {"action": "assign", "job": 1, "count": 0, "scope": "all"}
        result = self._interpret("全体去伐木", cmd, {**CONTEXT, "selected": 4})
        self.assertEqual(result["scope"], "all")
        self.assertEqual(result["count"], 0)

    def test_no_selection_requires_count_or_all(self):
        cmd = {"action": "assign", "job": 1, "count": 0, "scope": "all"}
        with self.assertRaises(ValueError):
            self._interpret("去伐木", cmd, {**CONTEXT, "selected": 0})
        self.assertEqual(
            self._interpret("全体去伐木", cmd, {**CONTEXT, "selected": 0})["scope"], "all"
        )
        explicit = {"action": "assign", "job": 1, "count": 3, "scope": "all"}
        self.assertEqual(
            self._interpret("派三人去伐木", explicit, {**CONTEXT, "selected": 0}), explicit
        )

    def test_selected_scope_without_selection_rejected(self):
        cmd = {"action": "assign", "job": 0, "count": 0, "scope": "selected"}
        with self.assertRaises(ValueError):
            self._interpret("采粮", cmd, {**CONTEXT, "selected": 0})

    def test_counts_respect_group_sizes(self):
        with self.assertRaises(ValueError):
            self._interpret("派五人去伐木", {"action": "assign", "job": 1, "count": 5, "scope": "selected"},
                            {**CONTEXT, "selected": 2})
        with self.assertRaises(ValueError):
            self._interpret("派九十九人去伐木", {"action": "assign", "job": 1, "count": 99, "scope": "all"},
                            {**CONTEXT, "population": 80})
        ok = {"action": "assign", "job": 1, "count": 2, "scope": "selected"}
        self.assertEqual(self._interpret("派两人去伐木", ok, {**CONTEXT, "selected": 2}), ok)


class SafetyAndErrors(unittest.TestCase):
    def test_empty_text_is_unknown_without_model_call(self):
        with patch.object(command_ai, "via_chat") as chat:
            result = command_ai.interpret(
                {"text": "   ", "context": CONTEXT, "settings": SETTINGS_CHAT}, CFG_NONE
            )
        self.assertEqual(result, {"action": "unknown"})
        chat.assert_not_called()

    def test_invalid_input_types(self):
        with self.assertRaises(ValueError):
            command_ai.interpret([], CFG_NONE)
        with self.assertRaises(ValueError):
            command_ai.interpret({"text": 3, "context": CONTEXT, "settings": SETTINGS_CHAT}, CFG_NONE)
        with self.assertRaises(ValueError):
            command_ai.interpret({"text": "hi", "context": CONTEXT, "settings": "bad"}, CFG_NONE)
        with self.assertRaises(ValueError):
            command_ai.interpret({"text": "hi", "context": CONTEXT, "settings": {"mode": "magic"}}, CFG_NONE)

    def test_errors_are_brief_chinese_and_do_not_leak(self):
        data = {"text": "伐木", "context": CONTEXT, "settings": SETTINGS_CHAT}
        with patch.object(ai, "post", side_effect=RuntimeError("MODEL_SECRET upstream detail")):
            with self.assertRaises(ValueError) as ctx:
                command_ai.interpret(data, CFG_NONE)
            message = str(ctx.exception)
            self.assertNotIn("MODEL_SECRET", message)
            self.assertNotIn("upstream", message)
            self.assertRegex(message, r"[\u4e00-\u9fff]")
        with patch.object(ai, "post", return_value=raw_text({"action": "cast", "id": 9})):
            with self.assertRaises(ValueError) as ctx:
                command_ai.interpret(data, CFG_NONE)
            self.assertNotIn("MODEL_SECRET", str(ctx.exception))
            self.assertRegex(str(ctx.exception), r"[\u4e00-\u9fff]")
        with patch.object(ai, "post", return_value=raw_command("not json")):
            with self.assertRaises(ValueError) as ctx:
                command_ai.interpret(data, CFG_NONE)
            self.assertRegex(str(ctx.exception), r"[\u4e00-\u9fff]")

    def test_secret_echo_in_blueprint_rejected(self):
        cmd = {"action": "build", "bp": {**BP, "name": "MODEL_SECRET"}}
        data = {"text": "建神殿", "context": CONTEXT, "settings": SETTINGS_CHAT}
        with patch.object(ai, "post", return_value=raw_text(cmd)):
            with self.assertRaises(ValueError) as ctx:
                command_ai.interpret(data, CFG_NONE)
            self.assertNotIn("MODEL_SECRET", str(ctx.exception))

    def test_timeout_maps_to_chinese_error(self):
        data = {"text": "伐木", "context": CONTEXT, "settings": SETTINGS_CHAT}
        with patch.object(ai, "post", side_effect=TimeoutError("secret detail")):
            with self.assertRaises(ValueError) as ctx:
                command_ai.interpret(data, CFG_NONE)
            self.assertIn("超时", str(ctx.exception))
            self.assertNotIn("secret", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
