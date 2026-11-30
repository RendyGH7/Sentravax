<?php

namespace Database\Seeders;

use App\Models\DataSource;
use App\Models\Shelter;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class TestDatabaseSeeder extends Seeder
{
    /**
     * Dedicated deterministic seeder for isolated automated testing (sentravax_test).
     */
    public function run(): void
    {
        // Align data_sources ID sequence so seeded baseline sources receive IDs 2..7
        if (DataSource::count() === 0) {
            DB::statement("SELECT setval('data_sources_id_seq', 1, true)");
        }

        $this->call([
            DatabaseSeeder::class,
        ]);

        // Activate BMKG feeds in isolated test database so FreshnessClassifierService resolves LIVE connectivity
        DataSource::where('name', 'like', '%BMKG%')->update([
            'status' => 'active',
        ]);

        // Ensure data_sources sequence sits above protected baseline IDs (<= 7)
        DB::statement("SELECT setval('data_sources_id_seq', GREATEST(COALESCE((SELECT MAX(id) FROM data_sources), 1), 10))");

        // Ensure seeded Shelters have PostGIS Point geometry populated
        foreach (Shelter::whereNull('location')->whereNotNull('latitude')->whereNotNull('longitude')->get() as $shelter) {
            DB::update(
                'UPDATE shelters SET location = ST_SetSRID(ST_MakePoint(?, ?), 4326) WHERE id = ?',
                [(float) $shelter->longitude, (float) $shelter->latitude, $shelter->id]
            );
        }
    }
}
