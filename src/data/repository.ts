import { randomUUID } from 'expo-crypto';
import { z } from 'zod';
import { prefsSchema, recordSchema, type Currency, type Preferences, type RecordData } from '../domain';
import { readPrefix, writeAtomic, type Write } from './storage';
import { UserError } from '../errors';

// The ledger: SQLite is the record of truth, and an in-memory mirror of the open account is what screens read.
// Every change runs through one queue and updates the mirror only after its transaction commits, in the same turn,
// so the screen always equals what is saved: there is no separate reload that can race a save.
//
// Keeping records needs an account. Guests use Convert only: their preferences persist, but the guest ledger
// holds no records. Records left in guest storage by older versions wait there until the first sign-in merges them.

export const GUEST = 'guest';
const ACCOUNT_KEY = 'session/account';
const MIGRATED_KEY = 'session/migrated';
const evictKey = (namespace: string) => `${namespace}/evict-others`;
const mergeKey = (namespace: string) => `${namespace}/merge-guest`;

export const operationSchema = z.object({
  id: z.string().uuid(), record: recordSchema, expected: z.number().int().nonnegative(),
  /** Merged from guest storage: on a conflict the account's version wins. */
  merge: z.boolean().optional(),
});
export type Operation = z.infer<typeof operationSchema>;
export type OutboxRow = { key: string; value: string; operation: Operation };

let tail = Promise.resolve();
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work);
  tail = result.then(() => undefined, () => undefined);
  return result;
}
// Bumped on erase, so sync work started before an erase can't write into the emptied account.
const generations = new Map<string, number>();
export const namespaceGeneration = (namespace: string) => generations.get(namespace) ?? 0;

export interface Ledger {
  namespace: string;
  records: RecordData[];
  preferences: Preferences;
  /** Saved changes not yet confirmed by the server. */
  pending: number;
  loaded: boolean;
}
const blank = (namespace: string): Ledger => ({ namespace, records: [], preferences: prefsSchema.parse({}), pending: 0, loaded: false });
let ledger = blank(GUEST);
const listeners = new Set<() => void>();
export const ledgerSnapshot = () => ledger;
export function subscribeLedger(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function emit(next: Ledger) {
  ledger = next;
  listeners.forEach(listener => listener());
}
// Call only inside exclusive(), right after the write it describes has committed.
function publish(namespace: string, change: (current: Ledger) => Ledger) {
  if (ledger.namespace === namespace && ledger.loaded) emit(change(ledger));
}
function upsert(records: RecordData[], changed: RecordData[]) {
  const byId = new Map(changed.map(record => [record.id, record]));
  const next = records.map(record => byId.get(record.id) ?? record);
  const known = new Set(records.map(record => record.id));
  return [...next, ...changed.filter(record => !known.has(record.id))];
}

export async function loadRecords(namespace: string) {
  if (namespace === GUEST) return [];
  return (await readPrefix(`${namespace}/record/`)).map(row => recordSchema.parse(JSON.parse(row.value!)));
}
// Raw stored JSON, so a patch merges into what was saved rather than into filled-in defaults.
async function storedPreferences(namespace: string): Promise<Record<string, unknown>> {
  const rows = await readPrefix(`${namespace}/preferences`);
  if (!rows.length) return namespace === GUEST ? {} : storedPreferences(GUEST);
  return JSON.parse(rows[0].value!);
}
export async function loadPreferences(namespace: string): Promise<Preferences> {
  return prefsSchema.parse(await storedPreferences(namespace));
}
export async function readOutbox(namespace: string): Promise<OutboxRow[]> {
  return (await readPrefix(`${namespace}/outbox/`)).map(row => ({ key: row.key, value: row.value!, operation: operationSchema.parse(JSON.parse(row.value!)) }));
}
async function outboxSequence(namespace: string) {
  const key = `${namespace}/outbox-sequence`;
  const saved = (await readPrefix(key)).find(row => row.key === key);
  return saved ? z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 100000).parse(JSON.parse(saved.value!)) : 0;
}
const outboxKey = (namespace: string, sequence: number) => `${namespace}/outbox/${String(sequence).padStart(20, '0')}`;
async function flag(key: string) {
  return (await readPrefix(key)).some(row => row.key === key);
}

