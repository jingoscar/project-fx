import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { recordSchema, type Expense, type RecordData, type Trip } from '../src/domain';

// The real ledger store and sync engine, over in-memory storage and a simulated Supabase server that follows
// the SQL in supabase/migrations: per-record revisions, idempotent receipts, an ordered change feed and
// per-session access (signing in elsewhere deletes this device's session).
type Row = { key: string; value: string | null };
const mocks = vi.hoisted(() => ({
  memory: new Map<string, string>(),
  server: null as unknown as FakeServer,
  // This iPhone's auth state as the Supabase client would hold it.
  device: { user: null as string | null, session: null as string | null },
  offline: false,
  sessionError: null as Error | null,
  delay: async () => {},
  signInAsync: vi.fn(),
  expectedSignOut: vi.fn(),
}));
class FakeServer {
  records = new Map<string, Map<string, RecordData>>();
  changes = new Map<string, RecordData[]>();
  receipts = new Map<string, unknown>();
  sessions = new Map<string, string>();
  // Every applied write per record, oldest first, and who made it.
  history = new Map<string, { source: 'device' | 'remote'; record: RecordData }[]>();
  newSession(user: string) { const id = randomUUID(); this.sessions.set(id, user); return id; }
  live(session: string | null, user: string) { return !!session && this.sessions.get(session) === user; }
  apply(user: string, operation: string, expected: number, payload: RecordData, source: 'device' | 'remote' = 'device') {
    const receipt = this.receipts.get(`${user}:${operation}`);
    if (receipt) return receipt;
    const owned = this.records.get(user) ?? new Map<string, RecordData>();
    this.records.set(user, owned);
    const existing = owned.get(payload.id);
    if ((existing?.revision ?? 0) !== expected) {
      if (!existing) throw new Error('Record missing; resync required');
      return { conflict: true, record: existing };
    }
    const next = { ...payload, revision: expected + 1 } as RecordData;
    owned.set(next.id, next);
    this.history.set(next.id, [...this.history.get(next.id) ?? [], { source, record: next }]);
    this.changes.set(user, [...this.changes.get(user) ?? [], next]);
    const result = { conflict: false, record: next };
    this.receipts.set(`${user}:${operation}`, result);
    return result;
  }
  pull(user: string, after: number) {
    const page = (this.changes.get(user) ?? []).map((record, index) => ({ revision: index + 1, record })).filter(c => c.revision > after).slice(0, 100);
    return { cursor: page.at(-1)?.revision ?? after, records: page.map(c => c.record) };
  }
  // Another device of the same account writing directly (only possible from a session that was signed out late).
  remoteEdit(user: string, id: string, change: Partial<RecordData>) {
    const current = this.records.get(user)!.get(id)!;
    return this.apply(user, randomUUID(), current.revision, { ...current, ...change } as RecordData, 'remote');
  }
}
mocks.server = new FakeServer();
vi.mock('expo-crypto', () => ({ randomUUID, digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA-256' } }));
vi.mock('expo-secure-store', () => ({}));
vi.mock('expo-apple-authentication', () => ({ signInAsync: mocks.signInAsync, AppleAuthenticationScope: { EMAIL: 0 } }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('../src/notifications', () => ({ notify: async () => true, setExpectedSignOut: mocks.expectedSignOut }));
vi.mock('../src/data/storage', () => ({
  readPrefix: async (prefix: string) => [...mocks.memory].filter(([key]) => key.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ key, value })),
  writeAtomic: async (writes: Row[]) => { writes.forEach(({ key, value }) => value === null ? mocks.memory.delete(key) : mocks.memory.set(key, value)); },
}));
const offline = () => Object.assign(new Error('Network request failed'), { name: 'TypeError' });
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getSession: async () => {
        if (mocks.sessionError) return { data: { session: null }, error: mocks.sessionError };
        const { user, session } = mocks.device;
        return { data: { session: user && session ? { access_token: `${session}`, user: { id: user } } : null }, error: null };
      },
      signInWithIdToken: async () => {
        const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        mocks.device = { user, session: mocks.server.newSession(user) };
        return { data: { user: { id: user } }, error: null };
      },
      signOut: async ({ scope }: { scope: 'local' | 'others' }) => {
        const { user, session } = mocks.device;
        if (scope === 'others') {
          if (mocks.offline) return { error: offline() };
          for (const [id, owner] of mocks.server.sessions) if (owner === user && id !== session) mocks.server.sessions.delete(id);
        } else mocks.device = { user: null, session: null };
        return { error: null };
      },
    },
    rpc: (name: string, args: Record<string, unknown>) => ({
      setHeader: async (_header: string, value: string) => {
        await mocks.delay();
        if (mocks.offline) return { data: null, error: { message: 'Network request failed', name: 'TypeError' } };
        const session = value.replace(/^Bearer /, '');
        const user = mocks.server.sessions.get(session);
        if (!user) return { data: null, error: { message: 'Session revoked' } };
        if (name === 'apply_record') {
          try {
            return { data: mocks.server.apply(user, args.operation_id as string, args.expected_revision as number, recordSchema.parse(args.payload)), error: null };
          } catch (e) { return { data: null, error: { message: (e as Error).message } }; }
        }
        return { data: mocks.server.pull(user, args.after_revision as number), error: null };
      },
    }),
  }),
}));

