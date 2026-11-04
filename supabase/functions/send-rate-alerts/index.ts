import { createClient } from 'npm:@supabase/supabase-js@2';
import { importPKCS8, SignJWT } from 'npm:jose@6';
import { serverKey } from '../_shared/serverKey.ts';
import { alertMessage, type Frequency, type Point } from './message.ts';

type Alert = { token: string; source: string; home: string; frequency: Frequency; last_rate: string | null };
type Delivery = { status: number; reason?: string };
// Hashing first keeps the secret comparison constant-time.
const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).join();
const chunks = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

async function history(source: string, home: string): Promise<Point[]> {
  const from = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
  const response = await fetch(`https://api.frankfurter.dev/v2/rates?from=${from}&base=${source}&quotes=${home}`, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Frankfurter ${response.status}`);
  const rows: unknown = await response.json();
  if (!Array.isArray(rows)) throw new Error('Unexpected Frankfurter response');
  return rows.filter(r => r?.base === source && r?.quote === home && typeof r.date === 'string' && typeof r.rate === 'number' && Number.isFinite(r.rate) && r.rate > 0)
    .map(r => ({ date: r.date, rate: r.rate }));
}

// Called hourly by Supabase Cron with the RATE_ALERTS_SECRET bearer; see README.
Deno.serve(async request => {
  try {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    const secret = Deno.env.get('RATE_ALERTS_SECRET');
    if (!secret) return Response.json({ error: 'not_configured' }, { status: 503 });
    if (await digest(request.headers.get('Authorization') ?? '') !== await digest(`Bearer ${secret}`)) return new Response('Unauthorized', { status: 401 });
    const url = Deno.env.get('SUPABASE_URL');
    const adminKey = serverKey();
    const keyID = Deno.env.get('APNS_KEY_ID');
    const teamID = Deno.env.get('APPLE_TEAM_ID');
    const key = Deno.env.get('APNS_PRIVATE_KEY');
    const topic = Deno.env.get('APNS_TOPIC');
    // Checked before claiming, so a misconfigured project never marks alerts as sent.
    if (!url || !adminKey || !keyID || !teamID || !key || !topic) return Response.json({ error: 'not_configured' }, { status: 503 });
    const jwt = await new SignJWT({}).setProtectedHeader({ alg: 'ES256', kid: keyID }).setIssuer(teamID).setIssuedAt()
      .sign(await importPKCS8(key.replaceAll('\\n', '\n'), 'ES256'));
    const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await admin.rpc('claim_rate_alerts');
    if (error) throw error;
    const alerts = (data ?? []) as Alert[];

    async function push(host: string, alert: Alert, payload: string): Promise<Delivery> {
      const response = await fetch(`https://${host}/3/device/${alert.token}`, { method: 'POST', body: payload, signal: AbortSignal.timeout(10000), headers: {
        authorization: `bearer ${jwt}`, 'apns-topic': topic!, 'apns-push-type': 'alert', 'apns-priority': '5',
        // A morning rate is stale by the afternoon: drop it rather than deliver late.
        'apns-expiration': String(Math.floor(Date.now() / 1000) + 6 * 3600), 'apns-collapse-id': `${alert.source}${alert.home}`,
      } });
      return { status: response.status, reason: response.ok ? undefined : (await response.json().catch(() => ({}))).reason };
    }
    const histories = new Map<string, Promise<Point[] | null>>();
    const sent = new Map<string, { source: string; home: string; date: string; tokens: string[] }>();
    const dead = new Set<string>();
    const counts = { claimed: alerts.length, sent: 0, skipped: 0, unavailable: 0, failed: 0, removed: 0 };
    let providerError: string | undefined;
    async function deliver(alert: Alert) {
      const pair = `${alert.source}/${alert.home}`;
      if (!histories.has(pair)) histories.set(pair, history(alert.source, alert.home).catch(() => null));
      const points = await histories.get(pair)!;
      if (!points) { counts.unavailable++; return; }
      const message = alertMessage(alert.source, alert.home, alert.frequency, points, alert.last_rate);
      if (!message) { counts.skipped++; return; }
      const payload = JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: 'default', 'thread-id': 'rate-alerts' },
        url: `pouchy://convert?source=${alert.source}&home=${alert.home}` });
      let result = await push('api.push.apple.com', alert, payload);
      // Development builds register with the sandbox, and a token doesn't say which, so retry there once.
      if (result.reason === 'BadDeviceToken') result = await push('api.sandbox.push.apple.com', alert, payload);
      if (result.status === 200) {
        counts.sent++;
        const done = sent.get(pair) ?? { source: alert.source, home: alert.home, date: message.date, tokens: [] };
        done.tokens.push(alert.token); sent.set(pair, done);
      } else if (result.status === 410 || result.reason === 'BadDeviceToken' || result.reason === 'DeviceTokenNotForTopic') dead.add(alert.token);
      else { counts.failed++; if (result.status === 403) providerError = result.reason; }
    }
    // shortcut: one invocation sends everything in 50-wide batches; shard by token if alerts outgrow the function time limit.
    for (const batch of chunks(alerts, 50)) await Promise.all(batch.map(alert => deliver(alert).catch(() => { counts.failed++; })));
    for (const { source, home, date, tokens } of sent.values()) {
      for (const some of chunks(tokens, 100)) await admin.from('rate_alerts').update({ last_rate: date }).eq('source', source).eq('home', home).in('token', some);
    }
    for (const some of chunks([...dead], 100)) {
      const removed = await admin.from('rate_alerts').delete().in('token', some);
      if (!removed.error) counts.removed += some.length;
    }
    // Never log tokens; counts are enough to spot a broken key or provider outage in the cron history.
    return Response.json(providerError ? { ...counts, error: `apns_${providerError}` } : counts, { status: providerError ? 500 : 200 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Sending failed.' }, { status: 500 });
  }
});
