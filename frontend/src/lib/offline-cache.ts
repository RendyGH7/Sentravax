const CACHE_PREFIX = 'svx_api_cache:';
const MAX_ENTRY_BYTES = 350_000;

interface CachedEntry<T = unknown> {
  data: T;
  updatedAt: number;
}

const isStorageAvailable = (): boolean =>
  typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const serializeParams = (params: unknown): string => {
  if (!params || typeof params !== 'object') return '';
  const entries = Object.entries(params as Record<string, unknown>)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return '';
  return JSON.stringify(entries);
};

export const buildApiCacheKey = (url: string, params?: unknown): string => {
  const normalizedUrl = url.replace(/^\/+/, '');
  const paramSuffix = serializeParams(params);
  return `${CACHE_PREFIX}${normalizedUrl}${paramSuffix ? `?${paramSuffix}` : ''}`;
};

const evictOldestCacheEntries = (countToRemove = 5): void => {
  if (!isStorageAvailable()) return;
  const entries: Array<{ key: string; updatedAt: number }> = [];

  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(CACHE_PREFIX)) continue;
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '') as CachedEntry;
      entries.push({ key, updatedAt: parsed.updatedAt || 0 });
    } catch {
      entries.push({ key, updatedAt: 0 });
    }
  }

  entries.sort((a, b) => a.updatedAt - b.updatedAt);
  entries.slice(0, countToRemove).forEach(({ key }) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage removal errors
    }
  });
};

export const setCachedApiResponse = <T>(key: string, data: T): void => {
  if (!isStorageAvailable()) return;
  try {
    const serialized = JSON.stringify({ data, updatedAt: Date.now() } satisfies CachedEntry<T>);
    if (serialized.length > MAX_ENTRY_BYTES) return;
    localStorage.setItem(key, serialized);
  } catch {
    evictOldestCacheEntries(6);
    try {
      const serialized = JSON.stringify({ data, updatedAt: Date.now() } satisfies CachedEntry<T>);
      if (serialized.length <= MAX_ENTRY_BYTES) {
        localStorage.setItem(key, serialized);
      }
    } catch {
      // Ignore if storage quota remains full
    }
  }
};

export const getCachedApiResponse = <T = unknown>(key: string): CachedEntry<T> | null => {
  if (!isStorageAvailable()) return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry<T>;
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

export const clearPrivateApiCache = (): void => {
  if (isStorageAvailable()) {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(CACHE_PREFIX)) continue;
      if (
        key.includes('/auth/') ||
        key.includes('auth/') ||
        key.includes('user/') ||
        key.includes('admin/') ||
        key.includes('intelligence/')
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignore storage errors
      }
    });
  }

  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
    navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_PRIVATE_API_CACHE' });
  }
};
