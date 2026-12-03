import apiClient from './axios';

const WARMUP_SESSION_KEY = 'svx_offline_warmed_v1';

const PUBLIC_WARMUP_ENDPOINTS = [
  '/public/overview',
  '/public/map/features',
  '/public/alerts',
  '/public/events',
  '/public/hazard-types',
  '/public/regions',
  '/public/education',
  '/public/shelters',
  '/public/emergency-contacts',
  '/public/data-sources',
];

let warmupScheduled = false;

export const warmPublicOfflineCache = (): void => {
  if (typeof window === 'undefined' || warmupScheduled) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  try {
    if (window.sessionStorage?.getItem(WARMUP_SESSION_KEY) === '1') {
      return;
    }
  } catch {
    // Ignore sessionStorage errors
  }

  warmupScheduled = true;

  const runWarmup = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      warmupScheduled = false;
      return;
    }

    await Promise.allSettled([
      ...PUBLIC_WARMUP_ENDPOINTS.map((endpoint) => apiClient.get(endpoint)),
      apiClient.get('/public/shelters', { params: { per_page: 50 } }),
    ]);

    try {
      window.sessionStorage?.setItem(WARMUP_SESSION_KEY, '1');
    } catch {
      // Ignore sessionStorage errors
    }
  };

  const idleWindow = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };

  if (typeof idleWindow.requestIdleCallback === 'function') {
    idleWindow.requestIdleCallback(() => {
      void runWarmup();
    }, { timeout: 3000 });
  } else {
    window.setTimeout(() => {
      void runWarmup();
    }, 2200);
  }
};
