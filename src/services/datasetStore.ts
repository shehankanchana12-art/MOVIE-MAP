import type { TitleNode } from '../types';

/**
 * IndexedDB snapshot of the indexed catalogue.
 *
 * A full TMDB sweep is hundreds of requests, so the finished map is kept on the
 * device and reused for a day. localStorage is too small for this payload,
 * which is why the snapshot lives in IndexedDB instead of the page cache.
 */

const DB_NAME = 'cineverse';
const DB_VERSION = 1;
const STORE = 'catalog';
const KEY = 'snapshot-v6';

export interface CatalogSnapshot {
  savedAt: number;
  label: string;
  nodes: TitleNode[];
  /** A crawl that is still running; safe to show, and worth resuming. */
  partial?: boolean;
  /** Sweeps this crawl already finished, so a reload does not repeat them. */
  doneSweepIds?: string[];
}

/** Never let a blocked or slow IndexedDB request stall the catalogue. */
function withTimeout<T>(promise: Promise<T>, fallback: T, ms = 2500): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadSnapshot(): Promise<CatalogSnapshot | null> {
  const db = await withTimeout(openDb(), null);
  if (!db) return null;
  return withTimeout(new Promise<CatalogSnapshot | null>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(KEY);
      request.onsuccess = () => {
        const value = request.result as CatalogSnapshot | undefined;
        db.close();
        resolve(value && Array.isArray(value.nodes) && value.nodes.length > 0 ? value : null);
      };
      request.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  }), null);
}

export async function saveSnapshot(snapshot: CatalogSnapshot): Promise<void> {
  const db = await withTimeout(openDb(), null, 8000);
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(snapshot, KEY);
    await withTimeout(
      new Promise<void>((resolve) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      }),
      undefined,
      15000,
    );
    db.close();
  } catch {
    db.close();
  }
}

export async function clearSnapshot(): Promise<void> {
  const db = await withTimeout(openDb(), null);
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(KEY);
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  } catch {
    db.close();
  }
}
