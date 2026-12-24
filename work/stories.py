"""Narrative proposals for a local simulation. Decisions sees only feasible proposals."""
import ipaddress
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, ProxyHandler
from ai import Direct
from npc_ai import _decode_response

MODEL = "deepseek-ai/DeepSeek-V4.1-Flash-1214"
TOPICS = {
    "person": "扮演这位族人，不是全知管理者。结合其习性、偏好、手艺、本人上次经历与同伴动向提出真心想做的事。",
    "camp": "从当前营地的矛盾出发，想出不同家户可能主张的应对。让主张有取舍，避免和出发的人做同一件事。",
    "invention": "你是原始工匠。可用make制作携具或用join制作劳动工具，为眼前需要尝试不同材料、轮廓、接缝或新用法。考虑失败经验。缺水且有泉时做完容器要去取水。不要列科技树。",
    "faith": "作为刚围火成族的族人，从民心、变故、曾被退回的礼物和余粮出发，各自想出有当地缘由的仪式。只为下一次献礼立愿，神明自己决定是否接纳。returned为none说明从未发生过退还。",
    "custom": "你是刚开始摸索共同生活的族人。只根据已经发生的事情，自拟有地方特色的约定和关系词，不编历史。可从借还、授艺、储备、祈愿或其他矛盾出发，不预设文明路线。",
    "event": "作为环境模拟者，从当前已有征兆推演不同的后果。可虚构生态变化、兽群迁徙、疾病、生活意外。不涉及真实医学。不允许生造雨雪。缺水不能引起下雨，禁止改变天气。自然状态无缘由时返回空列表。"
}
FORMAT = """只输出JSON {"plans":[{"name":"行动短名","why":"一句族人自己的理由","steps":[...]}]}。根据实况自由构思1至3个真正不同的可行方案，最看好者在前，不必凑数，无合适方案可为空。
name为2至12个汉字，why为2至38个汉字和中文标点，不得有数字、字母或代码。steps按顺序1至4步，每一步都是数组。所有数量是整数。不要替引擎结算。不得捏造过去经历和物资数量。"""
TASKS = """可组合的动作如下，每次都要真实花时间。
["learn",技能编号] 可跟正在干活的同伴学手艺，编号0采集、1拾枝、2手作。需有同伴比自己高至少六级，最多学一次。
["collect","berries或wood或herbs",1至3] 采集并送回相应份数，不超过现场库存。仅用于单独备粮备柴采药。make自带采料和搬运，不能另写collect来准备制器原料。缺水时有水源务必包含fetch。
["make",用途,图纸对象] 用途必须是"water"、"berries"、"wood"或"herbs"之一，绝不可填器具名。 用现场原料制一件新携具。["fetch"] 有可携带的防漏容器和泉水才可取水，可在make之后执行。
图纸对象字段严格为 name、material、profile、handle、seal、tags。name为2至12个汉字。profile=[底宽,腹宽,口宽,高]四个整数，宽3至12、高5至16。tags为2至6个不同的功能词，每个1至6个汉字。material从materials选一个。handle只填"loop"、"strap"或"none"，seal只填"resin"、"stitch"或"open"，不附注释。
有提手或腹宽至多6才便携。运水必须不漏，reed和bark只能用resin，hide可用stitch或resin，wood可用open。枯枝需口宽至少7。原料 wood独木耗3枝、bark桦皮耗2枝、reed耗2苇、hide耗1皮，树脂或皮制提梁加1枝。"""
JOIN = """也可用["join","自拟器名",部件列表]组装采集工具。2至6件，每件[形状,材料,杆上位置]，均为数组。首件一定是["shaft","wood",0]，其余位置1至5互不相同。形状tooth采果、blade掘药、loop拢柴、wrap缠握。材料wood枝木、reed芦苇、hide鹿皮，木不能wrap，皮不能做齿，每件耗一份。搭配collect可以立刻试用。"""
CUSTOM = """优先实现need中的想法。只输出JSON，plans有一到两个不同方案，名字2至12个汉字，理由2至38个汉字和中文标点。没有合理需求时可以为空。
格式 {"plans":[{"name":"自拟约名","why":"因何立约","on":{"learn":[["actor","师恩","camp",1]],"berries":[["actor","敬师","camp",1,"actor","师恩","camp",2]]}}]}。示例只展示格式。
on的键是确实能发生的事件。每个事件对应多个动作组成的数组，依次执行。全案最多五个动作。
事件词典及可用的主体和对象
borrow借、return还、interrupt中止、make制成  可用 actor本人 peer制作者 item器具 camp营地
learn学成 可用 actor本人 peer师傅 camp
water送水、berries采莓、wood拾枝、herbs采药  可用 actor site地点 camp，可选item本次使用的器具、peer上次教自己的师傅。无器具或师傅时相关动作跳过
bless获赐福  可用actor和camp，赐福地点时用site和camp
offer神受礼、refund神退礼、dawn每日清晨  只能用camp
点火kindle、丰收bloom、顺风gale、庇护ward只能使用camp。储藏store与领回withdraw能使用actor与camp。以上六个事件只许累计或抵销自拟关系，不直接修改技能、民心或物资。
actor/peer/item/camp/site永远不是事件。
动作 [主体,关系词,对象,1] 累计记号。自拟2至8个汉字的关系词，初值零。相同主体、关系词、对象才是同一条记号。末项改为-1能抵销已有记号。可平铺追加四项条件，表示另一条记号已达到门槛，例如 ["actor","报恩","camp",1,"actor","受恩","camp",1]。一律用整数，门槛只用1或2。
物资只许 ["camp","粮食","store",1] 入库或 ["store","粮食","camp",1,"camp","缺粮","camp",1] 开仓。可换成清水与缺水或木材。奖励民心用 ["camp","民心","camp",1,"actor","自拟关系名","camp",2]，必须有门槛且不能在borrow、interrupt、dawn奖励。不要编造任何事件名。"""
SPECIAL = {
 "custom": CUSTOM,
 "event": """你只能报告环境后果，禁止安排村民、发布命令、添加任何额外字段。只输出JSON {"plans":[{"name":"变故名称","why":"成因与现象","days":3,"effects":[{"op":"slow","target":"work","level":1}]}]}。
生成1至3个不同后果，name为2至10汉字，why用2至38汉字及中文标点。days限整数2至5。每场有1至3项不重复效果，level每项整数1至3，总和至多5。op与target配对为 slow配work或travel(劳作或移动变慢)，loss配spring或berries或wood(减少泉位或野莓或倒木)，demand配food或water(增加粮或储水消耗)。用现有地貌、季节与资源解释意外，不要杜撰冰雪或降雨等未报告的天气。实在无依据可返回空plans。""",
 "faith": '只输出JSON {"plans":[{"name":"仪式短名","why":"族人的心愿","vow":"grain"}]}。1至3个不同主张。name为2至12汉字，why用2至38汉字及中文标点。从allowedVows中选vow，grain谷穗、wood长明木或craft陶轮。'
}
RANK = {
 "person": "选择最符合这位族人的性格、过往和眼前意愿的一种做法，不代替他追求集体最优。",
 "camp": "结合余粮、其他劳动者和代价，选择最符合本营地生活处境的主张。",
 "invention": "选择现有技能、材料能负担且最符合用途的办法，避免重犯过往失误。",
 "faith": "哪份献礼最能表达族人此时的心愿和经历？",
 "custom": "这些约定中，哪一个最像当地人从亲身经历学到的教训？应能实际履行且不囤光救命粮。",
 "event": "哪一种后果最符合当前已有征兆？不要把愿望当成天气变化的原因。"
}


