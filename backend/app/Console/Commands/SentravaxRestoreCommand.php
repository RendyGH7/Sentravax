<?php

namespace App\Console\Commands;

use App\Services\Backup\BackupEncryptionService;
use Illuminate\Console\Command;
use RuntimeException;

class SentravaxRestoreCommand extends Command
{
    private const HARD_BLOCKED_DATABASES = ['sentravax_db', 'sentravax_demo', 'postgres', 'template0', 'template1'];
    private const MAX_ARCHIVE_ENTRIES = 10000;
    private const MAX_ARCHIVE_BYTES = 536870912; // 512 MB

    /**
     * Internal hook strictly for PHPUnit failure-injection testing (inactive outside unit tests).
     */
    public static ?\Closure $duringMediaCommitHook = null;

    protected $signature = 'sentravax:restore
                            {bundleDir : Path to the backup bundle directory containing manifest.json}
                            {--target-db= : Explicitly allowlisted staging PostgreSQL database name for restore}
                            {--public-dir= : Target directory for restored public media}
                            {--private-dir= : Target directory for restored private media}
                            {--allow-existing : Explicitly permit restore into a target database that already contains tables}
                            {--overwrite-media : Explicitly permit overwriting existing differing media files}
                            {--require-signed-manifest : Fail if manifest does not carry a valid HMAC-SHA256 signature}
                            {--skip-db : Skip PostgreSQL restore (media/checksum verification only)}';

    protected $description = 'Verify manifest HMAC, archive safety, and checksums before restoring into an allowlisted staging target';

