import type { El } from '../shapes/types';

export interface View { x: number; y: number; zoom: number; grid: boolean }
export interface BoardRecord {
  id: string; name: string; createdAt: number; updatedAt: number; schemaVersion: 1;
  elements: El[]; view: View; sketch: boolean; thumbnail?: Blob;
}

let opening: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise((ok, fail) => {
    const req = indexedDB.open('handboard', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      const boards = db.createObjectStore('boards', { keyPath: 'id' });
      boards.createIndex('updatedAt', 'updatedAt');
      boards.createIndex('name', 'name');
      db.createObjectStore('settings', { keyPath: 'key' });
      db.createObjectStore('meta', { keyPath: 'key' }).put({ key: 'version', value: 1 });
    };
    req.onsuccess = () => {
      // Let a newer tab upgrade the database instead of blocking it.
      req.result.onversionchange = () => { req.result.close(); opening = null; };
      ok(req.result);
    };
    req.onerror = () => { opening = null; fail(req.error); };
  });
  return opening;
}

async function run<T>(store: string, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((ok, fail) => {
    const tx = db.transaction(store, mode);
    const req = op(tx.objectStore(store));
    // Resolve on commit, so a quota failure is not reported as saved.
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => fail(tx.error ?? req.error);
  });
}

export const getBoard = (id: string) => run<BoardRecord | undefined>('boards', 'readonly', (s) => s.get(id));
export const putBoard = (b: BoardRecord) => run('boards', 'readwrite', (s) => s.put(b));
export const deleteBoard = async (id: string) => {
  await run('settings', 'readwrite', (s) => s.delete(`log:${id}`));
  await run('settings', 'readwrite', (s) => s.delete(`script:${id}`));
  await run('boards', 'readwrite', (s) => s.delete(id));
};
export const listBoards = async () =>
  (await run<BoardRecord[]>('boards', 'readonly', (s) => s.index('updatedAt').getAll())).reverse();

export const getSetting = async <T>(key: string, fallback: T): Promise<T> => {
  const row = await run<{ value: T } | undefined>('settings', 'readonly', (s) => s.get(key));
  return row ? row.value : fallback;
};
export const setSetting = (key: string, value: unknown) => run('settings', 'readwrite', (s) => s.put({ key, value }));
export const removeSetting = (key: string) => run('settings', 'readwrite', (s) => s.delete(key));
export async function wipe() {
  for (const store of ['boards', 'settings', 'meta']) await run(store, 'readwrite', (s) => s.clear());
}
export const setMeta = (key: string, value: unknown) => run('meta', 'readwrite', (s) => s.put({ key, value }));
