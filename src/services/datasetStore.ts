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
const KEY = 'snapshot-v1';

export interface CatalogSnapshot {
  savedAt: number;
  label: string;
  nodes: TitleNode[];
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
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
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
  });
}

export async function saveSnapshot(snapshot: CatalogSnapshot): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(snapshot, KEY);
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  } catch {
    db.close();
  }
}

export async function clearSnapshot(): Promise<void> {
  const db = await openDb();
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
