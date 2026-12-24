"""Offline tests for per-NPC AI. Run with python -B -m unittest -v test_npc_ai."""
import copy
import json
import os
import threading
import unittest
from http.client import HTTPConnection
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import ai
import npc_ai
import pcvr

WHY = ("food", "supply", "skill", "faith", "interest", "stay")


def make_body(**overrides):
    body = {
        "day": 12,
        "stage": "聚落",
        "season": "春",
        "population": 36,
        "food": 80,
        "wood": 60,
        "jobs": ["采粮", "伐木", "建造", "研究"],
        "allowed": [0, 1, 2],
        "actors": [
            {"id": "A0", "age": 24, "traits": ["勤劳", "谨慎"],
             "skills": [70, 35, 20, 15], "job": 0, "preferred": 0},
            {"id": "C1", "age": 31, "traits": ["好奇"],
             "skills": [20, 55, 40, 65], "job": 1, "preferred": 1},
            {"id": "P0", "age": 17, "traits": ["沉静", "敏捷", "友善", "好学"],
             "skills": [30, 30, 30, 30], "job": 2, "preferred": 3},
        ],
    }
    for key, value in overrides.items():
        body[key] = copy.deepcopy(value)
    return body


def valid_choices():
    return {"choices": [
        {"id": "A0", "job": 1, "why": "supply"},
        {"id": "C1", "job": -1, "why": "stay"},
        {"id": "P0", "job": 2, "why": "skill"},
    ]}


def fake_process(value):
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    proc = MagicMock()
    proc.pid = 4321
    proc.returncode = 0
    proc.poll.return_value = 0
    proc.communicate.return_value = (text.encode("utf-8"), b"")
    return proc


