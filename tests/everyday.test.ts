import { describe, expect, it } from 'vitest';
import { expenseSchema, prefsSchema, type Expense } from '../src/domain';
import { nextMonth, periodDays, periodLabel, periodOf, repeatActive, repeating, shiftPeriod, summarize } from '../src/everyday';

let n = 0;
const expense = (patch: Partial<Expense> = {}): Expense => expenseSchema.parse({
  kind: 'expense', id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, revision: 1, deleted: false, tripId: null,
  amount: '1000', currency: 'SGD', homeAmount: '1000', rate: null, fee: '0', actual: true, category: 'Food',
  name: '', note: '', date: '2026-11-05', occurredAt: '2026-11-05T10:00:00Z', timezone: 'Asia/Singapore', ...patch,
});
const settings = prefsSchema.parse({}).everyday;
const sgdRate = (home: string) => ({ source: 'SGD', home, value: '1', provider: 'Manual', date: '2026-11-01', fetchedAt: '2026-11-01T00:00:00Z' });

describe('Everyday periods', () => {
  it('uses calendar months on the 1st and payday months otherwise, across year ends and leap years', () => {
    expect(periodOf('2026-11-10', 1)).toEqual({ start: '2026-11-01', end: '2026-11-30' });
    expect(periodOf('2026-11-24', 25)).toEqual({ start: '2026-10-25', end: '2026-11-24' });
    expect(periodOf('2026-11-25', 25)).toEqual({ start: '2026-11-25', end: '2026-12-24' });
    expect(periodOf('2027-01-03', 25)).toEqual({ start: '2026-12-25', end: '2027-01-24' });
    expect(periodOf('2028-02-29', 1)).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(shiftPeriod(periodOf('2026-01-10', 1), -1, 1)).toEqual({ start: '2025-12-01', end: '2025-12-31' });
    expect(shiftPeriod(periodOf('2026-11-30', 28), 1, 28)).toEqual({ start: '2026-12-28', end: '2027-01-27' });
    expect(periodDays(periodOf('2026-02-10', 1))).toHaveLength(28);
    expect(periodDays(periodOf('2026-11-24', 25)).at(-1)).toBe('2026-11-24');
  });
  it('labels calendar months by name and payday periods by their dates', () => {
    expect(periodLabel(periodOf('2026-11-10', 1), 1, 'en-GB')).toBe('November 2026');
    expect(periodLabel(periodOf('2026-11-10', 25), 25, 'en-GB')).toBe('25 Oct \u2013 24 Nov');
  });
  it('rejects cycle days that some months do not have', () => {
    expect(() => prefsSchema.parse({ everyday: { cycle: 29 } })).toThrow();
    expect(prefsSchema.parse({}).everyday).toEqual({ setup: false, cycle: 1, budget: null, budgetCurrency: null, categories: [], background: null });
  });
});

describe('Everyday summary', () => {
  const period = periodOf('2026-11-10', 1);
  const base = { home: 'SGD' as const, period, cycle: 1, today: '2026-11-10', preferences: settings };
  it('totals the period, averages over elapsed days and compares with the same point last period', () => {
    const records = [expense({ date: '2026-11-02', homeAmount: '3000' }), expense({ date: '2026-11-10', homeAmount: '2000' }),
      expense({ date: '2026-10-09', homeAmount: '1500' }), expense({ date: '2026-10-11', homeAmount: '90000' })];
    const summary = summarize(records, base);
    expect(summary.spent).toBe('5000');
    expect(summary.elapsed).toBe(10);
    expect(summary.perDay).toBe('500');
    expect(summary.compare).toEqual({ before: '1500', delta: '3500' });
    expect(summary.days).toHaveLength(30);
    expect(summary.days[9]).toEqual({ date: '2026-11-10', future: false, spent: '2000' });
    expect(summary.days[10].future).toBe(true);
  });
  it('compares a finished period with the whole previous one and clamps to its shorter length', () => {
    const march = periodOf('2026-03-15', 1);
    const summary = summarize([expense({ date: '2026-03-31' }), expense({ date: '2026-02-28', homeAmount: '700' })],
      { ...base, period: march, today: '2026-11-10' });
    expect(summary.elapsed).toBe(31);
    expect(summary.compare).toEqual({ before: '700', delta: '300' });
  });
  it('has no comparison without earlier history and discloses other-currency and unconverted purchases', () => {
    const summary = summarize([expense({ homeAmount: null }), expense({ rate: sgdRate('GBP') as Expense['rate'] }), expense()], base);
    expect(summary.compare).toBeNull();
    expect(summary.spent).toBe('1000');
    expect(summary.missing).toBe(1);
    expect(summary.elsewhere).toBe(1);
    expect(summary.expenses).toHaveLength(3);
  });
  it('orders categories by the chosen favourites first, then by spend', () => {
    const records = [expense({ category: 'Shopping', homeAmount: '9000' }), expense({ category: 'Transport', homeAmount: '100' }), expense({ category: 'Food' })];
    expect(summarize(records, base).spread.map(x => x.category)).toEqual(['Shopping', 'Food', 'Transport']);
    expect(summarize(records, { ...base, preferences: { ...settings, categories: ['Transport'] } }).spread.map(x => x.category))
      .toEqual(['Transport', 'Shopping', 'Food']);
  });
  it('applies a budget only in the currency it was set in, including overspend and a zero budget', () => {
    const records = [expense({ homeAmount: '12000' })];
    expect(summarize(records, { ...base, preferences: { ...settings, budget: '10000', budgetCurrency: 'SGD' } }).budget)
      .toEqual({ budget: '10000', left: '-2000', used: 120 });
    expect(summarize(records, { ...base, preferences: { ...settings, budget: '0', budgetCurrency: 'SGD' } }).budget?.used).toBe(100);
    expect(summarize(records, { ...base, preferences: { ...settings, budget: '10000', budgetCurrency: 'USD' } }).budget).toBeNull();
  });
});

describe('repeating purchases', () => {
  it('follows the newest explicit mark per merchant and predicts a month after the latest purchase', () => {
    const records = [
      expense({ name: 'Netflix', date: '2026-09-03', repeat: true }),
      expense({ name: 'netflix ', date: '2026-10-03', homeAmount: '1898' }),
      expense({ name: 'Gym', date: '2026-10-31', repeat: true, homeAmount: '9000' }),
      expense({ name: 'Cafe', date: '2026-10-20' }),
      expense({ name: '', date: '2026-10-20', repeat: true }),
    ];
    expect(repeating(records, 'SGD').map(r => [r.name, r.due, r.amount])).toEqual([
      ['netflix ', '2026-11-03', '1898'], ['Gym', '2026-11-30', '9000'],
    ]);
    expect(repeatActive(records, 'NETFLIX')).toBe(true);
    expect(repeatActive(records, 'Cafe')).toBe(false);
    const stopped = [...records, expense({ name: 'Netflix', date: '2026-11-03', repeat: false })];
    expect(repeating(stopped, 'SGD').map(r => r.name)).toEqual(['Gym']);
    expect(repeatActive(stopped, 'Netflix')).toBe(false);
  });
  it('clamps month ends and rolls the year over', () => {
    expect(nextMonth('2026-01-31')).toBe('2026-02-28');
    expect(nextMonth('2028-01-31')).toBe('2028-02-29');
    expect(nextMonth('2026-12-15')).toBe('2027-01-15');
  });
  it('keeps the repeat mark through schema parsing and leaves it unset by default', () => {
    expect(expense().repeat).toBeUndefined();
    expect(expense({ repeat: false }).repeat).toBe(false);
  });
});
