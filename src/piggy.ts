import Decimal from 'decimal.js';
import { formatDay, money, type Deposit, type Expense, type Piggy, type RecordData } from './domain';

export const activePiggies = (records: RecordData[]) =>
  records.filter((r): r is Piggy => r.kind === 'piggy' && !r.deleted).sort((a, b) => a.end.localeCompare(b.end) || a.name.localeCompare(b.name));

export interface PiggyEntry { id: string; source: 'deposit' | 'expense'; direction: 'in' | 'out'; amount: string; date: string; note: string }
// Withdrawals and uncounted deposits are deposit records; counted deposits are Everyday expenses linked by piggyId.
export function piggyEntries(records: RecordData[], piggy: Piggy) {
  const entries: PiggyEntry[] = [];
  let unvalued = 0;
  for (const r of records) {
    if (r.deleted) continue;
    if (r.kind === 'deposit' && r.piggyId === piggy.id) entries.push({ id: r.id, source: 'deposit', direction: r.direction, amount: r.amount, date: r.date, note: r.note });
    if (r.kind === 'expense' && r.piggyId === piggy.id) {
      const amount = r.currency === piggy.currency ? r.amount : r.homeAmount !== null && r.rate?.home === piggy.currency ? r.homeAmount : null;
      if (amount === null) unvalued++;
      else entries.push({ id: r.id, source: 'expense', direction: 'in', amount, date: r.date, note: r.note });
    }
  }
  return { entries: entries.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)), unvalued };
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
export function piggyStatus(piggy: Piggy, entries: PiggyEntry[], today: string) {
  const saved = entries.reduce((sum, e) => e.direction === 'in' ? sum.add(e.amount) : sum.sub(e.amount), new Decimal(0));
  const target = new Decimal(piggy.target);
  const remaining = Decimal.max(0, target.sub(saved));
  const length = days(piggy.start, piggy.end) + 1;
  const ended = today > piggy.end;
  const daysLeft = ended ? 0 : days(today > piggy.start ? today : piggy.start, piggy.end) + 1;
  const weeksLeft = Math.ceil(daysLeft / 7);
  const elapsed = Math.min(length, Math.max(0, days(piggy.start, today) + 1));
  // An even pace from start to end: where the balance "should" be today.
  const expected = target.mul(elapsed).div(length).toDecimalPlaces(0, Decimal.ROUND_DOWN);
  const reached = saved.gte(target);
  return {
    saved: saved.toFixed(0), remaining: remaining.toFixed(0), reached, ended, daysLeft, started: today >= piggy.start,
    progress: Math.max(0, Math.min(100, saved.div(target).mul(100).toNumber())),
    perWeek: !reached && weeksLeft > 0 ? remaining.div(weeksLeft).toDecimalPlaces(0, Decimal.ROUND_UP).toFixed(0) : null,
    behind: !reached && elapsed > 0 && saved.lt(expected) ? expected.sub(saved).toFixed(0) : null,
  };
}

const at = (date: string, hour: number, minute: number) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute);
};
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
// Upcoming reminder times between now and the piggybank's last day; none once the goal is met.
export function reminderTimes(piggy: Piggy, now: Date, limit: number) {
  const reminder = piggy.reminder;
  if (!reminder || limit <= 0) return [];
  const times: Date[] = [];
  const first = iso(now) > piggy.start ? iso(now) : piggy.start;
  for (let day = at(first, 12, 0); iso(day) <= piggy.end && times.length < limit; day.setDate(day.getDate() + 1)) {
    const matches = reminder.frequency === 'daily' || (reminder.frequency === 'weekly' ? day.getDay() + 1 === reminder.weekday : day.getDate() === reminder.day);
    const time = at(iso(day), reminder.hour, reminder.minute);
    if (matches && time > now) times.push(time);
  }
  return times;
}
export interface ReminderRequest { id: string; title: string; body: string; url: string; year: number; month: number; day: number; hour: number; minute: number }
// iOS keeps at most 64 pending local notifications per app, so only the soonest are scheduled; every app open tops them up.
export function reminderPlan(records: RecordData[], now: Date, cap = 48): ReminderRequest[] {
  const today = iso(now);
  return activePiggies(records).flatMap(piggy => {
    const status = piggyStatus(piggy, piggyEntries(records, piggy).entries, today);
    if (status.reached) return [];
    const body = status.perWeek ? `${money(status.remaining, piggy.currency)} to go by ${formatDay(piggy.end)}. About ${money(status.perWeek, piggy.currency)} a week keeps you on track.`
      : `${money(status.remaining, piggy.currency)} to go by ${formatDay(piggy.end)}.`;
    return reminderTimes(piggy, now, cap).map(time => ({ id: `pouchy-piggy-${piggy.id}-${time.getTime()}`, title: `Feed ${piggy.name}`, body, url: 'pouchy://everyday',
      year: time.getFullYear(), month: time.getMonth() + 1, day: time.getDate(), hour: time.getHours(), minute: time.getMinutes(), time: time.getTime() }));
  }).sort((a, b) => a.time - b.time).slice(0, cap).map(({ time: _, ...request }) => request);
}

export const piggyExpenses = (records: RecordData[], piggyId: string) =>
  records.filter((r): r is Expense => r.kind === 'expense' && !r.deleted && r.piggyId === piggyId);
export const piggyDeposits = (records: RecordData[], piggyId: string) =>
  records.filter((r): r is Deposit => r.kind === 'deposit' && !r.deleted && r.piggyId === piggyId);
