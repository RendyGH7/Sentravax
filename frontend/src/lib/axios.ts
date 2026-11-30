import axios from 'axios';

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
  return remoteBackend ? remoteBackend.origin : '';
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

export default apiClient;
