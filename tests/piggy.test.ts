import { describe, expect, it } from 'vitest';
import { depositSchema, expenseSchema, piggySchema, prefsSchema, recordSchema, type Expense, type Piggy } from '../src/domain';
import { activePiggies, piggyEntries, piggyStatus, reminderPlan, reminderTimes } from '../src/piggy';

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const piggy = (patch: Partial<Piggy> = {}): Piggy => piggySchema.parse({ kind: 'piggy', id: id(), revision: 1, deleted: false,
  name: 'Japan fund', currency: 'SGD', target: '100000', start: '2026-11-01', end: '2026-11-30', counts: false, reminder: null, ...patch });
const deposit = (piggyId: string, amount: string, direction: 'in' | 'out' = 'in', date = '2026-11-05') =>
  depositSchema.parse({ kind: 'deposit', id: id(), revision: 1, deleted: false, piggyId, direction, amount, date, note: '' });
const spent = (patch: Partial<Expense>): Expense => expenseSchema.parse({ kind: 'expense', id: id(), revision: 1, deleted: false, tripId: null,
  amount: '1000', currency: 'SGD', homeAmount: '1000', rate: null, fee: '0', actual: true, category: 'Other', name: 'Japan fund', note: '',
  date: '2026-11-05', occurredAt: '2026-11-05T00:00:00Z', timezone: 'Asia/Singapore', ...patch });

describe('piggybank records', () => {
  it('validates goals, dates, reminders and backgrounds, and syncs as its own record kind', () => {
    expect(() => piggy({ target: '0' })).toThrow();
    expect(() => piggy({ end: '2026-10-01' })).toThrow();
    expect(() => piggy({ reminder: { frequency: 'monthly', hour: 9, minute: 0, weekday: 2, day: 31 } })).toThrow();
    expect(() => piggy({ background: '../../etc/passwd' })).toThrow();
    expect(piggy({ background: 'scene:beach' }).background).toBe('scene:beach');
    expect(recordSchema.parse(piggy()).kind).toBe('piggy');
    expect(() => depositSchema.parse({ ...deposit(id(), '1'), amount: '0' })).toThrow();
    expect(prefsSchema.parse({}).everyday.background).toBeNull();
  });
  it('lists only live piggybanks, soonest deadline first', () => {
    const later = piggy({ end: '2026-12-31' }), sooner = piggy({ end: '2026-11-20' });
    expect(activePiggies([later, sooner, piggy({ deleted: true })]).map(p => p.id)).toEqual([sooner.id, later.id]);
  });
});

describe('piggybank balance and pace', () => {
  it('adds deposits and counted expenses, subtracts withdrawals and ignores other piggybanks and deleted entries', () => {
    const p = piggy({ counts: true });
    const records = [p, deposit(p.id, '20000'), deposit(p.id, '5000', 'out'), spent({ piggyId: p.id, amount: '10000', homeAmount: '10000' }),
      deposit(id(), '99999'), { ...deposit(p.id, '77777'), deleted: true },
      spent({ piggyId: p.id, currency: 'USD', amount: '500', homeAmount: '650', rate: { source: 'USD', home: 'EUR', value: '1.3', provider: 'Manual', date: '2026-11-05', fetchedAt: '2026-11-05T00:00:00Z' } })];
    const { entries, unvalued } = piggyEntries(records, p);
    expect(entries.map(e => [e.source, e.direction, e.amount])).toEqual(expect.arrayContaining([
      ['deposit', 'in', '20000'], ['deposit', 'out', '5000'], ['expense', 'in', '10000']]));
    expect(entries).toHaveLength(3);
    expect(unvalued).toBe(1);
    const status = piggyStatus(p, entries, '2026-11-10');
    expect(status).toMatchObject({ saved: '25000', remaining: '75000', reached: false, ended: false, daysLeft: 21, progress: 25 });
    // 21 days left = 3 weeks; 75000 / 3 = 25000. Even pace by day 10 of 30 is 33333.
    expect(status.perWeek).toBe('25000');
    expect(status.behind).toBe('8333');
  });
  it('rounds the weekly amount up so following it reaches the goal, and handles before start, reached and ended', () => {
    const p = piggy({ target: '10000', start: '2026-11-01', end: '2026-11-15' });
    expect(piggyStatus(p, [], '2026-11-10').perWeek).toBe('10000');
    expect(piggyStatus(p, [], '2026-11-01').perWeek).toBe('3334');
    expect(piggyStatus(piggy({ target: '10001', end: '2026-11-14' }), [], '2026-11-01').perWeek).toBe('5001');
    const early = piggyStatus(p, [], '2026-10-20');
    expect(early).toMatchObject({ started: false, daysLeft: 15, behind: null });
    const reached = piggyStatus(p, piggyEntries([deposit(p.id, '12000')], p).entries, '2026-11-10');
    expect(reached).toMatchObject({ reached: true, remaining: '0', perWeek: null, behind: null, progress: 100 });
    expect(piggyStatus(p, [], '2026-12-01')).toMatchObject({ ended: true, daysLeft: 0, perWeek: null });
  });
});