    public function handle(BackupEncryptionService $encryption): int
    {
        $bundleDir = rtrim((string) $this->argument('bundleDir'), '\\/');
        $manifestPath = $bundleDir . DIRECTORY_SEPARATOR . 'manifest.json';

        if (! is_file($manifestPath)) {
            $this->error("manifest.json not found in: {$bundleDir}");
            return self::FAILURE;
        }

        $manifest = json_decode((string) file_get_contents($manifestPath), true);
        if (! is_array($manifest) || ! isset($manifest['components']) || ! is_array($manifest['components'])) {
            $this->error('Invalid manifest.json format.');
            return self::FAILURE;
        }

        $targetDb = $this->option('target-db');
        if (! $this->option('skip-db')) {
            if (! is_string($targetDb) || $targetDb === '' || in_array($targetDb, self::HARD_BLOCKED_DATABASES, true)) {
                $this->error('Refusing restore: target database is blocked or unspecified.');
                return self::FAILURE;
            }

            $allowedDbs = array_diff(
                (array) config('backup.restore.allowed_databases', []),
                self::HARD_BLOCKED_DATABASES
            );
            if (! in_array($targetDb, $allowedDbs, true)) {
                $this->error("Refusing restore: target database '{$targetDb}' is not in backup.restore.allowed_databases.");
                return self::FAILURE;
            }
        }

        $isEncrypted = (bool) ($manifest['encryption']['enabled'] ?? false);
        $encryptionKey = config('backup.encryption.key');
        $hasKey = is_string($encryptionKey) && trim($encryptionKey) !== '';

        if ($isEncrypted && ! $hasKey) {
            $this->error('Backup is encrypted but BACKUP_ENCRYPTION_KEY is not configured.');
            return self::FAILURE;
        }

        // Verify manifest HMAC-SHA256 when present or required (v2.1+ encrypted bundles)
        $integrityAlg = (string) ($manifest['integrity']['algorithm'] ?? 'none');
        if ($integrityAlg === 'hmac-sha256') {
            if (! $hasKey || ! $encryption->verifyManifestSignature($manifest, (string) $encryptionKey)) {
                $this->error('Manifest HMAC-SHA256 verification failed (wrong key or tampered manifest).');
                return self::FAILURE;
            }
        } elseif ($this->option('require-signed-manifest') || ($isEncrypted && version_compare((string) ($manifest['manifest_version'] ?? '1.0'), '2.1', '>='))) {
            $this->error('Manifest lacks required HMAC-SHA256 signature.');
            return self::FAILURE;
        }

        $tempWorkDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'svx_restore_' . bin2hex(random_bytes(6));
        mkdir($tempWorkDir, 0755, true);

        try {
            $resolvedArtifacts = [];

            // Phase 1: Pre-flight verification & decryption of ALL components before ANY side effect
            foreach (['database', 'public_media', 'private_media'] as $componentKey) {
                $component = $manifest['components'][$componentKey] ?? null;
                if (! is_array($component) || ($component['status'] ?? '') !== 'ok') {
                    continue;
                }

                $expectedFile = (string) ($component['file'] ?? '');
                $expectedSha = (string) ($component['sha256'] ?? '');
                if ($expectedFile === '' || $expectedSha === '' || str_contains($expectedFile, '..') || str_contains($expectedFile, '/')) {
                    throw new RuntimeException("Invalid manifest component entry for: {$componentKey}");
                }

                if ($isEncrypted) {
                    $encInfo = $manifest['encryption']['encrypted_files'][$componentKey] ?? null;
                    if (! is_array($encInfo) || empty($encInfo['file']) || empty($encInfo['sha256'])) {
                        throw new RuntimeException("Missing encrypted metadata for component: {$componentKey}");
                    }
                    $encPath = $bundleDir . DIRECTORY_SEPARATOR . $encInfo['file'];
                    if (! is_file($encPath) || ! hash_equals((string) $encInfo['sha256'], (string) hash_file('sha256', $encPath))) {
                        throw new RuntimeException("Encrypted artifact SHA-256 mismatch or missing: {$componentKey}");
                    }

                    $decryptedPath = $tempWorkDir . DIRECTORY_SEPARATOR . $expectedFile;
                    $encryption->decryptFile($encPath, $decryptedPath, (string) $encryptionKey);
                    if (! hash_equals($expectedSha, (string) hash_file('sha256', $decryptedPath))) {
                        throw new RuntimeException("Decrypted artifact SHA-256 mismatch for: {$componentKey}");
                    }
                    $resolvedArtifacts[$componentKey] = $decryptedPath;
                } else {
                    $plainPath = $bundleDir . DIRECTORY_SEPARATOR . $expectedFile;
                    if (! is_file($plainPath) || ! hash_equals($expectedSha, (string) hash_file('sha256', $plainPath))) {
                        throw new RuntimeException("Artifact SHA-256 mismatch or missing: {$componentKey}");
                    }
                    $resolvedArtifacts[$componentKey] = $plainPath;
                }
            }

            // Phase 2: Validate raw USTAR TAR headers & stage extraction BEFORE touching target DB or target dirs
            $stagedMedia = [];
            foreach (['public_media' => $this->option('public-dir'), 'private_media' => $this->option('private-dir')] as $key => $targetDir) {
                if (isset($resolvedArtifacts[$key]) && is_string($targetDir) && $targetDir !== '') {
                    $stagedDir = $tempWorkDir . DIRECTORY_SEPARATOR . 'stage_' . $key;
                    $this->stageAndVerifyMedia(
                        $resolvedArtifacts[$key],
                        $stagedDir,
                        $tempWorkDir . DIRECTORY_SEPARATOR . "inspect_{$key}.tar",
                        (array) ($manifest['components'][$key]['files'] ?? []),
                        $targetDir,
                        (bool) $this->option('overwrite-media')
                    );
                    $stagedMedia[] = ['staged' => $stagedDir, 'target' => $targetDir, 'files' => (array) ($manifest['components'][$key]['files'] ?? [])];
                }
            }

            // Phase 3: Verify target PostgreSQL database exists and check existing-tables guard
            $psql = null;
            if (! $this->option('skip-db') && isset($resolvedArtifacts['database'])) {
                $psql = $this->resolvePsql();
                if (! $psql) {
                    throw new RuntimeException('psql binary not found.');
                }

                $this->assertTargetDatabaseSafe($psql, (string) $targetDb, (bool) $this->option('allow-existing'));
            }

            // Phase 4: Execute SQL restore FIRST (single transaction) so DB failures leave target media untouched
            $sqlExecuted = false;
            if ($psql && isset($resolvedArtifacts['database'])) {
                $this->executeSqlRestore($psql, (string) $targetDb, $resolvedArtifacts['database']);
                $sqlExecuted = true;
            }

            $committedLog = [];
            try {
                foreach ($stagedMedia as $mediaJob) {
                    $this->commitStagedMedia($mediaJob['staged'], $mediaJob['target'], $mediaJob['files'], $committedLog);
                }
            } catch (\Throwable $mediaErr) {
                $this->rollbackCommittedMedia($committedLog);
                $sqlNote = $sqlExecuted ? ' SQL restore already committed to staging DB; re-run restore after fixing filesystem issue.' : '';
                throw new RuntimeException('Media commit failed (partial media rolled back).' . $sqlNote . ' Cause: ' . $mediaErr->getMessage(), 0, $mediaErr);
            }

            $this->info("Restore verification succeeded for bundle: {$bundleDir}");
            return self::SUCCESS;
        } catch (\Throwable $e) {
            $this->error('Restore failed: ' . $e->getMessage());
            return self::FAILURE;
        } finally {
            $this->cleanupDir($tempWorkDir);
        }
    }

