import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import * as Apple from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { z } from 'zod';
import { recordSchema } from '../domain';
import { exclusive, importGuest, operationSchema } from '../data/repository';
import { readPrefix, writeAtomic, type Write } from '../data/storage';
import { UserError } from '../errors';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
// Auth is native-only; no web session tokens are persisted to browser storage.
export const accountConfigured = Boolean(url && key && Platform.OS === 'ios');
let client: SupabaseClient | undefined;
export function supabase() {
  if (!accountConfigured) throw new UserError('Sync isn\u2019t available in this build of Pouchy.');
  if (!client) client = createClient(url!, key!, { auth: {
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
  await importGuest(data.user.id);
  return data.user.id;
}
export async function deleteAccount() {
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
  await supabase().auth.signOut({ scope: 'local' });
}
const feedSchema = z.object({
  cursor: z.number().int().nonnegative(),
  records: z.array(recordSchema),
});
export class SyncConflict extends Error {
  constructor(public operationKey: string, public local: z.infer<typeof recordSchema>, public remote: z.infer<typeof recordSchema>) {
    super('This record changed on another device. Resolve the conflict in Settings before syncing.');
    this.name = 'SyncConflict';
  }
}
export async function sync(namespace: string) {
  if (namespace === 'guest') return;
  await exclusive(async () => {
    const { data: user, error: userError } = await supabase().auth.getUser();
    if (userError) throw userError;
    if (user.user?.id !== namespace) throw new UserError('Your account changed. Sign in again to sync.');
    const pending = await readPrefix(`${namespace}/outbox/`);
    for (const row of pending) {
      const op = operationSchema.parse(JSON.parse(row.value!));
      const { data, error } = await supabase().rpc('apply_record', { operation_id: op.id, expected_revision: op.expected, payload: op.record });
      if (error) throw error;
      const result = z.object({ conflict: z.boolean(), record: recordSchema }).parse(data);
      if (result.conflict) throw new SyncConflict(row.key, op.record, result.record);
      await writeAtomic([{ key: row.key, value: null }]);
    }
    const cursorRows = await readPrefix(`${namespace}/cursor`);
    let cursor = cursorRows.length ? z.number().int().nonnegative().parse(JSON.parse(cursorRows[0].value!)) : 0;
    while (true) {
      const { data, error } = await supabase().rpc('pull_records', { after_revision: cursor });
      if (error) throw error;
      const feed = feedSchema.parse(data);
      if (feed.cursor < cursor) throw new Error('Sync returned an invalid cursor.');
      const writes: Write[] = feed.records.map(record => ({ key: `${namespace}/record/${record.id}`, value: JSON.stringify(record) }));
      writes.push({ key: `${namespace}/cursor`, value: JSON.stringify(feed.cursor) });
      await writeAtomic(writes);
      if (feed.cursor === cursor || feed.records.length < 100) break;
      cursor = feed.cursor;
    }
  });
}
export async function acceptRemote(namespace: string, conflict: SyncConflict) {
  await exclusive(async () => {
    const pending = await readPrefix(`${namespace}/outbox/`);
    const writes: Write[] = pending.filter(r => operationSchema.parse(JSON.parse(r.value!)).record.id === conflict.local.id).map(r => ({ key: r.key, value: null }));
    writes.push({ key: `${namespace}/record/${conflict.remote.id}`, value: JSON.stringify(conflict.remote) });
    await writeAtomic(writes);
  });
}
