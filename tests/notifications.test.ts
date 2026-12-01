import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationEntry } from '../src/notifications';
import { toIssue } from '../src/errors';
import { diagnosticReleaseProblem } from '../scripts/release.mjs';

const mocks = vi.hoisted(() => ({
  memory: new Map<string, string>(), fail: false,
  native: { diagnosticsAllowed: true, readNotificationHistory: vi.fn() },
}));
vi.mock('expo-crypto', () => ({ randomUUID }));
vi.mock('../modules/travel-native', () => ({ travelNative: mocks.native }));
vi.mock('../src/data/storage', () => ({
  readPrefix: async (prefix: string) => [...mocks.memory].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value })),
  writeAtomic: async (writes: { key: string; value: string | null }[]) => {
    if (mocks.fail) throw new Error('disk is full');
    for (const { key, value } of writes) { if (value === null) mocks.memory.delete(key); else mocks.memory.set(key, value); }
  },
}));
beforeEach(() => {
  vi.resetModules(); mocks.memory.clear(); mocks.fail = false;
  mocks.native.diagnosticsAllowed = true; mocks.native.readNotificationHistory.mockResolvedValue([]);
  vi.stubGlobal('__DEV__', true);
  vi.stubEnv('EXPO_PUBLIC_RELEASE_CHANNEL', '');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers(); });
const event = { category: 'expense' as const, title: 'Expense could not be saved', message: 'Please retry saving this purchase.', scope: 'guest', severity: 'error' as const };

