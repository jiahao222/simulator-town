import assert from 'node:assert/strict';
import { decisionClient } from './decisions.mjs';

const URL = 'https://decisions.example';
const KEY = 'test-fake-key-000';
const env = { FJORD_DECISION_URL: URL, FJORD_DECISION_KEY: KEY };
const plans = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
const req = { topic: 'camp', state: { day: 1 }, candidates: plans };

const reply = obj => new Response(JSON.stringify(obj), { status: 200 });
const body = chunks => new Response(new ReadableStream({
  pull(c) { if(chunks.length)c.enqueue(new TextEncoder().encode(chunks.shift()));else c.close(); },
}));

async function rejects(promise, needle) {
  await assert.rejects(promise, err => {
    if (needle) assert.match(String(err.message), needle);
    return true;
  });
}

// Optional: no URL -> null.
assert.equal(decisionClient({}), null);
assert.equal(decisionClient({ FJORD_DECISION_URL: '' }), null);

// Endpoint normalisation: root, /v1, /v1/decisions -> /v1/decisions on origin.
for (const suffix of ['', '/', '/v1', '/v1/', '/v1/decisions', '/v1/decisions/']) {
  let seen;
  const pick = decisionClient({ ...env, FJORD_DECISION_URL: URL + suffix }, async (u, o) => {
    seen = u; return reply({ answers: { pick: { type: 'choice', choice: 'p1' } } });
  });
  assert.equal(await pick(req), 1);
  assert.equal(seen, URL + '/v1/decisions');
}

// Rejected endpoints.
for (const bad of [
  'ftp://decisions.example', 'https://user:pw@decisions.example', 'https://user@decisions.example',
  URL + '/v1/decisions?x=1', URL + '/v1/decisions#frag', URL + '/v2', URL + '/v1/other',
  'http://decisions.example', 'http://8.8.8.8', 'http://172.32.0.1', 'http://127.0.0.2',
  URL + '/v1/decisions?', URL + '/x', 'http://[::1]bad', 'http://evil.com\\@decisions.example',
]) {
  assert.throws(() => decisionClient({ ...env, FJORD_DECISION_URL: bad }), /invalid decision/, bad);
}

// Allowed local schemes/hosts.
for (const good of ['https://decisions.example', 'http://localhost:8080', 'http://127.0.0.1:9/v1',
  'http://10.0.0.5', 'http://192.168.1.20/v1/decisions', 'http://172.16.0.1', 'http://172.31.255.1']) {
  assert.equal(typeof decisionClient({ ...env, FJORD_DECISION_URL: good }, async () => reply({})), 'function', good);
}

// Request shape: model default/override, store:false, encoded plans, Chinese instructions per topic.
const topics = ['person', 'camp', 'invention', 'custom', 'event', 'faith'];
const instructions = new Set();
for (const topic of topics) {
  for (const model of [undefined, 'my-model']) {
    let seen;
    const pick = decisionClient({ ...env, FJORD_DECISION_MODEL: model }, async (u, o) => {
      seen = { u, o }; return reply({ answers: { pick: { choice: 'p2' } } });
    });
    assert.equal(await pick({ ...req, topic }), 2);
    assert.equal(seen.u, URL + '/v1/decisions');
    assert.equal(seen.o.method, 'POST');
    assert.equal(seen.o.redirect, 'error');
    assert.equal(seen.o.headers.Authorization, 'Bearer ' + KEY);
    assert.equal(seen.o.headers['Content-Type'], 'application/json');
    const sent = JSON.parse(seen.o.body);
    assert.equal(sent.model, model || 'subq-snap-preview');
    assert.equal(sent.store, false);
    assert.deepEqual(sent.state, req.state);
    const q = sent.questions.pick;
    assert.equal(q.type, 'choice');
    assert.deepEqual(q.criteria, { p0: '{"name":"a"}', p1: '{"name":"b"}', p2: '{"name":"c"}' });
    assert.match(q.instructions, /[\u4e00-\u9fff]/);
    instructions.add((q.instructions.match(/^\S+/) || [''])[0].slice(0, 3));
  }
}
assert.equal(instructions.size, 6, 'each topic has distinct instructions');
// Without key, no Authorization header.
{
  let seen;
  const pick = decisionClient({ FJORD_DECISION_URL: URL }, async (u, o) => { seen = o; return reply({ answers: { pick: { choice: 'p0' } } }); });
  await pick({ ...req, candidates: plans.slice(0, 2) });
  assert.equal(seen.headers.Authorization, undefined);
  assert.equal('other' in JSON.parse(seen.body).questions.pick.criteria, false);
}

