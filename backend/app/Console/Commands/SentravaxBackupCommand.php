<?php

namespace App\Console\Commands;

use App\Services\Backup\BackupEncryptionService;
use App\Services\Backup\OffsiteBackupService;
use App\Services\Monitoring\OperationalMonitoringService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class SentravaxBackupCommand extends Command
{
    private const MIN_FREE_BYTES = 10485760; // 10 MB floor

    /**
     * Internal hook strictly for PHPUnit concurrency testing (inactive outside unit tests).
     */
    public static ?\Closure $duringArchiveHook = null;

    protected $signature = 'sentravax:backup
                            {--output-dir= : Target directory for backup bundle (defaults to storage/app/backups)}
                            {--public-dir= : Override public storage directory}
                            {--private-dir= : Override private storage directory}
                            {--allow-unencrypted : Allow unencrypted backup in non-production when BACKUP_ENCRYPTION_KEY is unset}
                            {--skip-db : Skip pg_dump (for isolated media backup tests only)}';

    protected $description = 'Execute atomic PostgreSQL, public media, and private media backup with consistency verification and HMAC-signed manifest';

    public function handle(
        BackupEncryptionService $encryption,
        OffsiteBackupService $offsite,
        OperationalMonitoringService $monitoring
    ): int {
        $this->info('Starting SENTRAVAX v2.1 atomic backup...');

        $baseOutput = rtrim((string) ($this->option('output-dir') ?: storage_path('app/backups')), '\\/');
        if (file_exists($baseOutput) && ! is_dir($baseOutput)) {
            $this->error("Backup output path exists and is not a directory: {$baseOutput}");
            return self::FAILURE;
        }
        if (! is_dir($baseOutput) && ! @mkdir($baseOutput, 0755, true) && ! is_dir($baseOutput)) {
            $this->error("Unable to create base backup directory: {$baseOutput}");
            return self::FAILURE;
        }

        $encryptionKey = config('backup.encryption.key');
        $hasKey = is_string($encryptionKey) && trim($encryptionKey) !== '';
        if (! $hasKey && app()->isProduction() && ! $this->option('allow-unencrypted')) {
            $this->error('BACKUP_ENCRYPTION_KEY is required in production. Aborting unencrypted backup.');
            return self::FAILURE;
        }

        $publicDir = $this->option('public-dir') ?: storage_path('app/public');
        $privateDir = $this->option('private-dir') ?: storage_path('app/private');

        try {
            // 1. Pre-backup media inventory & dynamic disk capacity check
            $prePublicInventory = $this->snapshotMediaInventory($publicDir);
            $prePrivateInventory = $this->snapshotMediaInventory($privateDir);

            $estimatedBytes = $this->estimateRequiredBytes($prePublicInventory, $prePrivateInventory, ! $this->option('skip-db'));
            $freeSpace = @disk_free_space($baseOutput);
            if ($freeSpace !== false && $freeSpace < $estimatedBytes) {
                $this->error(sprintf(
                    'Insufficient disk space: required=%d bytes, available=%d bytes.',
                    $estimatedBytes,
                    (int) $freeSpace
                ));
                return self::FAILURE;
            }
        } catch (\Throwable $e) {
            $this->error('Backup pre-flight failed: ' . $e->getMessage());
            return self::FAILURE;
        }

        $timestamp = date('Y_m_d_His');
        $finalDir = $baseOutput . DIRECTORY_SEPARATOR . 'sentravax_backup_' . $timestamp;
        if (is_dir($finalDir)) {
            $finalDir .= '_' . substr(bin2hex(random_bytes(3)), 0, 6);
        }

        $stagingDir = $baseOutput . DIRECTORY_SEPARATOR . '.tmp_backup_' . $timestamp . '_' . bin2hex(random_bytes(4));
        if (! mkdir($stagingDir, 0755, true) && ! is_dir($stagingDir)) {
            $this->error("Unable to create staging backup directory: {$stagingDir}");
            return self::FAILURE;
        }

        $dbName = config('database.connections.pgsql.database', 'sentravax_db');
        $components = [
            'database' => ['status' => 'skipped', 'file' => null, 'bytes' => 0, 'sha256' => null],
            'public_media' => ['status' => 'empty', 'file' => null, 'bytes' => 0, 'sha256' => null, 'file_count' => 0, 'files' => []],
            'private_media' => ['status' => 'empty', 'file' => null, 'bytes' => 0, 'sha256' => null, 'file_count' => 0, 'files' => []],
        ];

        $plaintextArtifacts = [];

        try {
            // 2. Consistent PostgreSQL snapshot dump (--single-transaction) into staging directory
            if (! $this->option('skip-db')) {
                $dbFile = $stagingDir . DIRECTORY_SEPARATOR . 'database.sql';
                $pgDump = $this->resolvePgBinary('pg_dump');
                if (! $pgDump) {
                    throw new RuntimeException('pg_dump binary not found.');
                }

                $dbHost = config('database.connections.pgsql.host', '127.0.0.1');
                $dbPort = config('database.connections.pgsql.port', '5432');
                $dbUser = config('database.connections.pgsql.username', 'postgres');
                $dbPass = (string) config('database.connections.pgsql.password', '');

                putenv("PGPASSWORD={$dbPass}");
                // pg_dump runs in a single REPEATABLE READ snapshot transaction by default
                $cmd = sprintf('"%s" -h %s -p %s -U %s -F p -b -v -f "%s" %s 2>&1', $pgDump, $dbHost, $dbPort, $dbUser, $dbFile, $dbName);
                exec($cmd, $output, $returnVar);
                putenv('PGPASSWORD');

                if ($returnVar !== 0 || ! is_file($dbFile) || filesize($dbFile) === 0) {
                    throw new RuntimeException('pg_dump execution failed.');
                }

                $components['database'] = [
                    'status' => 'ok',
                    'file' => 'database.sql',
                    'bytes' => filesize($dbFile),
                    'sha256' => hash_file('sha256', $dbFile),
                ];
                $plaintextArtifacts['database'] = $dbFile;
            }

            // 3. Archive public and private media into staging directory
            $publicArchive = $this->archiveDirectory($publicDir, $stagingDir, 'public_uploads', $prePublicInventory);
            $components['public_media'] = $publicArchive['component'];
            if ($publicArchive['archive_path']) {
                $plaintextArtifacts['public_media'] = $publicArchive['archive_path'];
            }

            $privateArchive = $this->archiveDirectory($privateDir, $stagingDir, 'private_uploads', $prePrivateInventory);
            $components['private_media'] = $privateArchive['component'];
            if ($privateArchive['archive_path']) {
                $plaintextArtifacts['private_media'] = $privateArchive['archive_path'];
            }

            if (app()->runningUnitTests() && self::$duringArchiveHook !== null) {
                (self::$duringArchiveHook)($publicDir, $privateDir);
            }

            // 4. Verify filesystem consistency (detect additions, deletions, or modifications during backup)
            $postPublicInventory = $this->snapshotMediaInventory($publicDir);
            $postPrivateInventory = $this->snapshotMediaInventory($privateDir);
            if ($prePublicInventory !== $postPublicInventory) {
                throw new RuntimeException('Consistency check failed: public media changed during backup.');
            }
            if ($prePrivateInventory !== $postPrivateInventory) {
                throw new RuntimeException('Consistency check failed: private media changed during backup.');
            }

            // 5. Encrypt artifacts if key is configured; delete plaintext ONLY after verified roundtrip
            $encryptionMeta = [
                'enabled' => false,
                'algorithm' => null,
                'encrypted_files' => [],
            ];

            if ($hasKey) {
                $encryptedFiles = [];
                foreach ($plaintextArtifacts as $key => $plainPath) {
                    $encResult = $encryption->encryptFile($plainPath, $encryptionKey);
                    $encryptedFiles[$key] = [
                        'file' => basename($encResult['encrypted_path']),
                        'bytes' => $encResult['bytes'],
                        'sha256' => $encResult['sha256'],
                        'plaintext_sha256' => $components[$key]['sha256'],
                    ];
                }

                foreach ($plaintextArtifacts as $plainPath) {
                    if (! @unlink($plainPath) && is_file($plainPath)) {
                        throw new RuntimeException("Failed removing plaintext artifact after encryption: {$plainPath}");
                    }
                }

                $encryptionMeta = [
                    'enabled' => true,
                    'algorithm' => 'aes-256-gcm',
                    'encrypted_files' => $encryptedFiles,
                ];
            } elseif (! $this->option('allow-unencrypted')) {
                $this->warn('Backup created UNENCRYPTED (non-production mode without BACKUP_ENCRYPTION_KEY).');
            }

            $manifestPayload = [
                'manifest_version' => '2.1',
                'bundle_id' => bin2hex(random_bytes(16)),
                'created_at' => now()->toIso8601String(),
                'database' => $dbName,
                'consistency_mode' => 'pg_single_transaction_plus_media_pre_post_sha256',
                'components' => $components,
                'encryption' => $encryptionMeta,
                'offsite' => [
                    'enabled' => (bool) config('backup.offsite.enabled', false),
                    'status' => config('backup.offsite.enabled') ? 'ready_pending_upload' : 'blocked_no_provider',
                    'disk' => config('backup.offsite.disk'),
                ],
            ];

            if ($hasKey) {
                $manifestPayload['integrity'] = [
                    'algorithm' => 'hmac-sha256',
                    'kdf' => 'hkdf-sha256',
                    'hmac' => $encryption->signManifest($manifestPayload, $encryptionKey),
                ];
            } else {
                $manifestPayload['integrity'] = [
                    'algorithm' => 'none',
                    'note' => 'Unencrypted backup manifest is not cryptographically authenticated.',
                ];
            }

            $manifestJson = json_encode($manifestPayload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
            if ($manifestJson === false || file_put_contents($stagingDir . DIRECTORY_SEPARATOR . 'manifest.json', $manifestJson) === false) {
                throw new RuntimeException('Failed writing manifest.json.');
            }

            // 6. Atomically promote staging directory to final backup bundle
            if (! @rename($stagingDir, $finalDir)) {
                throw new RuntimeException('Atomic promotion of backup bundle failed.');
            }

            $monitoring->recordBackupResult('HEALTHY', [
                'bundle_dir' => basename($finalDir),
                'encrypted' => $encryptionMeta['enabled'],
            ]);

            $this->info(sprintf(
                'Backup v2.1 complete at %s | DB=%s | Public=%d files | Private=%d files | Encrypted=%s',
                $finalDir,
                $components['database']['status'],
                $components['public_media']['file_count'],
                $components['private_media']['file_count'],
                $encryptionMeta['enabled'] ? 'yes (aes-256-gcm + hmac-sha256)' : 'no'
            ));

            if (config('backup.offsite.enabled', false)) {
                try {
                    $offsiteResult = $offsite->uploadBundle($finalDir, $manifestPayload);
                    $monitoring->recordOffsiteResult('HEALTHY', [
                        'bundle_id' => $offsiteResult['bundle_id'] ?? null,
                        'verified' => $offsiteResult['verified'] ?? false,
                        'object_count' => count($offsiteResult['objects'] ?? []),
                    ]);
                    $this->info(sprintf(
                        'Offsite backup uploaded & verified (%d objects on disk=%s).',
                        count($offsiteResult['objects'] ?? []),
                        $offsiteResult['disk'] ?? config('backup.offsite.disk')
                    ));
                } catch (\Throwable $offsiteErr) {
                    $safeMsg = $offsite->redactSecrets($offsiteErr->getMessage());
                    $monitoring->recordOffsiteResult('FAILED', [
                        'bundle_dir' => basename($finalDir),
                        'error' => $safeMsg,
                    ]);
                    $this->error("Offsite upload failed (local backup preserved at {$finalDir}): {$safeMsg}");

                    return self::FAILURE;
                }
            }

            return self::SUCCESS;
        } catch (\Throwable $e) {
            $this->cleanupDir($stagingDir);
            $safeError = $offsite->redactSecrets($e->getMessage());
            $monitoring->recordBackupResult('FAILED', ['error' => $safeError]);
            $this->error('Backup failed: ' . $safeError);
            return self::FAILURE;
        }
    }

    /**
     * Snapshot sorted inventory [relPath => ['bytes' => int, 'sha256' => string]] for consistency checks.
     *
     * @return array<string, array{bytes: int, sha256: string, full_path: string}>
     */
    private function snapshotMediaInventory(string $sourceDir): array
    {
        if (! is_dir($sourceDir)) {
            return [];
        }

        $dirIterator = new \RecursiveDirectoryIterator($sourceDir, \FilesystemIterator::SKIP_DOTS);
        $filterIterator = new \RecursiveCallbackFilterIterator($dirIterator, function (\SplFileInfo $current): bool {
            return ! $current->isLink() && ! str_starts_with($current->getFilename(), '.');
        });
        $iterator = new \RecursiveIteratorIterator($filterIterator, \RecursiveIteratorIterator::LEAVES_ONLY);

        $inventory = [];
        foreach ($iterator as $file) {
            if ($file->isLink() || ! $file->isFile()) {
                continue;
            }
            $fullPath = $file->getPathname();
            if (! is_readable($fullPath)) {
                throw new RuntimeException("Unreadable file during backup inventory: {$fullPath}");
            }
            $relPath = str_replace('\\', '/', ltrim(str_replace($sourceDir, '', $fullPath), '\\/'));
            $sha = @hash_file('sha256', $fullPath);
            $size = @filesize($fullPath);
            if ($sha === false || $size === false) {
                throw new RuntimeException("Failed hashing file during backup inventory: {$fullPath}");
            }
            $inventory[$relPath] = [
                'bytes' => $size,
                'sha256' => $sha,
                'full_path' => $fullPath,
            ];
        }

        ksort($inventory);
        return $inventory;
    }

    private function estimateRequiredBytes(array $publicInv, array $privateInv, bool $includeDb): int
    {
        $mediaBytes = 0;
        foreach ($publicInv as $item) {
            $mediaBytes += $item['bytes'];
        }
        foreach ($privateInv as $item) {
            $mediaBytes += $item['bytes'];
        }

        $dbBytes = 0;
        if ($includeDb) {
            try {
                $row = DB::selectOne('SELECT pg_database_size(current_database()) AS bytes');
                $dbBytes = (int) ($row->bytes ?? 10485760);
            } catch (\Throwable) {
                $dbBytes = 10485760;
            }
        }

        // 2.5x headroom for plaintext + tar.gz + encrypted .enc during atomic staging
        return max(self::MIN_FREE_BYTES, (int) ceil(($mediaBytes + $dbBytes) * 2.5));
    }

    private function resolvePgBinary(string $binary): ?string
    {
        if ($binary === 'pg_dump') {
            $envPath = getenv('PG_DUMP_PATH');
            if (is_string($envPath) && $envPath !== '') {
                return is_file($envPath) ? $envPath : null;
            }
        }

        $ext = DIRECTORY_SEPARATOR === '\\' ? '.exe' : '';
        foreach ([
            "C:\\Program Files\\PostgreSQL\\18\\bin\\{$binary}{$ext}",
            "C:\\Program Files\\PostgreSQL\\17\\bin\\{$binary}{$ext}",
            "C:\\Program Files\\PostgreSQL\\16\\bin\\{$binary}{$ext}",
            "C:\\Program Files\\PostgreSQL\\15\\bin\\{$binary}{$ext}",
            "/usr/bin/{$binary}",
            "/usr/local/bin/{$binary}",
        ] as $candidate) {
            if (is_file($candidate)) {
                return $candidate;
            }
        }

        return null;
    }

    private function archiveDirectory(string $sourceDir, string $stagingDir, string $prefix, array $inventory): array
    {
        if ($inventory === []) {
            return [
                'archive_path' => null,
                'component' => [
                    'status' => 'empty',
                    'file' => null,
                    'bytes' => 0,
                    'sha256' => null,
                    'file_count' => 0,
                    'files' => [],
                ],
            ];
        }

        $tarPath = $stagingDir . DIRECTORY_SEPARATOR . "{$prefix}.tar";
        $gzPath = $tarPath . '.gz';
        @unlink($tarPath);
        @unlink($gzPath);

        $phar = new \PharData($tarPath);
        $filesMeta = [];

        foreach ($inventory as $relPath => $meta) {
            $fullPath = $meta['full_path'];
            if (! is_file($fullPath) || ! is_readable($fullPath)) {
                unset($phar);
                @unlink($tarPath);
                throw new RuntimeException("File disappeared or became unreadable during archiving: {$relPath}");
            }
            $phar->addFile($fullPath, $relPath);
            $filesMeta[] = [
                'path' => $relPath,
                'bytes' => $meta['bytes'],
                'sha256' => $meta['sha256'],
            ];
        }

        $phar->compress(\Phar::GZ);
        unset($phar);
        @unlink($tarPath);

        if (! is_file($gzPath)) {
            throw new RuntimeException("Failed creating compressed archive: {$gzPath}");
        }

        return [
            'archive_path' => $gzPath,
            'component' => [
                'status' => 'ok',
                'file' => "{$prefix}.tar.gz",
                'bytes' => filesize($gzPath),
                'sha256' => hash_file('sha256', $gzPath),
                'file_count' => count($filesMeta),
                'files' => $filesMeta,
            ],
        ];
    }

    private function cleanupDir(string $dir): void
    {
        if (! is_dir($dir)) {
            return;
        }
        $it = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($it as $item) {
            $item->isDir() ? @rmdir($item->getPathname()) : @unlink($item->getPathname());
        }
        @rmdir($dir);
    }
}