class NpcContractTests(unittest.TestCase):
    def test_input_errors_are_npc_error_without_calling_model(self):
        self.assertTrue(issubclass(npc_ai.NpcError, ValueError))
        cases = [
            ("not-object", []),
            ("day-zero", make_body(day=0)),
            ("day-bool", make_body(day=True)),
            ("day-string", make_body(day="12")),
            ("stage-empty", make_body(stage="")),
            ("season-type", make_body(season=3)),
            ("population-low", make_body(population=0)),
            ("population-high", make_body(population=481)),
            ("food-negative", make_body(food=-1)),
            ("wood-type", make_body(wood="60")),
            ("jobs-short", make_body(jobs=["采粮", "伐木", "建造"])),
            ("jobs-empty-name", make_body(jobs=["采粮", "伐木", "建造", ""])),
            ("allowed-short", make_body(allowed=[0, 1])),
            ("allowed-extra", make_body(allowed=[0, 1, 2, 3, 4])),
            ("allowed-duplicate", make_body(allowed=[0, 1, 1])),
            ("allowed-string", make_body(allowed=["0", 1, 2])),
            ("actors-empty", make_body(actors=[])),
            ("actors-too-many", make_body(actors=[
                {"id": "A%d" % i, "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 0}
                for i in range(13)])),
            ("actors-duplicate-id", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 0},
                {"id": "A0", "age": 30, "traits": ["谨慎"],
                 "skills": [10, 20, 30, 40], "job": 1, "preferred": 1}])),
            ("actor-forbidden-prefix", make_body(actors=[
                {"id": "X0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 0}])),
            ("actor-long-id", make_body(actors=[
                {"id": "A12345678901", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 0}])),
            ("actor-age-low", make_body(actors=[
                {"id": "A0", "age": -1, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 0}])),
            ("actor-age-high", make_body(actors=[
                {"id": "A0", "age": 151, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 0}])),
            ("actor-traits-many", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["一", "二", "三", "四", "五"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 0}])),
            ("actor-traits-type", make_body(actors=[
                {"id": "A0", "age": 20, "traits": "勤劳",
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 0}])),
            ("actor-skills-short", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30], "job": 0, "preferred": 0}])),
            ("actor-skills-high", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 101], "job": 0, "preferred": 0}])),
            ("actor-skills-low", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, -1], "job": 0, "preferred": 0}])),
            ("actor-job-high", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 4, "preferred": 0}])),
            ("actor-job-negative", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": -1, "preferred": 0}])),
            ("actor-preferred-high", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": 4}])),
            ("actor-preferred-negative", make_body(actors=[
                {"id": "A0", "age": 20, "traits": ["勤劳"],
                 "skills": [10, 20, 30, 40], "job": 0, "preferred": -1}])),
        ]
        with patch.object(npc_ai.subprocess, "Popen",
                          side_effect=AssertionError("model must not run for invalid input")):
            for label, body in cases:
                with self.subTest(label=label):
                    with self.assertRaises(npc_ai.NpcError):
                        npc_ai.choose_npc(body)

    def test_pi_flags_model_and_valid_output(self):
        sent = valid_choices()
        proc = fake_process(sent)
        environ = {"PI_MODEL": ""}
        with patch.object(npc_ai.shutil, "which", return_value="pi"), \
                patch.dict(os.environ, environ, clear=False), \
                patch.object(npc_ai.subprocess, "Popen", return_value=proc) as popen:
            result = npc_ai.choose_npc(make_body())
        self.assertEqual(result, sent)
        popen.assert_called_once()
        args = popen.call_args.args[0]
        self.assertEqual(args[0], "pi")
        self.assertIn("--no-tools", args)
        self.assertIn("--thinking", args)
        self.assertEqual(args[args.index("--thinking") + 1], "off")
        self.assertIn("--model", args)
        self.assertEqual(args[args.index("--model") + 1], npc_ai.MODEL)
        self.assertIn("1214", args[args.index("--model") + 1])
        self.assertIs(popen.call_args.kwargs.get("shell"), False)
        self.assertEqual(popen.call_args.kwargs["env"]["FJORDKIN_NPC_ONCE"], "1")
        proc.communicate.assert_called_once()

    def test_all_reasons_and_unchanged_job_are_accepted(self):
        body = make_body(allowed=[0, 1, 2], actors=[
            {"id": "A0", "age": 20, "traits": ["勤劳"],
             "skills": [10, 20, 30, 40], "job": 0, "preferred": 0},
            *[{"id": "C%d" % i, "age": 20, "traits": ["好奇"],
               "skills": [10, 20, 30, 40], "job": 1, "preferred": 1}
              for i in range(1, 6)],
        ])
        choices = [{"id": actor["id"], "job": job, "why": why}
                   for actor, job, why in zip(body["actors"], [0, 1, 2, -1, 0, -1], WHY)]
        sent = {"choices": choices}
        with patch.object(npc_ai.shutil, "which", return_value="pi"), \
                patch.object(npc_ai.subprocess, "Popen", return_value=fake_process(sent)):
            self.assertEqual(npc_ai.choose_npc(body), sent)

    def _assert_invalid_output_rejected(self, value):
        with patch.object(npc_ai.shutil, "which", return_value="pi"), \
                patch.object(npc_ai.subprocess, "Popen", return_value=fake_process(value)):
            with self.assertRaisesRegex(RuntimeError, "模型输出不合规"):
                npc_ai.choose_npc(make_body())

    def test_invalid_model_output_never_returns_bad_identity_or_job(self):
        good = valid_choices()["choices"]
        bad_outputs = [
            "not json",
            "",
            [],
            {},
            {"choices": []},
            {"choices": "bad"},
            {"choices": good[:2]},
            {"choices": good + [good[0]]},
            {"choices": [{"id": "A0", "job": 1}, good[1], good[2]]},
            {"choices": [{"id": "A0", "job": 1, "why": "supply", "note": "自由文本"},
                         good[1], good[2]]},
            {"choices": [{"id": "Z9", "job": 1, "why": "supply"}, good[1], good[2]]},
            {"choices": [{"id": "A0", "job": 3, "why": "supply"}, good[1], good[2]]},
            {"choices": [{"id": "A0", "job": -2, "why": "supply"}, good[1], good[2]]},
            {"choices": [{"id": "A0", "job": "1", "why": "supply"}, good[1], good[2]]},
            {"choices": [{"id": "A0", "job": 1, "why": "money"}, good[1], good[2]]},
            {"choices": [{"id": "A0", "job": 1, "why": ""}, good[1], good[2]]},
            {"choices": [{"id": "A0", "job": 1, "why": 1}, good[1], good[2]]},
            {"choices": [{"id": 0, "job": 1, "why": "supply"}, good[1], good[2]]},
            {"choices": good + [{"id": "P0", "job": 0, "why": "food"}]},
        ]
        for value in bad_outputs:
            with self.subTest(value=value):
                self._assert_invalid_output_rejected(value)


def make_actors(count):
    return [
        {"id": "A%d" % i, "age": 18 + i % 40, "traits": ["勤劳"],
         "skills": [20 + i % 50, 30, 40, 50], "job": i % 4, "preferred": (i + 1) % 4}
        for i in range(count)
    ]


class NpcFastTests(unittest.TestCase):
    def run_fast(self, response, actors=None):
        body = make_body(fast=True, actors=actors or make_actors(48))
        proc = fake_process(response)
        with patch.object(npc_ai.shutil, "which", return_value="pi"),                 patch.object(npc_ai.subprocess, "Popen", return_value=proc) as popen:
            result = npc_ai.choose_npc(body)
        popen.assert_called_once()
        args = popen.call_args.args[0]
        self.assertIn("--extension", args)
        self.assertTrue(args[args.index("--extension") + 1].endswith("npc-none.mjs"))
        self.assertIn("--thinking", args)
        self.assertEqual(args[args.index("--thinking") + 1], "off")
        proc.communicate.assert_called_once()
        return result, proc.communicate.call_args.args[0]

    def test_fast_accepts_48_actors_and_selects_a_few(self):
        chosen = [
            {"id": "A3", "job": 1, "why": "supply"},
            {"id": "A20", "job": 1, "why": "food"},
            {"id": "A47", "job": 2, "why": "skill"},
        ]
        result, payload = self.run_fast({"others": "stay", "choices": chosen})
        choices = result["choices"]
        self.assertEqual(len(choices), 48)
        self.assertEqual(choices[:3], chosen)
        self.assertEqual({c["id"] for c in choices}, {"A%d" % i for i in range(48)})
        self.assertTrue(all(c["job"] == -1 and c["why"] == "stay" for c in choices[3:]))
        text = payload.decode("utf-8")
        self.assertIn(npc_ai.FAST_PROMPT, text)
        sent = json.loads(text.rsplit("\n", 1)[1])
        self.assertEqual(len(sent["actors"]), 48)
        self.assertTrue(all(isinstance(actor, list) for actor in sent["actors"]))

    def test_fast_all_stay_returns_everyone_unchanged(self):
        result, _payload = self.run_fast({"others": "stay", "choices": []})
        choices = result["choices"]
        self.assertEqual([c["id"] for c in choices], ["A%d" % i for i in range(48)])
        self.assertTrue(all(c == {"id": c["id"], "job": -1, "why": "stay"}
                            for c in choices))

    def test_fast_input_rejects_non_bool_and_49_actors(self):
        cases = [
            ("fast-int", make_body(fast=1)),
            ("fast-string", make_body(fast="true")),
            ("fast-49", make_body(fast=True, actors=make_actors(49))),
        ]
        with patch.object(npc_ai.subprocess, "Popen",
                          side_effect=AssertionError("model must not run for invalid input")):
            for label, body in cases:
                with self.subTest(label=label):
                    with self.assertRaises(npc_ai.NpcError):
                        npc_ai.choose_npc(body)

    def test_fast_accepts_six_changes(self):
        changes = [{"id": f"A{i}", "job": 1, "why": "supply"} for i in range(0, 24, 4)]
        result, _ = self.run_fast({"choices": changes, "others": "stay"})
        self.assertEqual(result["choices"][:6], changes)
        self.assertEqual(sum(c["why"] == "stay" for c in result["choices"]), 42)

    def test_fast_invalid_outputs_are_rejected(self):
        bad = [
            "",
            "not json",
            [],
            {"choices": []},
            {"others": "stay"},
            {"others": "stay", "choices": [{"id": "A0", "job": -1, "why": "skill"}]},
            {"others": "stay", "choices": [{"id": "A0", "job": 0, "why": "skill"}]},
            {"others": "stay", "choices": [{"id": "A0", "job": 1, "why": "stay"}]},
            {"others": "move", "choices": []},
            {"others": "stay", "choices": "bad"},
            {"others": "stay", "choices": [], "extra": 1},
            {"others": "stay", "choices": [
                {"id": "A0", "job": 1, "why": "supply", "note": "x"}]},
            {"others": "stay", "choices": [{"id": "A0", "job": 1}]},
            {"others": "stay", "choices": [{"id": "Z0", "job": 1, "why": "supply"}]},
            {"others": "stay", "choices": [{"id": 0, "job": 1, "why": "supply"}]},
            {"others": "stay", "choices": [{"id": "A0", "job": True, "why": "supply"}]},
            {"others": "stay", "choices": [{"id": "A0", "job": 3, "why": "supply"}]},
            {"others": "stay", "choices": [
                {"id": "A0", "job": 1, "why": "supply"},
                {"id": "A0", "job": 1, "why": "food"}]},
            {"others": "stay", "choices": [
                {"id": "A%d" % i, "job": 1, "why": "supply"} for i in range(0, 28, 4)]},
            '{"others":"stay","others":"stay","choices":[]}',
        ]
        with patch.object(npc_ai.shutil, "which", return_value="pi"):
            for value in bad:
                with self.subTest(value=value):
                    proc = fake_process(value)
                    with patch.object(npc_ai.subprocess, "Popen", return_value=proc):
                        with self.assertRaisesRegex(RuntimeError, "模型输出不合规"):
                            npc_ai.choose_npc(make_body(fast=True, actors=make_actors(48)))


class NpcEndpointTests(unittest.TestCase):
    def setUp(self):
        self.server = pcvr.ThreadingHTTPServer(("127.0.0.1", 0), pcvr.PcvrHandler)
        self.server.local = "127.0.0.1:" + str(self.server.server_port)
        self.plain_cfg = pcvr.options(["--no-browser"])
        with patch.object(pcvr.shutil, "which", return_value="pi"):
            self.pi_cfg = pcvr.options(["--no-browser", "--pi"])
        self.server.cfg = self.plain_cfg
        self.worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.worker.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.worker.join(3)

    def post(self, path, body=b"", headers=None):
        base = {"Content-Type": "application/json", "Origin": "http://" + self.server.local}
        if headers is not None:
            base = headers
        connection = HTTPConnection(self.server.local, timeout=3)
        try:
            connection.request("POST", path, body, base)
            response = connection.getresponse()
            raw = response.read()
            return response.status, raw, response
        finally:
            connection.close()

    def json_post(self, path, payload, headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        status, raw, response = self.post(path, body, headers)
        return status, json.loads(raw), response

    def get(self, path):
        connection = HTTPConnection(self.server.local, timeout=3)
        try:
            connection.request("GET", path)
            response = connection.getresponse()
            raw = response.read()
            return response.status, raw
        finally:
            connection.close()

    def test_entry_meta_switches_with_pi_model(self):
        self.server.cfg = self.pi_cfg
        html = b"<html><head></head><body></body></html>"
        page = SimpleNamespace(read_bytes=lambda: html)
        with patch.object(ai, "PAGE", page), \
                patch.dict(os.environ, {"PI_MODEL": pcvr.NPC_MODEL}, clear=False):
            status, raw = self.get("/")
        self.assertEqual(status, 200)
        self.assertIn(b'<meta name="command-ai" content="1">', raw)
        self.assertIn(b'<meta name="npc-ai" content="auto">', raw)
        with patch.object(ai, "PAGE", page), \
                patch.dict(os.environ, {"PI_MODEL": "local-provider/other-model"}, clear=False):
            status, raw = self.get("/")
        self.assertEqual(status, 200)
        self.assertIn(b'<meta name="npc-ai" content="manual">', raw)
        self.assertNotIn(b'content="auto"', raw)

    def test_npc_requires_pi_mode(self):
        payload = make_body()
        cfgs = [
            self.plain_cfg,
            SimpleNamespace(pi=False, chat=True, judge=None, local_only=False),
        ]
        with patch.object(npc_ai, "choose_npc") as choose:
            for cfg in cfgs:
                with self.subTest(cfg=cfg):
                    self.server.cfg = cfg
                    status, result, response = self.json_post("/npc", payload)
                    self.assertEqual(status, 403)
                    self.assertIn("error", result)
                    self.assertEqual(response.getheader("Cache-Control"), "no-store")
            choose.assert_not_called()

    def test_npc_origin_and_media_rejected(self):
        self.server.cfg = self.pi_cfg
        local = "http://" + self.server.local
        cases = [
            {"Content-Type": "application/json"},
            {"Content-Type": "application/json", "Origin": "https://evil.example"},
            {"Content-Type": "application/json", "Origin": local, "Host": "evil.example"},
            {"Content-Type": "text/plain", "Origin": local},
        ]
        with patch.object(npc_ai, "choose_npc") as choose:
            for headers in cases:
                with self.subTest(headers=headers):
                    status, result, response = self.json_post("/npc", make_body(), headers)
                    self.assertEqual(status, 403)
                    self.assertIn("error", result)
                    self.assertEqual(response.getheader("Cache-Control"), "no-store")
            choose.assert_not_called()

    def test_npc_limits_empty_and_bad_json(self):
        self.server.cfg = self.pi_cfg
        headers = {"Content-Type": "application/json", "Origin": "http://" + self.server.local}
        with patch.object(npc_ai, "choose_npc") as choose:
            status, raw, _ = self.post("/npc", b"", headers)
            self.assertEqual(status, 413)
            self.assertIn("error", json.loads(raw))
            status, raw, _ = self.post("/npc", b"x" * (24 * 1024 + 1), headers)
            self.assertEqual(status, 413)
            self.assertIn("error", json.loads(raw))
            status, raw, _ = self.post("/npc", b"{bad", headers)
            self.assertEqual(status, 400)
            self.assertIn("error", json.loads(raw))
            choose.assert_not_called()

    def test_npc_too_many_actors_rejected_without_model_call(self):
        self.server.cfg = self.pi_cfg
        actors = [
            {"id": "A%d" % i, "age": 20, "traits": ["勤劳"],
             "skills": [10, 20, 30, 40], "job": 0, "preferred": 0}
            for i in range(13)
        ]
        payload = make_body(actors=actors)
        with patch.object(npc_ai.shutil, "which", return_value="pi"), \
                patch.object(npc_ai.subprocess, "Popen",
                             side_effect=AssertionError("model must not run for 13 actors")):
            status, result, response = self.json_post("/npc", payload)
        self.assertEqual(status, 400)
        self.assertIn("error", result)
        self.assertEqual(response.getheader("Cache-Control"), "no-store")

    def test_npc_success_calls_choose_npc_with_body_only(self):
        self.server.cfg = self.pi_cfg
        payload = make_body()
        sent = valid_choices()
        local = "http://" + self.server.local
        headers = {"Content-Type": "application/json; charset=utf-8", "Origin": local}
        with patch.object(npc_ai, "choose_npc", return_value=sent) as choose:
            status, result, response = self.json_post("/npc", payload, headers)
        self.assertEqual(status, 200)
        self.assertEqual(result, sent)
        self.assertEqual(response.getheader("Cache-Control"), "no-store")
        choose.assert_called_once()
        self.assertEqual(choose.call_args.args, (payload,))
        self.assertEqual(choose.call_args.kwargs, {})

    def test_npc_errors_hide_upstream_details(self):
        self.server.cfg = self.pi_cfg
        payload = make_body()

        def invalid(*args):
            raise npc_ai.NpcError("请求内容无效。")

        with patch.object(npc_ai, "choose_npc", side_effect=invalid):
            status, result, _ = self.json_post("/npc", payload)
        self.assertEqual(status, 400)
        self.assertIn("error", result)

        def crash(*args):
            raise RuntimeError("SECRET_KEY npc model output")

        with patch.object(npc_ai, "choose_npc", side_effect=crash):
            status, result, response = self.json_post("/npc", payload)
        self.assertEqual(status, 502)
        self.assertIn("error", result)
        self.assertNotIn("SECRET", json.dumps(result))
        self.assertNotIn("SECRET", response.getheader("Content-Type", ""))


if __name__ == "__main__":
    unittest.main()