def _snapshot(data):
    if not isinstance(data,dict) or not isinstance(data.get("topic"),str) or data["topic"] not in TOPICS:
        raise ValueError("topic")
    state = data.get("state")
    if not isinstance(state,dict) or not {"land","season","population","supplies"} <= state.keys():
        raise ValueError("context")
    if set(state) - {"land","season","population","supplies","stage","materials","weather","need","customs",
      "work","items","desires","social","research","actor","memory","signs","tools","allowedVows","faith","requested","day","pressure","camp"}:
        raise ValueError("state fields")
    text = json.dumps(state, ensure_ascii=False, separators=(",",":"), allow_nan=False)
    if len(text)>1800:
        raise ValueError("state too long")
    return data["topic"], text


REACTIONS = """图纸可选填reactions数组，每行一条指令。源为湿度、热度、水汽或前序产物，禁用固有属性。["transfer",源,派生名,上限]可换为percent按百分比、excess只转超出保留量部分。["spend",源,上限]耗用。["guard",源,下限,上限]仅约束紧随的一条转移、耗用或convert，含边界。整数1到100，边界和保留量可为0。可用["convert",[["湿度",2]],[["紧度",1]]]定量转化，总产出不超过消耗。["mark","紧度",5,"紧实"]在达标后生成状态标签。"""