describe('persistent notification history', () => {
  it('records reported failures before the model mounts without duplicate listeners', async () => {
    const store = await import('../src/notifications');
    const { report } = await import('../src/errors');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      store.installNotificationHistory(); store.installNotificationHistory();
      report(new Error('startup failure'));
      await store.loadNotifications();
      expect(store.notificationSnapshot().entries).toHaveLength(1);
      expect(store.notificationSnapshot().entries[0].count).toBe(1);
    } finally { warn.mockRestore(); }
  });
  it('serializes simultaneous writes, caps history at 100 and survives relaunch', async () => {
    let store = await import('../src/notifications');
    await Promise.all(Array.from({ length: 130 }, (_, i) => store.notify({ ...event, title: `Event ${i}` })));
    expect(store.notificationSnapshot().entries).toHaveLength(100);
    const ids = store.notificationSnapshot().entries.map(entry => entry.id);
    expect(new Set(ids).size).toBe(100);
    vi.resetModules();
    store = await import('../src/notifications');
    await store.loadNotifications();
    expect(store.notificationSnapshot().entries.map(entry => entry.id)).toEqual(ids);
  });
  it('retains exactly seven days and suppresses future or release diagnostic entries', async () => {
    const { retainNotifications, HISTORY_AGE } = await import('../src/notifications');
    const now = Date.now();
    const base: NotificationEntry = { ...event, id: 'a', createdAt: now, updatedAt: now, read: false, count: 1 };
    const result = retainNotifications([
      base, { ...base, id: 'old', createdAt: now - HISTORY_AGE, updatedAt: now - HISTORY_AGE },
      { ...base, id: 'future', createdAt: now + 1 }, { ...base, id: 'debug', category: 'diagnostic' },
    ], now, false);
    expect(result.map(entry => entry.id)).toEqual(['a']);
  });
  it('marks read and clears only this account plus device events', async () => {
    const store = await import('../src/notifications');
    await store.notify(event);
    await store.notify({ ...event, scope: 'alice' });
    await store.notify({ ...event, scope: 'device' });
    await store.markNotificationsRead('guest');
    expect(store.notificationSnapshot().entries.filter(entry => !entry.read).map(entry => entry.scope)).toEqual(['alice']);
    await store.clearNotifications('guest');
    expect(store.notificationSnapshot().entries.map(entry => entry.scope)).toEqual(['alice']);
  });
  it('collapses repeated issues without leaking their original error', async () => {
    const store = await import('../src/notifications');
    const issue = toIssue(new Error('Bearer secret-token account@example.com paid 123.45'))!;
    store.recordDiagnostic(issue, 'app'); store.recordDiagnostic(issue, 'app');
    await store.loadNotifications();
    const entries = store.notificationSnapshot().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0].count).toBe(2);
    expect(entries[0].reference).toBe(issue.code);
    expect(JSON.stringify(entries)).not.toMatch(/secret-token|account@example.com|123.45|Bearer/);
  });
  it('shows persistence failures and retries without losing the in-memory event', async () => {
    const store = await import('../src/notifications');
    await store.loadNotifications();
    mocks.fail = true;
    expect(await store.notify(event)).toBe(false);
    expect(store.notificationSnapshot().error?.title).toBe('Notification history unavailable');
    expect(store.notificationSnapshot().entries).toHaveLength(1);
    mocks.fail = false;
    expect(await store.loadNotifications()).toBe(true);
    expect(store.notificationSnapshot().error).toBeNull();
    expect(JSON.parse(mocks.memory.get('notification-history')!).entries).toHaveLength(1);
  });
  it('ignores routine notifications and purges saved legacy account/session events on relaunch', async () => {
    const store = await import('../src/notifications');
    await store.notify({ ...event, severity: 'info', title: 'Expense saved' });
    await store.notify({ ...event, severity: 'warning', title: 'Signed out' });
    await store.notify({ category: 'rates', title: 'Rate notification', message: 'An alert arrived.' });
    await store.notify(event);
    const saved = JSON.parse(mocks.memory.get('notification-history')!);
    saved.entries.push({ ...saved.entries[0], id: 'session', category: 'diagnostic', title: 'Account session event' },
      { ...saved.entries[0], id: 'signin', category: 'account', title: 'Signed in', severity: 'info' });
    mocks.memory.set('notification-history', JSON.stringify(saved));
    vi.resetModules();
    const reloaded = await import('../src/notifications');
    await reloaded.loadNotifications();
    expect(reloaded.notificationSnapshot().entries.map(e => e.title)).toEqual([event.title]);
    expect(mocks.memory.get('notification-history')).not.toContain('Account session event');
  });
});
describe('account continuity evidence', () => {
  it('persists an unexpected Guest switch across launches until sign-in', async () => {
    let store = await import('../src/notifications');
    await store.observeAccount('alice', 'SIGNED_IN');
    await store.observeAccount('guest', 'SIGNED_OUT');
    expect(store.notificationSnapshot().session.guestWarning).toBe(true);
    expect(store.notificationSnapshot().entries).toEqual([]);
    await store.clearNotifications('guest');
    vi.resetModules(); store = await import('../src/notifications');
    await store.observeAccount('guest', 'INITIAL_SESSION');
    expect(store.notificationSnapshot().session.guestWarning).toBe(true);
    await store.observeAccount('alice', 'SIGNED_IN');
    expect(store.notificationSnapshot().session.guestWarning).toBe(false);
  });
  it('distinguishes deliberate sign-out even if a refresh arrives first', async () => {
    const store = await import('../src/notifications');
    await store.observeAccount('alice', 'SIGNED_IN');
    await store.setExpectedSignOut(true);
    await store.observeAccount('alice', 'TOKEN_REFRESHED');
    await store.observeAccount('guest', 'SIGNED_OUT');
    expect(store.notificationSnapshot().session.guestWarning).toBe(false);
    expect(store.notificationSnapshot().entries).toEqual([]);
  });
  it('detects a lost persisted session on cold launch but does not warn on a fresh install', async () => {
    let store = await import('../src/notifications');
    await store.observeAccount('guest', 'INITIAL_SESSION');
    expect(store.notificationSnapshot().session.guestWarning).toBe(false);
    await store.observeAccount('alice', 'SIGNED_IN');
    vi.resetModules(); store = await import('../src/notifications');
    await store.observeAccount('guest', 'SESSION_READ_FAILED');
    expect(store.notificationSnapshot().session.guestWarning).toBe(true);
  });
});
describe('App Store diagnostic safeguards', () => {
  it('keeps actionable purchase warnings without collecting diagnostic bugs in App Store mode', async () => {
    vi.stubEnv('EXPO_PUBLIC_RELEASE_CHANNEL', 'app-store'); vi.stubGlobal('__DEV__', false);
    const store = await import('../src/notifications');
    const { report } = await import('../src/errors');
    store.installNotificationHistory();
    report(new Error('purchase failure'), 'purchase');
    report(new Error('raw app failure'), 'app');
    await store.loadNotifications();
    expect(store.notificationSnapshot().entries.map(entry => entry.category)).toEqual(['purchase']);
  });
  it('requires an internal channel AND a native test receipt for release diagnostics', async () => {
    const { diagnosticPolicy } = await import('../src/notifications');
    expect(diagnosticPolicy(true, undefined, false)).toBe(true);
    expect(diagnosticPolicy(false, 'internal', true)).toBe(true);
    expect(diagnosticPolicy(false, 'internal', false)).toBe(false);
    expect(diagnosticPolicy(false, undefined, true)).toBe(false);
    expect(diagnosticPolicy(true, 'app-store', true)).toBe(false);
  });
  it('purges testing diagnostics and retains user notifications after switching to App Store', async () => {
    let store = await import('../src/notifications');
    await store.notify(event);
    await store.notify({ category: 'diagnostic', title: 'Testing', message: 'Reference only.', severity: 'error' });
    vi.resetModules(); vi.stubEnv('EXPO_PUBLIC_RELEASE_CHANNEL', 'app-store'); vi.stubGlobal('__DEV__', false);
    store = await import('../src/notifications');
    await store.loadNotifications();
    await store.notify({ category: 'diagnostic', title: 'Disabled', message: 'Must not be recorded.', severity: 'error' });
    expect(store.notificationSnapshot().entries.map(entry => entry.category)).toEqual(['expense']);
    expect(mocks.memory.get('notification-history')).not.toContain('diagnostic');
  });
  it('blocks App Store release checks for an internal diagnostic build', () => {
    expect(diagnosticReleaseProblem('internal', 'app-store')).toContain('Rebuild');
    expect(diagnosticReleaseProblem('internal', 'internal')).toBeNull();
    expect(diagnosticReleaseProblem('app-store')).toBeNull();
    expect(diagnosticReleaseProblem(undefined)).toBeNull();
    expect(diagnosticReleaseProblem('typo')).not.toBeNull();
  });
});