// Opens a namespace's records into the mirror. Until it loads, the mirror shows no records rather than another
// account's; preferences carry over meanwhile (an account starts from the device's), so the app doesn't flicker.
export function openLedger(namespace: string) {
  if (ledger.namespace !== namespace) emit({ ...blank(namespace), preferences: ledger.preferences });
  return exclusive(async () => {
    const [records, preferences, outbox] = await Promise.all([loadRecords(namespace), loadPreferences(namespace), readPrefix(`${namespace}/outbox/`)]);
    if (ledger.namespace !== namespace) return;
    emit({ namespace, records, preferences, pending: outbox.length, loaded: true });
  });
}

// The signed-in account is recorded here, not inferred from the auth session, so an expired token while
// offline never drops anyone out of their records.
export async function storedAccount(): Promise<string | null> {
  const row = (await readPrefix(ACCOUNT_KEY)).find(r => r.key === ACCOUNT_KEY);
  return row ? z.string().uuid().parse(JSON.parse(row.value!)) : null;
}
// One-time move from versions that followed the auth session: adopt the account that was last open (or, with no
// history of it, the only account with records here), and queue the guest records left behind to merge into it.
export function migrateAccount(lastNamespace: string | null) {
  return exclusive(async () => {
    if (await flag(MIGRATED_KEY) || await flag(ACCOUNT_KEY)) return;
    const uuid = (value: string) => z.string().uuid().safeParse(value).success;
    let account = lastNamespace && uuid(lastNamespace) ? lastNamespace : null;
    if (lastNamespace === null) {
      const owners = new Set((await readPrefix('')).filter(row => row.key.split('/')[1] === 'record').map(row => row.key.split('/')[0]).filter(uuid));
      if (owners.size === 1) account = [...owners][0];
    }
    const writes: Write[] = [{ key: MIGRATED_KEY, value: JSON.stringify(true) }];
    if (account) writes.push({ key: ACCOUNT_KEY, value: JSON.stringify(account) }, { key: mergeKey(account), value: JSON.stringify(true) });
    await writeAtomic(writes);
  });
}
async function eraseRows(namespace: string, keep: (key: string) => boolean = () => false) {
  const rows = await readPrefix(`${namespace}/`);
  await writeAtomic(rows.filter(row => !keep(row.key)).map(row => ({ key: row.key, value: null })));
  generations.set(namespace, namespaceGeneration(namespace) + 1);
}
// After Apple sign-in. A different account's local data is erased, and so is any stale copy of this account
// (a fresh pull replaces it), unless this is the same account signing in again. Other devices are signed out
// on the next sync, and the guest records merge after the first pull so the account's versions win.
export async function enterAccount(id: string) {
  await exclusive(async () => {
    const previous = await storedAccount();
    if (previous !== id) {
      if (previous) await eraseRows(previous);
      await eraseRows(id);
    }
    await writeAtomic([{ key: ACCOUNT_KEY, value: JSON.stringify(id) }, { key: evictKey(id), value: JSON.stringify(true) },
      { key: mergeKey(id), value: JSON.stringify(true) }, { key: MIGRATED_KEY, value: JSON.stringify(true) }]);
  });
  await openLedger(id);
}
// Signing out, or being signed out by another device, erases this account from the device.
export async function leaveAccount(id: string) {
  await exclusive(async () => {
    await eraseRows(id);
    if (await storedAccount() === id) await writeAtomic([{ key: ACCOUNT_KEY, value: null }]);
    publish(id, current => ({ ...current, records: [], pending: 0 }));
  });
  await openLedger(GUEST);
}

