<?php

return [
    'state_dir' => env('MONITORING_STATE_DIR', storage_path('app/monitoring')),

    'thresholds' => [
        'scheduler_max_age_minutes' => (int) env('MONITORING_SCHEDULER_MAX_AGE_MINUTES', 10),
        'worker_max_age_minutes' => (int) env('MONITORING_WORKER_MAX_AGE_MINUTES', 15),
        'backup_max_age_hours' => (int) env('MONITORING_BACKUP_MAX_AGE_HOURS', 36),
        'failed_jobs_degraded' => (int) env('MONITORING_FAILED_JOBS_DEGRADED', 1),
        'failed_jobs_failed' => (int) env('MONITORING_FAILED_JOBS_FAILED', 10),
        'disk_free_min_percent' => (int) env('MONITORING_DISK_FREE_MIN_PERCENT', 10),
    ],

    'alerts' => [
        'enabled' => (bool) env('MONITORING_ALERTS_ENABLED', false),
        'webhook_url' => env('MONITORING_ALERT_WEBHOOK_URL', ''),
        'webhook_token' => env('MONITORING_ALERT_WEBHOOK_TOKEN', ''),
        'email' => env('MONITORING_ALERT_EMAIL', ''),
        'timeout_seconds' => (int) env('MONITORING_ALERT_TIMEOUT', 5),
        'max_retries' => (int) env('MONITORING_ALERT_MAX_RETRIES', 2),
        'cooldown_minutes' => (int) env('MONITORING_ALERT_COOLDOWN_MINUTES', 30),
    ],
];
