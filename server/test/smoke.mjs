// A short check of the published service: both ways of sharing, a live score, and cleaning up after itself.
//   SERVICE_URL=https://tkd-scorecard-sync.example.workers.dev node server/test/smoke.mjs
import assert from 'node:assert/strict';

const BASE = (process.env.SERVICE_URL ?? '').replace(/\/+$/, '');
assert.ok(BASE, 'Set SERVICE_URL to the address of the service');

const call = (path, { method = 'POST', body, headers = {} } = {}) =>
  fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', origin: BASE, ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });

function phone(code, token) {
  const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/rooms/${code}/ws`);
  const inbox = [];
  const waiting = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    const next = waiting.shift();
    if (next) next(msg);
    else inbox.push(msg);
  };
  ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token }));
  return {
    next: () =>
      inbox.length
        ? Promise.resolve(inbox.shift())
        : new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('no message from the service')), 10_000);
            waiting.push((m) => (clearTimeout(timer), resolve(m)));
          }),
    send: (m) => ws.send(JSON.stringify(m)),
    close: () => ws.close(),
  };
}

const event = (score) => ({
  id: 'smoke',
  event: 'trad-forms',
  label: 'Service check',
  earnsPoints: false,
  pointsOverride: null,
  entrants: [{ id: 'e1', name: 'Test Person', school: '' }],
  performances: score ? { e1: { scores: { A: score } } } : {},
  runoffs: {},
  bracket: null,
  matches: {},
});

for (const mode of ['parents', 'official']) {
  const res = await call('/rooms', { body: { mode, tournament: { name: 'Service check', date: '2026-01-01', location: '', cls: 'C' }, events: [event()] } });
  assert.equal(res.status, 201, `share (${mode})`);
  const host = await res.json();
  try {
    const joined = await (await call(`/rooms/${host.code}/join`, { body: {} })).json();
    assert.equal(joined.role, mode === 'official' ? 'viewer' : 'scorer', `join (${mode})`);
    const a = phone(host.code, host.token);
    const b = phone(host.code, joined.token);
    assert.equal((await a.next()).type, 'snapshot');
    assert.equal((await b.next()).type, 'snapshot');
    a.send({ type: 'put', eventId: 'smoke', baseRev: 1, data: event(8) });
    assert.equal((await a.next()).type, 'ack');
    assert.equal((await b.next()).data.performances.e1.scores.A, 8, 'the other phone sees the score');
    a.close();
    b.close();
    console.log(`ok  ${mode}: shared, joined, and a score arrived live`);
  } finally {
    assert.equal((await call(`/rooms/${host.code}`, { method: 'DELETE', headers: { authorization: `Bearer ${host.token}` } })).status, 204);
  }
}
console.log('SERVICE CHECK PASSED');
process.exit(0);
