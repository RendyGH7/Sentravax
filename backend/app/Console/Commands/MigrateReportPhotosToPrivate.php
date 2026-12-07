<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class MigrateReportPhotosToPrivate extends Command
{
    protected $signature = 'media:migrate-report-photos
                            {--execute : Actually copy files from public to private disk (default is dry-run)}
                            {--prune-public : Delete verified copies from public disk after checksum match}
                            {--rollback : Restore files from private disk back to public disk}';

    protected $description = 'Inventory and safely migrate legacy community_reports photos from public to private storage';

    public function handle(): int
    {
        $publicDisk = Storage::disk('public');
        $privateDisk = Storage::disk('local');

        $rows = DB::table('community_reports')
            ->select(['id', 'status', 'photo_path'])
            ->whereNotNull('photo_path')
            ->where('photo_path', '!=', '')
            ->orderBy('id')
            ->get();

        $publicFiles = $publicDisk->exists('community_reports')
            ? $publicDisk->files('community_reports')
            : [];

        $privateFiles = $privateDisk->exists('community_reports')
            ? $privateDisk->files('community_reports')
            : [];

        $this->info(sprintf(
            'Inventory: DB rows with photo_path=%d | public/community_reports=%d | private/community_reports=%d',
            $rows->count(),
            count($publicFiles),
            count($privateFiles)
        ));

        $missing = 0;
        foreach ($rows as $row) {
            $onPublic = $publicDisk->exists($row->photo_path);
            $onPrivate = $privateDisk->exists($row->photo_path);
            if (! $onPublic && ! $onPrivate) {
                $missing++;
            }
            $this->line(sprintf(
                '  Report #%d [%s]: %s (public=%s, private=%s%s)',
                $row->id,
                $row->status,
                $row->photo_path,
                $onPublic ? 'yes' : 'no',
                $onPrivate ? 'yes' : 'no',
                (! $onPublic && ! $onPrivate) ? ', MISSING' : ''
            ));
        }

        if ($this->option('rollback')) {
            if (! $this->option('execute')) {
                $this->warn('[DRY-RUN ROLLBACK] Pass --execute --rollback to copy private files back to public.');
                return self::SUCCESS;
            }

            $restored = 0;
            $rollbackConflicts = 0;
            foreach ($privateFiles as $file) {
                if (! str_starts_with($file, 'community_reports/')) {
                    continue;
                }
                if (! $publicDisk->exists($file)) {
                    $publicDisk->put($file, $privateDisk->get($file));
                    $restored++;
                } else {
                    $privHash = hash_file('sha256', $privateDisk->path($file));
                    $pubHash = hash_file('sha256', $publicDisk->path($file));
                    if ($privHash !== $pubHash) {
                        $rollbackConflicts++;
                        $this->error("Rollback conflict (not overwritten): {$file}");
                    }
                }
            }
            $this->info("Rollback complete: restored={$restored}, conflicts={$rollbackConflicts}.");
            return $rollbackConflicts > 0 ? self::FAILURE : self::SUCCESS;
        }

        if (! $this->option('execute')) {
            $this->warn("[DRY-RUN] No files were moved or modified (missing_db_files={$missing}). Pass --execute to migrate.");
            return self::SUCCESS;
        }

        $migrated = 0;
        $pruned = 0;
        $conflicts = 0;
        $failed = 0;

        foreach ($publicFiles as $file) {
            if (! str_starts_with($file, 'community_reports/')) {
                continue;
            }

            $sourceFull = $publicDisk->path($file);
            if (! is_file($sourceFull)) {
                $failed++;
                $this->error("Source unreadable: {$file}");
                continue;
            }

            $sourceHash = hash_file('sha256', $sourceFull);

            if ($privateDisk->exists($file)) {
                $targetFull = $privateDisk->path($file);
                if (! is_file($targetFull) || hash_file('sha256', $targetFull) !== $sourceHash) {
                    $conflicts++;
                    $this->error("Destination conflict (different file exists, not overwritten): {$file}");
                    continue;
                }
            } else {
                $copied = $privateDisk->put($file, $publicDisk->get($file));
                if (! $copied) {
                    $failed++;
                    $this->error("Copy failed: {$file}");
                    continue;
                }
            }

            $targetFull = $privateDisk->path($file);
            if (is_file($targetFull) && hash_file('sha256', $targetFull) === $sourceHash) {
                $migrated++;
                if ($this->option('prune-public')) {
                    $publicDisk->delete($file);
                    $pruned++;
                }
            } else {
                $failed++;
                $this->error("Checksum verification failed: {$file}");
            }
        }

        $this->info("Migration complete: verified={$migrated}, pruned_from_public={$pruned}, conflicts={$conflicts}, missing_db_files={$missing}, failed={$failed}.");
        return ($conflicts > 0 || $failed > 0) ? self::FAILURE : self::SUCCESS;
    }
}