def rules_for(topic):
    rules = TOPICS[topic]+"\n"+(SPECIAL[topic] if topic in SPECIAL else FORMAT+"\n"+TASKS+"\n"+JOIN)
    if topic in ("person","camp"):
        rules += '\n也可用["store","food或wood或water",正整数]把一到三份现有口粮、木材或储水搬到储藏处，或["withdraw",同一物资键,份数]取回。每个计划至多一次搬运指令。customs.reserve为储量，没有记录时为零。储粮后需留半日口粮。'
    if topic in ("person","camp","invention"):
        rules += """
当上下文含 items 时可独立提出新配方和用途，不受上面 make 用途限制。每行是 [物品id,标签,可用数量,单位,属性列表,可选的用法名列表]，属性为 [属性名,数值,单位]。优先从实物标签、数量、属性和技能推导新的制品。新制品既是物品，也可成为下一次加工的原料。以下三种方案各自独占 steps 中的唯一步骤。
["derive",{"name":"新物名","tags":["自拟标签"],"values":[["属性名",正数,"单位"]],"inputs":[["现有材料标签",正整数,"单位"]],"skill":[技能序号,最低等级,工时秒],"profile":[底宽,腹宽,口宽,高],"uses":[]}]
原料可在第4位附加 [属性名,下限,单位]。技能序号0采集、1拾枝、2手作、3祭仪。尺寸为厘米整数。工时0.5至18秒。uses可有多条可复用的用途 [自拟用法名,来源标签,相容的接收处标签,每趟量,单位,技能序号,低于此存量时自主补给]，末项为0表示手动。每趟量不能超过values声明的同单位容量。可连接水源和储水、枝材和柴堆、野莓和口粮、药草和草药架。不要把储备当原料。没有转运能力时填空数组。
["apply","制品id","已有用法名"] 调用一个现有制品的能力。["remake","制品id"] 按其旧配方再造一件。不要指定人物、直接写库存或编造现有物品。""" + REACTIONS
    if topic in ("person","camp"):
        rules += """
有social时可提出独占steps的一步，允许自由组合。mood依次喜怒惧悲希望平静。["compose",[["observe","天气"],["try","自拟假设"],["check",2,12],["if","通过",[["remember","self","发现"]],[["call","问候近邻"]]]]]。["inspect","现有材料标签","属性名"]查验实物，["inspect","实物","待测"]优先检查本人还不了解的性质。每条指令均为数组，check参数为技能序号和难度5到24。合作用["cooperate",技能编号,1到8秒]，需要对方同意。研习满后参与者可用["seek","问题"]请示神明或["insight","猜想"]提出灵感。也可用say、ask、signal、vote、promise附简短中文词句。call可复用问候、合作、互授、口传、复习或known中的组合。social.notes每条为知识编号、名称、结果、本人愿意分享的范围、剩余记忆日。用["select","最近"]或指定知识编号、材料标签，再接["review"]温习、["scope","亲属"]调整自有知识传授范围（自留、亲属、同族、公开），或["relay","other"]传给愿意听的同伴、child子女、visitor在场邻族访客。["request","other","最近"]向同伴请教，也可向visitor请教。可先用["if",["can","relay","other","木材"],[["select","木材"],["relay","other"]],[]]判断能否传授，可换标签、技能号、接收者。只有person可指定自己的知识编号或使用scope。交谈不会自动传知识。禁止设定结果或写入属性。
在compose中使用["propose","议题"]提议。social.dialogues各行为对方、议题、状态。待我回应可accept或decline原题、counter新题，待对方回应可withdraw，轮到我可passTurn或endTurn，均同格式。条件可写["topic","轮到我","议题"]。\n还可独立提出["concept",{"自拟词":["avg","平静","希望"],"另一词":["mean","自拟词"]}]定义只读量，支持avg、min、max、product、inv、mean、low、share，可引用愤怒、恐惧、疲劳、好奇、储粮、储水、信念。也可用["stock","物资标签","份",3]或["grade","物资标签","属性名","单位",10]将数量或实测值换算成占参考值的百分比。之后if的条件可以是["lt","自拟词",30]或gte。也可给["prefer",{"groups":{"explore":0.6,"labor":0.4}}]短期倾向，分类键care subsistence labor exchange bond play culture ritual order tension safety explore。"""
    if topic in ("person","camp","invention"):
        rules += """
research.wish只是族人听到的方向，不能当作已掌握的知识。以能接触到的经验experience、技能上限skills和原料缺口gap决定下一次小试验。未知用途先尝试，属性按本人观察提出，不能夸大能力。仅试作品的uses必须为[]，禁止用字符串代替用法数组。理由控制在十六字。"""
    return rules


