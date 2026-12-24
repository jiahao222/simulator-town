"""Exercise packaged QuickJS policy and outbound requests without network access."""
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


def check(frame, mode, mask, enabled):
    ai = frame["ai"]
    assert (ai.get("mode"), ai.get("mask"), ai["enabled"]) == (mode, mask, enabled), ai
    assert not frame.get("outbound")


with world() as step:
    check(step(), "medium", 255, False)
    check(step("ai-settings", "high"), "high", 255, False)
    check(step("idea", "invention"), "high", 255, False)

with world() as step:
    model = "deepseek-chat"
    check(step(model=model, aiPolicy="low", radius=128, auto=True), "low", 7, True)
    check(step("ai-settings", "custom:256"), "low", 7, True)
    check(step("ai-settings", "custom:0"), "custom", 0, True)
    check(step("import", reply=json.dumps({"oracle": "你们要跨海"})), "custom", 0, True)
    for _ in range(120):
        check(step(dt=.3), "custom", 0, True)
    request = step("idea", "invention")["outbound"]
    assert json.loads(request["body"])["model"] == model
    assert request["id"] == 1
    step(replyId=request["id"], reply="malformed")
    check(step("ai-settings", "custom:255"), "custom", 255, True)
    assert step("report")["ai"]["generated"] == 1

with world() as step:
    check(step(model=model, aiPolicy="low", radius=128, auto=True, wish="你们要跨海"), "low", 7, True)
    for _ in range(120):
        pending = step(dt=.3).get("outbound")
        if pending:
            break
    assert pending and not pending.get("decision")
    switched = step("ai-settings", "custom:0")
    check(switched, "custom", 0, True)
    assert not switched["busy"]
    step(replyId=pending["id"], reply="malformed")
    assert step("report")["consultations"][0]["result"] == "expired"

print("QuickJS model policy OK")
