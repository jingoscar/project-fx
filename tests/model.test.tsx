import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { prefsSchema, type RecordData, type Trip } from '../src/domain';

// The model over the real ledger store and in-memory storage. The account service and native module are fakes.
const alice = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const mocks = vi.hoisted(() => ({
  memory: new Map<string, string>(),
  sync: vi.fn(), revoked: false, dropRevoked: vi.fn(),
  authChange: (_event: string) => {},
  readInbox: vi.fn(), clearInbox: vi.fn(), entitled: vi.fn(), writeWidget: vi.fn(), scheduleReminders: vi.fn(),
  observeAccount: vi.fn(), fetchRate: vi.fn(),
}));
vi.mock('expo-crypto', () => ({ randomUUID }));
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock('../src/data/storage', () => ({
  readPrefix: async (prefix: string) => [...mocks.memory].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ key, value })),
  writeAtomic: async (writes: { key: string; value: string | null }[]) => { writes.forEach(({ key, value }) => value === null ? mocks.memory.delete(key) : mocks.memory.set(key, value)); },
}));
vi.mock('../modules/travel-native', () => ({ travelNative: {
  readInbox: mocks.readInbox, clearInbox: mocks.clearInbox, entitled: mocks.entitled, writeWidget: mocks.writeWidget, scheduleReminders: mocks.scheduleReminders,
  setAutoLog: async () => {}, addListener: () => ({ remove() {} }),
} }));
vi.mock('../src/services/rates', () => ({ cachedRate: async () => null, fetchRate: mocks.fetchRate }));
vi.mock('../src/notifications', () => ({
  notify: async () => true, observeAccount: mocks.observeAccount, lastSessionNamespace: async () => null,
}));
vi.mock('../src/useNotifications', () => ({ useNotifications: () => ({ entries: [], session: { guestWarning: false } }) }));
vi.mock('../src/services/account', () => {
  // Imported per call: after vi.resetModules the model uses a fresh store instance.
  const repo = () => import('../src/data/repository');
  class SessionEnded extends Error {
    constructor(readonly reason: 'revoked' | 'missing') { super(reason); this.name = 'SessionEnded'; }
  }
  return {
    accountConfigured: true, SessionEnded, sync: mocks.sync, syncing: () => false, refreshRevoked: () => mocks.revoked,
    dropRevokedSession: async (id: string) => { mocks.dropRevoked(id); await (await repo()).leaveAccount(id); },
    signOut: async (id: string) => { await (await repo()).leaveAccount(id); },
    deleteAccount: async (id: string) => { await (await repo()).leaveAccount(id); },
    supabase: () => ({ auth: {
      onAuthStateChange: (listener: (event: string) => void) => { mocks.authChange = listener; return { data: { subscription: { unsubscribe() {} } } }; },
      startAutoRefresh() {}, stopAutoRefresh() {},
    } }),
  };
});
let tree: ReactTestRenderer;
let model: ReturnType<typeof import('../src/model').useModelContext>;
async function mount() {
  const { ModelProvider, useModelContext } = await import('../src/model');
  function Probe() { model = useModelContext(); return null; }
  await act(() => { tree = create(<ModelProvider><Probe /></ModelProvider>); });
  await vi.waitFor(() => expect(model.ready).toBe(true));
}
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
// A device where this account was signed in before (the stored marker), with one synced trip.
const japan: Trip = { kind: 'trip', id: '11111111-1111-4111-8111-111111111111', name: 'Japan', home: 'SGD', source: 'JPY', start: '2026-11-01', end: '2026-11-30',
  budget: null, completed: false, revision: 1, deleted: false, currencies: [], countries: [], budgets: {} };
