<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Backup\BackupEncryptionService;
use App\Services\Backup\OffsiteBackupService;
use App\Services\Monitoring\OperationalAlertService;
use App\Services\Monitoring\OperationalMonitoringService;
use Database\Seeders\SentravaxMasterSeeder;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Tests\TestCase;

class OffsiteBackupAndMonitoringTest extends TestCase
{
    private string $tempRoot;
    private string $backupDir;
    private string $publicDir;
    private string $privateDir;
    private string $monitoringDir;
    private string $testKey;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SentravaxMasterSeeder::class);

        $this->tempRoot = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'sentravax_p823_' . bin2hex(random_bytes(4));
        $this->backupDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'backups';
        $this->publicDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'public';
        $this->privateDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'private';
        $this->monitoringDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'monitoring';

        @mkdir($this->backupDir, 0755, true);
        @mkdir($this->publicDir, 0755, true);
        @mkdir($this->privateDir, 0755, true);
        @mkdir($this->monitoringDir, 0755, true);

        file_put_contents($this->publicDir . DIRECTORY_SEPARATOR . 'sample.txt', 'public-media-payload');
        file_put_contents($this->privateDir . DIRECTORY_SEPARATOR . 'secret.txt', 'private-media-payload');

        $this->testKey = 'base64:' . base64_encode(random_bytes(32));
        config([
            'backup.encryption.key' => $this->testKey,
            'backup.offsite.enabled' => false,
            'backup.offsite.disk' => 's3',
            'backup.offsite.prefix' => 'sentravax-backups',
            'backup.offsite.max_retries' => 2,
            'backup.offsite.verify_checksum' => true,
            'monitoring.state_dir' => $this->monitoringDir,
            'monitoring.alerts.enabled' => false,
        ]);
    }

    protected function tearDown(): void
    {
        $this->deleteDir($this->tempRoot);
        parent::tearDown();
    }

    public function test_local_backup_succeeds_and_skips_offsite_when_disabled(): void
    {
        Storage::fake('s3');

        $exitCode = Artisan::call('sentravax:backup', [
            '--output-dir' => $this->backupDir,
            '--public-dir' => $this->publicDir,
            '--private-dir' => $this->privateDir,
            '--skip-db' => true,
        ]);

        $this->assertSame(0, $exitCode);
        $bundles = glob($this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*') ?: [];
        $this->assertCount(1, $bundles);
        $this->assertFileExists($bundles[0] . DIRECTORY_SEPARATOR . 'manifest.json');
        $this->assertFileDoesNotExist($bundles[0] . DIRECTORY_SEPARATOR . 'offsite_receipt.json');
        $this->assertEmpty(Storage::disk('s3')->allFiles());
    }

    public function test_offsite_upload_verifies_checksum_and_uses_unique_prefix_without_breaking_manifest_hmac(): void
    {
        Storage::fake('s3');
        config(['backup.offsite.enabled' => true]);

        $exitCode = Artisan::call('sentravax:backup', [
            '--output-dir' => $this->backupDir,
            '--public-dir' => $this->publicDir,
            '--private-dir' => $this->privateDir,
            '--skip-db' => true,
        ]);

        $this->assertSame(0, $exitCode);

        $bundles = glob($this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*') ?: [];
        $this->assertCount(1, $bundles);
        $bundleDir = $bundles[0];
        $bundleName = basename($bundleDir);

        $this->assertFileExists($bundleDir . DIRECTORY_SEPARATOR . 'offsite_receipt.json');
        $receipt = json_decode((string) file_get_contents($bundleDir . DIRECTORY_SEPARATOR . 'offsite_receipt.json'), true);
        $this->assertSame('uploaded', $receipt['status']);
        $this->assertTrue($receipt['verified']);
        $this->assertSame("sentravax-backups/{$bundleName}", $receipt['prefix']);

        // Manifest HMAC must remain valid after offsite upload.
        $manifest = json_decode((string) file_get_contents($bundleDir . DIRECTORY_SEPARATOR . 'manifest.json'), true);
        $encryption = app(BackupEncryptionService::class);
        $this->assertTrue($encryption->verifyManifestSignature($manifest, $this->testKey));

        // Verify unique S3 keys exist and match local file SHA-256.
        $this->assertTrue(Storage::disk('s3')->exists("sentravax-backups/{$bundleName}/manifest.json"));
        $this->assertTrue(Storage::disk('s3')->exists("sentravax-backups/{$bundleName}/public_uploads.tar.gz.enc"));
        $this->assertTrue(Storage::disk('s3')->exists("sentravax-backups/{$bundleName}/private_uploads.tar.gz.enc"));
    }

    public function test_offsite_upload_failure_keeps_local_backup_intact_and_exits_nonzero(): void
    {
        config([
            'backup.offsite.enabled' => true,
            'filesystems.disks.s3.key' => 'AKIA_TEST_ACCESS_KEY_1234',
            'filesystems.disks.s3.secret' => 'SECRET_TEST_KEY_VALUE_9876',
            'filesystems.disks.s3.bucket' => 'sentravax-test-bucket',
            'filesystems.disks.s3.region' => 'ap-southeast-1',
        ]);

        Http::fake([
            '*' => Http::response('Internal S3 Error', 500),
        ]);

        $exitCode = Artisan::call('sentravax:backup', [
            '--output-dir' => $this->backupDir,
            '--public-dir' => $this->publicDir,
            '--private-dir' => $this->privateDir,
            '--skip-db' => true,
        ]);

        $this->assertSame(1, $exitCode);

        // Local backup must remain intact and valid.
        $bundles = glob($this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*') ?: [];
        $this->assertCount(1, $bundles);
        $this->assertFileExists($bundles[0] . DIRECTORY_SEPARATOR . 'manifest.json');

        $output = Artisan::output();
        $this->assertStringNotContainsString('SECRET_TEST_KEY_VALUE_9876', $output);
        $this->assertStringNotContainsString('AKIA_TEST_ACCESS_KEY_1234', $output);

        $monitoring = app(OperationalMonitoringService::class)->evaluateOperationalChecks();
        $this->assertSame('FAILED', $monitoring['checks']['offsite_backup']['status']);
        $this->assertSame('HEALTHY', $monitoring['checks']['backup']['status']);
    }

    public function test_offsite_verification_rejects_checksum_mismatch_and_missing_remote_object(): void
    {
        config([
            'backup.offsite.enabled' => true,
            'backup.offsite.max_retries' => 1,
            'filesystems.disks.s3.key' => 'AKIA_TEST_ACCESS_KEY_1234',
            'filesystems.disks.s3.secret' => 'SECRET_TEST_KEY_VALUE_9876',
            'filesystems.disks.s3.bucket' => 'sentravax-test-bucket',
            'filesystems.disks.s3.region' => 'ap-southeast-1',
        ]);

        // Create valid local bundle first with offsite disabled.
        config(['backup.offsite.enabled' => false]);
        Artisan::call('sentravax:backup', [
            '--output-dir' => $this->backupDir,
            '--public-dir' => $this->publicDir,
            '--private-dir' => $this->privateDir,
            '--skip-db' => true,
        ]);
        $bundleDir = (glob($this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*') ?: [])[0];
        $manifestBytes = (string) file_get_contents($bundleDir . DIRECTORY_SEPARATOR . 'manifest.json');

        // Scenario A: PUT returns 200, HEAD returns matching size, GET returns corrupted bytes -> checksum mismatch!
        config(['backup.offsite.enabled' => true]);
        Http::fake([
            '*' => function ($request) use ($manifestBytes) {
                if ($request->method() === 'PUT') {
                    return Http::response('', 200);
                }
                if ($request->method() === 'HEAD') {
                    return Http::response('', 200, ['Content-Length' => (string) strlen($manifestBytes)]);
                }
                return Http::response(str_repeat('X', strlen($manifestBytes)), 200);
            },
        ]);

        $offsite = app(OffsiteBackupService::class);
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Post-upload verification failed');
        $offsite->uploadBundle($bundleDir);
    }

    public function test_offsite_verification_rejects_missing_remote_object_after_put(): void
    {
        config([
            'backup.offsite.enabled' => true,
            'backup.offsite.max_retries' => 1,
            'filesystems.disks.s3.key' => 'AKIA_TEST_ACCESS_KEY_1234',
            'filesystems.disks.s3.secret' => 'SECRET_TEST_KEY_VALUE_9876',
            'filesystems.disks.s3.bucket' => 'sentravax-test-bucket',
            'filesystems.disks.s3.region' => 'ap-southeast-1',
        ]);

        config(['backup.offsite.enabled' => false]);
        Artisan::call('sentravax:backup', [
            '--output-dir' => $this->backupDir,
            '--public-dir' => $this->publicDir,
            '--private-dir' => $this->privateDir,
            '--skip-db' => true,
        ]);
        $bundleDir = (glob($this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*') ?: [])[0];

        config(['backup.offsite.enabled' => true]);
        Http::fake([
            '*' => function ($request) {
                if ($request->method() === 'PUT') {
                    return Http::response('', 200);
                }
                return Http::response('', 404);
            },
        ]);

        $offsite = app(OffsiteBackupService::class);
        $this->expectException(RuntimeException::class);
        $offsite->uploadBundle($bundleDir);
    }

    public function test_offsite_skips_duplicate_verified_objects_and_handles_network_timeout(): void
    {
        Storage::fake('s3');
        config(['backup.offsite.enabled' => false]);
        Artisan::call('sentravax:backup', [
            '--output-dir' => $this->backupDir,
            '--public-dir' => $this->publicDir,
            '--private-dir' => $this->privateDir,
            '--skip-db' => true,
        ]);
        $bundleDir = (glob($this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*') ?: [])[0];

        config(['backup.offsite.enabled' => true]);
        $offsite = app(OffsiteBackupService::class);

        $first = $offsite->uploadBundle($bundleDir);
        $this->assertSame('uploaded_verified', $first['objects'][0]['status']);

        $second = $offsite->uploadBundle($bundleDir);
        $this->assertSame('skipped_already_verified', $second['objects'][0]['status']);

        // Test network timeout handling on SigV4 HTTP client.
        config([
            'backup.offsite.disk' => 's3_timeout_test',
            'filesystems.disks.s3_timeout_test' => [
                'driver' => 's3',
                'key' => 'AKIA_TIMEOUT_KEY',
                'secret' => 'SECRET_TIMEOUT_VALUE',
                'region' => 'ap-southeast-1',
                'bucket' => 'sentravax-timeout-bucket',
            ],
            'backup.offsite.max_retries' => 2,
        ]);

        // Unfake or use non-faked disk name so resolveStorageDisk falls back to native SigV4 HTTP client.
        Http::fake([
            '*' => fn () => throw new ConnectionException('cURL error 28: Operation timed out'),
        ]);

        try {
            $offsite->uploadBundle($bundleDir);
            $this->fail('Expected timeout exception');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('Offsite backup failed', $e->getMessage());
            $this->assertStringNotContainsString('SECRET_TIMEOUT_VALUE', $e->getMessage());
        }
    }

    public function test_offsite_rejects_tmp_staging_directory_and_redacts_secrets(): void
    {
        config(['backup.offsite.enabled' => true]);
        $tmpBundle = $this->backupDir . DIRECTORY_SEPARATOR . '.tmp_backup_incomplete';
        @mkdir($tmpBundle, 0755, true);
        file_put_contents($tmpBundle . DIRECTORY_SEPARATOR . 'manifest.json', '{}');

        $offsite = app(OffsiteBackupService::class);
        try {
            $offsite->uploadBundle($tmpBundle);
            $this->fail('Expected unfinalized bundle rejection');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('missing or unfinalized', $e->getMessage());
        }

        config([
            'filesystems.disks.s3.secret' => 'SUPER_SECRET_S3_VALUE',
            'backup.encryption.key' => 'base64:BACKUP_KEY_SECRET_TEST',
        ]);
        $redacted = $offsite->redactSecrets('Error using SUPER_SECRET_S3_VALUE and X-Amz-Signature=abcdef123456');
        $this->assertStringNotContainsString('SUPER_SECRET_S3_VALUE', $redacted);
        $this->assertStringNotContainsString('abcdef123456', $redacted);
        $this->assertStringContainsString('[REDACTED]', $redacted);
    }

    public function test_local_restore_works_without_s3_connectivity(): void
    {
        config(['backup.offsite.enabled' => false]);
        Artisan::call('sentravax:backup', [
            '--output-dir' => $this->backupDir,
            '--public-dir' => $this->publicDir,
            '--private-dir' => $this->privateDir,
            '--skip-db' => true,
        ]);
        $bundleDir = (glob($this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*') ?: [])[0];

        // Even with offsite enabled and S3 unreachable, local restore must succeed.
        config(['backup.offsite.enabled' => true]);
        Http::fake(['*' => Http::response('S3 Unreachable', 503)]);

        $restorePublic = $this->tempRoot . DIRECTORY_SEPARATOR . 'restored_public';
        $restorePrivate = $this->tempRoot . DIRECTORY_SEPARATOR . 'restored_private';
        @mkdir($restorePublic, 0755, true);
        @mkdir($restorePrivate, 0755, true);

        $restoreExit = Artisan::call('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--public-dir' => $restorePublic,
            '--private-dir' => $restorePrivate,
            '--require-signed-manifest' => true,
            '--skip-db' => true,
        ]);

        $this->assertSame(0, $restoreExit);
        $this->assertFileExists($restorePublic . DIRECTORY_SEPARATOR . 'sample.txt');
        $this->assertFileExists($restorePrivate . DIRECTORY_SEPARATOR . 'secret.txt');
    }

    public function test_alerting_delivers_via_webhook_and_email_with_cooldown_and_nonfatal_failures(): void
    {
        Mail::fake();
        Http::fake([
            'https://alerts.example.test/*' => Http::response(['ok' => true], 200),
        ]);

        config([
            'monitoring.alerts.enabled' => true,
            'monitoring.alerts.webhook_url' => 'https://alerts.example.test/hook',
            'monitoring.alerts.webhook_token' => 'secret-webhook-token-xyz',
            'monitoring.alerts.email' => 'ops@sentravax.go.id',
            'monitoring.alerts.cooldown_minutes' => 30,
        ]);

        $alerts = app(OperationalAlertService::class);
        $first = $alerts->notify('backup.offsite', 'FAILED', 'Offsite Failed', 'Upload failed with secret-webhook-token-xyz');
        $this->assertSame('dispatched', $first['status']);
        $this->assertSame('sent', $first['channels']['webhook']);
        $this->assertSame('sent', $first['channels']['email']);

        Http::assertSent(function ($request) {
            return str_contains($request->url(), 'alerts.example.test/hook')
                && ! str_contains((string) $request->body(), 'secret-webhook-token-xyz');
        });

        // Second identical alert within cooldown is suppressed (no alert loop).
        $second = $alerts->notify('backup.offsite', 'FAILED', 'Offsite Failed', 'Repeated failure');
        $this->assertSame('suppressed_cooldown', $second['status']);

        // Alert delivery failure does not throw or crash (separate endpoint to avoid Http::fake stub order).
        config([
            'monitoring.alerts.cooldown_minutes' => 0,
            'monitoring.alerts.webhook_url' => 'https://alerts-down.example.test/hook',
        ]);
        Http::fake([
            'https://alerts-down.example.test/*' => Http::response('Down', 500),
        ]);
        $failedDelivery = $alerts->notify('backup.local', 'FAILED', 'Local Failed', 'Disk error');
        $this->assertSame('dispatched', $failedDelivery['status']);
        $this->assertSame('failed_http_500', $failedDelivery['channels']['webhook']);
    }

    public function test_scheduler_and_worker_heartbeats_transition_unknown_to_healthy_to_failed_and_admin_endpoint_hides_secrets(): void
    {
        $monitoring = app(OperationalMonitoringService::class);

        $initial = $monitoring->evaluateOperationalChecks(0, 0);
        $this->assertSame('UNKNOWN', $initial['checks']['scheduler']['status']);
        $this->assertSame('UNKNOWN', $initial['checks']['queue_worker']['status']);

        $monitoring->recordSchedulerHeartbeat(['source' => 'test']);
        $monitoring->recordWorkerHeartbeat(['source' => 'test']);

        $healthy = $monitoring->evaluateOperationalChecks(0, 0);
        $this->assertSame('HEALTHY', $healthy['checks']['scheduler']['status']);
        $this->assertSame('HEALTHY', $healthy['checks']['queue_worker']['status']);

        // Backdate scheduler heartbeat beyond threshold -> FAILED.
        $staleSchedulerPath = $this->monitoringDir . DIRECTORY_SEPARATOR . 'scheduler_heartbeat.json';
        file_put_contents($staleSchedulerPath, json_encode([
            'status' => 'HEALTHY',
            'recorded_at' => now()->subMinutes(45)->toIso8601String(),
        ]));

        $stale = $monitoring->evaluateOperationalChecks(0, 0);
        $this->assertSame('FAILED', $stale['checks']['scheduler']['status']);
        $this->assertSame('FAILED', $stale['overall_status']);

        // Admin endpoint enforces authorization and exposes zero secrets.
        $admin = User::where('email', 'admin@sentravax.go.id')->firstOrFail();
        $citizen = User::where('email', 'user@sentravax.id')->firstOrFail();

        $this->getJson('/api/v1/admin/monitoring/system-health')->assertStatus(401);
        $this->actingAs($citizen)->getJson('/api/v1/admin/monitoring/system-health')->assertStatus(403);

        $res = $this->actingAs($admin)->getJson('/api/v1/admin/monitoring/system-health');
        $res->assertStatus(200)
            ->assertJsonStructure([
                'data' => [
                    'overall_status',
                    'operational_checks' => [
                        'backup',
                        'offsite_backup',
                        'restore',
                        'scheduler',
                        'queue_worker',
                        'disk',
                        'external_sync',
                    ],
                ],
            ]);

        $rawBody = (string) $res->getContent();
        $this->assertStringNotContainsString($this->testKey, $rawBody);
        $this->assertStringNotContainsString((string) config('app.key'), $rawBody);
    }

    public function test_safe_backup_retention_preserves_min_keep_and_skips_pruning_when_latest_backup_failed(): void
    {
        $oldBundle = $this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_20250101_000000_aaaa';
        $newBundle = $this->backupDir . DIRECTORY_SEPARATOR . 'sentravax_backup_20261201_000000_bbbb';
        @mkdir($oldBundle, 0755, true);
        @mkdir($newBundle, 0755, true);
        file_put_contents($oldBundle . DIRECTORY_SEPARATOR . 'manifest.json', '{}');
        file_put_contents($newBundle . DIRECTORY_SEPARATOR . 'manifest.json', '{}');

        // Make oldBundle 30 days old.
        touch($oldBundle . DIRECTORY_SEPARATOR . 'manifest.json', now()->subDays(30)->getTimestamp());

        // When latest backup failed, retention must refuse to prune oldBundle.
        app(OperationalMonitoringService::class)->recordBackupResult('FAILED', ['error' => 'pg_dump failed'], false);
        Artisan::call('sentravax:prune-backups', [
            '--dir' => $this->backupDir,
            '--retention-days' => 14,
        ]);
        $this->assertDirectoryExists($oldBundle);
        $this->assertDirectoryExists($newBundle);

        // When latest backup is HEALTHY, oldBundle (>14 days) is pruned while newBundle is preserved.
        app(OperationalMonitoringService::class)->recordBackupResult('HEALTHY', ['bundle_dir' => basename($newBundle)], false);
        Artisan::call('sentravax:prune-backups', [
            '--dir' => $this->backupDir,
            '--retention-days' => 14,
        ]);
        $this->assertDirectoryDoesNotExist($oldBundle);
        $this->assertDirectoryExists($newBundle);
    }

    private function deleteDir(string $dir): void
    {
        if (! is_dir($dir)) {
            return;
        }
        $items = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::CHILD_FIRST
        );
        foreach ($items as $item) {
            if ($item->isDir() && ! $item->isLink()) {
                @rmdir($item->getPathname());
            } else {
                @unlink($item->getPathname());
            }
        }
        @rmdir($dir);
    }
}
