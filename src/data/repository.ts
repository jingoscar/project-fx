import { randomUUID } from 'expo-crypto';
import { z } from 'zod';
import { prefsSchema, recordSchema, type Preferences, type RecordData } from '../domain';
import { readPrefix, writeAtomic } from './storage';
import { UserError } from '../errors';

export const operationSchema = z.object({
  id: z.string().uuid(), record: recordSchema, expected: z.number().int().nonnegative(),
});
export type Operation = z.infer<typeof operationSchema>;
let tail = Promise.resolve();
export function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work);
  tail = result.then(() => undefined, () => undefined);
  return result;
}
export async function loadRecords(namespace: string) {
  return (await readPrefix(`${namespace}/record/`)).map(row => recordSchema.parse(JSON.parse(row.value!)));
}
// Raw stored JSON, so a patch merges into what was saved rather than into filled-in defaults.
async function storedPreferences(namespace: string): Promise<Record<string, unknown>> {
  const rows = await readPrefix(`${namespace}/preferences`);
  if (!rows.length) return namespace === 'guest' ? {} : storedPreferences('guest');
  return JSON.parse(rows[0].value!);
}
export async function loadPreferences(namespace: string): Promise<Preferences> {
  return prefsSchema.parse(await storedPreferences(namespace));
}
async function outboxSequence(namespace: string) {
  const key = `${namespace}/outbox-sequence`;
  const rows = await readPrefix(key);
  const saved = rows.find(row => row.key === key);
  return saved ? z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 100000).parse(JSON.parse(saved.value!)) : 0;
}
export async function savePreferences(namespace: string, preferences: Preferences) {
  await writeAtomic([{ key: `${namespace}/preferences`, value: JSON.stringify(prefsSchema.parse(preferences)) }]);
}
export async function patchPreferences(namespace: string, patch: Partial<Preferences>) {
  return exclusive(async () => {
    const next = prefsSchema.parse({ ...await storedPreferences(namespace), ...patch });
    await savePreferences(namespace, next);
    return next;
  });
}
export async function saveRecord(namespace: string, record: RecordData) {
  return exclusive(async () => {
    const existing = (await loadRecords(namespace)).find(r => r.id === record.id);
    if (existing && existing.revision !== record.revision) throw new UserError('This entry changed. Close and reopen it before editing.');
    const next = recordSchema.parse({ ...record, revision: (existing?.revision ?? 0) + 1 });
    const writes = [{ key: `${namespace}/record/${next.id}`, value: JSON.stringify(next) }];
    if (namespace !== 'guest') {
      const sequence = await outboxSequence(namespace) + 1;
      const operation: Operation = { id: randomUUID(), record: next, expected: existing?.revision ?? 0 };
      writes.push({ key: `${namespace}/outbox/${String(sequence).padStart(20, '0')}`, value: JSON.stringify(operation) });
      writes.push({ key: `${namespace}/outbox-sequence`, value: JSON.stringify(sequence) });
    }
    await writeAtomic(writes);
    return next;
  });
}
export async function eraseNamespace(namespace: string) {
  await exclusive(async () => {
    const rows = await readPrefix(`${namespace}/`);
    await writeAtomic(rows.map(row => ({ key: row.key, value: null })));
  });
}
export async function importGuest(namespace: string) {
  await exclusive(async () => {
    const existing = new Set((await loadRecords(namespace)).map(r => r.id));
    const guest = (await loadRecords('guest')).filter(r => !r.deleted && !existing.has(r.id));
    // Trips must precede their expenses; operation keys preserve that order.
    guest.sort((a, b) => a.kind === b.kind ? 0 : a.kind === 'trip' ? -1 : 1);
    const sequence = await outboxSequence(namespace);
    const writes = guest.flatMap((r, index) => {
      const record = { ...r, revision: 1 };
      const op: Operation = { id: randomUUID(), record, expected: 0 };
      return [{ key: `${namespace}/record/${r.id}`, value: JSON.stringify(record) },
        { key: `${namespace}/outbox/${String(sequence + index + 1).padStart(20, '0')}`, value: JSON.stringify(op) }];
    });
    writes.push({ key: `${namespace}/outbox-sequence`, value: JSON.stringify(sequence + guest.length) });
    await writeAtomic(writes);
  });
}