export function savePreferences(namespace: string, preferences: Preferences) {
  return exclusive(async () => {
    const next = prefsSchema.parse(preferences);
    await writeAtomic([{ key: `${namespace}/preferences`, value: JSON.stringify(next) }]);
    publish(namespace, current => ({ ...current, preferences: next }));
  });
}
export function patchPreferences(namespace: string, patch: Partial<Preferences>) {
  return exclusive(async () => {
    const next = prefsSchema.parse({ ...await storedPreferences(namespace), ...patch });
    await writeAtomic([{ key: `${namespace}/preferences`, value: JSON.stringify(next) }]);
    publish(namespace, current => ({ ...current, preferences: next }));
    return next;
  });
}
export function toggleFavorite(namespace: string, code: Currency) {
  return exclusive(async () => {
    const prefs = await loadPreferences(namespace);
    const favorites = prefs.favorites.includes(code) ? prefs.favorites.filter(f => f !== code) : [...prefs.favorites, code];
    const next = prefsSchema.parse({ ...await storedPreferences(namespace), favorites });
    await writeAtomic([{ key: `${namespace}/preferences`, value: JSON.stringify(next) }]);
    publish(namespace, current => ({ ...current, preferences: next }));
    return next;
  });
}
// The record and its upload are written in one transaction, so a saved change is never left without a way to sync.
export function saveRecord<R extends RecordData>(namespace: string, record: R, preferences?: Partial<Preferences>): Promise<R> {
  if (namespace === GUEST) return Promise.reject(new UserError('Sign in with Apple to keep trips and expenses.'));
  return exclusive(async () => {
    // A save queued behind a sign-out (or an account switch) must not recreate the erased account.
    if (await storedAccount() !== namespace) throw new UserError('You were signed out, so this wasn\u2019t saved. Sign in to keep records.');
    const existing = (await readPrefix(`${namespace}/record/${record.id}`)).find(row => row.key === `${namespace}/record/${record.id}`);
    const current = existing ? recordSchema.parse(JSON.parse(existing.value!)) : null;
    if (current && current.revision !== record.revision) throw new UserError('This entry changed. Close and reopen it before editing.');
    if (!current && record.revision !== 0) throw new UserError('This entry is no longer on this iPhone. Close and reopen it.');
    const next = recordSchema.parse({ ...record, revision: (current?.revision ?? 0) + 1 }) as R;
    const sequence = await outboxSequence(namespace) + 1;
    const operation: Operation = { id: randomUUID(), record: next, expected: current?.revision ?? 0 };
    const writes: Write[] = [
      { key: `${namespace}/record/${next.id}`, value: JSON.stringify(next) },
      { key: outboxKey(namespace, sequence), value: JSON.stringify(operation) },
      { key: `${namespace}/outbox-sequence`, value: JSON.stringify(sequence) },
    ];
    const prefs = preferences ? prefsSchema.parse({ ...await storedPreferences(namespace), ...preferences }) : null;
    if (prefs) writes.push({ key: `${namespace}/preferences`, value: JSON.stringify(prefs) });
    await writeAtomic(writes);
    publish(namespace, l => ({ ...l, records: upsert(l.records, [next]), preferences: prefs ?? l.preferences, pending: l.pending + 1 }));
    return next;
  });
}

// --- Sync's local side. Each step re-checks, inside the queue, that the outbox row it worked from is unchanged.