function signedInBefore() {
  mocks.memory.set('session/account', JSON.stringify(alice));
  mocks.memory.set('session/migrated', JSON.stringify(true));
  mocks.memory.set(`${alice}/record/${japan.id}`, JSON.stringify(japan));
  mocks.memory.set(`${alice}/preferences`, JSON.stringify(prefsSchema.parse({ home: 'SGD', onboarded: true, activeTrip: japan.id })));
}
const entry = (id: string) => ({ id, amount: 'S$12.50', merchant: 'Coffee', at: '2026-11-06T00:00:00Z', timezone: 'Asia/Singapore' });
let inbox: { id: string; json: string }[];
beforeEach(() => {
  vi.resetModules(); vi.resetAllMocks();
  vi.stubGlobal('__DEV__', false);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  mocks.memory.clear(); mocks.revoked = false; inbox = [];
  mocks.sync.mockResolvedValue(undefined);
  mocks.entitled.mockResolvedValue(true);
  mocks.writeWidget.mockResolvedValue(undefined); mocks.scheduleReminders.mockResolvedValue(undefined);
  mocks.observeAccount.mockResolvedValue(true);
  mocks.readInbox.mockImplementation(async () => [...inbox]);
  mocks.clearInbox.mockImplementation(async (ids: string[]) => { inbox = inbox.filter(item => !ids.includes(item.id)); });
  mocks.fetchRate.mockResolvedValue({ source: 'SGD', home: 'SGD', value: '1', provider: 'Identity', date: '2026-11-06', fetchedAt: '2026-11-06T00:00:00Z' });
});
afterEach(async () => { if (tree) await act(() => tree.unmount()); vi.unstubAllGlobals(); });