describe('piggybank reminders', () => {
  const now = new Date(2026, 10, 10, 9, 30);
  it('finds daily, weekly and monthly times after now and up to the last day', () => {
    const daily = piggy({ reminder: { frequency: 'daily', hour: 9, minute: 0, weekday: 1, day: 1 } });
    const times = reminderTimes(daily, now, 100);
    expect(times[0]).toEqual(new Date(2026, 10, 11, 9, 0));
    expect(times.at(-1)).toEqual(new Date(2026, 10, 30, 9, 0));
    expect(times).toHaveLength(20);
    const weekly = piggy({ reminder: { frequency: 'weekly', hour: 20, minute: 15, weekday: 6, day: 1 } });
    expect(reminderTimes(weekly, now, 100)).toEqual([13, 20, 27].map(d => new Date(2026, 10, d, 20, 15)));
    const monthly = piggy({ end: '2027-02-10', reminder: { frequency: 'monthly', hour: 8, minute: 0, weekday: 1, day: 10 } });
    expect(reminderTimes(monthly, now, 100)).toEqual([new Date(2026, 11, 10, 8), new Date(2027, 0, 10, 8), new Date(2027, 1, 10, 8)]);
    const later = piggy({ start: '2026-12-01', end: '2026-12-02', reminder: { frequency: 'daily', hour: 9, minute: 0, weekday: 1, day: 1 } });
    expect(reminderTimes(later, now, 100)).toEqual([new Date(2026, 11, 1, 9), new Date(2026, 11, 2, 9)]);
  });
  it('schedules the soonest across piggybanks within the cap, skips met goals, and links back to Everyday', () => {
    const a = piggy({ name: 'Bike', reminder: { frequency: 'daily', hour: 7, minute: 0, weekday: 1, day: 1 } });
    const b = piggy({ name: 'Gift', reminder: { frequency: 'daily', hour: 6, minute: 0, weekday: 1, day: 1 } });
    const met = piggy({ target: '100', reminder: { frequency: 'daily', hour: 5, minute: 0, weekday: 1, day: 1 } });
    const plan = reminderPlan([a, b, met, deposit(met.id, '100')], now, 5);
    expect(plan.map(r => [r.title, r.day, r.hour])).toEqual([['Feed Gift', 11, 6], ['Feed Bike', 11, 7], ['Feed Gift', 12, 6], ['Feed Bike', 12, 7], ['Feed Gift', 13, 6]]);
    expect(plan[0]).toMatchObject({ url: 'pouchy://everyday', year: 2026, month: 11, minute: 0 });
    expect(plan[0].body).toContain('1,000.00 to go');
    expect(new Set(plan.map(r => r.id)).size).toBe(5);
    expect(reminderPlan([piggy()], now)).toEqual([]);
  });
});
