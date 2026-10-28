import { z } from 'zod';
import { localDate, rateSchema, type Currency, type Rate } from '../domain';
import { readPrefix, writeAtomic } from '../data/storage';

const responseSchema = z.object({ date: z.string(), base: z.string(), quote: z.string(), rate: z.number().positive().finite() });
const key = (source: Currency, home: Currency, date?: string) => `rate/${source}/${home}/${date ?? 'latest'}`;
export async function cachedRate(source: Currency, home: Currency, date?: string): Promise<Rate | null> {
  if (source === home) return { source, home, value: '1', provider: 'Identity', date: date ?? localDate(), fetchedAt: new Date().toISOString() };
  const rows = await readPrefix(key(source, home, date));
  const exact = rows.find(r => r.key === key(source, home, date));
  return exact ? rateSchema.parse(JSON.parse(exact.value!)) : null;
}
export async function fetchRate(source: Currency, home: Currency, date?: string): Promise<Rate> {
  if (source === home) return (await cachedRate(source, home, date))!;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const result = await fetch(`https://api.frankfurter.dev/v2/rate/${source}/${home}${date ? `?date=${encodeURIComponent(date)}` : ''}`, { signal: controller.signal });
    if (!result.ok) throw new Error(`Reference rate unavailable (${result.status}). Use a saved or manual rate.`);
    const data = responseSchema.parse(await result.json());
    if (data.base !== source || data.quote !== home) throw new Error('Rate provider returned the wrong currency pair.');
    if (data.date > (date ?? localDate())) throw new Error('Rate provider returned a future observation.');
    const rate = rateSchema.parse({ source, home, value: String(data.rate), date: data.date, fetchedAt: new Date().toISOString(), provider: 'Frankfurter' });
    await writeAtomic([{ key: key(source, home, date), value: JSON.stringify(rate) }]);
    return rate;
  } finally {
    clearTimeout(timeout);
  }
}
