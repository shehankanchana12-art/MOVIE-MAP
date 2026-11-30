/** Two-tier cache (memory + localStorage) used by the TMDB / OMDb services. */

const PREFIX = 'cineverse.cache.v1.';
const memory = new Map<string, { at: number; ttl: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

function storage(): Storage | null {
  try {
    const testKey = `${PREFIX}__probe__`;
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return window.localStorage;
  } catch {
    return null;
  }
}

const store = storage();

export function readCache<T>(key: string): T | undefined {
  const now = Date.now();
  const hot = memory.get(key);
  if (hot && now - hot.at < hot.ttl) return hot.value as T;

  if (store) {
    try {
      const raw = store.getItem(PREFIX + key);
      if (raw) {
        const parsed = JSON.parse(raw) as { at: number; ttl: number; value: T };
        if (typeof parsed.at === 'number' && now - parsed.at < parsed.ttl) {
          memory.set(key, { at: parsed.at, ttl: parsed.ttl, value: parsed.value });
          return parsed.value;
        }
        store.removeItem(PREFIX + key);
      }
    } catch {
      /* corrupted or unavailable cache entries are treated as misses */
    }
  }
  return undefined;
}

export function writeCache<T>(key: string, value: T, ttlMs: number): void {
  memory.set(key, { at: Date.now(), ttl: ttlMs, value });
  if (!store) return;
  try {
    store.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), ttl: ttlMs, value }));
  } catch {
    // Quota exceeded: drop this app's cache so later writes can succeed.
    clearCache();
  }
}

/** Cache-aware async loader that also deduplicates concurrent identical calls. */
export function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const hit = readCache<T>(key);
  if (hit !== undefined) return Promise.resolve(hit);

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = loader()
    .then((value) => {
      writeCache(key, value, ttlMs);
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}

/**
 * Memory-only variant for bulk crawl pages. A full catalogue sweep produces
 * hundreds of entries that would blow the ~5 MB localStorage quota and evict
 * everything else; the finished catalogue has its own IndexedDB snapshot.
 */
export function cachedVolatile<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return Promise.resolve(hit.value as T);

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = loader()
    .then((value) => {
      memory.set(key, { at: Date.now(), ttl: TTL.long, value });
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

export function clearCache(): void {
  memory.clear();
  inflight.clear();
  if (!store) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key && key.startsWith(PREFIX)) keys.push(key);
    }
    keys.forEach((key) => store.removeItem(key));
  } catch {
    /* ignore */
  }
}

export const TTL = {
  short: 1000 * 60 * 30,
  medium: 1000 * 60 * 60 * 6,
  long: 1000 * 60 * 60 * 24,
};
