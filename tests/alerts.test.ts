import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const device = 'ab'.repeat(32);
// Etc/GMT-N is UTC+N. Pick zones where it is currently 9:xx and 13:xx, so the claim window can be tested without mocking now().
function zoneAt(hour: number) {
  for (let offset = -12; offset <= 14; offset++) {
    if ((new Date().getUTCHours() + offset + 24) % 24 === hour) return { zone: offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`, offset };
  }
  throw new Error('no zone');
}
const isMonday = (offset: number) => new Date(Date.now() + offset * 3600000).getUTCDay() === 1;
async function as(role: 'anon' | 'service_role') {
  await db.exec('reset role');
  await db.exec(`set role ${role}`);
}
beforeAll(async () => {
  // Matches Supabase: the service role bypasses row level security.
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  await db.exec(readFileSync(new URL('../supabase/migrations/202611030001_rate_alerts.sql', import.meta.url), 'utf8'));
}, 30000);
afterAll(() => db.close());
describe('rate alert RPCs', () => {
  it('lets the app set alerts but never read the table or claim', async () => {
    await as('anon');
    await db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, 'SGD', 'JPY', 'daily', 'Asia/Singapore']);
    await expect(db.query('select * from public.rate_alerts')).rejects.toThrow();
    await expect(db.query('select * from public.claim_rate_alerts()')).rejects.toThrow();
  });
  it('rejects bad input', async () => {
    await as('anon');
    await expect(db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, 'SGD', 'JPY', 'daily', 'Mars/Base'])).rejects.toThrow(/time zone/);
    await expect(db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, 'SGD', 'JPY', 'hourly', 'UTC'])).rejects.toThrow();
    await expect(db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, 'SGD', 'SGD', 'daily', 'UTC'])).rejects.toThrow();
    await expect(db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', ['not-a-token', 'SGD', 'JPY', 'daily', 'UTC'])).rejects.toThrow();
  });
  it('claims due alerts once, only inside the 9:00 window', async () => {
    const nine = zoneAt(9), one = zoneAt(13);
    await as('service_role');
    await db.exec('delete from public.rate_alerts');
    await as('anon');
    for (const [pair, frequency, zone] of [['EUR', 'daily', nine.zone], ['USD', 'weekly', nine.zone], ['GBP', 'daily', one.zone]]) {
      await db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, pair, 'SGD', frequency, zone]);
    }
    await as('service_role');
    // A 9:xx sign-up still gets today's alert.
    const claimed = (await db.query<{ source: string }>('select source from public.claim_rate_alerts() order by source')).rows.map(r => r.source);
    expect(claimed).toEqual(isMonday(nine.offset) ? ['EUR', 'USD'] : ['EUR']);
    expect((await db.query('select * from public.claim_rate_alerts()')).rows).toEqual([]);
  });
  it('updates frequency in place and removes one pair or the whole device', async () => {
    await as('anon');
    await db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, 'EUR', 'SGD', 'weekly', 'UTC']);
    await db.query('select public.remove_rate_alerts($1, $2, $3)', [device, 'USD', 'SGD']);
    await as('service_role');
    expect((await db.query('select source, frequency from public.rate_alerts order by source')).rows)
      .toEqual([{ source: 'EUR', frequency: 'weekly' }, { source: 'GBP', frequency: 'daily' }]);
    await as('anon');
    await db.query('select public.remove_rate_alerts($1)', [device]);
    await as('service_role');
    expect((await db.query('select * from public.rate_alerts')).rows).toEqual([]);
  });
  it('caps alerts per device', async () => {
    await as('anon');
    const codes = ['AUD', 'CAD', 'CHF', 'CNY', 'CZK', 'DKK', 'EUR', 'GBP', 'HKD', 'HUF', 'IDR', 'INR', 'JPY', 'KRW', 'MXN', 'MYR', 'NOK', 'NZD', 'PHP', 'PLN'];
    for (const code of codes) await db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, code, 'SGD', 'daily', 'UTC']);
    await expect(db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, 'THB', 'SGD', 'daily', 'UTC'])).rejects.toThrow(/Too many/);
    // Changing an existing alert is still allowed at the cap.
    await db.query('select public.set_rate_alert($1, $2, $3, $4, $5)', [device, 'AUD', 'SGD', 'weekly', 'UTC']);
  });
});
