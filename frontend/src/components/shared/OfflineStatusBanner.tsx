import React, { useEffect, useState } from 'react';
import { WifiOff, Wifi, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { syncPendingOfflineMutations } from '../../lib/axios';
import { getOfflineQueueCount, OFFLINE_QUEUE_EVENT } from '../../lib/offline-queue';
import { warmPublicOfflineCache } from '../../lib/offline-warmup';

export const OfflineStatusBanner: React.FC = () => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [justReconnected, setJustReconnected] = useState(false);
  const [pendingCount, setPendingCount] = useState<number>(() => getOfflineQueueCount());

  useEffect(() => {
    let reconnectTimer: number | undefined;

    const handleSync = async () => {
      const { syncedCount, remainingCount } = await syncPendingOfflineMutations();
      setPendingCount(remainingCount);
      if (syncedCount > 0) {
        toast.success(`${syncedCount} perubahan offline berhasil disinkronkan.`);
      }
    };

    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      void handleSync();
      warmPublicOfflineCache();
      window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(() => setJustReconnected(false), 3000);
    };

    const handleOffline = () => {
      window.clearTimeout(reconnectTimer);
      setJustReconnected(false);
      setIsOnline(false);
    };

    const handleQueueChange = (event: Event) => {
      const custom = event as CustomEvent<{ count?: number }>;
      setPendingCount(custom.detail?.count ?? getOfflineQueueCount());
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, handleQueueChange);

    if (navigator.onLine) {
      void handleSync();
      warmPublicOfflineCache();
    }

    return () => {
      window.clearTimeout(reconnectTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, handleQueueChange);
    };
  }, []);

  if (isOnline && !justReconnected && pendingCount === 0) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[60] pointer-events-none select-none"
    >
      {!isOnline ? (
        <div className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#121614]/90 backdrop-blur-md border border-amber-500/35 text-amber-200 text-xs font-semibold shadow-lg">
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            Mode Offline Aktif — Menggunakan data tersimpan
            {pendingCount > 0 ? ` (${pendingCount} antrean)` : ''}
          </span>
        </div>
      ) : justReconnected ? (
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#121614]/90 backdrop-blur-md border border-emerald-500/35 text-emerald-200 text-xs font-semibold shadow-lg">
          <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Koneksi kembali — Data tersinkronisasi</span>
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#121614]/90 backdrop-blur-md border border-white/15 text-neutral-200 text-xs font-semibold shadow-lg">
          <RefreshCw className="w-3.5 h-3.5 text-rose-400 animate-spin shrink-0" />
          <span>Menyinkronkan {pendingCount} data tertunda...</span>
        </div>
      )}
    </div>
  );
};
