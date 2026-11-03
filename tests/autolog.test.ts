import { describe, expect, it } from 'vitest';
import { parseWalletAmount, possibleDuplicate, rememberMerchant, walletDraft, walletTrip, type InboxEntry } from '../src/autolog';
import { expenseSchema, prefsSchema, type Trip } from '../src/domain';

const trip: Trip = { kind: 'trip', id: '11111111-1111-4111-8111-111111111111', name: 'Japan', home: 'SGD', source: 'JPY', budget: null, start: '2026-10-05', end: '2026-10-12', completed: false, deleted: false, revision: 1, currencies: [], countries: [], budgets: {} };
const prefs = prefsSchema.parse({ home: 'SGD', fee: '1.5', merchantCategories: { 'lawson': 'Food' } });
const entry = (amount: string, at = '2026-10-06T03:00:00Z'): InboxEntry =>
  ({ id: '44444444-4444-4444-8444-444444444444', amount, merchant: ' Lawson ', at, timezone: 'Asia/Tokyo' });

describe('wallet amounts', () => {
  it('reads codes and unambiguous symbols', () => {
    expect(parseWalletAmount('S$12.50', ['USD'])).toEqual({ amount: '1250', currency: 'SGD' });
    expect(parseWalletAmount('US$3.00', ['SGD'])).toEqual({ amount: '300', currency: 'USD' });
    expect(parseWalletAmount('CA$4', ['AUD'])).toEqual({ amount: '400', currency: 'CAD' });
    expect(parseWalletAmount('1.234,50\u00a0€', ['SGD'])).toEqual({ amount: '123450', currency: 'EUR' });
    expect(parseWalletAmount('CHF 1\u2019234.50', ['SGD'])?.currency).toBe('CHF');
    expect(parseWalletAmount('THB 1,200', ['SGD'])).toEqual({ amount: '120000', currency: 'THB' });
    expect(parseWalletAmount('₹1,23,456.00', ['SGD'])).toEqual({ amount: '12345600', currency: 'INR' });
  });
  it('uses the trip to settle $ and ¥, and handles zero and three decimals', () => {
    expect(parseWalletAmount('$9.90', ['SGD'])?.currency).toBe('SGD');
    expect(parseWalletAmount('$9.90', ['EUR'])?.currency).toBe('USD');
    expect(parseWalletAmount('¥1,200', ['CNY'])).toEqual({ amount: '120000', currency: 'CNY' });
    expect(parseWalletAmount('¥1,200', ['SGD'])).toEqual({ amount: '1200', currency: 'JPY' });
    expect(parseWalletAmount('KWD 1.250', ['SGD'])).toEqual({ amount: '1250', currency: 'KWD' });
    expect(parseWalletAmount('12.50', ['GBP'])).toEqual({ amount: '1250', currency: 'GBP' });
  });
  it('skips refunds, zero and junk', () => {
    expect(parseWalletAmount('-$5.00', ['USD'])).toBeNull();
    expect(parseWalletAmount('\u2212$5.00', ['USD'])).toBeNull();
    expect(parseWalletAmount('$0.00', ['USD'])).toBeNull();
    expect(parseWalletAmount('Amount', ['USD'])).toBeNull();
  });
});

describe('wallet drafts', () => {
  it('lands in the open trip covering the date, else Everyday', () => {
    expect(walletTrip([trip], prefs, '2026-10-06')?.id).toBe(trip.id);
    expect(walletTrip([{ ...trip, completed: true }], prefs, '2026-10-06')).toBeNull();
    expect(walletTrip([trip], prefs, '2026-11-01')).toBeNull();
  });
  it('builds a reviewable expense that remembers the merchant category', () => {
    const draft = walletDraft(entry('¥1,200'), [trip], prefs)!;
    expect(draft.home).toBe('SGD');
    expect(expenseSchema.parse(draft.expense)).toMatchObject({ tripId: trip.id, amount: '1200', currency: 'JPY', fee: '1.5', category: 'Food', name: 'Lawson', source: 'wallet', review: true, homeAmount: null });
    const everyday = walletDraft(entry('$4.50', '2026-11-01T03:00:00Z'), [trip], prefs)!.expense;
    expect(everyday).toMatchObject({ tripId: null, currency: 'SGD', fee: '0' });
    expect(walletDraft(entry('-$4.50'), [trip], prefs)).toBeNull();
  });
  it('flags unreviewed lookalikes without touching them', () => {
    const draft = walletDraft(entry('¥1,200'), [trip], prefs)!.expense;
    const manual = { ...draft, id: '55555555-5555-4555-8555-555555555555', source: 'manual' as const, review: false };
    expect(possibleDuplicate(draft, [manual, draft])).toBe(true);
    expect(possibleDuplicate({ ...draft, review: false }, [manual, draft])).toBe(false);
    expect(possibleDuplicate(draft, [{ ...manual, deleted: true }, draft])).toBe(false);
  });
  it('keeps merchant memory bounded with the newest choice last', () => {
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`shop ${i}`, 'Other' as const]));
    const next = rememberMerchant(many, ' Shop 0 ', 'Food');
    expect(Object.keys(next)).toHaveLength(200);
    expect(Object.entries(next).at(-1)).toEqual(['shop 0', 'Food']);
    expect(rememberMerchant({}, '  ', 'Food')).toEqual({});
  });
});
