import { describe, expect, it } from 'vitest';
import { alertMessage } from '../supabase/functions/send-rate-alerts/message';

const week = [
  { date: '2026-10-26', rate: 110 }, { date: '2026-10-27', rate: 111 }, { date: '2026-10-28', rate: 112 },
  { date: '2026-10-29', rate: 112 }, { date: '2026-10-30', rate: 113 }, { date: '2026-11-02', rate: 115.26 },
];
describe('rate alert message', () => {
  it('reports the daily change against the previous observation', () => {
    expect(alertMessage('SGD', 'JPY', 'daily', week, '2026-10-30'))
      .toEqual({ title: 'SGD to JPY', body: '1 SGD = 115.26 JPY, up 2.00% since the previous rate.', date: '2026-11-02' });
  });
  it('skips a daily alert when there is no newer observation (weekends, holidays)', () => {
    expect(alertMessage('SGD', 'JPY', 'daily', week, '2026-11-02')).toBeNull();
    expect(alertMessage('SGD', 'JPY', 'daily', [], null)).toBeNull();
  });
  it('compares weekly alerts with the observation a week earlier, ignoring last sent', () => {
    expect(alertMessage('SGD', 'JPY', 'weekly', week, '2026-11-02')?.body).toBe('1 SGD = 115.26 JPY, up 4.78% over the week.');
  });
  it('scales small rates and handles no change or a single point', () => {
    expect(alertMessage('JPY', 'SGD', 'daily', [{ date: '2026-11-02', rate: 0.0088 }], null)?.body).toBe('1,000 JPY = 8.8 SGD');
    expect(alertMessage('EUR', 'SGD', 'daily', [{ date: '2026-10-30', rate: 1.5 }, { date: '2026-11-02', rate: 1.50001 }], null)?.body)
      .toBe('1 EUR = 1.5 SGD, unchanged since the previous rate.');
    expect(alertMessage('EUR', 'SGD', 'daily', [{ date: '2026-11-02', rate: 1.4 }, { date: '2026-10-30', rate: 1.5 }], null)?.body)
      .toBe('1 EUR = 1.4 SGD, down 6.67% since the previous rate.');
  });
});