// Candidate count limits.
for (const bad of [[], [plans[0]], [...plans, { name: 'd' }], 'nope', null]) {
  const pick = decisionClient(env, async () => reply({ answers: { pick: { choice: 'p0' } } }));
  await rejects(pick({ ...req, candidates: bad }), /invalid decision/);
}
await rejects(decisionClient(env, async () => reply({})).call(null, { ...req, topic: 'other' }));

// Streamed bodies across multiple chunks are accepted; exactly 64 KiB is the limit.
const okJson = JSON.stringify({ answers: { pick: { type: 'choice', choice: 'p0' } } });
assert.equal(await decisionClient(env, async () => body([okJson.slice(0, 5), okJson.slice(5)]))(req), 0);
{
  const pad = ' '.repeat(65536 - okJson.length);
  assert.equal(await decisionClient(env, async () => body([okJson + pad]))(req), 0);
  const over = okJson + pad + ' ';
  await rejects(decisionClient(env, async () => body([over.slice(0, 40000), over.slice(40000)]))(req), /invalid decision/);
  let cancelled = false;
  const endless = new ReadableStream({
    pull(c) { c.enqueue(new Uint8Array(16384).fill(32)); },
    cancel() { cancelled = true; },
  });
  await rejects(decisionClient(env, async () => new Response(endless))(req), /invalid decision/);
  assert.equal(cancelled, true, 'oversized stream is cancelled');
}

// Strict answer validation.
const good = { answers: { pick: { type: 'choice', choice: 'p1' } } };
const variants = [
  { answers: { pick: { choice: 'P1' } } }, { answers: { pick: { choice: 'p1 ' } } },
  { answers: { pick: { choice: 'p3' } } }, { answers: { pick: { choice: ['p1'] } } },
  { answers: { pick: { type: 'text', choice: 'p1' } } }, { answers: { pick: { type: null, choice: 'p1' } } },
  { answers: { pick: { type: 'choicex', choice: 'p1' } } }, { answers: { pick: { probabilities: { p1: 1 } } } },
  { answers: { pick: ['p1'] } }, { answers: { pick: 'p1' } }, { answers: {} }, { answers: [] }, {},
  { answers: { pick: { choice: 'p1' } }, error: 'x' }, 'p1', null,
];
for (const v of variants) {
  const pick = decisionClient(env, async () => reply(v));
  await rejects(pick(req), /invalid decision/);
}
// 2 candidates: p2 is out of range, p1 is fine.
assert.equal(await decisionClient(env, async () => reply({ answers: { pick: { choice: 'p1' } } }))({ ...req, candidates: plans.slice(0, 2) }), 1);
await rejects(decisionClient(env, async () => reply({ answers: { pick: { choice: 'p2' } } }))({ ...req, candidates: plans.slice(0, 2) }));

// HTTP failures: non-200 status, malformed JSON, duplicate keys, missing stream.
for (const res of [
  () => new Response('', { status: 500 }),
  () => new Response(JSON.stringify(good), { status: 201 }),
  () => new Response(null, { status: 200 }),
  () => new Response('not json', { status: 200 }),
  () => new Response('{"answers":{"pick":{"choice":"p0","choice":"p1"}}}', { status: 200 }),
  () => new Response(JSON.stringify(good) + ' trailing', { status: 200 }),
]) {
  await rejects(decisionClient(env, async () => res())(req));
}
// Redirects are never followed; a fetch-level failure must not leak key or body.
{
  let opts;
  await rejects(decisionClient(env, async (u, o) => { opts = o; return new Response(null, { status: 302, headers: { location: 'https://evil.example' } }); })(req));
  assert.equal(opts.redirect, 'error');
}
for (const leaked of [new Error('boom ' + KEY), new Error('proxy said ' + '{"name":"a"}')]) {
  const pick = decisionClient(env, async () => { throw leaked; });
  await assert.rejects(pick(req), err => {
    assert.doesNotMatch(err.message, new RegExp(KEY));
    assert.doesNotMatch(err.message, /boom|proxy said|name/);
    return true;
  });
}

// External signal is forwarded and abort propagates.
{
  const ac = new AbortController();
  let seen;
  const pick = decisionClient(env, async (u, o) => { seen = o; ac.abort(); return reply(good); });
  await pick(req, ac.signal);
  assert.equal(seen.signal, ac.signal);
}

// No key or candidate content leaks in validation errors.
try {
  await decisionClient(env, async () => reply({ answers: { pick: { choice: 'p1\n' + KEY } } }))(req);
  assert.fail('should reject');
} catch (err) {
  assert.equal(err.message, 'invalid decision');
}
console.log('decisions: all tests passed');

