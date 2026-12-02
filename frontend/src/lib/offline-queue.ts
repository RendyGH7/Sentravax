export interface QueuedMutation {
  id: string;
  method: 'post' | 'put' | 'patch' | 'delete';
  url: string;
  data?: unknown;
  params?: unknown;
  createdAt: number;
}

const QUEUE_STORAGE_KEY = 'svx_offline_mutation_queue';
export const OFFLINE_QUEUE_EVENT = 'svx-offline-queue-change';

let isFlushing = false;

const isStorageAvailable = (): boolean =>
  typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

const notifyQueueChange = (count: number): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT, { detail: { count } }));
};

const readQueue = (): QueuedMutation[] => {
  if (!isStorageAvailable()) return [];
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedMutation[]) : [];
  } catch {
    return [];
  }
};

const writeQueue = (items: QueuedMutation[]): void => {
  if (!isStorageAvailable()) return;
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
    notifyQueueChange(items.length);
  } catch {
    // Ignore storage errors
  }
};

export const shouldQueueOfflineMutation = (
  method: string | undefined,
  url: string | undefined,
  data: unknown
): boolean => {
  if (!method || !url) return false;
  const normalizedMethod = method.toLowerCase();
  if (!['post', 'put', 'patch', 'delete'].includes(normalizedMethod)) {
    return false;
  }
  if (url.includes('/auth/')) {
    return false;
  }
  if (typeof FormData !== 'undefined' && data instanceof FormData) {
    return false;
  }
  return true;
};

export const enqueueOfflineMutation = (
  item: Omit<QueuedMutation, 'id' | 'createdAt'>
): QueuedMutation => {
  const queue = readQueue();
  const queued: QueuedMutation = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  queue.push(queued);
  writeQueue(queue);
  return queued;
};

export const getOfflineQueueCount = (): number => readQueue().length;

export const flushOfflineQueue = async (
  replayFn: (item: QueuedMutation) => Promise<void>,
  isNetworkErrorFn: (err: unknown) => boolean
): Promise<{ syncedCount: number; remainingCount: number }> => {
  if (isFlushing || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { syncedCount: 0, remainingCount: readQueue().length };
  }

  const queue = readQueue();
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  isFlushing = true;
  let syncedCount = 0;
  const remaining: QueuedMutation[] = [];

  try {
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        await replayFn(item);
        syncedCount++;
      } catch (err) {
        if (isNetworkErrorFn(err)) {
          remaining.push(...queue.slice(i));
          break;
        }
        // Drop non-network 4xx validation failures so they don't block the queue forever
      }
    }
    writeQueue(remaining);
    return { syncedCount, remainingCount: remaining.length };
  } finally {
    isFlushing = false;
  }
};
