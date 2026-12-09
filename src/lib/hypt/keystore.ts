import type { KeyFile } from "./keyfile";

/*
 * Encrypted maintainer keys kept in this browser's IndexedDB (database "hypt", store "keys", keyed by keyHash). Only the
 * encrypted key file is stored; the passphrase is never stored and the secret key exists in memory only while signing.
 * Clearing site data deletes the keys, which is why the publish page asks for a backup file first.
 */
const DB = "hypt";
const STORE = "keys";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "keyHash" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB is not available here."));
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed."));
  }).finally(() => db.close()) as Promise<T>;
}

export const listKeys = () => tx<KeyFile[]>("readonly", (s) => s.getAll() as IDBRequest<KeyFile[]>);
export const saveKey = (k: KeyFile) => tx("readwrite", (s) => s.put(k));
export const deleteKey = (keyHash: string) => tx("readwrite", (s) => s.delete(keyHash));
