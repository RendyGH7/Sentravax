<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('community_reports', 'is_baseline')) {
            Schema::table('community_reports', function (Blueprint $table) {
                $table->boolean('is_baseline')->default(false);
            });
        }

        if (! Schema::hasColumn('community_reports', 'baseline_key')) {
            Schema::table('community_reports', function (Blueprint $table) {
                $table->string('baseline_key', 64)->nullable()->unique();
            });
        }

        // Partial index only for baseline rows (avoids indexing low-cardinality false rows)
        DB::statement('CREATE INDEX IF NOT EXISTS community_reports_is_baseline_true_idx ON community_reports (id) WHERE is_baseline = true');

        // Strict fingerprint backfill for legacy seeded baseline reports only
        DB::table('community_reports')
            ->where('id', 1)
            ->where('title', 'Genangan Jalur Rel Kereta')
            ->where('description', 'Bantalan rel terendam air setinggi 20cm.')
            ->where('status', 'verified')
            ->where('created_at', '2026-11-17 05:52:31')
            ->whereNull('media')
            ->whereNull('photo_path')
            ->update([
                'is_baseline' => true,
                'baseline_key' => 'svx-baseline-report-1',
            ]);

        DB::table('community_reports')
            ->where('id', 9)
            ->where('title', 'Banjir Genangan 40cm Menutupi Akses Jalan')
            ->where('description', 'Air meluap cepat dari drainase utama akibat curah hujan lebat.')
            ->where('status', 'pending')
            ->where('created_at', '2026-11-17 05:52:57')
            ->whereNull('media')
            ->whereNull('photo_path')
            ->update([
                'is_baseline' => true,
                'baseline_key' => 'svx-baseline-report-9',
            ]);
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS community_reports_is_baseline_true_idx');

        if (Schema::hasColumn('community_reports', 'baseline_key')) {
            Schema::table('community_reports', function (Blueprint $table) {
                $table->dropUnique(['baseline_key']);
                $table->dropColumn('baseline_key');
            });
        }

        if (Schema::hasColumn('community_reports', 'is_baseline')) {
            Schema::table('community_reports', function (Blueprint $table) {
                $table->dropColumn('is_baseline');
            });
        }
    }
};