    private function stageAndVerifyMedia(
        string $gzPath,
        string $stagedDir,
        string $rawTarPath,
        array $expectedFiles,
        string $finalTargetDir,
        bool $overwriteMedia
    ): void {
        if (! is_dir($stagedDir)) {
            mkdir($stagedDir, 0755, true);
        }

        // Decompress gzip stream to inspect raw 512-byte USTAR headers BEFORE any extraction
        $this->decompressGzipToTar($gzPath, $rawTarPath);
        $this->validateRawTarHeaders($rawTarPath);

        $phar = new \PharData($rawTarPath);
        $phar->extractTo($stagedDir, null, true);
        unset($phar);
        @unlink($rawTarPath);

        $stagedReal = realpath($stagedDir);
        if (! $stagedReal) {
            throw new RuntimeException('Unable to resolve staged directory.');
        }

        foreach ($expectedFiles as $meta) {
            $rel = str_replace('/', DIRECTORY_SEPARATOR, (string) ($meta['path'] ?? ''));
            if ($rel === '' || str_contains($rel, '..')) {
                throw new RuntimeException("Unsafe relative path in manifest: {$rel}");
            }
            $stagedFile = $stagedDir . DIRECTORY_SEPARATOR . $rel;
            $fileReal = realpath($stagedFile);
            if (
                ! $fileReal ||
                ! str_starts_with($fileReal, rtrim($stagedReal, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR) ||
                ! is_file($fileReal) ||
                is_link($stagedFile) ||
                ! hash_equals((string) $meta['sha256'], (string) hash_file('sha256', $fileReal))
            ) {
                throw new RuntimeException("Staged media integrity check failed: {$meta['path']}");
            }

            $existingDest = rtrim($finalTargetDir, '\\/') . DIRECTORY_SEPARATOR . $rel;
            if (is_file($existingDest) && ! $overwriteMedia) {
                if (! hash_equals((string) $meta['sha256'], (string) hash_file('sha256', $existingDest))) {
                    throw new RuntimeException("Target media conflict (use --overwrite-media to replace): {$meta['path']}");
                }
            }
        }
    }

    private function decompressGzipToTar(string $gzPath, string $tarPath): void
    {
        $gz = @gzopen($gzPath, 'rb');
        if (! $gz) {
            throw new RuntimeException('Failed opening gzip archive.');
        }

        $out = @fopen($tarPath, 'wb');
        if (! $out) {
            gzclose($gz);
            throw new RuntimeException('Failed creating temporary tar file for inspection.');
        }

        $totalWritten = 0;
        while (! gzeof($gz)) {
            $chunk = gzread($gz, 65536);
            if ($chunk === false) {
                fclose($out);
                gzclose($gz);
                throw new RuntimeException('Corrupt gzip stream in archive.');
            }
            $totalWritten += strlen($chunk);
            if ($totalWritten > self::MAX_ARCHIVE_BYTES) {
                fclose($out);
                gzclose($gz);
                throw new RuntimeException('Archive exceeds maximum allowed uncompressed size.');
            }
            fwrite($out, $chunk);
        }

        fclose($out);
        gzclose($gz);
    }

    /**
     * Inspect raw 512-byte USTAR TAR headers before extraction to reject symlinks, hardlinks,
     * path traversal, absolute/drive paths, null bytes, and excessive entry counts.
     */
    private function validateRawTarHeaders(string $tarPath): void
    {
        $fh = @fopen($tarPath, 'rb');
        if (! $fh) {
            throw new RuntimeException('Unable to inspect tar archive.');
        }

        $entryCount = 0;
        $totalSize = 0;

        try {
            while (! feof($fh)) {
                $header = fread($fh, 512);
                if ($header === false || $header === '') {
                    break;
                }
                if (strlen($header) < 512) {
                    throw new RuntimeException('Truncated TAR header block.');
                }
                // Two consecutive 512-byte zero blocks indicate end of TAR archive
                if ($header === str_repeat("\0", 512)) {
                    break;
                }

                $nameRaw = substr($header, 0, 100);
                $sizeOctal = trim(substr($header, 124, 12), "\0 ");
                $typeFlag = substr($header, 156, 1);
                $prefixRaw = substr($header, 345, 155);

                // Reject symlinks ('2') and hardlinks ('1') unconditionally
                if ($typeFlag === '2' || $typeFlag === '1') {
                    throw new RuntimeException("Rejected archive containing forbidden link entry (type={$typeFlag}).");
                }

                $namePart = explode("\0", $nameRaw, 2)[0];
                $prefixPart = explode("\0", $prefixRaw, 2)[0];
                $fullName = $prefixPart !== '' ? "{$prefixPart}/{$namePart}" : $namePart;

                if (
                    $fullName === '' ||
                    preg_match('/[\x00-\x1f]/', $fullName) === 1 ||
                    str_starts_with($fullName, '/') ||
                    str_starts_with($fullName, '\\') ||
                    preg_match('/^[A-Za-z]:/', $fullName) === 1 ||
                    preg_match('#(^|[/\\\\])\.\.([/\\\\]|$)#', $fullName) === 1
                ) {
                    throw new RuntimeException("Rejected archive entry with unsafe path: {$fullName}");
                }

                $size = $sizeOctal !== '' ? (int) octdec($sizeOctal) : 0;
                if ($size < 0 || ($totalSize + $size) > self::MAX_ARCHIVE_BYTES) {
                    throw new RuntimeException('Archive total payload exceeds safety limit.');
                }
                $totalSize += $size;

                $entryCount++;
                if ($entryCount > self::MAX_ARCHIVE_ENTRIES) {
                    throw new RuntimeException('Archive entry count exceeds safety limit.');
                }

                // Advance past file payload blocks (padded to 512-byte boundary)
                $blocks = (int) ceil($size / 512);
                if ($blocks > 0) {
                    fseek($fh, $blocks * 512, SEEK_CUR);
                }
            }
        } finally {
            fclose($fh);
        }
    }

    private function commitStagedMedia(string $stagedDir, string $finalTargetDir, array $expectedFiles, array &$committedLog): void
    {
        if (is_file($finalTargetDir)) {
            throw new RuntimeException("Target media path is a regular file, not a directory: {$finalTargetDir}");
        }
        if (! is_dir($finalTargetDir) && ! @mkdir($finalTargetDir, 0755, true) && ! is_dir($finalTargetDir)) {
            throw new RuntimeException("Unable to create target media directory: {$finalTargetDir}");
        }
        if (! is_writable($finalTargetDir)) {
            throw new RuntimeException("Target media directory is not writable: {$finalTargetDir}");
        }

        foreach ($expectedFiles as $idx => $meta) {
            if (app()->runningUnitTests() && self::$duringMediaCommitHook !== null) {
                (self::$duringMediaCommitHook)($idx, $meta['path'], $finalTargetDir);
            }

            $rel = str_replace('/', DIRECTORY_SEPARATOR, (string) $meta['path']);
            $src = $stagedDir . DIRECTORY_SEPARATOR . $rel;
            $dst = rtrim($finalTargetDir, '\\/') . DIRECTORY_SEPARATOR . $rel;
            $dstParent = dirname($dst);
            if (! is_dir($dstParent) && ! @mkdir($dstParent, 0755, true) && ! is_dir($dstParent)) {
                throw new RuntimeException("Unable to create subdirectory for restored media: {$meta['path']}");
            }

            $backupBytes = is_file($dst) ? @file_get_contents($dst) : null;
            if (! @copy($src, $dst)) {
                throw new RuntimeException("Failed committing restored media file: {$meta['path']}");
            }
            $committedLog[] = [
                'dst' => $dst,
                'had_previous' => $backupBytes !== null && $backupBytes !== false,
                'previous_bytes' => $backupBytes,
            ];
        }
    }

    private function rollbackCommittedMedia(array $committedLog): void
    {
        foreach (array_reverse($committedLog) as $entry) {
            if ($entry['had_previous']) {
                @file_put_contents($entry['dst'], $entry['previous_bytes']);
            } else {
                @unlink($entry['dst']);
            }
        }
    }

    private function assertTargetDatabaseSafe(string $psql, string $targetDb, bool $allowExisting): void
    {
        $dbHost = config('database.connections.pgsql.host', '127.0.0.1');
        $dbPort = config('database.connections.pgsql.port', '5432');
        $dbUser = config('database.connections.pgsql.username', 'postgres');
        $dbPass = (string) config('database.connections.pgsql.password', '');

        putenv("PGPASSWORD={$dbPass}");
        $cmd = sprintf(
            '"%s" -h %s -p %s -U %s -d %s -t -A -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = \'public\';" 2>&1',
            $psql,
            $dbHost,
            $dbPort,
            $dbUser,
            $targetDb
        );
        exec($cmd, $output, $exitCode);
        putenv('PGPASSWORD');

        if ($exitCode !== 0) {
            throw new RuntimeException("Target database '{$targetDb}' is unreachable or does not exist.");
        }

        $tableCount = (int) trim((string) ($output[0] ?? '0'));
        if ($tableCount > 0 && ! $allowExisting) {
            throw new RuntimeException("Target database '{$targetDb}' already contains {$tableCount} table(s). Pass --allow-existing to permit restore.");
        }
    }

    private function executeSqlRestore(string $psql, string $targetDb, string $sqlPath): void
    {
        $dbHost = config('database.connections.pgsql.host', '127.0.0.1');
        $dbPort = config('database.connections.pgsql.port', '5432');
        $dbUser = config('database.connections.pgsql.username', 'postgres');
        $dbPass = (string) config('database.connections.pgsql.password', '');

        putenv("PGPASSWORD={$dbPass}");
        $cmd = sprintf('"%s" -h %s -p %s -U %s -d %s --single-transaction -v ON_ERROR_STOP=1 -f "%s" 2>&1', $psql, $dbHost, $dbPort, $dbUser, $targetDb, $sqlPath);
        exec($cmd, $output, $exitCode);
        putenv('PGPASSWORD');

        if ($exitCode !== 0) {
            throw new RuntimeException("psql restore failed with exit code {$exitCode}: " . implode("\n", array_slice($output, -5)));
        }
    }

    private function resolvePsql(): ?string
    {
        $ext = DIRECTORY_SEPARATOR === '\\' ? '.exe' : '';
        foreach ([
            "C:\\Program Files\\PostgreSQL\\18\\bin\\psql{$ext}",
            "C:\\Program Files\\PostgreSQL\\17\\bin\\psql{$ext}",
            "C:\\Program Files\\PostgreSQL\\16\\bin\\psql{$ext}",
            "C:\\Program Files\\PostgreSQL\\15\\bin\\psql{$ext}",
            '/usr/bin/psql',
            '/usr/local/bin/psql',
        ] as $candidate) {
            if (is_file($candidate)) {
                return $candidate;
            }
        }
        return null;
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
