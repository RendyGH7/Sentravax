<?php

namespace App\Console\Commands;

use App\Services\Backup\BackupEncryptionService;
use App\Services\Monitoring\OperationalMonitoringService;
use Illuminate\Console\Command;
use RuntimeException;

class SentravaxRestoreCommand extends Command
{
    private const HARD_BLOCKED_DATABASES = ['sentravax_db', 'sentravax_demo', 'postgres', 'template0', 'template1'];
    private const MAX_ARCHIVE_ENTRIES = 10000;
    private const MAX_ARCHIVE_BYTES = 536870912; // 512 MB
    private const MAX_JOURNAL_BYTES = 5242880; // 5 MB
    private const VALID_SQL_STATUSES = ['pending', 'committed', 'skipped'];
    private const VALID_MEDIA_STATUSES = ['pending', 'in_progress', 'rolled_back', 'completed'];

    /**
     * Internal hook strictly for PHPUnit failure-injection testing (inactive outside unit tests).
     */
    public static ?\Closure $duringMediaCommitHook = null;

    protected $signature = 'sentravax:restore
                            {bundleDir : Path to the backup bundle directory containing manifest.json}
                            {--target-db= : Explicitly allowlisted staging PostgreSQL database name for restore}
                            {--public-dir= : Target directory for restored public media}
                            {--private-dir= : Target directory for restored private media}
                            {--journal= : Path to recovery journal JSON file for resumable restore}
                            {--allow-existing : Explicitly permit restore into a target database that already contains tables}
                            {--overwrite-media : Explicitly permit overwriting existing differing media files}
                            {--require-signed-manifest : Fail if manifest does not carry a valid HMAC-SHA256 signature}
                            {--skip-db : Skip PostgreSQL restore (media/checksum verification only)}';

    protected $description = 'Verify manifest HMAC, archive safety, and checksums before restoring with an atomic locked recovery journal';

    public function handle(BackupEncryptionService $encryption, OperationalMonitoringService $monitoring): int
    {
        $bundleDir = rtrim((string) $this->argument('bundleDir'), '\\/');
        $manifestPath = $bundleDir . DIRECTORY_SEPARATOR . 'manifest.json';

        if (! is_file($manifestPath)) {
            $this->error("manifest.json not found in: {$bundleDir}");
            return self::FAILURE;
        }

        $manifestRaw = (string) file_get_contents($manifestPath);
        $manifest = json_decode($manifestRaw, true);
        if (! is_array($manifest) || ! isset($manifest['components']) || ! is_array($manifest['components'])) {
            $this->error('Invalid manifest.json format.');
            return self::FAILURE;
        }

        $manifestSha256 = hash('sha256', $manifestRaw);
        $bundleId = (string) ($manifest['bundle_id'] ?? $manifestSha256);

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

        $journalPath = $this->option('journal') ? (string) $this->option('journal') : null;
        $journalLockFp = null;
        $journalLockPath = null;
        $journal = null;

        if ($journalPath !== null) {
            try {
                [$journalLockFp, $journalLockPath] = $this->acquireJournalLock($journalPath);
                $journal = $this->loadOrInitJournal(
                    $journalPath,
                    $bundleId,
                    $manifestSha256,
                    $this->option('skip-db') ? null : (string) $targetDb,
                    $manifest,
                    $encryption,
                    $hasKey ? (string) $encryptionKey : null
                );
            } catch (\Throwable $e) {
                $this->releaseJournalLock($journalLockFp, $journalLockPath);
                $this->error($e->getMessage());
                return self::FAILURE;
            }
        }

        $tempWorkDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'svx_restore_' . bin2hex(random_bytes(6));
        mkdir($tempWorkDir, 0755, true);

        try {
            $resolvedArtifacts = [];

            // Phase 1: Pre-flight verification & decryption of ALL components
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

            // Phase 2: Validate raw USTAR TAR headers & stage extraction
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
                    $stagedMedia[$key] = ['staged' => $stagedDir, 'target' => $targetDir, 'files' => (array) ($manifest['components'][$key]['files'] ?? [])];
                }
            }

