import Decimal from 'decimal.js';
import { z } from 'zod';
import { countries, countryCodes, type CountryCode } from './data/world';
import { UserError } from './errors';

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
export const countrySchema = z.enum(countryCodes);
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
  currencies: z.array(currencySchema).max(currencyCodes.length).default([]),
  countries: z.array(countrySchema).max(60).default([]),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  // File name of an on-device photo; the image itself never syncs.
  background: z.string().regex(/^[\w-]+\.(jpe?g|png|heic)$/).optional(),
  // Pro: optional per-category budgets in the trip's home currency (minor units).
  budgets: z.partialRecord(categorySchema, minorSchema).default({}),
}).refine(t => t.end >= t.start, 'End date must be on or after the start date.');
export type Trip = z.infer<typeof tripSchema>;
export const expenseSchema = z.object({
  // null = the Everyday ledger, valued in the preferred home currency.
  ...common, kind: z.literal('expense'), tripId: z.string().uuid().nullable(),
  amount: minorSchema, currency: currencySchema, homeAmount: minorSchema.nullable(),
  // Fee estimates were removed; new expenses store '0'. Kept so older records, older app versions and the sync server still validate.
  rate: rateSchema.nullable(), fee: z.string().refine(v => /^\d+(\.\d+)?$/.test(v) && new Decimal(v).gte(0) && new Decimal(v).lte(25)),
  actual: z.boolean(), category: categorySchema, name: z.string().max(80), note: z.string().max(500),
  date: dateSchema, occurredAt: z.string().datetime(), timezone: z.string().max(100),
  source: z.enum(['manual', 'wallet']).default('manual'), review: z.boolean().default(false),
  // Everyday only. Unset means "no opinion"; the newest explicit mark for a merchant starts or stops its monthly series.
  repeat: z.boolean().optional(),
  // A deposit into a piggybank that counts as Everyday spending.
  piggyId: z.string().uuid().optional(),
});
export type Expense = z.infer<typeof expenseSchema>;
export const reminderSchema = z.object({
  frequency: z.enum(['daily', 'weekly', 'monthly']),
  hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59),
  // 1 = Sunday, matching Apple calendars; the 28th is the latest day every month has.
  weekday: z.number().int().min(1).max(7).default(2), day: z.number().int().min(1).max(28).default(1),
});
export type Reminder = z.infer<typeof reminderSchema>;
// A scene id, or the file name of an on-device photo (the image itself never syncs).
export const backgroundSchema = z.string().regex(/^(scene:[a-z]{1,20}|[\w-]+\.(jpe?g|png|heic))$/);
export const piggySchema = z.object({
  ...common, kind: z.literal('piggy'), name: z.string().trim().min(1).max(60),
  currency: currencySchema, target: minorSchema.refine(v => v !== '0' && !/^0/.test(v), 'Enter a goal above zero.'),
  start: dateSchema, end: dateSchema,
  // Fixed at creation: deposits are then saved as Everyday expenses linked by piggyId.
  counts: z.boolean(),
  background: backgroundSchema.optional(),
  reminder: reminderSchema.nullable().default(null),
}).refine(p => p.end >= p.start, 'The end date must be on or after the start date.');
export type Piggy = z.infer<typeof piggySchema>;
export const depositSchema = z.object({
  ...common, kind: z.literal('deposit'), piggyId: z.string().uuid(),
  direction: z.enum(['in', 'out']), amount: minorSchema.refine(v => !/^0+$/.test(v), 'Enter an amount above zero.'),
  date: dateSchema, note: z.string().max(200).default(''),
});
export type Deposit = z.infer<typeof depositSchema>;
export const recordSchema = z.union([tripSchema, expenseSchema, piggySchema, depositSchema]);
export type RecordData = Trip | Expense | Piggy | Deposit;
export const prefsSchema = z.object({
  home: currencySchema.default('SGD'),
  // Unset on a fresh install so Convert can ask instead of assuming a destination.
  source: currencySchema.optional(),
  activeTrip: z.string().uuid().nullable().default(null), onboarded: z.boolean().default(false),
  hideSpend: z.boolean().default(true),
  // Unset until first saved: starts as just the home currency, then only the user changes it.
  favorites: z.array(currencySchema).optional(),
  lastCategory: categorySchema.default('Other'),
  stamped: z.array(z.string()).default([]),
  ledger: z.enum(['trip', 'everyday']).default('trip'),
  autoLog: z.boolean().default(false),
  merchantCategories: z.record(z.string(), categorySchema).default({}),
  // Device-local Everyday setup. The cycle day stops at 28 so every month has it; the budget is ignored once home changes.
  everyday: z.object({
    setup: z.boolean().default(false),
    cycle: z.number().int().min(1).max(28).default(1),
    budget: minorSchema.nullable().default(null),
    budgetCurrency: currencySchema.nullable().default(null),
    categories: z.array(categorySchema).max(categories.length).default([]),
    background: backgroundSchema.nullable().default(null),
  }).default({ setup: false, cycle: 1, budget: null, budgetCurrency: null, categories: [], background: null }),
}).transform(p => ({ ...p, favorites: p.favorites ?? [p.home] }));
export type Preferences = z.infer<typeof prefsSchema>;

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
// Calendar dates are stored as YYYY-MM-DD and shown in pickers as local midnight, so no timezone can shift the day.
export function dateFromISO(value: string, fallback = new Date()) {
  if (!dateSchema.safeParse(value).success) return new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function clampDate(value: string, min?: string, max?: string) {
  if (min && value < min) return min;
  if (max && value > max) return max;
  return value;
}
export interface DateRange { start: string; end: string }
// Tap-tap range picking. A complete range restarts on the next tap; while waiting, only the start or a later day can end it.
export function pickRange(draft: { start: string; end: string | null }, day: string): { start: string; end: string | null } {
  if (draft.end !== null) return { start: day, end: null };
  return day < draft.start ? draft : { start: draft.start, end: day };
}
// Inclusive: a same-day range is one day.
export function spanDays(start: string, end: string) {
  return Math.max(1, Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000) + 1);
}
export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number);
  const next = new Date(y, m - 1 + delta, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}