const alice = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const trip = (patch: Partial<Trip> = {}): Trip => ({ kind: 'trip', id: uuid(), name: 'Japan', home: 'SGD', source: 'JPY', start: '2026-10-05', end: '2026-10-12',
  budget: null, completed: false, revision: 0, deleted: false, currencies: [], countries: [], budgets: {}, ...patch });
const expense = (tripId: string, patch: Partial<Expense> = {}): Expense => recordSchema.parse({ kind: 'expense', id: uuid(), revision: 0, deleted: false, tripId,
  amount: '1200', currency: 'JPY', homeAmount: null, rate: null, fee: '0', actual: false, category: 'Food', name: 'Ramen', note: '',
  date: '2026-10-06', occurredAt: '2026-10-06T03:00:00.000Z', timezone: 'Asia/Tokyo', ...patch }) as Expense;
async function load() {
  const repo = await import('../src/data/repository');
  const account = await import('../src/services/account');
  return { ...repo, ...account };
}
const keys = (part: string) => [...mocks.memory.keys()].filter(key => key.includes(part));
// The mirror the screens read must equal what's on disk.
async function expectMirrorMatchesDisk() {
  const { ledgerSnapshot, loadRecords, readOutbox } = await load();
  const ledger = ledgerSnapshot();
  const byId = (records: RecordData[]) => Object.fromEntries(records.map(r => [r.id, r]));
  expect(byId(ledger.records)).toEqual(byId(await loadRecords(ledger.namespace)));
  expect(ledger.pending).toBe((await readOutbox(ledger.namespace)).length);
}
async function signedIn() {
  const { signIn } = await load();
  mocks.signInAsync.mockResolvedValue({ identityToken: 'apple-token' });
  return signIn();
}
beforeEach(async () => {
  vi.resetModules();
  mocks.memory.clear(); mocks.server = new FakeServer(); mocks.device = { user: null, session: null };
  mocks.offline = false; mocks.sessionError = null; mocks.delay = async () => {};
  mocks.expectedSignOut.mockResolvedValue(true);
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'test-key');
  const { openLedger, storedAccount, GUEST } = await load();
  await openLedger(await storedAccount() ?? GUEST);
});
afterEach(() => { vi.unstubAllEnvs(); });

