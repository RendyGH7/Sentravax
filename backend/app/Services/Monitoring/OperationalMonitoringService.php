<?php

namespace App\Services\Monitoring;

use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

class OperationalMonitoringService
{
    public const STATUS_HEALTHY = 'HEALTHY';
    public const STATUS_DEGRADED = 'DEGRADED';
    public const STATUS_FAILED = 'FAILED';
    public const STATUS_UNKNOWN = 'UNKNOWN';

    public function __construct(
        private readonly OperationalAlertService $alerts
    ) {}

    public function recordBackupResult(string $status, array $details = [], bool $dispatchAlert = true): void
    {
        $normalized = $this->normalizeStatus($status);
        $this->writeState('backup_status.json', array_merge($details, [
            'status' => $normalized,
            'recorded_at' => now()->toIso8601String(),
        ]));

        if ($dispatchAlert && $normalized === self::STATUS_FAILED) {
            $this->alerts->notify(
                'backup.local',
                self::STATUS_FAILED,
                'Local Backup Failed',
                (string) ($details['error'] ?? 'Sentravax local backup command failed.'),
                $details
            );
        }
    }

    public function recordOffsiteResult(string $status, array $details = [], bool $dispatchAlert = true): void
    {
        $normalized = $this->normalizeStatus($status);
        $this->writeState('offsite_status.json', array_merge($details, [
            'status' => $normalized,
            'recorded_at' => now()->toIso8601String(),
        ]));

        if ($dispatchAlert && $normalized === self::STATUS_FAILED) {
            $this->alerts->notify(
                'backup.offsite',
                self::STATUS_FAILED,
                'Offsite Backup Upload/Verification Failed',
                (string) ($details['error'] ?? 'Sentravax offsite backup upload or checksum verification failed.'),
                $details
            );
        }
    }

    public function recordRestoreResult(string $status, array $details = [], bool $dispatchAlert = true): void
    {
        $normalized = $this->normalizeStatus($status);
        $this->writeState('restore_status.json', array_merge($details, [
            'status' => $normalized,
            'recorded_at' => now()->toIso8601String(),
        ]));

        if ($dispatchAlert && $normalized === self::STATUS_FAILED) {
            $this->alerts->notify(
                'backup.restore',
                self::STATUS_FAILED,
                'Database/Media Restore Failed',
                (string) ($details['error'] ?? 'Sentravax restore operation failed.'),
                $details
            );
        }
    }

    public function recordSchedulerHeartbeat(array $details = []): void
    {
        $this->writeState('scheduler_heartbeat.json', array_merge($details, [
            'status' => self::STATUS_HEALTHY,
            'recorded_at' => now()->toIso8601String(),
        ]));
    }

    public function recordWorkerHeartbeat(array $details = []): void
    {
        $this->writeState('worker_heartbeat.json', array_merge($details, [
            'status' => self::STATUS_HEALTHY,
            'recorded_at' => now()->toIso8601String(),
        ]));
    }

