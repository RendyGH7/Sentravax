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

        foreach ($rows as $row) {
            $onPublic = $publicDisk->exists($row->photo_path);
            $onPrivate = $privateDisk->exists($row->photo_path);
            $this->line(sprintf(
                '  Report #%d [%s]: %s (public=%s, private=%s)',
                $row->id,
                $row->status,
                $row->photo_path,
                $onPublic ? 'yes' : 'no',
                $onPrivate ? 'yes' : 'no'
            ));
        }

        if ($this->option('rollback')) {
            if (! $this->option('execute')) {
                $this->warn('[DRY-RUN ROLLBACK] Pass --execute --rollback to copy private files back to public.');
                return self::SUCCESS;
            }

            $restored = 0;
            foreach ($privateFiles as $file) {
                if (! $publicDisk->exists($file)) {
                    $publicDisk->put($file, $privateDisk->get($file));
                    $restored++;
                }
            }
            $this->info("Rollback complete: restored {$restored} file(s) to public disk.");
            return self::SUCCESS;
        }

        if (! $this->option('execute')) {
            $this->warn('[DRY-RUN] No files were moved or modified. Pass --execute to migrate.');
            return self::SUCCESS;
        }

        $migrated = 0;
        $pruned = 0;

        foreach ($publicFiles as $file) {
            if (! str_starts_with($file, 'community_reports/')) {
                continue;
            }

            $sourceFull = $publicDisk->path($file);
            if (! $privateDisk->exists($file)) {
                $privateDisk->put($file, $publicDisk->get($file));
            }
            $targetFull = $privateDisk->path($file);

            if (is_file($sourceFull) && is_file($targetFull) && hash_file('sha256', $sourceFull) === hash_file('sha256', $targetFull)) {
                $migrated++;
                if ($this->option('prune-public')) {
                    $publicDisk->delete($file);
                    $pruned++;
                }
            }
        }

        $this->info("Migration complete: verified={$migrated}, pruned_from_public={$pruned}.");
        return self::SUCCESS;
    }
}