RESEARCH = """你是营地里一位会犯错的早期工匠。research.wish是听到的方向，可能含有你没见过的词。你只了解此地的材料和经历。结合近期试作、实测属性、experience中仍有人记得的经验和上次受挫原因，自己想一个现在能做的小试验，验证愿景中的一个未知点。眼前危机也可能让你转去解决生计。不能凭空掌握工艺，不保证实现愿景。
若research.gap有值，顺序为材料标签、需要数量、单位、可用数量。优先从items中找性质相似的替代材料、试做更小的样品或先研究加工办法，不要再提交同一份缺料的配方。route为灵光一闪时可尝试不同原理，reply是对上次求谕的回答，不能当成技术事实。
只输出一个JSON对象 {"plans":[{"name":"行动名","why":"一句短理由","steps":[["derive",{"name":"新物名","tags":["特征词"],"values":[["属性名",数值,"单位"]],"inputs":[["材料标签",数量,"单位"]],"skill":[2,最低技能,工时],"profile":[底宽,腹宽,口宽,高],"uses":[]}]]}]}。最多一项提议，没有依据可返回空列表。用纯汉字命名，名字二至八字，理由十六字以内。数组中数值均填数字。
items每项为编号、材料标签数组、现有数量、单位、实测属性。只用现有材料标签，不能用编号代替标签，不能超过存量。数量为正整数。新物值根据材料保守估计。未知性质要先实测。禁止高估载重。技能编号零到三分别为采集、拾枝、手作、祭仪，research.skills是目前各技能上限。工时一至十八秒，尺寸一至一百八十厘米整数。用途uses留空数组。
也可以把steps整段换成一个可组合的观察行动，如 [["compose",[["inspect","材料标签","属性名"],["try","自拟假设"],["check",2,12],["if","通过",[["remember","self","记录现象"]],[["remember","self","尚无把握"]]]]]]。不要在模型文本中宣告检定结果。""" + REACTIONS
def proposal_request(data):
    topic, text = _snapshot(data)
    if set(data)!={"state","topic"}:
        raise ValueError("unexpected fields")
    rules = RESEARCH if topic=="camp" and (data["state"].get("research") or {}).get("wish") else rules_for(topic)
    return {"messages":[{"role":"system","content":rules},{"role":"user","content":text}],
            "temperature":.9, "max_tokens":320 if topic=="faith" else 720,
            "thinking":{"type":"disabled"}, "enable_thinking":False,"stream":False}


def _post(url, key, body, agent):
    headers={"Content-Type":"application/json","User-Agent":agent}
    if key:
        headers["Authorization"]="Bearer "+key
    req=Request(url,json.dumps(body,ensure_ascii=False,separators=(",",":")).encode(),headers)
    with build_opener(ProxyHandler({}), Direct()).open(req,timeout=22) as r:
        raw=r.read(192*1024+1)
        if len(raw)>192*1024: raise ValueError("oversize")
        return json.loads(raw)