            // Phase 3 & 4: Execute SQL restore (or verify DB non-empty when journal claims sql_status=committed)
            $sqlAlreadyCommitted = $journal !== null && ($journal['sql_status'] ?? '') === 'committed';
            if (! $this->option('skip-db') && isset($resolvedArtifacts['database'])) {
                $psql = $this->resolvePsql();
                if (! $psql) {
                    throw new RuntimeException('psql binary not found.');
                }

                if ($sqlAlreadyCommitted) {
                    $tableCount = $this->countTargetDatabaseTables($psql, (string) $targetDb);
                    if ($tableCount === 0) {
                        throw new RuntimeException("Journal claims sql_status=committed, but target database '{$targetDb}' has 0 tables.");
                    }
                } else {
                    $this->assertTargetDatabaseSafe($psql, (string) $targetDb, (bool) $this->option('allow-existing'));
                    $this->executeSqlRestore($psql, (string) $targetDb, $resolvedArtifacts['database']);

                    if ($journal !== null) {
                        $journal['sql_status'] = 'committed';
                        $journal['media_status'] = 'in_progress';
                        $this->writeJournal($journalPath, $journal, $encryption, $hasKey ? (string) $encryptionKey : null);
                    }
                }
            }

            // Phase 5: Commit staged media with rollback, target symlink check & atomic journal tracking
            $committedLog = [];
            if ($journal !== null && $journal['media_status'] === 'pending') {
                $journal['media_status'] = 'in_progress';
                $this->writeJournal($journalPath, $journal, $encryption, $hasKey ? (string) $encryptionKey : null);
            }

            try {
                foreach ($stagedMedia as $mediaKey => $mediaJob) {
                    $this->commitStagedMedia(
                        $mediaKey,
                        $mediaJob['staged'],
                        $mediaJob['target'],
                        $mediaJob['files'],
                        $committedLog,
                        $journal,
                        $journalPath,
                        $encryption,
                        $hasKey ? (string) $encryptionKey : null
                    );
                }
            } catch (\Throwable $mediaErr) {
                $this->rollbackCommittedMedia($committedLog);
                if ($journal !== null) {
                    $rolledBackPaths = array_flip(array_map(fn ($e) => $e['rel'] ?? '', $committedLog));
                    $journal['promoted_files'] = array_values(array_filter(
                        $journal['promoted_files'],
                        fn ($item) => ! isset($rolledBackPaths[$item['path'] ?? ''])
                    ));
                    $journal['media_status'] = 'rolled_back';
                    $this->writeJournal($journalPath, $journal, $encryption, $hasKey ? (string) $encryptionKey : null);
                }
                $sqlNote = ($sqlAlreadyCommitted || ($journal['sql_status'] ?? '') === 'committed')
                    ? ' SQL restore is committed to staging DB; re-run with the same bundle and --journal to resume media promotion.'
                    : '';
                throw new RuntimeException('Media commit failed (partial media rolled back).' . $sqlNote . ' Cause: ' . $mediaErr->getMessage(), 0, $mediaErr);
            }

            if ($journal !== null) {
                $journal['media_status'] = 'completed';
                $this->writeJournal($journalPath, $journal, $encryption, $hasKey ? (string) $encryptionKey : null);
            }

