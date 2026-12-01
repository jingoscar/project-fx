import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { prefsSchema, type Expense, type Rate, type Trip } from '../src/domain';
import { tripTint } from '../src/tint';
import { widgetSnapshot, widgetSources } from '../src/widget';

const trip: Trip = { kind: 'trip', id: '11111111-1111-4111-8111-111111111111', name: 'Japan', home: 'SGD', source: 'JPY', budget: '100000', start: '2026-10-05', end: '2026-10-12', completed: false, deleted: false, revision: 1, currencies: [], countries: ['jp'], budgets: {} };
const later: Trip = { ...trip, id: '22222222-2222-4222-8222-222222222222', name: 'Paris', source: 'EUR', countries: ['fr'], start: '2026-12-01', end: '2026-12-05' };
const expense: Expense = { kind: 'expense', id: '33333333-3333-4333-8333-333333333333', tripId: trip.id, amount: '1000', currency: 'JPY', homeAmount: '900', rate: null, fee: '0', actual: true, category: 'Food', name: 'Ramen', note: '', date: '2026-10-06', occurredAt: '2026-10-06T03:00:00.000Z', timezone: 'Asia/Tokyo', deleted: false, revision: 1, source: 'manual', review: false };
const rate: Rate = { source: 'JPY', home: 'SGD', value: '0.0089', provider: 'Frankfurter', date: '2026-10-07', fetchedAt: '2026-10-07T00:00:00.000Z' };
const build = (hideSpend: boolean, pro = true) => widgetSnapshot({
  records: [later, trip, expense], preferences: prefsSchema.parse({ activeTrip: trip.id, hideSpend, favorites: ['SGD', 'JPY', 'EUR'] }),
  pro, source: 'JPY', home: 'SGD', rates: [rate, null], today: '2026-10-07', now: new Date('2026-10-07T00:00:00Z'),
});

describe('widget snapshot', () => {
  it('keeps the widget source and owned Xcode target synchronized', () => {
    expect(readFileSync(new URL('../native-widget/PouchyWidget.swift', import.meta.url), 'utf8'))
      .toBe(readFileSync(new URL('../ios/PouchyWidget/PouchyWidget.swift', import.meta.url), 'utf8'));
  });
  it('offers the converter currency and favourites, never the home currency', () => {
    expect(widgetSources('JPY', 'SGD', ['SGD', 'JPY', 'EUR'])).toEqual(['JPY', 'EUR']);
  });
  it('passes the previous published rate only when it is older than the saved one', () => {
    const snapshot = (before: Rate) => widgetSnapshot({ records: [], preferences: prefsSchema.parse({}), pro: false, source: 'JPY', home: 'SGD',
      rates: [rate], previous: [before], today: '2026-10-07' }).pairs[0].previous;
    expect(snapshot({ ...rate, value: '0.0088', date: '2026-10-06' })).toBe('0.0088');
    expect(snapshot({ ...rate, value: '0.0088', date: '2026-10-07' })).toBeNull();
    expect(snapshot({ ...rate, home: 'USD', value: '0.0088', date: '2026-10-06' })).toBeNull();
  });
  it('carries saved rates and colours each pair by the trip that uses it', () => {
    expect(build(false).pairs).toEqual([
      { source: 'JPY', home: 'SGD', value: '0.0089', date: '2026-10-07', previous: null, tint: tripTint(trip) },
      { source: 'EUR', home: 'SGD', value: null, date: null, previous: null, tint: tripTint(later) },
    ]);
  });
  it('lists active trips first with their status and spend', () => {
    const [first, second] = build(false).trips;
    expect(first).toMatchObject({ id: trip.id, flags: ['jp'], status: 'Day 3 of 8', spend: 'SGD 9.00', categories: [{ name: 'Food', amount: 'SGD 9.00' }] });
    expect(build(false).flags.EUR).toBe('eu');
    expect(second).toMatchObject({ id: later.id, status: 'Starts in 55 days', stage: 'planned' });
  });
  it('totals the last seven days of everyday spending in the home currency, for Pro only', () => {
    const day = (id: string, date: string, homeAmount: string, home: 'SGD' | 'USD' = 'SGD') => ({ ...expense, id, tripId: null, date, homeAmount, rate: { ...rate, home } });
    const input = {
      records: [expense, day('44444444-4444-4444-8444-444444444444', '2026-10-07', '1250'), day('55555555-5555-4555-8555-555555555555', '2026-10-07', '250'),
        day('66666666-6666-4666-8666-666666666666', '2026-10-01', '999'), day('77777777-7777-4777-8777-777777777777', '2026-10-07', '500', 'USD'),
        day('88888888-8888-4888-8888-888888888888', '2026-09-30', '700')],
      preferences: prefsSchema.parse({}), pro: true, source: 'JPY' as const, home: 'SGD' as const, rates: [], today: '2026-10-07',
    };
    const snapshot = widgetSnapshot(input);
    expect(snapshot.everyday?.days.map(d => d.date)).toEqual(['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07']);
    expect(snapshot.everyday?.days[6]).toEqual({ date: '2026-10-07', value: 15, count: 2 });
    expect(snapshot.everyday?.days[0]).toMatchObject({ value: 9.99, count: 1 });
    expect(widgetSnapshot({ ...input, pro: false }).everyday).toBeNull();
  });
  it('drops every amount when trip spend is hidden, and Pro detail without Pro', () => {
    expect(build(true).trips[0]).toMatchObject({ name: 'Japan', spend: null, daily: null, categories: [] });
    expect(build(false, false).trips[0]).toMatchObject({ spend: 'SGD 9.00', daily: null, categories: [] });
  });
});
