"""Run with python -B -m unittest -v test_society_ai. No network or credentials."""
import json
import unittest
from types import SimpleNamespace
from unittest.mock import patch
import ai

CONFIG=SimpleNamespace(pi=False,chat=False,judge=None)
SETTINGS={"mode":"chat","base":"https://model.example/v1","model":"test-model",
          "key":"PLAN_SECRET","judge":"none","judgeKey":"","judgeModel":""}
PLAN={**ai.FIXED["stores"],"hypothesis":"林地将在三日内恢复",
      "initiative":{"name":"三日休林约","policy":"conserve"}}
RIVALS=[
    {"id":0,"x":-.92,"y":.26,"level":2,"population":31,"food":42,"wood":19,
     "power":7,"action":"派出斥候试探渡口","raids":1,"raidReady":True},
    {"id":2,"x":.552,"y":.359,"level":1,"population":24,"food":25,"wood":31,
     "power":5,"action":"在营地搭建祭棚","raids":0,"raidReady":False},
]
SOCIETY={"era":"农耕村社","level":2,"trust":60,"housing":28,"player":1,
         "god":"赫恩","totem":"鹿角","trait":"木产+20%",
         "rivals":RIVALS,
         "meeting":{"id":7,"topic":"本族如何分配余粮","until":12,
                    "choices":[{"choice":0,"name":"设公共粮窖","effect":"降耗"},
                               {"choice":1,"name":"分户建屋","effect":"增床"}],
                    "votes":[1,0,1]}}
DATA={"population":36,"researchIntent":"比较护林与扩建","researchMemory":[],"society":SOCIETY}

def chat_raw(obj):
    return {"choices":[{"message":{"content":json.dumps(obj,ensure_ascii=False)}}]}

