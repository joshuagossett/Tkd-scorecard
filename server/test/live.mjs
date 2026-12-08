// Runs the real service on this computer (wrangler dev) and talks to it the way phones do.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 8797;
const BASE = `http://127.0.0.1:${PORT}`;
const APP = 'http://localhost:4173';
const store = mkdtempSync(join(tmpdir(), 'tkd-live-'));

const server = spawn(
  'npx',
  ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', store, '--var', `ALLOWED_ORIGINS:${APP}`, '--var', 'KEEP_MS:6000'],
  { env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true },
);
let log = '';
server.stdout.on('data', (d) => (log += d));
server.stderr.on('data', (d) => (log += d));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ready() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error(`service did not start:\n${log}`);
}

const call = (path, { method = 'POST', body, headers = {} } = {}) =>
  fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });

function phone(code, token) {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/rooms/${code}/ws`);
  const inbox = [];
  const waiting = [];
  ws.onmessage = (e) => {
    const msg = e.data === 'pong' ? { type: 'pong' } : JSON.parse(e.data);
    const next = waiting.shift();
    if (next) next(msg);
    else inbox.push(msg);
  };
  ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token }));
  return {
    ws,
    next: () =>
      inbox.length
        ? Promise.resolve(inbox.shift())
        : new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('no message')), 5000);
            waiting.push((m) => (clearTimeout(timer), resolve(m)));
          }),
    send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
  };
}

const event = (a) => ({
  id: 'ev1',
  event: 'trad-forms',
  label: 'Ring 4',
  earnsPoints: true,
  pointsOverride: null,
  entrants: [{ id: 'e1', name: 'Ava Smith', school: 'North' }],
  performances: a ? { e1: { scores: { A: a } } } : {},
  runoffs: {},
  bracket: null,
  matches: {},
});
const room = (mode, code) => ({ code, mode, tournament: { name: 'Test', date: '2026-12-12', location: '', cls: 'A' }, events: [event()] });

try {
  await ready();

  // Scorekeeper-only ring
  let res = await call('/rooms', { body: room('official', 'K7Q2') });
  assert.equal(res.status, 201);
  const host = await res.json();
  assert.equal(host.code, 'K7Q2');
  assert.match(host.pin, /^\d{6}$/);
  res = await call('/rooms/k7q2/join', { body: {} });
  const parent = await res.json();
  assert.equal(parent.role, 'viewer');
  assert.equal(parent.snapshot.events[0].data.entrants[0].name, 'Ava S.');

  const keeper = phone('K7Q2', host.token);
  const watcher = phone('K7Q2', parent.token);
  assert.equal((await keeper.next()).type, 'snapshot');
  const seen = await watcher.next();
  assert.equal(seen.events[0].data.entrants[0].name, 'Ava S.', 'full last names never come back');
  assert.equal(seen.pin, undefined);

  keeper.send({ type: 'put', eventId: 'ev1', baseRev: 1, data: event(8) });
  assert.deepEqual(await keeper.next(), { type: 'ack', eventId: 'ev1', rev: 2, claim: 'me' });
  const live = await watcher.next();
  assert.equal(live.data.performances.e1.scores.A, 8);
  watcher.send({ type: 'put', eventId: 'ev1', baseRev: 2, data: event(1) });
  assert.equal((await watcher.next()).reason, 'read-only');
  watcher.send('ping');
  assert.equal((await watcher.next()).type, 'pong');
  console.log('ok  scorekeeper scores, parent sees it live and cannot change it');

  // What is on the mat, with its clock
  keeper.send({ type: 'now', now: { eventId: 'ev1', entrantId: 'e1', clock: { leftMs: 120000, running: true } } });
  const mat = await watcher.next();
  assert.equal(mat.type, 'now');
  assert.equal(mat.now.entrantId, 'e1');
  await sleep(1200);
  const late = await (await call('/rooms/k7q2/join', { body: {} })).json();
  assert.ok(late.snapshot.now.clock.leftMs < 119000 && late.snapshot.now.clock.leftMs > 100000, 'a late joiner gets the time left now');
  watcher.send({ type: 'now', now: null });
  watcher.send('ping');
  assert.equal((await watcher.next()).type, 'pong', 'a parent cannot change what is on the mat');
  console.log('ok  watchers see who is up and how long is left');

  // Taking over needs the scorekeeper's OK
  const second2 = await (await call('/rooms/k7q2/join', { body: { pin: host.pin } })).json();
  const backup = phone('K7Q2', second2.token);
  assert.equal((await backup.next()).type, 'snapshot');
  backup.send({ type: 'claim', eventId: null });
  const asked = await backup.next();
  assert.deepEqual(asked, { type: 'asked', eventId: null, waitMs: 10000 });
  const question = await keeper.next();
  assert.equal(question.type, 'ask');
  backup.send({ type: 'claim', eventId: null, force: true });
  assert.equal((await backup.next()).reason, 'claimed', 'no taking over before the ten seconds are up');
  keeper.send({ type: 'answer', from: question.from, ok: true });
  assert.deepEqual(await backup.next(), { type: 'answered', eventId: null, ok: true });
  assert.equal((await backup.next()).claim, 'me');
  assert.equal((await keeper.next()).claim, 'other');
  assert.equal((await watcher.next()).type, 'event');
  assert.deepEqual(await watcher.next(), { type: 'now', now: null }, 'the old match comes off the mat');
  backup.ws.close();
  await sleep(500);
  keeper.send({ type: 'claim', eventId: null });
  assert.equal((await keeper.next()).waitMs, 0, 'no waiting for a phone that is gone');
  keeper.send({ type: 'claim', eventId: null, force: true });
  assert.equal((await keeper.next()).claim, 'me');
  assert.equal((await watcher.next()).type, 'event');
  console.log('ok  taking over asks first, and does not get stuck on a phone that is gone');

  // A parents ring wanting a code already in use gets another
  res = await call('/rooms', { body: room('parents', 'K7Q2') });
  const second = await res.json();
  assert.equal(res.status, 201);
  assert.notEqual(second.code, 'K7Q2');
  console.log('ok  a taken ring code gets a new one');

  // Closing
  res = await call('/rooms/K7Q2', { method: 'DELETE', headers: { authorization: `Bearer ${parent.token}` } });
  assert.equal(res.status, 403);
  res = await call('/rooms/K7Q2', { method: 'DELETE', headers: { authorization: `Bearer ${host.token}` } });
  assert.equal(res.status, 204);
  assert.equal((await watcher.next()).type, 'ended');
  assert.equal((await call('/rooms/K7Q2/join', { body: {} })).status, 404);
  console.log('ok  only the sharer can stop sharing, and everyone is told');

  // Refusals
  assert.equal((await call('/rooms', { body: { mode: 'parents' } })).status, 400);
  assert.equal((await call('/rooms', { body: room('parents'), headers: { origin: 'https://elsewhere.example' } })).status, 403);
  assert.equal((await call('/rooms', { method: 'OPTIONS', headers: { origin: APP } })).headers.get('access-control-allow-origin'), APP);
  console.log('ok  bad requests and other web sites are refused');

  // The two online versions are served by the service itself, so their own address is allowed
  assert.equal((await call('/rooms', { body: room('parents'), headers: { origin: BASE } })).status, 201);
  for (const [path, name] of [['parents', 'TKD Scorecard Parents'], ['live', 'TKD Scorecard Live']]) {
    const manifest = await (await fetch(`${BASE}/${path}/manifest.webmanifest`)).json();
    assert.equal(manifest.name, name);
    assert.equal(manifest.start_url, `/${path}/`);
    assert.match(await (await fetch(`${BASE}/${path}/`)).text(), new RegExp(`<title>${name}</title>`));
  }
  assert.equal(await (await fetch(BASE)).text(), 'TKD Scorecard live rings are running.');
  console.log('ok  serves the Parents and Live versions');

  // Expiry
  const old = await (await call('/rooms', { body: room('parents', 'AB23') })).json();
  const stale = phone(old.code, old.token);
  await stale.next();
  await sleep(7500);
  assert.equal((await stale.next()).type, 'ended');
  assert.equal((await call(`/rooms/${old.code}/join`, { body: {} })).status, 404);
  console.log('ok  an untouched ring is deleted');

  // Guessing is slowed down
  let status = 0;
  for (let i = 0; i < 70 && status !== 429; i++) status = (await call('/rooms/ZZZZ/join', { body: {} })).status;
  assert.equal(status, 429);
  console.log('ok  repeated wrong codes are blocked');
  console.log('ALL LIVE CHECKS PASSED');
} catch (e) {
  console.error(e);
  console.error(log.slice(-3000));
  process.exitCode = 1;
} finally {
  process.kill(-server.pid);
  rmSync(store, { recursive: true, force: true });
  setTimeout(() => process.exit(), 300);
}
