import { describe, expect, it } from 'vitest';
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
  it('offers the converter currency and favourites, never the home currency', () => {
    expect(widgetSources('JPY', 'SGD', ['SGD', 'JPY', 'EUR'])).toEqual(['JPY', 'EUR']);
  });
  it('carries saved rates and colours each pair by the trip that uses it', () => {
    expect(build(false).pairs).toEqual([
      { source: 'JPY', home: 'SGD', value: '0.0089', date: '2026-10-07', tint: tripTint(trip) },
      { source: 'EUR', home: 'SGD', value: null, date: null, tint: tripTint(later) },
    ]);
  });
  it('lists active trips first with their status and spend', () => {
    const [first, second] = build(false).trips;
    expect(first).toMatchObject({ id: trip.id, flags: ['jp'], status: 'Day 3 of 8', spend: 'SGD 9.00', categories: [{ name: 'Food', amount: 'SGD 9.00' }] });
    expect(build(false).flags.EUR).toBe('eu');
    expect(second).toMatchObject({ id: later.id, status: 'Starts in 55 days', stage: 'planned' });
  });
  it('drops every amount when trip spend is hidden, and Pro detail without Pro', () => {
    expect(build(true).trips[0]).toMatchObject({ name: 'Japan', spend: null, daily: null, categories: [] });
    expect(build(false, false).trips[0]).toMatchObject({ spend: 'SGD 9.00', daily: null, categories: [] });
  });
});
