"""Offline tests for free-form plans and the closed, secondary comparison."""
import json
import os
import unittest
from unittest.mock import patch
import snap_ai
import stories

STATE={"land":"芦苇浅滩","season":"旱季","population":8,"supplies":{"food":6}}
class StoryTests(unittest.TestCase):
    def data(self,topic="camp"):
        return {"topic":topic,"state":STATE}

    def test_independent_prompts(self):
        prompts=set()
        for key in stories.TOPICS:
            data=self.data(key)
            payload=stories.proposal_request(data)
            system,user=payload["messages"]
            self.assertEqual(json.loads(user["content"]),STATE)
            self.assertNotIn("芦苇浅滩",system["content"])
            self.assertEqual(system,stories.proposal_request({"topic":key,"state":{**STATE,"day":150}})["messages"][0])
            prompts.add(system["content"])
            self.assertLessEqual(payload["max_tokens"],720)
        self.assertEqual(len(prompts),6)
        with self.assertRaises(ValueError):
            stories.proposal_request({**self.data(),"options":["fixed"]})
        with self.assertRaises(ValueError):
            stories.proposal_request({"topic":"camp","state":{**STATE,"apiKey":"should not pass"}})

    def test_special_return(self):
        event={"name":"泥滩陷蹄","why":"湿滩令行路艰难","days":3,
               "effects":[{"op":"slow","target":"travel","level":1}]}
        for topic, raw, op in [("custom",{"name":"还愿","why":"感谢神恩","on":{"bless":[["actor","神恩","camp",1]]}},"bind"),("event",event,"event"),("faith",{"name":"围火敬林","why":"盼林木复苏","vow":"wood"},"vow")]:
            reply={"choices":[{"message":{"content":json.dumps({"plans":[raw]})}}],
                   "usage":{"prompt_tokens":140,"completion_tokens":79,"prompt_cache_hit_tokens":100}}
            with patch.dict(os.environ,{"PLAN_BASE":"https://example.invalid/v1","PLAN_KEY":"offline-only"}),patch.object(stories,"_post",return_value=reply):
                obj,usage=stories.generator()(stories.proposal_request(self.data(topic)))
                self.assertEqual(obj["plans"][0]["steps"][0][0],op)
                self.assertEqual(usage,[140,79,100])

    def test_decision_gets_exactly_generated_alternatives(self):
        choices=["嵌皮木壶","两人分采","短途取泉"]
        def send(doc):
            self.assertEqual(doc["questions"]["pick"]["criteria"],{"p0":choices[0],"p1":choices[1],"p2":choices[2]})
            self.assertFalse(doc["store"])
            return {"answers":{"pick":{"choice":"p1","type":"choice"}},"usage":{"input_tokens":245}}
        self.assertEqual(stories.rank({**self.data(),"candidates":choices},send),({"index":1},245))
        for malformed in [[],["单项"],["重复","重复"],choices+["第四项"]]:
            with self.assertRaises(ValueError):
                stories.rank({**self.data(),"candidates":malformed},lambda _:self.fail("should not send"))
        for bad in [None,{"choice":"p3"},{"choice":"p0","type":"code"},{"choice":1}]:
            with self.assertRaises(ValueError):
                stories.rank({**self.data(),"candidates":choices},lambda _:{"answers":{"pick":bad}})

    def test_variation_only_on_plausible_personal_alternatives(self):
        opts={"p0":"甲","p1":"乙","p2":"丙"}
        a={"choice":"p0","probabilities":{"p0":.51,"p1":.48,"p2":.01}}
        self.assertEqual(snap_ai.choose(a,opts,False,lambda:.99),"p0")
        self.assertEqual(snap_ai.choose(a,opts,True,lambda:.99),"p1")
        self.assertEqual(snap_ai.choose(a,opts,True,lambda:.1),"p0")
        for bad in [{"p0":.93,"p1":.04,"p2":.03},{"p0":True,"p1":0,"p2":0},
                    {"p0":.4,"p1":.4,"unoffered":.2},{"p0":.45,"p1":.5,"p2":.05}]:
            self.assertEqual(snap_ai.choose({"choice":"p0","probabilities":bad},opts,True,lambda:.99),"p0")
        with self.assertRaises(ValueError):
            snap_ai._pairs([("choice","p0"),("choice","p1")])

    def test_gateway(self):
        for path in ("","/v1","/v1/decisions"):
            self.assertEqual(snap_ai.endpoint("judge.local:8123"+path),"http://judge.local:8123/v1/decisions")
        for bad in ["", "https://name:pass@local", "localhost/v2","localhost/v1?a=1","localhost:0","ftp://host"]:
            with self.assertRaises(ValueError):snap_ai.endpoint(bad)
        self.assertIsNone(snap_ai.NoRedirect().redirect_request(None,None,None,None,None,None))
