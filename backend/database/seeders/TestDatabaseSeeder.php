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
        $this->call([
            DatabaseSeeder::class,
        ]);

        // Activate BMKG feeds in isolated test database so FreshnessClassifierService resolves LIVE connectivity
        DataSource::where('name', 'like', '%BMKG%')->update([
            'status' => 'active',
        ]);

        // Ensure seeded Shelters have PostGIS Point geometry populated
        foreach (Shelter::whereNull('location')->whereNotNull('latitude')->whereNotNull('longitude')->get() as $shelter) {
            DB::update(
                'UPDATE shelters SET location = ST_SetSRID(ST_MakePoint(?, ?), 4326) WHERE id = ?',
                [(float) $shelter->longitude, (float) $shelter->latitude, $shelter->id]
            );
        }
    }
}
