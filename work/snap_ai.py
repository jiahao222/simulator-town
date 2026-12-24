"""Closed choice adapter for the optional local SubQ Decisions gateway."""
import json
import math
import random
from urllib import request
from urllib.parse import urlsplit

MODEL = "subq-snap-preview"
class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def endpoint(value):
    value = value.strip().rstrip("/")
    if "://" not in value:
        value = "http://" + value
    p = urlsplit(value)
    if (p.scheme not in ("https", "http") or not p.hostname or p.username is not None
            or p.password is not None or p.query or p.fragment or p.port == 0
            or p.path not in ("", "/v1", "/v1/decisions") or any(c.isspace() for c in value)):
        raise ValueError("请填写判断服务根地址或 /v1/decisions 地址。")
    return f"{p.scheme}://{p.netloc}/v1/decisions"


def _pairs(pairs):
    result = {}
    for k, v in pairs:
        if k in result:
            raise ValueError("duplicate field")
        result[k] = v
    return result


def post(url, key, packet):
    # Only the desktop launcher provides the URL. No redirect, system proxy,
    # model-generated destination or browser-provided credentials.
    data = json.dumps(packet, ensure_ascii=False, separators=(",", ":")).encode("utf8")
    req = request.Request(url, data, {"Content-Type": "application/json", "Authorization": "Bearer " + key})
    with request.build_opener(request.ProxyHandler({}), NoRedirect()).open(req, timeout=6) as res:
        raw = res.read(65537)
        if res.status != 200 or len(raw) > 65536:
            raise ValueError("invalid decision")
    return json.loads(raw, object_pairs_hook=_pairs)


def choose(answer, criteria, varied=False, draw=None):
    if not isinstance(answer, dict) or answer.get("type", "choice") != "choice":
        raise ValueError("invalid decision type")
    selected = answer.get("choice")
    if not isinstance(selected, str) or selected not in criteria:
        raise ValueError("unknown choice")
    # Variation only for nonessential individual wishes. Never flatten
    # a decisive answer, turn omitted options into candidates, or use
    # confidence as a probability of a natural disaster.
    if not varied:
        return selected
    probs = answer.get("probabilities")
    if (not isinstance(probs, dict) or set(probs) != set(criteria)
            or any(type(v) not in (int, float) or not 0 <= v <= 1 for v in probs.values())
            or not math.isclose(sum(probs.values()), 1, abs_tol=.002)):
        return selected
    peak = max(probs.values())
    if probs[selected] < peak - .001 or peak >= .90:
        return selected
    alternatives = [(k, probs[k]) for k in criteria if probs[k] >= peak / 4]
    if len(alternatives) < 2:
        return selected
    roll = (random.random() if draw is None else draw()) * sum(w for _, w in alternatives)
    for k, w in alternatives:
        roll -= w
        if roll < 0:
            return k
    return selected


