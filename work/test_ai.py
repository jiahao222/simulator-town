"""Run with python -m unittest -v test_ai. No third-party requests or credentials."""
import json
import os
import threading
import unittest
from http.client import HTTPConnection
from types import SimpleNamespace
from unittest.mock import patch
import ai
import pcvr

CONFIG=SimpleNamespace(pi=False,chat=False,judge=None)
DATA={"population":80,"researchIntent":"比较护林与扩建","researchMemory":["旧摘要","上轮一","上轮二"]}
SETTINGS={"mode":"chat","base":"https://model.example/v1","model":"test-model",
          "key":"PLAN_SECRET","judge":"jev","judgeKey":"RANK_SECRET","judgeModel":"jev-test"}
PLAN={**ai.FIXED["stores"],"hypothesis":"林地将在三日内恢复",
      "initiative":{"name":"三日休林约","policy":"conserve"}}
FENCE=chr(96)*3
RAW_FENCED=FENCE+"json\n"+json.dumps(PLAN)+"\n"+FENCE
RAW={"choices":[{"message":{"content":RAW_FENCED}}]}

class Plans(unittest.TestCase):
    def test_strategy_validation(self):
        chosen={**PLAN,"stance":"hunt","enemy":"raid"}
        self.assertEqual(ai.check_plan(chosen),chosen)
        self.assertEqual(ai.check_plan({**PLAN,"stance":"cheat","enemy":{"do":"anything"},"power":9001}),PLAN)

    def test_multi_decision(self):
        answers={"pick":{"choice":"stores"},"stance":{"choice":"parley","probabilities":{"parley":0.83,"cheat":1}},
                 "enemy":{"choice":"demand"}}
        for provider in ("subq","jev"):
            settings={**SETTINGS,"mode":"judge","judge":provider,"judgeModel":""}
            test={**DATA,"war":{"relation":42,"integrity":70},"settings":settings}
            with patch.object(ai,"post",return_value={"answers":answers}) as api:
                v=ai.decide(test,CONFIG)
                self.assertEqual(api.call_count,1)
                payload=api.call_args.args[2]
                self.assertEqual(set(payload["questions"]),{"pick","stance","enemy"})
                self.assertNotIn("settings",payload["state"])
                self.assertEqual(v["days"],ai.FIXED["stores"]["days"])
                self.assertEqual((v["stance"],v["enemy"]),("parley","demand"))
                self.assertEqual(v["probabilities"],{"stance":{"parley":.83}})
                if provider=="subq":
                    self.assertFalse(payload["store"])
            with patch.object(ai,"post",return_value={"answers":{**answers,"enemy":{"choice":"void"}}}):
                with self.assertRaises(ValueError):
                    ai.decide(test,CONFIG)
            with patch.object(ai,"post",side_effect=[RAW,{"answers":{}}]):
                v=ai.decide({**test,"settings":{**settings,"mode":"chat"}},CONFIG)
                self.assertIn("warning",v)
                self.assertEqual(v["days"],PLAN["days"])

    def test_structure(self):
        self.assertEqual(ai.parse_plan(RAW_FENCED),PLAN)
        self.assertEqual(len(ai.check_plan({**PLAN,"hypothesis":"粮"*90})["hypothesis"]),80)
        for obj in [True,None,{"name":"任意","policy":"unavailable"},{"name":"1"*17,"policy":"none"}]:
            self.assertNotIn("initiative",ai.check_plan({**PLAN,"initiative":obj}))
        for invalid in [[[99,0,0,0]]*3,[[True,99,0,0]]*3,[],[[-1,1,1,99]]*3]:
            with self.assertRaises(ValueError):
                ai.check_plan({**PLAN,"days":invalid})

    def test_separate_providers(self):
        with patch.object(ai,"post",side_effect=[RAW,{"answers":{"pick":{"choice":"custom"}}}]) as upstream:
            result=ai.decide({**DATA,"settings":SETTINGS},CONFIG)
            self.assertEqual(result["initiative"],PLAN["initiative"])
            chat,judge=upstream.call_args_list
            self.assertEqual(chat.args[:2],("https://model.example/v1/chat/completions","PLAN_SECRET"))
            self.assertEqual(judge.args[:2],("https://api.typesafe.ai/v1/systemone","RANK_SECRET"))
            self.assertEqual(judge.args[2]["model"],"jev-test")
            self.assertEqual(chat.args[2]["response_format"],{"type":"json_object"})
            state=json.loads(chat.args[2]["messages"][1]["content"])
            self.assertEqual(state["researchMemory"],DATA["researchMemory"][-2:])
            for call in (chat,judge):
                s=json.dumps(call.args[2])
                self.assertNotIn("_SECRET",s)
                self.assertNotIn("settings",s)

    def test_judge_only(self):
        with patch.object(ai,"post",return_value={"answers":{"pick":{"choice":"town"}}}) as upstream:
            settings={**SETTINGS,"mode":"judge","judge":"subq"}
            self.assertEqual(ai.decide({**DATA,"settings":settings},CONFIG)["days"],ai.FIXED["town"]["days"])
            self.assertEqual(upstream.call_count,1)
            self.assertEqual(upstream.call_args.args[0],"https://api.subq.ai/v1/systemone")

    def test_server_and_chat(self):
        with self.assertRaises(ai.PlanError):
            ai.decide(DATA,CONFIG)
        cfg=SimpleNamespace(pi=True,judge=None,chat=False)
        with patch.object(ai,"via_pi",return_value=PLAN) as mock:
            self.assertEqual(ai.decide({**DATA,"settings":{"mode":"server"}},cfg)["source"],"Pi")
            self.assertNotIn("settings",mock.call_args.args[0])
        with patch.object(ai,"post",return_value=RAW) as mock,patch.dict(os.environ,{"PLAN_KEY":"unrelated"}):
            settings={"mode":"chat","jsonMode":False,"model":"M","base":"http://127.0.0.1:8080/v1/chat/completions"}
            ai.decide({**DATA,"settings":settings},cfg)
            self.assertEqual(mock.call_args.args[:2],(settings["base"],""))
            self.assertNotIn("response_format",mock.call_args.args[2])

    def test_invalid_urls(self):
        with patch.object(ai,"post") as upstream:
            for base in ["file:///tmp","http://example.org","https://user:pw@example.org","http://localhost@evil.example","https://example.org/?key=test"]:
                with self.assertRaises(ai.PlanError):
                    ai.decide({**DATA,"settings":{**SETTINGS,"base":base}},CONFIG)
            upstream.assert_not_called()
        self.assertIsNone(ai.Direct().redirect_request())

    def test_http(self):
        with ai.ThreadingHTTPServer(("127.0.0.1",0),pcvr.PcvrHandler) as server:
            server.local="127.0.0.1:"+str(server.server_port)
            server.cfg=pcvr.options(["--no-browser"])
            worker=threading.Thread(target=server.serve_forever,daemon=True)
            worker.start()
            def call(data,origin=None):
                connection=HTTPConnection(server.local,timeout=3)
                connection.request("POST","/plan",ai.encode(data),{"Content-Type":"application/json","Origin":origin or "http://"+server.local})
                reply=connection.getresponse()
                out=reply.status,json.loads(reply.read())
                connection.close()
                return out
            try:
                self.assertEqual(call(DATA,"https://external.example")[0],403)
                self.assertEqual(call(DATA)[0],400)
                self.assertEqual(call({**DATA,"x":"x"*26000})[0],413)
                with ai.guard:
                    self.assertEqual(call(DATA)[0],429)
                with patch.object(ai,"post",side_effect=RuntimeError("PLAN_SECRET")):
                    code,res=call({**DATA,"settings":SETTINGS})
                    self.assertEqual(code,502)
                    self.assertNotIn("PLAN_SECRET",res["error"])
                with patch.object(ai,"post",return_value=RAW):
                    code,res=call({**DATA,"settings":{**SETTINGS,"judge":"none"}})
                    self.assertEqual(code,200)
                    self.assertEqual(res["hypothesis"],PLAN["hypothesis"])
            finally:
                server.shutdown()
                worker.join(3)

