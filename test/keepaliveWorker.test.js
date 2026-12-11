const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../workers/supabase-keepalive/src/index.js');
const env = { SUPABASE_URL: 'https://example.supabase.co/', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' };
const reply = (status, body) => ({ ok: status < 300, status, text: async () => body });
const noWait = async () => {};

test('keep-alive calls the RPC with only the publishable key', async () => {
  const { pingSupabase } = await load();
  const calls = [];
  const result = await pingSupabase(env, async (url, opts) => { calls.push({ url, opts }); return reply(200, '"2026-12-11T00:00:00+00:00"'); }, noWait);
  assert.equal(result.ok, true);
  assert.equal(result.databaseTime, '2026-12-11T00:00:00+00:00');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://example.supabase.co/rest/v1/rpc/keepalive');
  assert.equal(calls[0].opts.method, 'POST');
  assert.deepEqual(Object.keys(calls[0].opts.headers).sort(), ['Content-Type', 'apikey']);
});

test('keep-alive retries server errors and network failures, then reports the last failure', async () => {
  const { pingSupabase } = await load();
  let n = 0;
  const result = await pingSupabase(env, async () => { n++; if (n === 1) throw new Error('network'); if (n === 2) return reply(503, 'busy'); return reply(200, '"t"'); }, noWait);
  assert.equal(result.attempt, 3);

  n = 0;
  await assert.rejects(pingSupabase(env, async () => { n++; return reply(500, 'down'); }, noWait), /HTTP 500/);
  assert.equal(n, 3);
});

test('keep-alive does not retry a missing function or a rejected key', async () => {
  const { pingSupabase } = await load();
  let n = 0;
  await assert.rejects(pingSupabase(env, async () => { n++; return reply(404, 'PGRST202'); }, noWait), /HTTP 404/);
  assert.equal(n, 1);
  await assert.rejects(pingSupabase({ SUPABASE_URL: env.SUPABASE_URL }, async () => reply(200, '1'), noWait), /SUPABASE_PUBLISHABLE_KEY/);
  await assert.rejects(pingSupabase({ ...env, SUPABASE_URL: 'http://insecure' }, async () => reply(200, '1'), noWait), /https/);
});

test('the worker exposes no public trigger', async () => {
  const worker = (await load()).default;
  assert.equal((await worker.fetch()).status, 404);
  assert.equal(typeof worker.scheduled, 'function');
});