    /**
     * Evaluate verifiable operational health across backup, offsite, restore, scheduler, queue, disk, and sync.
     *
     * @return array<string, mixed>
     */
    public function evaluateOperationalChecks(?int $failedJobs = null, ?int $pendingJobs = null): array
    {
        $backup = $this->evaluateBackup();
        $offsite = $this->evaluateOffsite();
        $restore = $this->evaluateRestore();
        $scheduler = $this->evaluateScheduler();
        $queue = $this->evaluateQueue($failedJobs, $pendingJobs);
        $disk = $this->evaluateDisk();
        $externalSync = $this->evaluateExternalSync();

        $checks = [
            'backup' => $backup,
            'offsite_backup' => $offsite,
            'restore' => $restore,
            'scheduler' => $scheduler,
            'queue_worker' => $queue,
            'disk' => $disk,
            'external_sync' => $externalSync,
        ];

        $overall = self::STATUS_HEALTHY;
        foreach ($checks as $name => $check) {
            // Offsite disabled is not a failure.
            if ($name === 'offsite_backup' && ! ($check['enabled'] ?? false)) {
                continue;
            }
            if ($check['status'] === self::STATUS_FAILED) {
                $overall = self::STATUS_FAILED;
                break;
            }
            if ($check['status'] === self::STATUS_DEGRADED) {
                $overall = self::STATUS_DEGRADED;
            }
        }

        return [
            'overall_status' => $overall,
            'checks' => $checks,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function evaluateBackup(): array
    {
        $state = $this->readState('backup_status.json');
        if ($state === null) {
            return ['status' => self::STATUS_UNKNOWN, 'last_run_at' => null];
        }

        $recordedAt = $state['recorded_at'] ?? null;
        if ($state['status'] === self::STATUS_FAILED) {
            return ['status' => self::STATUS_FAILED, 'last_run_at' => $recordedAt, 'error' => $state['error'] ?? null];
        }

        $maxAgeHours = max(1, (int) config('monitoring.thresholds.backup_max_age_hours', 36));
        if (is_string($recordedAt) && Carbon::parse($recordedAt)->diffInHours(now()) > $maxAgeHours) {
            return ['status' => self::STATUS_DEGRADED, 'last_run_at' => $recordedAt, 'reason' => 'stale_backup'];
        }

        return ['status' => self::STATUS_HEALTHY, 'last_run_at' => $recordedAt];
    }

    /**
     * @return array<string, mixed>
     */
    private function evaluateOffsite(): array
    {
        $enabled = (bool) config('backup.offsite.enabled', false);
        if (! $enabled) {
            return ['status' => self::STATUS_UNKNOWN, 'enabled' => false, 'last_run_at' => null];
        }

        $state = $this->readState('offsite_status.json');
        if ($state === null) {
            return ['status' => self::STATUS_UNKNOWN, 'enabled' => true, 'last_run_at' => null];
        }

        return [
            'status' => $state['status'] ?? self::STATUS_UNKNOWN,
            'enabled' => true,
            'last_run_at' => $state['recorded_at'] ?? null,
            'verified' => (bool) ($state['verified'] ?? false),
            'error' => $state['error'] ?? null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function evaluateRestore(): array
    {
        $state = $this->readState('restore_status.json');
        if ($state === null) {
            return ['status' => self::STATUS_UNKNOWN, 'last_run_at' => null];
        }

        return [
            'status' => $state['status'] ?? self::STATUS_UNKNOWN,
            'last_run_at' => $state['recorded_at'] ?? null,
            'error' => $state['error'] ?? null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function evaluateScheduler(): array
    {
        $state = $this->readState('scheduler_heartbeat.json');
        if ($state === null || empty($state['recorded_at'])) {
            return ['status' => self::STATUS_UNKNOWN, 'last_heartbeat_at' => null];
        }

        $maxAgeMinutes = max(1, (int) config('monitoring.thresholds.scheduler_max_age_minutes', 10));
        $ageMinutes = Carbon::parse((string) $state['recorded_at'])->diffInMinutes(now());

        return [
            'status' => $ageMinutes > $maxAgeMinutes ? self::STATUS_FAILED : self::STATUS_HEALTHY,
            'last_heartbeat_at' => $state['recorded_at'],
            'age_minutes' => $ageMinutes,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function evaluateQueue(?int $failedJobs = null, ?int $pendingJobs = null): array
    {
        $failed = $failedJobs ?? DB::table('failed_jobs')->count();
        $pending = $pendingJobs ?? DB::table('jobs')->count();
        $failedThreshold = max(1, (int) config('monitoring.thresholds.failed_jobs_failed', 10));
        $degradedThreshold = max(1, (int) config('monitoring.thresholds.failed_jobs_degraded', 1));
        $workerState = $this->readState('worker_heartbeat.json');
        $workerMaxAge = max(1, (int) config('monitoring.thresholds.worker_max_age_minutes', 15));

        $status = self::STATUS_UNKNOWN;
        if ($failed >= $failedThreshold) {
            $status = self::STATUS_FAILED;
        } elseif ($failed >= $degradedThreshold) {
            $status = self::STATUS_DEGRADED;
        } elseif ($workerState !== null && ! empty($workerState['recorded_at'])) {
            $ageMinutes = Carbon::parse((string) $workerState['recorded_at'])->diffInMinutes(now());
            $status = $ageMinutes > $workerMaxAge ? self::STATUS_FAILED : self::STATUS_HEALTHY;
        }

        return [
            'status' => $status,
            'failed_jobs' => $failed,
            'pending_jobs' => $pending,
            'last_worker_heartbeat_at' => $workerState['recorded_at'] ?? null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function evaluateDisk(): array
    {
        $path = storage_path();
        $total = @disk_total_space($path);
        $free = @disk_free_space($path);

        if (! is_numeric($total) || ! is_numeric($free) || (float) $total <= 0.0) {
            return ['status' => self::STATUS_UNKNOWN, 'free_percent' => null];
        }

        $freePercent = round(((float) $free / (float) $total) * 100, 1);
        $minPercent = max(1, (int) config('monitoring.thresholds.disk_free_min_percent', 10));

        $status = self::STATUS_HEALTHY;
        if ($freePercent < $minPercent) {
            $status = self::STATUS_FAILED;
        } elseif ($freePercent < ($minPercent * 2)) {
            $status = self::STATUS_DEGRADED;
        }

        return [
            'status' => $status,
            'free_percent' => $freePercent,
            'free_bytes' => (int) $free,
            'total_bytes' => (int) $total,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function evaluateExternalSync(): array
    {
        try {
            $activeSources = DB::table('data_sources')->where('status', 'active')->count();
            if ($activeSources === 0) {
                return ['status' => self::STATUS_UNKNOWN, 'active_sources' => 0];
            }

            $latestRun = DB::table('data_source_sync_runs')->latest('created_at')->first();
            if (! $latestRun) {
                return ['status' => self::STATUS_UNKNOWN, 'active_sources' => $activeSources];
            }

            $recentFailed = DB::table('data_source_sync_runs')
                ->where('created_at', '>=', now()->subHours(2))
                ->where('status', 'failed')
                ->count();

            $recentSuccess = DB::table('data_source_sync_runs')
                ->where('created_at', '>=', now()->subHours(2))
                ->where('status', 'success')
                ->count();

            if ($recentFailed > 0 && $recentSuccess === 0) {
                $status = self::STATUS_FAILED;
            } elseif ($recentFailed > 0) {
                $status = self::STATUS_DEGRADED;
            } else {
                $status = self::STATUS_HEALTHY;
            }

            return [
                'status' => $status,
                'active_sources' => $activeSources,
                'last_run_at' => $latestRun->created_at,
                'recent_failed' => $recentFailed,
            ];
        } catch (\Throwable) {
            return ['status' => self::STATUS_UNKNOWN];
        }
    }

    private function normalizeStatus(string $status): string
    {
        return match (strtoupper($status)) {
            self::STATUS_HEALTHY => self::STATUS_HEALTHY,
            self::STATUS_DEGRADED => self::STATUS_DEGRADED,
            self::STATUS_FAILED => self::STATUS_FAILED,
            default => self::STATUS_UNKNOWN,
        };
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function writeState(string $filename, array $data): void
    {
        $dir = (string) config('monitoring.state_dir', storage_path('app/monitoring'));
        if (! is_dir($dir)) {
            @mkdir($dir, 0750, true);
        }

        @file_put_contents(
            $dir . DIRECTORY_SEPARATOR . $filename,
            json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)
        );
    }

    /**
     * @return array<string, mixed>|null
     */
    private function readState(string $filename): ?array
    {
        $path = (string) config('monitoring.state_dir', storage_path('app/monitoring'))
            . DIRECTORY_SEPARATOR . $filename;
        if (! is_file($path)) {
            return null;
        }

        $decoded = json_decode((string) file_get_contents($path), true);

        return is_array($decoded) ? $decoded : null;
    }
}