// Six full weeks so the calendar never changes height between months. Blank cells are null.
export function monthGrid(month: string, firstWeekday = 0) {
  const [y, m] = month.split('-').map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() - firstWeekday + 7) % 7;
  const days = new Date(y, m, 0).getDate();
  return Array.from({ length: 42 }, (_, i) => {
    const day = i - lead + 1;
    return day >= 1 && day <= days ? `${month}-${String(day).padStart(2, '0')}` : null;
  });
}
// 0 = Sunday. Follows the locale's week where the runtime knows it, otherwise Sunday like the en-US calendar.
export function firstWeekday(locale?: string) {
  try {
    const info = (new Intl.Locale(locale ?? Intl.DateTimeFormat().resolvedOptions().locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number };
    });
    const day = (info.getWeekInfo?.() ?? info.weekInfo)?.firstDay;
    return day ? day % 7 : 0;
  } catch { return 0; }
}
// "12 Oct 2026", "12 – 20 Oct 2026", "28 Oct – 3 Nov 2026", "28 Dec 2026 – 3 Jan 2027", in the locale's own day-month order.
export function formatRange(start: string, end: string, locale?: string) {
  if (start === end) return formatDay(start, locale);
  const a = dateFromISO(start);
  const b = dateFromISO(end);
  if (a.getFullYear() !== b.getFullYear()) return `${formatDay(start, locale)} \u2013 ${formatDay(end, locale)}`;
  const opener = a.getMonth() === b.getMonth() ? { day: 'numeric' } as const : { day: 'numeric', month: 'short' } as const;
  return `${new Intl.DateTimeFormat(locale, opener).format(a)} \u2013 ${formatDay(end, locale)}`;
}
export function outsideTrip(date: string, trip: Pick<Trip, 'start' | 'end'>) {
  return date < trip.start || date > trip.end;
}
export function formatDay(value: string, locale?: string) {
  if (!dateSchema.safeParse(value).success) return value;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(dateFromISO(value));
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
  if (!decimal) throw new UserError('This device\u2019s number format isn\u2019t supported yet.');
  return decimal;
}
export function parseAmount(input: string, currency: Currency, locale?: string) {
  const normalized = input.trim().replace(separator(locale), '.');
  const precision = digits(currency);
  if (!new RegExp(`^\\d{1,12}${precision ? `(\\.\\d{1,${precision}})?` : ''}$`).test(normalized)) {
    throw new UserError(`Enter an amount with at most 12 digits and ${precision} decimal places. Do not paste grouping separators.`);
  }
  return new Decimal(normalized).mul(new Decimal(10).pow(precision)).toFixed(0);
}
export function major(minor: string, currency: Currency) {
  return new Decimal(minor).div(new Decimal(10).pow(digits(currency))).toFixed(digits(currency));
}
export function money(minor: string, currency: Currency, options: FormatOptions = {}) {
  return `${currency} ${amount(minor, currency, options)}`;
}
type FormatOptions = { compact?: boolean; locale?: string };
const formats = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: string | undefined, options: Intl.NumberFormatOptions) {
  const key = `${locale ?? ''}${JSON.stringify(options)}`;
  if (!formats.has(key)) formats.set(key, new Intl.NumberFormat(locale, options));
  return formats.get(key)!;
}
// The digits come from the exact decimal string; Intl only supplies the device's grouping and decimal mark.
export function amount(minor: string, currency: Currency, { compact = false, locale }: FormatOptions = {}) {
  const exact = major(minor, currency);
  const size = Math.abs(Number(exact));
  if (compact && size >= 10000) {
    const [scale, suffix] = size >= 999_950_000 ? [1e9, 'B'] : size >= 999_950 ? [1e6, 'M'] : [1e3, 'K'];
    return `${numberFormat(locale, { maximumFractionDigits: 1 }).format(Number(exact) / scale)}${suffix}`;
  }
  const [whole, fraction] = exact.split('.');
  // shortcut: whole parts past 2^53 skip locale grouping; unreachable for 12-digit typed amounts and realistic totals.
  const grouped = Number.isSafeInteger(Number(whole)) ? numberFormat(locale, { maximumFractionDigits: 0 }).format(Number(whole)) : whole;
  return fraction === undefined ? grouped : `${grouped}${separator(locale)}${fraction}`;
}
// Board-style quote: scales the base unit by 10s until the figure reads at a glance (100 JPY = 2.574, not 1 JPY = 0.02574).
export function boardRate(value: string, locale?: string) {
  const rate = Number(value);
  let unit = 1;
  while (rate * unit < 1 && unit < 1e6) unit *= 10;
  const quoted = rate * unit;
  return {
    unit: numberFormat(locale, {}).format(unit),
    value: numberFormat(locale, { maximumFractionDigits: quoted >= 100 ? 0 : quoted >= 10 ? 2 : 3 }).format(quoted),
  };
}
export function rateText(rate: Pick<Rate, 'source' | 'home' | 'value'>, locale?: string) {
  return `1 ${rate.source} = ${numberFormat(locale, { maximumSignificantDigits: 5 }).format(Number(rate.value))} ${rate.home}`;
}
// Groups the whole part of a typed amount for display; the decimal mark and fraction stay exactly as typed.
export function groupTyped(input: string, locale?: string) {
  const decimal = separator(locale);
  const [whole, ...rest] = input.split(decimal);
  const grouped = /^\d{1,15}$/.test(whole) ? latin(numberFormat(locale, { maximumFractionDigits: 0 }).format(Number(whole))) : whole;
  return rest.length ? `${grouped}${decimal}${rest.join(decimal)}` : grouped;
}
export function ungroupTyped(input: string, locale?: string) {
  const decimal = separator(locale);
  return [...latin(input)].filter(ch => /\d/.test(ch) || ch === decimal).join('');
}
// The keypad types 0-9, so displayed input keeps Latin digits even where the locale writes Arabic-Indic ones.
const latin = (text: string) => text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) & 0xf));
export function convert(minor: string, currency: Currency, home: Currency, rate: Rate | null) {
  if (currency === home) return minor;
  if (!rate || rate.source !== currency || rate.home !== home) throw new UserError('A rate for this currency pair is required.');
  rateSchema.parse(rate);
  return new Decimal(major(minor, currency)).mul(rate.value)
    .mul(new Decimal(10).pow(digits(home))).toDecimalPlaces(0).toFixed(0);
}
// The reverse question (what does this much home money buy abroad?) answered with the same foreign-to-home rate.
export function convertBack(minor: string, home: Currency, foreign: Currency, rate: Rate | null) {
  if (home === foreign) return minor;
  if (!rate || rate.source !== foreign || rate.home !== home) throw new UserError('A rate for this currency pair is required.');
  rateSchema.parse(rate);
  return new Decimal(major(minor, home)).div(rate.value)
    .mul(new Decimal(10).pow(digits(foreign))).toDecimalPlaces(0).toFixed(0);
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
export function finishDate(trip: Trip, today = localDate()) {
  return trip.end < today ? trip.end : today < trip.start ? trip.start : today;
}
export function tripCurrencies(trip: Trip): Currency[] {
  return [...new Set([trip.source, ...trip.currencies])];
}
export function countryCurrencies(code: CountryCode): Currency[] {
  return countries[code].currencies.flatMap(c => {
    const parsed = currencySchema.safeParse(c);
    return parsed.success ? [parsed.data] : [];
  });
}
const soleCountry = new Map(currencyCodes.map(currency => {
  const users = countryCodes.filter(code => countries[code].currencies[0] === currency);
  return [currency, users.length === 1 ? users[0] : null];
}));
export function currencyCountry(currency: Currency) {
  return soleCountry.get(currency) ?? null;
}
export const currencyFlags: Record<Currency, CountryCode | 'eu'> = {
  SGD: 'sg', JPY: 'jp', USD: 'us', EUR: 'eu', GBP: 'gb', AUD: 'au', THB: 'th', MYR: 'my', IDR: 'id', KRW: 'kr', TWD: 'tw',
  HKD: 'hk', CNY: 'cn', VND: 'vn', CAD: 'ca', CHF: 'ch', NZD: 'nz', INR: 'in', PHP: 'ph', AED: 'ae', SAR: 'sa', KWD: 'kw',
  BHD: 'bh', SEK: 'se', NOK: 'no', DKK: 'dk', PLN: 'pl', CZK: 'cz', HUF: 'hu', TRY: 'tr', MXN: 'mx', BRL: 'br', ZAR: 'za',
};
export function tripCountries(trip: Trip): CountryCode[] {
  if (trip.countries.length) return trip.countries;
  const sole = currencyCountry(trip.source);
  return sole ? [sole] : [];
}
export type TripStage = 'visited' | 'active' | 'planned';
export function tripStage(trip: Trip, today = localDate()): TripStage {
  return trip.completed ? 'visited' : trip.start > today ? 'planned' : 'active';
}
// Free covers three trips in total. Only creating a new trip is gated: existing trips are never locked.
export const freeTripLimit = 3;
export function tripCount(records: RecordData[]) {
  return records.filter(r => r.kind === 'trip' && !r.deleted).length;
}
export function canCreateTrip(records: RecordData[], pro: boolean) {
  return pro || tripCount(records) < freeTripLimit;
}
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);
export type PaceStatus = 'upcoming' | 'steady' | 'fast' | 'over';
export type Pace = { remaining: string; daysLeft: number; daily: string | null; expected: string; status: PaceStatus };
// Budget pacing: how much is left per day (today included) and whether spending runs ahead of an even daily plan.
export function pace(trip: Trip, spent: string, today = localDate()): Pace | null {
  if (trip.budget === null) return null;
  const length = dayDiff(trip.start, trip.end) + 1;
  const elapsed = trip.completed ? length : Math.min(length, Math.max(0, dayDiff(trip.start, today) + 1));
  const daysLeft = trip.completed ? 0 : today < trip.start ? length : Math.max(0, dayDiff(today, trip.end) + 1);
  const budget = new Decimal(trip.budget);
  const remaining = budget.sub(spent);
  const expected = budget.mul(elapsed).div(length).toDecimalPlaces(0, Decimal.ROUND_DOWN);
  const status: PaceStatus = remaining.lt(0) ? 'over' : elapsed === 0 ? 'upcoming' : new Decimal(spent).gt(expected) ? 'fast' : 'steady';
  const daily = daysLeft > 0 ? Decimal.max(0, remaining).div(daysLeft).toDecimalPlaces(0, Decimal.ROUND_DOWN).toFixed(0) : null;
  return { remaining: remaining.toFixed(0), daysLeft, daily, expected: expected.toFixed(0), status };
}
export function categoryTotals(expenses: Expense[]) {
  return categories.map(category => ({ category, spent: total(expenses.filter(e => e.category === category)) }));
}
function mrzValue(char: string) {
  if (char === '<') return 0;
  return /\d/.test(char) ? Number(char) : char.charCodeAt(0) - 55;
}
export function mrzCheck(field: string) {
  return String([...field].reduce((sum, char, i) => sum + mrzValue(char) * [7, 3, 1][i % 3], 0) % 10);
}
function mrzField(text: string, length: number) {
  return text.toUpperCase().replace(/[^A-Z0-9]+/g, '<').slice(0, length).padEnd(length, '<');
}
export function mrz({ nation, document, issued, expires, personal }: { nation: string; document: string; issued: string; expires: string; personal: string }) {
  const yymmdd = (date: string) => date.slice(2).replaceAll('-', '');
  const doc = mrzField(document, 9);
  const born = yymmdd(issued);
  const until = yymmdd(expires);
  const extra = mrzField(personal, 14);
  const docPart = doc + mrzCheck(doc);
  const bornPart = born + mrzCheck(born);
  const untilPart = until + mrzCheck(until);
  const extraPart = extra + mrzCheck(extra);
  const nationCode = mrzField(nation, 3);
  return [
    `P<${nationCode}POUCHY<<TRAVELLER`.padEnd(44, '<'),
    `${docPart}${nationCode}${bornPart}<${untilPart}${extraPart}${mrzCheck(docPart + bornPart + untilPart + extraPart)}`,
  ];
}
export function csv(ledger: Pick<Trip, 'home'>, expenses: Expense[]) {
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  return [
    ['Date', 'Name', 'Category', 'Currency', 'Amount', 'Home currency', 'Home amount', 'Rate', 'Rate date', 'Actual charge', 'Note'],
    ...expenses.filter(e => !e.deleted).map(e => {
      const home = e.rate?.home ?? ledger.home;
      return [e.date, e.name, e.category, e.currency, major(e.amount, e.currency), home,
        e.homeAmount === null ? '' : major(e.homeAmount, home), e.rate?.value ?? '', e.rate?.date ?? '', String(e.actual), e.note];
    }),
  ].map(row => row.map(cell).join(',')).join('\r\n');
}
// Asking the provider for the day before an observation returns the previous published rate (Friday's on a Monday).
export function dayBefore(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
}
export type Trend = { direction: 'up' | 'down' | 'flat'; percent: string };
// Latest reference rate against the previous published one. Null when there is nothing fair to compare: a rate you
// typed in, the same currency, or a "previous" rate that isn't older.
export function rateTrend(latest: Rate | null, previous: Rate | null): Trend | null {
  if (!latest || !previous || latest.provider === 'Manual' || latest.provider === 'Identity') return null;
  if (previous.source !== latest.source || previous.home !== latest.home || previous.date >= latest.date) return null;
  const change = new Decimal(latest.value).div(previous.value).sub(1).mul(100);
  return { direction: change.gt(0) ? 'up' : change.lt(0) ? 'down' : 'flat', percent: change.abs().toFixed(2) };
}
// The arrow alone carries no words, so screen readers get the direction and size of the change.
export function trendLabel(trend: Trend | null) {
  if (!trend) return 'No earlier rate to compare';
  if (trend.direction === 'flat') return 'Unchanged since the previous rate';
  return `${trend.direction === 'up' ? 'Up' : 'Down'} ${trend.percent === '0.00' ? 'less than 0.01' : trend.percent}% since the previous rate`;
}
export type AlertFrequency = 'daily' | 'weekly';
// When the first alert should arrive, mirroring claim_rate_alerts: the hourly run at :05 sends 9:00 to 11:59 local, and a
// sign-up from noon counts as already sent today. Weekly ones go out on Mondays.
export function firstAlert(frequency: AlertFrequency, now: Date) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const monday = now.getDay() === 1;
  if (frequency === 'daily' || monday) {
    if (minutes < 9 * 60) return 'today around 9:00';
    if (minutes < 11 * 60 + 5) return 'within the hour';
  }
  if (frequency === 'daily' || now.getDay() === 0) return 'tomorrow around 9:00';
  return now.getDay() === 1 ? 'next Monday around 9:00' : 'Monday around 9:00';
}
export function parseLink(url: string): { screen: 'convert' | 'trip' | 'logged' | 'everyday'; trip: string | null; source: Currency | null; home: Currency | null; expense: string | null } | null {
  const parsed = new URL(url);
  if (parsed.protocol !== 'pouchy:' || !(['convert', 'trip', 'logged', 'everyday'] as const).includes(parsed.hostname as never)) return null;
  const trip = z.string().uuid().safeParse(parsed.searchParams.get('trip'));
  const source = currencySchema.safeParse(parsed.searchParams.get('source'));
  const home = currencySchema.safeParse(parsed.searchParams.get('home'));
  const expense = z.string().uuid().safeParse(parsed.searchParams.get('expense'));
  return { screen: parsed.hostname as 'convert' | 'trip' | 'logged' | 'everyday', trip: trip.success ? trip.data : null, source: source.success ? source.data : null,
    home: home.success ? home.data : null, expense: expense.success ? expense.data.toLowerCase() : null };
}
