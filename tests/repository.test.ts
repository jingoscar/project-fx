import { beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { type RecordData, type Trip } from '../src/domain';

const memory = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-crypto', () => ({ randomUUID: () => randomUUID() }));
vi.mock('../src/data/storage', () => ({
  readPrefix: async (prefix: string) => [...memory.entries()].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ key, value })),
  writeAtomic: async (writes: { key: string; value: string | null }[]) => writes.forEach(({ key, value }) => value === null ? memory.delete(key) : memory.set(key, value)),
}));
import { eraseNamespace, importGuest, loadPreferences, loadRecords, patchPreferences, saveRecord } from '../src/data/repository';
const trip: Trip = { kind: 'trip', id: '11111111-1111-4111-8111-111111111111', name: 'Japan', home: 'SGD', source: 'JPY', start: '2026-10-05', end: '2026-10-12', budget: null, completed: false, revision: 0, deleted: false, currencies: ['JPY'], countries: ['jp'], budgets: {} };
beforeEach(() => memory.clear());
describe('local ledger and durable outbox', () => {
  it('persists guest records with no cloud operation', async () => {
    await saveRecord('guest', trip);
    expect((await loadRecords('guest'))[0].revision).toBe(1);
    expect([...memory.keys()].some(k => k.includes('outbox'))).toBe(false);
  });
  it('serializes saves and rejects stale duplicate revisions', async () => {
    const results = await Promise.allSettled([saveRecord('guest', trip), saveRecord('guest', trip)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await loadRecords('guest')).toHaveLength(1);
  });
  it('writes a record and operation together, preserving revisions', async () => {
    const first = await saveRecord('alice', trip);
    await saveRecord('alice', { ...first, name: 'Tokyo' } as RecordData);
    const pending = [...memory.entries()].filter(([key]) => key.includes('alice/outbox/')).sort(([a], [b]) => a.localeCompare(b)).map(([,value]) => JSON.parse(value));
    expect(pending.map(op => op.expected)).toEqual([0, 1]);
    expect((await loadRecords('alice'))[0].revision).toBe(2);
    expect(await loadRecords('bob')).toEqual([]);
  });
  it('imports guests idempotently, preserving guest originals', async () => {
    await saveRecord('guest', trip);
    await importGuest('alice'); await importGuest('alice');
    expect(await loadRecords('alice')).toHaveLength(1);
    expect(await loadRecords('guest')).toHaveLength(1);
    expect([...memory.keys()].filter(key => key.includes('alice/outbox/'))).toHaveLength(1);
  });
  it('merges guests without replacing existing account records or resurrecting deleted trips', async () => {
    const accountTrip = await saveRecord('alice', { ...trip, name: 'Account version' });
    const deletedTrip = await saveRecord('alice', { ...trip, id: randomUUID(), deleted: true });
    const newTrip = { ...trip, id: randomUUID(), name: 'New guest trip' };
    await saveRecord('guest', trip);
    await saveRecord('guest', { ...deletedTrip, revision: 0, deleted: false });
    await saveRecord('guest', newTrip);
    await importGuest('alice'); await importGuest('alice');
    expect(await loadRecords('alice')).toEqual(expect.arrayContaining([accountTrip, deletedTrip, { ...newTrip, revision: 1 }]));
    expect(await loadRecords('alice')).toHaveLength(3);
    expect(await loadRecords('guest')).toHaveLength(3);
    expect([...memory.keys()].filter(key => key.includes('alice/outbox/'))).toHaveLength(3);
  });
  it('keeps account erasure isolated and preference updates merged', async () => {
    await saveRecord('alice', trip); await saveRecord('guest', trip);
    await Promise.all([patchPreferences('guest', { home: 'EUR' }), patchPreferences('guest', { source: 'THB' })]);
    const prefs = JSON.parse(memory.get('guest/preferences')!);
    expect(prefs.home).toBe('EUR'); expect(prefs.source).toBe('THB');
    await eraseNamespace('alice');
    expect(await loadRecords('alice')).toEqual([]);
    expect(await loadRecords('guest')).toHaveLength(1);
  });
  it('leaves the convert-from currency unset until the user picks one', async () => {
    await patchPreferences('guest', { home: 'MYR', onboarded: true });
    expect((await loadPreferences('guest')).source).toBeUndefined();
    await patchPreferences('guest', { source: 'JPY' });
    await patchPreferences('guest', { home: 'EUR' });
    expect((await loadPreferences('guest')).source).toBe('JPY');
  });
  it('starts favourites as just the chosen home currency, then keeps them', async () => {
    expect((await loadPreferences('guest')).favorites).toEqual(['SGD']);
    await patchPreferences('guest', { home: 'MYR', onboarded: true });
    expect((await loadPreferences('guest')).favorites).toEqual(['MYR']);
    await patchPreferences('guest', { favorites: ['MYR', 'JPY'] });
    await patchPreferences('guest', { home: 'EUR' });
    expect((await loadPreferences('guest')).favorites).toEqual(['MYR', 'JPY']);
    await patchPreferences('alice', { onboarded: true });
    expect((await loadPreferences('alice')).favorites).toEqual(['MYR', 'JPY']);
    await patchPreferences('guest', { favorites: [] });
    expect((await loadPreferences('guest')).favorites).toEqual([]);
  });
});
