export type Bucket = 'psalms' | 'tunes' | 'meta';
const BUCKETS: readonly Bucket[] = ['psalms', 'tunes', 'meta'];
const DB_NAME = 'integrated-psalter-data-v1';

let dbPromise: Promise<IDBDatabase> | null = null;
const MEMORY_KEY = Symbol.for('integrated-psalter.data.memory');
const g = globalThis as unknown as Record<symbol, Record<Bucket, Map<string, string>> | undefined>;
const memory: Record<Bucket, Map<string, string>> = (g[MEMORY_KEY] ??= {
  psalms: new Map(),
  tunes: new Map(),
  meta: new Map(),
});

function hasIndexedDB(): boolean {
  return typeof globalThis.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = globalThis.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      for (const b of BUCKETS) {
        if (!req.result.objectStoreNames.contains(b)) {
          req.result.createObjectStore(b);
        }
      }
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        dbPromise = null;
      };
      resolve(req.result);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error(`Failed to open IndexedDB "${DB_NAME}"`));
    };
  });
  return dbPromise;
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function idbTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function storeGet(bucket: Bucket, key: string): Promise<string | undefined> {
  if (!hasIndexedDB()) return memory[bucket].get(key);
  const db = await openDb();
  const val = await idbReq(db.transaction(bucket, 'readonly').objectStore(bucket).get(key));
  return typeof val === 'string' ? val : undefined;
}

export async function storeSet(bucket: Bucket, key: string, value: string): Promise<void> {
  if (!hasIndexedDB()) {
    memory[bucket].set(key, value);
    return;
  }
  const db = await openDb();
  const tx = db.transaction(bucket, 'readwrite');
  tx.objectStore(bucket).put(value, key);
  await idbTx(tx);
}

export async function storeSetMany(
  bucket: Bucket,
  entries: Readonly<Record<string, string>>,
): Promise<void> {
  if (!hasIndexedDB()) {
    for (const [k, v] of Object.entries(entries)) memory[bucket].set(k, v);
    return;
  }
  const db = await openDb();
  const tx = db.transaction(bucket, 'readwrite');
  const store = tx.objectStore(bucket);
  for (const [k, v] of Object.entries(entries)) store.put(v, k);
  await idbTx(tx);
}

export async function storeDelete(bucket: Bucket, key: string): Promise<void> {
  if (!hasIndexedDB()) {
    memory[bucket].delete(key);
    return;
  }
  const db = await openDb();
  const tx = db.transaction(bucket, 'readwrite');
  tx.objectStore(bucket).delete(key);
  await idbTx(tx);
}

export async function storeKeys(bucket: Bucket): Promise<string[]> {
  if (!hasIndexedDB()) return [...memory[bucket].keys()];
  const db = await openDb();
  const raw = await idbReq(db.transaction(bucket, 'readonly').objectStore(bucket).getAllKeys());
  return raw.map(String);
}

export async function storeClear(bucket?: Bucket): Promise<void> {
  const targets = bucket ? [bucket] : BUCKETS;
  if (!hasIndexedDB()) {
    for (const b of targets) memory[b].clear();
    return;
  }
  const db = await openDb();
  const tx = db.transaction([...targets], 'readwrite');
  for (const b of targets) tx.objectStore(b).clear();
  await idbTx(tx);
}
