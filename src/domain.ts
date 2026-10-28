import Decimal from 'decimal.js';
import { z } from 'zod';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export const currencyCodes = ['SGD', 'JPY', 'USD', 'EUR', 'GBP', 'AUD', 'THB', 'MYR', 'IDR', 'KRW', 'TWD', 'HKD', 'CNY', 'VND', 'CAD', 'CHF', 'NZD', 'INR', 'PHP', 'AED', 'SAR', 'KWD', 'BHD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'TRY', 'MXN', 'BRL', 'ZAR'] as const;
export const currencySchema = z.enum(currencyCodes);
export type Currency = z.infer<typeof currencySchema>;
export const currencyNames: Record<Currency, string> = {
  SGD: 'Singapore dollar', JPY: 'Japanese yen', USD: 'US dollar', EUR: 'Euro',
  GBP: 'British pound', AUD: 'Australian dollar', THB: 'Thai baht', MYR: 'Malaysian ringgit',
  IDR: 'Indonesian rupiah', KRW: 'South Korean won', TWD: 'Taiwan dollar', HKD: 'Hong Kong dollar',
  CNY: 'Chinese yuan', VND: 'Vietnamese dong', CAD: 'Canadian dollar', CHF: 'Swiss franc',
  NZD: 'New Zealand dollar', INR: 'Indian rupee', PHP: 'Philippine peso', AED: 'UAE dirham',
  SAR: 'Saudi riyal', KWD: 'Kuwaiti dinar', BHD: 'Bahraini dinar', SEK: 'Swedish krona',
  NOK: 'Norwegian krone', DKK: 'Danish krone', PLN: 'Polish zloty', CZK: 'Czech koruna',
  HUF: 'Hungarian forint', TRY: 'Turkish lira', MXN: 'Mexican peso', BRL: 'Brazilian real', ZAR: 'South African rand',
};
export const categories = ['Food', 'Transport', 'Stay', 'Experiences', 'Shopping', 'Other'] as const;
export const categorySchema = z.enum(categories);
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const time = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(time.getTime()) && time.toISOString().slice(0, 10) === value;
}, 'Enter a valid date as YYYY-MM-DD.');
const minorSchema = z.string().regex(/^\d{1,18}$/);
export const rateSchema = z.object({
  source: currencySchema, home: currencySchema,
  value: z.string().refine(v => /^\d+(\.\d+)?$/.test(v) && new Decimal(v).gt(0) && new Decimal(v).lte('1000000000'), 'Enter a positive rate, up to 1 billion.'),
  date: dateSchema, fetchedAt: z.string().datetime(), provider: z.enum(['Frankfurter', 'Manual', 'Identity']),
});
export type Rate = z.infer<typeof rateSchema>;
const common = { id: z.string().uuid(), revision: z.number().int().nonnegative(), deleted: z.boolean() };
export const tripSchema = z.object({
  ...common, kind: z.literal('trip'), name: z.string().trim().min(1).max(80),
  home: currencySchema, source: currencySchema, start: dateSchema, end: dateSchema,
  budget: minorSchema.nullable(), completed: z.boolean(),
}).refine(t => t.end >= t.start, 'End date must be on or after the start date.');
export type Trip = z.infer<typeof tripSchema>;
export const expenseSchema = z.object({
  ...common, kind: z.literal('expense'), tripId: z.string().uuid(),
  amount: minorSchema, currency: currencySchema, homeAmount: minorSchema.nullable(),
  rate: rateSchema.nullable(), fee: z.string().refine(v => /^\d+(\.\d+)?$/.test(v) && new Decimal(v).gte(0) && new Decimal(v).lte(25)),
  actual: z.boolean(), category: categorySchema, name: z.string().max(80), note: z.string().max(500),
  date: dateSchema, occurredAt: z.string().datetime(), timezone: z.string().max(100),
});
export type Expense = z.infer<typeof expenseSchema>;
export const recordSchema = z.union([tripSchema, expenseSchema]);
export type RecordData = Trip | Expense;
export const prefsSchema = z.object({
  home: currencySchema.default('SGD'), source: currencySchema.default('JPY'),
  activeTrip: z.string().uuid().nullable().default(null), onboarded: z.boolean().default(false),
  fee: z.string().default('0'), hideSpend: z.boolean().default(true),
  favorites: z.array(currencySchema).default(['SGD', 'JPY', 'USD', 'EUR']),
  lastCategory: categorySchema.default('Other'),
});
export type Preferences = z.infer<typeof prefsSchema>;

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function digits(currency: Currency) {
  if (currency === 'JPY' || currency === 'KRW' || currency === 'VND') return 0;
  if (currency === 'KWD' || currency === 'BHD') return 3;
  return 2;
}
export function separator(locale?: string) {
  // Hermes does not expose formatToParts on every supported iOS runtime.
  const formatted = new Intl.NumberFormat(locale, { useGrouping: false }).format(1.1);
  const decimal = formatted.match(/[.,\u066b]/)?.[0];
  if (!decimal) throw new Error('The device locale has an unsupported decimal separator.');
  return decimal;
}
export function parseAmount(input: string, currency: Currency, locale?: string) {
  const normalized = input.trim().replace(separator(locale), '.');
  const precision = digits(currency);
  if (!new RegExp(`^\\d{1,12}${precision ? `(\\.\\d{1,${precision}})?` : ''}$`).test(normalized)) {
    throw new Error(`Enter an amount with at most 12 digits and ${precision} decimal places. Do not paste grouping separators.`);
  }
  return new Decimal(normalized).mul(new Decimal(10).pow(precision)).toFixed(0);
}
export function major(minor: string, currency: Currency) {
  return new Decimal(minor).div(new Decimal(10).pow(digits(currency))).toFixed(digits(currency));
}
export function money(minor: string, currency: Currency) {
  // Keep the amount decimal-exact; formatting never converts the ledger to a float.
  const [whole, fraction] = major(minor, currency).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${currency} ${grouped}${fraction === undefined ? '' : `.${fraction}`}`;
}
export function convert(minor: string, currency: Currency, home: Currency, rate: Rate | null, fee: string) {
  if (currency === home) return minor;
  if (!rate || rate.source !== currency || rate.home !== home) throw new Error('A rate for this currency pair is required.');
  rateSchema.parse(rate);
  const markup = new Decimal(fee);
  if (!markup.isFinite() || markup.lt(0) || markup.gt(25)) throw new Error('Fee must be between 0 and 25 percent.');
  return new Decimal(major(minor, currency)).mul(rate.value).mul(markup.div(100).add(1))
    .mul(new Decimal(10).pow(digits(home))).toDecimalPlaces(0).toFixed(0);
}
export function total(expenses: Expense[]) {
  return expenses.filter(e => !e.deleted && e.homeAmount !== null)
    .reduce((sum, e) => sum.add(e.homeAmount!), new Decimal(0)).toFixed(0);
}
export function rateAge(rate: Rate, today = localDate()) {
  return Math.max(0, Math.floor((Date.parse(today) - Date.parse(rate.date)) / 86400000));
}
export function tripDays(trip: Trip, today = localDate()) {
  const end = trip.completed ? trip.end : [trip.end, today].sort()[0];
  return Math.max(1, Math.floor((Date.parse(end) - Date.parse(trip.start)) / 86400000) + 1);
}
export function csv(trip: Trip, expenses: Expense[]) {
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  return [
    ['Date', 'Name', 'Category', 'Currency', 'Amount', 'Home currency', 'Home amount', 'Rate', 'Rate date', 'Fee %', 'Actual charge', 'Note'],
    ...expenses.filter(e => !e.deleted).map(e => [e.date, e.name, e.category, e.currency, major(e.amount, e.currency), trip.home,
      e.homeAmount === null ? '' : major(e.homeAmount, trip.home), e.rate?.value ?? '', e.rate?.date ?? '', e.fee, String(e.actual), e.note]),
  ].map(row => row.map(cell).join(',')).join('\r\n');
}
export function parseLink(url: string): { trip: string | null; source: Currency | null } | null {
  const parsed = new URL(url);
  if (parsed.protocol !== 'pocketfx:' || parsed.hostname !== 'convert') return null;
  const trip = z.string().uuid().safeParse(parsed.searchParams.get('trip'));
  const source = currencySchema.safeParse(parsed.searchParams.get('source'));
  return { trip: trip.success ? trip.data : null, source: source.success ? source.data : null };
}
