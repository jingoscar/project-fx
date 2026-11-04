import { describe, expect, it, vi } from 'vitest';

// Like expo-sqlite: each exclusive transaction is its own connection, and an overlapping writer gets "database is locked".
const rows = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-sqlite', () => {
  let open = false;
  const tick = () => new Promise(resolve => setTimeout(resolve, 1));
  return {
    openDatabaseAsync: async () => ({
      execAsync: async () => undefined,
      withExclusiveTransactionAsync: async (task: (tx: unknown) => Promise<void>) => {
        if (open) throw new Error("Calling the 'execAsync' function has failed\n→ Caused by: database is locked");
        open = true;
        try {
          await task({ runAsync: async (sql: string, key: string, value?: string) => { await tick(); if (value === 'fail') throw new Error('disk I/O error'); if (sql.startsWith('DELETE')) rows.delete(key); else rows.set(key, value!); } });
        } finally { open = false; }
      },
    }),
  };
});
import { writeAtomic } from '../src/data/storage';

describe('writeAtomic', () => {
  it('runs overlapping writes one at a time instead of failing as locked', async () => {
    await Promise.all([
      writeAtomic([{ key: 'guest/preferences', value: '{"favorites":["JPY"]}' }]),
      writeAtomic([{ key: 'rate/JPY/SGD', value: '0.0088' }]),
      writeAtomic([{ key: 'guest/preferences', value: null }]),
    ]);
    expect([...rows.entries()]).toEqual([['rate/JPY/SGD', '0.0088']]);
  });
  it('keeps writing after a failed write', async () => {
    const failed = writeAtomic([{ key: 'bad', value: 'fail' }]);
    const after = writeAtomic([{ key: 'after', value: '1' }]);
    await expect(failed).rejects.toThrow('disk I/O error');
    await after;
    expect(rows.get('after')).toBe('1');
  });
});
