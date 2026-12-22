/** Best-effort, bounded cache. Storage denial never prevents online queries. */
import { REVISION } from "./release";

export { REVISION };

const NAME = "sfp-era-carob-nc-only-v1";
const LIMIT = 40 * 1024 * 1024;
let opening: Promise<IDBDatabase | null> | undefined;
type Entry = { key: string; value: unknown; bytes: number; used: number };
function database() {
  opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("entries", { keyPath: "key" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}
export async function readCache<T>(key: string): Promise<T | undefined> {
  const db = await database();
  if (!db) return;
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction("entries", "readwrite");
      const store = tx.objectStore("entries");
      const req = store.get(`${REVISION}:${key}`);
      req.onsuccess = () => {
        const item = req.result as Entry | undefined;
        if (item) {
          item.used = Date.now();
          store.put(item);
        }
        resolve(item?.value as T | undefined);
      };
      req.onerror = () => resolve(undefined);
    });
  } catch {
    return;
  }
}
export async function writeCache(key: string, value: unknown, bytes: number) {
  const db = await database();
  if (!db || bytes > LIMIT) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction("entries", "readwrite");
      const store = tx.objectStore("entries");
      const request = store.getAll();
      request.onsuccess = () => {
        const fullKey = `${REVISION}:${key}`;
        const entries = (request.result as Entry[])
          .filter((x) => x.key !== fullKey)
          .sort((a, b) => a.used - b.used);
        let total = entries.reduce((n, x) => n + x.bytes, bytes);
        for (const item of entries) {
          if (total <= LIMIT) break;
          store.delete(item.key);
          total -= item.bytes;
        }
        store.put({ key: fullKey, value, bytes, used: Date.now() });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    /* Browsing still works when private mode or quota denies persistence. */
  }
}
