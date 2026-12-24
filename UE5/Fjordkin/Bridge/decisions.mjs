// Optional closed-choice SubQ Decisions adapter (protocol: snap_ai.py).
// Every failure throws the same generic error; key, request body and model
// output are never logged or included in errors.

import {instruction} from './feasibility.mjs'
const MAX_BODY = 64 * 1024;
const TOPICS = {
  feasibility:instruction,
  person: '以该人物自身的处境与本性为准，选出最贴切的打算：',
  camp: '从营地整体存续出发，选出最有利于营地的安排：',
  invention: '评估这项发明的可行性与价值，选出最值得推进的方案：',
  custom: '根据已有往来，选择最可能被族人遵守的习俗。',
  event: '依据可见征兆，选择最符合当地条件的后果。',
  faith: '考虑信仰、余粮和民心，选出最合时宜的祭品。',
};
const RULES = '只从现有候选中选择，不添加内容。';

const bad = () => { throw new Error('invalid decision'); };
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// https, or http only to loopback / RFC1918 private IPv4 literals.
function privateHost(host) {
  if (host === 'localhost' || host === '[::1]') return true;
  const m = /^(10|127|172|192)\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m || m.slice(2).some(n => Number(n) > 255)) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return host === '127.0.0.1' || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function endpoint(raw) {
  let u;
  try { u = new URL(raw.trim()); } catch { bad(); }
  const { protocol, hostname, username, password, search, hash, pathname, port } = u;
  if (/[\s?#\\]/.test(raw) || username || password || search || hash || port === '0') bad();
  if (protocol !== 'https:' && !(protocol === 'http:' && privateHost(hostname))) bad();
  if (!/^(\/|\/v1\/?|\/v1\/decisions\/?)?$/.test(pathname)) bad();
  return u.origin + '/v1/decisions';
}

// JSON text -> value, rejecting duplicate member names in any object depth
// (JSON.parse would silently keep the last).
function parseStrict(text) {
  const re = /"(?:\\[\s\S]|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g;
  const stack = []; // { names: Set|null, key: boolean }
  let prev = '', m;
  while ((m = re.exec(text))) {
    const t = m[0], str = t[0] === '"', top = stack[stack.length - 1];
    if (top && top.names) {
      if (prev === '{' || prev === ',') {
        if (!str || top.names.has(JSON.parse(t))) bad();
        top.names.add(JSON.parse(t));
      }
    }
    if (t === '{') stack.push({ names: new Set(), key: true });
    else if (t === '[') stack.push({ names: null, key: false });
    else if (t === '}' || t === ']') stack.pop();
    prev = t;
  }
  return JSON.parse(text);
}

export function decisionClient(env = process.env, send = fetch) {
  if (!env.FJORD_DECISION_URL) return null;
  const url = endpoint(env.FJORD_DECISION_URL);
  const model = env.FJORD_DECISION_MODEL || 'subq-snap-preview';
  const headers = { 'Content-Type': 'application/json' };
  if (env.FJORD_DECISION_KEY) headers.Authorization = 'Bearer ' + env.FJORD_DECISION_KEY;

  return async function pick(req, signal, record) {
    try {
      const { topic, state, candidates } = isObj(req) ? req : bad();
      if (typeof topic !== 'string' || !has(TOPICS, topic)) bad();
      if (!Array.isArray(candidates) || candidates.length < 2 || candidates.length > 3) bad();
      const keys = candidates.map((_, i) => 'p' + i);
      const criteria = {};
      for (let i = 0; i < candidates.length; i++) {
        const s = JSON.stringify(candidates[i]);
        if (typeof s !== 'string' || s.length > 1600) bad();
        criteria[keys[i]] = s;
      }
      const body = JSON.stringify({
        model, store: false, state,
        questions: { pick: { type: 'choice', instructions: TOPICS[topic] + RULES, criteria } },
      });
      const res = await send(url, { method: 'POST', headers, body, redirect: 'error', signal, credentials: 'omit' });
      if (!res || res.status !== 200 || !res.body || typeof res.body.getReader !== 'function') bad();
      const reader = res.body.getReader();
      const chunks = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!(value instanceof Uint8Array)) bad();
        size += value.byteLength;
        if (size > MAX_BODY) { await reader.cancel().catch(() => {}); bad(); }
        chunks.push(Buffer.from(value));
      }
      const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
      const data = parseStrict(text);
      const answer = isObj(data) && !data.error && has(data, 'answers') && isObj(data.answers) ? data.answers.pick : null;
      if (!isObj(answer) || (has(answer, 'type') && answer.type !== 'choice') || !has(answer, 'choice')) bad();
      const key = answer.choice;
      const idx = typeof key === 'string' ? keys.indexOf(key) : -1;
      if (idx < 0) bad();
      if(record){
        const p=keys.map(k=>answer.probabilities?.[k])
        const probs=p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&Math.abs(p.reduce((a,x)=>a+x,0)-1)<.002?p:undefined
        const n=x=>Number.isSafeInteger(x)&&x>=0?x:undefined
        record({probabilities:probs,input:n(data.usage?.input_tokens),output:n(data.usage?.output_tokens)})
      }
      return idx;
    } catch { bad(); }
  };
}