class SocietyVote(unittest.TestCase):
    def test_public_state_keeps_identity_rivals_meeting_and_filters_secrets(self):
        state=ai.public_state({**DATA,"settings":SETTINGS,"api_key":"hidden",
                               "nested":{"token":"hidden","meeting":{"id":7,"choice":1}}})
        self.assertEqual(state["society"],SOCIETY)
        self.assertEqual(state["society"]["player"],1)
        self.assertEqual(len(state["society"]["rivals"]),2)
        self.assertEqual(state["nested"]["meeting"],{"id":7,"choice":1})
        self.assertNotIn("settings",state)
        self.assertNotIn("api_key",state)
        self.assertNotIn("token",state["nested"])

    def test_check_plan_vote_strict_whitelist(self):
        for choice in (0,1):
            self.assertEqual(ai.check_plan({**PLAN,"vote":{"id":1000000,"choice":choice}}),
                             {**PLAN,"vote":{"id":1000000,"choice":choice}})
        for bad in [True,None,1,"vote",{},{"id":1},{"choice":1},
                    {"id":True,"choice":1},{"id":1,"choice":True},
                    {"id":False,"choice":0},{"id":1,"choice":False},
                    {"id":0,"choice":1},{"id":1000001,"choice":1},
                    {"id":-1,"choice":1},{"id":1.0,"choice":1},
                    {"id":1,"choice":2},{"id":1,"choice":-1},
                    {"id":1,"choice":1.0},{"id":1,"choice":"1"},
                    {"id":1,"choice":1,"op":"hut"},
                    {"id":1,"choice":1,"extra":"x"}]:
            out=ai.check_plan({**PLAN,"vote":bad})
            self.assertNotIn("vote",out)
            self.assertEqual(out,PLAN)

    def test_society_check_plan_removes_enemy_and_gates_stance(self):
        chosen={**PLAN,"stance":"hunt","enemy":"raid","vote":{"id":7,"choice":1}}
        self.assertEqual(ai.check_plan(chosen,DATA),
                         {**PLAN,"stance":"hunt","vote":{"id":7,"choice":1}})
        early={"era":"采集营地","level":0,"trust":60,"housing":18,"player":0,
               "rivals":RIVALS,"issue":{"id":9,"until":4}}
        self.assertEqual(ai.check_plan({**chosen,"vote":{"id":9,"choice":1}},{"society":early}),
                         {**PLAN,"vote":{"id":9,"choice":1}})
        # 议题不存在时不接受任何 vote
        bare={"era":"定居氏族","level":1,"trust":60,"housing":18,"player":2,"rivals":RIVALS}
        self.assertEqual(ai.check_plan(chosen,{"society":bare}),PLAN)

    def test_chat_and_decide_only_allow_current_clan_vote(self):
        plan={**PLAN,"enemy":"raid","vote":{"id":7,"choice":1}}
        with patch.object(ai,"post",return_value=chat_raw(plan)) as upload:
            result=ai.decide({**DATA,"settings":SETTINGS},CONFIG)
        self.assertEqual(result["vote"],{"id":7,"choice":1})
        self.assertEqual(result["days"],PLAN["days"])
        self.assertNotIn("enemy",result)
        payload=upload.call_args.args[2]
        self.assertEqual(payload["messages"][0]["content"],ai.SOCIETY_PROMPT)
        state=json.loads(payload["messages"][1]["content"])
        self.assertEqual(state["society"]["player"],1)
        self.assertEqual(state["society"]["rivals"],RIVALS)

        wrong={**PLAN,"vote":{"id":8,"choice":1}}
        with patch.object(ai,"post",return_value=chat_raw(wrong)):
            result=ai.decide({**DATA,"settings":SETTINGS},CONFIG)
        self.assertNotIn("vote",result)

        issue_only={"era":"定居氏族","level":1,"trust":60,"housing":18,"player":0,
                    "rivals":RIVALS,"issue":{"id":11,"until":5}}
        with patch.object(ai,"post",return_value=chat_raw({**PLAN,"vote":{"id":11,"choice":0}})):
            result=ai.decide({**DATA,"society":issue_only,"settings":SETTINGS},CONFIG)
        self.assertEqual(result["vote"],{"id":11,"choice":0})

    def test_pi_and_judge_paths_no_enemy_question_or_decision(self):
        plan={**PLAN,"stance":"guard","enemy":"road","vote":{"id":7,"choice":0}}
        cfg=SimpleNamespace(pi=True,chat=False,judge=None)
        with patch.object(ai,"via_pi",return_value=plan):
            result=ai.decide({**DATA,"settings":{"mode":"server"}},cfg)
        self.assertEqual(result["vote"],{"id":7,"choice":0})
        self.assertEqual(result["stance"],"guard")
        self.assertNotIn("enemy",result)

        with patch.object(ai.subprocess,"run") as run, \
                patch.object(ai.shutil,"which",return_value="pi"):
            output=SimpleNamespace(stdout=json.dumps(plan).encode())
            run.return_value=output
            ai.via_pi(DATA)
            sent=run.call_args.kwargs["input"]
            self.assertTrue(sent.startswith(ai.SOCIETY_PROMPT.encode()))
            self.assertNotIn("enemy",json.loads(sent.rsplit(b"\n",1)[1]))

        settings={**SETTINGS,"mode":"chat","judge":"jev","judgeKey":"RANK_SECRET"}
        state={**DATA,"settings":settings,"war":{"relation":20,"integrity":90}}
        answers={"answers":{"pick":{"choice":"custom"},"stance":{"choice":"guard"}}}
        with patch.object(ai,"post",side_effect=[chat_raw(plan),answers]) as upload:
            result=ai.decide(state,CONFIG)
        self.assertEqual(result["vote"],{"id":7,"choice":0})
        self.assertEqual(result["stance"],"guard")
        self.assertNotIn("enemy",result)
        payload=upload.call_args.args[2]
        self.assertIn("society",payload["state"])
        self.assertEqual(payload["state"]["society"]["meeting"]["id"],7)
        self.assertEqual(set(payload["questions"]),{"pick","stance"})
        self.assertNotIn("烬旗部",json.dumps(payload,ensure_ascii=False))
        self.assertNotIn("enemy",payload["questions"])
        self.assertEqual(set(payload["questions"]["stance"]["criteria"]),{"guard","hunt","parley"})

        # 村社之前 judge 不询问本族战令，也不出敌方问题
        early={"era":"定居氏族","level":1,"trust":60,"housing":18,"player":0,"rivals":RIVALS}
        with patch.object(ai,"post",side_effect=[chat_raw({**PLAN,"stance":"guard","enemy":"raid"}),
                                                  {"answers":{"pick":{"choice":"stores"}}}]) as upload:
            result=ai.decide({**DATA,"society":early,"war":{"integrity":80},"settings":settings},CONFIG)
        judge_payload=upload.call_args_list[1].args[2]
        self.assertEqual(set(judge_payload["questions"]),{"pick"})
        self.assertNotIn("stance",result)
        self.assertNotIn("enemy",result)

    def test_society_prompt_text_has_no_obsolete_names(self):
        prompt=ai.SOCIETY_PROMPT
        for old in ("烬旗部","双方","三家","三族共治","enemy",
                    "溪谷氏","青松氏","燧石氏","澜母","鹿君","烬父","观星王朝"):
            self.assertNotIn(old,prompt)
        for needed in ("社会","专长","敌神","rivals","vote","村社","stances"):
            if needed=="stances":
                self.assertIn("stance",prompt)
            else:
                self.assertIn(needed,prompt)
        self.assertIn("不要返回 stance",prompt)
        self.assertIn("不要输出任何敌方决策字段",prompt)

    def test_legacy_era_name_still_parses_war_gate(self):
        old={"era":"观星王朝","level":None,"trust":60,"housing":18,"player":0,"rivals":RIVALS}
        new={**old,"era":"北境王国"}
        self.assertEqual(ai._society_level({"society":old}),5)
        self.assertEqual(ai._society_level({"society":new}),5)
        self.assertTrue(ai._can_command_war({"society":old}))
        self.assertTrue(ai._can_command_war({"society":new}))

    def test_legacy_no_society_still_uses_enemy_path(self):
        old={"population":80,"researchIntent":"旧模式","researchMemory":[]}
        plan={**PLAN,"stance":"hunt","enemy":"raid","vote":{"id":7,"choice":1}}
        with patch.object(ai,"post",return_value=chat_raw(plan)) as upload:
            result=ai.decide({**old,"settings":{**SETTINGS,"judge":"none"}},CONFIG)
        self.assertEqual(result["stance"],"hunt")
        self.assertEqual(result["enemy"],"raid")
        self.assertNotIn("vote",result)
        self.assertEqual(upload.call_args.args[2]["messages"][0]["content"],ai.PROMPT)
        answers={"answers":{"pick":{"choice":"town"},"stance":{"choice":"parley"},
                            "enemy":{"choice":"demand"}}}
        with patch.object(ai,"post",return_value=answers) as upload:
            result=ai.decide({**old,"war":{"integrity":90},
                              "settings":{"mode":"judge","judge":"subq","judgeKey":"K",
                                          "base":"","model":"","key":"","judgeModel":""}},CONFIG)
        self.assertEqual(set(upload.call_args.args[2]["questions"]),{"pick","stance","enemy"})
        self.assertEqual((result["stance"],result["enemy"]),("parley","demand"))

if __name__=="__main__":
    unittest.main()
