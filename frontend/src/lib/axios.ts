import axios, { type AxiosResponse } from 'axios';
import { toast } from 'sonner';
import {
  buildApiCacheKey,
  clearPrivateApiCache,
  getCachedApiResponse,
  setCachedApiResponse,
} from './offline-cache';
import {
  enqueueOfflineMutation,
  flushOfflineQueue,
  shouldQueueOfflineMutation,
} from './offline-queue';

const isLocalHost = (hostname: string): boolean =>
  hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';

const parseExplicitRemoteUrl = (rawUrl: string | undefined): URL | null => {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && !isLocalHost(parsed.hostname)) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
};

/**
 * Determine root backend URL.
 * - Development: uses relative same-origin paths so Vite dev proxy handles /api, /sanctum, /storage.
 * - Production: uses explicit non-localhost VITE_BACKEND_URL if configured, otherwise always uses
 *   same-origin relative paths ('') behind reverse proxy (never falls back to localhost:8000).
 */
export const getBackendBaseUrl = (): string => {
  if (import.meta.env.DEV) {
    return '';
  }
  const remoteBackend = parseExplicitRemoteUrl(import.meta.env.VITE_BACKEND_URL);
  if (remoteBackend) {
    return remoteBackend.origin;
  }
  const remoteApi = parseExplicitRemoteUrl(import.meta.env.VITE_API_BASE_URL);
  return remoteApi ? remoteApi.origin : '';
};

/**
 * Determine API v1 base URL.
 */
export const getBaseApiUrl = (): string => {
  if (import.meta.env.DEV) {
    return '/api/v1';
  }
  const remoteApi = parseExplicitRemoteUrl(import.meta.env.VITE_API_BASE_URL);
  if (remoteApi) {
    return remoteApi.toString().replace(/\/+$/, '');
  }
  return `${getBackendBaseUrl()}/api/v1`;
};

/**
 * Resolve an authorized backend media URL (e.g., /api/v1/media/reports/{id}/photo)
 * against the active backend origin. Never falls back to public /storage/ paths.
 */
export const resolveAuthorizedMediaUrl = (photoUrl?: string | null): string | undefined => {
  if (!photoUrl) return undefined;
  if (photoUrl.startsWith('/')) {
    return `${getBackendBaseUrl()}${photoUrl}`;
  }
  return photoUrl;
};

/**
 * Core Axios client for SENTRAVAX SPA.
 * - withCredentials: true ensures HttpOnly session cookies are transmitted on every request.
 * - withXSRFToken: true ensures Axios automatically extracts XSRF-TOKEN cookie and passes X-XSRF-TOKEN header.
 * - Zero localStorage tokens or credentials stored or attached.
 */
export const apiClient = axios.create({
  baseURL: getBaseApiUrl(),
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  },
  withCredentials: true,
  withXSRFToken: true,
});

/**
 * Fetch Sanctum CSRF cookie prior to any stateful mutations (login, register).
 * Must be awaited before initiating the mutation request.
 */
export const ensureCsrfCookie = async (): Promise<void> => {
  const backendRoot = getBackendBaseUrl();
  await axios.get(`${backendRoot}/sanctum/csrf-cookie`, {
    withCredentials: true,
    withXSRFToken: true,
    timeout: 15000,
    headers: {
      'Accept': 'application/json',
    },
  });
};

/**
 * Backwards compatibility alias for getCsrfCookie.
 */
export const getCsrfCookie = ensureCsrfCookie;

export const isOfflineOrNetworkError = (error: unknown): boolean => {
  if (!axios.isAxiosError(error)) return false;
  if (axios.isCancel(error) || error.code === 'ERR_CANCELED') return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine && !error.response) {
    return true;
  }
  if (error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED') {
    return true;
  }
  const offlineFlag = (error.response?.data as { offline?: boolean } | undefined)?.offline;
  return Boolean(error.response?.status === 503 && offlineFlag);
};

const parseRequestData = (raw: unknown): unknown => {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
};

apiClient.interceptors.response.use(
  (response) => {
    const method = response.config.method?.toLowerCase();
    const url = response.config.url;
    if (method === 'get' && url && !url.includes('/sanctum/csrf-cookie')) {
      setCachedApiResponse(buildApiCacheKey(url, response.config.params), response.data);
    }
    return response;
  },
  (error: unknown) => {
    if (axios.isCancel(error)) {
      return Promise.reject(error);
    }

    if (axios.isAxiosError(error)) {
      if (error.response?.status === 401) {
        clearPrivateApiCache();
        return Promise.reject(error);
      }

      const config = error.config;
      if (config && isOfflineOrNetworkError(error)) {
        const method = config.method?.toLowerCase();
        const url = config.url;

        if (method === 'get' && url) {
          const cached = getCachedApiResponse(buildApiCacheKey(url, config.params));
          if (cached) {
            const syntheticResponse: AxiosResponse = {
              data: cached.data,
              status: 200,
              statusText: 'OK (Offline Cache)',
              headers: { 'x-sentravax-offline-cache': '1' },
              config,
            };
            return Promise.resolve(syntheticResponse);
          }
        }

        if (shouldQueueOfflineMutation(method, url, config.data) && url) {
          const parsedData = parseRequestData(config.data);
          enqueueOfflineMutation({
            method: method as 'post' | 'put' | 'patch' | 'delete',
            url,
            data: parsedData,
            params: config.params,
          });
          toast.info('Mode offline: Perubahan disimpan dan akan dikirim otomatis saat online.');
          const queuedResponse: AxiosResponse = {
            data: {
              success: true,
              queuedOffline: true,
              message: 'Disimpan offline untuk sinkronisasi otomatis.',
              data: parsedData ?? null,
            },
            status: 202,
            statusText: 'Accepted (Queued Offline)',
            headers: { 'x-sentravax-offline-queued': '1' },
            config,
          };
          return Promise.resolve(queuedResponse);
        }
      }
    }

    return Promise.reject(error);
  }
);

export const syncPendingOfflineMutations = async (): Promise<{
  syncedCount: number;
  remainingCount: number;
}> => {
  return flushOfflineQueue(
    async (item) => {
      await ensureCsrfCookie();
      await apiClient.request({
        method: item.method,
        url: item.url,
        data: item.data,
        params: item.params,
      });
    },
    isOfflineOrNetworkError
  );
};

export default apiClient;