class PiChatCompatibility(unittest.TestCase):
    def test_pi_command_flags_model_and_stdin(self):
        output=SimpleNamespace(stdout=RAW_FENCED.encode("utf-8"))
        with patch.object(ai.shutil,"which",return_value="pi"), \
                patch.object(ai.subprocess,"run",return_value=output) as run, \
                patch.dict(os.environ,{"PI_MODEL":""}):
            self.assertEqual(ai.via_pi(DATA),PLAN)
            args=run.call_args.args[0]
            for flag in ("--offline","--no-session","--no-tools","--no-extensions",
                         "--no-context-files","--no-skills","--no-prompt-templates"):
                self.assertIn(flag,args)
            self.assertEqual(args[args.index("--thinking")+1],"off")
            self.assertEqual(args[-1],"-p")
            self.assertNotIn("--model",args)
            self.assertEqual(run.call_args.kwargs["input"],
                             ai.PROMPT.encode()+b"\n"+ai.encode(DATA))
            self.assertIs(run.call_args.kwargs["check"],True)
            self.assertEqual(run.call_args.kwargs["timeout"],42)
        with patch.object(ai.shutil,"which",return_value="pi"), \
                patch.object(ai.subprocess,"run",return_value=output) as run, \
                patch.dict(os.environ,{"PI_MODEL":"vendor/model"}):
            ai.via_pi(DATA)
            args=run.call_args.args[0]
            self.assertEqual(args[args.index("--model")+1],"vendor/model")
            self.assertLess(args.index("--model"),args.index("-p"))
        with patch.object(ai.shutil,"which",return_value="pi"), \
                patch.object(ai.subprocess,"run",return_value=output) as run, \
                patch.dict(os.environ,{"PI_MODEL":"   "}):
            ai.via_pi(DATA)
            self.assertNotIn("--model",run.call_args.args[0])

    def test_chat_openai_json_object_variants_and_empty_key(self):
        settings={"base":"http://127.0.0.1:8080/v1","model":"M","key":"","jsonMode":True}
        variants=[
            {"choices":[{"message":{"content":json.dumps(PLAN)}}]},
            {"choices":[{"message":{"content":RAW_FENCED}}]},
            {"choices":[{"message":{"content":PLAN}}]},
            {"choices":[{"message":{"content":[{"type":"text","text":json.dumps(PLAN)}]}}]},
            {"choices":[{"text":json.dumps(PLAN)}]},
        ]
        for raw in variants:
            with patch.object(ai,"post",return_value=raw) as upstream:
                self.assertEqual(ai.via_chat(DATA,settings),PLAN)
                self.assertEqual(upstream.call_args.args[:2],(settings["base"]+"/chat/completions",""))
                self.assertEqual(upstream.call_args.args[2]["response_format"],{"type":"json_object"})

    def test_chat_empty_key_has_no_authorization_header(self):
        captured={}
        class Response:
            def __enter__(self):
                return self
            def __exit__(self,*args):
                return False
            def read(self,limit):
                return ai.encode({"choices":[{"message":{"content":json.dumps(PLAN)}}]})
        class Opener:
            def open(self,req,timeout):
                captured["req"]=req
                captured["timeout"]=timeout
                return Response()
        settings={"base":"http://127.0.0.1:8080/v1","model":"M","key":"","jsonMode":True}
        with patch.object(ai,"build_opener",return_value=Opener()):
            self.assertEqual(ai.via_chat(DATA,settings),PLAN)
        self.assertFalse(captured["req"].has_header("Authorization"))
        self.assertEqual(captured["timeout"],36)

    def test_timeout_problem_mapping(self):
        import socket
        for error in (TimeoutError(), socket.timeout(), ai.URLError(TimeoutError()),
                      ai.URLError(socket.timeout())):
            code,message=ai.problem(error)
            self.assertEqual(code,504)
            self.assertIn("超时",message)
        with patch.object(ai,"post",side_effect=ai.URLError(TimeoutError("timed out"))):
            with self.assertRaises(ai.URLError):
                ai.via_chat(DATA,{"base":"http://127.0.0.1:8080/v1","model":"M","key":"","jsonMode":True})

        with patch.object(ai,"post",side_effect=[ai.URLError(TimeoutError("timed out"))]):
            with self.assertRaises(ai.URLError):
                ai.decide({**DATA,"settings":{**SETTINGS,"judge":"none"}},CONFIG)
        self.assertEqual(ai.problem(ai.URLError(TimeoutError("timed out")))[0],504)


if __name__=="__main__":
    unittest.main()