describe('guests use Convert only', () => {
  it('keeps guest preferences but never guest records', async () => {
    const { saveRecord, patchPreferences, ledgerSnapshot } = await load();
    await expect(saveRecord('guest', trip())).rejects.toThrow('Sign in with Apple');
    await patchPreferences('guest', { home: 'EUR' });
    expect(ledgerSnapshot()).toMatchObject({ namespace: 'guest', records: [], pending: 0, loaded: true });
    expect(ledgerSnapshot().preferences.home).toBe('EUR');
    expect(keys('/record/')).toEqual([]);
  });
});
describe('signing in', () => {
  it('opens the account, signs out other iPhones and merges legacy guest records with the account winning', async () => {
    const { saveRecord, sync, ledgerSnapshot, signIn } = await load();
    // An older version left guest records behind, including one the account already has and one deleted.
    const shared = trip({ name: 'Guest copy' });
    const fresh = trip({ name: 'Made as guest' });
    const gone = trip({ name: 'Deleted as guest', deleted: true });
    for (const record of [shared, fresh, gone]) mocks.memory.set(`guest/record/${record.id}`, JSON.stringify({ ...record, revision: 2 }));
    mocks.server.apply(alice, randomUUID(), 0, { ...shared, name: 'Account version' });
    const otherPhone = mocks.server.newSession(alice);
    mocks.signInAsync.mockResolvedValue({ identityToken: 'apple-token' });
    expect(await signIn()).toBe(alice);
    expect(ledgerSnapshot().namespace).toBe(alice);
    await sync(alice);
    expect(mocks.server.sessions.has(otherPhone)).toBe(false);
    const names = Object.fromEntries(ledgerSnapshot().records.map(r => [r.id, (r as Trip).name]));
    expect(names).toEqual({ [shared.id]: 'Account version', [fresh.id]: 'Made as guest' });
    expect(mocks.server.records.get(alice)!.get(fresh.id)).toMatchObject({ name: 'Made as guest', revision: 1 });
    expect(keys('guest/record/')).toEqual([]);
    expect(ledgerSnapshot().pending).toBe(0);
    // Saving as the account works and uploads.
    await saveRecord(alice, { ...ledgerSnapshot().records.find(r => r.id === fresh.id)! as Trip, name: 'Edited' });
    await sync(alice);
    expect(mocks.server.records.get(alice)!.get(fresh.id)).toMatchObject({ name: 'Edited', revision: 2 });
    await expectMirrorMatchesDisk();
  });
  it('retries signing out other iPhones until it reaches the server', async () => {
    const { sync } = await load();
    const otherPhone = mocks.server.newSession(alice);
    mocks.offline = true;
    await signedIn();
    await expect(sync(alice)).rejects.toThrow(/Network request failed/);
    expect(mocks.server.sessions.has(otherPhone)).toBe(true);
    mocks.offline = false;
    await sync(alice);
    expect(mocks.server.sessions.has(otherPhone)).toBe(false);
  });
  it('replaces a stale local copy of the account with a fresh pull', async () => {
    const { saveRecord, sync, ledgerSnapshot } = await load();
    const stale = trip({ name: 'Stale local' });
    mocks.memory.set(`${alice}/record/${stale.id}`, JSON.stringify({ ...stale, revision: 1 }));
    const kept = trip({ name: 'On the server' });
    mocks.server.apply(alice, randomUUID(), 0, kept);
    await signedIn();
    await sync(alice);
    expect(ledgerSnapshot().records.map(r => (r as Trip).name)).toEqual(['On the server']);
    await saveRecord(alice, { ...ledgerSnapshot().records[0] as Trip, name: 'Renamed' });
    await expectMirrorMatchesDisk();
  });
});
describe('staying signed in', () => {
  it('reopens the account from the stored marker with no session at all (offline, expired token)', async () => {
    const { saveRecord, ledgerSnapshot, sync, SessionEnded } = await load();
    await signedIn();
    const saved = await saveRecord(alice, trip());
    vi.resetModules();
    mocks.device = { user: null, session: null };
    const again = await load();
    await again.openLedger(await again.storedAccount() ?? again.GUEST);
    expect(again.ledgerSnapshot()).toMatchObject({ namespace: alice, pending: 1 });
    expect(again.ledgerSnapshot().records).toEqual([saved]);
    await again.saveRecord(alice, { ...saved, name: 'Offline edit' });
    await expect(again.sync(alice)).rejects.toBeInstanceOf(again.SessionEnded);
    expect(again.ledgerSnapshot().pending).toBe(2);
    expect(ledgerSnapshot).toBeDefined(); expect(sync).toBeDefined(); expect(SessionEnded).toBeDefined();
  });
});
describe('signing out', () => {
  it('uploads once more, then erases the account from this iPhone and returns to Convert-only', async () => {
    const { saveRecord, signOut, ledgerSnapshot, storedAccount } = await load();
    await signedIn();
    const saved = await saveRecord(alice, trip());
    await signOut(alice);
    expect(mocks.server.records.get(alice)!.get(saved.id)).toMatchObject({ revision: 1 });
    expect(ledgerSnapshot()).toMatchObject({ namespace: 'guest', records: [], pending: 0 });
    expect(await storedAccount()).toBeNull();
    expect(keys(`${alice}/`)).toEqual([]);
    expect(mocks.expectedSignOut).toHaveBeenCalledWith(true);
  });
  it('refuses a save queued behind sign-out instead of recreating the erased account', async () => {
    const { saveRecord, leaveAccount, ledgerSnapshot } = await load();
    await signedIn();
    const leaving = leaveAccount(alice);
    await expect(saveRecord(alice, trip())).rejects.toThrow('You were signed out');
    await leaving;
    expect(keys(`${alice}/`)).toEqual([]);
    expect(ledgerSnapshot().namespace).toBe('guest');
  });
  it('ends the session when a token refresh is refused, but waits out an offline one', async () => {
    const { sync, SessionEnded } = await load();
    await signedIn();
    mocks.sessionError = Object.assign(new Error('Invalid Refresh Token'), { name: 'AuthApiError' });
    expect(await sync(alice).catch(e => e)).toBeInstanceOf(SessionEnded);
    mocks.sessionError = Object.assign(new Error('Network request failed'), { name: 'AuthRetryableFetchError' });
    expect((await sync(alice).catch(e => e)).name).toBe('AuthRetryableFetchError');
  });
  it('treats a server-revoked session as signed in elsewhere', async () => {
    const { saveRecord, sync, SessionEnded } = await load();
    await signedIn();
    await saveRecord(alice, trip());
    mocks.server.sessions.clear();
    const failure = await sync(alice).catch(e => e);
    expect(failure).toBeInstanceOf(SessionEnded);
    expect(failure.reason).toBe('revoked');
  });
});
describe('sync engine', () => {
  it('reports completion only after edits made during an upload are sent too', async () => {
    const { saveRecord, sync, ledgerSnapshot } = await load();
    await signedIn();
    const first = await saveRecord(alice, trip());
    let release!: () => void;
    let held = true;
    mocks.delay = () => held ? new Promise<void>(resolve => { release = () => { held = false; resolve(); }; }) : Promise.resolve();
    const run = sync(alice);
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    const second = await saveRecord(alice, { ...first, name: 'Edited during upload' });
    const joined = sync(alice);
    release();
    await Promise.all([run, joined]);
    expect(mocks.server.records.get(alice)!.get(first.id)).toEqual(second);
    expect(ledgerSnapshot().pending).toBe(0);
    await expectMirrorMatchesDisk();
  });
  it('keeps this iPhone\u2019s edit when a late write from a signed-out device landed first', async () => {
    const { saveRecord, sync, ledgerSnapshot } = await load();
    await signedIn();
    const saved = await saveRecord(alice, trip());
    await sync(alice);
    mocks.server.remoteEdit(alice, saved.id, { name: 'Late write' } as Partial<RecordData>);
    const mine = await saveRecord(alice, { ...saved, name: 'Mine' });
    await sync(alice);
    expect(mocks.server.records.get(alice)!.get(saved.id)).toMatchObject({ name: 'Mine', revision: 3 });
    expect(ledgerSnapshot().records[0]).toMatchObject({ name: 'Mine', revision: 3 });
    expect(mine.revision).toBe(2);
    await expectMirrorMatchesDisk();
  });
  it('stops writing into an account erased while its upload was in flight', async () => {
    const { saveRecord, sync, leaveAccount, ledgerSnapshot } = await load();
    await signedIn();
    await saveRecord(alice, trip());
    let release!: () => void;
    mocks.delay = () => new Promise<void>(resolve => { release = resolve; });
    const run = sync(alice).catch(e => e);
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await leaveAccount(alice);
    mocks.delay = async () => {};
    release();
    expect(String(await run)).toMatch(/removed from this iPhone/);
    expect(keys(`${alice}/`)).toEqual([]);
    expect(ledgerSnapshot()).toMatchObject({ namespace: 'guest', records: [] });
  });
  it('rejects a stale form save instead of overwriting a newer version', async () => {
    const { saveRecord } = await load();
    await signedIn();
    const saved = await saveRecord(alice, trip());
    await saveRecord(alice, { ...saved, name: 'Newer' });
    await expect(saveRecord(alice, { ...saved, name: 'Stale form' })).rejects.toThrow('This entry changed');
    await expect(saveRecord(alice, { ...trip(), revision: 4 })).rejects.toThrow('no longer on this iPhone');
  });
});

