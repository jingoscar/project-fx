export type Write = { key: string; value: string | null };
let ready: Promise<IDBDatabase> | undefined;
function database() {
  if (!ready) ready = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('pocketfx', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('entries', { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other PocketFX tabs to update storage.'));
  }).catch(error => { ready = undefined; throw error; });
  return ready;
}
export async function readPrefix(prefix: string): Promise<Write[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('entries', 'readonly');
    const request = tx.objectStore('entries').getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function writeAtomic(writes: Write[]) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('entries', 'readwrite');
    const store = tx.objectStore('entries');
    writes.forEach(({ key, value }) => value === null ? store.delete(key) : store.put({ key, value }));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Local save was cancelled.'));
  });
}
