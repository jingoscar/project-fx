import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const memory = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/data/storage', () => ({
  readPrefix: async (prefix: string) => [...memory].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => ({ key, value })),
  writeAtomic: async (rows: { key: string; value: string }[]) => rows.forEach(row => memory.set(row.key, row.value)),
}));
import { fetchHistory, fetchRate } from '../src/services/rates';
beforeEach(() => memory.clear());
afterEach(() => vi.unstubAllGlobals());
describe('rate request sharing', () => {
  it('shares matching in-flight quotes, but not historical dates', async () => {
    let finish!: (response: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
    vi.stubGlobal('fetch', fetch);
    const first = fetchRate('SGD', 'JPY'), second = fetchRate('SGD', 'JPY');
    expect(second).toBe(first);
    finish(Response.json({ base: 'SGD', quote: 'JPY', rate: 100, date: '2026-10-01' }));
    await first;
    fetch.mockResolvedValue(Response.json({ base: 'SGD', quote: 'JPY', rate: 99, date: '2026-09-01' }));
    await fetchRate('SGD', 'JPY', '2026-09-01');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('evicts failures so retry issues another quote/history request', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error('Offline'));
    vi.stubGlobal('fetch', fetch);
    await expect(fetchRate('USD', 'EUR')).rejects.toThrow();
    await expect(fetchRate('USD', 'EUR')).rejects.toThrow();
    await expect(fetchHistory('USD', 'EUR', 30)).rejects.toThrow();
    await expect(fetchHistory('USD', 'EUR', 30)).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
