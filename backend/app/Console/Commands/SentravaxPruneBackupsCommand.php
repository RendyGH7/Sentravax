<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

class SentravaxPruneBackupsCommand extends Command
{
    protected $signature = 'sentravax:prune-backups
                            {--dir= : Backup base directory (defaults to storage/app/backups)}
                            {--retention-days= : Override configured retention_days}
                            {--min-keep=1 : Minimum number of valid finalized backups to preserve}
                            {--dry-run : Report candidates without deleting}';

    protected $description = 'Safely prune expired local backup bundles while preserving recent valid backups and never deleting on recent backup failure';

    public function handle(): int
    {
        $baseDir = rtrim((string) ($this->option('dir') ?: storage_path('app/backups')), '\\/');
        if (! is_dir($baseDir)) {
            $this->info('Backup directory does not exist; nothing to prune.');

            return self::SUCCESS;
        }

        // Refuse to prune valid local backups if the most recent recorded backup failed.
        $statePath = rtrim((string) config('monitoring.state_dir', storage_path('app/monitoring')), '\\/')
            . DIRECTORY_SEPARATOR . 'backup_status.json';
        if (is_file($statePath)) {
            $state = json_decode((string) file_get_contents($statePath), true);
            if (is_array($state) && ($state['status'] ?? null) === 'FAILED') {
                $this->warn('Pruning skipped: latest recorded backup failed; preserving all existing local backups.');

                return self::SUCCESS;
            }
        }

        $retentionDays = max(1, (int) ($this->option('retention-days') ?: config('backup.retention_days', 14)));
        $minKeep = max(1, (int) $this->option('min-keep'));
        $cutoff = now()->subDays($retentionDays)->getTimestamp();

        $entries = scandir($baseDir) ?: [];
        $validBundles = [];

        foreach ($entries as $entry) {
            if ($entry === '.' || $entry === '..' || str_starts_with($entry, '.tmp_backup_')) {
                continue;
            }
            if (! str_starts_with($entry, 'sentravax_backup_')) {
                continue;
            }

            $fullPath = $baseDir . DIRECTORY_SEPARATOR . $entry;
            if (! is_dir($fullPath) || is_link($fullPath)) {
                continue;
            }

            $manifestPath = $fullPath . DIRECTORY_SEPARATOR . 'manifest.json';
            if (! is_file($manifestPath)) {
                continue;
            }

            $mtime = filemtime($manifestPath) ?: filemtime($fullPath) ?: time();
            $validBundles[] = [
                'name' => $entry,
                'path' => $fullPath,
                'mtime' => $mtime,
            ];
        }

        // Sort newest first so at least $minKeep valid bundles are always preserved.
        usort($validBundles, fn (array $a, array $b): int => $b['mtime'] <=> $a['mtime']);

        if (count($validBundles) <= $minKeep) {
            $this->info(sprintf('Preserving all %d valid backup(s) (min-keep=%d).', count($validBundles), $minKeep));

            return self::SUCCESS;
        }

        $pruned = 0;
        foreach ($validBundles as $index => $bundle) {
            if ($index < $minKeep) {
                continue;
            }

            if ($bundle['mtime'] >= $cutoff) {
                continue;
            }

            if ($this->option('dry-run')) {
                $this->line("[dry-run] Would prune expired backup: {$bundle['name']}");
                $pruned++;
                continue;
            }

            $this->deleteDirectory($bundle['path']);
            $this->info("Pruned expired local backup: {$bundle['name']}");
            $pruned++;
        }

        $this->info("Backup retention complete. Pruned {$pruned} bundle(s).");

        return self::SUCCESS;
    }

    private function deleteDirectory(string $dir): void
    {
        if (! is_dir($dir)) {
            return;
        }

        $items = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::CHILD_FIRST
        );

        foreach ($items as $item) {
            $path = $item->getPathname();
            if ($item->isDir() && ! $item->isLink()) {
                @rmdir($path);
            } else {
                @unlink($path);
            }
        }

        @rmdir($dir);
    }
}