def generator():
    # Optional use of the existing model channel, read-only. No Pi process.
    # PLAN_* takes precedence for a separately configured compatible endpoint.
    agent = "TideVillage/1.0"
    model = MODEL
    if os.getenv("PLAN_BASE"):
        url = os.environ["PLAN_BASE"]
        model = os.getenv("PLAN_MODEL") or MODEL
        key = os.getenv("PLAN_KEY","")
    else:
        raise ValueError("Set PLAN_BASE to enable model requests")
    url=url.rstrip("/")
    p=urlsplit(url)
    if p.scheme not in ("http","https") or not p.hostname or p.username or p.query or p.fragment or p.port==0:
        raise ValueError("endpoint")
    if p.scheme=="http" and p.hostname!="localhost" and not ipaddress.ip_address(p.hostname).is_private:
        raise ValueError("public http")
    if not url.endswith("/chat/completions"):url+="/chat/completions"
    def generate(payload):
        raw=_post(url,key,{"model":model,**payload},agent)
        content=raw["choices"][0]["message"]["content"]
        if not isinstance(content,str) or not content or key and key in content:raise ValueError("output")
        obj=_decode_response(content)
        if not isinstance(obj,dict) or set(obj)!={"plans"} or not isinstance(obj["plans"],list) or len(obj["plans"])>3:
            raise ValueError("invalid plans")
        topic=next(k for k,v in TOPICS.items() if payload["messages"][0]["content"].startswith(v))
        if topic in SPECIAL:
            plans=[]
            for p in obj["plans"]:
                if not isinstance(p,dict):continue
                if topic=="event" and set(p)=={"name","why","days","effects"}:
                    step=["event",{k:p[k] for k in ("name","days","effects")}]
                elif topic=="custom" and set(p)=={"name","why","on"}:
                    events=p["on"]
                    if not isinstance(events,dict) or not 1<=len(events)<=8:
                        continue
                    if not all(isinstance(rows,list) and 1<=len(rows)<=8 and all(
                            isinstance(row,list) and len(row) in (4,8,12) for row in rows)
                            for rows in events.values()):
                        continue
                    clauses=[[event,*row] for event,rows in events.items() for row in rows]
                    if len(clauses)>8:
                        continue
                    step=["bind",p["name"],clauses]
                elif topic=="faith" and set(p)=={"name","why","vow"}:
                    step=["vow",p["vow"]]
                else:
                    continue
                plans.append({"name":p["name"],"why":p["why"],"steps":[step]})
            obj={"plans":plans}
        u=raw.get("usage") or {}
        cached=u.get("prompt_cache_hit_tokens",(u.get("prompt_tokens_details") or {}).get("cached_tokens"))
        nums=[n if type(n) is int and 0<=n<=1000000 else -1 for n in (u.get("prompt_tokens"),u.get("completion_tokens"),cached)]
        return obj, nums
    return generate


def rank(data,send):
    from snap_ai import MODEL as SNAP, choose
    topic, state = _snapshot(data)
    candidates=data.get("candidates")
    if (set(data)!={"topic","state","candidates"} or not isinstance(candidates,list)
          or not 2<=len(candidates)<=3 or any(not isinstance(c,str) or not 1<=len(c)<=450 for c in candidates)
          or len(set(candidates))!=len(candidates)):
        raise ValueError("alternatives")
    criteria={f"p{i}":v for i,v in enumerate(candidates)}
    packet={"model":SNAP,"store":False, "state":json.loads(state),
       "questions":{"pick":{"type":"choice","instructions":RANK[topic],"criteria":criteria}}}
    response=send(packet)
    answers=response.get("answers")
    if not isinstance(answers,dict) or set(answers)!={"pick"}:raise ValueError("invalid response")
    varied=topic=="person" and not data["state"].get("pressure")
    choice=choose(answers["pick"],criteria,varied)
    n=(response.get("usage") or {}).get("input_tokens")
    return {"index":int(choice[1:])}, n if type(n) is int and 0<=n<1000000 else -1

