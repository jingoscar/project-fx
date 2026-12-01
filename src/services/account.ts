import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import * as Apple from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { z } from 'zod';
import { recordSchema } from '../domain';
import { GUEST, acknowledge, applyPull, enterAccount, evictionDone, evictionPending, leaveAccount, mergeGuest, namespaceGeneration,
  readCursor, readOutbox, rebase } from '../data/repository';
import { UserError } from '../errors';
import { notify, setExpectedSignOut } from '../notifications';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
// Auth is native-only; no web session tokens are persisted to browser storage.
export const accountConfigured = Boolean(url && key && Platform.OS === 'ios');
let client: SupabaseClient | undefined;
// Why the server last refused a token refresh, so an unexpected sign-out can tell "this account signed in on
// another iPhone" (the session no longer exists) from a transient failure. Only the error code is kept.
let refusedRefresh: string | null = null;
async function refusalCode(response: Response) {
  const body = await response.clone().json().catch(() => null) as { error_code?: unknown; error_description?: unknown } | null;
  if (typeof body?.error_code === 'string') return body.error_code;
  return typeof body?.error_description === 'string' && /not found/i.test(body.error_description) ? 'refresh_token_not_found' : `http_${response.status}`;
}
export const refreshRevoked = () => refusedRefresh === 'refresh_token_not_found' || refusedRefresh === 'session_not_found';
export function supabase() {
  if (!accountConfigured) throw new UserError('Sync isn\u2019t available in this build of Pouchy.');
  if (!client) client = createClient(url!, key!, { global: { fetch: async (input, init) => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const signal = init?.signal;
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, 15000);
    const requestUrl = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const auth = requestUrl.pathname.startsWith('/auth/v1/');
    const operation = requestUrl.searchParams.get('grant_type') === 'refresh_token' ? 'Token refresh' : 'Authentication';
    try {
      const response = await fetch(input, { ...init, signal: controller.signal });
      if (operation === 'Token refresh') refusedRefresh = response.ok ? null : await refusalCode(response);
      if (auth && !response.ok) void notify({ category: 'diagnostic', title: `${operation} request failed`,
        message: `The authentication service returned HTTP ${response.status}. No request or response body was recorded.`,
        severity: 'error', context: 'auth', dedupe: `auth-http:${response.status}:${operation}` });
      return response;
    } catch (error) {
      if (auth) void notify({ category: 'diagnostic', title: `${operation} request interrupted`,
        message: controller.signal.aborted ? 'The request was cancelled or exceeded 15 seconds.' : 'The request could not reach the authentication service.',
        severity: 'error', context: 'auth', dedupe: `auth-fetch:${operation}` });
      throw error;
    }
    finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
  } }, auth: {
    storage: {
      getItem: k => SecureStore.getItemAsync(k),
      setItem: (k, value) => SecureStore.setItemAsync(k, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
      removeItem: k => SecureStore.deleteItemAsync(k),
    }, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false,
  } });
  return client;
}
export async function signIn() {
  const nonce = Crypto.randomUUID();
  const credential = await Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.EMAIL],
    nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce) });
  if (!credential.identityToken) throw new UserError('Apple didn\u2019t share a sign-in token. Please try again.');
  const { data, error } = await supabase().auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce });
  if (error) throw error;
  if (!data.user) throw new UserError('Sign-in didn\u2019t finish. Please try again.');
  refusedRefresh = null;
  await enterAccount(data.user.id);
  return data.user.id;
}
// Explicit sign-out: one last upload attempt, then this account is erased from the device. It never fails
// locally: an unreachable server can't keep someone signed in.
export async function signOut(id: string) {
  await setExpectedSignOut(true);
  await sync(id).catch(() => undefined);
  await supabase().auth.signOut({ scope: 'local' }).catch(() => undefined);
  await leaveAccount(id);
}
// Another device signed in to this account, so the server ended this session. Per the one-device rule this
// device's copy of the account is erased; the account itself is safe on the server.
export async function dropRevokedSession(id: string) {
  await supabase().auth.signOut({ scope: 'local' }).catch(() => undefined);
  await leaveAccount(id);
}
export async function deleteAccount(id: string) {
  const credential = await Apple.signInAsync({ requestedScopes: [] });
  if (!credential.authorizationCode || !credential.identityToken) throw new UserError('Confirm with Apple again to delete your account.');
  const { error } = await supabase().functions.invoke('delete-account', {
    body: { code: credential.authorizationCode, identityToken: credential.identityToken },
  });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    if (status === 503) throw new UserError('Account deletion isn\u2019t switched on yet. Nothing was deleted. Contact support to remove your data.');
    if (status === 403) throw new UserError('Use the same Apple ID you signed in to Pouchy with. Nothing was deleted.');
    // The function's own messages are written for people ("Apple could not revoke access. Retry deletion."); anything else stays generic.
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    if (typeof body?.error === 'string' && /^(Apple|Account deletion)/.test(body.error)) throw new UserError(`${body.error} Nothing was deleted.`);
    throw error;
  }
  await setExpectedSignOut(true);
  await supabase().auth.signOut({ scope: 'local' }).catch(() => undefined);
  await leaveAccount(id);
}
const feedSchema = z.object({
  cursor: z.number().int().nonnegative(),
  records: z.array(recordSchema),
});
/** The account can't sync from this device: signed in elsewhere ('revoked'), or no usable session ('missing'). */
export class SessionEnded extends Error {
  constructor(readonly reason: 'revoked' | 'missing') {
    super(reason === 'revoked' ? 'This account signed in on another iPhone.' : 'Sign in again to sync.');
    this.name = 'SessionEnded';
  }
}
// One run per account at a time. A call made while a run is going (a save during an upload) schedules one more
// pass, and every caller waits for that pass, so "synced" is never reported over an unsent change.
const runs = new Map<string, { promise: Promise<void>; again: boolean }>();
export function sync(namespace: string): Promise<void> {
  if (namespace === GUEST) return Promise.resolve();
  const running = runs.get(namespace);
  if (running) { running.again = true; return running.promise; }
  const run = { promise: Promise.resolve(), again: false };
  run.promise = (async () => {
    try {
      do { run.again = false; await syncAccount(namespace); } while (run.again);
    } finally { runs.delete(namespace); }
  })();
  runs.set(namespace, run);
  return run.promise;
}
export const syncing = (namespace: string) => runs.has(namespace);
const revokedPattern = /session revoked/i;
async function syncAccount(namespace: string) {
  const generation = namespaceGeneration(namespace);
  const check = () => {
    if (generation !== namespaceGeneration(namespace)) throw new UserError('This account was removed from this iPhone. Sync stopped.');
  };
  const api = supabase();
  const { data: session, error: sessionError } = await api.auth.getSession();
  // An expired token is refreshed here; offline that fails retryably (stay signed in, sync later), while a
  // refused refresh means the session is over.
  if (sessionError) throw sessionError.name === 'AuthRetryableFetchError' ? sessionError : new SessionEnded(refreshRevoked() ? 'revoked' : 'missing');
  const token = session.session?.access_token;
  if (!token) throw new SessionEnded(refreshRevoked() ? 'revoked' : 'missing');
  if (session.session?.user.id !== namespace) throw new SessionEnded('missing');
  // Bind every request to this account even if the app signs into another one while HTTP is pending.
  const call = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await api.rpc(name, args).setHeader('Authorization', `Bearer ${token}`);
    if (error) throw revokedPattern.test(error.message ?? '') ? new SessionEnded('revoked') : error;
    return data;
  };
  if (await evictionPending(namespace)) {
    const { error } = await api.auth.signOut({ scope: 'others' });
    if (error) throw error;
    await evictionDone(namespace);
  }
  for (let round = 0; ; round++) {
    // A stream of conflicts would mean another device is still writing; stop rather than loop.
    if (round === 20) throw new Error('Sync could not settle.');
    for (const row of await readOutbox(namespace)) {
      check();
      // An earlier step in this pass may have replaced it (a rebase collapses a record's uploads).
      if (!(await readOutbox(namespace)).some(r => r.key === row.key && r.value === row.value)) continue;
      const op = row.operation;
      const result = z.object({ conflict: z.boolean(), record: recordSchema })
        .parse(await call('apply_record', { operation_id: op.id, expected_revision: op.expected, payload: op.record }));
      if (result.conflict) await rebase(namespace, row, result.record, check);
      else await acknowledge(namespace, row, check);
    }
    let cursor = await readCursor(namespace);
    while (true) {
      check();
      const feed = feedSchema.parse(await call('pull_records', { after_revision: cursor }));
      if (feed.cursor < cursor) throw new Error('Sync returned an invalid cursor.');
      await applyPull(namespace, feed.records, feed.cursor, check);
      if (feed.cursor === cursor || feed.records.length < 100) break;
      cursor = feed.cursor;
    }
    await mergeGuest(namespace, check);
    if (!(await readOutbox(namespace)).length) return;
  }
}
