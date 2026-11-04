// Pure, so it runs under both Deno (the function) and Vitest.
export type Point = { date: string; rate: number };
export type Frequency = 'daily' | 'weekly';
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const format = (n: number) => new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 }).format(n);

// Daily alerts send only a newer observation than the last one sent (reference rates skip weekends and holidays).
export function alertMessage(source: string, home: string, frequency: Frequency, points: Point[], lastRate: string | null) {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted.at(-1);
  if (!latest || (frequency === 'daily' && lastRate && latest.date <= lastRate)) return null;
  const before = frequency === 'daily' ? sorted.at(-2) : sorted.findLast(p => p.date <= addDays(latest.date, -7));
  // Same scaling as the app's rate board: 1,000 JPY = 8.8 SGD reads better than 1 JPY = 0.0088 SGD.
  let unit = 1;
  while (latest.rate * unit < 1 && unit < 1e6) unit *= 10;
  let body = `${format(unit)} ${source} = ${format(latest.rate * unit)} ${home}`;
  if (before) {
    const change = (latest.rate - before.rate) / before.rate * 100;
    const shown = Math.abs(change).toFixed(2);
    const period = frequency === 'daily' ? 'since the previous rate' : 'over the week';
    body += shown === '0.00' ? `, unchanged ${period}.` : `, ${change > 0 ? 'up' : 'down'} ${shown}% ${period}.`;
  }
  return { title: `${source} to ${home}`, body, date: latest.date };
}
