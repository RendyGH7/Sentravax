<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('community_reports', 'tracking_code')) {
            Schema::table('community_reports', function (Blueprint $table) {
                $table->string('tracking_code', 32)->nullable()->unique()->after('id');
            });
        }

        // Backfill any existing rows with high-entropy non-enumerable tracking codes
        DB::table('community_reports')
            ->whereNull('tracking_code')
            ->orderBy('id')
            ->select('id')
            ->chunkById(100, function ($rows) {
                foreach ($rows as $row) {
                    DB::table('community_reports')
                        ->where('id', $row->id)
                        ->update([
                            'tracking_code' => 'SVX-REP-' . strtoupper(bin2hex(random_bytes(5))),
                        ]);
                }
            });
    }

    public function down(): void
    {
        if (Schema::hasColumn('community_reports', 'tracking_code')) {
            Schema::table('community_reports', function (Blueprint $table) {
                $table->dropUnique(['tracking_code']);
                $table->dropColumn('tracking_code');
            });
        }
    }
};
