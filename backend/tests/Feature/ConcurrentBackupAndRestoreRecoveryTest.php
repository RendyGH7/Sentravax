<?php

namespace Tests\Feature;

use App\Console\Commands\SentravaxBackupCommand;
use App\Console\Commands\SentravaxRestoreCommand;
use Illuminate\Support\Facades\Config;
use Tests\TestCase;

class ConcurrentBackupAndRestoreRecoveryTest extends TestCase
{
    private string $tempRoot;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tempRoot = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'svx_conc_' . bin2hex(random_bytes(4));
        mkdir($this->tempRoot, 0755, true);
        SentravaxBackupCommand::$duringArchiveHook = null;
        SentravaxRestoreCommand::$duringMediaCommitHook = null;
    }

    protected function tearDown(): void
    {
        SentravaxBackupCommand::$duringArchiveHook = null;
        SentravaxRestoreCommand::$duringMediaCommitHook = null;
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
            if (! $item->isLink() && $item->isDir()) {
                @chmod($item->getPathname(), 0755);
                @rmdir($item->getPathname());
            } else {
                @chmod($item->getPathname(), 0644);
                @unlink($item->getPathname());
            }
        }
        @rmdir($dir);
    }

    private function spawnChildPhpMutation(string $phpCode): void
    {
        $scriptPath = $this->tempRoot . DIRECTORY_SEPARATOR . 'mutate_' . bin2hex(random_bytes(3)) . '.php';
        file_put_contents($scriptPath, "<?php\n" . $phpCode);
        $cmd = sprintf('"%s" "%s"', PHP_BINARY, $scriptPath);
        exec($cmd, $out, $code);
        @unlink($scriptPath);
        $this->assertSame(0, $code, 'Child mutation process must execute cleanly.');
    }

    public function test_concurrent_media_add_delete_and_modify_detected_and_fail_safely(): void
    {
        $key = 'base64:' . base64_encode(random_bytes(32));
        Config::set('backup.encryption.key', $key);

        foreach (['add_private', 'delete_private', 'modify_public', 'modify_private'] as $scenario) {
            $pubDir = $this->tempRoot . DIRECTORY_SEPARATOR . "{$scenario}_pub";
            $privDir = $this->tempRoot . DIRECTORY_SEPARATOR . "{$scenario}_priv";
            $outDir = $this->tempRoot . DIRECTORY_SEPARATOR . "{$scenario}_out";
            mkdir($pubDir . DIRECTORY_SEPARATOR . 'banners', 0755, true);
            mkdir($privDir . DIRECTORY_SEPARATOR . 'community_reports', 0755, true);
            mkdir($outDir, 0755, true);

            // Pre-existing backup that MUST remain untouched when concurrent backup fails
            $existingBackup = $outDir . DIRECTORY_SEPARATOR . 'sentravax_backup_2026_01_01_000000';
            mkdir($existingBackup, 0755, true);
            file_put_contents($existingBackup . DIRECTORY_SEPARATOR . 'sentinel.txt', 'KEEP_INTACT');

            $pubFile = $pubDir . DIRECTORY_SEPARATOR . 'banners' . DIRECTORY_SEPARATOR . 'hero.txt';
            $privFile = $privDir . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'ev1.jpg';
            file_put_contents($pubFile, 'HERO_V1');
            file_put_contents($privFile, 'PRIV_V1');

            SentravaxBackupCommand::$duringArchiveHook = function () use ($scenario, $pubFile, $privFile, $privDir): void {
                if ($scenario === 'add_private') {
                    $newFile = $privDir . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'late_upload.jpg';
                    $this->spawnChildPhpMutation('file_put_contents(' . var_export($newFile, true) . ', "NEW_BYTES");');
                } elseif ($scenario === 'delete_private') {
                    $this->spawnChildPhpMutation('unlink(' . var_export($privFile, true) . ');');
                } elseif ($scenario === 'modify_public') {
                    $this->spawnChildPhpMutation('file_put_contents(' . var_export($pubFile, true) . ', "HERO_MUTATED");');
                } elseif ($scenario === 'modify_private') {
                    $this->spawnChildPhpMutation('file_put_contents(' . var_export($privFile, true) . ', "PRIV_MUTATED");');
                }
            };

            $this->artisan('sentravax:backup', [
                '--output-dir' => $outDir,
                '--public-dir' => $pubDir,
                '--private-dir' => $privDir,
                '--skip-db' => true,
            ])->assertExitCode(1);

            SentravaxBackupCommand::$duringArchiveHook = null;

            // Only the pre-existing backup directory may remain (no partial bundle, no .tmp_backup_*)
            $entries = array_map('basename', glob($outDir . DIRECTORY_SEPARATOR . '*', GLOB_NOSORT) ?: []);
            $this->assertSame(['sentravax_backup_2026_01_01_000000'], $entries);
            $this->assertSame('KEEP_INTACT', file_get_contents($existingBackup . DIRECTORY_SEPARATOR . 'sentinel.txt'));
        }
    }

    public function test_special_filenames_nested_dirs_dotfiles_and_linux_native_permissions(): void
    {
        $key = 'base64:' . base64_encode(random_bytes(32));
        Config::set('backup.encryption.key', $key);

        $pubDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'spec_pub';
        $privDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'spec_priv';
        $outDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'spec_out';
        mkdir($pubDir . DIRECTORY_SEPARATOR . 'nested' . DIRECTORY_SEPARATOR . 'deep', 0755, true);
        mkdir($privDir . DIRECTORY_SEPARATOR . 'community_reports', 0755, true);
        mkdir($outDir, 0755, true);

        $specialFile = $pubDir . DIRECTORY_SEPARATOR . 'nested' . DIRECTORY_SEPARATOR . 'deep' . DIRECTORY_SEPARATOR . 'photo (1) & test.txt';
        file_put_contents($specialFile, 'SPECIAL_NESTED_CONTENT');
        file_put_contents($pubDir . DIRECTORY_SEPARATOR . '.hidden_secret', 'SHOULD_BE_EXCLUDED');
        file_put_contents($privDir . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'ok.jpg', 'OK_JPG');

        $this->artisan('sentravax:backup', [
            '--output-dir' => $outDir,
            '--public-dir' => $pubDir,
            '--private-dir' => $privDir,
            '--skip-db' => true,
        ])->assertExitCode(0);

        $bundles = glob($outDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*');
        $this->assertCount(1, $bundles);

        $restorePub = $this->tempRoot . DIRECTORY_SEPARATOR . 'spec_restore_pub';
        $restorePriv = $this->tempRoot . DIRECTORY_SEPARATOR . 'spec_restore_priv';
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundles[0],
            '--skip-db' => true,
            '--public-dir' => $restorePub,
            '--private-dir' => $restorePriv,
            '--require-signed-manifest' => true,
        ])->assertExitCode(0);

        $this->assertFileExists($restorePub . DIRECTORY_SEPARATOR . 'nested' . DIRECTORY_SEPARATOR . 'deep' . DIRECTORY_SEPARATOR . 'photo (1) & test.txt');
        $this->assertFileDoesNotExist($restorePub . DIRECTORY_SEPARATOR . '.hidden_secret');

        // Native POSIX checks executed on Linux CI (ubuntu-latest)
        if (PHP_OS_FAMILY === 'Linux') {
            $unreadableDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'linux_perm_priv';
            mkdir($unreadableDir, 0755, true);
            $lockedFile = $unreadableDir . DIRECTORY_SEPARATOR . 'locked.jpg';
            file_put_contents($lockedFile, 'LOCKED');
            chmod($lockedFile, 0000);

            $permOut = $this->tempRoot . DIRECTORY_SEPARATOR . 'linux_perm_out';
            mkdir($permOut, 0755, true);

            try {
                $this->artisan('sentravax:backup', [
                    '--output-dir' => $permOut,
                    '--public-dir' => $pubDir,
                    '--private-dir' => $unreadableDir,
                    '--skip-db' => true,
                ])->assertExitCode(1);
            } finally {
                chmod($lockedFile, 0644);
            }

            // Native symlink & hardlink TAR rejection on Linux
            $symSrc = $this->tempRoot . DIRECTORY_SEPARATOR . 'sym_src';
            mkdir($symSrc, 0755, true);
            file_put_contents($this->tempRoot . DIRECTORY_SEPARATOR . 'outside.txt', 'OUTSIDE');
            symlink($this->tempRoot . DIRECTORY_SEPARATOR . 'outside.txt', $symSrc . DIRECTORY_SEPARATOR . 'sym.txt');

            $symTarGz = $this->tempRoot . DIRECTORY_SEPARATOR . 'native_sym.tar.gz';
            exec(sprintf('tar -czf %s -C %s .', escapeshellarg($symTarGz), escapeshellarg($symSrc)), $o, $rc);
            $this->assertSame(0, $rc);

            $symBundle = $this->tempRoot . DIRECTORY_SEPARATOR . 'native_sym_bundle';
            mkdir($symBundle, 0755, true);
            rename($symTarGz, $symBundle . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz');
            file_put_contents($symBundle . DIRECTORY_SEPARATOR . 'manifest.json', json_encode([
                'manifest_version' => '2.0',
                'components' => [
                    'database' => ['status' => 'skipped'],
                    'public_media' => ['status' => 'empty'],
                    'private_media' => [
                        'status' => 'ok',
                        'file' => 'private_uploads.tar.gz',
                        'bytes' => filesize($symBundle . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz'),
                        'sha256' => hash_file('sha256', $symBundle . DIRECTORY_SEPARATOR . 'private_uploads.tar.gz'),
                        'file_count' => 1,
                        'files' => [['path' => 'sym.txt', 'bytes' => 7, 'sha256' => hash('sha256', 'OUTSIDE')]],
                    ],
                ],
                'encryption' => ['enabled' => false],
            ]));

            Config::set('backup.encryption.key', null);
            $this->artisan('sentravax:restore', [
                'bundleDir' => $symBundle,
                '--skip-db' => true,
                '--private-dir' => $this->tempRoot . DIRECTORY_SEPARATOR . 'native_sym_dest',
            ])->assertExitCode(1);
        }
    }

    public function test_restore_failure_recovery_and_media_rollback(): void
    {
        $key = 'base64:' . base64_encode(random_bytes(32));
        Config::set('backup.encryption.key', $key);

        $pubDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'rec_pub';
        $privDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'rec_priv';
        $outDir = $this->tempRoot . DIRECTORY_SEPARATOR . 'rec_out';
        mkdir($pubDir, 0755, true);
        mkdir($privDir . DIRECTORY_SEPARATOR . 'community_reports', 0755, true);
        mkdir($outDir, 0755, true);

        $f1 = $privDir . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'a.jpg';
        $f2 = $privDir . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'b.jpg';
        file_put_contents($f1, 'FILE_A_BYTES');
        file_put_contents($f2, 'FILE_B_BYTES');

        $this->artisan('sentravax:backup', [
            '--output-dir' => $outDir,
            '--public-dir' => $pubDir,
            '--private-dir' => $privDir,
            '--skip-db' => true,
        ])->assertExitCode(0);

        $bundleDir = glob($outDir . DIRECTORY_SEPARATOR . 'sentravax_backup_*')[0];
        $targetPriv = $this->tempRoot . DIRECTORY_SEPARATOR . 'rec_target_priv';

        // 1. Mid-commit media failure rolls back already-copied first file
        SentravaxRestoreCommand::$duringMediaCommitHook = function (int $idx): void {
            if ($idx === 1) {
                throw new \RuntimeException('Simulated disk write failure on 2nd media file.');
            }
        };

        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--skip-db' => true,
            '--private-dir' => $targetPriv,
            '--require-signed-manifest' => true,
        ])->assertExitCode(1);

        SentravaxRestoreCommand::$duringMediaCommitHook = null;
        $this->assertFileDoesNotExist($targetPriv . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'a.jpg');
        $this->assertFileDoesNotExist($targetPriv . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'b.jpg');

        // 2. Target path is a regular file (disk write / permission error) -> exitCode 1
        $fileAsTarget = $this->tempRoot . DIRECTORY_SEPARATOR . 'file_as_dir';
        file_put_contents($fileAsTarget, 'BLOCKED');
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--skip-db' => true,
            '--private-dir' => $fileAsTarget,
        ])->assertExitCode(1);

        // 3. Re-running restore cleanly recovers both files with matching SHA-256
        $this->artisan('sentravax:restore', [
            'bundleDir' => $bundleDir,
            '--skip-db' => true,
            '--private-dir' => $targetPriv,
            '--require-signed-manifest' => true,
        ])->assertExitCode(0);

        $this->assertSame(hash_file('sha256', $f1), hash_file('sha256', $targetPriv . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'a.jpg'));
        $this->assertSame(hash_file('sha256', $f2), hash_file('sha256', $targetPriv . DIRECTORY_SEPARATOR . 'community_reports' . DIRECTORY_SEPARATOR . 'b.jpg'));
    }
}