            $monitoring->recordRestoreResult('HEALTHY', [
                'bundle_id' => $bundleId,
                'target_db' => $this->option('skip-db') ? 'skipped' : (string) $targetDb,
            ]);
            $this->info("Restore verification succeeded for bundle: {$bundleDir}");
            return self::SUCCESS;
        } catch (\Throwable $e) {
            $monitoring->recordRestoreResult('FAILED', [
                'bundle_id' => $bundleId ?? null,
                'error' => $e->getMessage(),
            ]);
            $this->error('Restore failed: ' . $e->getMessage());
            return self::FAILURE;
        } finally {
            $this->cleanupDir($tempWorkDir);
            $this->releaseJournalLock($journalLockFp, $journalLockPath);
        }
    }

    /**
     * Acquire an exclusive non-blocking lock so two restore processes cannot share one journal.
     *
     * @return array{0: resource, 1: string}
     */
    private function acquireJournalLock(string $journalPath): array
    {
        $parent = dirname($journalPath);
        if (! is_dir($parent) && ! @mkdir($parent, 0755, true) && ! is_dir($parent)) {
            throw new RuntimeException("Unable to create recovery journal directory: {$parent}");
        }

        $lockPath = $journalPath . '.lock';
        if (is_link($lockPath)) {
            throw new RuntimeException("Recovery journal lock file cannot be a symbolic link: {$lockPath}");
        }

        // Persistent lock file (intentionally never unlinked) avoids the POSIX flock() unlink race.
        $fp = @fopen($lockPath, 'c+');
        if (! $fp || ! flock($fp, LOCK_EX | LOCK_NB)) {
            if ($fp) {
                fclose($fp);
            }
            throw new RuntimeException("Recovery journal is locked by another active restore process: {$journalPath}");
        }

        return [$fp, $lockPath];
    }

    private function releaseJournalLock($fp, ?string $lockPath): void
    {
        if (is_resource($fp)) {
            @flock($fp, LOCK_UN);
            @fclose($fp);
        }
    }

    private function loadOrInitJournal(
        string $journalPath,
        string $bundleId,
        string $manifestSha256,
        ?string $targetDb,
        array $manifest,
        BackupEncryptionService $encryption,
        ?string $rawMasterKey
    ): array {
        if (! is_file($journalPath)) {
            $journal = [
                'journal_version' => '1.0',
                'bundle_id' => $bundleId,
                'manifest_sha256' => $manifestSha256,
                'target_db' => $targetDb,
                'sql_status' => $targetDb === null ? 'skipped' : 'pending',
                'media_status' => 'pending',
                'promoted_files' => [],
                'updated_at' => now()->toIso8601String(),
            ];
            $this->writeJournal($journalPath, $journal, $encryption, $rawMasterKey);
            return $journal;
        }

        if (is_link($journalPath)) {
            throw new RuntimeException('Recovery journal cannot be a symbolic link.');
        }

        $size = @filesize($journalPath);
        if ($size === false || $size > self::MAX_JOURNAL_BYTES) {
            throw new RuntimeException('Recovery journal size is invalid or exceeds safety limit.');
        }

        $decoded = json_decode((string) file_get_contents($journalPath), true);
        if (
            ! is_array($decoded) ||
            ($decoded['journal_version'] ?? null) !== '1.0' ||
            ! is_string($decoded['bundle_id'] ?? null) || $decoded['bundle_id'] === '' ||
            ! is_string($decoded['manifest_sha256'] ?? null) || $decoded['manifest_sha256'] === '' ||
            ! in_array($decoded['sql_status'] ?? null, self::VALID_SQL_STATUSES, true) ||
            ! in_array($decoded['media_status'] ?? null, self::VALID_MEDIA_STATUSES, true) ||
            ! isset($decoded['promoted_files']) ||
            ! is_array($decoded['promoted_files'])
        ) {
            throw new RuntimeException('Corrupt or incomplete recovery journal. Inspect staging target manually before clearing the journal.');
        }

        $journalAlg = $decoded['integrity']['algorithm'] ?? null;
        if ($journalAlg !== null && $journalAlg !== 'none') {
            if ($journalAlg !== 'hmac-sha256' || $rawMasterKey === null || ! $encryption->verifyJournalSignature($decoded, $rawMasterKey)) {
                throw new RuntimeException('Recovery journal HMAC-SHA256 verification failed (missing key, wrong key, or tampered journal).');
            }
        } elseif ($rawMasterKey !== null) {
            throw new RuntimeException('Recovery journal lacks required HMAC-SHA256 signature while BACKUP_ENCRYPTION_KEY is active.');
        }

        if ($decoded['bundle_id'] !== $bundleId || ! hash_equals((string) $decoded['manifest_sha256'], $manifestSha256)) {
            throw new RuntimeException('Recovery journal belongs to a different backup bundle. Refusing mixed-bundle recovery.');
        }

        if (($decoded['target_db'] ?? null) !== $targetDb) {
            throw new RuntimeException('Recovery journal target_db does not match current --target-db.');
        }

        // Cross-check promoted_files entries against manifest component files
        $manifestLookup = [];
        foreach (['public_media', 'private_media'] as $mk) {
            foreach ((array) ($manifest['components'][$mk]['files'] ?? []) as $meta) {
                $manifestLookup["{$mk}|{$meta['path']}"] = (string) $meta['sha256'];
            }
        }

        foreach ($decoded['promoted_files'] as $pf) {
            if (! is_array($pf) || empty($pf['target']) || empty($pf['path']) || empty($pf['sha256'])) {
                throw new RuntimeException('Malformed promoted_files entry in recovery journal.');
            }
            $lookupKey = "{$pf['target']}|{$pf['path']}";
            if (! isset($manifestLookup[$lookupKey]) || ! hash_equals($manifestLookup[$lookupKey], (string) $pf['sha256'])) {
                throw new RuntimeException("Recovery journal promoted_files entry does not match manifest: {$pf['path']}");
            }
        }

        return $decoded;
    }

    private function writeJournal(string $journalPath, array &$journal, BackupEncryptionService $encryption, ?string $rawMasterKey): void
    {
        $journal['updated_at'] = now()->toIso8601String();
        unset($journal['integrity']);

        if ($rawMasterKey !== null) {
            $journal['integrity'] = [
                'algorithm' => 'hmac-sha256',
                'kdf' => 'hkdf-sha256',
                'hmac' => $encryption->signJournal($journal, $rawMasterKey),
            ];
        }

        $json = json_encode($journal, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        if ($json === false) {
            throw new RuntimeException('Failed encoding recovery journal.');
        }

        $tmpPath = $journalPath . '.tmp.' . bin2hex(random_bytes(8));
        if (@file_put_contents($tmpPath, $json, LOCK_EX) === false) {
            @unlink($tmpPath);
            throw new RuntimeException("Failed writing temporary recovery journal: {$tmpPath}");
        }
        @chmod($tmpPath, 0600);

        if (! @rename($tmpPath, $journalPath)) {
            @unlink($tmpPath);
            throw new RuntimeException("Failed atomically replacing recovery journal: {$journalPath}");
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
            if (is_link($existingDest)) {
                throw new RuntimeException("Target destination is a symbolic link: {$meta['path']}");
            }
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
                if ($header === str_repeat("\0", 512)) {
                    break;
                }

                $nameRaw = substr($header, 0, 100);
                $sizeOctal = trim(substr($header, 124, 12), "\0 ");
                $typeFlag = substr($header, 156, 1);
                $prefixRaw = substr($header, 345, 155);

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

                $blocks = (int) ceil($size / 512);
                if ($blocks > 0) {
                    fseek($fh, $blocks * 512, SEEK_CUR);
                }
            }
        } finally {
            fclose($fh);
        }
    }

    private function commitStagedMedia(
        string $mediaKey,
        string $stagedDir,
        string $finalTargetDir,
        array $expectedFiles,
        array &$committedLog,
        ?array &$journal,
        ?string $journalPath,
        BackupEncryptionService $encryption,
        ?string $rawMasterKey
    ): void {
        if (is_link($finalTargetDir)) {
            throw new RuntimeException("Target media directory cannot be a symbolic link: {$finalTargetDir}");
        }
        if (is_file($finalTargetDir)) {
            throw new RuntimeException("Target media path is a regular file, not a directory: {$finalTargetDir}");
        }
        if (! is_dir($finalTargetDir) && ! @mkdir($finalTargetDir, 0755, true) && ! is_dir($finalTargetDir)) {
            throw new RuntimeException("Unable to create target media directory: {$finalTargetDir}");
        }
        if (! is_writable($finalTargetDir)) {
            throw new RuntimeException("Target media directory is not writable: {$finalTargetDir}");
        }

        $targetRootReal = realpath($finalTargetDir);
        if (! $targetRootReal) {
            throw new RuntimeException("Unable to resolve target media directory: {$finalTargetDir}");
        }
        $normalizedRoot = rtrim($targetRootReal, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;

        foreach ($expectedFiles as $idx => $meta) {
            if (app()->runningUnitTests() && self::$duringMediaCommitHook !== null) {
                (self::$duringMediaCommitHook)($idx, $meta['path'], $finalTargetDir);
            }

            $rel = str_replace('/', DIRECTORY_SEPARATOR, (string) $meta['path']);
            $src = $stagedDir . DIRECTORY_SEPARATOR . $rel;
            $dst = rtrim($finalTargetDir, '\\/') . DIRECTORY_SEPARATOR . $rel;
            $dstParent = dirname($dst);

            $this->assertNoSymlinksInRelativePath($finalTargetDir, $rel);
            if (! is_dir($dstParent) && ! @mkdir($dstParent, 0755, true) && ! is_dir($dstParent)) {
                throw new RuntimeException("Unable to create subdirectory for restored media: {$meta['path']}");
            }

            $parentReal = realpath($dstParent);
            if (! $parentReal || ($parentReal !== $targetRootReal && ! str_starts_with($parentReal . DIRECTORY_SEPARATOR, $normalizedRoot))) {
                throw new RuntimeException("Target path escapes restore directory: {$meta['path']}");
            }
            if (is_link($dst)) {
                throw new RuntimeException("Target file path is a symbolic link: {$meta['path']}");
            }

            if (is_file($dst) && hash_equals((string) $meta['sha256'], (string) hash_file('sha256', $dst))) {
                $this->recordPromotedFile($journal, $journalPath, $mediaKey, (string) $meta['path'], (string) $meta['sha256'], $encryption, $rawMasterKey);
                continue;
            }

            $backupBytes = is_file($dst) ? @file_get_contents($dst) : null;
            if (! @copy($src, $dst)) {
                throw new RuntimeException("Failed committing restored media file: {$meta['path']}");
            }
            $committedLog[] = [
                'rel' => (string) $meta['path'],
                'dst' => $dst,
                'had_previous' => $backupBytes !== null && $backupBytes !== false,
                'previous_bytes' => $backupBytes,
            ];
            $this->recordPromotedFile($journal, $journalPath, $mediaKey, (string) $meta['path'], (string) $meta['sha256'], $encryption, $rawMasterKey);
        }
    }

    private function assertNoSymlinksInRelativePath(string $rootDir, string $relPath): void
    {
        $parts = array_filter(explode(DIRECTORY_SEPARATOR, $relPath), fn ($p) => $p !== '');
        $current = rtrim($rootDir, '\\/');
        foreach ($parts as $part) {
            if ($part === '.' || $part === '..') {
                throw new RuntimeException("Unsafe path segment in restore path: {$relPath}");
            }
            $current .= DIRECTORY_SEPARATOR . $part;
            if (is_link($current)) {
                throw new RuntimeException("Symbolic link encountered inside target restore path: {$relPath}");
            }
        }
    }

    private function recordPromotedFile(
        ?array &$journal,
        ?string $journalPath,
        string $mediaKey,
        string $path,
        string $sha256,
        BackupEncryptionService $encryption,
        ?string $rawMasterKey
    ): void {
        if ($journal === null || $journalPath === null) {
            return;
        }
        foreach ($journal['promoted_files'] as $existing) {
            if (($existing['target'] ?? '') === $mediaKey && ($existing['path'] ?? '') === $path) {
                return;
            }
        }
        $journal['promoted_files'][] = [
            'target' => $mediaKey,
            'path' => $path,
            'sha256' => $sha256,
        ];
        $this->writeJournal($journalPath, $journal, $encryption, $rawMasterKey);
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

    private function countTargetDatabaseTables(string $psql, string $targetDb): int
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

        return (int) trim((string) ($output[0] ?? '0'));
    }

    private function assertTargetDatabaseSafe(string $psql, string $targetDb, bool $allowExisting): void
    {
        $tableCount = $this->countTargetDatabaseTables($psql, $targetDb);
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
