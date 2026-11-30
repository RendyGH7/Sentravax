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

        // Backfill any existing rows with collision-checked high-entropy tracking codes
        DB::table('community_reports')
            ->whereNull('tracking_code')
            ->orderBy('id')
            ->select('id')
            ->chunkById(100, function ($rows) {
                foreach ($rows as $row) {
                    do {
                        $code = 'SVX-REP-' . strtoupper(bin2hex(random_bytes(5)));
                    } while (DB::table('community_reports')->where('tracking_code', $code)->exists());

                    DB::table('community_reports')
                        ->where('id', $row->id)
                        ->update([
                            'tracking_code' => $code,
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
