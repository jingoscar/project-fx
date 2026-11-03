import { describe, expect, it } from 'vitest';
import { reportHtml } from '../src/report';
import type { Expense } from '../src/domain';

const expense: Expense = { kind: 'expense', id: '22222222-2222-4222-8222-222222222222', tripId: null, revision: 1, deleted: false,
  amount: '2400', currency: 'JPY', homeAmount: '2160', fee: '0', actual: false, category: 'Food', name: 'Ramen', note: '', date: '2026-10-12',
  rate: { source: 'JPY', home: 'SGD', value: '0.009', date: '2026-10-12', fetchedAt: '2026-10-12T00:00:00.000Z', provider: 'Frankfurter' },
  occurredAt: '2026-10-12T00:00:00.000Z', timezone: 'Asia/Tokyo', source: 'manual', review: false };

describe('PDF report', () => {
  it('escapes user text and totals only expenses valued in the home currency', () => {
    const html = reportHtml({ title: '<b>Trip</b>', subtitle: 'x', home: 'SGD', expenses: [
      { ...expense, name: '<script>' },
      { ...expense, id: '33333333-3333-4333-8333-333333333333', homeAmount: null },
      { ...expense, id: '44444444-4444-4444-8444-444444444444', deleted: true },
    ] });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&#60;b&#62;Trip&#60;/b&#62;');
    expect(html).toContain('2 purchases. 1 not counted');
    expect(html).toContain('Not converted');
    expect(html.match(/SGD\s?21\.60/g)?.length).toBeGreaterThan(0);
  });
  it('groups everyday spending by month', () => {
    const html = reportHtml({ title: 'Everyday', subtitle: '', home: 'SGD', monthly: true, expenses: [
      expense, { ...expense, id: '55555555-5555-4555-8555-555555555555', date: '2026-11-02' },
    ] });
    expect(html.match(/<h2>[^<]*2026 <span/g)?.length).toBe(2);
  });
});