// Seeded randomized interleavings: saves while uploads are in flight, network drops, late remote writes and
// relaunches. Afterwards nothing this iPhone saved may be missing or older on the server, and the screen's
// mirror must equal disk at every step.
function random(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}
describe('stress', () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('loses nothing across random interleavings (seed %i)', async seed => {
    const rand = random(seed);
    const pick = <T,>(items: T[]) => items[Math.floor(rand() * items.length)];
    let repo = await load();
    await signedIn();
    // The last content this iPhone saved for each record, and whether a remote write came after it.
    const mine = new Map<string, RecordData>();
    const running: Promise<unknown>[] = [];
    mocks.delay = () => new Promise(resolve => setTimeout(resolve, Math.floor(rand() * 3)));
    for (let step = 0; step < 60; step++) {
      const roll = rand();
      const records = repo.ledgerSnapshot().records;
      if (roll < 0.3 || !records.length) {
        const trips = records.filter((r): r is Trip => r.kind === 'trip' && !r.deleted);
        const draft = trips.length && rand() < 0.6 ? expense(pick(trips).id) : trip({ name: `Trip ${step}` });
        const saved = await repo.saveRecord(alice, draft);
        mine.set(saved.id, saved);
      } else if (roll < 0.55) {
        const target = pick(records);
        const saved = await repo.saveRecord(alice, { ...target, name: `Edit ${step}`, deleted: target.kind === 'expense' && rand() < 0.2 } as RecordData)
          .catch(e => { if (!/changed/.test(String(e))) throw e; return null; });
        if (saved) mine.set(saved.id, saved);
      } else if (roll < 0.75) {
        running.push(repo.sync(alice).catch(e => { if (!/Network request failed|could not settle/.test(String(e?.message ?? e))) throw e; }));
      } else if (roll < 0.83) {
        mocks.offline = !mocks.offline;
      } else if (roll < 0.9) {
        // A signed-out device's late write to a record this iPhone may still be editing.
        const known = [...mocks.server.records.get(alice)?.values() ?? []];
        if (known.length) mocks.server.remoteEdit(alice, pick(known).id, { name: `Late ${step}` } as Partial<RecordData>);
      } else if (roll < 0.95) {
        await Promise.all(running.splice(0));
        vi.resetModules();
        repo = await load();
        await repo.openLedger(await repo.storedAccount() ?? repo.GUEST);
      } else {
        await Promise.all(running.splice(0));
      }
      await expectMirrorMatchesDisk();
    }
    await Promise.all(running.splice(0));
    mocks.offline = false; mocks.delay = async () => {};
    await repo.sync(alice);
    await expectMirrorMatchesDisk();
    expect(repo.ledgerSnapshot().pending).toBe(0);
    const server = mocks.server.records.get(alice)!;
    // Local equals server, record for record.
    for (const record of repo.ledgerSnapshot().records) expect(server.get(record.id)).toEqual(record);
    expect(server.size).toBe(repo.ledgerSnapshot().records.length);
    // This iPhone's last save is final on the server, unless it reached the server and a late write from a
    // signed-out device came after it. A late write made while the save was still queued never wins.
    const strip = ({ revision: _, ...content }: RecordData) => content;
    for (const [id, saved] of mine) {
      const writes = mocks.server.history.get(id)!;
      const mineAt = writes.findLastIndex(w => w.source === 'device' && JSON.stringify(strip(w.record)) === JSON.stringify(strip(saved)));
      expect(mineAt, `save of ${id} never reached the server`).toBeGreaterThanOrEqual(0);
      if (writes.at(-1)!.source === 'device') expect(strip(server.get(id)!)).toEqual(strip(saved));
      else expect(writes.slice(mineAt + 1).every(w => w.source === 'remote')).toBe(true);
    }
  });
});