describe('guests', () => {
  it('can convert and change preferences but not keep records, and Apple Pay purchases wait for sign-in', async () => {
    inbox = [{ id: 'p1', json: JSON.stringify(entry('44444444-4444-4444-8444-444444444444')) }];
    await mount();
    expect(model.signedIn).toBe(false);
    expect(model.syncStatus).toBe('Not signed in');
    await expect(model.save({ ...japan, revision: 0 })).rejects.toThrow('Sign in with Apple');
    await act(() => model.updatePreferences({ home: 'EUR' }));
    expect(model.preferences.home).toBe('EUR');
    expect(model.records).toEqual([]);
    expect(mocks.readInbox).not.toHaveBeenCalled();
    expect(inbox).toHaveLength(1);
    expect(model.canCreateTrip).toBe(false);
  });
});
describe('signed-in records', () => {
  it('stays signed in from the stored marker with no session, saving offline with an honest status', async () => {
    signedInBefore();
    mocks.sync.mockRejectedValue(Object.assign(new Error('Network request failed'), { name: 'TypeError' }));
    await mount();
    expect(model.signedIn).toBe(true);
    expect(model.records).toEqual([japan]);
    await vi.waitFor(() => expect(model.syncStatus).toBe('Offline. Will sync later'));
    await act(() => model.save({ ...japan, name: 'Tokyo' }));
    expect(model.records[0]).toMatchObject({ name: 'Tokyo', revision: 2 });
    expect(model.pending).toBe(1);
    expect(model.syncStatus).toBe('Saved on this iPhone. 1 change to sync');
  });
  it('never says Synced while a change is still queued', async () => {
    signedInBefore();
    await mount();
    await vi.waitFor(() => expect(model.syncStatus).toBe('Synced'));
    await act(() => model.save({ ...japan, name: 'Osaka' }));
    // The fake sync uploads nothing, so the change stays queued.
    await act(() => model.syncNow());
    expect(model.pending).toBe(1);
    expect(model.syncStatus).toBe('Saved on this iPhone. 1 change to sync');
  });
  it('shows a save immediately and keeps it through a reload that was already reading', async () => {
    signedInBefore();
    await mount();
    let reload!: Promise<void>;
    await act(async () => { reload = model.reload(); await model.save({ ...japan, name: 'Kyoto' }); await reload; });
    expect(model.records).toEqual([expect.objectContaining({ name: 'Kyoto', revision: 2 })]);
  });
});
describe('losing the session', () => {
  it('keeps the account and asks to sign in again after a transient sign-out', async () => {
    signedInBefore();
    await mount();
    await act(async () => { mocks.authChange('SIGNED_OUT'); });
    await settle();
    expect(model.signedIn).toBe(true);
    expect(model.records).toEqual([japan]);
    expect(model.syncStatus).toBe('Sign in again to sync');
    expect(mocks.dropRevoked).not.toHaveBeenCalled();
  });
  it('erases the account and returns to Convert-only when it signed in on another iPhone', async () => {
    signedInBefore();
    await mount();
    mocks.revoked = true;
    await act(async () => { mocks.authChange('SIGNED_OUT'); });
    await settle();
    await vi.waitFor(() => expect(model.signedIn).toBe(false));
    expect(mocks.dropRevoked).toHaveBeenCalledWith(alice);
    expect(model.records).toEqual([]);
    expect([...mocks.memory.keys()].filter(key => key.startsWith(`${alice}/`))).toEqual([]);
    expect(model.notice?.text).toContain('signed in on another iPhone');
    expect(mocks.observeAccount).toHaveBeenLastCalledWith('guest', 'REVOKED');
  });
  it('does the same when the server rejects a revoked session during sync', async () => {
    signedInBefore();
    const { SessionEnded } = await import('../src/services/account') as unknown as { SessionEnded: new (reason: string) => Error };
    mocks.sync.mockRejectedValue(new SessionEnded('revoked'));
    await mount();
    await vi.waitFor(() => expect(model.signedIn).toBe(false));
    expect(mocks.dropRevoked).toHaveBeenCalledWith(alice);
  });
});
describe('the widget', () => {
  it('waits for the Pro check, then writes Pro and the signed-in records', async () => {
    signedInBefore();
    let resolve!: (value: boolean) => void;
    mocks.entitled.mockReturnValue(new Promise<boolean>(yes => { resolve = yes; }));
    await mount();
    await settle();
    expect(mocks.writeWidget).not.toHaveBeenCalled();
    await act(async () => { resolve(true); });
    await vi.waitFor(() => expect(mocks.writeWidget).toHaveBeenCalled());
    const snapshot = JSON.parse(mocks.writeWidget.mock.calls.at(-1)![0]);
    expect(snapshot).toMatchObject({ version: 2, pro: true, tripId: japan.id });
    expect(snapshot.trips.map((t: Trip) => t.id)).toEqual([japan.id]);
    expect(snapshot.everyday).not.toBeNull();
  });
  it('gives guests rates only', async () => {
    await mount();
    await vi.waitFor(() => expect(mocks.writeWidget).toHaveBeenCalled());
    expect(JSON.parse(mocks.writeWidget.mock.calls.at(-1)![0])).toMatchObject({ version: 2, pro: true, trips: [], everyday: null });
  });
});
describe('Apple Pay import', () => {
  const coffee = '44444444-4444-4444-8444-444444444444';
  it('holds no-trip purchases for free users, says so once, and imports them when Everyday unlocks', async () => {
    signedInBefore();
    // No trip covers today, so the purchase belongs to Everyday.
    mocks.memory.set(`${alice}/record/${japan.id}`, JSON.stringify({ ...japan, start: '2026-01-01', end: '2026-01-05' }));
    mocks.entitled.mockResolvedValue(false);
    await mount();
    expect(model.everyday).toBe('locked');
    inbox = [{ id: 'p1', json: JSON.stringify(entry(coffee)) }];
    await act(() => model.importWallet());
    expect(inbox).toHaveLength(1);
    expect(model.notice?.text).toContain('no trip covering it, and Everyday is part of Pro');
    await act(() => model.setNotice(null));
    await act(() => model.importWallet());
    expect(model.notice).toBeNull();
    await act(async () => { model.setPro(true); });
    await vi.waitFor(() => expect(model.records.map((r: RecordData) => r.id)).toContain(coffee));
    await vi.waitFor(() => expect(inbox).toEqual([]));
    expect(model.pending).toBe(1);
  });
});
