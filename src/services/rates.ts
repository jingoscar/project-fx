import { z } from 'zod';
import { localDate, rateSchema, type Currency, type Rate } from '../domain';
import { readPrefix, writeAtomic } from '../data/storage';
import { ServiceError } from '../errors';

const responseSchema = z.object({ date: z.string(), base: z.string(), quote: z.string(), rate: z.number().positive().finite() });
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const key = (source: Currency, home: Currency, date?: string) => `rate/${source}/${home}/${date ?? 'latest'}`;
export async function cachedRate(source: Currency, home: Currency, date?: string): Promise<Rate | null> {
  if (source === home) return { source, home, value: '1', provider: 'Identity', date: date ?? localDate(), fetchedAt: new Date().toISOString() };
  const rows = await readPrefix(key(source, home, date));
  const exact = rows.find(r => r.key === key(source, home, date));
  return exact ? rateSchema.parse(JSON.parse(exact.value!)) : null;
}
const requests = new Map<string, Promise<Rate>>();
export function fetchRate(source: Currency, home: Currency, date?: string): Promise<Rate> {
  const id = key(source, home, date);
  let request = requests.get(id);
  if (!request) {
    request = requestRate(source, home, date).finally(() => requests.delete(id));
    requests.set(id, request);
  }
  return request;
}
async function requestRate(source: Currency, home: Currency, date?: string): Promise<Rate> {
  if (source === home) return (await cachedRate(source, home, date))!;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const result = await fetch(`https://api.frankfurter.dev/v2/rate/${source}/${home}${date ? `?date=${encodeURIComponent(date)}` : ''}`, { signal: controller.signal });
    if (!result.ok) throw new ServiceError(result.status);
    const data = responseSchema.parse(await result.json());
    if (data.base !== source || data.quote !== home) throw new Error('Rate provider returned the wrong currency pair.');
    // The provider dates rates in UTC, so travellers west of UTC can be a calendar day behind it.
    if (data.date > nextDay(date ?? localDate())) throw new Error('Rate provider returned a future observation.');
    const rate = rateSchema.parse({ source, home, value: String(data.rate), date: data.date, fetchedAt: new Date().toISOString(), provider: 'Frankfurter' });
    await writeAtomic([{ key: key(source, home, date), value: JSON.stringify(rate) }]);
    return rate;
  } finally {
    clearTimeout(timeout);
  }
}
export type RatePoint = { date: string; rate: number };
const historySchema = z.array(z.object({ date: z.string(), base: z.string(), quote: z.string(), rate: z.number().positive().finite() })).max(400);
const histories = new Map<string, Promise<RatePoint[]>>();
// Daily points for short ranges, weekly beyond six months; kept for the session only.
export function fetchHistory(source: Currency, home: Currency, days: number) {
  const from = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const id = `${source}/${home}/${days}/${localDate()}`;
  if (!histories.has(id)) histories.set(id, (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const result = await fetch(`https://api.frankfurter.dev/v2/rates?from=${from}&base=${source}&quotes=${home}${days > 190 ? '&group=week' : ''}`, { signal: controller.signal });
      if (!result.ok) throw new ServiceError(result.status);
      return historySchema.parse(await result.json()).filter(p => p.base === source && p.quote === home).map(({ date, rate }) => ({ date, rate }));
    } finally {
      clearTimeout(timeout);
    }
  })().catch(e => { histories.delete(id); throw e; }));
  return histories.get(id)!;
}
