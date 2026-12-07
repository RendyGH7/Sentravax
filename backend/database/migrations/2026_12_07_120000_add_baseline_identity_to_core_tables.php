<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = [
        'data_sources',
        'shelters',
        'hazard_events',
        'risk_assessments',
        'ai_insights',
    ];

    public function up(): void
    {
        foreach (self::TABLES as $tableName) {
            if (! Schema::hasColumn($tableName, 'is_baseline')) {
                Schema::table($tableName, function (Blueprint $table): void {
                    $table->boolean('is_baseline')->default(false);
                });
            }

            if (! Schema::hasColumn($tableName, 'baseline_key')) {
                Schema::table($tableName, function (Blueprint $table): void {
                    $table->string('baseline_key', 64)->nullable()->unique();
                });
            }

            if (DB::getDriverName() === 'pgsql') {
                DB::statement("CREATE INDEX IF NOT EXISTS {$tableName}_is_baseline_true_idx ON {$tableName} (id) WHERE is_baseline = true");
            }
        }

        $this->backfillDataSources();
        $this->backfillShelters();
        $this->backfillHazardEvents();
        $this->backfillRiskAssessments();
        $this->backfillAiInsights();
    }

    public function down(): void
    {
        foreach (self::TABLES as $tableName) {
            if (DB::getDriverName() === 'pgsql') {
                DB::statement("DROP INDEX IF EXISTS {$tableName}_is_baseline_true_idx");
            }

            if (Schema::hasColumn($tableName, 'baseline_key')) {
                Schema::table($tableName, function (Blueprint $table): void {
                    $table->dropUnique(['baseline_key']);
                    $table->dropColumn('baseline_key');
                });
            }

            if (Schema::hasColumn($tableName, 'is_baseline')) {
                Schema::table($tableName, function (Blueprint $table): void {
                    $table->dropColumn('is_baseline');
                });
            }
        }
    }

    private function backfillDataSources(): void
    {
        $fingerprints = [
            'svx-baseline-source-bmkg-weather' => [
                'name' => 'BMKG Weather Radar & Observation API',
                'provider' => 'Badan Meteorologi, Klimatologi, dan Geofisika',
                'endpoint_url' => 'https://api.bmkg.go.id/public/weather',
            ],
            'svx-baseline-source-bmkg-tews' => [
                'name' => 'BMKG TEWS Open Data API',
                'provider' => 'Badan Meteorologi, Klimatologi, dan Geofisika',
                'endpoint_url' => 'https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json',
            ],
            'svx-baseline-source-pvmbg' => [
                'name' => 'PVMBG Geological & Volcanic Stream',
                'provider' => 'Pusat Vulkanologi dan Mitigasi Bencana Geologi',
                'endpoint_url' => 'https://magma.vsi.esdm.go.id/api/v1',
            ],
            'svx-baseline-source-copernicus' => [
                'name' => 'InSAR Sentinel-1 Ground Deformation',
                'provider' => 'European Space Agency (ESA) Copernicus',
                'endpoint_url' => 'https://dataspace.copernicus.eu/api',
            ],
            'svx-baseline-source-curated' => [
                'name' => 'Data Observasi Terkurasi SENTRAVAX',
                'provider' => 'SENTRAVAX Local Baseline Observation',
                'endpoint_url' => 'https://sentravax.id/data/curated-baseline',
            ],
            'svx-baseline-source-bmkg-cap' => [
                'name' => 'BMKG Common Alerting Protocol (CAP) Inbound Feed',
                'provider' => 'Badan Meteorologi, Klimatologi, dan Geofisika',
                'endpoint_url' => 'https://www.bmkg.go.id/alerts/nowcast/id',
            ],
        ];

        foreach ($fingerprints as $key => $fp) {
            if (DB::table('data_sources')->where('baseline_key', $key)->exists()) {
                continue;
            }

            $match = DB::table('data_sources')
                ->where('name', $fp['name'])
                ->where('provider', $fp['provider'])
                ->where('endpoint_url', $fp['endpoint_url'])
                ->whereNull('baseline_key')
                ->orderBy('id')
                ->first();

            if ($match !== null) {
                DB::table('data_sources')
                    ->where('id', $match->id)
                    ->update(['is_baseline' => true, 'baseline_key' => $key]);
            }
        }
    }

    private function backfillShelters(): void
    {
        $fingerprints = [
            'svx-baseline-shelter-1' => [
                'name' => 'Gelanggang Remaja Jakarta Timur (GOR Otista)',
                'address' => 'Jl. Otto Iskandardinata No. 121, Bidara Cina, Jatinegara, Jakarta Timur',
                'facility_type' => 'sports_hall',
                'capacity' => 1200,
            ],
            'svx-baseline-shelter-2' => [
                'name' => 'RPTRA Rawa Badak Selatan & Lapangan Terbuka',
                'address' => 'Jl. Alur Laut No. 1, Rawa Badak Selatan, Koja, Jakarta Utara',
                'facility_type' => 'open_field',
                'capacity' => 800,
            ],
            'svx-baseline-shelter-3' => [
                'name' => 'Stadion Patriot Candrabhaga (Shelter Regional Terpadu)',
                'address' => 'Jl. Jenderal Ahmad Yani No. 2, Kayuringin Jaya, Bekasi Selatan, Kota Bekasi',
                'facility_type' => 'stadium',
                'capacity' => 5000,
            ],
            'svx-baseline-shelter-4' => [
                'name' => 'Balai Warga RW 07 Kampung Melayu (Titik Kumpul Evakuasi Dini)',
                'address' => 'Jl. Kebon Pala I, RT 04/RW 07, Kampung Melayu, Jatinegara, Jakarta Timur',
                'facility_type' => 'community_hall',
                'capacity' => 250,
            ],
            'svx-baseline-shelter-5' => [
                'name' => 'Lapangan Terbuka Cipinang Melayu (Dalam Proses Verifikasi Kelayakan)',
                'address' => 'Jl. Inspeksi Kali Malang, Cipinang Melayu, Makasar, Jakarta Timur',
                'facility_type' => 'assembly_point',
                'capacity' => 400,
            ],
        ];

        foreach ($fingerprints as $key => $fp) {
            if (DB::table('shelters')->where('baseline_key', $key)->exists()) {
                continue;
            }

            $match = DB::table('shelters')
                ->where('name', $fp['name'])
                ->where('address', $fp['address'])
                ->where('facility_type', $fp['facility_type'])
                ->where('capacity', $fp['capacity'])
                ->whereNull('baseline_key')
                ->orderBy('id')
                ->first();

            if ($match !== null) {
                DB::table('shelters')
                    ->where('id', $match->id)
                    ->update(['is_baseline' => true, 'baseline_key' => $key]);
            }
        }
    }

    private function backfillHazardEvents(): void
    {
        $key = 'svx-baseline-hazard-event-1';
        if (DB::table('hazard_events')->where('baseline_key', $key)->exists()) {
            return;
        }

        $curatedSourceId = DB::table('data_sources')
            ->where('endpoint_url', 'https://sentravax.id/data/curated-baseline')
            ->value('id');

        if ($curatedSourceId === null) {
            return;
        }

        $match = DB::table('hazard_events')
            ->where('title', 'Banjir Luapan Sungai Ciliwung dan Genangan Pemukiman')
            ->where('data_source_id', $curatedSourceId)
            ->whereNull('external_id')
            ->whereNull('baseline_key')
            ->orderBy('id')
            ->first();

        if ($match !== null) {
            DB::table('hazard_events')
                ->where('id', $match->id)
                ->update(['is_baseline' => true, 'baseline_key' => $key]);
        }
    }

    private function backfillRiskAssessments(): void
    {
        $key = 'svx-baseline-risk-assessment-1';
        if (DB::table('risk_assessments')->where('baseline_key', $key)->exists()) {
            return;
        }

        $match = DB::table('risk_assessments')
            ->where('title', 'Penilaian Kerentanan Banjir Luapan Jakarta Timur')
            ->where('methodology_version', 'v1.0-rules')
            ->where('risk_level', 'high')
            ->where('risk_score', 78.50)
            ->whereNull('baseline_key')
            ->orderBy('id')
            ->first();

        if ($match !== null) {
            DB::table('risk_assessments')
                ->where('id', $match->id)
                ->update(['is_baseline' => true, 'baseline_key' => $key]);
        }
    }

    private function backfillAiInsights(): void
    {
        $key = 'svx-baseline-ai-insight-1';
        if (DB::table('ai_insights')->where('baseline_key', $key)->exists()) {
            return;
        }

        $match = DB::table('ai_insights')
            ->where('title', 'Proyeksi Kenaikan Genangan DAS Ciliwung 6 Jam Ke Depan')
            ->where('insight_type', 'risk_analysis')
            ->where('generation_mode', 'rule_based')
            ->whereNull('baseline_key')
            ->orderBy('id')
            ->first();

        if ($match !== null) {
            DB::table('ai_insights')
                ->where('id', $match->id)
                ->update(['is_baseline' => true, 'baseline_key' => $key]);
        }
    }
};
