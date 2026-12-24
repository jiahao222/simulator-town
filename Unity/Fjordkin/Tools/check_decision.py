"""Offline tests of the packaged dual settings and SubQ-only device path."""
from contextlib import contextmanager
from ctypes import CDLL, c_char_p, c_int, c_void_p
import json
from pathlib import Path

assets = Path(__file__).resolve().parents[1] / "Assets"
lib = CDLL(str(assets / "Plugins/x86_64/fjord.dll"))
lib.fk_open.restype = c_void_p
lib.fk_load.argtypes = [c_void_p, c_char_p, c_int]
lib.fk_load.restype = c_char_p
lib.fk_step.argtypes = [c_void_p, c_char_p]
lib.fk_step.restype = c_char_p
lib.fk_close.argtypes = [c_void_p]
lib.fk_close.restype = None
code = (assets / "Resources/World.bytes").read_bytes()
model = "subq-snap-preview"
off = "0" * 32


@contextmanager
def world():
    handle = lib.fk_open()
    assert handle
    try:
        answer = lib.fk_load(handle, code, len(code))
        assert answer == b"ready", answer

        def step(verb="", id="", **fields):
            message = json.dumps(dict(verb=verb, id=id, **fields)).encode()
            return json.loads(lib.fk_step(handle, message))

        yield step
    finally:
        lib.fk_close(handle)


def next_decision(step):
    for _ in range(500):
        frame = step(dt=.3)
        req = frame.get("outbound")
        if req:
            assert req["decision"] and req["id"] > 0, req.keys()
            packet = json.loads(req["body"])
            assert packet["model"] == model
            assert packet["questions"]["pick"]["type"] == "choice"
            assert "p0" in packet["questions"]["pick"]["criteria"]
            assert "messages" not in packet
            return req["id"]
    raise AssertionError(("no automatic decision", frame["day"], frame["ai"]))


with world() as step:
    ai = step()["ai"]
    assert ai["mode"] == ai["decisionMode"] == "medium"
    assert not ai["enabled"] and not ai["decisionEnabled"]

with world() as step:
    levels = "00010000" * 4
    ai = step(model="deepseek-chat", decisionModel=model, seed=763, radius=128,
              aiPolicy="custom:170", decisionPolicy="events:" + levels)["ai"]
    assert ai["enabled"] and ai["deepseek"] and ai["decisionEnabled"]
    assert ai["mode"] == ai["decisionMode"] == "custom"
    assert ai["mask"] == 170 and ai["levels"] == "00003333" * 4
    assert ai["decisionMask"] == 85 and ai["decisionLevels"] == levels
    ai = step("decision-settings", "events:" + off + "1")["ai"]
    assert ai["decisionLevels"] == levels
    ai = step("ai-settings", "events:" + off)["ai"]
    assert ai["mask"] == 0 and ai["decisionLevels"] == levels
    ai = step("decision-settings", "low")["ai"]
    assert ai["decisionMode"] == "low" and ai["levels"] == off
    assert ai["used"] == 0

for auto in (False, True):
    with world() as step:
        first = step(decisionModel=model, decisionPolicy="events:" + off if auto else "high",
                     seed=763, radius=128, auto=auto)
        assert not first.get("outbound")
        for _ in range(300):
            assert not step(dt=.3).get("outbound")
        assert step("report")["ai"]["used"] == 0

with world() as step:
    ai = step(decisionModel=model, decisionPolicy="high", auto=True, seed=763, radius=128)["ai"]
    assert ai["decisionEnabled"] and not ai["enabled"] and not ai["deepseek"]
    assert ai["decisionMode"] == "high"
    assert not step("idea", "invention").get("outbound")
    first = next_decision(step)
    reply = {"answers": {"pick": {"type": "choice", "choice": "p0"}},
             "usage": {"input_tokens": 17, "output_tokens": 1}}
    step(replyId=first, reply=json.dumps(reply))
    frame = step()
    assert not frame["busy"] and not frame["pending"]
    assert frame["ai"]["decisionInput"] == 17
    second = next_decision(step)
    assert second > first
    step(replyId=second, reply="malformed")
    frame = step()
    assert not frame["busy"] and not frame["pending"]
    assert frame["ai"]["generated"] == 0
    assert frame["ai"]["used"] == frame["ai"]["judged"] == 2
    assert frame["ai"]["decisionInput"] == 17
    step("decision-settings", "events:" + off)
    for _ in range(100):
        assert not step(dt=.3).get("outbound")
    assert step("report")["ai"]["judged"] == 2

print("QuickJS dual settings and decision-only scheduling OK")
