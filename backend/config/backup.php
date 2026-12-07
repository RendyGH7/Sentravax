<?php

return [
    'retention_days' => (int) env('BACKUP_RETENTION_DAYS', 14),

    'encryption' => [
        'driver' => env('BACKUP_ENCRYPTION_DRIVER', 'aes-256-gcm'),
        'key' => env('BACKUP_ENCRYPTION_KEY'),
        'gpg_recipient' => env('BACKUP_GPG_RECIPIENT'),
        'require_in_production' => true,
    ],

    'restore' => [
        // Explicit allowlist of isolated staging databases permitted as restore targets.
        // Production/demo databases (sentravax_db, sentravax_demo) are always hard-blocked.
        'allowed_databases' => array_values(array_filter(array_map(
            'trim',
            explode(',', (string) env('BACKUP_RESTORE_ALLOWED_DATABASES', 'sentravax_staging_dr,sentravax_dr_drill_tmp'))
        ))),
    ],

    'offsite' => [
        'enabled' => (bool) env('BACKUP_OFFSITE_ENABLED', false),
        'disk' => env('BACKUP_OFFSITE_DISK', 's3'),
        'prefix' => env('BACKUP_OFFSITE_PREFIX', 'sentravax-backups'),
        'max_retries' => (int) env('BACKUP_OFFSITE_RETRIES', 3),
        'timeout_seconds' => (int) env('BACKUP_OFFSITE_TIMEOUT', 120),
        'verify_checksum' => (bool) env('BACKUP_OFFSITE_VERIFY_CHECKSUM', true),
        'retention_days' => (int) env('BACKUP_OFFSITE_RETENTION_DAYS', 30),
    ],
];
