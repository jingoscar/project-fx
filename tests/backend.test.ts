import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const alice = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const bob = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const tripId = '11111111-1111-4111-8111-111111111111';
const trip = { kind: 'trip', id: tripId, name: 'Japan', home: 'SGD', source: 'JPY', start: '2026-10-05', end: '2026-10-12', budget: null, completed: false, deleted: false, revision: 1 };
// Each account signs in with its own live session unless a test passes a different one.
const sessions: Record<string, string> = { [alice]: 'a5e55100-0000-4000-8000-00000000000a', [bob]: 'b5e55100-0000-4000-8000-00000000000b' };
async function actor(id: string, session = sessions[id]) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: id, session_id: session })]);
  await db.exec('set role authenticated');
}
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create table auth.sessions(id uuid primary key, user_id uuid not null references auth.users);
    grant usage on schema auth to authenticated, anon;
    insert into auth.users values ('${alice}'), ('${bob}');
    insert into auth.sessions values ('${sessions[alice]}', '${alice}'), ('${sessions[bob]}', '${bob}');`);
  await db.exec(readFileSync(new URL('../supabase/migrations/202610120001_ledger.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../supabase/migrations/202610310001_everyday.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../supabase/migrations/202611100001_piggybanks.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../supabase/migrations/202612010001_single_device.sql', import.meta.url), 'utf8'));
}, 30000);
afterAll(() => db.close());
describe('Postgres ledger RPCs and isolation', () => {
  it('creates a trip and makes retries idempotent', async () => {
    await actor(alice);
    const args = ['33333333-3333-4333-8333-333333333333', 0, JSON.stringify(trip)];
    const first = await db.query<{ result: { conflict: boolean } }>('select public.apply_record($1,$2,$3::jsonb) result', args);
    expect(first.rows[0].result.conflict).toBe(false);
    expect((await db.query('select public.apply_record($1,$2,$3::jsonb) result', args)).rows).toEqual(first.rows);
  });
  it('denies direct writes and isolates reads between accounts', async () => {
    await actor(bob);
    expect((await db.query('select * from public.records')).rows).toEqual([]);
    await expect(db.query('insert into public.records values ($1,$2,1,$3::jsonb)', [bob, tripId, JSON.stringify(trip)])).rejects.toThrow();
  });
  it('rejects a foreign-owned parent trip', async () => {
    await actor(bob);
    await expect(db.query('select public.apply_record($1,0,$2::jsonb)', ['44444444-4444-4444-8444-444444444444', JSON.stringify({
      kind: 'expense', id: '55555555-5555-4555-8555-555555555555', tripId, revision: 1, deleted: false,
    })])).rejects.toThrow(/Trip missing/);
  });
  it('detects stale edits, returns change cursors and retains tombstones', async () => {
    await actor(alice);
    const stale = await db.query<{ result: { conflict: boolean } }>('select public.apply_record($1,0,$2::jsonb) result', ['66666666-6666-4666-8666-666666666666', JSON.stringify(trip)]);
    expect(stale.rows[0].result.conflict).toBe(true);
    await db.query('select public.apply_record($1,1,$2::jsonb)', ['77777777-7777-4777-8777-777777777777', JSON.stringify({ ...trip, deleted: true, revision: 2 })]);
    const feed = await db.query<{ result: { cursor: number; records: typeof trip[] } }>('select public.pull_records(0) result');
    expect(feed.rows[0].result.cursor).toBe(2);
    expect(feed.rows[0].result.records.at(-1)?.deleted).toBe(true);
    await actor(bob);
    expect((await db.query<{ result: { records: unknown[] } }>('select public.pull_records(0) result')).rows[0].result.records).toEqual([]);
  });
  it('accepts Everyday expenses and lets them move into a trip once', async () => {
    await actor(bob);
    const bobTrip = { ...trip, id: '88888888-8888-4888-8888-888888888888' };
    await db.query('select public.apply_record($1,0,$2::jsonb)', ['99999999-9999-4999-8999-999999999991', JSON.stringify(bobTrip)]);
    const expense = { kind: 'expense', id: '99999999-9999-4999-8999-999999999990', tripId: null, revision: 0, deleted: false, amount: '450', currency: 'SGD',
      homeAmount: '450', rate: { source: 'SGD', home: 'SGD', value: '1' }, fee: '0', actual: false, category: 'Food', name: 'Kopi', note: '', date: '2026-10-31', source: 'wallet', review: true };
    const apply = (op: string, revision: number, payload: object) => db.query('select public.apply_record($1,$2,$3::jsonb)', [op, revision, JSON.stringify(payload)]);
    await apply('99999999-9999-4999-8999-999999999992', 0, expense);
    await expect(apply('99999999-9999-4999-8999-999999999993', 1, { ...expense, source: 'bank' })).rejects.toThrow(/Invalid expense/);
    await apply('99999999-9999-4999-8999-999999999994', 1, { ...expense, tripId: bobTrip.id, review: false });
    await expect(apply('99999999-9999-4999-8999-999999999995', 2, expense)).rejects.toThrow(/cannot change trips/);
  });
  it('validates piggybanks, their deposits and counted spending, and keeps detached spending after deletion', async () => {
    await actor(alice);
    let op = 0;
    const apply = (revision: number, payload: object) => db.query('select public.apply_record($1,$2,$3::jsonb)',
      [`aaaaaaaa-0000-4000-8000-${String(++op).padStart(12, '0')}`, revision, JSON.stringify(payload)]);
    const piggy = { kind: 'piggy', id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', revision: 0, deleted: false, name: 'Bike', currency: 'SGD', target: '50000',
      start: '2026-11-01', end: '2026-12-31', counts: true, background: 'scene:beach', reminder: { frequency: 'weekly', hour: 9, minute: 0, weekday: 2, day: 1 } };
    await expect(apply(0, { ...piggy, target: '0' })).rejects.toThrow(/Invalid piggybank/);
    await expect(apply(0, { ...piggy, background: '../secret.jpg' })).rejects.toThrow(/Invalid piggybank/);
    await expect(apply(0, { ...piggy, reminder: { ...piggy.reminder, day: 31 } })).rejects.toThrow(/Invalid piggybank/);
    await apply(0, piggy);
    await expect(apply(1, { ...piggy, counts: false })).rejects.toThrow(/fixed at creation/);
    const deposit = { kind: 'deposit', id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', revision: 0, deleted: false, piggyId: piggy.id,
      direction: 'out', amount: '1000', date: '2026-11-10', note: '' };
    await expect(apply(0, { ...deposit, piggyId: tripId.replace('1111', '9999') })).rejects.toThrow(/Piggybank missing/);
    await expect(apply(0, { ...deposit, direction: 'sideways' })).rejects.toThrow(/Invalid deposit/);
    await apply(0, deposit);
    const counted = { kind: 'expense', id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', tripId: null, piggyId: piggy.id, revision: 0, deleted: false, amount: '2000', currency: 'SGD',
      homeAmount: '2000', rate: { source: 'SGD', home: 'SGD', value: '1' }, fee: '0', actual: true, category: 'Other', name: 'Bike', note: '', date: '2026-11-10', source: 'manual', review: false };
    await expect(apply(0, { ...counted, tripId })).rejects.toThrow(/belong to Everyday/);
    await apply(0, counted);
    // Deleting a piggybank: detach counted spending, delete deposits, then the piggybank.
    const { piggyId: _, ...detached } = counted;
    await apply(1, detached);
    await apply(1, { ...deposit, deleted: true });
    await apply(1, { ...piggy, deleted: true });
    await expect(apply(0, { ...deposit, id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1' })).rejects.toThrow(/Piggybank missing/);
    await apply(2, { ...detached, note: 'Still spending' });
    const feed = await db.query<{ result: { records: { kind: string }[] } }>('select public.pull_records(0) result');
    expect(feed.rows[0].result.records.map(r => r.kind)).toEqual(expect.arrayContaining(['piggy', 'deposit']));
  });
  it('rejects uploads and downloads from a signed-out session even with an unexpired token', async () => {
    const revoked = 'c0ffee00-0000-4000-8000-00000000000c';
    await actor(alice, revoked);
    await expect(db.query('select public.pull_records(0)')).rejects.toThrow(/Session revoked/);
    await expect(db.query('select public.apply_record($1,0,$2::jsonb)', ['12121212-1212-4212-8212-121212121212',
      JSON.stringify({ ...trip, id: '13131313-1313-4313-8313-131313131313' })])).rejects.toThrow(/Session revoked/);
    // Another account's live session id doesn't help either.
    await actor(alice, sessions[bob]);
    await expect(db.query('select public.pull_records(0)')).rejects.toThrow(/Session revoked/);
    await actor(alice);
    expect((await db.query<{ result: { cursor: number } }>('select public.pull_records(0) result')).rows[0].result.cursor).toBeGreaterThan(0);
  });
});
