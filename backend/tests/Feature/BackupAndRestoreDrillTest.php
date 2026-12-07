<?php

namespace Tests\Feature;

use App\Services\Backup\BackupEncryptionService;
use Illuminate\Support\Facades\Config;
use RuntimeException;
use Tests\TestCase;

class BackupAndRestoreDrillTest extends TestCase
{
    private string $tempRoot;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tempRoot = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'svx_backup_test_' . uniqid();
        mkdir($this->tempRoot, 0755, true);
    }

    protected function tearDown(): void
    {
        $this->cleanupDir($this->tempRoot);
        parent::tearDown();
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

    private function createSampleEncryptedBundle(string $key, bool $emptyMedia = false): array
    {
        $publicSrc = $this->tempRoot . DIRECTORY_SEPARATOR . 'src_public_' . uniqid();
        $privateSrc = $this->tempRoot . DIRECTORY_SEPARATOR . 'src_private_' . uniqid();
        $outputDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'backups_' . uniqid();

        mkdir($publicSrc . DIRECTORY_SEPARATOR . 'banners', 0755, true);
        mkdir($privateSrc . DIRECTORY_SEPARATOR . 'community_reports', 0755, true);
        mkdir($outputDir, 0755, true);

        $pubFile = $publicSrc . DIRECTORY_SEPARATOR . 'banners' . DIRECTORY_SEPARATOR . 'hero.txt';
        $privFile = $privateSrc . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'evidence_99.jpg';

        if (! $emptyMedia) {
            file_put_contents($pubFile, 'PUBLIC-BANNER-BYTES');
            file_put_contents($privFile, "\xFF\xD8\xFF\xE0PRIVATE-EVIDENCE-BYTES");
        }

        Config::set('backup.encryption.key', $key);

        $this->artisan('sentravax:backup', [
            '--output-dir' => $outputDir,
            '--public-dir' => $publicSrc,
            '--private-dir' => $privateSrc,
            '--skip-db' => true,
        ])->assertExitCode(0);

        $bundles = glob($outputDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*');
        $this->assertCount(1, $bundles);

        return [
            'bundleDir' => $bundles[0],
            'pubFile' => $pubFile,
            'privFile' => $privFile,
        ];
    }

    public function test_encryption_rejects_ambiguous_key_wrong_key_one_byte_flip_truncation_and_bad_header(): void
    {
        $service = new BackupEncryptionService();
        $key = 'base64:' . base64_encode(random_bytes(32));
        $wrongKey = 'base64:' . base64_encode(random_bytes(32));

        // Ambiguous plain 32-char ASCII string must be rejected
        try {
            $service->parseKey('12345678901234567890123456789012');
            $this->fail('Expected ambiguous plain 32-char key to be rejected.');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('base64:', $e->getMessage());
        }

        $plainPath = $this->tempRoot . DIRECTORY_SEPARATOR . 'sample.txt';
        file_put_contents($plainPath, 'SENTRAVAX-CONFIDENTIAL-DR-PAYLOAD');

        $meta = $service->encryptFile($plainPath, $key);
        $encPath = $meta['encrypted_path'];

        // 1. Wrong key fails safely without leaking key or plaintext
        try {
            $service->decryptToString($encPath, $wrongKey);
            $this->fail('Expected wrong key to fail.');
        } catch (RuntimeException $e) {
            $this->assertStringNotContainsString('SENTRAVAX-CONFIDENTIAL', $e->getMessage());
            $this->assertStringNotContainsString(substr($wrongKey, 7), $e->getMessage());
        }

        // 3. One-byte flip in ciphertext fails GCM authentication tag
        $bytes = file_get_contents($encPath);
        $flipped = $bytes;
        $idx = strlen($flipped) - 2;
        $flipped[$idx] = chr(ord($flipped[$idx]) ^ 0x01);
        $flippedPath = $this->tempRoot . DIRECTORY_SEPARATOR . 'flipped.enc';
        file_put_contents($flippedPath, $flipped);
        try {
            $service->decryptToString($flippedPath, $key);
            $this->fail('Expected 1-byte flipped ciphertext to fail.');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('authentication tag', $e->getMessage());
        }

        // 4. Truncated file fails
        $truncatedPath = $this->tempRoot . DIRECTORY_SEPARATOR . 'truncated.enc';
        file_put_contents($truncatedPath, substr($bytes, 0, 12));
        try {
            $service->decryptToString($truncatedPath, $key);
            $this->fail('Expected truncated encrypted file to fail.');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('truncated', $e->getMessage());
        }

        // Invalid header rejected
        $badHeaderPath = $this->tempRoot . DIRECTORY_SEPARATOR . 'bad_header.enc';
        file_put_contents($badHeaderPath, 'BAD0' . substr($bytes, 4));
        $this->expectException(RuntimeException::class);
        $service->decryptToString($badHeaderPath, $key);
    }

    public function test_failure_injections_backup_and_restore_safety_guards(): void
    {
        $key = 'base64:' . base64_encode(random_bytes(32));
        $bundle = $this->createSampleEncryptedBundle($key);
        $bundleDir = $bundle['bundleDir'];
        $publicRestore = $this->tempRoot . DIRECTORY_SEPARATOR . 'restore_public';
        $privateRestore = $this->tempRoot . DIRECTORY_SEPARATOR . 'restore_private';

        // 2. Missing encryption key on restore -> exitCode 1
        Config::set('backup.encryption.key', null);
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--skip-db' => true,
            '--private-dir' => $privateRestore,
        ])->assertExitCode(1);

        // 2b. Missing encryption key in production backup -> exitCode 1 and no partial bundle
        $prodOut = $this->tempRoot . DIRECTORY_SEPARATOR . 'prod_out';
        mkdir($prodOut, 0755, true);
        $prevEnv = $this->app['env'];
        $this->app['env'] = 'production';
        try {
            $this->artisan('sentravax:backup', [
                '--output-dir' => $prodOut,
                '--skip-db' => true,
            ])->assertExitCode(1);
            $this->assertEmpty(glob($prodOut . DIRECTORY_SEPARATOR . '*'));
        } finally {
            $this->app['env'] = $prevEnv;
        }

        Config::set('backup.encryption.key', $key);

        // 5. Tampered manifest SHA-256 -> exitCode 1
        $manifestPath = $bundleDir . DIRECTORY_SEPARATOR . 'manifest.json';
        $origManifest = file_get_contents($manifestPath);
        $tamperedManifest = json_decode($origManifest, true);
        $tamperedManifest['components']['private_media']['sha256'] = str_repeat('0', 64);
        file_put_contents($manifestPath, json_encode($tamperedManifest));
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--skip-db' => true,
            '--private-dir' => $privateRestore,
        ])->assertExitCode(1);
        file_put_contents($manifestPath, $origManifest);

        // 6. Media archive altered after unencrypted backup -> exitCode 1
        Config::set('backup.encryption.key', null);
        $plainBundle = $this->createSampleEncryptedBundle('');
        $plainPrivGz = $plainBundle['bundleDir'] . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz';
        file_put_contents($plainPrivGz, 'APPENDED', FILE_APPEND);
        $this->artisan('sentravax:restore', [
            'bundleDir' => $plainBundle['bundleDir'],
            '--skip-db' => true,
            '--private-dir' => $privateRestore,
        ])->assertExitCode(1);

        Config::set('backup.encryption.key', $key);

        // 7. pg_dump failure leaves no partial bundle in output directory
        $failOut = $this->tempRoot . DIRECTORY_SEPARATOR . 'fail_pg_out';
        mkdir($failOut, 0755, true);
        $prevPg = getenv('PG_DUMP_PATH');
        putenv('PG_DUMP_PATH=/nonexistent/pg_dump');
        try {
            $this->artisan('sentravax:backup', ['--output-dir' => $failOut])->assertExitCode(1);
            $this->assertEmpty(glob($failOut . DIRECTORY_SEPARATOR . 'sentravax_backup_*'));
            $this->assertEmpty(glob($failOut . DIRECTORY_SEPARATOR . '.tmp_backup_*'));
        } finally {
            putenv($prevPg === false ? 'PG_DUMP_PATH' : "PG_DUMP_PATH={$prevPg}");
        }

        // 8. Output directory write failure (output-dir points to an existing regular file) -> exitCode 1
        $fileAsDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'not_a_dir';
        file_put_contents($fileAsDir, 'x');
        $this->artisan('sentravax:backup', [
            '--output-dir' => $fileAsDir,
            '--skip-db' => true,
        ])->assertExitCode(1);

        // 9. Missing backup component file -> exitCode 1
        $encPriv = $bundleDir . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz.enc';
        $encBackup = $encPriv . '.bak';
        rename($encPriv, $encBackup);
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--skip-db' => true,
            '--private-dir' => $privateRestore,
        ])->assertExitCode(1);
        rename($encBackup, $encPriv);

        // 10. Interrupted/conflicting target media leaves existing destination untouched without --overwrite-media
        $conflictDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'conflict_priv';
        mkdir($conflictDir . DIRECTORY_SEPARATOR . 'community_reports', 0755, true);
        $existingFile = $conflictDir . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'evidence_99.jpg';
        file_put_contents($existingFile, 'EXISTING-DIFFERENT-BYTES');
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--skip-db' => true,
            '--private-dir' => $conflictDir,
        ])->assertExitCode(1);
        $this->assertSame('EXISTING-DIFFERENT-BYTES', file_get_contents($existingFile));

        // 11. Protected & unallowlisted target DBs rejected
        foreach (['sentravax_db', 'sentravax_demo', 'unknown_random_db', 'postgres'] as $blockedDb) {
            $this->artisan('sentravax:restore', [
                'bundleDir' => $bundleDir,
                '--target-db' => $blockedDb,
            ])->assertExitCode(1);
        }

        // 12. Allowlisted DB that already contains tables is rejected without --allow-existing
        Config::set('backup.restore.allowed_databases', ['sentravax_test']);
        $sqlDummy = $bundleDir . DIRECTORY_SEPARATOR . 'database.sql';
        file_put_contents($sqlDummy, 'SELECT 1;');
        $manifestWithDb = json_decode($origManifest, true);
        $manifestWithDb['components']['database'] = [
            'status' => 'ok',
            'file' => 'database.sql',
            'bytes' => strlen('SELECT 1;'),
            'sha256' => hash('sha256', 'SELECT 1;'),
        ];
        // Re-encrypt dummy SQL so encrypted bundle stays consistent
        $encSvc = new BackupEncryptionService();
        $encSqlMeta = $encSvc->encryptFile($sqlDummy, $key);
        @unlink($sqlDummy);
        $manifestWithDb['encryption']['encrypted_files']['database'] = [
            'file' => 'database.sql.enc',
            'bytes' => $encSqlMeta['bytes'],
            'sha256' => $encSqlMeta['sha256'],
            'plaintext_sha256' => $manifestWithDb['components']['database']['sha256'],
        ];
        file_put_contents($manifestPath, json_encode($manifestWithDb));

        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--target-db' => 'sentravax_test',
        ])->assertExitCode(1);

        // Restore original manifest without dummy DB for idempotent restore test (#15)
        @unlink($encSqlMeta['encrypted_path']);
        file_put_contents($manifestPath, $origManifest);

        // 15. Repeated/idempotent restore from the same bundle succeeds twice cleanly
        for ($i = 0; $i < 2; $i++) {
            $this->artisan('sentravax:restore', [
                'bundleDir' => $bundleDir,
                '--skip-db' => true,
                '--public-dir' => $publicRestore,
                '--private-dir' => $privateRestore,
            ])->assertExitCode(0);
        }
        $this->assertSame(
            hash_file('sha256', $bundle['privFile']),
            hash_file('sha256', $privateRestore . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'evidence_99.jpg')
        );
    }

    public function test_archive_path_traversal_symlink_rejection_and_empty_media_restore(): void
    {
        // 13 & 14. Path traversal and symlink checks inside tar archive
        $malTar = $this->tempRoot . DIRECTORY_SEPARATOR . 'traversal.tar';
        $phar = new \PharData($malTar);
        $phar->addFromString('../evil.txt', 'PWN');
        $phar->compress(\Phar::GZ);
        unset($phar);
        @unlink($malTar);
        $malGz = $malTar . '.gz';

        $malBundle = $this->tempRoot . DIRECTORY_SEPARATOR . 'mal_bundle';
        mkdir($malBundle, 0755, true);
        rename($malGz, $malBundle . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz');
        $sha = hash_file('sha256', $malBundle . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz');
        file_put_contents($malBundle . DIRECTORY_SEPARATOR . 'manifest.json', json_encode([
            'manifest_version' => '2.0',
            'components' => [
                'database' => ['status' => 'skipped'],
                'public_media' => ['status' => 'empty'],
                'private_media' => [
                    'status' => 'ok',
                    'file' => 'private_uploads.tar.gz',
                    'bytes' => filesize($malBundle . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz'),
                    'sha256' => $sha,
                    'file_count' => 1,
                    'files' => [['path' => '../evil.txt', 'bytes' => 3, 'sha256' => hash('sha256', 'PWN')]],
                ],
            ],
            'encryption' => ['enabled' => false],
        ]));

        Config::set('backup.encryption.key', null);
        $this->artisan('sentravax:restore', [
            'bundleDir' => $malBundle,
            '--skip-db' => true,
            '--private-dir' => $this->tempRoot . DIRECTORY_SEPARATOR . 'safe_dest',
        ])->assertExitCode(1);
        $this->assertFileDoesNotExist($this->tempRoot . DIRECTORY_SEPARATOR . 'evil.txt');

        // Empty media backup & restore consistency
        $key = 'base64:' . base64_encode(random_bytes(32));
        $emptyBundle = $this->createSampleEncryptedBundle($key, true);
        $this->artisan('sentravax:restore', [
            'bundleDir' => $emptyBundle['bundleDir'],
            '--skip-db' => true,
            '--public-dir' => $this->tempRoot . DIRECTORY_SEPARATOR . 'empty_pub',
            '--private-dir' => $this->tempRoot . DIRECTORY_SEPARATOR . 'empty_priv',
        ])->assertExitCode(0);
    }

    public function test_manifest_hmac_integrity_and_bundle_swap_protection(): void
    {
        $key = 'base64:' . base64_encode(random_bytes(32));
        $wrongKey = 'base64:' . base64_encode(random_bytes(32));

        $bundleA = $this->createSampleEncryptedBundle($key);
        $bundleB = $this->createSampleEncryptedBundle($key);
        $restorePriv = $this->tempRoot . DIRECTORY_SEPARATOR . 'hmac_restore_priv';

        $manifestPathA = $bundleA['bundleDir'] . DIRECTORY_SEPARATOR . 'manifest.json';
        $origA = file_get_contents($manifestPathA);
        $decodedA = json_decode($origA, true);
        $this->assertSame('2.1', $decodedA['manifest_version']);
        $this->assertSame('hmac-sha256', $decodedA['integrity']['algorithm']);
        $this->assertSame('hkdf-sha256', $decodedA['integrity']['kdf']);

        // 1. Metadata version/size modified -> HMAC verification fails
        $mod = $decodedA;
        $mod['manifest_version'] = '2.0';
        file_put_contents($manifestPathA, json_encode($mod));
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleA['bundleDir'],
            '--skip-db' => true,
            '--private-dir' => $restorePriv,
        ])->assertExitCode(1);

        // 2. Manifest swapped from bundle B into bundle A (with bundle B's valid HMAC, but component from A) -> fails
        copy($bundleB['bundleDir'] . DIRECTORY_SEPARATOR . 'manifest.json', $manifestPathA);
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleA['bundleDir'],
            '--skip-db' => true,
            '--private-dir' => $restorePriv,
        ])->assertExitCode(1);

        // 3. Wrong authentication key -> HMAC verification fails
        file_put_contents($manifestPathA, $origA);
        Config::set('backup.encryption.key', $wrongKey);
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleA['bundleDir'],
            '--skip-db' => true,
            '--private-dir' => $restorePriv,
        ])->assertExitCode(1);

        // 4. Correct key restores cleanly
        Config::set('backup.encryption.key', $key);
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleA['bundleDir'],
            '--skip-db' => true,
            '--private-dir' => $restorePriv,
        ])->assertExitCode(0);
    }

    public function test_raw_ustar_symlink_hardlink_absolute_drive_and_traversal_rejected(): void
    {
        $buildUstarTarGz = function (string $entryName, string $typeFlag, string $payload = ''): string {
            $header = str_pad($entryName, 100, "\0");
            $header .= str_pad('0000644', 8, "\0");
            $header .= str_pad('0000000', 8, "\0");
            $header .= str_pad('0000000', 8, "\0");
            $header .= str_pad(decoct(strlen($payload)), 11, '0', STR_PAD_LEFT) . "\0";
            $header .= str_pad(decoct(time()), 11, '0', STR_PAD_LEFT) . "\0";
            $header .= '        '; // checksum placeholder
            $header .= $typeFlag;
            $header .= str_pad('', 100, "\0"); // linkname
            $header .= "ustar\0" . '00';
            $header .= str_pad('', 247, "\0");

            $sum = 0;
            for ($i = 0; $i < 512; $i++) {
                $sum += ord($header[$i]);
            }
            $chk = str_pad(decoct($sum), 6, '0', STR_PAD_LEFT) . "\0 ";
            $header = substr_replace($header, $chk, 148, 8);

            $tar = $header;
            if (strlen($payload) > 0) {
                $pad = (512 - (strlen($payload) % 512)) % 512;
                $tar .= $payload . str_repeat("\0", $pad);
            }
            $tar .= str_repeat("\0", 1024);

            $gzPath = $this->tempRoot . DIRECTORY_SEPARATOR . 'mal_' . bin2hex(random_bytes(4)) . '.tar.gz';
            $gz = gzopen($gzPath, 'wb9');
            gzwrite($gz, $tar);
            gzclose($gz);
            return $gzPath;
        };

        $cases = [
            ['entry' => 'community_reports/sym.jpg', 'type' => '2'],   // USTAR symlink
            ['entry' => 'community_reports/hard.jpg', 'type' => '1'],  // USTAR hardlink
            ['entry' => '/etc/passwd', 'type' => '0'],                 // Absolute path
            ['entry' => 'C:\\evil.txt', 'type' => '0'],                // Drive prefix
            ['entry' => 'community_reports/../../escape.txt', 'type' => '0'], // Path traversal
        ];

        Config::set('backup.encryption.key', null);
        foreach ($cases as $idx => $case) {
            $gz = $buildUstarTarGz($case['entry'], $case['type'], 'DATA');
            $bundleDir = $this->tempRoot . DIRECTORY_SEPARATOR . "ustar_case_{$idx}";
            mkdir($bundleDir, 0755, true);
            rename($gz, $bundleDir . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz');
            $sha = hash_file('sha256', $bundleDir . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz');
            file_put_contents($bundleDir . DIRECTORY_SEPARATOR . 'manifest.json', json_encode([
                'manifest_version' => '2.0',
                'components' => [
                    'database' => ['status' => 'skipped'],
                    'public_media' => ['status' => 'empty'],
                    'private_media' => [
                        'status' => 'ok',
                        'file' => 'private_uploads.tar.gz',
                        'bytes' => filesize($bundleDir . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz'),
                        'sha256' => $sha,
                        'file_count' => 1,
                        'files' => [['path' => $case['entry'], 'bytes' => 4, 'sha256' => hash('sha256', 'DATA')]],
                    ],
                ],
                'encryption' => ['enabled' => false],
            ]));

            $this->artisan('sentravax:restore', [
                'bundleDir' => $bundleDir,
                '--skip-db' => true,
                '--private-dir' => $this->tempRoot . DIRECTORY_SEPARATOR . "ustar_dest_{$idx}",
            ])->assertExitCode(1);
        }
    }
}