const stillQueued = async (row: OutboxRow) => (await readPrefix(row.key)).some(r => r.key === row.key && r.value === row.value);
/** The server accepted this upload. */
export function acknowledge(namespace: string, row: OutboxRow, check: () => void) {
  return exclusive(async () => {
    check();
    if (!await stillQueued(row)) return;
    await writeAtomic([{ key: row.key, value: null }]);
    publish(namespace, l => ({ ...l, pending: Math.max(0, l.pending - 1) }));
  });
}
// The server holds a newer version (only possible when a signed-out device's last upload landed late). This
// device is the signed-in one, so its latest edit is re-queued on top of the server's version. Records merged
// from guest storage defer to the account instead.
export function rebase(namespace: string, row: OutboxRow, server: RecordData, check: () => void) {
  return exclusive(async () => {
    check();
    if (!await stillQueued(row)) return;
    const queued = (await readOutbox(namespace)).filter(r => r.operation.record.id === server.id);
    const key = `${namespace}/record/${server.id}`;
    const local = (await readPrefix(key)).find(r => r.key === key);
    const latest = local ? recordSchema.parse(JSON.parse(local.value!)) : row.operation.record;
    const writes: Write[] = queued.map(r => ({ key: r.key, value: null }));
    let next: RecordData = server;
    let added = 0;
    if (!row.operation.merge) {
      next = recordSchema.parse({ ...latest, revision: server.revision + 1 });
      const sequence = await outboxSequence(namespace) + 1;
      const operation: Operation = { id: randomUUID(), record: next, expected: server.revision };
      writes.push({ key: outboxKey(namespace, sequence), value: JSON.stringify(operation) }, { key: `${namespace}/outbox-sequence`, value: JSON.stringify(sequence) });
      added = 1;
    }
    writes.push({ key, value: JSON.stringify(next) });
    await writeAtomic(writes);
    publish(namespace, l => ({ ...l, records: upsert(l.records, [next]), pending: Math.max(0, l.pending - queued.length + added) }));
  });
}
export async function readCursor(namespace: string) {
  const rows = await readPrefix(`${namespace}/cursor`);
  return rows.length ? z.number().int().nonnegative().parse(JSON.parse(rows[0].value!)) : 0;
}
// Records with a queued upload keep their local version: the upload reconciles them on its way out.
export function applyPull(namespace: string, records: RecordData[], cursor: number, check: () => void) {
  return exclusive(async () => {
    check();
    const queued = new Set((await readOutbox(namespace)).map(row => row.operation.record.id));
    const local = new Map((await loadRecords(namespace)).map(record => [record.id, record]));
    const changed = new Map<string, RecordData>();
    for (const record of records) {
      if (queued.has(record.id) || (local.get(record.id)?.revision ?? -1) > record.revision) continue;
      changed.set(record.id, record);
      local.set(record.id, record);
    }
    const writes: Write[] = [...changed.values()].map(record => ({ key: `${namespace}/record/${record.id}`, value: JSON.stringify(record) }));
    writes.push({ key: `${namespace}/cursor`, value: JSON.stringify(cursor) });
    await writeAtomic(writes);
    if (changed.size) publish(namespace, l => ({ ...l, records: upsert(l.records, [...changed.values()]) }));
  });
}
// Guest records left on the device join the account after its first pull: records the account already has
// keep the account's version, deleted guest records are dropped, and guest storage is emptied of records.
export function mergeGuest(namespace: string, check: () => void) {
  return exclusive(async () => {
    check();
    if (!await flag(mergeKey(namespace))) return;
    const existing = new Set((await loadRecords(namespace)).map(r => r.id));
    const guestRows = await readPrefix(`${GUEST}/record/`);
    const guest = guestRows.map(row => recordSchema.parse(JSON.parse(row.value!))).filter(r => !r.deleted && !existing.has(r.id));
    // Parents first: trips and piggybanks precede the expenses and deposits that reference them.
    const rank = (r: RecordData) => r.kind === 'trip' || r.kind === 'piggy' ? 0 : 1;
    guest.sort((a, b) => rank(a) - rank(b));
    const sequence = await outboxSequence(namespace);
    const merged = guest.map(r => ({ ...r, revision: 1 }) as RecordData);
    const writes: Write[] = merged.flatMap((record, index) => {
      const operation: Operation = { id: randomUUID(), record, expected: 0, merge: true };
      return [{ key: `${namespace}/record/${record.id}`, value: JSON.stringify(record) },
        { key: outboxKey(namespace, sequence + index + 1), value: JSON.stringify(operation) }];
    });
    writes.push({ key: `${namespace}/outbox-sequence`, value: JSON.stringify(sequence + merged.length) },
      ...guestRows.map(row => ({ key: row.key, value: null })), { key: mergeKey(namespace), value: null });
    await writeAtomic(writes);
    if (merged.length) publish(namespace, l => ({ ...l, records: upsert(l.records, merged), pending: l.pending + merged.length }));
  });
}
export const evictionPending = (namespace: string) => flag(evictKey(namespace));
export const evictionDone = (namespace: string) => exclusive(() => writeAtomic([{ key: evictKey(namespace), value: null }]));
