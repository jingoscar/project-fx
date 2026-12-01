import Decimal from 'decimal.js';
import { categoryTotals, total, type Currency, type Expense, type Preferences, type RecordData } from './domain';
import { merchantKey } from './autolog';

export interface Period { start: string; end: string }
const iso = (y: number, month: number, day: number) => {
  const date = new Date(y, month, day);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const parts = (date: string) => date.split('-').map(Number) as [number, number, number];

export const everydayExpenses = (records: RecordData[]) =>
  records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.tripId === null);

// A period runs from the cycle day to the day before it next month: the 1st gives calendar months, the 25th payday months.
export function periodOf(date: string, cycle: number): Period {
  const [y, m, d] = parts(date);
  const month = d >= cycle ? m - 1 : m - 2;
  return { start: iso(y, month, cycle), end: iso(y, month + 1, cycle - 1) };
}
export function shiftPeriod(period: Period, by: number, cycle: number): Period {
  const [y, m] = parts(period.start);
  return periodOf(iso(y, m - 1 + by, cycle), cycle);
}
export function periodDays(period: Period) {
  const [y, m, d] = parts(period.start);
  const days: string[] = [];
  for (let i = 0; days.at(-1) !== period.end; i++) days.push(iso(y, m - 1, d + i));
  return days;
}
export function periodLabel(period: Period, cycle: number, locale?: string) {
  const [y, m, d] = parts(period.start);
  if (cycle === 1) return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
  const short = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const [ey, em, ed] = parts(period.end);
  return `${short.format(new Date(y, m - 1, d))} \u2013 ${short.format(new Date(ey, em - 1, ed))}`;
}

export function summarize(expenses: Expense[], { home, period, cycle, today, preferences }: {
  home: Currency; period: Period; cycle: number; today: string; preferences: Preferences['everyday'];
}) {
  const within = (p: Period, until = p.end) => expenses.filter(e => e.date >= p.start && e.date <= until);
  const valued = (list: Expense[]) => list.filter(e => (e.rate?.home ?? home) === home);
  const all = within(period);
  const counted = valued(all);
  const spent = total(counted);
  const days = periodDays(period).map(date => ({ date, future: date > today, spent: total(counted.filter(e => e.date === date)) }));
  const elapsed = Math.max(1, days.filter(day => !day.future).length);
  // Same point last period: the first `elapsed` days of it, so a half-finished month is never compared with a whole one.
  const previous = shiftPeriod(period, -1, cycle);
  const cutoff = periodDays(previous)[Math.min(elapsed, periodDays(previous).length) - 1];
  const before = total(valued(within(previous, cutoff)));
  const history = expenses.some(e => e.date < period.start);
  const order = (category: Expense['category']) => {
    const preferred = preferences.categories.indexOf(category);
    return preferred < 0 ? preferences.categories.length : preferred;
  };
  const spread = categoryTotals(counted).filter(x => x.spent !== '0')
    .sort((a, b) => order(a.category) - order(b.category) || new Decimal(b.spent).cmp(a.spent));
  const budget = preferences.budget !== null && preferences.budgetCurrency === home ? preferences.budget : null;
  return {
    expenses: all, spent, days, elapsed, spread,
    perDay: new Decimal(spent).div(elapsed).toDecimalPlaces(0).toFixed(0),
    missing: counted.filter(e => e.homeAmount === null).length,
    elsewhere: all.length - counted.length,
    compare: history ? { before, delta: new Decimal(spent).sub(before).toFixed(0) } : null,
    budget: budget === null ? null : { budget, left: new Decimal(budget).sub(spent).toFixed(0),
      used: new Decimal(budget).isZero() ? 100 : new Decimal(spent).div(budget).mul(100).toNumber() },
  };
}

// The same calendar day next month, clamped to the month's length (31 Jan becomes 28 or 29 Feb).
export function nextMonth(date: string) {
  const [y, m, d] = parts(date);
  return iso(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
}
const newestFirst = (a: Expense, b: Expense) => b.date.localeCompare(a.date) || b.occurredAt.localeCompare(a.occurredAt);
function series(expenses: Expense[]) {
  const groups = new Map<string, Expense[]>();
  for (const e of expenses) {
    const key = merchantKey(e.name);
    if (key) groups.set(key, [...groups.get(key) ?? [], e]);
  }
  return groups;
}
export function repeatActive(expenses: Expense[], name: string) {
  const items = series(expenses).get(merchantKey(name));
  return !!items?.sort(newestFirst).find(e => e.repeat !== undefined)?.repeat;
}
// A merchant repeats while its newest explicit mark is on; the next charge is a month after its latest purchase.
export function repeating(expenses: Expense[], home: Currency) {
  return [...series(expenses)].flatMap(([key, items]) => {
    items.sort(newestFirst);
    if (!items.find(e => e.repeat !== undefined)?.repeat) return [];
    const latest = items[0];
    return [{ key, id: latest.id, name: latest.name, category: latest.category, due: nextMonth(latest.date),
      amount: latest.homeAmount, home: latest.rate?.home ?? home }];
  }).sort((a, b) => a.due.localeCompare(b.due) || a.key.localeCompare(b.key));
}
