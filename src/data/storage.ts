import { openDatabaseAsync } from 'expo-sqlite';

export type Write = { key: string; value: string | null };
let ready: ReturnType<typeof openDatabaseAsync> | undefined;
async function database() {
  if (!ready) ready = (async () => {
    const db = await openDatabaseAsync('pouchy.db');
    await db.execAsync('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS entries (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL); PRAGMA user_version=1;');
    return db;
  })().catch(error => { ready = undefined; throw error; });
  return ready;
}
export async function readPrefix(prefix: string): Promise<Write[]> {
  const db = await database();
  return db.getAllAsync<Write>('SELECT key, value FROM entries WHERE substr(key, 1, ?) = ? ORDER BY key', prefix.length, prefix);
}
// Each exclusive transaction opens its own connection with no busy timeout, so overlapping writes
// (a rate cached while preferences save) fail with "database is locked". Run them one at a time.
let writing = Promise.resolve();
export function writeAtomic(writes: Write[]) {
  const result = writing.then(async () => {
    const db = await database();
    await db.withExclusiveTransactionAsync(async tx => {
      for (const { key, value } of writes) {
        if (value === null) await tx.runAsync('DELETE FROM entries WHERE key=?', key);
        else await tx.runAsync('INSERT INTO entries(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, value);
      }
    });
  });
  writing = result.catch(() => undefined);
  return result;
}
