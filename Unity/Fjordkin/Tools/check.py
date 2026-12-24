"""Exercise the actual native plugin and packaged script without an editor."""
from pathlib import Path
from ctypes import CDLL, c_void_p, c_char_p, c_int
import json
base=Path(__file__).resolve().parents[1]/'Assets'
lib=CDLL(str(base/'Plugins/x86_64/fjord.dll'))
lib.fk_open.restype=c_void_p
lib.fk_load.argtypes=[c_void_p,c_char_p,c_int]
lib.fk_load.restype=c_char_p
lib.fk_step.argtypes=[c_void_p,c_char_p]
lib.fk_step.restype=c_char_p
lib.fk_close.argtypes=[c_void_p]
lib.fk_close.restype=None
code=(base/'Resources/World.bytes').read_bytes()
def create():
    global world
    world=lib.fk_open()
    answer=lib.fk_load(world,code,len(code))
    assert answer==b'ready',answer.decode()
def step(verb='',id='',path=None,dt=0,**kw):
    msg=json.dumps(dict(verb=verb,id=id,path=path,dt=dt,**kw)).encode()
    data=lib.fk_step(world,msg).decode()
    if not data.startswith('{'):raise RuntimeError(data[:500])
    return json.loads(data)
create()
try:
    f=step()
    assert len(f['people'])==8
    assert step('grab','A1')['held']=='A1'
    assert step('drop','A1',[dict(x=200,y=320)])['feedback']=='done'
    assert step('grab','spring')['held']=='spring'
    assert step('drop','spring',[f['hands']['hearth']])['hands']['climate']['fire']==0
    assert step('rain',path=[f['spring']])['pending']
    assert step('ok')['kind']=='rain'
    assert step('bolt',path=[f['hands']['tree']])['pending']
    assert step('ok')['kind']=='bolt'
    assert step('speed')['speed']==5
    for i in range(360):g=step(dt=.24)
    assert g['day']>1 and g['ai']['used']==0
    print('Day',g['day'],'villagers',len(g['people']),'fire',g['hands']['climate']['fire'],'offline OK')
finally:lib.fk_close(world)
create()
try:
    g=step(model='test-model')
    step('select','A1')
    g=step('idea','person')
    assert g['ai']['used']==1 and g['outbound']['id']==1,(g['message'],g['ai'],step()['message'])
    body=json.loads(g['outbound']['body'])
    assert body['model']=='test-model' and len(body['messages'])==2
    g=step(replyId=1,reply='malformed')
    g=step()
    assert not g['busy'] and not g['pending']
    print('Failure fallback OK')
finally:lib.fk_close(world)



plan=json.loads((base.parent/"Tools/hearth-plan.json").read_text(encoding="utf-8"))["plan"]
create()
try:
    step(model= "fixture")
    r = step("idea","invention")
    assert isinstance(r["outbound"]["id"], int)
    assert isinstance(r["outbound"]["body"], str)
    body = json.loads(r["outbound"]["body"])
    assert body["model"] == "fixture"
    assert "Authorization" not in body.get("headers", {})
    assert "Authorization" not in r["outbound"]
    step(
        replyId=r["outbound"]["id"],
        reply=json.dumps({
            "choices": [{"message": {"content": json.dumps({"plans": [plan]})}}],
            "usage": {"prompt_tokens": 41, "completion_tokens": 23},
        }),
    )
    s = step()
    assert s.get("pending") is True
    assert s.get("steps") == 18
    assert s["ai"]["input"] == 41
    assert s["ai"]["output"] == 23
    step("cancel")
    r2 = step("idea","invention")
    for i in range(2,9):
        assert r2["outbound"]["id"]==i and r2["ai"]["used"]==i
        step(replyId=i,reply="malformed")
        step()
        if i<8:r2=step("idea","invention")
    print("Native 18 atoms and 8 consecutive requests OK, network calls 0")
finally:
    lib.fk_close(world)
# On-device JS exercises the exact two outbound calls, with no credentials.
shore=json.loads((base.parents[2]/"UE5/Fjordkin/Bridge/fixtures/shore.json").read_text(encoding="utf-8"))["plans"][2]
for pick in ("p0","p1","p2"):
    create()
    try:
        step(model="deepseek-flash",decisionModel="subq-snap-preview",seed=763,radius=128,wish="你们要跨海")
        call=step(dt=0.1)["outbound"]
        body=json.loads(call["body"])
        assert body["thinking"]["type"]=="disabled"
        assert "你们要跨海" in body["messages"][1]["content"]
        reply={"choices":[{"message":{"content":json.dumps({"plans":[shore]})}}],"usage":{"prompt_tokens":200,"completion_tokens":100,"prompt_cache_hit_tokens":64}}
        step(replyId=call["id"],reply=json.dumps(reply))
        gate=step()["outbound"]
        assert gate["decision"] and gate["id"]>call["id"]
        packet=json.loads(gate["body"])
        assert packet["model"]=="subq-snap-preview" and packet["state"]["action"]["materials"]
        step(replyId=gate["id"],reply=json.dumps({"answers":{"pick":{"choice":pick}}}))
        f=step()
        assert f["ai"]["used"]==2 and f["ai"]["cached"]==64 and not f["pending"] and not f["busy"]
        for _ in range(240):step(dt=.3)
        r=step("report")
        assert bool(r.get("artifacts"))==(pick=="p0"),r["assessments"]
        if pick=="p0":
            assert r["social"]["voyages"][0]["status"]=="blocked"
        else:
            assert not (r["social"].get("lab") or {}).get("attempts")
        print("QuickJS gate",pick,"APIs mocked",r["ai"]["used"],"artifacts",len(r["artifacts"]))
    finally:
        lib.fk_close(world)

# Exercise compressed transport and field repair through the shipped JS engine.
create()
try:
    step(model="deepseek", auto=True, seed=6, radius=128, wish="你们要跨海")
    call=step(dt=.1)["outbound"]
    body=json.loads(call["body"])
    assert body["max_tokens"]==320 and "材料" in body["messages"][1]["content"]
    sketch={"n":"苇木排","r":"看看浮力","t":["漂浮"],"i":[["木材",1,"份"]],
            "v":[["浮力",2,"千克"]],"s":[2,1,22],"p":[10,12,8,4]}
    def answer(value):
        return json.dumps({"choices":[{"message":{"content":json.dumps(value)}}]})
    step(replyId=call["id"],reply=answer(sketch))
    fix=step()["outbound"]
    patch=json.loads(fix["body"])
    assert patch["max_tokens"]==48 and "木材" not in patch["messages"][1]["content"]
    step(replyId=fix["id"],reply=answer([4]))
    step()
    report=step("report")
    assert report["ai"]["used"]==2 and report["ai"]["auto"]
    assert report["consultations"][0]["result"]=="started"
    assert report["consultations"][0]["corrected"]==["加工秒数"]
    print("QuickJS short plan and number-only repair OK")
finally:
    lib.fk_close(world)

