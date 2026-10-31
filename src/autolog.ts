import Decimal from 'decimal.js';
import { z } from 'zod';
import { currencySchema, digits, localDate, outsideTrip, type Currency, type Expense, type Preferences, type RecordData, type Trip } from './domain';

// One Apple Pay purchase, as written by LogExpenseIntent into the App Group inbox.
export const inboxSchema = z.object({
  id: z.string().uuid(), amount: z.string().max(60), merchant: z.string().max(200).default(''),
  at: z.string().datetime({ offset: true }), timezone: z.string().max(100),
});
export type InboxEntry = z.infer<typeof inboxSchema>;

// Longest prefixes first: "US$" and "CA$" also contain "S$" and "A$".
const symbols: [string, Currency][] = [
  ['US$', 'USD'], ['CA$', 'CAD'], ['AU$', 'AUD'], ['MX$', 'MXN'], ['HK$', 'HKD'], ['NT$', 'TWD'], ['NZ$', 'NZD'],
  ['S$', 'SGD'], ['A$', 'AUD'], ['C$', 'CAD'], ['R$', 'BRL'], ['€', 'EUR'], ['£', 'GBP'], ['₩', 'KRW'], ['฿', 'THB'],
  ['₫', 'VND'], ['₹', 'INR'], ['₱', 'PHP'], ['₺', 'TRY'], ['zł', 'PLN'], ['Kč', 'CZK'], ['Ft', 'HUF'], ['RM', 'MYR'], ['Rp', 'IDR'],
];
const dollars: Currency[] = ['USD', 'SGD', 'AUD', 'CAD', 'NZD', 'HKD', 'TWD', 'MXN'];

// Wallet hands over a formatted string ("S$12.50", "1.234,50 €", "¥1,200"); `context` breaks ties for bare "$" and "¥".
export function parseWalletAmount(text: string, context: Currency[]): { amount: string; currency: Currency } | null {
  const clean = text.replace(/[\u00a0\u202f]/g, ' ').trim();
  if (/[-\u2212(]/.test(clean)) return null;
  const prefer = (pool: Currency[], fallback: Currency) => context.find(c => pool.includes(c)) ?? fallback;
  const code = clean.toUpperCase().match(/[A-Z]{3}/g)?.map(c => currencySchema.safeParse(c)).find(r => r.success)?.data;
  const currency = code ?? symbols.find(([symbol]) => clean.includes(symbol))?.[1]
    ?? (/[¥￥円元]/.test(clean) ? prefer(['JPY', 'CNY'], 'JPY') : clean.includes('$') ? prefer(dollars, 'USD') : context[0]);
  const number = clean.match(/\d[\d.,'\u2019\s]*/)?.[0].replace(/[\s'\u2019]/g, '').replace(/[.,]+$/, '');
  if (!currency || !number) return null;
  const last = Math.max(number.lastIndexOf('.'), number.lastIndexOf(','));
  const tail = number.slice(last + 1);
  const decimal = last >= 0 && (tail.length <= 2 || tail.length === 3 && digits(currency) === 3 && number.indexOf(number[last]) === last);
  const value = decimal ? `${number.slice(0, last).replace(/[.,]/g, '') || '0'}.${tail}` : number.replace(/[.,]/g, '');
  const minor = new Decimal(value).mul(new Decimal(10).pow(digits(currency))).toDecimalPlaces(0).toFixed(0);
  return /^\d{1,18}$/.test(minor) && minor !== '0' ? { amount: minor, currency } : null;
}

export const merchantKey = (name: string) => name.trim().toLowerCase();

// A purchase belongs to the open trip whose dates cover it, preferring the one in view; otherwise to Everyday.
export function walletTrip(records: RecordData[], preferences: Preferences, date: string) {
  const trips = records.filter((r): r is Trip => r.kind === 'trip' && !r.deleted && !r.completed && !outsideTrip(date, r));
  return trips.find(t => t.id === preferences.activeTrip) ?? trips[0] ?? null;
}

// The unconverted expense for an inbox entry; the caller adds the rate. Null when it isn't a purchase.
export function walletDraft(entry: InboxEntry, records: RecordData[], preferences: Preferences): { expense: Expense; home: Currency } | null {
  const date = localDate(new Date(entry.at));
  const trip = walletTrip(records, preferences, date);
  const home = trip?.home ?? preferences.home;
  const parsed = parseWalletAmount(entry.amount, trip ? [trip.source, home] : [home]);
  if (!parsed) return null;
  const name = entry.merchant.trim().slice(0, 80);
  return { home, expense: {
    kind: 'expense', id: entry.id.toLowerCase(), revision: 0, deleted: false, tripId: trip?.id ?? null,
    amount: parsed.amount, currency: parsed.currency, homeAmount: null, rate: null, fee: parsed.currency === home ? '0' : preferences.fee,
    actual: false, category: preferences.merchantCategories[merchantKey(name)] ?? 'Other', name, note: '', date,
    occurredAt: new Date(entry.at).toISOString(), timezone: entry.timezone, source: 'wallet', review: true,
  } };
}

// Flagged only while unreviewed; nothing is ever removed automatically.
export function possibleDuplicate(expense: Expense, records: RecordData[]) {
  return expense.review && records.some(r => r.kind === 'expense' && !r.deleted && r.id !== expense.id
    && r.amount === expense.amount && r.currency === expense.currency && r.date === expense.date);
}

// Remembers the last 200 merchants; the newest choice wins.
export function rememberMerchant(memory: Preferences['merchantCategories'], name: string, category: Expense['category']) {
  const key = merchantKey(name);
  if (!key) return memory;
  const { [key]: _, ...rest } = memory;
  return Object.fromEntries([...Object.entries(rest).slice(-199), [key, category]]);
}
