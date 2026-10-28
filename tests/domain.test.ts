import { describe, expect, it } from 'vitest';
import { convert, csv, dateSchema, digits, money, parseAmount, parseLink, rateAge, total, tripDays, type Expense, type Rate, type Trip } from '../src/domain';

const rate: Rate = { source: 'JPY', home: 'SGD', value: '0.009', date: '2026-10-12', fetchedAt: '2026-10-12T00:00:00.000Z', provider: 'Frankfurter' };
const trip: Trip = { kind: 'trip', id: '11111111-1111-4111-8111-111111111111', name: 'Japan', home: 'SGD', source: 'JPY', budget: null, start: '2026-10-05', end: '2026-10-12', completed: false, deleted: false, revision: 1 };
export const expense: Expense = { kind: 'expense', id: '22222222-2222-4222-8222-222222222222', tripId: trip.id, revision: 1, deleted: false,
  amount: '2400', currency: 'JPY', homeAmount: '2160', rate, fee: '0', actual: false, category: 'Food', name: '=HYPERLINK("bad")', note: 'a,"b"\nc', date: '2026-10-12', occurredAt: '2026-10-12T00:00:00.000Z', timezone: 'Asia/Tokyo' };
describe('money contract', () => {
  it('honors zero, two and three minor-unit digits', () => {
    expect(digits('JPY')).toBe(0); expect(digits('USD')).toBe(2); expect(digits('KWD')).toBe(3);
    expect(parseAmount('1.234', 'KWD', 'en-US')).toBe('1234');
    expect(() => parseAmount('1.2', 'JPY')).toThrow();
  });
  it('converts decimal-exactly and rounds only the destination', () => {
    expect(convert('2400', 'JPY', 'SGD', rate, '0')).toBe('2160');
    expect(convert('2400', 'JPY', 'SGD', rate, '3')).toBe('2225');
    expect(convert('1', 'JPY', 'SGD', { ...rate, value: '0.005' }, '0')).toBe('1');
  });
  it('skips fees for identity and refuses unknown or mismatched rates', () => {
    expect(convert('2400', 'SGD', 'SGD', null, '25')).toBe('2400');
    expect(() => convert('1', 'JPY', 'SGD', null, '0')).toThrow();
    expect(() => convert('1', 'EUR', 'SGD', rate, '0')).toThrow();
    expect(() => convert('1', 'JPY', 'SGD', rate, '26')).toThrow();
  });
  it('validates localized input and rejects grouping/ambiguous input', () => {
    expect(parseAmount('12,34', 'EUR', 'de-DE')).toBe('1234');
    for (const input of ['1,234', '1e3', '-1', 'NaN', 'Infinity', '1234567890123', '1.234.50', '']) {
      expect(() => parseAmount(input, 'USD', 'en-US')).toThrow();
    }
    expect(money('99999999999999', 'SGD')).toBe('SGD 999,999,999,999.99');
  });
  it('retains saved totals, excludes deleted and unconverted expenses', () => {
    expect(total([expense, { ...expense, deleted: true }, { ...expense, homeAmount: null }])).toBe('2160');
    expect(total([{ ...expense, rate: { ...rate, value: '2' } }])).toBe('2160');
  });
  it('validates calendar dates and inclusive elapsed days', () => {
    expect(dateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(tripDays(trip, '2026-10-07')).toBe(3);
    expect(tripDays(trip, '2026-10-20')).toBe(8);
    expect(tripDays(trip, '2026-10-01')).toBe(1);
    expect(rateAge(rate, '2026-10-20')).toBe(8);
  });
  it('exports original and snapshot values with safe CSV escaping', () => {
    const output = csv(trip, [expense]);
    expect(output).toContain(`"'=HYPERLINK(""bad"")"`);
    expect(output).toContain('"21.60"');
    expect(output).toContain('"a,""b""\nc"');
  });
  it('only accepts PocketFX conversion deep links', () => {
    expect(parseLink('https://example.com/convert')).toBeNull();
    expect(parseLink(`pocketfx://convert?trip=${trip.id}&source=JPY`)).toEqual({ trip: trip.id, source: 'JPY' });
    expect(parseLink('pocketfx://convert?source=BAD&trip=bad')).toEqual({ trip: null, source: null });
  });
});
