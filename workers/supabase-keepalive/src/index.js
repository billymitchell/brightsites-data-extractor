// Cloudflare Worker: runs a tiny database query on a schedule so the Supabase Free plan
// project never looks inactive and is not paused. It calls public.keepalive(), which
// returns the database clock and reads no table, using only the publishable key.

const ATTEMPTS = 3;
const TIMEOUT_MS = 15000;

export async function pingSupabase(env, fetchImpl = fetch, wait = ms => new Promise(r => setTimeout(r, ms))) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/]+$/.test(base)) throw new Error('SUPABASE_URL must be the https project origin.');
  if (!env.SUPABASE_PUBLISHABLE_KEY) throw new Error('SUPABASE_PUBLISHABLE_KEY secret is not set.');

  let lastError;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetchImpl(`${base}/rest/v1/rpc/keepalive`, {
        method: 'POST',
        headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await res.text();
      if (res.ok) return { ok: true, attempt, databaseTime: JSON.parse(text) };
      lastError = new Error(`Supabase keep-alive returned HTTP ${res.status}: ${text.slice(0, 200)}`);
      // A missing function or bad key will not fix itself on retry.
      if (res.status === 401 || res.status === 403 || res.status === 404) break;
    } catch (err) {
      lastError = err;
    }
    if (attempt < ATTEMPTS) await wait(attempt * 5000);
  }
  throw lastError;
}

export default {
  async scheduled(controller, env, ctx) {
    const result = await pingSupabase(env);
    console.log(`Supabase keep-alive ok (attempt ${result.attempt}), database time ${result.databaseTime}`);
  },
  // No public trigger: the Worker only runs on its cron schedule.
  async fetch() {
    return new Response('Not found', { status: 404 });
  },
};
